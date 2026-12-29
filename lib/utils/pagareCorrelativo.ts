import { parsearDetalleFinanciero } from '@/lib/utils/detalleFinanciero';

/**
 * Utilidad institucional para gestión de correlativos únicos de pagarés EDUMIN.
 * Formato oficial único: YYYY-XXXXXXX (ej: 2026-0000001, 2026-0000002)
 */

export function parsearCorrelativoPagare(
  pagareStr: string | null | undefined,
  anioObjetivo?: number
): number | null {
  if (!pagareStr || typeof pagareStr !== 'string') return null;
  const match = pagareStr.trim().match(/^(\d{4})-(\d+)$/);
  if (!match) return null;

  const anio = parseInt(match[1], 10);
  const num = parseInt(match[2], 10);
  if (anioObjetivo && anio !== anioObjetivo) return null;
  if (isNaN(num) || num <= 0) return null;
  return num;
}

export function formatearNroPagare(numero: number, anio: number = new Date().getFullYear()): string {
  const correlativo = Math.max(1, numero);
  const pad = String(correlativo).padStart(7, '0');
  return `${anio}-${pad}`;
}

export function obtenerSiguientePagare(
  pagosRegistrados: any[] = [],
  auditLogs: any[] = [],
  anio: number = new Date().getFullYear()
): string {
  const numeros = new Set<number>();

  const evaluar = (valor: any) => {
    const num = parsearCorrelativoPagare(valor, anio);
    if (num && num > 0) {
      numeros.add(num);
    }
  };

  pagosRegistrados.forEach((pago) => {
    if (!pago) return;
    evaluar(pago.nro_pagare);

    const det = parsearDetalleFinanciero(pago.detalle_financiero ?? pago.metodo);
    if (det.data?.nro_pagare) {
      evaluar(det.data.nro_pagare);
    }
  });

  auditLogs.forEach((log) => {
    evaluar(log?.detalles?.nro_pagare);
  });

  // Ignorar saltos anómalos (ej. códigos aleatorios como 5400607 u 8309843)
  // avanzando sobre la secuencia real (tolerancia máxima de 1000 respecto al último número válido).
  const ordenados = Array.from(numeros).sort((a, b) => a - b);
  let maxCorrelativo = 0;
  for (const num of ordenados) {
    if (maxCorrelativo === 0 || num - maxCorrelativo <= 1000) {
      maxCorrelativo = num;
    } else {
      break;
    }
  }

  return formatearNroPagare(maxCorrelativo + 1, anio);
}
