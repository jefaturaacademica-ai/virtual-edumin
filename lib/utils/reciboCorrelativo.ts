import { parsearDetalleFinanciero } from '@/lib/utils/detalleFinanciero';

/**
 * Utilidad institucional para gestión de correlativos de recibos oficiales EDUMIN.
 * Formato oficial único: REC-YYYY-XXXXX (ej: REC-2026-00001, REC-2026-00002)
 *
 * REGLAS INSTITUCIONALES:
 * 1. Todos los recibos (cuotas académicas y cargos extras) siguen la misma serie correlativa consecutiva.
 * 2. Ningún recibo incluye dígitos del DNI del estudiante (los recibos son de caja institucional correlativos).
 * 3. Ningún recibo incluye la palabra "CARGO" en su correlativo.
 */

export function parsearNumeroCorrelativo(
  reciboStr: string | null | undefined,
  anioObjetivo?: number
): number | null {
  if (!reciboStr || typeof reciboStr !== 'string') return null;
  const str = reciboStr.trim();

  // Descartar si incluye CARGO explícito (ej: REC-CARGO-7070-01)
  if (/CARGO/i.test(str)) {
    return null;
  }

  // Descartar formato antiguo que incluía DNI: REC-YYYY-DNI-CUOTA (ej: REC-2026-7070-01 o REC-2026-2117-02)
  if (/^REC-\d{4}-\d{4,8}-\d+$/i.test(str)) {
    return null;
  }

  // Coincidir con formato estándar REC-YYYY-XXXXX o REC-XXXXX (ej: REC-2026-00001 o REC-00001)
  const match = str.match(/^REC(?:-(\d{4}))?-(\d+)$/i);
  if (match) {
    const anioStr = match[1];
    if (anioObjetivo && anioStr && parseInt(anioStr, 10) !== anioObjetivo) {
      return null;
    }
    const rawDigits = match[2];
    const num = parseInt(rawDigits, 10);
    if (!isNaN(num) && num > 0) {
      return num;
    }
  }

  return null;
}

export function formatearNroRecibo(numero: number, anio: number = new Date().getFullYear()): string {
  const correlativo = Math.max(1, numero);
  const pad = String(correlativo).padStart(5, '0');
  return `REC-${anio}-${pad}`;
}

export function obtenerSiguienteCorrelativo(
  pagosRegistrados: any[] = [],
  auditLogs: any[] = [],
  anio: number = new Date().getFullYear()
): string {
  const numeros = new Set<number>();

  const evaluar = (valor: any, filtrarAnio: boolean = true) => {
    const num = parsearNumeroCorrelativo(valor, filtrarAnio ? anio : undefined);
    if (num && num > 0) {
      numeros.add(num);
    }
  };

  pagosRegistrados.forEach((pago) => {
    if (!pago) return;

    // 1. Campo nro_recibo en tabla pagos
    if (pago.nro_recibo) {
      evaluar(pago.nro_recibo, true);
    }

    // 2. Campo comprobante (si es formato REC-)
    if (pago.comprobante && typeof pago.comprobante === 'string' && pago.comprobante.startsWith('REC-')) {
      evaluar(pago.comprobante, true);
    }

    // 3. Sub-recibos por cuota (cuotas_recibos)
    if (pago.cuotas_recibos && typeof pago.cuotas_recibos === 'object') {
      Object.values(pago.cuotas_recibos).forEach((cr: any) => {
        if (cr?.nro_recibo) {
          evaluar(cr.nro_recibo, true);
        }
      });
    }

    // 4. Campo detalle_financiero (jsonb o string legacy)
    const det = parsearDetalleFinanciero(pago.detalle_financiero ?? pago.metodo);
    if (det.data) {
      const parsed = det.data;
      if (det.esCargoExtra && parsed.nro_recibo) {
        evaluar(parsed.nro_recibo, true);
      }
      if (parsed.cuotas_recibos && typeof parsed.cuotas_recibos === 'object') {
        Object.values(parsed.cuotas_recibos).forEach((cr: any) => {
          if (cr?.nro_recibo) {
            evaluar(cr.nro_recibo, true);
          }
        });
      }
      if (parsed.ultimo_pago?.nro_recibo) {
        evaluar(parsed.ultimo_pago.nro_recibo, true);
      }
    }
  });

  // 5. Historial de auditoría para evitar cualquier salto o desajuste
  if (Array.isArray(auditLogs)) {
    auditLogs.forEach((audit) => {
      const d = audit?.detalles;
      if (!d) return;
      const r = d.nro_recibo || d.recibo || (typeof d.comprobante === 'string' && d.comprobante.startsWith('REC-') ? d.comprobante : null);
      if (r) {
        evaluar(r, true);
      }
    });
  }

  // Ignorar saltos anómalos (ej. recibos de migración/prueba como 80xxx o 90xxx)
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

  return formatearNroRecibo(maxCorrelativo + 1, anio);
}
