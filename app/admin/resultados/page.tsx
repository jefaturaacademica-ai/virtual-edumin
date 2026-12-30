'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3, Users, GraduationCap, Award, CheckCircle2,
  AlertTriangle, RefreshCw, Search, Download, BookOpen
} from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminSidebar from '@/components/admin/admin-sidebar';

export default function ResultadosAdminPage() {
  const [data, setData] = useState<any>(null);
  const [cargando, setCargando] = useState(true);
  const [incluirPruebas, setIncluirPruebas] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [filtroDip, setFiltroDip] = useState('todos');

  const cargar = async () => {
    setCargando(true);
    try {
      const res = await fetch(`/api/admin/resultados?incluirPruebas=${incluirPruebas}`);
      const json = await res.json();
      if (res.ok && json.kpis) setData(json);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, [incluirPruebas]);

  const seguimientoFiltrado = useMemo(() => {
    if (!data?.seguimientoAcademico) return [];
    const q = busqueda.toLowerCase().trim();
    return data.seguimientoAcademico.filter((r: any) => {
      if (filtroDip !== 'todos' && r.diplomadoPrincipal !== filtroDip) return false;
      if (q && !r.dni.toLowerCase().includes(q) && !r.nombre.toLowerCase().includes(q) && !r.diplomadoPrincipal.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data, busqueda, filtroDip]);

  const exportarSeguimientoExcel = () => {
    const rows = seguimientoFiltrado.map((r: any) => ({
      DNI: r.dni,
      Estudiante: r.nombre,
      Paquete: r.paquete,
      'Diplomado Principal': r.diplomadoPrincipal,
      'Cant. Diplomados': r.diplomadosCount,
      'Avance (%)': r.avance,
      'Módulos Evaluados': r.modulosEvaluados,
      'Módulos Aprobados': r.modulosAprobados,
      'Promedio General': r.promedio ?? '-',
      Certificados: r.certificados,
      'Estado Financiero': r.estadoFinanciero,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Seguimiento_Academico');
    XLSX.writeFile(wb, `EDUMIN_Seguimiento_Academico_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <AdminSidebar />
      <main className="flex-1 min-w-0 p-5 md:p-8 overflow-y-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400 mb-1">
              <BarChart3 className="w-4 h-4" /> Analítica & Seguimiento Académico
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold">Resultados y Métricas Ejecutivas</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Cruce real de avance en plataforma, notas en <code className="text-xs bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">notas_modulos</code>, certificaciones y cumplimiento financiero.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={incluirPruebas} onChange={(e) => setIncluirPruebas(e.target.checked)} className="accent-indigo-600" />
              Incluir QA
            </label>
            <button onClick={exportarSeguimientoExcel} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
              <Download className="w-4 h-4" /> Exportar Seguimiento
            </button>
            <button onClick={cargar} className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {data?.kpis && (
          <>
            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-slate-500 flex justify-between">MATRICULADOS <Users className="w-4 h-4 text-indigo-500" /></div>
                <div className="text-2xl font-extrabold mt-1">{data.kpis.totalAlumnos}</div>
                <div className="text-[11px] text-emerald-500 font-semibold">{data.kpis.alumnosAlDia} al día ({data.kpis.tasaCumplimiento}%)</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-slate-500 flex justify-between">PROMEDIO GENERAL <GraduationCap className="w-4 h-4 text-cyan-500" /></div>
                <div className="text-2xl font-extrabold mt-1">{data.kpis.promedioGeneral}</div>
                <div className="text-[11px] text-slate-500">{data.kpis.totalNotas} notas registradas</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-emerald-600 flex justify-between">TASA APROBACIÓN <CheckCircle2 className="w-4 h-4" /></div>
                <div className="text-2xl font-extrabold mt-1 text-emerald-600 dark:text-emerald-400">{data.kpis.tasaAprobacion}%</div>
                <div className="text-[11px] text-slate-500">Nota mínima &ge; 11.5</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-amber-500 flex justify-between">CERTIFICADOS <Award className="w-4 h-4" /></div>
                <div className="text-2xl font-extrabold mt-1">{data.kpis.totalCertificados}</div>
                <div className="text-[11px] text-slate-500">Emitidos con QR oficial</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs font-bold text-rose-500 flex justify-between">MOROSIDAD <AlertTriangle className="w-4 h-4" /></div>
                <div className="text-2xl font-extrabold mt-1 text-rose-500">{data.kpis.tasaMorosidad}%</div>
                <div className="text-[11px] text-slate-500">{data.kpis.alumnosMorosos} en mora / bloqueo</div>
              </div>
            </div>

            {/* Actividad por Diplomado + Paquetes */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
              <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
                <h2 className="text-base font-bold mb-1 flex items-center gap-2"><BookOpen className="w-4 h-4 text-indigo-500" /> Salud Académica por Diplomado</h2>
                <p className="text-xs text-slate-500 mb-4">Alumnos, avance promedio, nota media y certificados por programa</p>
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="p-2.5">Diplomado</th>
                        <th className="p-2.5 text-center">Alumnos</th>
                        <th className="p-2.5 text-center">Al día / Saldo</th>
                        <th className="p-2.5 text-center">Avance Prom.</th>
                        <th className="p-2.5 text-center">Nota Prom.</th>
                        <th className="p-2.5 text-center">Certificados</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.actividadDiplomados.map((d: any) => (
                        <tr key={d.titulo} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer" onClick={() => setFiltroDip(d.titulo === filtroDip ? 'todos' : d.titulo)}>
                          <td className="p-2.5 font-semibold max-w-[260px] truncate" title={d.titulo}>{d.titulo}</td>
                          <td className="p-2.5 text-center font-bold">{d.total}</td>
                          <td className="p-2.5 text-center"><span className="text-emerald-500 font-bold">{d.alDia}</span> / <span className="text-amber-500">{d.conSaldo}</span></td>
                          <td className="p-2.5 text-center font-bold">{d.avancePromedio}%</td>
                          <td className="p-2.5 text-center font-bold text-cyan-600 dark:text-cyan-400">{d.promedioNota ?? '-'}</td>
                          <td className="p-2.5 text-center font-bold text-amber-500">{d.certificados}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
                <h2 className="text-base font-bold mb-1">Distribución por Paquete</h2>
                <p className="text-xs text-slate-500 mb-4">Participación de alumnos por plan</p>
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {data.distribucionPaquetes.map((pk: any) => (
                    <div key={pk.nombre}>
                      <div className="flex justify-between text-xs font-semibold mb-1">
                        <span>{pk.nombre}</span>
                        <span>{pk.cantidad} ({pk.porcentaje}%)</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${pk.porcentaje}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Sábana de Seguimiento Académico por Alumno */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base font-bold">Seguimiento Académico por Alumno ({seguimientoFiltrado.length})</h2>
                  <p className="text-xs text-slate-500">Reemplazo directo del seguimiento en Excel / Q10</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                    <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar DNI o nombre..." className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none" />
                  </div>
                  {filtroDip !== 'todos' && (
                    <button onClick={() => setFiltroDip('todos')} className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                      Quitar filtro diplomado ×
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="p-2.5">DNI / Estudiante</th>
                      <th className="p-2.5">Paquete / Diplomado</th>
                      <th className="p-2.5 text-center">Avance</th>
                      <th className="p-2.5 text-center">Módulos Aprob.</th>
                      <th className="p-2.5 text-center">Promedio</th>
                      <th className="p-2.5 text-center">Certificados</th>
                      <th className="p-2.5">Financiero</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {seguimientoFiltrado.slice(0, 120).map((r: any) => (
                      <tr key={r.dni} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-2.5">
                          <div className="font-bold">{r.nombre}</div>
                          <div className="text-[11px] font-mono text-slate-400">{r.dni}</div>
                        </td>
                        <td className="p-2.5 max-w-[260px]">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300">{r.paquete}</span>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">{r.diplomadoPrincipal}</div>
                        </td>
                        <td className="p-2.5 text-center font-bold">{r.avance}%</td>
                        <td className="p-2.5 text-center font-mono">{r.modulosAprobados} / {r.modulosEvaluados}</td>
                        <td className="p-2.5 text-center font-bold text-cyan-600 dark:text-cyan-400">{r.promedio ?? '-'}</td>
                        <td className="p-2.5 text-center font-bold text-amber-500">{r.certificados}</td>
                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.estadoFinanciero === 'Al día' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : r.estadoFinanciero === 'Mora' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          }`}>{r.estadoFinanciero}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
