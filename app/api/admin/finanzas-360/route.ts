import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isTestAccount, parsePagoContrato } from '@/lib/utils/adminAnalytics';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const incluirPruebas = searchParams.get('incluirPruebas') === 'true';

    const admin = createAdminClient();
    const [profilesRes, pagosRes, notasRes, certsRes, logsRes] = await Promise.all([
      admin.from('profiles').select('id, numero_documento, nombres, apellidos, email, telefono, bloqueado, prorroga_hasta, diplomados, cursos, roles, created_at'),
      admin.from('pagos').select('*'),
      admin.from('notas_modulos').select('numero_documento, diplomado_codigo, modulo_codigo, nota, created_at').limit(5000),
      admin.from('certificaciones').select('numero_documento, tipo, codigo_programa, codigo_certificado, created_at').limit(5000),
      admin.from('audit_logs').select('accion, detalles, created_at').in('accion', ['SEGUIMIENTO_COBRANZA', 'SEGUIMIENTO_ACADEMICO']).order('created_at', { ascending: false }).limit(500),
    ]);

    const rawProfiles = profilesRes.data || [];
    const rawPagos = pagosRes.data || [];
    const notas = notasRes.data || [];
    const certs = certsRes.data || [];
    const logs = logsRes.data || [];

    const hoy = new Date();
    const contratosPorDni = new Map<string, ReturnType<typeof parsePagoContrato>[]>();
    const contratosPorProfId = new Map<string, ReturnType<typeof parsePagoContrato>[]>();

    for (const p of rawPagos) {
      const parsed = parsePagoContrato(p, hoy);
      if (parsed.dni) {
        const arr = contratosPorDni.get(parsed.dni) || [];
        arr.push(parsed);
        contratosPorDni.set(parsed.dni, arr);
      }
      if (parsed.profileId) {
        const arr = contratosPorProfId.get(parsed.profileId) || [];
        arr.push(parsed);
        contratosPorProfId.set(parsed.profileId, arr);
      }
    }

    // Notas por DNI
    const notasPorDni = new Map<string, { suma: number; count: number; aprobadas: number }>();
    for (const n of notas) {
      const d = String(n.numero_documento || '').trim();
      if (!d) continue;
      const cur = notasPorDni.get(d) || { suma: 0, count: 0, aprobadas: 0 };
      const val = Number(n.nota) || 0;
      cur.suma += val;
      cur.count++;
      if (val >= 11.5) cur.aprobadas++;
      notasPorDni.set(d, cur);
    }

    // Certificados por DNI
    const certsPorDni = new Map<string, number>();
    for (const c of certs) {
      const d = String(c.numero_documento || '').trim();
      if (d) certsPorDni.set(d, (certsPorDni.get(d) || 0) + 1);
    }

    // Último seguimiento por DNI
    const seguimientoPorDni = new Map<string, any>();
    for (const l of logs) {
      const d = String(l.detalles?.numero_documento || '').trim();
      if (d && !seguimientoPorDni.has(d)) {
        seguimientoPorDni.set(d, {
          tipo: l.accion === 'SEGUIMIENTO_COBRANZA' ? 'Cobranza' : 'Académico',
          observacion: l.detalles?.observacion || '',
          situacion: l.detalles?.situacion || null,
          compromiso_fecha: l.detalles?.compromiso_fecha || null,
          fecha: l.created_at,
        });
      }
    }

    // Filtrar estudiantes reales
    const estudiantes = rawProfiles.filter((p: any) => {
      const dni = String(p.numero_documento || '').trim();
      const fullName = `${p.nombres || ''} ${p.apellidos || ''}`.trim();
      if (!incluirPruebas && isTestAccount(dni, fullName)) return false;
      const rolesObj = p.roles && typeof p.roles === 'object' ? p.roles : null;
      if (rolesObj?.academico && rolesObj.academico !== 'ESTUDIANTE') return false;
      const tienePago = contratosPorDni.has(dni) || contratosPorProfId.has(String(p.id));
      const tieneDip = Array.isArray(p.diplomados) && p.diplomados.length > 0;
      return tienePago || tieneDip || rolesObj?.academico === 'ESTUDIANTE';
    });

    let totalPactado = 0;
    let totalRecaudado = 0;
    let totalPorCobrar = 0;
    let carteraVencida = 0;
    let porVencer30d = 0;
    let alumnosAlDia = 0;
    let alumnosConDeuda = 0;
    let alumnosEnMora = 0;
    let alumnosBloqueados = 0;

    const flujoMensualMap = new Map<string, { mes: string; recaudado: number; recibos: number }>();
    const paquetesMap = new Map<string, { paquete: string; alumnos: number; pactado: number; recaudado: number; deuda: number }>();
    const diplomadosMap = new Map<string, { titulo: string; alumnos: number; pactado: number; recaudado: number; deuda: number }>();
    const cobrosProximos: any[] = [];
    const carteraDetalle: any[] = [];

    for (const p of estudiantes) {
      const dni = String(p.numero_documento || '').trim();
      const pId = String(p.id || '').trim();
      const contratos = contratosPorDni.get(dni) || contratosPorProfId.get(pId) || [];

      let stPactado = 0;
      let stPagado = 0;
      let stDeuda = 0;
      let stVencido = 0;
      let stPorVencer30d = 0;
      let stDiasAtraso = 0;
      let stCuotasPagadas = 0;
      let stCuotasTotales = 0;
      let pkgPrincipal = 'SIN PAQUETE';
      let proxFecha: string | null = null;
      let proxMonto = 0;

      for (const c of contratos) {
        stPactado += c.montoPactado;
        stPagado += c.totalPagado;
        stDeuda += c.totalDeuda;
        stVencido += c.montoVencido;
        stPorVencer30d += c.montoPorVencer30d;
        if (c.diasAtrasoMax > stDiasAtraso) stDiasAtraso = c.diasAtrasoMax;
        if (!c.esCargoExtra) {
          pkgPrincipal = c.paqueteId;
          stCuotasPagadas += c.cuotasPagadasCount;
          stCuotasTotales += c.cuotasTotalesCount;
          if (c.proximaFechaVencimiento && (!proxFecha || c.proximaFechaVencimiento < proxFecha)) {
            proxFecha = c.proximaFechaVencimiento;
            proxMonto = c.proximaCuotaMonto;
          }
        }
        for (const rec of c.recibos) {
          const mesKey = rec.fecha ? String(rec.fecha).slice(0, 7) : 'Sin fecha';
          if (/^\d{4}-\d{2}$/.test(mesKey)) {
            const cur = flujoMensualMap.get(mesKey) || { mes: mesKey, recaudado: 0, recibos: 0 };
            cur.recaudado += rec.monto;
            cur.recibos += 1;
            flujoMensualMap.set(mesKey, cur);
          }
        }
      }

      totalPactado += stPactado;
      totalRecaudado += stPagado;
      totalPorCobrar += stDeuda;
      carteraVencida += stVencido;
      porVencer30d += stPorVencer30d;

      const enMora = stVencido > 0 || Boolean(p.bloqueado);
      if (p.bloqueado) alumnosBloqueados++;
      if (enMora) alumnosEnMora++;
      if (stDeuda > 0) alumnosConDeuda++;
      else alumnosAlDia++;

      // Paquete stats
      const pk = pkgPrincipal.replace('AVANZADO_2', 'AVANZADO-2');
      const pkCur = paquetesMap.get(pk) || { paquete: pk, alumnos: 0, pactado: 0, recaudado: 0, deuda: 0 };
      pkCur.alumnos++;
      pkCur.pactado += stPactado;
      pkCur.recaudado += stPagado;
      pkCur.deuda += stDeuda;
      paquetesMap.set(pk, pkCur);

      // Diplomado principal
      const dips = Array.isArray(p.diplomados) ? p.diplomados : [];
      const dipTitulo = dips[0]?.titulo ? String(dips[0].titulo).toUpperCase().trim() : 'SIN DIPLOMADO';
      const dipCur = diplomadosMap.get(dipTitulo) || { titulo: dipTitulo, alumnos: 0, pactado: 0, recaudado: 0, deuda: 0 };
      dipCur.alumnos++;
      dipCur.pactado += stPactado;
      dipCur.recaudado += stPagado;
      dipCur.deuda += stDeuda;
      diplomadosMap.set(dipTitulo, dipCur);

      const nInfo = notasPorDni.get(dni);
      const seg = seguimientoPorDni.get(dni);
      const avanceProm = dips.length > 0
        ? Math.round(dips.reduce((acc: number, d: any) => acc + (Number(d.avance) || 0), 0) / dips.length)
        : 0;

      if (stPorVencer30d > 0 && proxFecha) {
        cobrosProximos.push({
          dni,
          nombre: `${p.nombres || ''} ${p.apellidos || ''}`.trim(),
          telefono: p.telefono || '',
          paquete: pk,
          fecha: proxFecha,
          monto: Math.round(proxMonto * 100) / 100,
        });
      }

      carteraDetalle.push({
        id: p.id,
        dni,
        nombre: `${p.nombres || ''} ${p.apellidos || ''}`.trim(),
        email: p.email || '',
        telefono: p.telefono || '',
        paquete: pk,
        diplomado: dipTitulo,
        pactado: Math.round(stPactado * 100) / 100,
        pagado: Math.round(stPagado * 100) / 100,
        deuda: Math.round(stDeuda * 100) / 100,
        vencido: Math.round(stVencido * 100) / 100,
        diasAtraso: stDiasAtraso,
        cuotas: `${stCuotasPagadas}/${stCuotasTotales}`,
        estadoFinanciero: stDeuda <= 0 ? 'Completado' : (enMora ? 'Vencido' : 'Al día'),
        bloqueado: Boolean(p.bloqueado),
        avance: avanceProm,
        promedioNota: nInfo && nInfo.count > 0 ? Number((nInfo.suma / nInfo.count).toFixed(1)) : null,
        certificados: certsPorDni.get(dni) || 0,
        seguimiento: seg || null,
      });
    }

    const flujoMensual = Array.from(flujoMensualMap.values())
      .sort((a, b) => a.mes.localeCompare(b.mes))
      .slice(-8);

    const porPaquete = Array.from(paquetesMap.values())
      .sort((a, b) => b.recaudado - a.recaudado);

    const porDiplomado = Array.from(diplomadosMap.values())
      .sort((a, b) => b.alumnos - a.alumnos)
      .slice(0, 10);

    cobrosProximos.sort((a, b) => a.fecha.localeCompare(b.fecha));

    return NextResponse.json({
      kpis: {
        totalEstudiantes: estudiantes.length,
        totalPactado: Math.round(totalPactado * 100) / 100,
        totalRecaudado: Math.round(totalRecaudado * 100) / 100,
        totalPorCobrar: Math.round(totalPorCobrar * 100) / 100,
        carteraVencida: Math.round(carteraVencida * 100) / 100,
        porVencer30d: Math.round(porVencer30d * 100) / 100,
        tasaCobranza: totalPactado > 0 ? Number(((totalRecaudado / totalPactado) * 100).toFixed(1)) : 0,
        tasaMorosidad: estudiantes.length > 0 ? Number(((alumnosEnMora / estudiantes.length) * 100).toFixed(1)) : 0,
        alumnosAlDia,
        alumnosConDeuda,
        alumnosEnMora,
        alumnosBloqueados,
      },
      flujoMensual,
      porPaquete,
      porDiplomado,
      cobrosProximos: cobrosProximos.slice(0, 20),
      carteraDetalle,
    });
  } catch (err: any) {
    console.error('Error en finanzas-360:', err);
    return NextResponse.json({ error: err.message || 'Error en Finanzas 360' }, { status: 500 });
  }
}
