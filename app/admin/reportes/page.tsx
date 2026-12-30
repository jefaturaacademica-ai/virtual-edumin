'use client';

import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet, Download, RefreshCw, Coins, AlertTriangle,
  Users, GraduationCap, Receipt, Award
} from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminSidebar from '@/components/admin/admin-sidebar';

const fmtS = (n: number) =>
  `S/ ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ReportesAdminPage() {
  const [data, setData] = useState<any>(null);
  const [cargando, setCargando] = useState(true);
  const [incluirPruebas, setIncluirPruebas] = useState(false);

  const cargar = async () => {
    setCargando(true);
    try {
      const res = await fetch(`/api/admin/reportes?incluirPruebas=${incluirPruebas}`);
      const json = await res.json();
      if (res.ok && json.kpis) setData(json);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, [incluirPruebas]);

  const descargarXLSX = (nombreArchivo: string, nombreHoja: string, filas: any[]) => {
    if (!filas || filas.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(filas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, nombreHoja);
    XLSX.writeFile(wb, `${nombreArchivo}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <AdminSidebar />
      <main className="flex-1 min-w-0 p-5 md:p-8 overflow-y-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 mb-1">
              <FileSpreadsheet className="w-4 h-4" /> Exportación Gerencial & Contable
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold">Centro de Reportes y Datos (Excel / CSV)</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Cifras 100% sincronizadas con <code className="text-xs bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">detalle_financiero</code>, <code className="text-xs bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">notas_modulos</code> y <code className="text-xs bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">certificaciones</code>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={incluirPruebas} onChange={(e) => setIncluirPruebas(e.target.checked)} className="accent-indigo-600" />
              Incluir QA
            </label>
            <button onClick={cargar} className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {data?.kpis && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-emerald-500 flex justify-between">RECAUDADO REAL <Coins className="w-4 h-4" /></div>
                <div className="text-xl font-extrabold mt-1 text-emerald-600 dark:text-emerald-400">{fmtS(data.kpis.totalRecaudado)}</div>
                <div className="text-[11px] text-slate-500">De {fmtS(data.kpis.totalPactado)} pactado</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-amber-500 flex justify-between">POR COBRAR <Coins className="w-4 h-4" /></div>
                <div className="text-xl font-extrabold mt-1 text-amber-500">{fmtS(data.kpis.totalDeuda)}</div>
                <div className="text-[11px] text-rose-500">Vencido: {fmtS(data.kpis.carteraVencida)}</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-rose-500 flex justify-between">MOROSIDAD <AlertTriangle className="w-4 h-4" /></div>
                <div className="text-xl font-extrabold mt-1">{data.kpis.tasaMorosidad}</div>
                <div className="text-[11px] text-slate-500">{data.kpis.alumnosEnRiesgo} en riesgo</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-indigo-500 flex justify-between">ALUMNOS <Users className="w-4 h-4" /></div>
                <div className="text-xl font-extrabold mt-1">{data.kpis.totalAlumnos}</div>
                <div className="text-[11px] text-slate-500">{data.kpis.totalCursos} programas en catálogo</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-cyan-500 flex justify-between">NOTAS & CERTS <Award className="w-4 h-4" /></div>
                <div className="text-xl font-extrabold mt-1">{data.kpis.totalNotas} / {data.kpis.totalCertificados}</div>
                <div className="text-[11px] text-slate-500">Notas / Certificados QR</div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-emerald-500 font-bold text-sm mb-1"><Coins className="w-4 h-4" /> Cuadro de Cobranza Gerencial (.xlsx)</div>
                  <p className="text-xs text-slate-500">Incluye DNI, alumno, teléfono, paquete, pagaré, monto pactado, pagado, saldo, monto vencido, días de atraso y estado ({data.sabanaCobranza?.length || 0} contratos).</p>
                </div>
                <button
                  onClick={() => descargarXLSX('EDUMIN_Cobranza_Gerencial', 'Cobranza', data.sabanaCobranza)}
                  className="self-start flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Descargar Cobranza
                </button>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-indigo-500 font-bold text-sm mb-1"><GraduationCap className="w-4 h-4" /> Sábana Académica y Notas (.xlsx)</div>
                  <p className="text-xs text-slate-500">Resumen por estudiante con diplomados, cantidad de cursos, % avance, notas registradas, promedio y certificados emitidos ({data.sabanaAcademica?.length || 0} alumnos).</p>
                </div>
                <button
                  onClick={() => descargarXLSX('EDUMIN_Sabana_Academica', 'Academico', data.sabanaAcademica)}
                  className="self-start flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Descargar Sábana Académica
                </button>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-sky-500 font-bold text-sm mb-1"><Receipt className="w-4 h-4" /> Conciliación de Ingresos por Recibo (.xlsx)</div>
                  <p className="text-xs text-slate-500">Listado cronológico de recibos emitidos con fecha, Nro. de recibo, DNI, estudiante, paquete, método y monto cobrado ({data.sabanaRecibos?.length || 0} recibos).</p>
                </div>
                <button
                  onClick={() => descargarXLSX('EDUMIN_Ingresos_Recibos', 'Recibos', data.sabanaRecibos)}
                  className="self-start flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Descargar Recibos
                </button>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-rose-500 font-bold text-sm mb-1"><AlertTriangle className="w-4 h-4" /> Cartera en Riesgo y Bloqueados (.xlsx)</div>
                  <p className="text-xs text-slate-500">Alumnos con cuotas vencidas, prórroga expirada o bloqueo activo para gestión inmediata ({data.alumnosRiesgo?.length || 0} alumnos).</p>
                </div>
                <button
                  onClick={() => descargarXLSX('EDUMIN_Alumnos_Riesgo', 'Riesgo', (data.alumnosRiesgo || []).map((a: any) => ({
                    DNI: a.numero_documento,
                    Nombres: a.nombres,
                    Apellidos: a.apellidos,
                    Telefono: a.telefono || '',
                    Email: a.email || '',
                    Bloqueado: a.bloqueado ? 'SI' : 'NO',
                    Prorroga: a.prorroga_hasta || '',
                  })))}
                  className="self-start flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Descargar Riesgo
                </button>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
