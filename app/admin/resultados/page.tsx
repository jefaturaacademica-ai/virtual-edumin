'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3, RefreshCw, Users, Award, Download,
  Search, GraduationCap, CheckCircle2, AlertTriangle
} from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminSidebar from '@/components/admin/admin-sidebar';
import { useTheme } from '@/context/theme-context';

const DONUT_COLORS = [
  '#6366f1', '#10b981', '#06b6d4', '#f59e0b',
  '#ec4899', '#8b5cf6', '#14b8a6', '#f43f5e',
];

export default function AdminResultadosPage() {
  const { esOscuro } = useTheme();
  const [data, setData] = useState<any>(null);
  const [cargando, setCargando] = useState(true);
  const [incluirPruebas, setIncluirPruebas] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [filtroDip, setFiltroDip] = useState('todos');

  const cargarResultados = async () => {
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
    cargarResultados();
  }, [incluirPruebas]);

  // Gráfico Semicircular de Arco (Gauge SVG)
  const renderGaugeArco = (porcentaje: number, total: number, alDia: number) => {
    const radio = 70;
    const centroY = 85;
    const circunferencia = Math.PI * radio;
    const offset = circunferencia * (1 - Math.min(100, Math.max(0, porcentaje)) / 100);

    return (
      <div className="relative flex flex-col items-center justify-center pt-2">
        <svg viewBox="0 0 180 100" className="w-44 h-24 overflow-visible">
          <path
            d={`M 20 ${centroY} A ${radio} ${radio} 0 0 1 160 ${centroY}`}
            fill="none"
            stroke={esOscuro ? '#334155' : '#e2e8f0'}
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d={`M 20 ${centroY} A ${radio} ${radio} 0 0 1 160 ${centroY}`}
            fill="none"
            stroke="#06b6d4"
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={circunferencia}
            strokeDashoffset={offset}
            className="transition-all duration-1000 ease-out"
          />
        </svg>
        <div className="absolute top-10 flex flex-col items-center text-center">
          <span className="text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
            {alDia.toLocaleString('es-PE')}
          </span>
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            {porcentaje}% al día
          </span>
        </div>
        <div className="w-full flex justify-between px-3 text-[10px] font-bold text-slate-400 mt-1">
          <span>0</span>
          <span>{total.toLocaleString('es-PE')}</span>
        </div>
      </div>
    );
  };

  // Gráfico de Pastel / Donut SVG
  const renderDonutChart = (items: Array<{ nombre: string; cantidad: number; porcentaje: number; color: string }>) => {
    const radio = 60;
    const centro = 75;
    const grosor = 28;
    const circunferencia = 2 * Math.PI * radio;
    let offsetAcumulado = 0;

    return (
      <div className="flex flex-col sm:flex-row items-center justify-between gap-5">
        <div className="relative w-36 h-36 shrink-0">
          <svg viewBox="0 0 150 150" className="w-full h-full -rotate-90 transform">
            {items.map((item, idx) => {
              const dashLength = (item.porcentaje / 100) * circunferencia;
              const currentOffset = offsetAcumulado;
              offsetAcumulado += dashLength;
              return (
                <circle
                  key={idx}
                  cx={centro}
                  cy={centro}
                  r={radio}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={grosor}
                  strokeDasharray={`${dashLength} ${Math.max(0, circunferencia - dashLength)}`}
                  strokeDashoffset={-currentOffset}
                  className="transition-all duration-700 ease-out hover:opacity-90"
                />
              );
            })}
          </svg>
        </div>
        <div className="flex-1 space-y-1.5 w-full">
          {items.slice(0, 6).map((item, idx) => (
            <div key={idx} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 truncate">
                <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                <span className="text-slate-600 dark:text-slate-300 font-medium truncate">{item.nombre}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                <span className="font-bold text-slate-900 dark:text-white">{item.cantidad}</span>
                <span className="text-[11px] text-slate-400">({item.porcentaje}%)</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const paquetesConColor = useMemo(() => {
    return (data?.distribucionPaquetes || []).map((pk: any, idx: number) => ({
      ...pk,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    }));
  }, [data]);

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

  const kpis = data?.kpis;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <AdminSidebar />
      <main className="flex-1 min-w-0 p-5 md:p-8 overflow-y-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400 mb-1">
              <BarChart3 className="w-4 h-4" /> Analítica & Seguimiento Académico
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">Resultados y métricas ejecutivas</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Gráficos ejecutivos en vivo + notas reales de <code className="text-xs bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">notas_modulos</code> y certificaciones.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={incluirPruebas} onChange={(e) => setIncluirPruebas(e.target.checked)} className="accent-indigo-600" />
              Incluir QA
            </label>
            <button onClick={exportarSeguimientoExcel} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
              <Download className="w-4 h-4" /> Exportar Excel
            </button>
            <button onClick={cargarResultados} className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* SECCIÓN 1: TRES BLOQUES PRINCIPALES SUPERIORES (CON GRÁFICOS SVG ORIGINALES + DATA REAL) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
          {/* Columna 1: KPI Principal + Semicírculo Gauge */}
          <div className="lg:col-span-3 flex flex-col gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                Alumnos matriculados
              </h3>
              <div className="text-3xl font-black tabular-nums">
                {cargando ? '...' : (kpis?.totalAlumnos ?? 0).toLocaleString('es-PE')}
              </div>
              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                Recaudado real: S/ {cargando ? '...' : (kpis?.totalRecaudado ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex-1 flex flex-col justify-between">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                Cumplimiento de pagos
              </h3>
              {renderGaugeArco(kpis?.tasaCumplimiento ?? 0, kpis?.totalAlumnos ?? 0, kpis?.alumnosAlDia ?? 0)}
              <div className="text-center text-xs text-slate-500 mt-2">
                Con saldo pendiente: <b className="text-amber-500">{kpis?.alumnosConDeuda ?? 0}</b> · Mora: <b className="text-rose-500">{kpis?.alumnosMorosos ?? 0}</b>
              </div>
            </div>
          </div>

          {/* Columna 2: Barras Apiladas por Diplomado */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Actividad por diplomado
                </h3>
                <p className="text-[11px] text-slate-400">Distribución de alumnos al día vs. con saldo (clic para filtrar)</p>
              </div>
              <div className="flex items-center gap-3 text-[10px] font-bold">
                <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-emerald-500" /> Al día</span>
                <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-amber-500" /> Saldo</span>
              </div>
            </div>
            <div className="space-y-2.5 flex-1 max-h-64 overflow-y-auto pr-1">
              {(data?.actividadDiplomados || []).slice(0, 10).map((d: any) => {
                const maxDip = Math.max(...(data?.actividadDiplomados || []).map((x: any) => x.total), 1);
                const wDia = Math.round((d.alDia / maxDip) * 100);
                const wSal = Math.round((d.conSaldo / maxDip) * 100);
                return (
                  <div
                    key={d.titulo}
                    onClick={() => setFiltroDip(d.titulo === filtroDip ? 'todos' : d.titulo)}
                    className={`p-2 rounded-xl cursor-pointer transition ${
                      filtroDip === d.titulo ? 'bg-indigo-50 dark:bg-indigo-950/50 ring-1 ring-indigo-500' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex justify-between text-[11px] font-semibold mb-1 gap-2">
                      <span className="truncate">{d.titulo}</span>
                      <span className="shrink-0 tabular-nums">
                        <b>{d.total}</b> {d.promedioNota ? `· Prom ${d.promedioNota}` : ''}
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                      <div className="bg-emerald-500 h-full" style={{ width: `${wDia}%` }} />
                      <div className="bg-amber-500 h-full" style={{ width: `${wSal}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Columna 3: Donut SVG de Paquetes + Métricas Académicas */}
          <div className="lg:col-span-4 flex flex-col gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3">
                Distribución por paquete
              </h3>
              {renderDonutChart(paquetesConColor)}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 text-center">
                <GraduationCap className="w-4 h-4 text-cyan-500 mx-auto mb-1" />
                <div className="text-lg font-black">{kpis?.promedioGeneral ?? 0}</div>
                <div className="text-[10px] text-slate-400 font-semibold">{kpis?.totalNotas ?? 0} notas</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 text-center">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
                <div className="text-lg font-black text-emerald-500">{kpis?.tasaAprobacion ?? 0}%</div>
                <div className="text-[10px] text-slate-400 font-semibold">Aprobación</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 text-center">
                <Award className="w-4 h-4 text-amber-500 mx-auto mb-1" />
                <div className="text-lg font-black text-amber-500">{kpis?.totalCertificados ?? 0}</div>
                <div className="text-[10px] text-slate-400 font-semibold">Certificados</div>
              </div>
            </div>
          </div>
        </div>

        {/* SECCIÓN 2: SEGUIMIENTO ACADÉMICO POR ALUMNO */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold">Seguimiento Académico por Alumno ({seguimientoFiltrado.length})</h2>
              <p className="text-xs text-slate-500">Avance en aula virtual, notas en notas_modulos y estado de certificación</p>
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

          <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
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
      </main>
    </div>
  );
}
