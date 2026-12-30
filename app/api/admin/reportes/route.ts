import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isTestAccount, parsePagoContrato } from '@/lib/utils/adminAnalytics';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const incluirPruebas = searchParams.get('incluirPruebas') === 'true';
    const admin = createAdminClient();

    const [profilesRes, pagosRes, cursosRes, notasRes, certsRes] = await Promise.all([
      admin.from('profiles').select('id, numero_documento, nombres, apellidos, email, telefono, bloqueado, prorroga_hasta, diplomados, cursos, roles, created_at'),
      admin.from('pagos').select('*'),
      admin.from('diplomados_y_cursos').select('codigo, titulo, tipo, categoria, horas'),
      admin.from('notas_modulos').select('numero_documento, diplomado_codigo, modulo_codigo, nota, created_at').limit(5000),
      admin.from('certificaciones').select('numero_documento, tipo, codigo_programa, codigo_certificado, created_at').limit(5000),
    ]);

    const rawProfiles = profilesRes.data || [];
    const rawPagos = pagosRes.data || [];
    const listaCursos = cursosRes.data || [];
    const notas = notasRes.data || [];
    const certs = certsRes.data || [];

    const profByDni = new Map<string, any>();
    for (const p of rawProfiles) {
      const d = String(p.numero_documento || '').trim();
      if (d) profByDni.set(d, p);
    }

    const hoy = new Date();
    let totalRecaudado = 0;
    let totalPactado = 0;
    let totalDeuda = 0;
    let carteraVencida = 0;
    const idsConMora = new Set<string>();

    const sabanaCobranza: any[] = [];
    const sabanaRecibos: any[] = [];

    for (const p of rawPagos) {
      const c = parsePagoContrato(p, hoy);
      const prof = profByDni.get(c.dni);
      const nombre = prof ? `${prof.nombres || ''} ${prof.apellidos || ''}`.trim() : '';
      if (!incluirPruebas && isTestAccount(c.dni, nombre)) continue;

      totalPactado += c.montoPactado;
      totalRecaudado += c.totalPagado;
      totalDeuda += c.totalDeuda;
      carteraVencida += c.montoVencido;

      if (c.montoVencido > 0) {
        if (c.profileId) idsConMora.add(c.profileId);
        if (c.dni) idsConMora.add(c.dni);
      }

      sabanaCobranza.push({
        dni: c.dni,
        nombre,
        telefono: prof?.telefono || '',
        email: prof?.email || '',
        paquete: c.paqueteId,
        nroPagare: p.nro_pagare || '',
        montoPactado: c.montoPactado,
        totalPagado: c.totalPagado,
        totalDeuda: c.totalDeuda,
        montoVencido: c.montoVencido,
        diasAtraso: c.diasAtrasoMax,
        cuotas: `${c.cuotasPagadasCount}/${c.cuotasTotalesCount}`,
        estado: c.estado,
        fechaVencimiento: p.fecha_vencimiento || '',
      });

      for (const r of c.recibos) {
        sabanaRecibos.push({
          fecha: r.fecha ? String(r.fecha).slice(0, 10) : '',
          nroRecibo: r.nro_recibo,
          dni: c.dni,
          nombre,
          paquete: c.paqueteId,
          metodo: r.metodo,
          monto: r.monto,
        });
      }
    }

    const estudiantes = rawProfiles.filter((p: any) => {
      const d = String(p.numero_documento || '').trim();
      const nom = `${p.nombres || ''} ${p.apellidos || ''}`.trim();
      if (!incluirPruebas && isTestAccount(d, nom)) return false;
      const rolesObj = p.roles && typeof p.roles === 'object' ? p.roles : null;
      return !rolesObj?.academico || rolesObj.academico === 'ESTUDIANTE';
    });

    const perfilesEnRiesgo = estudiantes.filter((p: any) => {
      if (p.bloqueado) return true;
      if (p.prorroga_hasta && new Date(p.prorroga_hasta) < hoy) return true;
      return idsConMora.has(String(p.id)) || idsConMora.has(String(p.numero_documento));
    });

    const notasPorDni = new Map<string, any[]>();
    for (const n of notas) {
      const d = String(n.numero_documento || '').trim();
      if (!d) continue;
      const arr = notasPorDni.get(d) || [];
      arr.push(n);
      notasPorDni.set(d, arr);
    }

    const sabanaAcademica = estudiantes.map((p: any) => {
      const d = String(p.numero_documento || '').trim();
      const dips = Array.isArray(p.diplomados) ? p.diplomados : [];
      const curs = Array.isArray(p.cursos) ? p.cursos : [];
      const nList = notasPorDni.get(d) || [];
      const prom = nList.length > 0 ? Number((nList.reduce((a, x) => a + (Number(x.nota) || 0), 0) / nList.length).toFixed(1)) : null;
      return {
        dni: d,
        nombre: `${p.nombres || ''} ${p.apellidos || ''}`.trim(),
        diplomados: dips.map((x: any) => `${x.codigo}: ${x.titulo}`).join(' | '),
        cursosCount: curs.length,
        avancePromedio: dips.length > 0 ? Math.round(dips.reduce((a: number, x: any) => a + (Number(x.avance) || 0), 0) / dips.length) : 0,
        notasCount: nList.length,
        promedio: prom,
        certificados: certs.filter((c: any) => String(c.numero_documento || '').trim() === d).length,
      };
    });

    const totalAlumnos = estudiantes.length;
    const tasaMorosidad = totalAlumnos > 0 ? ((perfilesEnRiesgo.length / totalAlumnos) * 100).toFixed(1) : '0';

    return NextResponse.json({
      kpis: {
        totalPactado: Math.round(totalPactado * 100) / 100,
        totalRecaudado: Math.round(totalRecaudado * 100) / 100,
        totalDeuda: Math.round(totalDeuda * 100) / 100,
        carteraVencida: Math.round(carteraVencida * 100) / 100,
        tasaMorosidad: `${tasaMorosidad}%`,
        alumnosEnRiesgo: perfilesEnRiesgo.length,
        totalAlumnos,
        totalCursos: listaCursos.length,
        totalNotas: notas.length,
        totalCertificados: certs.length,
      },
      sabanaCobranza,
      sabanaAcademica,
      sabanaRecibos,
      alumnosRiesgo: perfilesEnRiesgo,
      cursos: listaCursos,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al obtener reportes' }, { status: 500 });
  }
}
