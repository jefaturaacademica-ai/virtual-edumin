import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isTestAccount, parsePagoContrato } from '@/lib/utils/adminAnalytics';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const incluirPruebas = searchParams.get('incluirPruebas') === 'true';

    const admin = createAdminClient();
    const [profilesRes, pagosRes, notasRes, certsRes] = await Promise.all([
      admin.from('profiles').select('id, numero_documento, nombres, apellidos, created_at, bloqueado, diplomados, cursos, roles'),
      admin.from('pagos').select('*'),
      admin.from('notas_modulos').select('id, numero_documento, diplomado_codigo, modulo_codigo, nota, aprobado, created_at').limit(5000),
      admin.from('certificaciones').select('id, numero_documento, tipo, codigo_programa, created_at').limit(5000),
    ]);

    const allProfiles = profilesRes.data || [];
    const pagos = pagosRes.data || [];
    const notas = notasRes.data || [];
    const certs = certsRes.data || [];

    const hoy = new Date();
    const mapFinanciero = new Map<string, { totalMonto: number; pagado: number; deuda: number; vencido: number; pkg: string }>();

    for (const p of pagos) {
      const c = parsePagoContrato(p, hoy);
      const keys = [c.dni, c.profileId].filter(Boolean);
      for (const k of keys) {
        const cur = mapFinanciero.get(k) || { totalMonto: 0, pagado: 0, deuda: 0, vencido: 0, pkg: 'SIN PAQUETE' };
        cur.totalMonto += c.montoPactado;
        cur.pagado += c.totalPagado;
        cur.deuda += c.totalDeuda;
        cur.vencido += c.montoVencido;
        if (!c.esCargoExtra && c.paqueteId !== 'SIN PAQUETE') cur.pkg = c.paqueteId;
        mapFinanciero.set(k, cur);
      }
    }

    // Notas por DNI y por diplomado
    const notasPorDni = new Map<string, { suma: number; count: number; aprobadas: number; desaprobadas: number }>();
    const notasPorDip = new Map<string, { suma: number; count: number; aprobadas: number }>();
    let totalNotas = 0;
    let sumaNotasGlobal = 0;
    let aprobadosGlobal = 0;

    for (const n of notas) {
      const val = Number(n.nota) || 0;
      totalNotas++;
      sumaNotasGlobal += val;
      const esAprob = val >= 11.5;
      if (esAprob) aprobadosGlobal++;

      const d = String(n.numero_documento || '').trim();
      if (d) {
        const cur = notasPorDni.get(d) || { suma: 0, count: 0, aprobadas: 0, desaprobadas: 0 };
        cur.suma += val;
        cur.count++;
        if (esAprob) cur.aprobadas++;
        else cur.desaprobadas++;
        notasPorDni.set(d, cur);
      }

      const dipCode = String(n.diplomado_codigo || '').trim();
      if (dipCode) {
        const cur = notasPorDip.get(dipCode) || { suma: 0, count: 0, aprobadas: 0 };
        cur.suma += val;
        cur.count++;
        if (esAprob) cur.aprobadas++;
        notasPorDip.set(dipCode, cur);
      }
    }

    const certsPorDni = new Map<string, number>();
    for (const c of certs) {
      const d = String(c.numero_documento || '').trim();
      if (d) certsPorDni.set(d, (certsPorDni.get(d) || 0) + 1);
    }

    const profiles = allProfiles.filter((p: any) => {
      const dni = String(p.numero_documento || '').trim();
      const fullName = `${p.nombres || ''} ${p.apellidos || ''}`.trim();
      if (!incluirPruebas && isTestAccount(dni, fullName)) return false;
      const rolesObj = p.roles && typeof p.roles === 'object' ? p.roles : null;
      if (rolesObj?.academico && rolesObj.academico !== 'ESTUDIANTE') return false;
      return mapFinanciero.has(dni) || mapFinanciero.has(String(p.id)) || (Array.isArray(p.diplomados) && p.diplomados.length > 0);
    });

    let alumnosAlDia = 0;
    let alumnosConDeuda = 0;
    let alumnosMorosos = 0;
    let alumnosBloqueados = 0;
    let totalRecaudado = 0;
    let totalDeudaPendiente = 0;

    const conteoPaquetes = new Map<string, number>();
    const conteoDiplomados = new Map<string, {
      codigo: string; titulo: string; alDia: number; conSaldo: number; total: number;
      avanceSuma: number; certificados: number;
    }>();

    const seguimientoAcademico: any[] = [];

    for (const p of profiles) {
      const dni = String(p.numero_documento || '').trim();
      const pId = String(p.id || '').trim();
      const fin = mapFinanciero.get(dni) || mapFinanciero.get(pId);

      const esBloqueado = Boolean(p.bloqueado);
      if (esBloqueado) alumnosBloqueados++;

      const deuda = fin ? fin.deuda : 0;
      const pagado = fin ? fin.pagado : 0;
      const vencido = fin ? fin.vencido : 0;
      const tieneDeuda = deuda > 0;
      const esMoroso = esBloqueado || vencido > 0;

      if (esMoroso) alumnosMorosos++;
      if (tieneDeuda) alumnosConDeuda++;
      else alumnosAlDia++;

      totalRecaudado += pagado;
      totalDeudaPendiente += deuda;

      const pkg = (fin?.pkg || 'SIN PAQUETE').replace('AVANZADO_2', 'AVANZADO-2');
      conteoPaquetes.set(pkg, (conteoPaquetes.get(pkg) || 0) + 1);

      const dips = Array.isArray(p.diplomados) ? p.diplomados : [];
      const dipCodigo = dips[0]?.codigo ? String(dips[0].codigo) : 'SIN-DIP';
      const dipTitulo = dips[0]?.titulo ? String(dips[0].titulo).toUpperCase().trim() : 'SIN DIPLOMADO';
      const avanceProm = dips.length > 0
        ? Math.round(dips.reduce((acc: number, d: any) => acc + (Number(d.avance) || 0), 0) / dips.length)
        : 0;

      const dCur = conteoDiplomados.get(dipTitulo) || {
        codigo: dipCodigo, titulo: dipTitulo, alDia: 0, conSaldo: 0, total: 0, avanceSuma: 0, certificados: 0,
      };
      dCur.total++;
      dCur.avanceSuma += avanceProm;
      dCur.certificados += certsPorDni.get(dni) || 0;
      if (tieneDeuda) dCur.conSaldo++;
      else dCur.alDia++;
      conteoDiplomados.set(dipTitulo, dCur);

      const nInfo = notasPorDni.get(dni);
      const promedio = nInfo && nInfo.count > 0 ? Number((nInfo.suma / nInfo.count).toFixed(1)) : null;

      seguimientoAcademico.push({
        dni,
        nombre: `${p.nombres || ''} ${p.apellidos || ''}`.trim(),
        paquete: pkg,
        diplomadosCount: dips.length,
        diplomadoPrincipal: dipTitulo,
        avance: avanceProm,
        modulosEvaluados: nInfo?.count || 0,
        modulosAprobados: nInfo?.aprobadas || 0,
        promedio,
        certificados: certsPorDni.get(dni) || 0,
        estadoFinanciero: deuda <= 0 ? 'Al día' : (esMoroso ? 'Mora' : 'Con saldo'),
      });
    }

    const total = profiles.length || 1;
    const tasaCumplimiento = Number(((alumnosAlDia / total) * 100).toFixed(1));
    const tasaMorosidad = Number(((alumnosMorosos / total) * 100).toFixed(1));

    const distribucionPaquetes = Array.from(conteoPaquetes.entries())
      .map(([nombre, cantidad]) => ({
        nombre,
        cantidad,
        porcentaje: Number(((cantidad / total) * 100).toFixed(1)),
      }))
      .sort((a, b) => b.cantidad - a.cantidad);

    const actividadDiplomados = Array.from(conteoDiplomados.values())
      .map((d) => {
        const nDip = notasPorDip.get(d.codigo);
        return {
          codigo: d.codigo,
          titulo: d.titulo,
          alDia: d.alDia,
          conSaldo: d.conSaldo,
          total: d.total,
          avancePromedio: d.total > 0 ? Math.round(d.avanceSuma / d.total) : 0,
          promedioNota: nDip && nDip.count > 0 ? Number((nDip.suma / nDip.count).toFixed(1)) : null,
          certificados: d.certificados,
        };
      })
      .sort((a, b) => b.total - a.total);

    return NextResponse.json({
      kpis: {
        totalAlumnos: profiles.length,
        alumnosAlDia,
        alumnosConDeuda,
        alumnosMorosos,
        alumnosBloqueados,
        totalRecaudado: Math.round(totalRecaudado * 100) / 100,
        totalDeudaPendiente: Math.round(totalDeudaPendiente * 100) / 100,
        tasaCumplimiento,
        tasaMorosidad,
        totalNotas,
        promedioGeneral: totalNotas > 0 ? Number((sumaNotasGlobal / totalNotas).toFixed(1)) : 0,
        tasaAprobacion: totalNotas > 0 ? Number(((aprobadosGlobal / totalNotas) * 100).toFixed(1)) : 0,
        totalCertificados: certs.length,
      },
      distribucionPaquetes,
      actividadDiplomados,
      seguimientoAcademico,
    });
  } catch (err: any) {
    console.error('Error en /api/admin/resultados:', err);
    return NextResponse.json({ error: err.message || 'Error cargando resultados' }, { status: 500 });
  }
}
