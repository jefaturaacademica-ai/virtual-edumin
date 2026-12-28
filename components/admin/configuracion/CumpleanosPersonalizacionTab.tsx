'use client';

import { useState, useEffect, useRef } from 'react';
import { Cake, Upload, Eye, Save, Trash2, CheckCircle2, FileCode2, AlertCircle } from 'lucide-react';
import type { CumpleanosConfig } from '@/lib/types/cumpleanos';

const NOMBRE_EJEMPLO = 'Juan';

function aplicarNombreEjemplo(html: string): string {
  return String(html || '')
    .replace(/\{\{\s*nombre\s*\}\}/gi, NOMBRE_EJEMPLO)
    .replace(/\{\s*nombre\s*\}/gi, NOMBRE_EJEMPLO);
}

export function CumpleanosPersonalizacionTab() {
  const [config, setConfig] = useState<CumpleanosConfig>({
    activo: false,
    plantillaActivaId: null,
    plantillas: [],
  });
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; tipo: 'exito' | 'error' } | null>(null);

  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoHtml, setNuevoHtml] = useState('');
  const [nombreArchivo, setNombreArchivo] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    cargarConfig();
  }, []);

  const mostrarAviso = (texto: string, tipo: 'exito' | 'error' = 'exito') => {
    setMensaje({ texto, tipo });
    setTimeout(() => setMensaje(null), 4000);
  };

  const cargarConfig = async () => {
    setCargando(true);
    try {
      const res = await fetch('/api/admin/configuracion-cumpleanos', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.config) setConfig(data.config);
      }
    } catch (e) {
      console.error('Error cargando configuración de cumpleaños:', e);
    } finally {
      setCargando(false);
    }
  };

  const handleSeleccionarArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.html') && !file.name.toLowerCase().endsWith('.htm')) {
      mostrarAviso('Selecciona un archivo con extensión .html o .htm.', 'error');
      e.target.value = '';
      return;
    }
    const text = await file.text();
    setNuevoHtml(text);
    setNombreArchivo(file.name);
    if (!nuevoNombre.trim()) {
      setNuevoNombre(file.name.replace(/\.html?$/i, '').replace(/[-_]+/g, ' ').trim());
    }
    e.target.value = '';
  };

  const handleGuardarNuevaPlantilla = async () => {
    if (!nuevoNombre.trim()) {
      mostrarAviso('Ingresa un nombre para la plantilla.', 'error');
      return;
    }
    if (!nuevoHtml.trim()) {
      mostrarAviso('Sube un archivo HTML o pega el código HTML de la plantilla.', 'error');
      return;
    }
    setSubiendo(true);
    try {
      const res = await fetch('/api/admin/configuracion-cumpleanos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'agregar_plantilla',
          nombre: nuevoNombre.trim(),
          html: nuevoHtml,
          activar: !config.plantillaActivaId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.config) {
        mostrarAviso(data?.error || 'No se pudo guardar la plantilla.', 'error');
        return;
      }
      setConfig(data.config);
      setNuevoNombre('');
      setNuevoHtml('');
      setNombreArchivo('');
      mostrarAviso('Plantilla guardada en Supabase correctamente.');
    } catch {
      mostrarAviso('Error de conexión al guardar la plantilla.', 'error');
    } finally {
      setSubiendo(false);
    }
  };

  const handleGuardarSeleccion = async () => {
    setGuardando(true);
    try {
      const res = await fetch('/api/admin/configuracion-cumpleanos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activo: Boolean(config.activo && config.plantillaActivaId),
          plantillaActivaId: config.plantillaActivaId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.config) {
        mostrarAviso(data?.error || 'No se pudo guardar la configuración.', 'error');
        return;
      }
      setConfig(data.config);
      mostrarAviso('Configuración de cumpleaños guardada.');
    } catch {
      mostrarAviso('Error de conexión al guardar.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const handleEliminarPlantilla = async (id: string, nombre: string) => {
    if (!confirm(`¿Seguro que deseas eliminar la plantilla "${nombre}"?`)) return;
    try {
      const res = await fetch(`/api/admin/configuracion-cumpleanos?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.config) {
        mostrarAviso(data?.error || 'No se pudo eliminar la plantilla.', 'error');
        return;
      }
      setConfig(data.config);
      mostrarAviso('Plantilla eliminada.');
    } catch {
      mostrarAviso('Error de conexión al eliminar.', 'error');
    }
  };

  const plantillaActiva = config.plantillas.find((p) => p.id === config.plantillaActivaId) || null;
  const htmlVistaPrevia = nuevoHtml.trim()
    ? aplicarNombreEjemplo(nuevoHtml)
    : plantillaActiva
      ? aplicarNombreEjemplo(plantillaActiva.html)
      : '';

  if (cargando) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-500">
        Cargando configuración de cumpleaños...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {mensaje && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-2xl shadow-2xl border flex items-center gap-3 text-xs sm:text-sm font-bold text-white ${
            mensaje.tipo === 'exito'
              ? 'bg-emerald-600 border-emerald-500/40'
              : 'bg-rose-600 border-rose-500/40'
          }`}
        >
          {mensaje.tipo === 'exito' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{mensaje.texto}</span>
        </div>
      )}

      {/* 1. Selector de plantilla activa y estado */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Cake className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Modal de cumpleaños
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Se muestra una vez al día a cualquier usuario del LMS (estudiante, docente o administrador) cuya fecha de nacimiento coincida con la fecha actual.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGuardarSeleccion}
            disabled={guardando}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-md transition inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Save className="w-4 h-4" />
            {guardando ? 'Guardando...' : 'Guardar configuración'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-7 space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Plantilla activa
            </label>
            <select
              value={config.plantillaActivaId || ''}
              onChange={(e) => {
                const nextId = e.target.value || null;
                setConfig((prev) => ({
                  ...prev,
                  plantillaActivaId: nextId,
                  activo: nextId ? prev.activo : false,
                }));
              }}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="">Sin plantilla activa (ninguna)</option>
              {config.plantillas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Estado del modal
              </p>
              <p className="text-[11px] text-slate-500">
                {config.activo && config.plantillaActivaId ? 'Activo para usuarios que cumplan años hoy' : 'Desactivado'}
              </p>
            </div>
            <button
              type="button"
              disabled={!config.plantillaActivaId}
              onClick={() => setConfig((prev) => ({ ...prev, activo: !prev.activo }))}
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                config.activo && config.plantillaActivaId ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
              role="switch"
              aria-checked={config.activo && Boolean(config.plantillaActivaId)}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  config.activo && config.plantillaActivaId ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Lista de plantillas guardadas */}
        {config.plantillas.length > 0 && (
          <div className="pt-2 space-y-2">
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Plantillas guardadas ({config.plantillas.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {config.plantillas.map((p) => {
                const esActiva = p.id === config.plantillaActivaId;
                return (
                  <div
                    key={p.id}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                      esActiva
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, plantillaActivaId: p.id }))}
                      className="cursor-pointer hover:underline"
                    >
                      {p.nombre}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEliminarPlantilla(p.id, p.nombre)}
                      className="text-slate-400 hover:text-rose-600 transition cursor-pointer"
                      title="Eliminar plantilla"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. Subir o pegar nueva plantilla HTML */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Subir nueva plantilla HTML
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Puedes usar la variable <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px]">{'{nombre}'}</code> para insertar automáticamente el primer nombre del usuario.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,text/html"
              onChange={handleSeleccionarArchivo}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer transition"
            >
              <Upload className="w-4 h-4" />
              {nombreArchivo || 'Subir archivo .html'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Nombre de la plantilla *
            </label>
            <input
              type="text"
              placeholder="Ej. Cumpleaños elegante azul"
              value={nuevoNombre}
              onChange={(e) => setNuevoNombre(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Código HTML de la plantilla *
            </label>
            <textarea
              rows={6}
              placeholder="Pega aquí el HTML o sube un archivo .html..."
              value={nuevoHtml}
              onChange={(e) => setNuevoHtml(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-[11px] font-mono text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleGuardarNuevaPlantilla}
              disabled={subiendo}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-sm transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {subiendo ? 'Guardando plantilla...' : 'Guardar plantilla'}
            </button>
          </div>
        </div>
      </div>

      {/* 3. Vista previa en vivo tipo iframe */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase tracking-wider">
            <Eye className="w-4 h-4 text-indigo-500" />
            Vista previa en vivo {nuevoHtml.trim() ? '(borrador actual)' : plantillaActiva ? `(${plantillaActiva.nombre})` : ''}
          </h3>
          <span className="text-[11px] text-slate-400">
            Variable de ejemplo: <code className="font-mono">{'{nombre}'}</code> → <strong>{NOMBRE_EJEMPLO}</strong>
          </span>
        </div>

        {htmlVistaPrevia ? (
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
            <iframe
              title="Vista previa de plantilla de cumpleaños"
              srcDoc={htmlVistaPrevia}
              sandbox="allow-scripts"
              className="w-full h-[460px] border-0 bg-white"
            />
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center text-xs text-slate-400">
            Aún no hay ninguna plantilla seleccionada. Sube un archivo <code className="font-mono">.html</code> o pega el código arriba para previsualizarlo aquí.
          </div>
        )}
      </div>
    </div>
  );
}
