import { type InvitadoPublicConfig, INVITADO_DEFAULT_CONFIG, aInvitadoPublicConfig } from '@/lib/types/invitado';

export const INVITADO_SESSION_KEY = 'edumin_invitado_session_v1';

export interface InvitadoDiplomado {
  id: string;
  slug?: string;
  codigo?: string;
  titulo: string;
  imagen?: string;
  modulos?: Array<{ numero?: number; titulo?: string }>;
  totalModulos?: number;
  fechaInscripcion: string;
}

export interface InvitadoCurso {
  id: string;
  slug?: string;
  codigo?: string;
  titulo: string;
  tipo?: 'CURSO' | 'TALLER';
  imagen?: string;
  horas?: string;
  fechaInscripcion: string;
}

export interface InvitadoSessionState {
  activo: boolean;
  iniciadoEn: number;
  expiraEn: number;
  config: InvitadoPublicConfig;
  diplomados: InvitadoDiplomado[];
  cursos: InvitadoCurso[];
}

export function esCookieInvitadoActiva(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split(';').some((c) => c.trim().startsWith('edumin_invitado=1'));
}

export function crearSesionInvitadoLocal(config: InvitadoPublicConfig): InvitadoSessionState {
  const ahora = Date.now();
  const duracionMs = Math.max(5, config.duracionMinutos || 60) * 60 * 1000;
  const state: InvitadoSessionState = {
    activo: true,
    iniciadoEn: ahora,
    expiraEn: ahora + duracionMs,
    config,
    diplomados: [],
    cursos: [],
  };
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(INVITADO_SESSION_KEY, JSON.stringify(state));
    } catch {
      // ignorar si sessionStorage está restringido
    }
  }
  return state;
}

export function leerSesionInvitadoLocal(): InvitadoSessionState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(INVITADO_SESSION_KEY);
    if (!raw) {
      if (esCookieInvitadoActiva()) {
        return crearSesionInvitadoLocal(aInvitadoPublicConfig(INVITADO_DEFAULT_CONFIG));
      }
      return null;
    }
    const parsed = JSON.parse(raw) as InvitadoSessionState;
    if (!parsed?.activo || Date.now() > Number(parsed.expiraEn || 0)) {
      limpiarSesionInvitadoLocal();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function guardarSesionInvitadoLocal(state: InvitadoSessionState): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(INVITADO_SESSION_KEY, JSON.stringify(state));
  } catch {
    // ignorar
  }
}

export function limpiarSesionInvitadoLocal(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(INVITADO_SESSION_KEY);
  } catch {
    // ignorar
  }
  if (typeof document !== 'undefined') {
    document.cookie = 'edumin_invitado=; path=/; max-age=0; SameSite=Lax';
  }
}

export function tieneAccesoClaseInvitado(indiceClaseCeroBased: number, clasesLiberadas: number): boolean {
  return indiceClaseCeroBased < Math.max(1, clasesLiberadas || 1);
}
