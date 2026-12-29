'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  ClipboardList,
  Loader2,
  AlertTriangle,
  Star,
  Check,
} from 'lucide-react';
import type { EncuestaModelo } from '@/lib/types/encuestas';

interface EncuestaModalProps {
  abierto: boolean;
  modelo: EncuestaModelo | null;
  tipoPrograma: 'MODULO' | 'CURSO' | 'TALLER' | 'DIPLOMADO';
  programaCodigo: string;
  programaTitulo: string;
  moduloTitulo?: string;
  /** Si es true (al descargar certificado), no permite omitir con "Responder después" */
  obligatoria?: boolean;
  /** Modo vista previa para el panel admin (no envía a la BD) */
  previewMode?: boolean;
  onClose: () => void;
  onEnviada: () => void;
}

function limpiarNumeracionPregunta(texto: string): string {
  return String(texto || '').replace(/^\s*\d+[\.\)\-:]\s*/, '').trim();
}

function parsearOpcionEscala(opcion: string, idx: number): { numero: number; etiqueta: string } {
  const m = String(opcion || '').match(/^\s*(\d+)\s*[—–\-:]\s*(.+)$/);
  if (m) {
    return { numero: Number(m[1]), etiqueta: m[2].trim() };
  }
  return { numero: idx + 1, etiqueta: String(opcion || '').trim() };
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function IndicacionesMarkdown({ texto }: { texto: string }) {
  const bloques = texto
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
      {bloques.map((bloque, bIdx) => {
        const lineas = bloque.split('\n').map((l) => l.trim()).filter(Boolean);
        const esLista = lineas.every((l) => l.startsWith('- ') || l.startsWith('* '));
        if (esLista) {
          return (
            <ul key={bIdx} className="list-disc pl-5 space-y-1">
              {lineas.map((l, lIdx) => (
                <li key={lIdx}>{renderInlineMarkdown(l.slice(2))}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bIdx}>
            {lineas.map((l, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineMarkdown(l)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export default function EncuestaModal({
  abierto,
  modelo,
  tipoPrograma,
  programaCodigo,
  programaTitulo,
  moduloTitulo,
  obligatoria = false,
  previewMode = false,
  onClose,
  onEnviada,
}: EncuestaModalProps) {
  const [respuestas, setRespuestas] = useState<Record<string, string | string[]>>({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (abierto) {
      setRespuestas({});
      setError(null);
      setEnviando(false);
    }
  }, [abierto, modelo?.id]);

  if (!abierto || !modelo) return null;

  const preguntas = Array.isArray(modelo.preguntas) ? modelo.preguntas : [];

  const setRespuestaUnica = (preguntaId: string, valor: string) => {
    setRespuestas((prev) => ({ ...prev, [preguntaId]: valor }));
    if (error) setError(null);
  };

  const toggleRespuestaMultiple = (preguntaId: string, opcion: string) => {
    setRespuestas((prev) => {
      const actual = Array.isArray(prev[preguntaId]) ? (prev[preguntaId] as string[]) : [];
      const next = actual.includes(opcion)
        ? actual.filter((o) => o !== opcion)
        : [...actual, opcion];
      return { ...prev, [preguntaId]: next };
    });
    if (error) setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (previewMode) {
      onEnviada();
      return;
    }

    for (let i = 0; i < preguntas.length; i++) {
      const p = preguntas[i];
      if (!p.requerida) continue;
      const val = respuestas[p.id];
      const vacio =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && val.trim() === '') ||
        (Array.isArray(val) && val.length === 0);
      if (vacio) {
        setError(`Por favor responde la pregunta ${i + 1}: "${limpiarNumeracionPregunta(p.texto)}"`);
        return;
      }
    }

    setEnviando(true);
    try {
      const res = await fetch('/api/dashboard/encuestas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelo_id: modelo.id,
          tipo_programa: tipoPrograma,
          programa_codigo: programaCodigo,
          programa_titulo: programaTitulo,
          modulo_titulo: moduloTitulo || null,
          respuestas,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'No se pudo enviar tu encuesta. Intenta nuevamente.');
        return;
      }
      onEnviada();
    } catch {
      setError('Error de conexión al enviar la encuesta.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !obligatoria) onClose();
      }}
      className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[10050] flex items-center justify-center p-3 sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 w-full max-w-2xl max-h-[90vh] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
      >
        {/* Cabecera sobria igual al fondo del sidebar */}
        <div className="px-6 py-4 border-b border-slate-800 bg-slate-950 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider bg-white/10 text-slate-200 px-2.5 py-0.5 rounded-full border border-white/10">
              <ClipboardList className="size-3" />
              <span>
                {previewMode ? 'Vista previa del estudiante' : 'Encuesta de satisfacción'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-black leading-snug text-white">
              {modelo.nombre}
            </h3>
            <p className="text-xs text-slate-400 truncate">
              {moduloTitulo ? `${moduloTitulo} · ${programaTitulo}` : programaTitulo}
            </p>
          </div>
          {!obligatoria && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer shrink-0 transition-colors"
              title="Cerrar"
            >
              <X className="size-5" />
            </button>
          )}
        </div>

        {/* Preguntas */}
        <div className="p-5 sm:p-6 space-y-6 overflow-y-auto flex-1">
          {modelo.indicaciones && modelo.indicaciones.trim() && (
            <IndicacionesMarkdown texto={modelo.indicaciones} />
          )}

          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-3 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {preguntas.map((p, idx) => {
            const textoLimpio = limpiarNumeracionPregunta(p.texto);
            const opciones = Array.isArray(p.opciones) ? p.opciones : [];

            return (
              <div
                key={p.id || idx}
                className="space-y-3 pb-5 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0 last:pb-0"
              >
                <div className="flex items-start gap-2.5">
                  <span className="size-6 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                    {idx + 1}
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                    {textoLimpio}
                    {p.requerida && <span className="text-rose-500 ml-1">*</span>}
                  </p>
                </div>

                {/* Tipo: Respuesta abierta */}
                {p.tipo === 'texto' && (
                  <textarea
                    rows={3}
                    value={typeof respuestas[p.id] === 'string' ? (respuestas[p.id] as string) : ''}
                    onChange={(e) => setRespuestaUnica(p.id, e.target.value)}
                    placeholder="Cuéntanos tu experiencia o qué mejorarías..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-slate-900 dark:focus:border-slate-400 transition-colors"
                  />
                )}

                {/* Tipo: Escala 1 a 5 amigable tipo encuesta moderna */}
                {p.tipo === 'escala' && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {opciones.map((op, oi) => {
                      const { numero, etiqueta } = parsearOpcionEscala(op, oi);
                      const selected = respuestas[p.id] === op;
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => setRespuestaUnica(p.id, op)}
                          className={`group px-2.5 py-3 rounded-2xl border text-center flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all ${
                            selected
                              ? 'bg-slate-950 dark:bg-white border-slate-950 dark:border-white text-white dark:text-slate-950 shadow-sm scale-[1.02]'
                              : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            <Star
                              className={`size-4 transition-colors ${
                                selected
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-400 group-hover:text-amber-400'
                              }`}
                            />
                            <span className="text-sm font-black tabular-nums">{numero}</span>
                          </div>
                          <span
                            className={`text-[11px] font-semibold leading-tight ${
                              selected
                                ? 'text-slate-200 dark:text-slate-700'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {etiqueta}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Tipo: Opción múltiple (cada opción en su fila, alineada a la izquierda) */}
                {p.tipo === 'opcion_multiple' && (
                  <div className="flex flex-col gap-2">
                    {opciones.map((op, oi) => {
                      const checked =
                        Array.isArray(respuestas[p.id]) &&
                        (respuestas[p.id] as string[]).includes(op);
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => toggleRespuestaMultiple(p.id, op)}
                          className={`w-full flex items-start justify-start text-left gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold leading-snug cursor-pointer transition-all ${
                            checked
                              ? 'bg-slate-950 dark:bg-white border-slate-950 dark:border-white text-white dark:text-slate-950 shadow-xs'
                              : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <span
                            className={`size-4 rounded-md flex items-center justify-center border transition-colors shrink-0 mt-0.5 ${
                              checked
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {checked && <Check className="size-3 stroke-[3]" />}
                          </span>
                          <span className="text-left">{op}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Tipo: Opción única (tarjetas limpias balanceadas para pocas opciones) */}
                {p.tipo === 'opcion_unica' && (
                  <div
                    className={
                      opciones.length <= 3
                        ? 'grid grid-cols-1 sm:grid-cols-3 gap-2'
                        : 'flex flex-wrap gap-2'
                    }
                  >
                    {opciones.map((op, oi) => {
                      const selected = respuestas[p.id] === op;
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => setRespuestaUnica(p.id, op)}
                          className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                            selected
                              ? 'bg-slate-950 dark:bg-white border-slate-950 dark:border-white text-white dark:text-slate-950 shadow-xs'
                              : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <span
                            className={`size-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                              selected
                                ? 'border-emerald-400 bg-emerald-500'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {selected && <span className="size-1.5 rounded-full bg-white" />}
                          </span>
                          <span>{op}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Pie */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={enviando}
            onClick={onClose}
            className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {obligatoria ? 'Cancelar descarga' : 'Responder después'}
          </button>
          <button
            type="submit"
            disabled={enviando}
            className="px-5 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm transition-colors"
          >
            {enviando ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
            <span>
              {previewMode
                ? 'Enviar encuesta (simulación)'
                : enviando
                ? 'Enviando...'
                : 'Enviar encuesta'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
