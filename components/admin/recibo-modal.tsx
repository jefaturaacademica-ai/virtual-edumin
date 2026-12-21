'use client';

import React from 'react';
import { Download, X } from 'lucide-react';
import { formatearDocumentoIdentidad } from '@/lib/utils/profileParser';
import { formatearFechaVisual } from '@/lib/utils/fechasCuotas';

interface ReciboModalProps {
  reciboImprimir: any;
  alumnoSeleccionado: any;
  onClose: () => void;
}

export default function ReciboModal({
  reciboImprimir,
  alumnoSeleccionado,
  onClose
}: ReciboModalProps) {
  if (!reciboImprimir) return null;

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[10000] flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-3xl shadow-2xl p-8 space-y-6 border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200">
        <div className="flex justify-between items-center gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">EDUMIN</h2>
          </div>
          <div className="text-right shrink-0">
            <span className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 tabular-nums font-black text-xs px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 inline-block">
              {reciboImprimir.nro_recibo || reciboImprimir.comprobante || reciboImprimir.id || 'REC-2026-00001'}
            </span>
          </div>
        </div>

        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-[minmax(130px,42%)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)] items-start gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Estudiante:</span>
            <strong className="text-right break-words text-slate-900 dark:text-white">{alumnoSeleccionado?.nombres} {alumnoSeleccionado?.apellidos}</strong>
          </div>
          <div className="grid grid-cols-[minmax(130px,42%)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)] items-start gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Documento de identidad:</span>
            <strong className="text-right break-words tabular-nums text-slate-900 dark:text-white">
              {formatearDocumentoIdentidad(
                alumnoSeleccionado?.tipo_documento,
                alumnoSeleccionado?.numero_documento || alumnoSeleccionado?.numero_documento
              )}
            </strong>
          </div>
          <div className="grid grid-cols-[minmax(130px,42%)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)] items-start gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Programa:</span>
            <strong className="text-right break-words text-indigo-600 dark:text-indigo-400">
              {reciboImprimir.programa ||
                alumnoSeleccionado?.diplomado_actual ||
                alumnoSeleccionado?.diplomados_json?.[0]?.titulo ||
                alumnoSeleccionado?.cursos_json?.[0]?.titulo ||
                (typeof alumnoSeleccionado?.diplomado_1 === 'string' && !alumnoSeleccionado.diplomado_1.startsWith('DIPLOMADOS_LIST|') ? alumnoSeleccionado.diplomado_1 : '') ||
                '-'}
            </strong>
          </div>
          <div className="grid grid-cols-[minmax(130px,42%)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)] items-start gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Concepto:</span>
            <strong className="text-right break-words text-slate-900 dark:text-white">{reciboImprimir.concepto || 'Cuota del programa'}</strong>
          </div>
          <div className="grid grid-cols-[minmax(130px,42%)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)] items-start gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">N.º de recibo:</span>
            <strong className="text-right break-words tabular-nums text-indigo-600 dark:text-indigo-400 font-bold">{reciboImprimir.nro_recibo || reciboImprimir.comprobante || reciboImprimir.id || 'REC-2026-00001'}</strong>
          </div>
          <div className="grid grid-cols-[minmax(130px,42%)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)] items-start gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Método de pago:</span>
            <strong className="text-right break-words text-slate-800 dark:text-slate-200">{reciboImprimir.metodo || reciboImprimir.medio || 'Sin registro'}</strong>
          </div>
          <div className="grid grid-cols-[minmax(130px,42%)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)] items-start gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">N.º de operación:</span>
            <strong className="text-right break-words tabular-nums text-slate-900 dark:text-white">{(!reciboImprimir.nro_operacion || reciboImprimir.nro_operacion === 'N/A') ? '-' : reciboImprimir.nro_operacion}</strong>
          </div>
          <div className="grid grid-cols-[minmax(130px,42%)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)] items-start gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Fecha de pago:</span>
            <strong className="text-right break-words tabular-nums text-slate-900 dark:text-white">
              {(() => {
                const rawF = reciboImprimir.fecha_pago || reciboImprimir.fecha;
                if (!rawF || rawF === '-') return '-';
                return /^\d{4}-\d{2}-\d{2}/.test(String(rawF)) ? formatearFechaVisual(String(rawF)) : String(rawF);
              })()}
            </strong>
          </div>
          <div className="flex justify-between items-center gap-4 bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 text-sm">
            <span className="text-emerald-900 dark:text-emerald-300 font-bold">Monto total pagado:</span>
            <strong className="text-emerald-700 dark:text-emerald-400 font-black tabular-nums">S/ {Number(reciboImprimir.monto || 150).toFixed(2)}</strong>
          </div>
        </div>

        <div className="pt-2 flex justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md transition flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="size-4" /> Imprimir / Descargar PDF
          </button>
        </div>
      </div>
    </div>
  );
}
