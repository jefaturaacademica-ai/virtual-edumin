'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, 
  Upload, 
  Code2, 
  Eye, 
  Save, 
  HelpCircle, 
  Video, 
  CheckCircle2, 
  FileCode,
  ExternalLink,
  Layers,
  X,
  History,
  Trash2
} from 'lucide-react';
import { type ModoLoginContenido, type CampanaHtmlHistorialItem } from '@/lib/types/loginBanner';

export function LoginPersonalizacionTab() {
  const [modo, setModo] = useState<ModoLoginContenido>('contactos');
  const [tituloCampana, setTituloCampana] = useState('');
  const [htmlPersonalizado, setHtmlPersonalizado] = useState('');
  const [campanaEditandoId, setCampanaEditandoId] = useState<string | null>(null);
  const [historial, setHistorial] = useState<CampanaHtmlHistorialItem[]>([]);
  
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [vistaEditor, setVistaEditor] = useState<'preview' | 'codigo'>('preview');
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const nombreNormalizado = tituloCampana.trim().toLowerCase();
  const existeNombreDuplicado =
    modo === 'html' &&
    Boolean(nombreNormalizado) &&
    historial.some(
      (h) =>
        h.id !== campanaEditandoId &&
        h.titulo.trim().toLowerCase() === nombreNormalizado
    );

  useEffect(() => {
    cargarConfiguracion();
  }, []);

  const cargarConfiguracion = async () => {
    setCargando(true);
    try {
      const res = await fetch('/api/admin/configuracion-login', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.config) {
          const hist: CampanaHtmlHistorialItem[] = Array.isArray(data.config.historial) ? data.config.historial : [];
          setModo(data.config.modo || 'contactos');
          setTituloCampana(data.config.tituloCampana || '');
          setHtmlPersonalizado(data.config.htmlPersonalizado || '');
          setHistorial(hist);
          const tituloActual = (data.config.tituloCampana || '').trim().toLowerCase();
          const htmlActual = (data.config.htmlPersonalizado || '').trim();
          const coincidente = hist.find(
            (h) =>
              (htmlActual && h.html.trim() === htmlActual) ||
              (tituloActual && h.titulo.trim().toLowerCase() === tituloActual)
          );
          setCampanaEditandoId(coincidente?.id || null);
        }
      }
    } catch (e) {
      console.error('Error cargando configuración del login:', e);
    } finally {
      setCargando(false);
    }
  };

  const handleSubirArchivoHtml = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setHtmlPersonalizado(content);
        const nombreLimpio = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ').trim();
        const existente = historial.find(
          (h) => h.titulo.trim().toLowerCase() === nombreLimpio.toLowerCase()
        );
        setTituloCampana(nombreLimpio);
        setCampanaEditandoId(existente?.id || null);
        setVistaEditor('preview');
        setMensaje({
          tipo: 'exito',
          texto: existente
            ? `Archivo "${file.name}" cargado en vista previa local (actualizará "${existente.titulo}" al guardar).`
            : `Archivo "${file.name}" cargado en vista previa local (aún no subido a Supabase).`,
        });
        setTimeout(() => setMensaje(null), 4000);
      }
    };
    reader.readAsText(file);
    // Limpiar input para permitir subir el mismo archivo si se edita
    e.target.value = '';
  };

  const handleGuardar = async () => {
    if (existeNombreDuplicado) {
      setMensaje({
        tipo: 'error',
        texto: 'Ya existe una campaña guardada con ese nombre. Cambia el nombre para poder guardar.',
      });
      return;
    }
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await fetch('/api/admin/configuracion-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo,
          tituloCampana,
          htmlPersonalizado,
          campanaId: campanaEditandoId,
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.config?.historial) {
          const hist: CampanaHtmlHistorialItem[] = data.config.historial;
          setHistorial(hist);
          const tituloActual = (data.config.tituloCampana || tituloCampana || '').trim().toLowerCase();
          const htmlActual = (data.config.htmlPersonalizado || htmlPersonalizado || '').trim();
          const guardado = hist.find(
            (h) =>
              (htmlActual && h.html.trim() === htmlActual) ||
              (tituloActual && h.titulo.trim().toLowerCase() === tituloActual)
          );
          setCampanaEditandoId(guardado?.id || null);
        }
        setMensaje({ 
          tipo: 'exito', 
          texto: '¡Configuración guardada y publicada! Los cambios ya están visibles en la pantalla de login.' 
        });
        setTimeout(() => setMensaje(null), 5000);
      } else {
        const errData = await res.json();
        setMensaje({ tipo: 'error', texto: errData.error || 'Error al guardar la configuración.' });
      }
    } catch {
      setMensaje({ tipo: 'error', texto: 'Error de conexión con el servidor.' });
    } finally {
      setGuardando(false);
    }
  };

  const handleEliminarHistorial = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/configuracion-login?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.config) {
          const hist: CampanaHtmlHistorialItem[] = Array.isArray(data.config.historial) ? data.config.historial : [];
          setHistorial(hist);
          setTituloCampana(data.config.tituloCampana || '');
          setHtmlPersonalizado(data.config.htmlPersonalizado || '');
          if (data.config.modo) setModo(data.config.modo);
          if (campanaEditandoId === id) {
            const tituloActual = (data.config.tituloCampana || '').trim().toLowerCase();
            const coincidente = hist.find(
              (h) =>
                (data.config.htmlPersonalizado || '').trim() === h.html.trim() ||
                (tituloActual && h.titulo.trim().toLowerCase() === tituloActual)
            );
            setCampanaEditandoId(coincidente?.id || null);
          }
        }
      }
    } catch {
      // silencioso
    }
  };

  if (cargando) {
    return (
      <div className="py-16 text-center space-y-3">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-3 border-indigo-600 border-t-transparent" />
        <p className="text-xs text-slate-500 font-medium">Cargando personalización del login...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      {/* Mensaje de Alerta */}
      {mensaje && (
        <div className={`p-4 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold shadow-sm ${
          mensaje.tipo === 'exito' 
            ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' 
            : 'bg-rose-50 border border-rose-200 text-rose-800'
        }`}>
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{mensaje.texto}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setMensaje(null)}
            aria-label="Cerrar mensaje"
            className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* 1. Selector de Modo de Visualización en el Login */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <Layers className="size-4 text-indigo-600" />
            <span>¿Qué deseas mostrar en el lado izquierdo del login?</span>
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Elige el tipo de contenido que verán los estudiantes sobre el video institucional al entrar al aula virtual.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-1">
          {/* Opción 1: Canales de contacto */}
          <button
            type="button"
            onClick={() => setModo('contactos')}
            className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col gap-2 ${
              modo === 'contactos'
                ? 'bg-indigo-50/80 border-indigo-500 shadow-sm ring-2 ring-indigo-500/20'
                : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="size-8 rounded-xl bg-indigo-100 text-indigo-700 grid place-items-center font-bold shrink-0">
                  <HelpCircle className="size-4" />
                </div>
                <p className="text-sm font-bold text-slate-900 truncate">Canales de soporte y ayuda</p>
              </div>
              {modo === 'contactos' && (
                <span className="size-2 rounded-full bg-indigo-600 animate-pulse shrink-0" />
              )}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Muestra las tarjetas oficiales de WhatsApp para consultas académicas, pagos, correo y teléfono institucional.
            </p>
          </button>

          {/* Opción 2: Campaña / HTML Personalizado */}
          <button
            type="button"
            onClick={() => setModo('html')}
            className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col gap-2 ${
              modo === 'html'
                ? 'bg-amber-50/80 border-amber-500 shadow-sm ring-2 ring-amber-500/20'
                : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="size-8 rounded-xl bg-amber-100 text-amber-700 grid place-items-center font-bold shrink-0">
                  <Sparkles className="size-4" />
                </div>
                <p className="text-sm font-bold text-slate-900 truncate">Campaña o HTML personalizado</p>
              </div>
              {modo === 'html' && (
                <span className="size-2 rounded-full bg-amber-600 animate-pulse shrink-0" />
              )}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Sube o pega tu propio diseño HTML (cartel navideño, afiche de nuevos diplomados, comunicado, etc.).
            </p>
          </button>

          {/* Opción 3: Solo video limpio */}
          <button
            type="button"
            onClick={() => setModo('vacio')}
            className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col gap-2 ${
              modo === 'vacio'
                ? 'bg-slate-900 text-white border-slate-800 shadow-sm'
                : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`size-8 rounded-xl grid place-items-center font-bold shrink-0 ${
                  modo === 'vacio' ? 'bg-slate-800 text-white' : 'bg-slate-200 text-slate-700'
                }`}>
                  <Video className="size-4" />
                </div>
                <p className={`text-sm font-bold truncate ${modo === 'vacio' ? 'text-white' : 'text-slate-900'}`}>
                  Solo video de fondo
                </p>
              </div>
              {modo === 'vacio' && (
                <span className="size-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </div>
            <p className={`text-[11px] leading-relaxed ${modo === 'vacio' ? 'text-slate-300' : 'text-slate-500'}`}>
              Pantalla limpia mostrando únicamente el video institucional de operaciones mineras y el logotipo de EDUMIN.
            </p>
          </button>
        </div>
      </div>

      {/* 2. Área de Editor de HTML (Solo si el modo es 'html') */}
      {modo === 'html' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5 animate-in fade-in duration-200">
          
          {/* Cabecera */}
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Code2 className="size-4 text-amber-600" />
              <span>Editor de contenido HTML para la campaña</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Puedes subir un archivo <code className="tabular-nums bg-slate-100 px-1 py-0.5 rounded">.html</code> que hayas diseñado o escribir el código directamente.
            </p>
          </div>

          {/* Grid: Columna 1 (Nombre + Subir .html + Vista previa real / Código HTML) + Columna 2 (Campañas guardadas) */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_0.95fr] gap-5 items-start">
            
            {/* Columna Izquierda: Nombre + Subir .html + Toggle entre Vista previa real y Código HTML */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="titulo-campana">
                  Nombre de la campaña o cartel (opcional, para tu control):
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    id="titulo-campana"
                    type="text"
                    value={tituloCampana}
                    onChange={(e) => setTituloCampana(e.target.value)}
                    placeholder="Ej: Campaña Navideña 2026, Inicio de Diplomados Enero, etc."
                    className={`flex-1 min-w-0 bg-slate-50 border focus:bg-white px-3.5 py-2 rounded-xl text-xs sm:text-sm text-slate-900 outline-none ${
                      existeNombreDuplicado
                        ? 'border-rose-500 focus:border-rose-600'
                        : 'border-slate-300 focus:border-indigo-600'
                    }`}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".html,.htm"
                    onChange={handleSubirArchivoHtml}
                    className="hidden"
                    id="upload-html-file"
                  />
                  <label
                    htmlFor="upload-html-file"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition cursor-pointer shadow-xs shrink-0"
                    title="Cargar un archivo .html desde tu computadora"
                  >
                    <Upload className="size-3.5" />
                    <span>Subir archivo .html</span>
                  </label>
                </div>
                {existeNombreDuplicado && (
                  <p className="mt-1.5 text-xs font-semibold text-rose-600">
                    Ya existe una campaña guardada con ese nombre. Usa un nombre distinto para poder guardar.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setVistaEditor('preview')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer ${
                      vistaEditor === 'preview'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="size-3.5" /> Vista previa real
                  </button>
                  <button
                    type="button"
                    onClick={() => setVistaEditor('codigo')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer ${
                      vistaEditor === 'codigo'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Code2 className="size-3.5" /> Código HTML
                  </button>
                </div>

                <a
                  href="/login"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-indigo-600 hover:text-indigo-800 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <span>Abrir /login</span>
                  <ExternalLink className="size-3" />
                </a>
              </div>

              {vistaEditor === 'preview' ? (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-6 h-[400px] flex flex-col justify-between relative overflow-y-auto shadow-inner">
                  <div className="absolute inset-0 bg-gradient-to-br from-slate-950/90 via-slate-950/80 to-slate-950/95 pointer-events-none" />

                  <div className="relative z-10 flex items-center justify-between border-b border-slate-800/80 pb-3 shrink-0">
                    <img
                      src="/logo-blanco.png"
                      alt="EDUMIN"
                      className="h-7 w-auto object-contain"
                    />
                    <span className="text-[10px] tabular-nums text-slate-400 uppercase tracking-wider">
                      Simulación de Login
                    </span>
                  </div>

                  <div className="relative z-10 my-auto py-4">
                    {htmlPersonalizado.trim() ? (
                      <iframe
                        title="Vista previa de campaña HTML"
                        srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;overflow-x:hidden;}</style></head><body>${htmlPersonalizado}</body></html>`}
                        sandbox="allow-scripts allow-popups"
                        className="w-full h-[290px] border-0 bg-transparent rounded-xl"
                      />
                    ) : (
                      <div className="text-center py-12 text-slate-500 text-xs italic">
                        Sube un archivo .html o cambia a &laquo;Código HTML&raquo; para ver cómo lucirá aquí.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <textarea
                  value={htmlPersonalizado}
                  onChange={(e) => setHtmlPersonalizado(e.target.value)}
                  placeholder="Pega aquí tu código HTML con clases de Tailwind CSS o estilos en línea..."
                  spellCheck={false}
                  className="w-full h-[400px] bg-slate-950 text-emerald-400 tabular-nums text-xs p-4 rounded-xl border border-slate-800 focus:border-indigo-500 outline-none resize-none leading-relaxed shadow-inner overflow-y-auto"
                />
              )}
            </div>

            {/* Columna Derecha: Campañas HTML guardadas */}
            <div className="space-y-2.5 bg-slate-50/70 border border-slate-200 rounded-xl p-4">
              <div className="flex items-center gap-2">
                <History className="size-4 text-indigo-600" />
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Campañas HTML guardadas ({historial.length})
                </h4>
              </div>
              {historial.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-8 text-center">
                  Aún no hay campañas guardadas.
                </p>
              ) : (
                <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
                  {historial.map((item) => {
                    const estaActiva =
                      (campanaEditandoId && item.id === campanaEditandoId) ||
                      (item.titulo.trim().toLowerCase() === tituloCampana.trim().toLowerCase() &&
                        item.html.trim() === htmlPersonalizado.trim());
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition ${
                          estaActiva
                            ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/20'
                            : 'border-slate-200 bg-white hover:border-indigo-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setCampanaEditandoId(item.id);
                            setTituloCampana(item.titulo);
                            setHtmlPersonalizado(item.html);
                            setVistaEditor('preview');
                            setMensaje({ tipo: 'exito', texto: `Campaña "${item.titulo}" cargada en la vista previa.` });
                            setTimeout(() => setMensaje(null), 3000);
                          }}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                          title="Cargar esta campaña en la vista previa"
                        >
                          <p className="text-xs font-bold text-slate-900 truncate">{item.titulo}</p>
                          <p className="text-[11px] text-slate-500">
                            {new Date(item.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEliminarHistorial(item.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 transition cursor-pointer shrink-0"
                          title="Eliminar del historial"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>

        </div>
      )}

      {/* 3. Botón Principal de Guardar y Publicar */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
        <div className="text-xs text-slate-600 text-center sm:text-left">
          <p className="font-bold text-slate-900">Estado actual seleccionado:</p>
          <p className="text-slate-500 flex items-center justify-center sm:justify-start gap-1.5">
            <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
            <span>
              {modo === 'contactos' && 'Mostrando tarjetas oficiales de ayuda y WhatsApp.'}
              {modo === 'html' && `Mostrando campaña personalizada ${tituloCampana ? `("${tituloCampana}")` : ''}.`}
              {modo === 'vacio' && 'Mostrando únicamente el video institucional sin tarjetas.'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleGuardar}
          disabled={guardando || existeNombreDuplicado}
          className="w-full sm:w-auto px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-xs sm:text-sm transition flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {guardando ? (
            <>
              <div className="size-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              <span>Publicando cambios...</span>
            </>
          ) : (
            <>
              <Save className="size-4" />
              <span>Guardar y publicar en el login</span>
            </>
          )}
        </button>
      </div>

    </div>
  );
}
