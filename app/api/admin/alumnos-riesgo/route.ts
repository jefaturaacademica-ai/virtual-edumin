import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isTestAccount, parsePagoContrato } from '@/lib/utils/adminAnalytics';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const incluirPruebas = searchParams.get('incluirPruebas') === 'true';
    const admin = createAdminClient();

    const [profilesRes, pagosRes, notasRes, logsRes] = await Promise.all([
      admin.from('profiles').select('*').order('nombres', { ascending: true }),
      admin.from('pagos').select('*'),
      admin.from('notas_modulos').select('numero_documento, nota').limit(5000),
      admin.from('audit_logs').select('accion, detalles, created_at').in('accion', ['SEGUIMIENTO_COBRANZA', 'SEGUIMIENTO_ACADEMICO']).order('created_at', { ascending: false }).limit(500),
    ]);

    if (profilesRes.error) {
      return NextResponse.json({ estudiantes: [], error: profilesRes.error.message }, { status: 500 });
    }

    const hoy = new Date();
    const pagosPorDni = new Map<string, ReturnType<typeof parsePagoContrato>[]>();
    for (const p of pagosRes.data || []) {
      const c = parsePagoContrato(p, hoy);
      if (c.dni) {
        const arr = pagosPorDni.get(c.dni) || [];
        arr.push(c);
        pagosPorDni.set(c.dni, arr);
      }
    }

    const notasPorDni = new Map<string, number>();
    for (const n of notasRes.data || []) {
      const d = String(n.numero_documento || '').trim();
      if (d) notasPorDni.set(d, (notasPorDni.get(d) || 0) + 1);
    }

    const gestionesPorDni = new Map<string, any[]>();
    for (const l of logsRes.data || []) {
      const d = String(l.detalles?.numero_documento || '').trim();
      if (!d) continue;
      const arr = gestionesPorDni.get(d) || [];
      arr.push({
        tipo: l.accion === 'SEGUIMIENTO_COBRANZA' ? 'Cobranza' : 'Académico',
        observacion: l.detalles?.observacion || '',
        situacion: l.detalles?.situacion || null,
        compromiso_fecha: l.detalles?.compromiso_fecha || null,
        fecha: l.created_at,
      });
      gestionesPorDni.set(d, arr);
    }

    const estudiantes = (profilesRes.data || [])
      .filter((p: any) => {
        const dni = String(p.numero_documento || '').trim();
        const nom = `${p.nombres || ''} ${p.apellidos || ''}`.trim();
        if (!incluirPruebas && isTestAccount(dni, nom)) return false;
        const rolesObj = p.roles && typeof p.roles === 'object' ? p.roles : null;
        if (rolesObj?.academico && rolesObj.academico !== 'ESTUDIANTE') return false;
        return pagosPorDni.has(dni) || (Array.isArray(p.diplomados) && p.diplomados.length > 0);
      })
      .map((p: any) => {
        const dni = String(p.numero_documento || '').trim();
        const contratos = pagosPorDni.get(dni) || [];
        const deudaTotal = contratos.reduce((a, c) => a + c.totalDeuda, 0);
        const montoVencido = contratos.reduce((a, c) => a + c.montoVencido, 0);
        const diasAtraso = contratos.reduce((m, c) => Math.max(m, c.diasAtrasoMax), 0);
        const dips = Array.isArray(p.diplomados) ? p.diplomados : [];
        const avance = dips.length > 0 ? Math.round(dips.reduce((a: number, d: any) => a + (Number(d.avance) || 0), 0) / dips.length) : 0;
        const gestiones = gestionesPorDni.get(dni) || [];

        return {
          ...p,
          deudaTotal: Math.round(deudaTotal * 100) / 100,
          montoVencido: Math.round(montoVencido * 100) / 100,
          diasAtraso,
          avanceAcademico: avance,
          notasRegistradas: notasPorDni.get(dni) || 0,
          enRiesgoFinanciero: montoVencido > 0 || Boolean(p.bloqueado),
          enRiesgoAcademico: avance === 0 && (notasPorDni.get(dni) || 0) === 0,
          ultimaGestion: gestiones[0] || null,
          gestiones,
        };
      });

    return NextResponse.json({ estudiantes });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al obtener alumnos en riesgo' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { numero_documento, estudiante, tipo, observacion, situacion, compromiso_fecha } = body;
    if (!numero_documento || !observacion) {
      return NextResponse.json({ error: 'DNI y observación son obligatorios' }, { status: 400 });
    }
    const admin = createAdminClient();
    const accion = tipo === 'Académico' ? 'SEGUIMIENTO_ACADEMICO' : 'SEGUIMIENTO_COBRANZA';
    const { error } = await admin.from('audit_logs').insert({
      usuario_email: 'admin@edumin.pe',
      accion,
      detalles: {
        numero_documento: String(numero_documento).trim(),
        estudiante: estudiante || '',
        situacion: situacion || 'ACTIVO',
        compromiso_fecha: compromiso_fecha || null,
        observacion: String(observacion).trim(),
      },
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error registrando seguimiento' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { studentId, action, bloqueado, prorroga_hasta } = body;

    if (!studentId) {
      return NextResponse.json({ error: 'ID de estudiante es requerido' }, { status: 400 });
    }

    const admin = createAdminClient();
    const updateData: any = {};
    let auditAction = 'ACTUALIZAR_ALUMNO_RIESGO';

    if (action === 'bloqueo') {
      updateData.bloqueado = Boolean(bloqueado);
      auditAction = bloqueado ? 'BLOQUEAR_ALUMNO_SISTEMA' : 'DESBLOQUEAR_ALUMNO_SISTEMA';
    } else if (action === 'prorroga') {
      updateData.bloqueado = false;
      if (prorroga_hasta) updateData.prorroga_hasta = String(prorroga_hasta).split('T')[0];
      auditAction = 'OTORGAR_PRORROGA_TEMPORAL';
    }

    const { data: updated, error } = await admin
      .from('profiles')
      .update(updateData)
      .eq('id', studentId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: `Error al actualizar perfil: ${error.message}` }, { status: 500 });
    }

    if (action === 'prorroga' && prorroga_hasta) {
      try {
        const { data: pagosAlumno } = await admin
          .from('pagos')
          .select('id, detalle_financiero')
          .eq('profile_id', studentId)
          .order('created_at', { ascending: false });

        const ultimoPago = (pagosAlumno || []).find((p: any) => {
          const det = p.detalle_financiero;
          if (det && typeof det === 'object') return String(det.tipo || '').toUpperCase() !== 'CARGO_EXTRA';
          return !String(det || '').startsWith('CARGO_EXTRA|');
        });

        if (ultimoPago?.id) {
          await admin
            .from('pagos')
            .update({ fecha_vencimiento: String(prorroga_hasta).split('T')[0] })
            .eq('id', ultimoPago.id);
        }
      } catch {
        // Ignorar
      }
    }

    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: auditAction,
        detalles: {
          studentId,
          numero_documento: updated.numero_documento,
          estudiante: `${updated.nombres} ${updated.apellidos}`,
          bloqueado: updated.bloqueado,
          prorroga_hasta: updated.prorroga_hasta,
        },
      });
    } catch (e: any) {
      console.error(e);
    }

    return NextResponse.json({ success: true, estudiante: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error inesperado' }, { status: 500 });
  }
}
