import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { obtenerSiguienteCorrelativo, parsearNumeroCorrelativo, formatearNroRecibo } from "@/lib/utils/reciboCorrelativo";
import { obtenerSiguientePagare } from "@/lib/utils/pagareCorrelativo";
import { calcularFechasVencimientoPorDefecto, resolverFechaVencimiento } from "@/lib/utils/fechasCuotas";
import { normalizarMetodoPago } from "@/lib/utils/metodosPago";
import { construirDetalleCargoExtra, construirDetallePagare, parsearDetalleFinanciero } from "@/lib/utils/detalleFinanciero";
import { buildUpdatedCuposCreditos, parseCuposCreditosFromProfile } from "@/lib/utils/profileParser";

function parseCreditoRow(pag: any, auditLogs: any[]) {
  const det = parsearDetalleFinanciero(pag.detalle_financiero ?? pag.metodo);
  if (det.esCargoExtra) {
    const parsedCargo = det.data || {};
    const concepto = parsedCargo.concepto || det.textoPlano || 'Cargo Extra';
    const nro_recibo = parsedCargo.nro_recibo || pag.nro_recibo || undefined;
    const nro_operacion = parsedCargo.nro_operacion || pag.nro_operacion || undefined;
    const metodoCargo = normalizarMetodoPago(parsedCargo.metodo_pago);
    return {
      id: pag.id,
      profile_id: pag.profile_id,
      numero_documento: pag.numero_documento,
      is_cargo_extra: true,
      concepto,
      nro_cuota: `Cargo extra (${concepto})`,
      num_credito: 99,
      nro_recibo,
      nro_operacion,
      comprobante: nro_recibo || pag.comprobante || undefined,
      monto: Number(pag.monto || 0),
      metodo: metodoCargo,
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
  let cuotas_recibos: Record<number, { nro_recibo?: string; nro_operacion?: string | null; fecha?: string; metodo?: string; monto?: number; concepto?: string; recibos?: Array<{ nro_recibo: string; nro_operacion?: string | null; fecha?: string; metodo?: string; monto?: number; concepto?: string }> }> = {};
  let fechas_vencimiento: string[] | null = null;
  let nro_pagare: string | undefined = pag.nro_pagare || undefined;
  let paquete: string | null = null;
  let paquete_nombre: string | null = null;
  let programa: string | null = null;
  let fecha_compra: string | null = null;
  let creditos_snapshot: { diplomados?: number; cursos?: number } | null = null;
  let nro_recibo: string | undefined = pag.nro_recibo || undefined;
  let nro_operacion: string | undefined = pag.nro_operacion || undefined;
  let comprobante: string | undefined = pag.comprobante || undefined;

  if (det.data) {
    const parsed = det.data;
    num_credito = parsed.num_pagare ?? parsed.num_credito ?? num_credito;
      if (parsed.nro_pagare) nro_pagare = parsed.nro_pagare;
      if (parsed.paquete) paquete = parsed.paquete;
      if (parsed.paquete_nombre) paquete_nombre = parsed.paquete_nombre;
      if (parsed.programa) programa = parsed.programa;
      if (parsed.fecha_compra) fecha_compra = parsed.fecha_compra;
      if (parsed.creditos_snapshot && typeof parsed.creditos_snapshot === 'object') {
        creditos_snapshot = parsed.creditos_snapshot;
      }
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

  // Reconciliación forense desde audit_logs para cuotas pagadas sin recibo asignado
  const studentAudits = (auditLogs || [])
    .filter((a: any) => (a.detalles?.pago_id === pag.id || a.detalles?.numero_documento === pag.numero_documento) && a.accion === 'CUOTA_VALIDADA_MANUAL')
    .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  cuotas.forEach((val, idx) => {
    if (val !== 'no corresponde' && Number(val) > 0) {
      if (!cuotas_recibos[idx] || !cuotas_recibos[idx].nro_recibo) {
        const auditMatch = studentAudits.find((a: any) => a.detalles?.cuota_index === idx) || studentAudits[idx];
        if (auditMatch?.detalles?.nro_recibo) {
          cuotas_recibos[idx] = {
            nro_recibo: auditMatch.detalles.nro_recibo,
            nro_operacion: auditMatch.detalles.nro_operacion || null,
            fecha: auditMatch.created_at
          };
        } else if (idx === 0 && pag.nro_recibo && !Object.values(cuotas_recibos).some(r => r.nro_recibo === pag.nro_recibo)) {
          cuotas_recibos[idx] = {
            nro_recibo: pag.nro_recibo,
            nro_operacion: pag.nro_operacion || null,
            fecha: pag.created_at
          };
        }
      }
    }
  });

  cuotas_recibos = Object.fromEntries(Object.entries(cuotas_recibos).map(([idx, recibo]) => [
    idx,
    { ...recibo, ...(recibo?.metodo ? { metodo: normalizarMetodoPago(recibo.metodo) || recibo.metodo } : {}) }
  ]));

  const cuotasActivasTotal = cuotas.filter(c => c !== 'no corresponde').length;
  if (!fechas_vencimiento || fechas_vencimiento.length === 0) {
    fechas_vencimiento = calcularFechasVencimientoPorDefecto(pag.created_at, Math.max(1, cuotasActivasTotal));
  }

  if (Array.isArray(cuotas)) {
    const sumCuotasPagadas = cuotas.reduce((sum: number, val: string) => {
      return val !== 'no corresponde' ? sum + (Number(val) || 0) : sum;
    }, 0);
    if (sumCuotasPagadas > 0 || total_pagado === 0) {
      total_pagado = sumCuotasPagadas;
    }
  }

  let total_deuda = explicitDeuda !== undefined
    ? explicitDeuda
    : Math.max(0, Number(pag.monto || 0) - total_pagado);

  const montoTotal = Math.max(Number(pag.monto || 0), total_pagado + total_deuda);

  return {
    id: pag.id,
    profile_id: pag.profile_id,
    numero_documento: pag.numero_documento,
    num_credito,
    nro_pagare,
    nro_recibo,
    nro_operacion,
    comprobante,
    monto: montoTotal,
    metodo: det.textoPlano ? normalizarMetodoPago(det.textoPlano) : null,
    paquete,
    paquete_nombre,
    programa,
    fecha_compra,
    creditos_snapshot,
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

export async function GET() {
  try {
    const admin = createAdminClient();
    const { data: pagos, error } = await admin
      .from("pagos")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ pagos: [], error: error.message }, { status: 500 });
    }

    const { data: auditLogs } = await admin
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false });

    const creditosFmt = (pagos || []).map((p: any) => parseCreditoRow(p, auditLogs || []));

    return NextResponse.json({ pagos: creditosFmt, siguiente_recibo: obtenerSiguienteCorrelativo(creditosFmt, auditLogs || []) });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Error al obtener pagos" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "El cuerpo de la solicitud debe ser JSON válido." }, { status: 400 });
    }

    const dni = typeof body.numero_documento === "string" ? body.numero_documento.trim() : "";
    const montoRaw = Number(body.monto);
    if (body.monto === undefined || body.monto === null || body.monto === '' || !Number.isFinite(montoRaw) || montoRaw < 0) {
      return NextResponse.json({ error: "El monto del pago es obligatorio y debe ser un número válido mayor o igual a 0." }, { status: 400 });
    }
    const montoPago = montoRaw;
    const metodo = normalizarMetodoPago(body.metodo);
    const comprobante = body.comprobante || '';
    const nro_recibo = typeof body.nro_recibo === 'string' ? body.nro_recibo.trim() : (body.recibo || '');
    const nro_operacion = typeof body.nro_operacion === 'string' ? body.nro_operacion.trim() : (body.operacion || '');
    const fechaPagoRawInput = typeof body.fecha_pago === 'string' ? body.fecha_pago.trim() : '';
    const fechaPagoIso = /^\d{4}-\d{2}-\d{2}$/.test(fechaPagoRawInput)
      ? `${fechaPagoRawInput}T12:00:00.000Z`
      : (fechaPagoRawInput && !Number.isNaN(new Date(fechaPagoRawInput).getTime())
          ? new Date(fechaPagoRawInput).toISOString()
          : new Date().toISOString());
    const pagoId = body.pago_id || null;
    const numCredito = Number(body.num_credito) || 1;
    const cuotaIndex = body.cuota_index !== undefined ? Number(body.cuota_index) : null;
    const isCargoExtra = Boolean(body.is_cargo_extra || body.concepto);
    const conceptoCargo = body.concepto || "Examen Sustitutorio";

    if (!metodo) {
      return NextResponse.json({ error: 'Seleccione un método de pago válido.' }, { status: 400 });
    }

    if (!dni || dni.length > 30) {
      return NextResponse.json({ error: "El campo numero_documento es obligatorio y debe ser válido." }, { status: 400 });
    }

    const admin = createAdminClient();

    // 1. Buscar estudiante en profiles
    const { data: student, error: studentError } = await admin
      .from("profiles")
      .select("id, numero_documento, nombres, apellidos")
      .eq("numero_documento", dni)
      .maybeSingle();

    if (studentError || !student) {
      return NextResponse.json({ error: "Alumno no encontrado con el DNI proporcionado." }, { status: 404 });
    }

    // Consultar correlativos institucionales existentes para asegurar unicidad estricta
    const [{ data: todosPagos }, { data: todosAudits }] = await Promise.all([
      admin.from("pagos").select("*"),
      admin.from("audit_logs").select("*")
    ]);
    const siguienteCorrelativo = obtenerSiguienteCorrelativo(todosPagos || [], todosAudits || []);

    let nroReciboFinal = nro_recibo;
    const reciboYaExiste = nroReciboFinal && (todosPagos || []).some((p: any) => {
      if (p.id === pagoId && !isCargoExtra) return false;
      if (p.nro_recibo === nroReciboFinal) return true;
      if (p.detalle_financiero && JSON.stringify(p.detalle_financiero).includes(`"nro_recibo":"${nroReciboFinal}"`)) return true;
      return false;
    });

    if (!nroReciboFinal || reciboYaExiste) {
      nroReciboFinal = siguienteCorrelativo;
    }

    const nroOperacionFinal = nro_operacion && nro_operacion.trim() !== '' ? nro_operacion.trim() : null;

    // CASO ESPECIAL: REGISTRAR CARGO EXTRA (Examen sustitutorio, mora, etc.)
    if (isCargoExtra) {
      const extraPayload: Record<string, any> = {
        profile_id: student.id,
        numero_documento: student.numero_documento,
        monto: montoPago,
        detalle_financiero: construirDetalleCargoExtra({
          concepto: conceptoCargo,
          nro_recibo: nroReciboFinal,
          nro_operacion: nroOperacionFinal,
          metodo_pago: metodo,
        }),
        estado: "APROBADO"
      };

      const res = await admin.from("pagos").insert(extraPayload).select().single();
      const newCargo = res.data;
      const cargoErr = res.error;

      if (cargoErr) {
        return NextResponse.json({ error: `Error al insertar cargo extra: ${cargoErr.message}` }, { status: 500 });
      }

      try {
        await admin.from("audit_logs").insert({
          usuario_email: "admin@edumin.pe",
          accion: "CARGO_EXTRA_REGISTRADO",
          detalles: {
            pago_id: newCargo.id,
            numero_documento: student.numero_documento,
            estudiante: `${student.nombres} ${student.apellidos}`,
            concepto: conceptoCargo,
            monto: montoPago,
            metodo,
            comprobante: nroReciboFinal,
            nro_recibo: nroReciboFinal,
            nro_operacion: nroOperacionFinal
          }
        });
      } catch (e) {
        console.error(e);
      }

      // Webhook n8n
      const webhookUrl = process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL;
      let webhookDelivered = false;
      if (webhookUrl) {
        try {
          const res = await fetch(webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              evento: "cargo_extra_registrado",
              nombre_alumno: `${student.nombres} ${student.apellidos}`,
              numero_documento: student.numero_documento,
              concepto: conceptoCargo,
              monto: montoPago,
              metodo,
              comprobante,
              nro_recibo,
              nro_operacion
            }),
            cache: "no-store",
            signal: AbortSignal.timeout(10_000)
          });
          webhookDelivered = res.ok;
        } catch (e) {
          console.error(e);
        }
      }

      return NextResponse.json({
        success: true,
        message: `¡Cargo extra "${conceptoCargo}" por S/ ${montoPago.toFixed(2)} registrado exitosamente en Supabase!`,
        cargo: newCargo,
        webhookStatus: webhookDelivered ? 200 : 500
      });
    }

    // 2. Buscar crédito objetivo
    const { data: creditosExistentes } = await admin
      .from("pagos")
      .select("*")
      .eq("numero_documento", dni)
      .order("created_at", { ascending: true });

    const { data: auditLogs } = await admin
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false });

    let targetCreditRow = (creditosExistentes || []).find((c: any) => c.id === pagoId);
    if (!targetCreditRow) {
      const parsedCreds = (creditosExistentes || []).map((c: any) => parseCreditoRow(c, auditLogs || []));
      const matchNum = parsedCreds.find((c: any) => c.num_credito === numCredito && !c.is_cargo_extra);
      if (matchNum) {
        targetCreditRow = creditosExistentes?.find((c: any) => c.id === matchNum.id);
      }
    }

    if (!targetCreditRow && creditosExistentes && creditosExistentes.length > 0) {
      targetCreditRow = creditosExistentes.find((c: any) => !String(c.metodo).startsWith('CARGO_EXTRA|')) || creditosExistentes[0];
    }

    let parsedCredito = targetCreditRow ? parseCreditoRow(targetCreditRow, auditLogs || []) : null;

    if (!parsedCredito || parsedCredito.is_cargo_extra) {
      const { data: allPagosForPagare } = await admin.from("pagos").select("nro_pagare, detalle_financiero");
      const nuevoPagare = obtenerSiguientePagare(allPagosForPagare || [], auditLogs || []);
      const metadataMetodo = construirDetallePagare({
        cuotas: [String(montoPago), 'no corresponde', 'no corresponde', 'no corresponde', 'no corresponde', 'no corresponde'],
        total_pagado: montoPago,
        total_deuda: 0
      });

      const { data: newPago } = await admin.from("pagos").insert({
        profile_id: student.id,
        numero_documento: student.numero_documento,
        monto: montoPago,
        detalle_financiero: metadataMetodo,
        nro_pagare: nuevoPagare,
        estado: "Pendiente"
      }).select().single();

      targetCreditRow = newPago;
      parsedCredito = parseCreditoRow(newPago, auditLogs || []);
    } else {
      if (montoPago > Number(parsedCredito.total_deuda || 0) + 0.009) {
        return NextResponse.json({ error: 'El monto supera la deuda pendiente del contrato.' }, { status: 400 });
      }
      const updatedCuotas = [...parsedCredito.cuotas];
      const planCuotas = Array.isArray(parsedCredito.plan_cuotas) ? parsedCredito.plan_cuotas : null;
      
      let targetIdx = cuotaIndex;
      if (targetIdx === null || targetIdx < 0 || targetIdx > 5) {
        // Encontrar la primera cuota que aún tenga saldo pendiente
        targetIdx = updatedCuotas.findIndex((val: string, idx: number) => {
          if (val === 'no corresponde') return false;
          const planVal = planCuotas?.[idx] ? Number(planCuotas[idx]) : 0;
          const pagadoVal = Number(val) || 0;
          return planVal > 0 ? pagadoVal < planVal : pagadoVal === 0;
        });
        if (targetIdx === -1) {
          targetIdx = 0;
        }
      }

      // Distribución inteligente (cascada): abona a la cuota seleccionada y si sobra dinero pasa a la siguiente
      const cuotasActivasCount = updatedCuotas.filter(c => c !== 'no corresponde').length;
      const cuotaEsperadaFallback = Math.round(parsedCredito.monto / Math.max(1, cuotasActivasCount));

      let montoRestante = montoPago;

      for (let i = targetIdx; i < updatedCuotas.length; i++) {
        if (updatedCuotas[i] === 'no corresponde') continue;
        if (montoRestante <= 0) break;

        const planCuota = planCuotas?.[i] ? Number(planCuotas[i]) : cuotaEsperadaFallback;
        const yaPagado = Number(updatedCuotas[i]) || 0;
        const pendienteCuota = Math.max(0, planCuota - yaPagado);

        const montoAplicado = Math.min(montoRestante, pendienteCuota);
        updatedCuotas[i] = String(yaPagado + montoAplicado);
        montoRestante -= montoAplicado;
      }

      if (montoRestante > 0.009) {
        return NextResponse.json({ error: 'El monto supera el saldo pendiente de las cuotas seleccionadas.' }, { status: 400 });
      }

      const newTotalPagado = updatedCuotas.reduce((sum: number, val: string) => {
        return val !== 'no corresponde' ? sum + (Number(val) || 0) : sum;
      }, 0);

      const newTotalDeuda = Math.max(0, parsedCredito.monto - newTotalPagado);

      const currentCuotasRecibos = { ...(parsedCredito.cuotas_recibos || {}) };

      // Identificar qué cuotas recibieron abono en esta operación
      const cuotasAfectadas: number[] = [];
      for (let i = 0; i < updatedCuotas.length; i++) {
        if (updatedCuotas[i] !== 'no corresponde' && Number(updatedCuotas[i]) > (Number(parsedCredito.cuotas[i]) || 0)) {
          cuotasAfectadas.push(i);
        }
      }
      if (cuotasAfectadas.length === 0) {
        cuotasAfectadas.push(cuotaIndex !== null ? cuotaIndex : targetIdx);
      }

      cuotasAfectadas.forEach((cIdx, aIdx) => {
        let reciboCuota = nroReciboFinal;
        if (aIdx > 0) {
          const numCorrelativoBase = parsearNumeroCorrelativo(nroReciboFinal) || 1;
          reciboCuota = formatearNroRecibo(numCorrelativoBase + aIdx);
        }
        const montoAntes = Number(parsedCredito!.cuotas[cIdx]) || 0;
        const montoDespues = Number(updatedCuotas[cIdx]) || 0;
        const abonoEnCuota = Math.max(0, montoDespues - montoAntes);
        const previo: any = currentCuotasRecibos[cIdx];
        const listaPrevia = Array.isArray(previo?.recibos)
          ? [...previo.recibos]
          : (previo?.nro_recibo
              ? [{
                  nro_recibo: previo.nro_recibo,
                  nro_operacion: previo.nro_operacion ?? null,
                  metodo: previo.metodo || metodo,
                  fecha: previo.fecha || new Date().toISOString(),
                  monto: Number(previo.monto ?? montoAntes),
                }]
              : []);
        const nroFmtCuota = String(cIdx + 1).padStart(2, '0');
        const totalCuotasActivas = updatedCuotas.filter((v: string) => v !== 'no corresponde').length;
        const programaNombre = parsedCredito!.programa || '';
        const conceptoCuota = totalCuotasActivas === 1
          ? (programaNombre ? `Cuota única - ${programaNombre}` : 'Cuota única')
          : (programaNombre ? `Cuota ${nroFmtCuota} - ${programaNombre}` : `Cuota ${nroFmtCuota}`);
        const nuevoReciboObj = {
          nro_recibo: reciboCuota,
          nro_operacion: nroOperacionFinal,
          metodo,
          fecha: fechaPagoIso,
          monto: abonoEnCuota > 0 ? abonoEnCuota : montoDespues,
          concepto: conceptoCuota,
        };
        listaPrevia.push(nuevoReciboObj);
        currentCuotasRecibos[cIdx] = {
          ...nuevoReciboObj,
          recibos: listaPrevia,
        };
      });

      const metadataMetodo = construirDetallePagare({
        programa: parsedCredito.programa,
        fecha_compra: parsedCredito.fecha_compra,
        cuotas: updatedCuotas,
        plan_cuotas: parsedCredito.plan_cuotas || null,
        cuotas_recibos: currentCuotasRecibos,
        fechas_vencimiento: parsedCredito.fechas_vencimiento || null,
        total_pagado: newTotalPagado,
        total_deuda: newTotalDeuda,
      });

      const updatePayload: Record<string, any> = {
        detalle_financiero: metadataMetodo,
        estado: newTotalDeuda === 0 ? "Completado" : "Pendiente"
      };

      const { error: updErr } = await admin.from("pagos").update(updatePayload).eq("id", parsedCredito.id);
      if (updErr) {
        console.error('Error al actualizar pagos en Supabase:', updErr.message);
        return NextResponse.json({ error: `Error al guardar en Supabase: ${updErr.message}` }, { status: 500 });
      }

      parsedCredito.cuotas = updatedCuotas;
      parsedCredito.total_pagado = newTotalPagado;
      parsedCredito.total_deuda = newTotalDeuda;
    }

    // Auditoría
    try {
      await admin.from("audit_logs").insert({
        usuario_email: "admin@edumin.pe",
        accion: "CUOTA_VALIDADA_MANUAL",
        detalles: {
          pago_id: parsedCredito.id,
          numero_documento: student.numero_documento,
          num_credito: parsedCredito.num_credito,
          estudiante: `${student.nombres} ${student.apellidos}`,
          cuotas: parsedCredito.cuotas,
          total_pagado: parsedCredito.total_pagado,
          total_deuda: parsedCredito.total_deuda,
          monto_pagado: montoPago,
          metodo,
          comprobante: nroReciboFinal,
          nro_recibo: nroReciboFinal,
          nro_operacion: nroOperacionFinal
        }
      });
    } catch (err) {
      console.error(err);
    }

    // Webhook n8n
    const webhookUrl = process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL;
    let webhookDelivered = false;

    if (webhookUrl) {
      try {
        const webhookResponse = await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            evento: "pago_registrado",
            nombre_alumno: `${student.nombres} ${student.apellidos}`,
            numero_documento: student.numero_documento,
            num_credito: parsedCredito.num_credito,
            total_pagado: parsedCredito.total_pagado,
            total_deuda: parsedCredito.total_deuda,
            monto_cuota_pagada: montoPago,
            metodo,
            comprobante
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        });

        webhookDelivered = webhookResponse.ok;
      } catch (webhookError) {
        console.error("No fue posible notificar a n8n:", webhookError);
      }
    }

    return NextResponse.json({
      success: true,
      message: "Pago registrado y pagaré actualizado correctamente en Supabase.",
      alumno: student,
      credito: parsedCredito,
      webhookStatus: webhookDelivered ? 200 : 500
    });
  } catch (error: any) {
    console.error("Error al registrar pago:", error);
    return NextResponse.json({ error: error.message || "Error al registrar pago" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const admin = createAdminClient();

    if (body.action === 'agregar_contrato') {
      const { studentId, numero_documento, paquete_adquirido, cuotas_totales, monto_total, fecha_compra } = body;
      if (!studentId && !numero_documento) {
        return NextResponse.json({ error: 'Seleccione un estudiante.' }, { status: 400 });
      }

      const profileQuery = admin.from('profiles').select('id, numero_documento, nombres, apellidos, diplomado_1');
      const { data: student, error: profileError } = studentId
        ? await profileQuery.eq('id', studentId).maybeSingle()
        : await profileQuery.eq('numero_documento', numero_documento).maybeSingle();
      if (profileError || !student) return NextResponse.json({ error: 'No se encontró el estudiante.' }, { status: 404 });

      const packageId = String(paquete_adquirido || '').trim().toUpperCase();
      const { obtenerConfiguracionPaquetes } = await import('@/lib/services/paquetesService');
      const packages = await obtenerConfiguracionPaquetes();
      const packageConfig = packages[packageId];
      if (!packageConfig) return NextResponse.json({ error: 'Seleccione un paquete válido del catálogo.' }, { status: 400 });

      const total = Number(monto_total ?? packageConfig.precioContado);
      const installmentCount = Number(cuotas_totales ?? packageConfig.cuotasSugeridas ?? 1);
      if (!Number.isFinite(total) || total <= 0 || !Number.isInteger(installmentCount) || installmentCount < 1 || installmentCount > 6) {
        return NextResponse.json({ error: 'El monto debe ser positivo y el plan debe tener entre 1 y 6 cuotas.' }, { status: 400 });
      }

      const fechaCompra = typeof fecha_compra === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha_compra)
        ? fecha_compra
        : new Date().toISOString().slice(0, 10);
      const montoCentimos = Math.round(total * 100);
      const baseCentimos = Math.floor(montoCentimos / installmentCount);
      const planCuotas = Array.from({ length: 6 }, (_, idx) => idx < installmentCount
        ? ((idx === installmentCount - 1 ? montoCentimos - baseCentimos * (installmentCount - 1) : baseCentimos) / 100).toFixed(2)
        : 'no corresponde');
      const cuotasIniciales = Array.from({ length: 6 }, (_, idx) => idx < installmentCount ? '0' : 'no corresponde');
      const fechas = calcularFechasVencimientoPorDefecto(fechaCompra, installmentCount);

      const [{ data: pagosExistentes }, { data: auditorias }] = await Promise.all([
        admin.from('pagos').select('id, numero_documento, num_credito, detalle_financiero, nro_pagare'),
        admin.from('audit_logs').select('detalles')
      ]);
      const creditRows = (pagosExistentes || []).filter((row: any) => row.numero_documento === student.numero_documento && !parsearDetalleFinanciero(row.detalle_financiero ?? row.metodo).esCargoExtra);
      const maxNumeroCredito = creditRows.reduce((max: number, row: any) => {
        const parsed = parseCreditoRow(row, auditorias || []);
        return Math.max(max, Number(parsed.num_credito) || 0);
      }, 0);
      const numCredito = maxNumeroCredito + 1;
      const nroPagare = obtenerSiguientePagare(pagosExistentes || [], auditorias || []);
      const creditoMetadata = construirDetallePagare({
        programa: body.programa || body.diplomado || student.diplomado_1 || '',
        fecha_compra: fechaCompra,
        cuotas: cuotasIniciales,
        plan_cuotas: planCuotas,
        cuotas_recibos: {},
        fechas_vencimiento: fechas,
        total_pagado: 0,
        total_deuda: total
      });

      const durMeses = Number(packageConfig.duracionMeses ?? 12);
      const fechaVencContrato = (() => {
        const d = new Date(fechaCompra || Date.now());
        d.setMonth(d.getMonth() + durMeses);
        return d.toISOString().split('T')[0];
      })();

      const { data: newCredit, error: creditError } = await admin.from('pagos').insert({
        profile_id: student.id,
        numero_documento: student.numero_documento,
        monto: total,
        detalle_financiero: creditoMetadata,
        nro_pagare: nroPagare,
        paquete_id: packageId,
        creditos: {
          diplomados: Number(packageConfig.creditosDiplomados || 0),
          cursos: Number(packageConfig.creditosCursos || 0),
          diplomados_renovables: Boolean(packageConfig.diplomadosRenovables),
        },
        fecha_vencimiento: fechaVencContrato,
        paquete_snapshot: {
          id: packageId,
          nombre: packageConfig.nombre || packageId,
          creditosDiplomados: Number(packageConfig.creditosDiplomados || 0),
          creditosCursos: Number(packageConfig.creditosCursos || 0),
          duracionMeses: durMeses,
          diplomadosRenovables: Boolean(packageConfig.diplomadosRenovables),
          incluyeModulares: packageConfig.incluyeModulares !== false,
          certCip: Boolean(packageConfig.certCip),
          certInternacional: Boolean(packageConfig.certInternacional),
          bolsaTrabajoRegular: packageConfig.bolsaTrabajoRegular !== false,
          bolsaTrabajoExclusiva: Boolean(packageConfig.bolsaTrabajoExclusiva),
          dreambuilder: packageConfig.dreambuilder !== false,
        },
        estado: 'Pendiente'
      }).select().single();
      if (creditError || !newCredit) {
        return NextResponse.json({ error: `No se pudo crear el contrato: ${creditError?.message || 'error desconocido'}` }, { status: 500 });
      }

      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'AGREGAR_CONTRATO_PAQUETE',
          detalles: {
            pago_id: newCredit.id,
            profile_id: student.id,
            numero_documento: student.numero_documento,
            num_credito: numCredito,
            paquete: packageId,
            monto: total,
            cuotas_totales: installmentCount,
            fecha_compra: fechaCompra
          }
        });
      } catch (error) {
        console.error('Error registrando auditoría del nuevo contrato:', error);
      }

      return NextResponse.json({ success: true, contrato: newCredit, num_credito: numCredito, mensaje: `Contrato #${numCredito} creado. Se agregaron sus créditos; registre el pago cuando corresponda.` });
    }

    // ACCIÓN 1: ANULAR CUOTA / PAGO DE CRÉDITO O CARGO EXTRA
    if (body.action === "anular") {
      const { pago_id, numero_documento, num_credito, cuota_index, motivo_anulacion } = body;

      if (!motivo_anulacion || !motivo_anulacion.trim()) {
        return NextResponse.json({ error: "Debe ingresar un motivo de anulación obligatorio." }, { status: 400 });
      }

      const { data: targetCredit } = pago_id
        ? await admin.from("pagos").select("*").eq("id", pago_id).maybeSingle()
        : await admin.from("pagos").select("*").eq("numero_documento", numero_documento).order("created_at", { ascending: true }).limit(1).maybeSingle();

      if (!targetCredit) {
        return NextResponse.json({ error: "Registro de pago no encontrado para anulación." }, { status: 404 });
      }

      // Si es un cargo extra suelto, eliminar o marcar estado Anulado
      if (parsearDetalleFinanciero(targetCredit.detalle_financiero ?? targetCredit.metodo).esCargoExtra) {
        await admin.from("pagos").update({ estado: "ANULADO" }).eq("id", targetCredit.id);

        try {
          await admin.from("audit_logs").insert({
            usuario_email: "admin@edumin.pe",
            accion: "ANULACION_CARGO_EXTRA",
            detalles: {
              pago_id: targetCredit.id,
              numero_documento: targetCredit.numero_documento,
              motivo_anulacion: motivo_anulacion.trim()
            }
          });
        } catch (e) {
          console.error(e);
        }

        return NextResponse.json({
          success: true,
          message: "Cargo extra anulado exitosamente en Supabase."
        });
      }

      const { data: auditLogs } = await admin.from("audit_logs").select("*").order("created_at", { ascending: false });
      const parsedCredito = parseCreditoRow(targetCredit, auditLogs || []);

      const idxToReset = cuota_index !== undefined && cuota_index !== null ? Number(cuota_index) : 0;
      const updatedCuotas = [...parsedCredito.cuotas];
      if (idxToReset >= 0 && idxToReset < updatedCuotas.length && updatedCuotas[idxToReset] !== 'no corresponde') {
        updatedCuotas[idxToReset] = '0';
      }

      const newTotalPagado = updatedCuotas.reduce((sum: number, val: string) => {
        return val !== 'no corresponde' ? sum + (Number(val) || 0) : sum;
      }, 0);

      const newTotalDeuda = Math.max(0, parsedCredito.monto - newTotalPagado);

      const metadataMetodo = construirDetallePagare({
        programa: parsedCredito.programa,
        fecha_compra: parsedCredito.fecha_compra,
        cuotas: updatedCuotas,
        plan_cuotas: parsedCredito.plan_cuotas || null,
        cuotas_recibos: parsedCredito.cuotas_recibos || {},
        fechas_vencimiento: parsedCredito.fechas_vencimiento || null,
        total_pagado: newTotalPagado,
        total_deuda: newTotalDeuda
      });

      await admin.from("pagos").update({
        detalle_financiero: metadataMetodo,
        estado: newTotalDeuda === 0 ? "Completado" : "Pendiente"
      }).eq("id", parsedCredito.id);

      // Auditoría forense
      try {
        await admin.from("audit_logs").insert({
          usuario_email: "admin@edumin.pe",
          accion: "ANULACION_PAGO_CON_JUSTIFICACION",
          detalles: {
            pago_id: parsedCredito.id,
            numero_documento: parsedCredito.numero_documento,
            num_credito: parsedCredito.num_credito,
            cuota_index: idxToReset,
            motivo_anulacion: motivo_anulacion.trim(),
            cuotas: updatedCuotas,
            total_pagado: newTotalPagado,
            total_deuda: newTotalDeuda
          }
        });
      } catch (e) {
        console.error(e);
      }

      // Webhook n8n
      const webhookUrl = process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL;
      let webhookDelivered = false;
      if (webhookUrl) {
        try {
          const res = await fetch(webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              evento: "pago_anulado",
              pago_id: parsedCredito.id,
              numero_documento: parsedCredito.numero_documento,
              num_credito: parsedCredito.num_credito,
              cuota_index: idxToReset,
              motivo_anulacion: motivo_anulacion.trim(),
              timestamp: new Date().toISOString()
            }),
            cache: "no-store",
            signal: AbortSignal.timeout(10_000)
          });
          webhookDelivered = res.ok;
        } catch (e) {
          console.error(e);
        }
      }

      return NextResponse.json({
        success: true,
        message: "Anulación registrada y reflejada en Supabase y n8n.",
        webhookDelivered
      });
    }

    // ACCIÓN 2: EDITAR CRONOGRAMA DE UN CRÉDITO ESPECÍFICO CON VALIDACIÓN DE SUMA
    if (body.action === "editar_cronograma" || (body.cuotas && !body.action)) {
      const { pago_id, numero_documento, num_credito, monto_total, cuotas, nro_pagare, fechas_vencimiento } = body;

      const { data: creditRow } = pago_id
        ? await admin.from("pagos").select("*").eq("id", pago_id).maybeSingle()
        : await admin.from("pagos").select("*").eq("numero_documento", numero_documento).limit(1).maybeSingle();

      if (!creditRow) {
        return NextResponse.json({ error: "Pagaré no encontrado para editar cronograma." }, { status: 404 });
      }

      const prevParsed = parseCreditoRow(creditRow, []);
      const totalMontoCredito = Number(monto_total) || Number(creditRow.monto) || 0;
      const planCuotasArray: string[] = Array.isArray(cuotas) ? cuotas : ['0', 'no corresponde', 'no corresponde', 'no corresponde', 'no corresponde', 'no corresponde'];

      const sumaCuotas = planCuotasArray.reduce((acc: number, val: string) => {
        return val !== 'no corresponde' ? acc + (Number(val) || 0) : acc;
      }, 0);

      if (Math.abs(sumaCuotas - totalMontoCredito) > 0.01) {
        return NextResponse.json({
          error: `Error de validación: La suma de las cuotas (S/ ${sumaCuotas.toFixed(2)}) no coincide con el total del pagaré/programa (S/ ${totalMontoCredito.toFixed(2)}).`
        }, { status: 400 });
      }

      // Preservar los pagos reales que ya realizó el alumno en cada cuota
      const prevCuotas = [...prevParsed.cuotas];
      const updatedCuotas = planCuotasArray.map((pVal, idx) => {
        if (pVal === 'no corresponde') return 'no corresponde';
        const prevP = prevCuotas[idx];
        return prevP && prevP !== 'no corresponde' ? prevP : '0';
      });

      const totalPagadoCalculado = updatedCuotas.reduce((acc: number, val: string) => {
        return val !== 'no corresponde' && Number(val) > 0 ? acc + Number(val) : acc;
      }, 0);

      const totalDeudaCalculada = Math.max(0, totalMontoCredito - totalPagadoCalculado);
      let nroPagareFinal = nro_pagare || prevParsed.nro_pagare;
      if (!nroPagareFinal) {
        const [{ data: allPagos }, { data: allAudits }] = await Promise.all([
          admin.from("pagos").select("nro_pagare, detalle_financiero"),
          admin.from("audit_logs").select("detalles")
        ]);
        nroPagareFinal = obtenerSiguientePagare(allPagos || [], allAudits || []);
      }
      const fechasVencimientoFinal = Array.isArray(fechas_vencimiento) ? fechas_vencimiento : (prevParsed.fechas_vencimiento || null);

      const metadataMetodo = construirDetallePagare({
        programa: prevParsed.programa,
        fecha_compra: prevParsed.fecha_compra,
        cuotas: updatedCuotas,
        plan_cuotas: planCuotasArray,
        cuotas_recibos: prevParsed.cuotas_recibos || {},
        fechas_vencimiento: fechasVencimientoFinal,
        total_pagado: totalPagadoCalculado,
        total_deuda: totalDeudaCalculada
      });

      const updatePayload: Record<string, any> = {
        monto: totalMontoCredito,
        detalle_financiero: metadataMetodo,
        estado: totalDeudaCalculada === 0 ? "Completado" : "Pendiente"
      };
      if (nroPagareFinal) updatePayload.nro_pagare = nroPagareFinal;

      const { error: updErr } = await admin.from("pagos").update(updatePayload).eq("id", creditRow.id);
      if (updErr) {
        console.warn('Advertencia al guardar nro_pagare (posible columna no migrada en BD):', updErr.message);
        delete updatePayload.nro_pagare;
        await admin.from("pagos").update(updatePayload).eq("id", creditRow.id);
      }

      try {
        await admin.from("audit_logs").insert({
          usuario_email: "admin@edumin.pe",
          accion: "EDITAR_CRONOGRAMA_PAGOS",
          detalles: {
            pago_id: creditRow.id,
            numero_documento: creditRow.numero_documento,
            monto_total: totalMontoCredito,
            cuotas: updatedCuotas,
            plan_cuotas: planCuotasArray,
            total_pagado: totalPagadoCalculado,
            total_deuda: totalDeudaCalculada
          }
        });
      } catch (e) {
        console.error(e);
      }

      return NextResponse.json({
        success: true,
        message: "Cronograma actualizado exitosamente en Supabase."
      });
    }

    return NextResponse.json({ error: "Acción no reconocida." }, { status: 400 });
  } catch (error: any) {
    console.error("Error en PATCH pagos:", error);
    return NextResponse.json({ error: error.message || "Error interno al actualizar pago." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const admin = createAdminClient();

    const { pago_id, numero_documento, num_credito, cuota_index, motivo_anulacion, is_cargo_extra } = body;
    const motivoFinal = (motivo_anulacion && String(motivo_anulacion).trim()) || "Anulación manual administrativa desde ficha 360";

    const { data: targetCredit } = pago_id
      ? await admin.from("pagos").select("*").eq("id", pago_id).maybeSingle()
      : await admin.from("pagos").select("*").eq("numero_documento", numero_documento).order("created_at", { ascending: true }).limit(1).maybeSingle();

    if (!targetCredit) {
      return NextResponse.json({ error: "Registro de pago no encontrado para anulación." }, { status: 404 });
    }

    // Si es un cargo extra suelto, marcar estado Anulado
    if (is_cargo_extra || parsearDetalleFinanciero(targetCredit.detalle_financiero ?? targetCredit.metodo).esCargoExtra) {
      await admin.from("pagos").update({ estado: "ANULADO" }).eq("id", targetCredit.id);

      try {
        await admin.from("audit_logs").insert({
          usuario_email: "admin@edumin.pe",
          accion: "ANULACION_CARGO_EXTRA",
          detalles: {
            pago_id: targetCredit.id,
            numero_documento: targetCredit.numero_documento,
            motivo_anulacion: motivoFinal
          }
        });
      } catch (e) {
        console.error(e);
      }

      return NextResponse.json({
        success: true,
        message: "Cargo extra anulado exitosamente en Supabase."
      });
    }

    const { data: auditLogs } = await admin.from("audit_logs").select("*").order("created_at", { ascending: false });
    const parsedCredito = parseCreditoRow(targetCredit, auditLogs || []);

    const idxToReset = cuota_index !== undefined && cuota_index !== null ? Number(cuota_index) : 0;
    const updatedCuotas = [...parsedCredito.cuotas];
    if (idxToReset >= 0 && idxToReset < updatedCuotas.length && updatedCuotas[idxToReset] !== 'no corresponde') {
      updatedCuotas[idxToReset] = '0';
    }

    const newTotalPagado = updatedCuotas.reduce((sum: number, val: string) => {
      return val !== 'no corresponde' ? sum + (Number(val) || 0) : sum;
    }, 0);

    const newTotalDeuda = Math.max(0, parsedCredito.monto - newTotalPagado);

    const currentCuotasRecibos = { ...(parsedCredito.cuotas_recibos || {}) };
    delete currentCuotasRecibos[idxToReset];

    const metadataMetodo = construirDetallePagare({
      programa: parsedCredito.programa,
      fecha_compra: parsedCredito.fecha_compra,
      cuotas: updatedCuotas,
      plan_cuotas: parsedCredito.plan_cuotas || null,
      cuotas_recibos: currentCuotasRecibos,
      fechas_vencimiento: parsedCredito.fechas_vencimiento || null,
      total_pagado: newTotalPagado,
      total_deuda: newTotalDeuda
    });

    const updateDeletePayload: Record<string, any> = {
      detalle_financiero: metadataMetodo,
      estado: newTotalDeuda === 0 ? "Completado" : "Pendiente"
    };

    const { error: delUpdErr } = await admin.from("pagos").update(updateDeletePayload).eq("id", parsedCredito.id);
    if (delUpdErr) {
      console.warn('Advertencia al anular pago:', delUpdErr.message);
    }

    // Auditoría forense
    try {
      await admin.from("audit_logs").insert({
        usuario_email: "admin@edumin.pe",
        accion: "ANULACION_PAGO_CON_JUSTIFICACION",
        detalles: {
          pago_id: parsedCredito.id,
          numero_documento: parsedCredito.numero_documento,
          num_credito: parsedCredito.num_credito,
          cuota_index: idxToReset,
          motivo_anulacion: motivoFinal,
          cuotas: updatedCuotas,
          total_pagado: newTotalPagado,
          total_deuda: newTotalDeuda
        }
      });
    } catch (e) {
      console.error(e);
    }

    return NextResponse.json({
      success: true,
      message: "Cuota anulada exitosamente en el cronograma."
    });
  } catch (error: any) {
    console.error("Error en DELETE /api/admin/pagos:", error);
    return NextResponse.json({ error: error.message || "Error al anular pago" }, { status: 500 });
  }
}
