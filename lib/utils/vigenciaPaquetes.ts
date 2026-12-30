import { PaqueteDefinicion } from '@/lib/types/paquetes';
import { parsearDetalleFinanciero } from '@/lib/utils/detalleFinanciero';

export interface ResultadoVigenciaAcceso {
  cuentaDesactivada: boolean;
  paqueteVencido: boolean;
  accesoRestringido: boolean;
  fechaVencimiento: string | null;
  motivo: string | null;
}

function normalizarTexto(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

function extraerFechaIso(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function sumarMesesCalendarioIso(fechaBaseIso: string, meses: number): string {
  const [y, m, d] = fechaBaseIso.split('-').map(Number);
  const targetMonth = (m - 1) + Math.max(0, Math.round(meses));
  const candidate = new Date(Date.UTC(y, targetMonth, d));
  const expectedMonth = ((targetMonth % 12) + 12) % 12;
  const finalDate =
    candidate.getUTCMonth() !== expectedMonth
      ? new Date(Date.UTC(y, targetMonth + 1, 0))
      : candidate;
  const fy = finalDate.getUTCFullYear();
  const fm = String(finalDate.getUTCMonth() + 1).padStart(2, '0');
  const fd = String(finalDate.getUTCDate()).padStart(2, '0');
  return `${fy}-${fm}-${fd}`;
}

function resolverDuracionMesesPaquete(
  nombreOId: string | null | undefined,
  paquetesCatalogo: PaqueteDefinicion[],
  fallbackMeses: number = 12
): number {
  const norm = normalizarTexto(nombreOId);
  if (!norm) return fallbackMeses;

  const match = paquetesCatalogo.find(
    (p) => normalizarTexto(p.id) === norm || normalizarTexto(p.nombre) === norm
  ) || paquetesCatalogo.find(
    (p) => norm.includes(normalizarTexto(p.id)) || norm.includes(normalizarTexto(p.nombre))
  );

  if (match && Number(match.duracionMeses) > 0) {
    return Number(match.duracionMeses);
  }
  if (norm.includes('ILIMITADO')) return 24;
  return fallbackMeses;
}

/**
 * Evalúa si el estudiante tiene acceso vigente al aula virtual:
 * - `cuentaDesactivada`: bloqueo manual desde Ficha 360 (`profiles.bloqueado`).
 * - `paqueteVencido`: vencimiento automático según `duracionMeses` de sus paquetes.
 *   Si el estudiante posee 2 o más paquetes/contratos, toma la fecha de vencimiento más lejana.
 */
export function evaluarVigenciaAccesoEstudiante(
  profile: any,
  rawPagos: any[] = [],
  paquetesCatalogo: PaqueteDefinicion[] = []
): ResultadoVigenciaAcceso {
  if (!profile) {
    return {
      cuentaDesactivada: false,
      paqueteVencido: false,
      accesoRestringido: false,
      fechaVencimiento: null,
      motivo: null,
    };
  }

  const cuentaDesactivada = Boolean(profile.bloqueado);

  const rolAdmin = String(profile.roles?.administrativo || '').toUpperCase();
  const rolAcad = String(profile.roles?.academico || '').toUpperCase();
  const rolLegacy = String(profile.role || '').toUpperCase();
  const esPersonalInterno =
    rolAdmin === 'SUPERADMIN' ||
    rolAdmin === 'ADMIN' ||
    rolAcad === 'DOCENTE' ||
    rolLegacy === 'SUPERADMIN' ||
    rolLegacy === 'ADMIN' ||
    rolLegacy === 'DOCENTE';

  if (esPersonalInterno) {
    return {
      cuentaDesactivada,
      paqueteVencido: false,
      accesoRestringido: cuentaDesactivada,
      fechaVencimiento: null,
      motivo: cuentaDesactivada ? 'Tu cuenta está desactivada. Por favor, comunícate con la institución.' : null,
    };
  }

  const duracionPrincipal = 12;

  const fechasFin: string[] = [];

  // 2. Contratos / paquetes registrados en `pagos` (priorizar `fecha_vencimiento` explícita de cada contrato)
  let tieneFechaExplicitaEnPagos = false;
  for (const pag of Array.isArray(rawPagos) ? rawPagos : []) {
    if (!pag || pag.is_cargo_extra) continue;
    const det = parsearDetalleFinanciero(pag.detalle_financiero ?? pag.metodo);
    if (det.esCargoExtra) continue;

    const fechaExplicita = extraerFechaIso(pag.fecha_vencimiento);
    if (fechaExplicita) {
      fechasFin.push(fechaExplicita);
      tieneFechaExplicitaEnPagos = true;
      continue;
    }

    let fechaPago = extraerFechaIso(pag.created_at);

    let paqueteFila: string | null = pag.paquete_id || pag.paquete || pag.paquete_adquirido || pag.concepto || null;
    let duracionFila = Number(pag.paquete_snapshot?.duracionMeses || 0);

    if (det.data) {
      const parsed = det.data;
      paqueteFila = parsed.paquete || parsed.paquete_adquirido || parsed.concepto || paqueteFila;
      duracionFila = duracionFila || Number(parsed.duracionMeses || parsed.duracion_meses || 0);
      fechaPago = extraerFechaIso(parsed.fecha_compra || parsed.fechas_vencimiento?.[0]) || fechaPago;
    }

    if (!fechaPago) continue;

    const duracionEfectiva =
      duracionFila > 0
        ? duracionFila
        : resolverDuracionMesesPaquete(paqueteFila, paquetesCatalogo, duracionPrincipal);

    if (duracionEfectiva > 0) {
      fechasFin.push(sumarMesesCalendarioIso(fechaPago, duracionEfectiva));
    }
  }

  // 1. Paquete principal del perfil (solo como respaldo si ningún contrato en `pagos` trajo fecha_vencimiento explícita)
  if (!tieneFechaExplicitaEnPagos) {
    const fechaInicioPerfil = extraerFechaIso(profile.created_at);
    if (fechaInicioPerfil && duracionPrincipal > 0) {
      fechasFin.push(sumarMesesCalendarioIso(fechaInicioPerfil, duracionPrincipal));
    }
  }

  // 3. Prórroga manual si extiende la fecha
  const prorrogaIso = extraerFechaIso(profile.prorroga_hasta);
  if (prorrogaIso) {
    fechasFin.push(prorrogaIso);
  }

  const fechaVencimiento =
    fechasFin.length > 0 ? fechasFin.reduce((max, cur) => (cur > max ? cur : max), fechasFin[0]) : null;

  const hoyIso = new Date().toISOString().split('T')[0];
  const paqueteVencido = Boolean(fechaVencimiento && hoyIso > fechaVencimiento);

  let motivo: string | null = null;
  if (cuentaDesactivada) {
    motivo = 'Tu cuenta está desactivada, comunícate con la institución.';
  } else if (paqueteVencido) {
    motivo = 'Tu periodo de acceso ha finalizado, comunícate con la institución.';
  }

  return {
    cuentaDesactivada,
    paqueteVencido,
    accesoRestringido: cuentaDesactivada || paqueteVencido,
    fechaVencimiento,
    motivo,
  };
}
