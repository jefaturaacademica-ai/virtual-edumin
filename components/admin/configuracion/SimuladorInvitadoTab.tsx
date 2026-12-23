'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  UserRound,
  GraduationCap,
  BookOpen,
  ExternalLink,
  Save,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  ShieldCheck,
  Clock,
  Layers,
  Lock,
  Sparkles,
} from 'lucide-react';
import { type InvitadoConfig, INVITADO_DEFAULT_CONFIG, INVITADO_DNI_RESERVADO } from '@/lib/types/invitado';

interface ColisionInfo {
  enUso: boolean;
  estudiante?: { id: string; nombres: string; apellidos: string; email: string | null };
}

interface SimuladorInvitadoTabProps {
  onExito?: (msg: string) => void;
}

export function SimuladorInvitadoTab({ onExito }: SimuladorInvitadoTabProps) {
  const [config, setConfig] = useState<InvitadoConfig>(INVITADO_DEFAULT_CONFIG);
  const [colision, setColision] = useState<ColisionInfo>({ enUso: false });
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [copiadoPerfilId, setCopiadoPerfilId] = useState<string | null>(null);
  const [guardandoActivo, setGuardandoActivo] = useState(false);
  const [nuevoPerfilSlug, setNuevoPerfilSlug] = useState('');
  const [nuevoPerfilEtiqueta, setNuevoPerfilEtiqueta] = useState('');
  const [nuevoPerfilDip, setNuevoPerfilDip] = useState(0);
  const [nuevoPerfilCur, setNuevoPerfilCur] = useState(1);
  const [nuevoPerfilClases, setNuevoPerfilClases] = useState(1);
  const [mostrarFormPerfil, setMostrarFormPerfil] = useState(false);

  const cargar = async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/configuracion-invitado', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.config) {
        setConfig(data.config);
        if (data.colision) setColision(data.colision);
      } else {
        setError(data.error || 'No se pudo cargar la configuración.');
      }
    } catch {
      setError('Error de conexión al cargar la configuración.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const guardarToggleActivo = async (nuevoActivo: boolean) => {
    setConfig((prev) => ({ ...prev, activo: nuevoActivo }));
    setGuardandoActivo(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/configuracion-invitado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activo: nuevoActivo }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setConfig((prev) => ({ ...prev, activo: !nuevoActivo }));
        setError(data.error || 'No se pudo actualizar el estado del modo invitado.');
      } else {
        setConfig(data.config);
        onExito?.(nuevoActivo ? 'Modo invitado activado en el login.' : 'Modo invitado desactivado en el login.');
      }
    } catch {
      setConfig((prev) => ({ ...prev, activo: !nuevoActivo }));
      setError('Error de conexión al actualizar el estado.');
    } finally {
      setGuardandoActivo(false);
    }
  };

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/configuracion-invitado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activo: config.activo,
          nombresInvitado: config.nombresInvitado,
          apellidosInvitado: config.apellidosInvitado,
          creditosDiplomados: Number(config.creditosDiplomados),
          creditosCursos: Number(config.creditosCursos),
          clasesLiberadas: Number(config.clasesLiberadas),
          mostrarDreambuilder: config.mostrarDreambuilder,
          duracionMinutos: Number(config.duracionMinutos),
          mensajeBloqueado: config.mensajeBloqueado,
          perfilesPersonalizados: config.perfilesPersonalizados || [],
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'No se pudo guardar la configuración.');
      } else {
        setConfig(data.config);
        onExito?.('Configuración del modo invitado guardada correctamente.');
      }
    } catch {
      setError('Error de conexión al guardar la configuración.');
    } finally {
      setGuardando(false);
    }
  };

  const copiarEnlaceInvitado = () => {
    const url = `${window.location.origin}/login?modo=invitado`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* BLOQUE 1: MODO INVITADO (CLIENTES EXTERNOS) */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-6 sm:p-7 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <UserRound className="w-5 h-5" />
              </div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                Modo invitado para clientes potenciales
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  config.activo
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                }`}
              >
                <span className={`size-1.5 rounded-full ${config.activo ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                {config.activo ? 'Activo en login' : 'Desactivado'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
              Permite que visitantes exploren el aula virtual con una sesión temporal aislada por navegador, sin crear registros en Supabase ni afectar a otros clientes simultáneos.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={copiarEnlaceInvitado}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Copiar enlace directo /login?modo=invitado"
            >
              {copiado ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copiado ? 'Enlace copiado' : 'Copiar enlace'}
            </button>

            <label className="relative inline-flex items-center cursor-pointer select-none">
              <input
                type="checkbox"
                className="sr-only peer"
                disabled={guardandoActivo}
                checked={config.activo}
                onChange={(e) => guardarToggleActivo(e.target.checked)}
              />
              <div className={`w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600 ${guardandoActivo ? 'opacity-60' : ''}`} />
            </label>
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-6">
          {/* Alerta de verificación de DNI reservado */}
          {colision.enUso && colision.estudiante ? (
            <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-bold">Conflicto detectado con el documento reservado ({INVITADO_DNI_RESERVADO})</p>
                <p className="mt-0.5">
                  Ya existe un estudiante registrado con este DNI: <strong>{colision.estudiante.nombres} {colision.estudiante.apellidos}</strong>
                  {colision.estudiante.email ? ` (${colision.estudiante.email})` : ''}. Conviene actualizar su documento para evitar conflictos.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-xs font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Documento reservado <code className="font-bold tabular-nums">{INVITADO_DNI_RESERVADO}</code> libre: ningún estudiante real lo utiliza en Supabase.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {error}
            </div>
          )}

          {cargando ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Cargando configuración del modo invitado...</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {/* Nombres del estudiante de prueba */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                    Nombres del estudiante de prueba
                  </label>
                  <input
                    type="text"
                    value={config.nombresInvitado}
                    onChange={(e) => setConfig((prev) => ({ ...prev, nombresInvitado: e.target.value }))}
                    placeholder="Ej. Juan Carlos"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Apellidos del estudiante de prueba */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                    Apellidos del estudiante de prueba
                  </label>
                  <input
                    type="text"
                    value={config.apellidosInvitado}
                    onChange={(e) => setConfig((prev) => ({ ...prev, apellidosInvitado: e.target.value }))}
                    placeholder="Ej. Mendoza Ramos"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Duración máxima */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    Duración de la sesión (minutos)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={480}
                    value={config.duracionMinutos}
                    onChange={(e) => setConfig((prev) => ({ ...prev, duracionMinutos: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Se reinicia automáticamente al cerrar sesión o vencer este tiempo.
                  </p>
                </div>

                {/* Créditos de diplomados */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-indigo-500" />
                    Créditos de diplomados
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={config.creditosDiplomados}
                    onChange={(e) => setConfig((prev) => ({ ...prev, creditosDiplomados: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Créditos de cursos */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-cyan-500" />
                    Créditos de cursos
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={config.creditosCursos}
                    onChange={(e) => setConfig((prev) => ({ ...prev, creditosCursos: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Clases liberadas */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-emerald-500" />
                    Clases liberadas desde el módulo 1
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={config.clasesLiberadas}
                    onChange={(e) => setConfig((prev) => ({ ...prev, clasesLiberadas: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Por defecto 1 clase. El resto se muestra bloqueado.
                  </p>
                </div>
              </div>

              {/* Mensaje global de recurso bloqueado */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  Mensaje global para recursos bloqueados (toast)
                </label>
                <textarea
                  rows={2}
                  value={config.mensajeBloqueado}
                  onChange={(e) => setConfig((prev) => ({ ...prev, mensajeBloqueado: e.target.value }))}
                  placeholder="Este contenido es parte del programa completo..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Se muestra como aviso temporal no bloqueante al hacer clic en clases restringidas, bolsa de trabajo o pagos.
                </p>
              </div>

              {/* Toggle Dreambuilder */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Mostrar tarjeta Dreambuilder en modo invitado
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Desactivado por defecto para enfocar la vista en los diplomados, cursos y certificados.
                    </p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={config.mostrarDreambuilder}
                    onChange={(e) => setConfig((prev) => ({ ...prev, mostrarDreambuilder: e.target.checked }))}
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600" />
                </label>
              </div>

              {/* Enlaces personalizados de invitado */}
              <div className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Enlaces personalizados de invitado
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Crea enlaces con slug propio (ej. curso-ia o geometalurgia) usando el mismo DNI y nombre global.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMostrarFormPerfil((v) => !v)}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    {mostrarFormPerfil ? 'Cancelar' : 'Nuevo enlace personalizado'}
                  </button>
                </div>

                {mostrarFormPerfil && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <input
                      type="text"
                      value={nuevoPerfilSlug}
                      onChange={(e) => setNuevoPerfilSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, '-'))}
                      placeholder="Slug (ej. curso-ia)"
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      value={nuevoPerfilEtiqueta}
                      onChange={(e) => setNuevoPerfilEtiqueta(e.target.value)}
                      placeholder="Nombre descriptivo"
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    />
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={nuevoPerfilDip}
                      onChange={(e) => setNuevoPerfilDip(Number(e.target.value))}
                      placeholder="Diplomados"
                      title="Créditos de diplomados"
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={nuevoPerfilCur}
                      onChange={(e) => setNuevoPerfilCur(Number(e.target.value))}
                      placeholder="Cursos"
                      title="Créditos de cursos"
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const slug = nuevoPerfilSlug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
                        if (!slug) return;
                        const actual = config.perfilesPersonalizados || [];
                        if (actual.some((p) => p.slug === slug)) {
                          setError('Ya existe un enlace personalizado con ese slug.');
                          return;
                        }
                        const nuevo = {
                          id: `perfil-${Date.now()}`,
                          slug,
                          etiqueta: nuevoPerfilEtiqueta.trim() || slug,
                          creditosDiplomados: Math.max(0, nuevoPerfilDip),
                          creditosCursos: Math.max(0, nuevoPerfilCur),
                          clasesLiberadas: Math.max(1, nuevoPerfilClases),
                          mostrarDreambuilder: false,
                          diplomadosPreasignados: [],
                          cursosPreasignados: [],
                          activo: true,
                        };
                        setConfig((prev) => ({
                          ...prev,
                          perfilesPersonalizados: [...(prev.perfilesPersonalizados || []), nuevo],
                        }));
                        setNuevoPerfilSlug('');
                        setNuevoPerfilEtiqueta('');
                        setNuevoPerfilDip(0);
                        setNuevoPerfilCur(1);
                        setNuevoPerfilClases(1);
                        setMostrarFormPerfil(false);
                      }}
                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                    >
                      Agregar
                    </button>
                  </div>
                )}

                {(config.perfilesPersonalizados || []).length > 0 && (
                  <div className="space-y-2 pt-2">
                    {(config.perfilesPersonalizados || []).map((perfil) => (
                      <div
                        key={perfil.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">{perfil.etiqueta}</p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            /login?modo=invitado&amp;perfil={perfil.slug} · {perfil.creditosDiplomados} dip · {perfil.creditosCursos} cur · {perfil.clasesLiberadas} clase(s)
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const url = `${window.location.origin}/login?modo=invitado&perfil=${encodeURIComponent(perfil.slug)}`;
                              navigator.clipboard.writeText(url).catch(() => {});
                              setCopiadoPerfilId(perfil.id);
                              setTimeout(() => setCopiadoPerfilId(null), 2000);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {copiadoPerfilId === perfil.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            {copiadoPerfilId === perfil.id ? 'Copiado' : 'Copiar'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({
                                ...prev,
                                perfilesPersonalizados: (prev.perfilesPersonalizados || []).filter((p) => p.id !== perfil.id),
                              }))
                            }
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Resumen de seguridad y accesos del invitado */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  <strong className="text-slate-800 dark:text-slate-200">Accesos permitidos en el menú lateral:</strong> Inicio, Mis diplomados, Mis cursos y Mis certificados. Las secciones de pagos, bolsa de trabajo y perfil no exponen enlaces ni datos reales de estudiantes.
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-[11px] text-slate-400">
                  {config.fechaActualizacion
                    ? `Última actualización: ${new Date(config.fechaActualizacion).toLocaleString('es-PE')}`
                    : 'Se guardará en el bucket configuraciones (invitado-config.json).'}
                </p>
                <button
                  type="button"
                  onClick={guardar}
                  disabled={guardando}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold shadow-md transition cursor-pointer"
                >
                  {guardando ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {guardando ? 'Guardando...' : 'Guardar configuración de invitado'}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* BLOQUE 2: MODO SIMULADOR (ADMINISTRADOR) */}
      <section className="bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 rounded-3xl p-6 sm:p-8 border border-indigo-500/30 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
          <GraduationCap className="w-64 h-64 text-indigo-400" />
        </div>

        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
            <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
            Simulador de administrador activo
          </div>

          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
            Vista de estudiante con paquete FULL
          </h2>

          <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
            Como administrador, puedes ingresar directamente al aula virtual (<code className="text-indigo-300 bg-white/10 px-1.5 py-0.5 rounded tabular-nums">/dashboard</code>) usando tu propia sesión, sin crear un perfil de estudiante en Supabase. Tendrás privilegios de paquete FULL para probar módulos, exámenes y certificados.
          </p>

          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/dashboard"
              className="bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-md transition inline-flex items-center gap-2"
            >
              <ExternalLink className="w-4 h-4" /> Entrar al aula como estudiante simulado
            </Link>

            <Link
              href="/dashboard/examenes"
              className="bg-white/10 hover:bg-white/20 text-white border border-white/20 px-5 py-2.5 rounded-xl font-bold text-xs transition inline-flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4" /> Probar exámenes
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
