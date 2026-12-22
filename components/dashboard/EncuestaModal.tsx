'use client';

import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, ClipboardList, Loader2, AlertTriangle } from 'lucide-react';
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
  onClose: () => void;
  onEnviada: () => void;
}

export default function EncuestaModal({
  abierto,
  modelo,
  tipoPrograma,
  programaCodigo,
  programaTitulo,
  moduloTitulo,
  obligatoria = false,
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

    for (const p of preguntas) {
      if (!p.requerida) continue;
      const val = respuestas[p.id];
      const vacio =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && val.trim() === '') ||
        (Array.isArray(val) && val.length === 0);
      if (vacio) {
        setError(`Por favor responde: "${p.texto}"`);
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
    } catch (err: any) {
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
        className="bg-white dark:bg-slate-900 w-full max-w-xl max-h-[90vh] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
      >
        {/* Cabecera */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-indigo-600 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider bg-white/20 px-2.5 py-0.5 rounded-full">
              <ClipboardList className="size-3" />
              <span>{obligatoria ? 'Encuesta requerida para descargar' : 'Tu opinión nos ayuda'}</span>
            </div>
            <h3 className="text-base sm:text-lg font-black leading-snug">{modelo.nombre}</h3>
            <p className="text-xs text-indigo-100 truncate">
              {moduloTitulo ? `${moduloTitulo} · ${programaTitulo}` : programaTitulo}
            </p>
          </div>
          {!obligatoria && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 cursor-pointer shrink-0"
              title="Cerrar"
            >
              <X className="size-5" />
            </button>
          )}
        </div>

        {/* Preguntas */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-3 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {preguntas.map((p, idx) => (
            <div key={p.id || idx} className="space-y-2.5">
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                {idx + 1}. {p.texto}
                {p.requerida && <span className="text-rose-500 ml-1">*</span>}
              </p>

              {p.tipo === 'texto' ? (
                <textarea
                  rows={3}
                  value={typeof respuestas[p.id] === 'string' ? (respuestas[p.id] as string) : ''}
                  onChange={(e) => setRespuestaUnica(p.id, e.target.value)}
                  placeholder="Escribe tu respuesta aquí..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                />
              ) : p.tipo === 'opcion_multiple' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(p.opciones || []).map((op, oi) => {
                    const checked =
                      Array.isArray(respuestas[p.id]) &&
                      (respuestas[p.id] as string[]).includes(op);
                    return (
                      <label
                        key={oi}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          checked
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 text-indigo-700 dark:text-indigo-200'
                            : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRespuestaMultiple(p.id, op)}
                          className="accent-indigo-600 shrink-0"
                        />
                        <span>{op}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(p.opciones || []).map((op, oi) => {
                    const selected = respuestas[p.id] === op;
                    return (
                      <label
                        key={oi}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          selected
                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`enc-${p.id}`}
                          checked={selected}
                          onChange={() => setRespuestaUnica(p.id, op)}
                          className="sr-only"
                        />
                        <span>{op}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Pie */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={enviando}
            onClick={onClose}
            className="text-xs font-bold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer disabled:opacity-50"
          >
            {obligatoria ? 'Cancelar descarga' : 'Responder después'}
          </button>
          <button
            type="submit"
            disabled={enviando}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
          >
            {enviando ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
            <span>{enviando ? 'Enviando...' : obligatoria ? 'Enviar y descargar' : 'Enviar encuesta'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
