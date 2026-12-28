'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Lock, MessageCircle } from 'lucide-react';
import {
  type InvitadoSessionState,
  type InvitadoDiplomado,
  type InvitadoCurso,
  esCookieInvitadoActiva,
  leerSesionInvitadoLocal,
  guardarSesionInvitadoLocal,
  crearSesionInvitadoLocal,
  limpiarSesionInvitadoLocal,
} from '@/lib/invitado/sessionStore';
import { type InvitadoPublicConfig, INVITADO_DEFAULT_CONFIG, aInvitadoPublicConfig } from '@/lib/types/invitado';
import { LOGIN_CONTACT_INFO } from '@/lib/data/loginContactInfo';

interface InvitadoContextValue {
  esInvitado: boolean;
  config: InvitadoPublicConfig;
  diplomados: InvitadoDiplomado[];
  cursos: InvitadoCurso[];
  creditosDiplomadosDisponibles: number;
  creditosCursosDisponibles: number;
  inscribirDiplomado: (item: Omit<InvitadoDiplomado, 'fechaInscripcion'>) => { ok: boolean; error?: string };
  inscribirCurso: (item: Omit<InvitadoCurso, 'fechaInscripcion'>) => { ok: boolean; error?: string };
  mostrarAvisoBloqueado: (mensajePersonalizado?: string) => void;
  cerrarSesionInvitado: () => Promise<void>;
}

const DEFAULT_PUBLIC = aInvitadoPublicConfig(INVITADO_DEFAULT_CONFIG);

const InvitadoContext = createContext<InvitadoContextValue>({
  esInvitado: false,
  config: DEFAULT_PUBLIC,
  diplomados: [],
  cursos: [],
  creditosDiplomadosDisponibles: DEFAULT_PUBLIC.creditosDiplomados,
  creditosCursosDisponibles: DEFAULT_PUBLIC.creditosCursos,
  inscribirDiplomado: () => ({ ok: false }),
  inscribirCurso: () => ({ ok: false }),
  mostrarAvisoBloqueado: () => {},
  cerrarSesionInvitado: async () => {},
});

export function InvitadoProvider({ children }: { children: React.ReactNode }) {
  const [esInvitado, setEsInvitado] = useState(false);
  const [sessionState, setSessionState] = useState<InvitadoSessionState | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const cookieActiva = esCookieInvitadoActiva();
    if (!cookieActiva) {
      setEsInvitado(false);
      setSessionState(null);
      return;
    }

    const local = leerSesionInvitadoLocal() || crearSesionInvitadoLocal(DEFAULT_PUBLIC);
    setEsInvitado(true);
    setSessionState(local);

    // Sincronizar la configuración más reciente (nombre, créditos, clases liberadas, dreambuilder, mensaje)
    fetch('/api/invitado/config', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.config) return;
        if (!data.config.activo) {
          limpiarSesionInvitadoLocal();
          fetch('/api/invitado/sesion', { method: 'DELETE' }).catch(() => {});
          setEsInvitado(false);
          setSessionState(null);
          return;
        }
        setSessionState((prev) => {
          const base = prev || crearSesionInvitadoLocal(data.config);
          const next: InvitadoSessionState = { ...base, config: data.config };
          guardarSesionInvitadoLocal(next);
          return next;
        });
      })
      .catch(() => {});
  }, []);

  const mostrarAvisoBloqueado = useCallback(
    (mensajePersonalizado?: string) => {
      const msg =
        (typeof mensajePersonalizado === 'string' && mensajePersonalizado.trim()) ||
        sessionState?.config?.mensajeBloqueado ||
        DEFAULT_PUBLIC.mensajeBloqueado;
      setToastMsg(msg);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setToastMsg(null);
      }, 5000);
    },
    [sessionState?.config?.mensajeBloqueado]
  );

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<{ mensaje?: string }>;
      mostrarAvisoBloqueado(custom.detail?.mensaje);
    };
    window.addEventListener('invitado-recurso-bloqueado', handler);
    return () => {
      window.removeEventListener('invitado-recurso-bloqueado', handler);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [mostrarAvisoBloqueado]);

  const inscribirDiplomado = useCallback(
    (item: Omit<InvitadoDiplomado, 'fechaInscripcion'>) => {
      if (!sessionState) return { ok: false, error: 'Sesión de invitado no activa.' };
      const yaInscrito = sessionState.diplomados.some(
        (d) => d.id === item.id || (item.codigo && d.codigo === item.codigo)
      );
      if (yaInscrito) return { ok: true };
      const disponibles = sessionState.config.creditosDiplomados - sessionState.diplomados.length;
      if (disponibles <= 0) {
        mostrarAvisoBloqueado('Ya utilizaste tus créditos de prueba en diplomados. Contacta a un asesor para acceder al catálogo completo.');
        return { ok: false, error: 'Sin créditos de diplomados disponibles.' };
      }
      const next: InvitadoSessionState = {
        ...sessionState,
        diplomados: [
          ...sessionState.diplomados,
          { ...item, fechaInscripcion: new Date().toISOString().split('T')[0] },
        ],
      };
      setSessionState(next);
      guardarSesionInvitadoLocal(next);
      return { ok: true };
    },
    [sessionState, mostrarAvisoBloqueado]
  );

  const inscribirCurso = useCallback(
    (item: Omit<InvitadoCurso, 'fechaInscripcion'>) => {
      if (!sessionState) return { ok: false, error: 'Sesión de invitado no activa.' };
      const yaInscrito = sessionState.cursos.some(
        (c) => c.id === item.id || (item.codigo && c.codigo === item.codigo)
      );
      if (yaInscrito) return { ok: true };
      const disponibles = sessionState.config.creditosCursos - sessionState.cursos.length;
      if (disponibles <= 0) {
        mostrarAvisoBloqueado('Ya utilizaste tus créditos de prueba en cursos. Contacta a un asesor para acceder al catálogo completo.');
        return { ok: false, error: 'Sin créditos de cursos disponibles.' };
      }
      const next: InvitadoSessionState = {
        ...sessionState,
        cursos: [
          ...sessionState.cursos,
          { ...item, fechaInscripcion: new Date().toISOString().split('T')[0] },
        ],
      };
      setSessionState(next);
      guardarSesionInvitadoLocal(next);
      return { ok: true };
    },
    [sessionState, mostrarAvisoBloqueado]
  );

  const cerrarSesionInvitado = useCallback(async () => {
    limpiarSesionInvitadoLocal();
    setEsInvitado(false);
    setSessionState(null);
    await fetch('/api/invitado/sesion', { method: 'DELETE' }).catch(() => {});
  }, []);

  const config = sessionState?.config || DEFAULT_PUBLIC;
  const diplomados = sessionState?.diplomados || [];
  const cursos = sessionState?.cursos || [];
  const creditosDiplomadosDisponibles = Math.max(0, config.creditosDiplomados - diplomados.length);
  const creditosCursosDisponibles = Math.max(0, config.creditosCursos - cursos.length);

  return (
    <InvitadoContext.Provider
      value={{
        esInvitado,
        config,
        diplomados,
        cursos,
        creditosDiplomadosDisponibles,
        creditosCursosDisponibles,
        inscribirDiplomado,
        inscribirCurso,
        mostrarAvisoBloqueado,
        cerrarSesionInvitado,
      }}
    >
      {children}

      {/* Toast global no bloqueante para recursos restringidos en modo invitado */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-[100] max-w-sm w-[calc(100vw-2.5rem)] pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-200"
        >
          <div className="bg-slate-950/95 text-white border border-indigo-500/40 rounded-2xl shadow-2xl shadow-slate-950/60 backdrop-blur-md p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="size-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-300 grid place-items-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white leading-snug">Contenido restringido</p>
                <p className="text-xs leading-relaxed text-slate-300 mt-0.5 text-balance">{toastMsg}</p>
              </div>
            </div>
            <a
              href={LOGIN_CONTACT_INFO.canales.academicas.enlace}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shadow-sm cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Hablar con una asesora por WhatsApp</span>
            </a>
          </div>
        </div>
      )}
    </InvitadoContext.Provider>
  );
}

export function useInvitado() {
  return useContext(InvitadoContext);
}
