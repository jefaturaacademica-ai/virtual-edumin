import { NextResponse } from 'next/server';
import { evaluarVigenciaAccesoEstudiante } from '@/lib/utils/vigenciaPaquetes';
import { createAdminClient } from '@/lib/supabase/admin';
import { obtenerSiguienteCorrelativo } from '@/lib/utils/reciboCorrelativo';
import { obtenerSiguientePagare } from '@/lib/utils/pagareCorrelativo';
import { calcularFechasVencimientoPorDefecto, resolverFechaVencimiento } from '@/lib/utils/fechasCuotas';
import { calcularDiasInactivo } from '@/lib/utils/conexiones';
import {
  parseDiplomadosFromProfile,
  parseCursosFromProfile,
  parseCreditosExtraFromProfile,
  parseCuposCreditosFromProfile,
  buildUpdatedCuposCreditos,
  getPrimaryRoleFromProfile,
  filtrarCursosReales,
  DiplomadoJSON
} from '@/lib/utils/profileParser';
import { getDiplomadoByTitleOrSlug } from '@/lib/data/diplomadosData';
import { obtenerTallerParaDiplomado, TALLER_SOFT_SKILLS, TALLER_SEGURIDAD_BASADA } from '@/lib/utils/tallerAsignado';
import { tieneCodigoPaisCelular } from '@/lib/utils/paisesYRegiones';
import { validarNumeroDocumento, normalizarTipoDocumento } from '@/lib/utils/documento';
import { normalizarMetodoPago } from '@/lib/utils/metodosPago';
import { construirDetallePagare, parsearDetalleFinanciero } from '@/lib/utils/detalleFinanciero';
import fs from 'fs';
import path from 'path';

let estudiantesCache: { data: any; timestamp: number } | null = null;
const ESTUDIANTES_TTL = 25 * 1000; // 25 segundos para navegación ultra-rápida entre pestañas admin

export function invalidateEstudiantesCache() {
  estudiantesCache = null;
}

function normKey(s?: string | null): string {
  if (!s) return '';
  return String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function stripDipPrefixNorm(s?: string | null): string {
  return normKey(s).replace(/^(diplomado-en-|especialista-en-)/, '');
}

function parseCreditoRow(pag: any, auditLogs: any[]) {
  const det = parsearDetalleFinanciero(pag.detalle_financiero ?? pag.metodo);
  if (det.esCargoExtra) {
    const metadata = det.data || {};
    const concepto = metadata.concepto || det.textoPlano || 'Cargo Extra';
    const metodo = normalizarMetodoPago(metadata.metodo_pago);
    const nro_recibo = metadata.nro_recibo;
    const nro_operacion = metadata.nro_operacion;
    return {
      id: pag.id,
      profile_id: pag.profile_id,
      numero_documento: pag.numero_documento,
      is_cargo_extra: true,
      concepto,
      nro_cuota: `Cargo Extra (${concepto})`,
      num_credito: 99,
      monto: Number(pag.monto || 0),
      metodo,
      nro_recibo,
      nro_operacion,
      estado: pag.estado || 'APROBADO',
      created_at: pag.created_at,
      cuotas: [],
      total_pagado: Number(pag.monto || 0),
      total_deuda: 0
    };
  }

  let num_credito = pag.num_credito || 1;
  let cuotas = [
    pag.cuota_01 || pag['cuota 01'] || '0',
    pag.cuota_02 || pag['cuota 02'] || 'no corresponde',
    pag.cuota_03 || pag['cuota 03'] || 'no corresponde',
    pag.cuota_04 || pag['cuota 04'] || 'no corresponde',
    pag.cuota_05 || pag['cuota 05'] || 'no corresponde',
    pag.cuota_06 || pag['cuota 06'] || 'no corresponde'
  ];
  let total_pagado = Number(pag.total_pagado || pag['total pagado'] || 0);
  let explicitDeuda: number | undefined = undefined;
  let parsedFromMetodo = false;
  let plan_cuotas: string[] | null = null;
  let nro_pagare: string | undefined = pag.nro_pagare || undefined;
  let paquete: string | null = pag.paquete_id || null;
  let paquete_nombre: string | null = pag.paquete_snapshot?.nombre || null;
  let nro_recibo: string | undefined = pag.nro_recibo || undefined;
  let nro_operacion: string | undefined = pag.nro_operacion || undefined;
  let comprobante: string | undefined = pag.comprobante || undefined;
  let cuotas_recibos: Record<number, { nro_recibo?: string; nro_operacion?: string; fecha?: string; metodo?: string }> = {};
  let fechas_vencimiento: string[] | null = null;

  if (det.data) {
    const parsed = det.data;
    num_credito = parsed.num_pagare ?? parsed.num_credito ?? num_credito;
      if (parsed.nro_pagare) nro_pagare = parsed.nro_pagare;
      if (parsed.paquete) paquete = parsed.paquete;
      if (parsed.paquete_nombre) paquete_nombre = parsed.paquete_nombre;
      if (parsed.cuotas_recibos && typeof parsed.cuotas_recibos === 'object') {
        cuotas_recibos = { ...parsed.cuotas_recibos };
      }
      if (Array.isArray(parsed.fechas_vencimiento)) {
        fechas_vencimiento = parsed.fechas_vencimiento;
      }
      if (parsed.ultimo_pago?.nro_recibo) nro_recibo = parsed.ultimo_pago.nro_recibo;
      if (parsed.ultimo_pago?.nro_operacion) nro_operacion = parsed.ultimo_pago.nro_operacion;
      if (parsed.ultimo_pago?.comprobante) comprobante = parsed.ultimo_pago.comprobante;
      if (Array.isArray(parsed.cuotas)) {
        cuotas = parsed.cuotas;
        parsedFromMetodo = true;
      }
      if (Array.isArray(parsed.plan_cuotas)) {
        plan_cuotas = parsed.plan_cuotas;
      }
      if (parsed.total_pagado !== undefined) {
        total_pagado = Number(parsed.total_pagado);
      }
      if (parsed.total_deuda !== undefined) {
        explicitDeuda = Number(parsed.total_deuda);
      }
  }

  if (!parsedFromMetodo) {
    const auditEntry = (auditLogs || []).find((a: any) => a.detalles?.pago_id === pag.id);
    if (auditEntry?.detalles) {
      num_credito = auditEntry.detalles.num_credito || num_credito;
      cuotas = auditEntry.detalles.cuotas || cuotas;
      if (auditEntry.detalles.nro_pagare) nro_pagare = auditEntry.detalles.nro_pagare;
      if (Array.isArray(auditEntry.detalles.plan_cuotas)) plan_cuotas = auditEntry.detalles.plan_cuotas;
      if (Array.isArray(auditEntry.detalles.fechas_vencimiento)) fechas_vencimiento = auditEntry.detalles.fechas_vencimiento;
      if (auditEntry.detalles.cuotas_recibos && typeof auditEntry.detalles.cuotas_recibos === 'object') {
        cuotas_recibos = { ...auditEntry.detalles.cuotas_recibos };
      }
      if (auditEntry.detalles.total_pagado !== undefined) total_pagado = Number(auditEntry.detalles.total_pagado);
      if (auditEntry.detalles.total_deuda !== undefined) explicitDeuda = Number(auditEntry.detalles.total_deuda);
    }
  }

  // Reconciliación forense desde audit_logs para cuotas pagadas que no tengan recibo registrado en el JSON
  const studentAudits = (auditLogs || [])
    .filter((a: any) => (a.detalles?.pago_id === pag.id || a.detalles?.numero_documento === pag.numero_documento) && a.accion === 'CUOTA_VALIDADA_MANUAL')
    .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  cuotas.forEach((val, idx) => {
    if (val !== 'no corresponde' && Number(val) > 0) {
      if (!cuotas_recibos[idx] || !cuotas_recibos[idx].nro_recibo) {
        // Buscar en auditoría si hubo un pago explícito para este cuota_index o en orden de eventos
        const auditMatch = studentAudits.find((a: any) => a.detalles?.cuota_index === idx) || studentAudits[idx];
        if (auditMatch?.detalles?.nro_recibo) {
          cuotas_recibos[idx] = {
            nro_recibo: auditMatch.detalles.nro_recibo,
            nro_operacion: auditMatch.detalles.nro_operacion || null,
            fecha: auditMatch.created_at
          };
        } else if (idx === 0 && pag.nro_recibo && !Object.values(cuotas_recibos).some(r => r.nro_recibo === pag.nro_recibo)) {
          // Si es la cuota 0 y el recibo general no está asignado a otra cuota
          cuotas_recibos[idx] = {
            nro_recibo: pag.nro_recibo,
            nro_operacion: pag.nro_operacion || null,
            fecha: pag.created_at
          };
        }
      }
    }
  });

  // Asegurar fechas de vencimiento dinámicas por defecto
  const cuotasActivasTotal = cuotas.filter(c => c !== 'no corresponde').length;
  if (!fechas_vencimiento || fechas_vencimiento.length === 0) {
    fechas_vencimiento = calcularFechasVencimientoPorDefecto(pag.created_at, Math.max(1, cuotasActivasTotal));
  }

  const montoBase = Number(pag.monto || 0);
  const detalleCuadraConMonto =
    explicitDeuda !== undefined &&
    total_pagado >= 0 &&
    explicitDeuda >= 0 &&
    montoBase > 0 &&
    Math.abs((total_pagado + explicitDeuda) - montoBase) < 0.01;

  if (Array.isArray(cuotas) && !detalleCuadraConMonto) {
    const sumCuotasPagadas = cuotas.reduce((sum: number, val: string) => {
      return val !== 'no corresponde' ? sum + (Number(val) || 0) : sum;
    }, 0);
    if (sumCuotasPagadas > 0 || total_pagado === 0) {
      total_pagado = sumCuotasPagadas;
    }
  }

  let total_deuda = explicitDeuda !== undefined
    ? explicitDeuda
    : Math.max(0, montoBase - total_pagado);

  const montoTotal = detalleCuadraConMonto
    ? montoBase
    : Math.max(montoBase, total_pagado + total_deuda);

  return {
    id: pag.id,
    profile_id: pag.profile_id,
    numero_documento: pag.numero_documento,
    num_credito,
    paquete,
    paquete_nombre,
    nro_pagare,
    nro_recibo,
    nro_operacion,
    comprobante,
    monto: montoTotal,
    metodo: det.textoPlano ? normalizarMetodoPago(det.textoPlano) : null,
    estado: total_deuda === 0 ? 'Completado' : (pag.estado || 'Pendiente'),
    created_at: pag.created_at,
    cuotas,
    plan_cuotas,
    cuotas_recibos,
    fechas_vencimiento,
    'cuota 01': cuotas[0],
    'cuota 02': cuotas[1],
    'cuota 03': cuotas[2],
    'cuota 04': cuotas[3],
    'cuota 05': cuotas[4],
    'cuota 06': cuotas[5],
    cuota_01: cuotas[0],
    cuota_02: cuotas[1],
    cuota_03: cuotas[2],
    cuota_04: cuotas[3],
    cuota_05: cuotas[4],
    cuota_06: cuotas[5],
    total_pagado,
    total_deuda,
    'total pagado': total_pagado,
    'total deuda': total_deuda
  };
}

export async function GET(request?: Request) {
  try {
    const url = request ? new URL(request.url) : null;
    const forceFresh = url?.searchParams.get('fresh') === 'true';

    if (!forceFresh && estudiantesCache && Date.now() - estudiantesCache.timestamp < ESTUDIANTES_TTL) {
      return NextResponse.json(estudiantesCache.data, {
        headers: {
          'Cache-Control': 'private, max-age=15, stale-while-revalidate=30',
          'X-Cache': 'HIT'
        }
      });
    }

    const admin = createAdminClient();
    
    // Consultar perfiles activos (estudiantes o cuentas administrativas con acceso dual)
    const { data: rawProfiles, error } = await admin
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error al consultar profiles:', error);
      return NextResponse.json({ estudiantes: [], error: error.message }, { status: 500 });
    }

    const profiles = (rawProfiles || []).filter((p: any) => {
      const rolesObj = p.roles && typeof p.roles === 'object' ? p.roles : null;
      if (rolesObj) {
        return rolesObj.academico === 'ESTUDIANTE';
      }
      return Boolean(p.paquete_adquirido);
    });

    // Consultar filas de créditos y cargos en public.pagos
    const { data: pagos } = await admin
      .from('pagos')
      .select('*')
      .order('created_at', { ascending: true });
    const { obtenerConfiguracionPaquetes } = await import('@/lib/services/paquetesService');
    const paquetesConfigurados = Object.values(await obtenerConfiguracionPaquetes().catch(() => ({} as Record<string, any>)));

    // Consultar logs de audit para metadata de créditos
    const { data: auditLogs } = await admin
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false });

    // Consultar notas_modulos, catálogo oficial y avatars en Supabase Storage
    const [{ data: notasModulosRows }, { data: catalogoRows }, { data: avatarFolders }] = await Promise.all([
      admin
        .from('notas_modulos')
        .select('id, numero_documento, diplomado_numero, diplomado_nombre, tipo_programa, modulo_numero, modulo_nombre, nota, estado, updated_at')
        .order('updated_at', { ascending: false }),
      admin
        .from('diplomados_y_cursos')
        .select('id, codigo, titulo, tipo'),
      admin.storage.from('avatars').list().catch(() => ({ data: [] }))
    ]);

    const avatarUserIds = new Set(((avatarFolders as any[]) || []).map((f: any) => f.name));
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://wluuomwkxywpfotbngwf.supabase.co';

    const notasPorDni = new Map<string, any[]>();
    (notasModulosRows || []).forEach((n: any) => {
      const k = String(n.numero_documento || '').trim();
      if (!k) return;
      if (!notasPorDni.has(k)) notasPorDni.set(k, []);
      notasPorDni.get(k)!.push(n);
    });

    const catalogoByTitulo = new Map<string, any>();
    (catalogoRows || []).forEach((c: any) => {
      if (c.titulo) {
        catalogoByTitulo.set(normKey(c.titulo), c);
        catalogoByTitulo.set(stripDipPrefixNorm(c.titulo), c);
      }
    });

    // Mapear estudiantes con soporte de múltiples créditos
    const estudiantes = (profiles || []).map((p: any) => {
      const esContado = String(p.paquete_adquirido || '').includes('CONTADO') || p.tipo_pago === 'CONTADO';

      const rawPagosAlumno = (pagos || []).filter((pag: any) => pag.profile_id === p.id || pag.numero_documento === p.numero_documento);
      const vigenciaAcceso = evaluarVigenciaAccesoEstudiante(p, rawPagosAlumno, paquetesConfigurados as any[]);

      const parsedRows = rawPagosAlumno.map((pag: any) => parseCreditoRow(pag, auditLogs || []));
      
      const creditosAlumno = parsedRows.filter((r: any) => !r.is_cargo_extra);
      creditosAlumno.sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());
      const diplomadosPerfil = parseDiplomadosFromProfile(p);
      creditosAlumno.forEach((cred: any, idx: number) => {
        cred.programa = cred.programa || diplomadosPerfil[idx]?.titulo || diplomadosPerfil[idx]?.slug || p.diplomado_1 || '';
      });

      const cargosExtras = parsedRows.filter((r: any) => r.is_cargo_extra);

      const montoTotalPrograma = creditosAlumno.reduce((acc, c) => acc + c.monto, 0);
      const montoTotalPagado = creditosAlumno.reduce((acc, c) => acc + c.total_pagado, 0);
      const deudaTotalPendiente = creditosAlumno.reduce((acc, c) => acc + c.total_deuda, 0);

      const totalCuotasAplicables = creditosAlumno.reduce(
        (acc, c) => acc + c.cuotas.filter((val: string) => val !== 'no corresponde').length,
        0
      );
      const cuotasPagadas = creditosAlumno.reduce((acc, c) => {
        const cuotasActivas = c.cuotas.filter((val: string) => val !== 'no corresponde');
        // Si el contrato ya no tiene deuda (o es de S/ 0.00), todas sus cuotas aplicables se consideran cubiertas.
        if (Number(c.total_deuda || 0) <= 0) {
          return acc + cuotasActivas.length;
        }
        return acc + cuotasActivas.filter((val: string) => Number(val) > 0).length;
      }, 0);
      const cuotasPendientes = Math.max(0, totalCuotasAplicables - cuotasPagadas);
      // Mapeo detallado de historial de transacciones individuales
      const historialTransacciones: any[] = [];
      creditosAlumno.forEach((cred: any) => {
        const cuotasAplicablesCredito = cred.cuotas.filter((val: string) => val !== 'no corresponde').length;
        const programaCredito = cred.programa || cred.diplomado_1 || p.diplomado_1 || 'Programa';
        (cred.cuotas || []).forEach((cVal: string, cIdx: number) => {
          if (cVal !== 'no corresponde' && Number(cVal) > 0) {
            const reciboCuota = cred.cuotas_recibos?.[cIdx] || {};
            historialTransacciones.push({
              id: cred.id,
              numero_documento: p.numero_documento,
              estudiante_nombre: `${p.nombres} ${p.apellidos}`,
              num_credito: cred.num_credito,
              cuota_index: cIdx,
              nro_cuota: `Cuota 0${cIdx + 1} de 0${cred.cuotas.filter((x: string) => x !== 'no corresponde').length}`,
              concepto: cuotasAplicablesCredito === 1
                ? `Cuota única - ${programaCredito}`
                : `Cuota ${String(cIdx + 1).padStart(2, '0')} - ${programaCredito}`,
              monto: Number(cVal),
              metodo: normalizarMetodoPago(reciboCuota.metodo),
              comprobante: reciboCuota.nro_recibo || undefined,
              nro_operacion: reciboCuota.nro_operacion || undefined,
              fecha: reciboCuota.fecha || cred.created_at,
              estado: 'APROBADO'
            });
          }
        });
      });

      cargosExtras.forEach((cg: any) => {
        historialTransacciones.push({
          id: cg.id,
          numero_documento: p.numero_documento,
          estudiante_nombre: `${p.nombres} ${p.apellidos}`,
          is_cargo_extra: true,
          nro_cuota: `Cargo Extra (${cg.concepto})`,
          concepto: cg.concepto || 'Examen Sustitutorio',
          monto: Number(cg.monto || 0),
          metodo: cg.metodo || null,
          comprobante: cg.nro_recibo || undefined,
          nro_operacion: cg.nro_operacion || undefined,
          fecha: cg.created_at,
          estado: cg.estado || 'APROBADO'
        });
      });

      let estado = 'Al día';
      if (creditosAlumno.length === 0) {
        estado = p.bloqueado ? 'Bloqueado por sistema' : 'Sin plan de pagos registrado';
      } else if (deudaTotalPendiente === 0 || (esContado && cuotasPagadas >= 1)) {
        estado = 'Constancia de no adeudo';
      } else if (p.bloqueado) {
        estado = 'Bloqueado por sistema';
      } else if (p.prorroga_hasta) {
        const fechaProrroga = new Date(p.prorroga_hasta);
        const hoy = new Date();
        estado = fechaProrroga >= hoy ? 'Prórroga activa' : 'Prórroga vencida';
      } else if (cuotasPendientes > 0) {
        estado = 'Deuda activa';
      }

      let nivelRiesgoChurn = 'BAJO';
      if (creditosAlumno.length === 0) {
        nivelRiesgoChurn = p.bloqueado ? 'CRÍTICO' : 'BAJO';
      } else if (p.bloqueado || estado === 'Prórroga vencida') {
        nivelRiesgoChurn = 'CRÍTICO';
      } else if (cuotasPendientes >= 2) {
        nivelRiesgoChurn = 'ALTO';
      } else if (cuotasPendientes === 1) {
        nivelRiesgoChurn = 'MEDIO';
      }

      // Parser JSON de Diplomados, Cursos y créditos reales desde pagos
      const parsedDiplomados = parseDiplomadosFromProfile(p);
      let credDipBasePagos = 0;
      let credCurBasePagos = 0;
      let credDipAdicPagos = 0;
      let credCurAdicPagos = 0;
      let dipRenovablesPagos = false;
      let tieneCreditosEnPagos = false;
      for (const pag of rawPagosAlumno) {
        if (!pag || pag.is_cargo_extra) continue;
        const credCol = pag.creditos && typeof pag.creditos === 'object' ? pag.creditos : null;
        const snap = pag.paquete_snapshot && typeof pag.paquete_snapshot === 'object' ? pag.paquete_snapshot : null;
        if (credCol && (credCol.diplomados !== undefined || credCol.cursos !== undefined)) {
          tieneCreditosEnPagos = true;
          const adicDip = Math.max(0, Number(credCol.diplomados_adicionales ?? 0));
          const adicCur = Math.max(0, Number(credCol.cursos_adicionales ?? 0));
          const totalDip = Math.max(0, Number(credCol.diplomados ?? 0));
          const totalCur = Math.max(0, Number(credCol.cursos ?? 0));
          credDipAdicPagos += adicDip;
          credCurAdicPagos += adicCur;
          credDipBasePagos += Math.max(0, totalDip - adicDip);
          credCurBasePagos += Math.max(0, totalCur - adicCur);
          if (credCol.diplomados_renovables) dipRenovablesPagos = true;
        } else if (snap && (snap.creditosDiplomados !== undefined || snap.creditosCursos !== undefined)) {
          tieneCreditosEnPagos = true;
          credDipBasePagos += Math.max(0, Number(snap.creditosDiplomados ?? 0));
          credCurBasePagos += Math.max(0, Number(snap.creditosCursos ?? 0));
          if (snap.diplomadosRenovables) dipRenovablesPagos = true;
        }
      }
      const cupos = parseCuposCreditosFromProfile(p, tieneCreditosEnPagos ? {
        creditosDiplomadosBase: credDipBasePagos,
        creditosCursosBase: credCurBasePagos,
        diplomadosRenovables: dipRenovablesPagos,
      } : {
        creditosDiplomadosBase: 0,
        creditosCursosBase: 0,
        diplomadosRenovables: false,
      });
      if (tieneCreditosEnPagos) {
        cupos.diplomados.adicionales = credDipAdicPagos;
        cupos.cursos.adicionales = credCurAdicPagos;
      }
      const parsedCursos = parseCursosFromProfile(p);
      const notasAlumno = notasPorDni.get(String(p.numero_documento || '').trim()) || [];

      // Enriquecer módulos de diplomados con intentos reales guardados en notas_modulos
      parsedDiplomados.forEach((d: any) => {
        const catDip = catalogoByTitulo.get(normKey(d.titulo)) || catalogoByTitulo.get(stripDipPrefixNorm(d.titulo));
        if (catDip?.titulo) d.titulo = catDip.titulo;
        if (!d.codigo && catDip?.codigo) d.codigo = catDip.codigo;
        const dipCodeNorm = normKey(d.codigo || catDip?.codigo);
        const dipTitleNorm = stripDipPrefixNorm(d.titulo);

        if (Array.isArray(d.modulos)) {
          d.modulos.forEach((m: any, mIdx: number) => {
            const modNum = mIdx + 1;
            const modCodeNorm = normKey(m.codigo || m.id);
            const notaMatch = notasAlumno.find((n: any) => {
              const tipo = String(n.tipo_programa || '').toLowerCase();
              const numUpper = String(n.diplomado_numero || '').toUpperCase();
              if (tipo && tipo !== 'diplomado' && !numUpper.startsWith('DIP')) return false;
              const matchesDip =
                (dipCodeNorm && normKey(n.diplomado_numero) === dipCodeNorm) ||
                (dipTitleNorm && stripDipPrefixNorm(n.diplomado_nombre) === dipTitleNorm);
              if (!matchesDip) return false;
              return (
                Number(n.modulo_numero) === modNum ||
                (modCodeNorm && normKey(n.modulo_nombre) === modCodeNorm)
              );
            });

            if (notaMatch) {
              m.nota = Number(notaMatch.nota ?? 0);
              (m as any).rendido = true;
              m.completado = Boolean(m.completado || notaMatch.estado === 'APROBADO' || Number(notaMatch.nota) >= 12);
              (m as any).fecha_examen = notaMatch.updated_at;
            }
          });
        }
      });

      // Enriquecer cursos y talleres con código oficial del catálogo y sus intentos en notas_modulos
      parsedCursos.forEach((c: any) => {
        const prevCodeNorm = normKey(c.codigo);
        const catItem = catalogoByTitulo.get(normKey(c.titulo)) || catalogoByTitulo.get(stripDipPrefixNorm(c.titulo));
        if (catItem) {
          if (catItem.codigo) c.codigo = catItem.codigo;
          if (!c.id && catItem.id) c.id = catItem.id;
          if (!c.tipo && catItem.tipo) c.tipo = catItem.tipo.toUpperCase();
        }
        const cCodeNorm = normKey(c.codigo);
        const cIdNorm = normKey(c.id);
        const cTitleNorm = normKey(c.titulo);

        const notaMatch = notasAlumno.find((n: any) => {
          const nNumNorm = normKey(n.diplomado_numero);
          const nTitleNorm = normKey(n.diplomado_nombre);
          return (
            (cCodeNorm && nNumNorm === cCodeNorm) ||
            (prevCodeNorm && nNumNorm === prevCodeNorm) ||
            (cIdNorm && nNumNorm === cIdNorm) ||
            (cTitleNorm && nTitleNorm === cTitleNorm)
          );
        });

        if (notaMatch) {
          c.nota = Number(notaMatch.nota ?? 0);
          (c as any).rendido = true;
          c.completado = Boolean(c.completado || notaMatch.estado === 'APROBADO' || Number(notaMatch.nota) >= 12);
          (c as any).fecha_examen = notaMatch.updated_at;
        }
      });

      const diplomadosLista = parsedDiplomados.map(d => d.titulo);

      // Avance real calculado desde módulos completados del diplomado principal
      const dipPrincipal = parsedDiplomados[0];
      let avanceCalculado = 0;
      if (dipPrincipal && Array.isArray(dipPrincipal.modulos) && dipPrincipal.modulos.length > 0) {
        const completados = dipPrincipal.modulos.filter(m => m.completado).length;
        avanceCalculado = Math.round((completados / dipPrincipal.modulos.length) * 100);
      } else {
        avanceCalculado = p.avance_porcentaje ?? 0;
      }

      return {
        id: p.id,
        numero_documento: p.numero_documento,
        tipo_documento: normalizarTipoDocumento(p.tipo_documento),
        nombres: p.nombres,
        apellidos: p.apellidos,
        email: p.email,
        telefono: p.telefono || 'Sin teléfono',
        foto_perfil: p.foto_perfil || (avatarUserIds.has(p.id) ? `${supabaseUrl}/storage/v1/object/public/avatars/${p.id}/avatar.jpg` : null),
        role: getPrimaryRoleFromProfile(p),
        roles: p.roles || null,
        paquete_adquirido:
          creditosAlumno[creditosAlumno.length - 1]?.paquete ||
          creditosAlumno[0]?.paquete ||
          p.paquete_adquirido ||
          null,
        cuotas_pagadas: cuotasPagadas,
        cuotas_totales: totalCuotasAplicables,
        monto_cuota: creditosAlumno[0] ? (creditosAlumno[0].monto / Math.max(1, creditosAlumno[0].cuotas.filter(x => x !== 'no corresponde').length)) : 0,
        monto_total_programa: montoTotalPrograma,
        monto_total_pagado: montoTotalPagado,
        deuda_total_pendiente: deudaTotalPendiente,
        cuotas_pendientes: cuotasPendientes,
        estado,
        bloqueado: Boolean(p.bloqueado),
        prorroga_hasta: p.prorroga_hasta || null,
        fecha_fin_acceso: vigenciaAcceso.fechaVencimiento,
        nivel_riesgo_churn: nivelRiesgoChurn,
        diplomado_actual:
          parsedDiplomados[0]?.titulo ||
          parsedCursos.find((c: any) => !c?.esRegalo)?.titulo ||
          parsedCursos[0]?.titulo ||
          null,
        diplomados_json: parsedDiplomados,
        cursos_json: parsedCursos,
        diplomados_lista: diplomadosLista,
        cupos_creditos: cupos,
        creditos_extra_diplomados: cupos.diplomados.adicionales,
        creditos_extra_cursos: cupos.cursos.adicionales,
        fecha_nacimiento: p.fecha_nacimiento || null,
        residencia: p.residencia || null,
        avance_porcentaje: avanceCalculado,
        nota_promedio: p.nota_promedio ?? 0,
        ultima_conexion: p.ultima_conexion || null,
        debe_cambiar_password: Boolean(p.debe_cambiar_password),
        dias_inactivo: p.ultima_conexion ? calcularDiasInactivo(p.ultima_conexion) : (p.dias_inactivo ?? (p.bloqueado ? 14 : null)),
        mes_inscripcion: p.mes_inscripcion || (p.created_at ? new Date(p.created_at).toLocaleDateString('es-PE', { month: 'long' }) : null),
        created_at: p.created_at || null,
        canal_adquisicion: p.canal_adquisicion || null,
        creditos: creditosAlumno,
        cargos_extras: cargosExtras,
        historial_pagos: historialTransacciones
      };
    });

    const payload = { estudiantes, siguiente_recibo: obtenerSiguienteCorrelativo(pagos || [], auditLogs || []) };
    estudiantesCache = { data: payload, timestamp: Date.now() };

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'private, max-age=15, stale-while-revalidate=30',
        'X-Cache': 'MISS'
      }
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al obtener estudiantes' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    invalidateEstudiantesCache();
    const body = await request.json();
    const { studentId, numero_documento, action, diplomados, cursos } = body;

    const admin = createAdminClient();

    if (action === 'set_password') {
      const { new_password, exigir_cambio } = body;
      const passwordClean = String(new_password || '').trim();
      if (passwordClean.length < 8) {
        return NextResponse.json({ error: 'La contraseña debe tener al menos 8 caracteres.' }, { status: 400 });
      }

      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else if (numero_documento) profileQuery = profileQuery.eq('numero_documento', numero_documento);
      else return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });

      const { data: currentProfile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !currentProfile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      const { data: authUserData, error: getUserErr } = await admin.auth.admin.getUserById(currentProfile.id);
      if (getUserErr || !authUserData?.user) {
        const userEmail = currentProfile.email || `${currentProfile.numero_documento || currentProfile.numero_documento}@edumin.pe`;
        const { error: createAuthErr } = await admin.auth.admin.createUser({
          id: currentProfile.id,
          email: userEmail,
          password: passwordClean,
          email_confirm: true,
          user_metadata: {
            nombres: currentProfile.nombres,
            apellidos: currentProfile.apellidos,
            dni: currentProfile.numero_documento || currentProfile.numero_documento,
          },
        });
        if (createAuthErr) {
          return NextResponse.json({ error: `Error sincronizando acceso en Auth: ${createAuthErr.message}` }, { status: 500 });
        }
      } else {
        const { error: updAuthErr } = await admin.auth.admin.updateUserById(currentProfile.id, {
          password: passwordClean,
        });
        if (updAuthErr) {
          return NextResponse.json({ error: `Error actualizando contraseña en Auth: ${updAuthErr.message}` }, { status: 500 });
        }
      }

      const { data: updated, error: updProfErr } = await admin
        .from('profiles')
        .update({
          contrasena: passwordClean,
          debe_cambiar_password: Boolean(exigir_cambio),
        })
        .eq('id', currentProfile.id)
        .select()
        .single();

      if (updProfErr) {
        return NextResponse.json({ error: `Contraseña actualizada en Auth, pero falló en perfil: ${updProfErr.message}` }, { status: 500 });
      }

      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'CONTRASENA_ACTUALIZADA_ADMIN',
          detalles: {
            profile_id: currentProfile.id,
            numero_documento: currentProfile.numero_documento || currentProfile.numero_documento,
            exigir_cambio: Boolean(exigir_cambio),
          },
        });
      } catch {
        // ignore
      }

      return NextResponse.json({ success: true, estudiante: updated });
    }

    if (action === 'toggle_estado_cuenta') {
      const { bloqueado } = body;
      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else if (numero_documento) profileQuery = profileQuery.eq('numero_documento', numero_documento);
      else return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });

      const { data: currentProfile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !currentProfile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      const nuevoBloqueado = bloqueado !== undefined ? Boolean(bloqueado) : !Boolean(currentProfile.bloqueado);
      const { data: updated, error: updErr } = await admin
        .from('profiles')
        .update({ bloqueado: nuevoBloqueado })
        .eq('id', currentProfile.id)
        .select()
        .single();

      if (updErr) {
        return NextResponse.json({ error: `Error cambiando estado de cuenta: ${updErr.message}` }, { status: 500 });
      }

      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: nuevoBloqueado ? 'CUENTA_DESACTIVADA_ADMIN' : 'CUENTA_ACTIVADA_ADMIN',
          detalles: {
            profile_id: currentProfile.id,
            numero_documento: currentProfile.numero_documento || currentProfile.numero_documento,
            bloqueado: nuevoBloqueado,
          },
        });
      } catch {
        // ignore
      }

      return NextResponse.json({ success: true, estudiante: updated, bloqueado: nuevoBloqueado });
    }

    if (action === 'update_perfil') {
      const { nombres, apellidos, new_dni_ce, numero_documento, tipo_documento, email, telefono, fecha_nacimiento, paquete_adquirido, bloqueado, prorroga_hasta, role, residencia } = body;

      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else if (numero_documento) profileQuery = profileQuery.eq('numero_documento', numero_documento);
      else return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });

      const { data: currentProfile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !currentProfile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      const updateData: any = {};
      if (nombres !== undefined) updateData.nombres = String(nombres).trim();
      if (apellidos !== undefined) updateData.apellidos = String(apellidos).trim();
      const nuevoNumDoc = String(numero_documento !== undefined ? numero_documento : (new_dni_ce !== undefined ? new_dni_ce : '')).trim();
      if (nuevoNumDoc) {
        updateData.numero_documento = nuevoNumDoc;
        updateData.numero_documento = nuevoNumDoc;
      }
      if (tipo_documento !== undefined) {
        const tDoc = normalizarTipoDocumento(tipo_documento);
        const errorDocumento = validarNumeroDocumento(nuevoNumDoc, tDoc);
        if (errorDocumento) return NextResponse.json({ error: errorDocumento }, { status: 400 });
        updateData.tipo_documento = tDoc;
      }
      if (email !== undefined) updateData.email = String(email).trim().toLowerCase();
      if (telefono !== undefined) {
        const telTrim = String(telefono).trim();
        if (telTrim && !tieneCodigoPaisCelular(telTrim)) {
          return NextResponse.json(
            { error: 'El número de celular debe incluir el código de país (ej. +51 987654321).' },
            { status: 400 }
          );
        }
        updateData.telefono = telTrim;
      }
      if (fecha_nacimiento !== undefined) updateData.fecha_nacimiento = fecha_nacimiento ? String(fecha_nacimiento).trim() : null;
      if (residencia !== undefined) updateData.residencia = residencia ? String(residencia).trim() : null;
      if (paquete_adquirido !== undefined || prorroga_hasta !== undefined) {
        const { data: pagosContratoList } = await admin
          .from('pagos')
          .select('id, paquete_id, creditos, paquete_snapshot, fecha_vencimiento, detalle_financiero')
          .eq('profile_id', currentProfile.id)
          .order('created_at', { ascending: false });

        const ultimoContrato = (pagosContratoList || []).find((p: any) => {
          const det = p.detalle_financiero;
          if (det && typeof det === 'object') return String(det.tipo || '').toUpperCase() !== 'CARGO_EXTRA';
          return !String(det || '').startsWith('CARGO_EXTRA|');
        });

        if (ultimoContrato?.id) {
          const pagoUpd: Record<string, any> = {};
          if (paquete_adquirido !== undefined) {
            const nuevoPkg = String(paquete_adquirido).trim().toUpperCase();
            if (nuevoPkg && nuevoPkg !== String(ultimoContrato.paquete_id || '').toUpperCase()) {
              const { obtenerConfiguracionPaquetes } = await import('@/lib/services/paquetesService');
              const paquetesMap = await obtenerConfiguracionPaquetes().catch(() => ({} as Record<string, any>));
              const nuevaCfg = paquetesMap[nuevoPkg];
              pagoUpd.paquete_id = nuevoPkg;
              if (nuevaCfg) {
                pagoUpd.creditos = {
                  diplomados: Number(nuevaCfg.creditosDiplomados ?? 0),
                  cursos: Number(nuevaCfg.creditosCursos ?? 0),
                  diplomados_renovables: Boolean(nuevaCfg.diplomadosRenovables),
                };
                pagoUpd.paquete_snapshot = {
                  id: nuevoPkg,
                  nombre: nuevaCfg.nombre || nuevoPkg,
                  creditosDiplomados: Number(nuevaCfg.creditosDiplomados ?? 0),
                  creditosCursos: Number(nuevaCfg.creditosCursos ?? 0),
                  duracionMeses: Number(nuevaCfg.duracionMeses ?? 12),
                  diplomadosRenovables: Boolean(nuevaCfg.diplomadosRenovables),
                  incluyeModulares: nuevaCfg.incluyeModulares !== false,
                  certCip: Boolean(nuevaCfg.certCip),
                  certInternacional: Boolean(nuevaCfg.certInternacional),
                  bolsaTrabajoRegular: nuevaCfg.bolsaTrabajoRegular !== false,
                  bolsaTrabajoExclusiva: Boolean(nuevaCfg.bolsaTrabajoExclusiva),
                  dreambuilder: nuevaCfg.dreambuilder !== false,
                };
              }
            }
          }
          if (prorroga_hasta !== undefined && prorroga_hasta) {
            pagoUpd.fecha_vencimiento = String(prorroga_hasta).split('T')[0];
          }
          if (Object.keys(pagoUpd).length > 0) {
            await admin.from('pagos').update(pagoUpd).eq('id', ultimoContrato.id);
          }
        }
      }
      if (bloqueado !== undefined) updateData.bloqueado = Boolean(bloqueado);
      if (role !== undefined && ['ESTUDIANTE', 'ADMIN', 'DOCENTE', 'SUPERADMIN'].includes(String(role).trim().toUpperCase())) {
        const upperRole = String(role).trim().toUpperCase();
        const curRoles = (currentProfile.roles && typeof currentProfile.roles === 'object') ? currentProfile.roles : {};
        updateData.roles = {
          administrativo: (upperRole === 'ADMIN' || upperRole === 'SUPERADMIN') ? upperRole : null,
          academico: upperRole === 'DOCENTE' ? 'DOCENTE' : (curRoles.academico || 'ESTUDIANTE'),
        };
      }

      let { data: updated, error: updateErr } = await admin
        .from('profiles')
        .update(updateData)
        .eq('id', currentProfile.id)
        .select()
        .single();

      // Si falla porque la columna residencia aún no existe en Supabase, reintentar sin residencia
      if (updateErr && updateErr.message?.includes('residencia')) {
        delete updateData.residencia;
        const retryResult = await admin
          .from('profiles')
          .update(updateData)
          .eq('id', currentProfile.id)
          .select()
          .single();
        updated = retryResult.data;
        updateErr = retryResult.error;
      }

      if (updateErr) {
        return NextResponse.json({ error: `Error al actualizar perfil: ${updateErr.message}` }, { status: 500 });
      }

      // Sincronizar datos de identidad con certificados ya emitidos
      const oldDniPerfil = String(currentProfile.numero_documento || '').trim();
      const certUpdates: Record<string, any> = {};
      if (updateData.nombres !== undefined || updateData.apellidos !== undefined) {
        const nombreCompletoFinal = `${updated?.nombres ?? currentProfile.nombres ?? ''} ${updated?.apellidos ?? currentProfile.apellidos ?? ''}`.trim();
        if (nombreCompletoFinal) certUpdates.estudiante_nombre = nombreCompletoFinal;
      }
      if (updateData.numero_documento !== undefined) {
        certUpdates.numero_documento = updateData.numero_documento;
      }
      if (updateData.tipo_documento !== undefined) {
        certUpdates.tipo_documento = updateData.tipo_documento;
      }
      if (Object.keys(certUpdates).length > 0 && (currentProfile.id || oldDniPerfil)) {
        try {
          certUpdates.profile_id = currentProfile.id;
          let certQuery = admin.from('certificaciones').update(certUpdates);
          if (currentProfile.id && oldDniPerfil) {
            certQuery = certQuery.or(`profile_id.eq.${currentProfile.id},numero_documento.eq.${oldDniPerfil}`);
          } else if (currentProfile.id) {
            certQuery = certQuery.eq('profile_id', currentProfile.id);
          } else {
            certQuery = certQuery.eq('numero_documento', oldDniPerfil);
          }
          await certQuery;
        } catch (certErr) {
          console.warn('No se pudieron sincronizar certificados previos tras actualizar perfil:', certErr);
        }
      }

      return NextResponse.json({ success: true, estudiante: updated });
    }

    if (action === 'update_creditos_extra') {
      const { creditos_extra_diplomados, creditos_extra_cursos } = body;

      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else if (numero_documento) profileQuery = profileQuery.eq('numero_documento', numero_documento);
      else return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });

      const { data: currentProfile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !currentProfile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      const extraDip = Math.max(0, Number(creditos_extra_diplomados) || 0);
      const extraCur = Math.max(0, Number(creditos_extra_cursos) || 0);

      const { data: pagosCredList } = await admin
        .from('pagos')
        .select('id, creditos, paquete_snapshot, detalle_financiero')
        .eq('profile_id', currentProfile.id)
        .order('created_at', { ascending: false });

      const contratosReales = (pagosCredList || []).filter((p: any) => {
        const det = p.detalle_financiero;
        if (det && typeof det === 'object') return String(det.tipo || '').toUpperCase() !== 'CARGO_EXTRA';
        return !String(det || '').startsWith('CARGO_EXTRA|');
      });

      const ultimoContratoCred = contratosReales[0];
      if (!ultimoContratoCred?.id) {
        return NextResponse.json({ error: 'El estudiante no tiene un contrato de paquete en pagos para asignar créditos adicionales.' }, { status: 400 });
      }

      // Descontar adicionales ya guardados en otros contratos para que el total del alumno sea idempotente
      let otrosAdicDip = 0;
      let otrosAdicCur = 0;
      for (const p of contratosReales.slice(1)) {
        const c = (p.creditos && typeof p.creditos === 'object') ? p.creditos : {};
        otrosAdicDip += Math.max(0, Number(c.diplomados_adicionales ?? 0));
        otrosAdicCur += Math.max(0, Number(c.cursos_adicionales ?? 0));
      }

      const curCred = (ultimoContratoCred.creditos && typeof ultimoContratoCred.creditos === 'object') ? ultimoContratoCred.creditos : {};
      const snap = (ultimoContratoCred.paquete_snapshot && typeof ultimoContratoCred.paquete_snapshot === 'object') ? ultimoContratoCred.paquete_snapshot : null;

      const prevAdicDip = Math.max(0, Number(curCred.diplomados_adicionales ?? 0));
      const prevAdicCur = Math.max(0, Number(curCred.cursos_adicionales ?? 0));

      const baseDip = snap?.creditosDiplomados !== undefined
        ? Math.max(0, Number(snap.creditosDiplomados))
        : Math.max(0, Number(curCred.diplomados ?? 0) - prevAdicDip);
      const baseCur = snap?.creditosCursos !== undefined
        ? Math.max(0, Number(snap.creditosCursos))
        : Math.max(0, Number(curCred.cursos ?? 0) - prevAdicCur);

      const adicDipEnUltimo = Math.max(0, extraDip - otrosAdicDip);
      const adicCurEnUltimo = Math.max(0, extraCur - otrosAdicCur);

      const nuevosCreditos = {
        ...curCred,
        diplomados: baseDip + adicDipEnUltimo,
        cursos: baseCur + adicCurEnUltimo,
        diplomados_adicionales: adicDipEnUltimo,
        cursos_adicionales: adicCurEnUltimo,
      };

      const { error: pagoUpdErr } = await admin
        .from('pagos')
        .update({ creditos: nuevosCreditos })
        .eq('id', ultimoContratoCred.id);

      if (pagoUpdErr) {
        return NextResponse.json({ error: `Error al actualizar créditos adicionales: ${pagoUpdErr.message}` }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        estudiante: currentProfile,
        creditos: nuevosCreditos,
      });
    }

    if (action === 'update_diplomados') {
      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else if (numero_documento) profileQuery = profileQuery.eq('numero_documento', numero_documento);
      else return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });

      const { data: currentProfile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !currentProfile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      const existingDiplomados = parseDiplomadosFromProfile(currentProfile);
      const existingMap = new Map<string, DiplomadoJSON>();
      existingDiplomados.forEach(d => {
        if (d.titulo) {
          existingMap.set(normKey(d.titulo), d);
          existingMap.set(stripDipPrefixNorm(d.titulo), d);
        }
        if (d.slug) existingMap.set(stripDipPrefixNorm(d.slug), d);
        if (d.id) existingMap.set(stripDipPrefixNorm(d.id), d);
      });

      let diplomadosListJson: DiplomadoJSON[] = [];

      if (Array.isArray(diplomados)) {
        diplomadosListJson = diplomados.map((titleStr: string) => {
          const title = String(titleStr).trim();
          const key = normKey(title);
          const strippedKey = stripDipPrefixNorm(title);
          const matchedExisting = existingMap.get(key) || existingMap.get(strippedKey);
          if (matchedExisting) {
            return {
              ...matchedExisting,
              titulo: title.replace(/^DIPLOMADO EN\s+/i, '').trim().toUpperCase()
            };
          }
          const matchedData = getDiplomadoByTitleOrSlug(title);
          const matchedTitle = matchedData?.titulo || title;
          const matchedSlug = matchedData?.slug || key;
          const modulosList = matchedData?.modulos && matchedData.modulos.length > 0
            ? matchedData.modulos.map((m: any, mIdx: number) => {
                const modCod = m.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
                return {
                  id: modCod,
                  codigo: modCod,
                  nombre: m.nombre || modCod,
                  completado: false
                };
              })
            : [
                { id: 'MÓDULO 01', codigo: 'MÓDULO 01', nombre: `MÓDULO 01 DE ${matchedTitle}`, completado: false },
                { id: 'MÓDULO 02', codigo: 'MÓDULO 02', nombre: `MÓDULO 02 DE ${matchedTitle}`, completado: false },
                { id: 'MÓDULO 03', codigo: 'MÓDULO 03', nombre: `MÓDULO 03 DE ${matchedTitle}`, completado: false }
              ];

          return {
            id: matchedSlug,
            codigo: (matchedData as any)?.codigo || undefined,
            titulo: matchedTitle,
            avance: 0,
            fecha_inscripcion: new Date().toISOString().split('T')[0],
            modulos: modulosList
          };
        });
      }

      const diplomadosSerialized = diplomadosListJson;
      const nuevosCuposCreditos = buildUpdatedCuposCreditos(currentProfile, {
        diplomadosCanjeados: diplomadosListJson.length
      });

      // Sincronizar automáticamente los talleres de regalo incluidos con los diplomados asignados:
      // Si se removió un diplomado o se cambió por otro, los talleres automáticos se actualizan
      // para que correspondan exactamente a los diplomados activos del alumno (sin duplicar talleres viejos)
      const cursosActuales = parseCursosFromProfile(currentProfile);
      const cursosLibresReales = cursosActuales.filter((c: any) => {
        const esTaller = String(c.tipo || '').toUpperCase() === 'TALLER' || 
          String(c.categoria || '').toLowerCase().includes('taller') ||
          c.id === TALLER_SOFT_SKILLS.id || c.id === TALLER_SEGURIDAD_BASADA.id ||
          c.codigo === TALLER_SOFT_SKILLS.codigo || c.codigo === TALLER_SEGURIDAD_BASADA.codigo ||
          Boolean(c.esRegalo);
        return !esTaller;
      });

      const talleresRegaloActivos: any[] = [];
      diplomadosListJson.forEach(d => {
        const tit = d.titulo || d.slug;
        if (tit) {
          const tRegalo = obtenerTallerParaDiplomado(tit);
          if (tRegalo && !talleresRegaloActivos.some(x => x.id === tRegalo.id || x.codigo === tRegalo.codigo)) {
            talleresRegaloActivos.push({
              id: tRegalo.id,
              codigo: tRegalo.codigo,
              titulo: tRegalo.titulo,
              categoria: tRegalo.categoria,
              duracion: tRegalo.duracion,
              horas: tRegalo.horas,
              tipo: 'TALLER',
              esRegalo: true,
              completado: false,
              avance: 0
            });
          }
        }
      });

      const cursosSincronizados = [...cursosLibresReales, ...talleresRegaloActivos];
      const cursosSerialized = cursosSincronizados;

      const { data: updated, error: updateErr } = await admin
        .from('profiles')
        .update({
          diplomados: diplomadosSerialized,
          cursos: cursosSerialized
        })
        .eq('id', currentProfile.id)
        .select()
        .single();

      if (updateErr) {
        return NextResponse.json({ error: `Error al actualizar diplomados: ${updateErr.message}` }, { status: 500 });
      }

      // Auditoría
      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'ACTUALIZAR_DIPLOMADOS_ESTUDIANTE',
          detalles: { studentId: updated.id, numero_documento: updated.numero_documento, diplomados: diplomadosListJson }
        });
      } catch (e) {
        console.error(e);
      }

      return NextResponse.json({ success: true, estudiante: updated });
    }

    if (action === 'update_cursos') {
      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else if (numero_documento) profileQuery = profileQuery.eq('numero_documento', numero_documento);
      else return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });

      const { data: currentProfile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !currentProfile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      // Cargar catálogo oficial desde Supabase + fallback local para asignar códigos reales (CUR-XX / TAL-XX)
      const { data: catDb } = await admin.from('diplomados_y_cursos').select('id, codigo, titulo, tipo, categoria, duracion, horas, imagen');
      const catalogoMap = new Map<string, any>();
      (catDb || []).forEach((item: any) => {
        if (item.titulo) catalogoMap.set(normKey(item.titulo), item);
        if (item.codigo) catalogoMap.set(normKey(item.codigo), item);
        if (item.id) catalogoMap.set(normKey(item.id), item);
      });

      try {
        const cursosPath = path.join(process.cwd(), 'lib/data/cursos.json');
        if (fs.existsSync(cursosPath)) {
          const rawCursos = JSON.parse(fs.readFileSync(cursosPath, 'utf-8'));
          (Array.isArray(rawCursos) ? rawCursos : []).forEach((c: any, idx: number) => {
            const numStr = (idx + 1).toString().padStart(2, '0');
            const tituloUp = String(c.curso || '').trim().toUpperCase();
            if (tituloUp && !catalogoMap.has(normKey(tituloUp))) {
              catalogoMap.set(normKey(tituloUp), {
                id: `cur-${numStr}`,
                codigo: `CUR-${numStr}`,
                titulo: tituloUp,
                tipo: 'curso',
                categoria: c.categoria || '',
                duracion: '40 horas',
                horas: '40 horas académicas'
              });
            }
          });
        }
      } catch {
        // ignore fallback read error
      }

      [TALLER_SOFT_SKILLS, TALLER_SEGURIDAD_BASADA].forEach(t => {
        if (!catalogoMap.has(normKey(t.titulo))) catalogoMap.set(normKey(t.titulo), t);
        if (!catalogoMap.has(normKey(t.codigo))) catalogoMap.set(normKey(t.codigo), t);
      });

      const existingCursos = parseCursosFromProfile(currentProfile);
      const existingCursosMap = new Map<string, any>();
      existingCursos.forEach(c => {
        if (c.titulo) existingCursosMap.set(normKey(c.titulo), c);
        if (c.codigo) existingCursosMap.set(normKey(c.codigo), c);
        if (c.id) existingCursosMap.set(normKey(c.id), c);
      });

      let cursosListJson: any[] = [];

      if (Array.isArray(cursos)) {
        cursosListJson = cursos.map((item: any, idx: number) => {
          const isObj = typeof item === 'object' && item !== null;
          const title = String(isObj ? (item.titulo || item.codigo || '') : item).trim();
          const key = normKey(title);
          const existing = existingCursosMap.get(key) || (isObj && item.codigo ? existingCursosMap.get(normKey(item.codigo)) : undefined);
          const catMatch = catalogoMap.get(key) || (isObj && item.codigo ? catalogoMap.get(normKey(item.codigo)) : undefined);

          if (existing) {
            return {
              ...existing,
              id: catMatch?.id || existing.id,
              codigo: catMatch?.codigo || existing.codigo,
              categoria: catMatch?.categoria !== undefined ? catMatch.categoria : (existing.categoria || ''),
              tipo: existing.tipo || (catMatch?.tipo ? String(catMatch.tipo).toUpperCase() : undefined)
            };
          }

          const esTallerItem =
            (isObj && String(item.tipo || '').toUpperCase() === 'TALLER') ||
            String(catMatch?.tipo || '').toUpperCase() === 'TALLER' ||
            String(catMatch?.codigo || '').toUpperCase().startsWith('TAL-') ||
            title.toUpperCase().startsWith('TALLER DE');

          return {
            id: catMatch?.id || (isObj && item.id) || `cur-${(idx + 1).toString().padStart(2, '0')}`,
            codigo: catMatch?.codigo || (isObj && item.codigo) || `CUR-${(idx + 1).toString().padStart(2, '0')}`,
            titulo: catMatch?.titulo || title,
            categoria: catMatch?.categoria !== undefined ? catMatch.categoria : (esTallerItem ? 'Taller' : ''),
            duracion: catMatch?.duracion || (esTallerItem ? '20 horas' : '40 horas'),
            tipo: esTallerItem ? 'TALLER' : 'CURSO',
            completado: false,
            avance: 0,
            fecha_inscripcion: new Date().toISOString().split('T')[0]
          };
        });
      }

      const cursosSerialized = cursosListJson;
      const nuevosCuposCreditos = buildUpdatedCuposCreditos(currentProfile, {
        cursosCanjeados: filtrarCursosReales(cursosListJson).length
      });

      const { data: updated, error: updateErr } = await admin
        .from('profiles')
        .update({
          cursos: cursosSerialized
        })
        .eq('id', currentProfile.id)
        .select()
        .single();

      if (updateErr) {
        return NextResponse.json({ error: `Error al actualizar cursos: ${updateErr.message}` }, { status: 500 });
      }

      return NextResponse.json({ success: true, estudiante: updated });
    }

    if (action === 'reset_examen_modulo') {
      const {
        tipoPrograma = 'diplomado',
        diplomadoTitulo,
        diplomadoSlug,
        diplomadoCodigo,
        moduloCodigo,
        moduloIndex,
        cursoTitulo,
        cursoCodigo,
        cursoId
      } = body;

      const extraerNumMod = (txt?: string | null): number | null => {
        const s = String(txt || '').trim();
        if (!s) return null;
        const mNum = s.match(/\d+/);
        if (mNum) return parseInt(mNum[0], 10);
        const mRom = s.match(/\b(XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/i);
        if (mRom) {
          const mapa: Record<string, number> = {
            I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12
          };
          return mapa[mRom[1].toUpperCase()] ?? null;
        }
        return null;
      };

      if (!studentId && !numero_documento) {
        return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });
      }

      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else profileQuery = profileQuery.eq('numero_documento', numero_documento);

      const { data: profile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !profile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      const tipoNorm = String(tipoPrograma || 'diplomado').toLowerCase();

      if (tipoNorm === 'curso' || tipoNorm === 'taller') {
        const cursosListJson = parseCursosFromProfile(profile);
        const targetKey = normKey(cursoTitulo || cursoCodigo || cursoId);
        const targetCodeKey = normKey(cursoCodigo);
        const targetIdKey = normKey(cursoId);
        const targetNum = String(cursoCodigo || cursoId || '').match(/\d+/)?.[0] || '';

        const targetCurso = cursosListJson.find((c: any) => {
          const cId = normKey(c.id);
          const cCod = normKey(c.codigo);
          const cTit = normKey(c.titulo);
          return (
            (targetCodeKey && (cCod === targetCodeKey || cId === targetCodeKey)) ||
            (targetIdKey && (cId === targetIdKey || cCod === targetIdKey)) ||
            (targetNum && (cId === String(parseInt(targetNum, 10)) || cCod === `cur${targetNum.padStart(2, '0')}` || cCod === `tal${targetNum.padStart(2, '0')}`)) ||
            (targetKey && cTit === targetKey)
          );
        });

        if (targetCurso) {
          delete (targetCurso as any).nota;
          delete (targetCurso as any).rendido;
          targetCurso.completado = false;
          delete (targetCurso as any).fecha_examen;
        }

        const cursosSerialized = cursosListJson;
        const { data: updated, error: updErr } = await admin
          .from('profiles')
          .update({ cursos: cursosSerialized })
          .eq('id', profile.id)
          .select()
          .single();

        if (updErr) {
          return NextResponse.json({ error: `Error al reiniciar examen: ${updErr.message}` }, { status: 500 });
        }

        // Eliminar intento guardado en notas_modulos para que el alumno pueda volver a rendirlo
        try {
          const dniTarget = String(profile.numero_documento || numero_documento || '').trim();
          const { data: notasExistentes } = await admin
            .from('notas_modulos')
            .select('id, diplomado_numero, diplomado_nombre')
            .eq('numero_documento', dniTarget);

          const idsBorrar = (notasExistentes || [])
            .filter((n: any) => {
              const nNum = normKey(n.diplomado_numero);
              const nNom = normKey(n.diplomado_nombre);
              return (
                (targetCodeKey && nNum === targetCodeKey) ||
                (targetIdKey && nNum === targetIdKey) ||
                (targetKey && (nNom === targetKey || nNum === targetKey)) ||
                (targetCurso?.codigo && nNum === normKey(targetCurso.codigo))
              );
            })
            .map((n: any) => n.id);

          if (idsBorrar.length > 0) {
            await admin.from('notas_modulos').delete().in('id', idsBorrar);
          }
        } catch (e) {
          console.warn('No se pudo limpiar notas_modulos de curso/taller:', e);
        }

        try {
          await admin.from('audit_logs').insert({
            usuario_email: 'admin@edumin.pe',
            accion: 'REINICIAR_INTENTO_EXAMEN_SUSTITUTORIO',
            detalles: {
              studentId: profile.id,
              numero_documento: profile.numero_documento,
              tipoPrograma: tipoNorm,
              programa: cursoTitulo || cursoCodigo || cursoId,
              tarifa_sustitutorio: 'S/ 25.00'
            }
          });
        } catch (e) {
          console.error('Error registrando auditoría:', e);
        }

        return NextResponse.json({
          success: true,
          estudiante: updated,
          message: 'Intento de examen reiniciado correctamente.'
        });
      }

      let diplomadosListJson: DiplomadoJSON[] = parseDiplomadosFromProfile(profile);
      const targetSlug = stripDipPrefixNorm(diplomadoSlug || diplomadoTitulo || '');
      const targetDipCodeNorm = normKey(diplomadoCodigo);

      const targetDip = diplomadosListJson.find(d =>
        (targetDipCodeNorm && normKey(d.codigo) === targetDipCodeNorm) ||
        (d.slug && stripDipPrefixNorm(d.slug) === targetSlug) ||
        (d.id && stripDipPrefixNorm(d.id) === targetSlug) ||
        (d.titulo && stripDipPrefixNorm(d.titulo) === targetSlug)
      );

      const modNumFromParam = extraerNumMod(moduloCodigo) ?? (typeof moduloIndex === 'number' ? moduloIndex + 1 : null);
      let modIndexMatched = -1;
      if (targetDip && Array.isArray(targetDip.modulos)) {
        // Encontrar módulo objetivo (soportando arábigo "Módulo 01", romano "MÓDULO I", nombre o índice)
        let modIdx = targetDip.modulos.findIndex((m: any) => {
          const mNum = extraerNumMod(m.codigo || m.id);
          return (
            m.codigo === moduloCodigo ||
            m.id === moduloCodigo ||
            normKey(m.codigo) === normKey(moduloCodigo) ||
            (modNumFromParam !== null && mNum === modNumFromParam) ||
            (moduloCodigo && m.nombre && m.nombre.toLowerCase().includes(moduloCodigo.toLowerCase())) ||
            (moduloCodigo && m.titulo && m.titulo.toLowerCase().includes(moduloCodigo.toLowerCase()))
          );
        });
        if (modIdx < 0 && typeof moduloIndex === 'number' && moduloIndex >= 0 && moduloIndex < targetDip.modulos.length) {
          modIdx = moduloIndex;
        }
        modIndexMatched = modIdx;
        const mod = modIdx >= 0 ? targetDip.modulos[modIdx] : undefined;

        if (mod) {
          delete (mod as any).nota;
          delete (mod as any).rendido;
          mod.completado = false;
          delete (mod as any).fecha_examen;
        }

        // Limpiar de completadosMap si existe (tanto en formato arábigo como romano)
        if ((targetDip as any).completadosMap) {
          if (moduloCodigo) delete (targetDip as any).completadosMap[moduloCodigo];
          if (mod?.id) delete (targetDip as any).completadosMap[mod.id];
          if (mod?.codigo) delete (targetDip as any).completadosMap[mod.codigo];
          if (modNumFromParam !== null) {
            delete (targetDip as any).completadosMap[`Módulo ${modNumFromParam.toString().padStart(2, '0')}`];
            delete (targetDip as any).completadosMap[`MÓDULO ${modNumFromParam.toString().padStart(2, '0')}`];
          }
        }

        // Recalcular avance
        const completados = targetDip.modulos.filter(m => m.completado).length;
        targetDip.avance = Math.round((completados / targetDip.modulos.length) * 100);
        (targetDip as any).completado = targetDip.avance === 100;
      }

      const diplomadosSerialized = diplomadosListJson;

      let updateQuery = admin.from('profiles').update({
        diplomados: diplomadosSerialized
      });

      if (studentId) updateQuery = updateQuery.eq('id', studentId);
      else updateQuery = updateQuery.eq('numero_documento', numero_documento);

      const { data: updated, error: updErr } = await updateQuery.select().single();
      if (updErr) {
        return NextResponse.json({ error: `Error al reiniciar examen: ${updErr.message}` }, { status: 500 });
      }

      // Eliminar intento correspondiente en notas_modulos de Supabase
      try {
        const dniTarget = String(profile.numero_documento || numero_documento || '').trim();
        const modNumTarget = modNumFromParam ?? (modIndexMatched >= 0 ? modIndexMatched + 1 : null);

        const { data: notasExistentes } = await admin
          .from('notas_modulos')
          .select('id, diplomado_numero, diplomado_nombre, modulo_numero, modulo_nombre')
          .eq('numero_documento', dniTarget);

        const idsBorrar = (notasExistentes || [])
          .filter((n: any) => {
            const matchesDip =
              (targetDipCodeNorm && normKey(n.diplomado_numero) === targetDipCodeNorm) ||
              (targetSlug && stripDipPrefixNorm(n.diplomado_nombre) === targetSlug) ||
              (targetDip?.codigo && normKey(n.diplomado_numero) === normKey(targetDip.codigo));
            if (!matchesDip) return false;
            const nModNum = extraerNumMod(n.modulo_nombre) ?? (Number(n.modulo_numero) > 0 ? Number(n.modulo_numero) : null);
            return (
              (modNumTarget !== null && (Number(n.modulo_numero) === modNumTarget || nModNum === modNumTarget)) ||
              (moduloCodigo && normKey(n.modulo_nombre) === normKey(moduloCodigo))
            );
          })
          .map((n: any) => n.id);

        if (idsBorrar.length > 0) {
          await admin.from('notas_modulos').delete().in('id', idsBorrar);
        }
      } catch (e) {
        console.warn('No se pudo limpiar notas_modulos de diplomado:', e);
      }

      // Registrar auditoría de reseteo para examen sustitutorio
      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'REINICIAR_INTENTO_EXAMEN_SUSTITUTORIO',
          detalles: {
            studentId: profile.id,
            numero_documento: profile.numero_documento,
            diplomado: diplomadoTitulo || diplomadoSlug,
            modulo: moduloCodigo,
            tarifa_sustitutorio: 'S/ 25.00'
          }
        });
      } catch (e) {
        console.error('Error registrando auditoría:', e);
      }

      return NextResponse.json({
        success: true,
        estudiante: updated,
        message: 'Intento de examen reiniciado correctamente. El estudiante ya puede rendir su examen sustitutorio.'
      });
    }

    if (action === 'asignar_nota_manual') {
      const {
        tipoPrograma = 'diplomado',
        diplomadoTitulo,
        diplomadoCodigo,
        moduloCodigo,
        moduloNombre,
        moduloIndex,
        cursoTitulo,
        cursoCodigo,
        nota,
        fechaExamen,
      } = body;

      if (!studentId && !numero_documento) {
        return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });
      }

      const notaNum = Number(nota);
      if (nota === undefined || nota === null || nota === '' || !Number.isFinite(notaNum) || notaNum < 0 || notaNum > 20) {
        return NextResponse.json({ error: 'Ingresa una nota válida entre 0 y 20.' }, { status: 400 });
      }

      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else profileQuery = profileQuery.eq('numero_documento', numero_documento);

      const { data: profile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !profile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      const fechaPeruHoy = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Lima',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      const fechaSolo = typeof fechaExamen === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fechaExamen.trim())
        ? fechaExamen.trim()
        : fechaPeruHoy;
      const fechaIso = `${fechaSolo}T12:00:00-05:00`;
      const aprobado = notaNum >= 12;
      const estadoNota = aprobado ? 'APROBADO' : 'DESAPROBADO';

      const esDip = String(tipoPrograma).toLowerCase() === 'diplomado';
      const modNum = esDip
        ? (typeof moduloIndex === 'number' && moduloIndex >= 0
            ? moduloIndex + 1
            : (String(moduloCodigo || '').match(/\d+/) ? parseInt(String(moduloCodigo).match(/\d+/)![0], 10) : 1))
        : 0;
      const progCodigoFinal = esDip
        ? String(diplomadoCodigo || '').trim()
        : String(cursoCodigo || '').trim();
      const progTituloFinal = esDip
        ? String(diplomadoTitulo || '').trim()
        : String(cursoTitulo || '').trim();
      const modNombreFinal = esDip
        ? String(moduloNombre || moduloCodigo || `MÓDULO ${String(modNum).padStart(2, '0')}`).trim()
        : 'Examen del Curso';

      const docAlumno = String(profile.numero_documento || numero_documento || '').trim();
      const tipoProgDb = esDip ? 'diplomado' : String(tipoPrograma).toLowerCase();

      // Buscar si ya existe registro en notas_modulos para este alumno + programa + módulo
      let notaExistenteId: string | null = null;
      const { data: existentes } = await admin
        .from('notas_modulos')
        .select('id, diplomado_numero, diplomado_nombre, modulo_numero, modulo_nombre')
        .eq('numero_documento', docAlumno);

      if (Array.isArray(existentes)) {
        const progTitNorm = normKey(progTituloFinal);
        const progCodNorm = normKey(progCodigoFinal);
        const match = existentes.find((row: any) => {
          const sameProg =
            (progCodNorm && normKey(row.diplomado_numero) === progCodNorm) ||
            (progTitNorm && normKey(row.diplomado_nombre) === progTitNorm);
          if (!sameProg) return false;
          if (!esDip) return true;
          return Number(row.modulo_numero) === modNum;
        });
        if (match?.id) notaExistenteId = match.id;
      }

      if (notaExistenteId) {
        const { error: uNotaErr } = await admin
          .from('notas_modulos')
          .update({
            profile_id: profile.id,
            nota: notaNum,
            estado: estadoNota,
            modulo_nombre: modNombreFinal,
            fecha_inicio: fechaIso,
            fecha_fin: fechaIso,
            updated_at: fechaIso,
          })
          .eq('id', notaExistenteId);
        if (uNotaErr) {
          return NextResponse.json({ error: `Error actualizando nota: ${uNotaErr.message}` }, { status: 500 });
        }
      } else {
        const { error: iNotaErr } = await admin
          .from('notas_modulos')
          .insert({
            profile_id: profile.id,
            numero_documento: docAlumno,
            tipo_programa: tipoProgDb,
            diplomado_numero: progCodigoFinal || null,
            diplomado_nombre: progTituloFinal,
            modulo_numero: modNum,
            modulo_nombre: modNombreFinal,
            nota: notaNum,
            estado: estadoNota,
            respuestas: {},
            detalles_examen: [],
            fecha_inicio: fechaIso,
            fecha_fin: fechaIso,
            created_at: fechaIso,
            updated_at: fechaIso,
          });
        if (iNotaErr) {
          return NextResponse.json({ error: `Error guardando nota: ${iNotaErr.message}` }, { status: 500 });
        }
      }

      // Sincronizar dentro de profiles.diplomados o profiles.cursos
      if (esDip) {
        const dips = parseDiplomadosFromProfile(profile);
        const target = dips.find((d: any) =>
          (progCodigoFinal && normKey(d.codigo) === normKey(progCodigoFinal)) ||
          (progTituloFinal && normKey(d.titulo) === normKey(progTituloFinal))
        );
        if (target && Array.isArray(target.modulos)) {
          const idx = typeof moduloIndex === 'number' && moduloIndex >= 0 && moduloIndex < target.modulos.length
            ? moduloIndex
            : target.modulos.findIndex((m: any, i: number) => i + 1 === modNum || m.codigo === moduloCodigo || m.id === moduloCodigo);
          if (idx >= 0) {
            if (aprobado) {
              target.modulos[idx].completado = true;
              target.modulos[idx].fecha = fechaSolo;

              // Marcar también las clases del módulo en completadosMap para que el temario coincida con el 100%
              (target as any).completadosMap = (target as any).completadosMap || {};
              const modKeyCanon = `MÓDULO ${String(modNum).padStart(2, '0')}`;
              const modKeyStd = String(target.modulos[idx].codigo || target.modulos[idx].id || modKeyCanon);
              (target as any).completadosMap[modKeyCanon] = true;
              (target as any).completadosMap[modKeyStd] = true;
              if (progCodigoFinal) {
                const { data: lecsMod } = await admin
                  .from('lecciones')
                  .select('id, Modulo')
                  .ilike('CodigoDiplomado', progCodigoFinal);
                if (Array.isArray(lecsMod)) {
                  for (const lec of lecsMod) {
                    const lecModNum = String(lec.Modulo || '').match(/\d+/)?.[0];
                    if (lec.id && lecModNum && parseInt(lecModNum, 10) === modNum) {
                      (target as any).completadosMap[lec.id] = true;
                    }
                  }
                }
              }
            }
            const compCount = target.modulos.filter((m: any) => m.completado).length;
            target.avance = Math.round((compCount / Math.max(1, target.modulos.length)) * 100);
            (target as any).completado = target.avance === 100;
          }
          const dipsSinSlug = dips.map(({ slug: _slug, ...rest }: any) => rest);
          await admin.from('profiles').update({ diplomados: dipsSinSlug }).eq('id', profile.id);
        }
      } else {
        const cursos = parseCursosFromProfile(profile);
        const target = cursos.find((c: any) =>
          (progCodigoFinal && normKey(c.codigo) === normKey(progCodigoFinal)) ||
          (progTituloFinal && normKey(c.titulo) === normKey(progTituloFinal))
        );
        if (target) {
          if (aprobado) {
            target.completado = true;
            target.avance = 100;
            (target as any).completadosMap = (target as any).completadosMap || {};
            if (progCodigoFinal) {
              const { data: lecsCur } = await admin
                .from('lecciones')
                .select('id')
                .ilike('CodigoDiplomado', progCodigoFinal);
              if (Array.isArray(lecsCur)) {
                for (const lec of lecsCur) {
                  if (lec.id) (target as any).completadosMap[lec.id] = true;
                }
              }
            }
          }
          await admin.from('profiles').update({ cursos }).eq('id', profile.id);
        }
      }

      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'ASIGNAR_NOTA_MANUAL',
          detalles: {
            profile_id: profile.id,
            numero_documento: docAlumno,
            tipo_programa: tipoProgDb,
            programa: progTituloFinal,
            modulo: esDip ? modNombreFinal : null,
            nota: notaNum,
            estado: estadoNota,
            fecha_examen: fechaSolo,
          },
        });
      } catch {
        // ignore
      }

      return NextResponse.json({
        success: true,
        nota: notaNum,
        estado: estadoNota,
        fechaExamen: fechaSolo,
        message: `Nota ${notaNum} (${estadoNota}) asignada correctamente.`,
      });
    }

    if (action === 'completar_avance_100') {
      const {
        tipoPrograma = 'diplomado',
        diplomadoTitulo,
        diplomadoSlug,
        diplomadoCodigo,
        moduloCodigo,
        moduloNombre,
        moduloIndex,
        totalModulos,
        cursoTitulo,
        cursoCodigo,
        cursoId
      } = body;

      if (!studentId && !numero_documento) {
        return NextResponse.json({ error: 'Se requiere studentId o numero_documento.' }, { status: 400 });
      }

      let profileQuery = admin.from('profiles').select('*');
      if (studentId) profileQuery = profileQuery.eq('id', studentId);
      else profileQuery = profileQuery.eq('numero_documento', numero_documento);

      const { data: profile, error: pErr } = await profileQuery.maybeSingle();
      if (pErr || !profile) {
        return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
      }

      const extraerNumMod = (txt?: string | null): number | null => {
        const s = String(txt || '').trim();
        if (!s) return null;
        const mNum = s.match(/\d+/);
        if (mNum) return parseInt(mNum[0], 10);
        const mRom = s.match(/\b(XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/i);
        if (mRom) {
          const mapa: Record<string, number> = {
            I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12
          };
          return mapa[mRom[1].toUpperCase()] ?? null;
        }
        return null;
      };

      const tipoNorm = String(tipoPrograma || 'diplomado').toLowerCase();

      if (tipoNorm === 'curso' || tipoNorm === 'taller') {
        const cursosListJson = parseCursosFromProfile(profile);
        const targetKey = normKey(cursoTitulo || cursoCodigo || cursoId);
        const targetCodeKey = normKey(cursoCodigo);
        const targetIdKey = normKey(cursoId);
        const targetNum = String(cursoCodigo || cursoId || '').match(/\d+/)?.[0] || '';

        const targetCurso = cursosListJson.find((c: any) => {
          const cId = normKey(c.id);
          const cCod = normKey(c.codigo);
          const cTit = normKey(c.titulo);
          return (
            (targetCodeKey && (cCod === targetCodeKey || cId === targetCodeKey)) ||
            (targetIdKey && (cId === targetIdKey || cCod === targetIdKey)) ||
            (targetNum && (cId === String(parseInt(targetNum, 10)) || cCod === `cur${targetNum.padStart(2, '0')}` || cCod === `tal${targetNum.padStart(2, '0')}`)) ||
            (targetKey && cTit === targetKey)
          );
        });

        if (!targetCurso) {
          return NextResponse.json({ error: 'No se encontró el curso o taller asignado al estudiante.' }, { status: 404 });
        }

        // Obtener IDs reales de lecciones en Supabase para que la vista estudiante marque el 100% de las clases
        const codBuscar = String(cursoCodigo || targetCurso.codigo || '').trim();
        let leccionesRows: any[] = [];
        if (codBuscar) {
          const { data: rowsByCode } = await admin
            .from('lecciones')
            .select('id, CodigoDiplomado, Diplomado, Tema, orden')
            .ilike('CodigoDiplomado', codBuscar)
            .order('orden', { ascending: true });
          if (Array.isArray(rowsByCode) && rowsByCode.length > 0) {
            leccionesRows = rowsByCode;
          }
        }
        if (leccionesRows.length === 0 && (cursoTitulo || targetCurso.titulo)) {
          const titBuscar = String(cursoTitulo || targetCurso.titulo).trim();
          const { data: rowsByTitle } = await admin
            .from('lecciones')
            .select('id, CodigoDiplomado, Diplomado, Tema, orden')
            .ilike('Diplomado', `%${titBuscar}%`)
            .order('orden', { ascending: true });
          if (Array.isArray(rowsByTitle) && rowsByTitle.length > 0) {
            leccionesRows = rowsByTitle;
          }
        }

        const compMap: Record<string, boolean> = {
          ...((targetCurso as any).completadosMap || {})
        };
        leccionesRows.forEach((r: any, rIdx: number) => {
          if (r?.id) compMap[String(r.id)] = true;
          else compMap[`tema-${rIdx + 1}-parte-1`] = true;
        });
        if (codBuscar) compMap[codBuscar] = true;
        if (cursoId) compMap[String(cursoId)] = true;

        (targetCurso as any).completadosMap = compMap;
        targetCurso.avance = 100;
        // No tocar nota, rendido, fecha_examen ni completado (para no alterar estado de examen ni auto-emitir certificados)

        const { data: updated, error: updErr } = await admin
          .from('profiles')
          .update({ cursos: cursosListJson })
          .eq('id', profile.id)
          .select()
          .single();

        if (updErr) {
          return NextResponse.json({ error: `Error al actualizar avance: ${updErr.message}` }, { status: 500 });
        }

        invalidateEstudiantesCache();

        try {
          await admin.from('audit_logs').insert({
            usuario_email: 'admin@edumin.pe',
            accion: 'COMPLETAR_AVANCE_100',
            detalles: {
              studentId: profile.id,
              numero_documento: profile.numero_documento,
              tipoPrograma: tipoNorm,
              programa: cursoTitulo || targetCurso.titulo || codBuscar,
              lecciones_marcadas: leccionesRows.length
            }
          });
        } catch (e) {
          console.error('Error registrando auditoría:', e);
        }

        return NextResponse.json({
          success: true,
          estudiante: updated,
          leccionesMarcadas: leccionesRows.length,
          message: `Avance marcado al 100% correctamente (${leccionesRows.length} lección(es) sincronizadas).`
        });
      }

      // Caso diplomado: marcar un módulo específico (sin tocar nota/examen)
      const diplomadosListJson: DiplomadoJSON[] = parseDiplomadosFromProfile(profile);
      const targetSlug = stripDipPrefixNorm(diplomadoSlug || diplomadoTitulo || '');
      const targetDipCodeNorm = normKey(diplomadoCodigo);

      const targetDip = diplomadosListJson.find(d =>
        (targetDipCodeNorm && normKey(d.codigo) === targetDipCodeNorm) ||
        (d.slug && stripDipPrefixNorm(d.slug) === targetSlug) ||
        (d.id && stripDipPrefixNorm(d.id) === targetSlug) ||
        (d.titulo && stripDipPrefixNorm(d.titulo) === targetSlug)
      );

      if (!targetDip) {
        return NextResponse.json({ error: 'No se encontró el diplomado asignado al estudiante.' }, { status: 404 });
      }

      if (!Array.isArray(targetDip.modulos)) {
        targetDip.modulos = [];
      }

      const modNumFromParam = extraerNumMod(moduloCodigo) ?? (typeof moduloIndex === 'number' ? moduloIndex + 1 : null);
      let modIdx = targetDip.modulos.findIndex((m: any) => {
        const mNum = extraerNumMod(m.codigo || m.id);
        return (
          (moduloCodigo && m.codigo === moduloCodigo) ||
          (moduloCodigo && m.id === moduloCodigo) ||
          (moduloCodigo && normKey(m.codigo) === normKey(moduloCodigo)) ||
          (modNumFromParam !== null && mNum === modNumFromParam) ||
          (moduloNombre && m.nombre && normKey(m.nombre) === normKey(moduloNombre))
        );
      });

      if (modIdx < 0 && typeof moduloIndex === 'number' && moduloIndex >= 0) {
        while (targetDip.modulos.length <= moduloIndex) {
          const idxNum = targetDip.modulos.length + 1;
          const codPad = `MÓDULO ${idxNum.toString().padStart(2, '0')}`;
          targetDip.modulos.push({
            id: codPad,
            codigo: codPad,
            nombre: idxNum === moduloIndex + 1 && moduloNombre ? moduloNombre : codPad,
            completado: false
          });
        }
        modIdx = moduloIndex;
      }

      if (modIdx >= 0 && targetDip.modulos[modIdx]) {
        const mod = targetDip.modulos[modIdx];
        mod.completado = true;
        if (moduloNombre && !mod.nombre) mod.nombre = moduloNombre;
        // No tocar nota, rendido ni fecha_examen
      }

      const compMap: Record<string, boolean> = {
        ...((targetDip as any).completadosMap || {})
      };
      if (moduloCodigo) {
        compMap[moduloCodigo] = true;
        compMap[String(moduloCodigo).toUpperCase().replace(/\s+/g, '')] = true;
      }
      if (modNumFromParam !== null) {
        const pad = modNumFromParam.toString().padStart(2, '0');
        compMap[`MÓDULO ${pad}`] = true;
        compMap[`MÓDULO${pad}`] = true;
        compMap[`M${pad}`] = true;
      }
      if (modIdx >= 0 && targetDip.modulos[modIdx]) {
        const mod = targetDip.modulos[modIdx];
        if (mod.id) compMap[mod.id] = true;
        if (mod.codigo) compMap[mod.codigo] = true;
      }
      (targetDip as any).completadosMap = compMap;

      const denom = Math.max(
        1,
        targetDip.modulos.length,
        typeof totalModulos === 'number' && totalModulos > 0 ? totalModulos : 0
      );
      const completadosCount = targetDip.modulos.filter(m => m.completado).length;
      targetDip.avance = Math.min(100, Math.round((completadosCount / denom) * 100));
      (targetDip as any).completado = targetDip.avance === 100;

      const { data: updated, error: updErr } = await admin
        .from('profiles')
        .update({ diplomados: diplomadosListJson })
        .eq('id', profile.id)
        .select()
        .single();

      if (updErr) {
        return NextResponse.json({ error: `Error al actualizar avance del módulo: ${updErr.message}` }, { status: 500 });
      }

      invalidateEstudiantesCache();

      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'COMPLETAR_AVANCE_100',
          detalles: {
            studentId: profile.id,
            numero_documento: profile.numero_documento,
            tipoPrograma: 'diplomado',
            diplomado: diplomadoTitulo || targetDip.titulo,
            modulo: moduloCodigo || `MÓDULO ${(modIdx + 1).toString().padStart(2, '0')}`,
            avance_diplomado: targetDip.avance
          }
        });
      } catch (e) {
        console.error('Error registrando auditoría:', e);
      }

      return NextResponse.json({
        success: true,
        estudiante: updated,
        avanceDiplomado: targetDip.avance,
        message: 'Módulo marcado con 100% de avance correctamente.'
      });
    }

    return NextResponse.json({ error: 'Acción no soportada.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error inesperado' }, { status: 500 });
  }
}


export async function POST(request: Request) {
  try {
    invalidateEstudiantesCache();
    const body = await request.json();
    const { 
      numero_documento, 
      tipo_documento,
      nombres, 
      apellidos, 
      email, 
      telefono, 
      fecha_nacimiento,
      paquete_adquirido, 
      tipo_pago, 
      cuotas_totales, 
      monto_total, 
      monto_cuota, 
      metodo_pago_inicial,
      diplomado_1,
      curso_por_defecto,
      cupos_diplomados_personalizados,
      cupos_cursos_personalizados
    } = body;

    const docNumero = String(numero_documento || '').trim();
    const docTipo = tipo_documento
      ? normalizarTipoDocumento(tipo_documento)
      : (docNumero.length === 8 && /^\d+$/.test(docNumero) ? 'DNI' : 'OTRO');

    if (!docNumero || !nombres || !apellidos || !email) {
      return NextResponse.json(
        { error: 'El número de documento, nombres, apellidos y correo electrónico son obligatorios.' }, 
        { status: 400 }
      );
    }

    const errorDocumento = validarNumeroDocumento(docNumero, docTipo);
    if (errorDocumento) return NextResponse.json({ error: errorDocumento }, { status: 400 });

    const metodoInicial = normalizarMetodoPago(metodo_pago_inicial);
    if (!metodoInicial) {
      return NextResponse.json({ error: 'Seleccione un método de pago válido para la cuota inicial.' }, { status: 400 });
    }

    const telefonoTrim = telefono ? String(telefono).trim() : '';
    if (telefonoTrim && !tieneCodigoPaisCelular(telefonoTrim)) {
      return NextResponse.json(
        { error: 'El número de celular debe incluir el código de país (ej. +51 987654321).' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    // 1. Verificar si ya existe en profiles por documento o email
    const { data: existente } = await admin
      .from('profiles')
      .select('id, numero_documento, email')
      .or(`numero_documento.eq.${docNumero},email.eq.${email.trim().toLowerCase()}`)
      .maybeSingle();

    if (existente) {
      return NextResponse.json(
        { error: `Ya existe un usuario registrado con ese documento (${existente.numero_documento}) o correo (${existente.email}).` }, 
        { status: 400 }
      );
    }

    // 2. Crear usuario en Auth de Supabase (contraseña inicial: su documento)
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedDni = docNumero;
    let studentId: string;

    const { data: authUser, error: authError } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: normalizedDni,
      email_confirm: true,
      user_metadata: { numero_documento: normalizedDni }
    });

    if (authError) {
      const { data: userList } = await admin.auth.admin.listUsers();
      const existingAuth = userList?.users?.find(u => u.email?.toLowerCase() === normalizedEmail);
      if (existingAuth) {
        studentId = existingAuth.id;
      } else {
        return NextResponse.json({ error: `Error en autenticación: ${authError.message}` }, { status: 400 });
      }
    } else {
      studentId = authUser.user.id;
    }

    const paqueteInput = (paquete_adquirido || 'COMPLETO').toUpperCase().trim();
    const paqueteFinal = paqueteInput || 'COMPLETO';

    const { obtenerConfiguracionPaquetes } = await import('@/lib/services/paquetesService');
    const paquetesMap = await obtenerConfiguracionPaquetes().catch(() => ({} as Record<string, any>));
    const pkgConfig = paquetesMap[paqueteFinal];

    const esContado = tipo_pago === 'CONTADO';
    const numCuotasTotales = esContado ? 1 : Number(cuotas_totales || pkgConfig?.cuotasSugeridas || (paqueteInput === 'ILIMITADO' ? 5 : 3));

    const montoTotalFuente = monto_total !== undefined && monto_total !== null && monto_total !== ''
      ? monto_total
      : pkgConfig?.precioContado;
    const montoTotalNum = Number(montoTotalFuente);
    if (
      montoTotalFuente === undefined ||
      montoTotalFuente === null ||
      montoTotalFuente === '' ||
      !Number.isFinite(montoTotalNum) ||
      montoTotalNum < 0
    ) {
      return NextResponse.json(
        { error: 'Debe indicar un monto total válido mayor o igual a 0.' },
        { status: 400 }
      );
    }

    let montoCuotaNum = montoTotalNum;
    if (!esContado) {
      const montoCuotaRaw = Number(monto_cuota);
      if (
        monto_cuota === undefined ||
        monto_cuota === null ||
        monto_cuota === '' ||
        !Number.isFinite(montoCuotaRaw) ||
        montoCuotaRaw < 0
      ) {
        return NextResponse.json(
          { error: 'Debe indicar el monto real de la cuota inicial (mayor o igual a 0).' },
          { status: 400 }
        );
      }
      if (montoCuotaRaw > montoTotalNum) {
        return NextResponse.json(
          { error: 'La cuota inicial no puede ser mayor al monto total.' },
          { status: 400 }
        );
      }
      montoCuotaNum = montoCuotaRaw;
    }

    // Determinar cupos según el paquete elegido
    const cuposDiplomadosFinal = Number(cupos_diplomados_personalizados ?? pkgConfig?.creditosDiplomados ?? (paqueteInput === 'ILIMITADO' ? 3 : 1));
    const cuposCursosFinal = Number(cupos_cursos_personalizados ?? pkgConfig?.creditosCursos ?? (paqueteInput === 'ILIMITADO' ? 15 : (paqueteInput === 'FULL' ? 5 : 3)));
    const esSoloCursos = cuposDiplomadosFinal === 0;

    let diplomadosJson: any[] = [];
    let cursosJson: any[] = [];

    if (esSoloCursos) {
      const cursosDefList: any[] = curso_por_defecto
        ? [curso_por_defecto]
        : Array.isArray(pkgConfig?.itemsPorDefecto?.cursos) && pkgConfig.itemsPorDefecto.cursos.length > 0
          ? pkgConfig.itemsPorDefecto.cursos
          : pkgConfig?.cursoPorDefecto
            ? [pkgConfig.cursoPorDefecto]
            : [];

      cursosJson = cursosDefList
        .filter((c) => c && c.id && c.titulo)
        .slice(0, Math.max(1, cuposCursosFinal))
        .map((c) => ({
          id: String(c.id),
          codigo: String(c.codigo || c.id),
          titulo: String(c.titulo).trim(),
          avance: 0,
          completado: false,
          tipo: 'CURSO',
        }));
    } else {
      // 3. Preparar diplomados iniciales (sin fallback silencioso a un diplomado fijo)
      const dipsDefList: any[] = (cuposCursosFinal === 0 && Array.isArray(pkgConfig?.itemsPorDefecto?.diplomados) && pkgConfig.itemsPorDefecto.diplomados.length > 0 && !diplomado_1)
        ? pkgConfig.itemsPorDefecto.diplomados.slice(0, Math.max(1, cuposDiplomadosFinal))
        : (() => {
            const titInicial = String(diplomado_1 || pkgConfig?.itemsPorDefecto?.diplomados?.[0]?.titulo || '').trim();
            return titInicial ? [{ titulo: titInicial }] : [];
          })();

      if (dipsDefList.length === 0) {
        return NextResponse.json(
          { error: 'Debe seleccionar el diplomado inicial del estudiante.' },
          { status: 400 }
        );
      }

      diplomadosJson = dipsDefList.map((dItem) => {
        const rawDipTitulo = String(dItem.titulo || '').trim();
        const dipData = getDiplomadoByTitleOrSlug(rawDipTitulo);
        const dipTitulo = dipData?.titulo || rawDipTitulo.replace(/^DIPLOMADO EN\s+/i, '').trim().toUpperCase();
        const modulosList = dipData?.modulos && dipData.modulos.length > 0
          ? dipData.modulos.map((m: any, mIdx: number) => {
              const modCod = m.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
              return {
                id: modCod,
                codigo: modCod,
                nombre: m.nombre || modCod,
                completado: false
              };
            })
          : [
              { id: 'MÓDULO 01', codigo: 'MÓDULO 01', nombre: `MÓDULO 01 DE ${dipTitulo}`, completado: false },
              { id: 'MÓDULO 02', codigo: 'MÓDULO 02', nombre: `MÓDULO 02 DE ${dipTitulo}`, completado: false },
              { id: 'MÓDULO 03', codigo: 'MÓDULO 03', nombre: `MÓDULO 03 DE ${dipTitulo}`, completado: false }
            ];

        return {
          id: dipData?.slug || normKey(dipTitulo),
          codigo: (dipData as any)?.codigo || undefined,
          titulo: dipTitulo,
          avance: 0,
          fecha_inscripcion: new Date().toISOString().split('T')[0],
          modulos: modulosList
        };
      });

      // Taller de regalo asignado según el primer diplomado matriculado
      const primerDipTitulo = diplomadosJson[0]?.titulo || '';
      const tallerRegalo = obtenerTallerParaDiplomado(primerDipTitulo);
      cursosJson = [
        {
          id: tallerRegalo.id,
          codigo: tallerRegalo.codigo,
          titulo: tallerRegalo.titulo,
          avance: 0,
          completado: false,
          categoria: tallerRegalo.categoria,
          duracion: tallerRegalo.duracion,
          horas: tallerRegalo.horas,
          tipo: 'TALLER',
          esRegalo: true,
          fecha_inscripcion: new Date().toISOString().split('T')[0]
        }
      ];
    }

    const diplomadosSerialized = diplomadosJson;
    const cursosSerialized = cursosJson;
    const cursosCanjeadosInicial = esSoloCursos ? cursosJson.length : 0;

    // 4. Insertar en profiles usando `roles` y `cupos_creditos` JSONB
    const paqueteSnapshotInicial = {
      id: paqueteFinal,
      nombre: pkgConfig?.nombre || paqueteFinal,
      creditosDiplomados: cuposDiplomadosFinal,
      creditosCursos: cuposCursosFinal,
      duracionMeses: Number(pkgConfig?.duracionMeses ?? 12),
      diplomadosRenovables: Boolean(pkgConfig?.diplomadosRenovables),
      incluyeModulares: pkgConfig?.incluyeModulares !== false,
      certCip: Boolean(pkgConfig?.certCip),
      certInternacional: Boolean(pkgConfig?.certInternacional),
      bolsaTrabajoRegular: pkgConfig?.bolsaTrabajoRegular !== false,
      bolsaTrabajoExclusiva: Boolean(pkgConfig?.bolsaTrabajoExclusiva),
      dreambuilder: pkgConfig?.dreambuilder !== false,
    };

    const insertPayload: Record<string, any> = {
      id: studentId,
      numero_documento: normalizedDni,
      tipo_documento: docTipo,
      nombres: nombres.trim(),
      apellidos: apellidos.trim(),
      email: normalizedEmail,
      telefono: telefono ? telefono.trim() : '',
      roles: { administrativo: null, academico: 'ESTUDIANTE' },
      diplomados: diplomadosSerialized,
      cursos: cursosSerialized,
      debe_cambiar_password: true,
      fecha_nacimiento: fecha_nacimiento ? fecha_nacimiento.trim() : null,
      created_at: new Date().toISOString()
    };

    const { data: newProfile, error: profileErr } = await admin
      .from('profiles')
      .insert(insertPayload)
      .select()
      .single();

    if (profileErr) {
      console.error('Error insertando profile:', profileErr);
      return NextResponse.json({ error: `Error creando perfil: ${profileErr.message}` }, { status: 500 });
    }

    // 5. Crear cronograma inicial en public.pagos con correlativo único y fechas de vencimiento reales
    const cuotasArray = Array(6).fill('no corresponde');
    const planCuotasArray = Array(6).fill('no corresponde');
    const initialTotalPagado = montoCuotaNum;
    const initialDeuda = esContado ? 0 : Math.max(0, montoTotalNum - initialTotalPagado);

    const cuotasRestantesCount = Math.max(0, Math.min(6, numCuotasTotales) - 1);
    const deudaCentimos = Math.round(initialDeuda * 100);
    const baseRestanteCentimos = cuotasRestantesCount > 0 ? Math.floor(deudaCentimos / cuotasRestantesCount) : 0;

    for (let i = 0; i < numCuotasTotales && i < 6; i++) {
      cuotasArray[i] = i === 0 ? String(montoCuotaNum) : '0';
      if (i === 0) {
        planCuotasArray[i] = montoCuotaNum.toFixed(2);
      } else {
        const isLast = i === numCuotasTotales - 1;
        const centimosCuota = isLast
          ? deudaCentimos - baseRestanteCentimos * (cuotasRestantesCount - 1)
          : baseRestanteCentimos;
        planCuotasArray[i] = (centimosCuota / 100).toFixed(2);
      }
    }

    // Obtener siguiente correlativo único para la cuota 1
    const [{ data: todosPagosExistentes }, { data: todosAuditsExistentes }] = await Promise.all([
      admin.from("pagos").select("*"),
      admin.from("audit_logs").select("*")
    ]);
    const initialRecibo = obtenerSiguienteCorrelativo(todosPagosExistentes || [], todosAuditsExistentes || []);
    const initialPagare = obtenerSiguientePagare(todosPagosExistentes || [], todosAuditsExistentes || []);
    const fechasVencimientoIniciales = calcularFechasVencimientoPorDefecto(new Date(), numCuotasTotales);

    const initialCuotasRecibos = {
      0: {
        nro_recibo: initialRecibo,
        nro_operacion: null,
        metodo: metodoInicial,
        fecha: new Date().toISOString()
      }
    };

    const initialMetodo = construirDetallePagare({
      programa: diplomadosJson[0]?.titulo || diplomado_1 || '',
      cuotas: cuotasArray,
      plan_cuotas: planCuotasArray,
      cuotas_recibos: initialCuotasRecibos,
      fechas_vencimiento: fechasVencimientoIniciales,
      total_pagado: initialTotalPagado,
      total_deuda: initialDeuda,
    });

    const duracionMesesInicial = Number(pkgConfig?.duracionMeses ?? 12);
    const fechaVencimientoInicial = (() => {
      const d = new Date();
      d.setMonth(d.getMonth() + duracionMesesInicial);
      return d.toISOString().split('T')[0];
    })();

    const pagoBasePayload = {
      profile_id: studentId,
      numero_documento: normalizedDni,
      monto: montoTotalNum,
      detalle_financiero: initialMetodo,
      nro_pagare: initialPagare,
      estado: initialDeuda === 0 ? 'Completado' : 'Pendiente'
    };

    try {
      await admin.from('pagos').insert({
        ...pagoBasePayload,
        paquete_id: paqueteFinal,
        creditos: {
          diplomados: cuposDiplomadosFinal,
          cursos: cuposCursosFinal,
          diplomados_renovables: Boolean(pkgConfig?.diplomadosRenovables),
        },
        fecha_vencimiento: fechaVencimientoInicial,
        paquete_snapshot: paqueteSnapshotInicial,
      });
    } catch (pagErr) {
      console.error('Advertencia insertando pago:', pagErr);
    }

    // 6. Auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: 'CREAR_ESTUDIANTE_MANUAL',
        detalles: {
          studentId,
          numero_documento: normalizedDni,
          estudiante: `${nombres} ${apellidos}`,
          email: normalizedEmail,
          paquete: paqueteInput,
          tipo_pago: esContado ? 'CONTADO' : 'CUOTAS',
          diplomado_1: diplomadosJson[0]?.titulo || null,
          curso_inicial: cursosJson[0]?.titulo || null,
          fecha_nacimiento: fecha_nacimiento || null
        }
      });
    } catch (e) {
      console.error(e);
    }

    return NextResponse.json({
      success: true,
      message: `¡Estudiante ${nombres} ${apellidos} registrado exitosamente!`,
      estudiante: newProfile
    });

  } catch (err: any) {
    console.error('Error en POST /api/admin/estudiantes:', err);
    return NextResponse.json({ error: err.message || 'Error inesperado' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { studentId, numero_documento } = body as {
      studentId?: string;
      numero_documento?: string;
    };

    if (!studentId && !numero_documento) {
      return NextResponse.json(
        { error: 'Se requiere studentId o numero_documento para eliminar al estudiante.' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    let profileQuery = admin.from('profiles').select('id, numero_documento, nombres, apellidos, email, roles');
    if (studentId) profileQuery = profileQuery.eq('id', studentId);
    else profileQuery = profileQuery.eq('numero_documento', String(numero_documento).trim());

    const { data: targetProfile, error: findErr } = await profileQuery.maybeSingle();
    if (findErr || !targetProfile) {
      return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
    }

    const rolesObj = (targetProfile as any).roles && typeof (targetProfile as any).roles === 'object'
      ? (targetProfile as any).roles
      : {};
    const rolAdmin = String(rolesObj?.administrativo || '').trim().toUpperCase();
    const tieneRolAdministrativo = Boolean(rolAdmin && rolAdmin !== 'NONE' && rolAdmin !== 'NULL');

    const targetId = targetProfile.id;
    const targetDni = String(targetProfile.numero_documento || numero_documento || '').trim();

    // Limpiar registros académicos y pagos del estudiante
    if (targetId) {
      await admin.from('certificaciones').delete().eq('profile_id', targetId);
    }
    if (targetDni) {
      await admin.from('certificaciones').delete().eq('numero_documento', targetDni);
      await admin.from('notas_modulos').delete().eq('numero_documento', targetDni);
      await admin.from('pagos').delete().eq('numero_documento', targetDni);
    }
    if (targetId) {
      await admin.from('pagos').delete().eq('profile_id', targetId);
    }

    if (tieneRolAdministrativo) {
      // Cuenta dual (académico + administrativo): solo eliminar la parte académica y conservar el usuario administrativo
      const nuevosRoles = { ...rolesObj, academico: null };
      const { error: updProfErr } = await admin
        .from('profiles')
        .update({
          diplomados: [],
          cursos: [],
          roles: nuevosRoles,
        })
        .eq('id', targetId);

      if (updProfErr) {
        return NextResponse.json(
          { error: `Error al limpiar perfil académico en Supabase: ${updProfErr.message}` },
          { status: 500 }
        );
      }

      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'PERFIL_ACADEMICO_ELIMINADO_CUENTA_DUAL',
          detalles: {
            studentId: targetId,
            numero_documento: targetDni,
            estudiante: `${targetProfile.nombres || ''} ${targetProfile.apellidos || ''}`.trim(),
            rol_administrativo_conservado: rolAdmin,
          },
        });
      } catch (e) {
        console.error('Error registrando auditoría de limpieza académica:', e);
      }

      invalidateEstudiantesCache();

      return NextResponse.json({
        success: true,
        soloAcademico: true,
        message: 'Se eliminó el perfil académico del estudiante. Su cuenta y permisos administrativos se mantuvieron intactos.',
      });
    }

    // Cuenta únicamente académica: borrado total (profiles + auth.users)
    const { error: delProfErr } = await admin.from('profiles').delete().eq('id', targetId);
    if (delProfErr) {
      return NextResponse.json(
        { error: `Error al eliminar perfil en Supabase: ${delProfErr.message}` },
        { status: 500 }
      );
    }

    try {
      await admin.auth.admin.deleteUser(targetId);
    } catch (authDelErr) {
      console.warn('Advertencia eliminando usuario de auth.users:', authDelErr);
    }

    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: 'ESTUDIANTE_ELIMINADO_TOTAL_ADMIN',
        detalles: {
          profile_id: targetId,
          numero_documento: targetDni,
          estudiante: `${targetProfile.nombres || ''} ${targetProfile.apellidos || ''}`.trim(),
          email: targetProfile.email || null,
        },
      });
    } catch {
      // ignore
    }

    return NextResponse.json({
      success: true,
      message: 'Perfil y registros del estudiante eliminados por completo.',
    });
  } catch (err: any) {
    console.error('Error en DELETE /api/admin/estudiantes:', err);
    return NextResponse.json({ error: err.message || 'Error inesperado al eliminar' }, { status: 500 });
  }
}
