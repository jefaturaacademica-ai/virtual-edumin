import { parsearDetalleFinanciero } from '@/lib/utils/detalleFinanciero';

const TEST_DNIS = new Set([
  '11111111', '22222222', '33333333', '70707070', '72727272', '73737373',
  '74747474', '75757575', '76767676', '77777777', '07777777', '77777717',
  '77777727', '77777737', '77777747', '77777757', '77777767', '77777787',
  '77777797', '77777798', '11223344', '72345678', '73456789', '74567890',
  '75678901', '76789012', '757655479', '78866693', '78866694', '78866695',
  '72047272', '72040674',
]);

const TEST_KEYWORDS = [
  'prueba', 'test', 'demo', 'apis', 'pihorella', 'fiofio',
  'eleemeseedumin', 'carlusita', 'control lms',
];

export function isTestAccount(dni?: string | null, fullName?: string | null): boolean {
  const cleanDni = String(dni || '').trim().toUpperCase();
  if (!cleanDni) return false;
  if (TEST_DNIS.has(cleanDni) || cleanDni.startsWith('PA')) return true;
  const lowName = String(fullName || '').toLowerCase();
  return TEST_KEYWORDS.some((kw) => lowName.includes(kw));
}

export interface ParsedContratoPago {
  id: string;
  profileId: string;
  dni: string;
  paqueteId: string;
  paqueteNombre: string;
  montoPactado: number;
  totalPagado: number;
  totalDeuda: number;
  estado: string;
  esCargoExtra: boolean;
  cuotasPagadasCount: number;
  cuotasTotalesCount: number;
  montoVencido: number;
  cuotasVencidasCount: number;
  diasAtrasoMax: number;
  montoPorVencer30d: number;
  proximaFechaVencimiento: string | null;
  proximaCuotaMonto: number;
  recibos: Array<{ fecha: string; monto: number; metodo: string; nro_recibo: string }>;
  createdAt: string;
}

export function parsePagoContrato(p: any, hoy: Date = new Date()): ParsedContratoPago {
  const parsedDet = parsearDetalleFinanciero(p.detalle_financiero);
  const esCargoExtra = parsedDet.esCargoExtra;
  const det = parsedDet.data;
  const montoPactado = Number(p.monto) || 0;
  const estado = String(p.estado || 'Pendiente');

  let totalPagado = 0;
  let totalDeuda = montoPactado;

  if (det && typeof det.total_pagado === 'number') {
    totalPagado = Math.max(0, Number(det.total_pagado) || 0);
    totalDeuda = Math.max(0, Number(det.total_deuda ?? Math.max(0, montoPactado - totalPagado)));
  } else if (['Completado', 'Pagado', 'APROBADO'].includes(estado)) {
    totalPagado = montoPactado;
    totalDeuda = 0;
  }

  const cuotas = Array.isArray(det?.cuotas) ? det.cuotas : [];
  const fechasVenc = Array.isArray(det?.fechas_vencimiento) ? det.fechas_vencimiento : [];
  const cuotasRecibos = det?.cuotas_recibos && typeof det.cuotas_recibos === 'object' ? det.cuotas_recibos : {};

  let cuotasPagadasCount = 0;
  let cuotasTotalesCount = 0;
  let cuotasPendientesCount = 0;

  cuotas.forEach((c: any) => {
    const s = String(c ?? '').trim().toLowerCase();
    if (!s || s === 'no corresponde') return;
    cuotasTotalesCount++;
    if (Number(s) > 0) cuotasPagadasCount++;
    else cuotasPendientesCount++;
  });

  if (cuotasTotalesCount === 0 && montoPactado > 0) {
    cuotasTotalesCount = 1;
    if (totalDeuda <= 0) cuotasPagadasCount = 1;
    else cuotasPendientesCount = 1;
  }

  const montoCuotaEstimado =
    cuotasPendientesCount > 0 && totalDeuda > 0
      ? totalDeuda / cuotasPendientesCount
      : 0;

  let montoVencido = 0;
  let cuotasVencidasCount = 0;
  let diasAtrasoMax = 0;
  let montoPorVencer30d = 0;
  let proximaFechaVencimiento: string | null = null;
  let proximaCuotaMonto = 0;

  const hoyMs = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
  const en30dMs = hoyMs + 30 * 86400000;

  if (!esCargoExtra && totalDeuda > 0) {
    for (let i = 0; i < cuotas.length; i++) {
      const valStr = String(cuotas[i] ?? '').trim().toLowerCase();
      if (!valStr || valStr === 'no corresponde') continue;
      if (Number(valStr) > 0) continue; // ya pagada

      const fStr = fechasVenc[i];
      if (!fStr) continue;
      const fDate = new Date(String(fStr).split('T')[0] + 'T00:00:00');
      if (isNaN(fDate.getTime())) continue;
      const fMs = fDate.getTime();

      if (fMs < hoyMs) {
        cuotasVencidasCount++;
        montoVencido += montoCuotaEstimado;
        const dias = Math.floor((hoyMs - fMs) / 86400000);
        if (dias > diasAtrasoMax) diasAtrasoMax = dias;
      } else {
        if (!proximaFechaVencimiento || fStr < proximaFechaVencimiento) {
          proximaFechaVencimiento = String(fStr).split('T')[0];
          proximaCuotaMonto = montoCuotaEstimado;
        }
        if (fMs <= en30dMs) {
          montoPorVencer30d += montoCuotaEstimado;
        }
      }
    }
  }

  // Extraer recibos reales con fecha
  const recibos: Array<{ fecha: string; monto: number; metodo: string; nro_recibo: string }> = [];
  Object.entries(cuotasRecibos).forEach(([idxStr, rec]: [string, any]) => {
    const idx = Number(idxStr);
    const cVal = Number(cuotas[idx] ?? 0);
    if (cVal > 0 && rec && typeof rec === 'object') {
      recibos.push({
        fecha: String(rec.fecha || p.created_at || ''),
        monto: cVal,
        metodo: String(rec.metodo || 'Transferencia'),
        nro_recibo: String(rec.nro_recibo || ''),
      });
    }
  });
  if (recibos.length === 0 && totalPagado > 0) {
    recibos.push({
      fecha: String(p.created_at || ''),
      monto: totalPagado,
      metodo: 'Registro',
      nro_recibo: '',
    });
  }

  const pkgSnap = p.paquete_snapshot && typeof p.paquete_snapshot === 'object' ? p.paquete_snapshot : null;

  return {
    id: String(p.id),
    profileId: String(p.profile_id || ''),
    dni: String(p.numero_documento || '').trim(),
    paqueteId: String(p.paquete_id || pkgSnap?.id || 'SIN PAQUETE').toUpperCase().trim(),
    paqueteNombre: String(pkgSnap?.nombre || p.paquete_id || 'SIN PAQUETE'),
    montoPactado,
    totalPagado,
    totalDeuda,
    estado,
    esCargoExtra,
    cuotasPagadasCount,
    cuotasTotalesCount,
    montoVencido: Math.round(montoVencido * 100) / 100,
    cuotasVencidasCount,
    diasAtrasoMax,
    montoPorVencer30d: Math.round(montoPorVencer30d * 100) / 100,
    proximaFechaVencimiento,
    proximaCuotaMonto: Math.round(proximaCuotaMonto * 100) / 100,
    recibos,
    createdAt: String(p.created_at || ''),
  };
}
