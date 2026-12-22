'use client';

import React, { useEffect, useState, useCallback } from 'react';
import AdminSidebar from '@/components/admin/admin-sidebar';
import {
  ClipboardList,
  Plus,
  Edit3,
  Trash2,
  Eye,
  CheckCircle2,
  AlertTriangle,
  X,
  RefreshCw,
  Power,
  ArrowUp,
  ArrowDown,
  MessageSquare,
  Star,
  BarChart3,
  ShieldAlert,
} from 'lucide-react';
import {
  type EncuestaModelo,
  type EncuestaRespuesta,
  type PreguntaEncuesta,
  type TipoAplicacionEncuesta,
  type TipoPreguntaEncuesta,
  LABELS_TIPO_APLICACION,
  LABELS_TIPO_PREGUNTA,
  ESCALA_CALIDAD_DEFAULT,
} from '@/lib/types/encuestas';

interface ProgramaCatalogo {
  codigo: string;
  titulo: string;
  tipo: string;
}

export default function AdminEncuestasPage() {
  const [tab, setTab] = useState<'modelos' | 'respuestas'>('modelos');
  const [loading, setLoading] = useState(true);
  const [tablaCreada, setTablaCreada] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modelos, setModelos] = useState<EncuestaModelo[]>([]);
  const [respuestas, setRespuestas] = useState<EncuestaRespuesta[]>([]);
  const [resumen, setResumen] = useState({
    totalModelos: 0,
    modelosActivos: 0,
    totalRespuestas: 0,
    promedioGeneral: null as number | null,
  });

  const [catalogoProgramas, setCatalogoProgramas] = useState<ProgramaCatalogo[]>([]);

  // Modal de creación / edición
  const [editorAbierto, setEditorAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [formNombre, setFormNombre] = useState('');
  const [formDescripcion, setFormDescripcion] = useState('');
  const [formTipoAplicacion, setFormTipoAplicacion] = useState<TipoAplicacionEncuesta>('GLOBAL_CURSO');
  const [formProgramasCodigos, setFormProgramasCodigos] = useState<string[]>([]);
  const [formEsPredeterminada, setFormEsPredeterminada] = useState(false);
  const [formActiva, setFormActiva] = useState(false);
  const [formPreguntas, setFormPreguntas] = useState<PreguntaEncuesta[]>([]);
  const [busquedaPrograma, setBusquedaPrograma] = useState('');

  // Modal de vista previa
  const [previewModelo, setPreviewModelo] = useState<EncuestaModelo | null>(null);

  const [filtroTipoRespuesta, setFiltroTipoRespuesta] = useState<string>('TODOS');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/encuestas');
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudieron cargar las encuestas.');
        return;
      }
      setTablaCreada(data.tablaCreada !== false);
      setModelos(Array.isArray(data.modelos) ? data.modelos : []);
      setRespuestas(Array.isArray(data.respuestas) ? data.respuestas : []);
      if (data.resumen) setResumen(data.resumen);
      if (data.tablaCreada === false && data.error) {
        setErrorMsg(data.error);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error de conexión al cargar encuestas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  useEffect(() => {
    fetch('/api/admin/catalogo')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const todos = Array.isArray(data.todos)
          ? data.todos
          : [
              ...(data.diplomados || []),
              ...(data.cursosEspecializacion || data.cursos || []),
              ...(data.talleres || []),
            ];
        const mapeados: ProgramaCatalogo[] = todos
          .filter((p: any) => p && (p.codigo || p.id) && (p.titulo || p.nombre))
          .map((p: any) => ({
            codigo: String(p.codigo || p.id).toUpperCase(),
            titulo: String(p.titulo || p.nombre).trim(),
            tipo: String(p.tipo || '').toLowerCase(),
          }));
        setCatalogoProgramas(mapeados);
      })
      .catch(() => {});
  }, []);

  const abrirNuevaEncuesta = () => {
    setEditandoId(null);
    setFormNombre('');
    setFormDescripcion('');
    setFormTipoAplicacion('GLOBAL_CURSO');
    setFormProgramasCodigos([]);
    setFormEsPredeterminada(false);
    setFormActiva(false);
    setFormPreguntas([
      {
        id: `p${Date.now()}`,
        orden: 1,
        tipo: 'escala',
        texto: '',
        opciones: [],
        requerida: true,
      },
    ]);
    setBusquedaPrograma('');
    setEditorAbierto(true);
  };

  const abrirEditarEncuesta = (modelo: EncuestaModelo) => {
    setEditandoId(modelo.id);
    setFormNombre(modelo.nombre || '');
    setFormDescripcion(modelo.descripcion || '');
    setFormTipoAplicacion(modelo.tipo_aplicacion || 'GLOBAL_CURSO');
    setFormProgramasCodigos(Array.isArray(modelo.programas_codigos) ? [...modelo.programas_codigos] : []);
    setFormEsPredeterminada(Boolean(modelo.es_predeterminada));
    setFormActiva(Boolean(modelo.activa));
    setFormPreguntas(
      Array.isArray(modelo.preguntas)
        ? modelo.preguntas.map((p, i) => ({
            ...p,
            id: p.id || `p${i + 1}`,
            orden: i + 1,
            opciones: Array.isArray(p.opciones) ? [...p.opciones] : [],
          }))
        : []
    );
    setBusquedaPrograma('');
    setEditorAbierto(true);
  };

  const agregarPregunta = () => {
    setFormPreguntas((prev) => [
      ...prev,
      {
        id: `p${Date.now()}_${prev.length + 1}`,
        orden: prev.length + 1,
        tipo: 'escala',
        texto: '',
        opciones: [...ESCALA_CALIDAD_DEFAULT],
        requerida: true,
      },
    ]);
  };

  const actualizarPregunta = (index: number, cambios: Partial<PreguntaEncuesta>) => {
    setFormPreguntas((prev) =>
      prev.map((p, idx) => {
        if (idx !== index) return p;
        const next = { ...p, ...cambios };
        if (cambios.tipo === 'texto') {
          next.opciones = [];
        } else if (cambios.tipo === 'escala' && (!next.opciones || next.opciones.length === 0)) {
          next.opciones = [...ESCALA_CALIDAD_DEFAULT];
        } else if (
          (cambios.tipo === 'opcion_unica' || cambios.tipo === 'opcion_multiple') &&
          (!next.opciones || next.opciones.length === 0)
        ) {
          next.opciones = ['Sí', 'Tal vez', 'No'];
        }
        return next;
      })
    );
  };

  const moverPregunta = (index: number, dir: -1 | 1) => {
    setFormPreguntas((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy.map((p, i) => ({ ...p, orden: i + 1 }));
    });
  };

  const eliminarPregunta = (index: number) => {
    setFormPreguntas((prev) => prev.filter((_, i) => i !== index).map((p, i) => ({ ...p, orden: i + 1 })));
  };

  const toggleProgramaCodigo = (codigo: string) => {
    setFormProgramasCodigos((prev) =>
      prev.includes(codigo) ? prev.filter((c) => c !== codigo) : [...prev, codigo]
    );
  };

  const guardarModelo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNombre.trim()) {
      alert('Ingresa el nombre del modelo de encuesta.');
      return;
    }
    const preguntasValidas = formPreguntas.filter((p) => p.texto.trim().length > 0);
    if (preguntasValidas.length === 0) {
      alert('Agrega al menos una pregunta con texto.');
      return;
    }

    setGuardando(true);
    try {
      const payload = {
        ...(editandoId ? { id: editandoId } : {}),
        nombre: formNombre.trim(),
        descripcion: formDescripcion.trim() || null,
        tipo_aplicacion: formTipoAplicacion,
        programas_codigos: formTipoAplicacion === 'ESPECIFICA' ? formProgramasCodigos : [],
        es_predeterminada: formTipoAplicacion === 'ESPECIFICA' ? false : formEsPredeterminada,
        activa: formActiva,
        preguntas: preguntasValidas.map((p, i) => ({
          ...p,
          orden: i + 1,
          texto: p.texto.trim(),
          opciones: p.tipo === 'texto' ? [] : p.opciones.map((o) => o.trim()).filter(Boolean),
        })),
      };

      const res = await fetch('/api/admin/encuestas', {
        method: editandoId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'No se pudo guardar el modelo de encuesta.');
        return;
      }
      setEditorAbierto(false);
      await cargarDatos();
    } catch (err: any) {
      alert(`Error de conexión: ${err.message}`);
    } finally {
      setGuardando(false);
    }
  };

  const toggleActiva = async (modelo: EncuestaModelo) => {
    if (!modelo.activa) {
      const ok = window.confirm(
        `¿Activar "${modelo.nombre}"?\n\nNota: el modal en la vista estudiante se habilitará en el siguiente paso cuando confirmes que todo está listo.`
      );
      if (!ok) return;
    }
    setTogglingId(modelo.id);
    try {
      const res = await fetch('/api/admin/encuestas', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: modelo.id, activa: !modelo.activa }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'No se pudo cambiar el estado.');
        return;
      }
      await cargarDatos();
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setTogglingId(null);
    }
  };

  const eliminarModelo = async (modelo: EncuestaModelo) => {
    if (!window.confirm(`¿Eliminar el modelo "${modelo.nombre}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/encuestas?id=${encodeURIComponent(modelo.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'No se pudo eliminar el modelo.');
        return;
      }
      await cargarDatos();
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  const respuestasFiltradas = respuestas.filter((r) => {
    if (filtroTipoRespuesta === 'TODOS') return true;
    return r.tipo_programa === filtroTipoRespuesta;
  });

  const programasFiltrados = catalogoProgramas.filter((p) => {
    const q = busquedaPrograma.trim().toLowerCase();
    if (!q) return true;
    return p.codigo.toLowerCase().includes(q) || p.titulo.toLowerCase().includes(q);
  });

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col md:flex-row font-sans relative transition-colors">
      <AdminSidebar />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0 h-full">
        <main className="flex-1 p-4 sm:p-8 overflow-y-auto z-10 min-w-0">
          <div className="max-w-7xl mx-auto space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold mb-1">
            <ClipboardList className="size-4" />
            <span>Satisfacción y mejora continua</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            Encuestas
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Configura modelos de encuesta globales o específicos por programa y revisa las respuestas recibidas.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={cargarDatos}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={abrirNuevaEncuesta}
            disabled={!tablaCreada}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Plus className="size-4" />
            <span>Nueva encuesta</span>
          </button>
        </div>
      </div>

      {/* Aviso de modo configuración (no visible aún para estudiantes) */}
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-4 flex items-start gap-3">
        <ShieldAlert className="size-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <p className="font-bold">Modo de configuración (aún no visible para estudiantes)</p>
          <p className="text-amber-800/90 dark:text-amber-300/90">
            Activa o desactiva cada modelo desde su tarjeta en la galería. Los estudiantes verán automáticamente la encuesta activa al terminar su examen (o al 100% si no aplica examen) y antes de descargar su certificado.
          </p>
        </div>
      </div>

      {/* Aviso si la tabla aún no fue migrada en Supabase */}
      {!tablaCreada && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="size-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs text-rose-900 dark:text-rose-200 space-y-1">
            <p className="font-bold">Falta ejecutar la migración SQL en Supabase</p>
            <p>
              Ejecuta el archivo <code className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/60 font-mono">supabase/migrations/20261222000000_create_encuestas_table.sql</code> en el SQL Editor de Supabase para crear la tabla única <code className="font-mono font-bold">public.encuestas</code> con tus 2 plantillas iniciales.
            </p>
          </div>
        </div>
      )}

      {errorMsg && tablaCreada && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-2xl p-4 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Métricas resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Modelos creados
          </span>
          <span className="text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-1 block">
            {resumen.totalModelos}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Modelos activos
          </span>
          <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-1 block">
            {resumen.modelosActivos}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Respuestas recibidas
          </span>
          <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums mt-1 block">
            {resumen.totalRespuestas}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Promedio general
          </span>
          <span className="text-2xl font-black text-amber-500 tabular-nums mt-1 flex items-center gap-1.5">
            <Star className="size-5 fill-amber-400 text-amber-400" />
            {resumen.promedioGeneral !== null ? `${resumen.promedioGeneral}/5` : '—'}
          </span>
        </div>
      </div>

      {/* Pestañas */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setTab('modelos')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors duration-150 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            tab === 'modelos'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <ClipboardList className="size-4 shrink-0" />
          <span>Modelos de encuesta</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
              tab === 'modelos' ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {modelos.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab('respuestas')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors duration-150 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            tab === 'respuestas'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <BarChart3 className="size-4 shrink-0" />
          <span>Respuestas y resultados</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
              tab === 'respuestas' ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {respuestas.length}
          </span>
        </button>
      </div>

      {/* TAB: MODELOS */}
      {tab === 'modelos' && (
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-500">
              Cargando modelos de encuesta...
            </div>
          ) : modelos.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-3">
              <ClipboardList className="size-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Aún no hay modelos de encuesta registrados
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ejecuta la migración SQL para cargar tus 2 plantillas iniciales o crea una nueva encuesta desde el botón superior.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {modelos.map((m) => (
                <div
                  key={m.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                            {LABELS_TIPO_APLICACION[m.tipo_aplicacion] || m.tipo_aplicacion}
                          </span>
                          {m.es_predeterminada && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              Predeterminada
                            </span>
                          )}
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                              m.activa
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {m.activa ? 'Lista / activa' : 'Borrador (inactiva)'}
                          </span>
                        </div>
                        <h3 className="text-base font-black text-slate-900 dark:text-white leading-snug">
                          {m.nombre}
                        </h3>
                        {m.descripcion && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">{m.descripcion}</p>
                        )}
                      </div>
                    </div>

                    {/* Programas asignados si es específica */}
                    {m.tipo_aplicacion === 'ESPECIFICA' && (
                      <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 rounded-xl p-3 text-[11px]">
                        <span className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Programas asignados:
                        </span>
                        {m.programas_codigos && m.programas_codigos.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {m.programas_codigos.map((cod) => {
                              const prog = catalogoProgramas.find((p) => p.codigo === cod);
                              return (
                                <span
                                  key={cod}
                                  className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-300"
                                >
                                  {cod}
                                  {prog ? ` · ${prog.titulo}` : ''}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">
                            Aún no has asignado el código del curso. Haz clic en &quot;Editar&quot; para vincularlo.
                          </span>
                        )}
                      </div>
                    )}

                    {/* Resumen de preguntas */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {Array.isArray(m.preguntas) ? m.preguntas.length : 0} pregunta(s)
                      </span>
                      <ul className="space-y-1">
                        {(m.preguntas || []).slice(0, 4).map((p, idx) => (
                          <li
                            key={p.id || idx}
                            className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2"
                          >
                            <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 mt-0.5 tabular-nums">
                              {idx + 1}.
                            </span>
                            <span className="truncate">{p.texto}</span>
                          </li>
                        ))}
                        {(m.preguntas || []).length > 4 && (
                          <li className="text-[11px] text-slate-400 pl-4">
                            +{(m.preguntas || []).length - 4} pregunta(s) más...
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>

                  {/* Acciones */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewModelo(m)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Eye className="size-3.5" />
                        <span>Vista previa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => abrirEditarEncuesta(m)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Edit3 className="size-3.5" />
                        <span>Editar</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={togglingId === m.id}
                        onClick={() => toggleActiva(m)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                          m.activa
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Power className="size-3.5" />
                        <span>{m.activa ? 'Activa' : 'Activar'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => eliminarModelo(m)}
                        title="Eliminar modelo"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: RESPUESTAS */}
      {tab === 'respuestas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={filtroTipoRespuesta}
              onChange={(e) => setFiltroTipoRespuesta(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="TODOS">Todos los productos</option>
              <option value="CURSO">Cursos</option>
              <option value="DIPLOMADO">Diplomados</option>
              <option value="MODULO">Módulos</option>
              <option value="TALLER">Talleres</option>
            </select>
          </div>

          {respuestasFiltradas.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-2">
              <MessageSquare className="size-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Todavía no hay respuestas registradas
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aquí aparecerán los puntajes, comentarios y resultados cuando se active la encuesta para los estudiantes.
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold">
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Documento</th>
                    <th className="px-4 py-3">Programa</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Promedio</th>
                    <th className="px-4 py-3">Comentario</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {respuestasFiltradas.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {new Date(r.created_at).toLocaleDateString('es-PE')}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-700 dark:text-slate-200">
                        {r.numero_documento || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-800 dark:text-slate-200 font-semibold">
                        {r.programa_titulo || r.programa_codigo || '—'}
                        {r.modulo_titulo && (
                          <span className="block text-[11px] font-normal text-slate-500">
                            {r.modulo_titulo}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">{r.tipo_programa || '—'}</td>
                      <td className="px-4 py-3 font-bold text-amber-600 tabular-nums">
                        {r.puntaje_promedio !== null ? `${r.puntaje_promedio}/5` : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                        {r.comentario || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL EDITOR DE MODELO */}
      {editorAbierto && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditorAbierto(false);
          }}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={guardarModelo}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 w-full max-w-3xl max-h-[92vh] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-900 text-white shrink-0">
              <h2 className="text-base font-black">
                {editandoId ? 'Editar modelo de encuesta' : 'Nuevo modelo de encuesta'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorAbierto(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                    Nombre del modelo
                  </label>
                  <input
                    type="text"
                    required
                    value={formNombre}
                    onChange={(e) => setFormNombre(e.target.value)}
                    placeholder="Ej. Encuesta global para cursos"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                    Dónde se aplica
                  </label>
                  <select
                    value={formTipoAplicacion}
                    onChange={(e) => setFormTipoAplicacion(e.target.value as TipoAplicacionEncuesta)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  >
                    {Object.entries(LABELS_TIPO_APLICACION).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  Descripción (opcional)
                </label>
                <input
                  type="text"
                  value={formDescripcion}
                  onChange={(e) => setFormDescripcion(e.target.value)}
                  placeholder="Breve detalle interno sobre cuándo se usa este modelo"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                />
              </div>

              {/* Asignación a programas específicos */}
              {formTipoAplicacion === 'ESPECIFICA' && (
                <div className="space-y-2 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                    Asignar a programas específicos ({formProgramasCodigos.length} seleccionado(s))
                  </label>
                  <input
                    type="text"
                    value={busquedaPrograma}
                    onChange={(e) => setBusquedaPrograma(e.target.value)}
                    placeholder="Buscar por código o título (ej. IA de 0 a 100)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                  <div className="max-h-40 overflow-y-auto space-y-1 pt-1">
                    {programasFiltrados.slice(0, 60).map((prog) => {
                      const marcado = formProgramasCodigos.includes(prog.codigo);
                      return (
                        <label
                          key={prog.codigo}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-900 cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() => toggleProgramaCodigo(prog.codigo)}
                            className="accent-indigo-600"
                          />
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {prog.codigo}
                          </span>
                          <span className="text-slate-700 dark:text-slate-300 truncate">{prog.titulo}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Editor de preguntas */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-slate-900 dark:text-white">
                    Preguntas ({formPreguntas.length})
                  </h3>
                  <button
                    type="button"
                    onClick={agregarPregunta}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    <span>Agregar pregunta</span>
                  </button>
                </div>

                {formPreguntas.map((p, idx) => (
                  <div
                    key={p.id}
                    className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-indigo-600 dark:text-indigo-400">
                        Pregunta {idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moverPregunta(idx, -1)}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                          title="Subir"
                        >
                          <ArrowUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === formPreguntas.length - 1}
                          onClick={() => moverPregunta(idx, 1)}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                          title="Bajar"
                        >
                          <ArrowDown className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => eliminarPregunta(idx)}
                          className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="Eliminar pregunta"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        value={p.texto}
                        onChange={(e) => actualizarPregunta(idx, { texto: e.target.value })}
                        placeholder="Escribe la pregunta..."
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                      />
                      <select
                        value={p.tipo}
                        onChange={(e) =>
                          actualizarPregunta(idx, { tipo: e.target.value as TipoPreguntaEncuesta })
                        }
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                      >
                        {Object.entries(LABELS_TIPO_PREGUNTA).map(([val, label]) => (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {p.tipo !== 'texto' && (
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                          Opciones (una por línea)
                        </label>
                        <textarea
                          rows={Math.max(3, p.opciones.length)}
                          value={p.opciones.join('\n')}
                          onChange={(e) =>
                            actualizarPregunta(idx, {
                              opciones: e.target.value.split('\n'),
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}

                    <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={p.requerida}
                        onChange={(e) => actualizarPregunta(idx, { requerida: e.target.checked })}
                        className="accent-indigo-600"
                      />
                      <span>Pregunta obligatoria</span>
                    </label>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50 dark:bg-slate-950/60 shrink-0">
              <button
                type="button"
                onClick={() => setEditorAbierto(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {guardando ? <RefreshCw className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                <span>{guardando ? 'Guardando...' : 'Guardar modelo'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL VISTA PREVIA (como lo verá el estudiante) */}
      {previewModelo && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewModelo(null);
          }}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 w-full max-w-xl max-h-[90vh] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-indigo-600 text-white shrink-0">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                  Vista previa del estudiante
                </span>
                <h3 className="text-base font-black mt-1">{previewModelo.nombre}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModelo(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              {(previewModelo.preguntas || []).map((p, idx) => (
                <div key={p.id || idx} className="space-y-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {idx + 1}. {p.texto}
                    {p.requerida && <span className="text-rose-500 ml-1">*</span>}
                  </p>
                  {p.tipo === 'texto' ? (
                    <textarea
                      rows={3}
                      placeholder="Escribe tu respuesta aquí..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-300"
                    />
                  ) : p.tipo === 'opcion_multiple' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {p.opciones.map((op, oi) => (
                        <label
                          key={oi}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <input type="checkbox" className="accent-indigo-600" />
                          <span>{op}</span>
                        </label>
                      ))}
                    </div>
                  ) : p.tipo === 'escala' ? (
                    <div className="flex flex-wrap gap-2">
                      {p.opciones.map((op, oi) => (
                        <label
                          key={oi}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer hover:border-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                        >
                          <input type="radio" name={`prev-${p.id}`} className="accent-indigo-600" />
                          <span>{op}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {p.opciones.map((op, oi) => (
                        <label
                          key={oi}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer hover:border-indigo-500"
                        >
                          <input type="radio" name={`prev-${p.id}`} className="accent-indigo-600" />
                          <span>{op}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/60 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewModelo(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
              >
                Responder después
              </button>
              <button
                type="button"
                onClick={() => setPreviewModelo(null)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Enviar encuesta (simulación)
              </button>
            </div>
          </div>
        </div>
      )}
          </div>
        </main>
      </div>
    </div>
  );
}
