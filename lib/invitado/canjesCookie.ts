export const INVITADO_CANJES_COOKIE = 'edumin_invitado_canjes';

export interface InvitadoCanjesData {
  diplomados: Array<{
    id: string;
    codigo?: string;
    titulo: string;
    slug?: string;
    avance: number;
    completado: boolean;
    fecha_inicio: string;
    modulos?: any[];
  }>;
  cursos: Array<{
    id: string;
    codigo?: string;
    titulo: string;
    tipo?: string;
    avance: number;
    completado: boolean;
    fecha_inicio: string;
  }>;
}

function esValorValido(v: any): boolean {
  if (typeof v !== 'string') return false;
  const t = v.trim();
  return t.length > 0 && !t.includes('[object Object]');
}

export function leerCanjesInvitadoDesdeCookie(raw?: string | null): InvitadoCanjesData {
  if (!raw) return { diplomados: [], cursos: [] };
  try {
    const decoded = decodeURIComponent(raw);
    const parsed = JSON.parse(decoded);
    return {
      diplomados: Array.isArray(parsed?.diplomados)
        ? parsed.diplomados.filter((d: any) => d && (esValorValido(d.id) || esValorValido(d.codigo) || esValorValido(d.titulo)))
        : [],
      cursos: Array.isArray(parsed?.cursos)
        ? parsed.cursos.filter((c: any) => c && (esValorValido(c.id) || esValorValido(c.codigo) || esValorValido(c.titulo)))
        : [],
    };
  } catch {
    return { diplomados: [], cursos: [] };
  }
}

export function serializarCanjesInvitado(data: InvitadoCanjesData): string {
  return encodeURIComponent(JSON.stringify(data));
}

export function fusionarProgramasUnicos<T extends { id?: string; codigo?: string; titulo?: string }>(
  base: T[],
  extras: T[]
): T[] {
  const result = [...base];
  const clave = (item: T) =>
    String(item.codigo || item.id || item.titulo || '')
      .trim()
      .toLowerCase();

  const vistos = new Set(result.map(clave).filter(Boolean));
  for (const item of extras) {
    const k = clave(item);
    if (k && !vistos.has(k)) {
      vistos.add(k);
      result.push(item);
    }
  }
  return result;
}
