export interface EstadoExamenPersistido {
  startedAtMs: number;
  fechaInicioIso: string;
  durationSec: number;
  preguntas: any[];
  respuestas: Record<string, number[]>;
  config: any;
  codigoPrograma: string;
  modulo: string;
  moduloNombre?: string;
  moduloIdx?: number;
}

const PREFIX = 'edumin_examen_activo';

export function claveExamenActivo(dni: string, codigoPrograma: string, modulo: string): string {
  const d = String(dni || '').trim().toUpperCase();
  const c = String(codigoPrograma || '').trim().toUpperCase();
  const m = String(modulo || '').trim().toUpperCase();
  return `${PREFIX}:${d}:${c}:${m}`;
}

export function guardarEstadoExamenActivo(estado: EstadoExamenPersistido, dni: string): void {
  if (typeof window === 'undefined') return;
  try {
    const key = claveExamenActivo(dni, estado.codigoPrograma, estado.modulo);
    window.localStorage.setItem(key, JSON.stringify(estado));
  } catch {
    // Ignorar errores de cuota de almacenamiento
  }
}

export function actualizarRespuestasExamenActivo(
  dni: string,
  codigoPrograma: string,
  modulo: string,
  respuestas: Record<string, number[]>
): void {
  const actual = leerEstadoExamenActivo(dni, codigoPrograma, modulo);
  if (!actual) return;
  guardarEstadoExamenActivo({ ...actual, respuestas }, dni);
}

export function leerEstadoExamenActivo(
  dni: string,
  codigoPrograma: string,
  modulo: string
): EstadoExamenPersistido | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = claveExamenActivo(dni, codigoPrograma, modulo);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.startedAtMs !== 'number' || !Array.isArray(parsed.preguntas)) {
      return null;
    }
    return parsed as EstadoExamenPersistido;
  } catch {
    return null;
  }
}

export function limpiarEstadoExamenActivo(dni: string, codigoPrograma: string, modulo: string): void {
  if (typeof window === 'undefined') return;
  try {
    const key = claveExamenActivo(dni, codigoPrograma, modulo);
    window.localStorage.removeItem(key);
  } catch {
    // Ignorar
  }
}

export function listarExamenesActivosPorPrograma(
  dni: string,
  codigoPrograma: string
): EstadoExamenPersistido[] {
  if (typeof window === 'undefined') return [];
  const d = String(dni || '').trim().toUpperCase();
  const c = String(codigoPrograma || '').trim().toUpperCase();
  const pref = `${PREFIX}:${d}:${c}:`;
  const encontrados: EstadoExamenPersistido[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(pref)) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.startedAtMs === 'number' && Array.isArray(parsed.preguntas)) {
        encontrados.push(parsed as EstadoExamenPersistido);
      }
    }
  } catch {
    // Ignorar
  }
  return encontrados;
}

export function calcularSegundosRestantes(startedAtMs: number, durationSec: number): number {
  const finMs = startedAtMs + Math.max(1, durationSec) * 1000;
  return Math.max(0, Math.ceil((finMs - Date.now()) / 1000));
}
