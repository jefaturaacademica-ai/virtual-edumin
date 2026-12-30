'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  TrendingUp, AlertTriangle, Coins, Users, CheckCircle2, Clock,
  Search, RefreshCw, Download, ArrowUpRight, Filter, Calendar,
  ShieldCheck, Wallet, BarChart3, Award, MessageSquarePlus, X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import AdminSidebar from '@/components/admin/admin-sidebar';
import { useTabSlug } from '@/lib/hooks/useTabSlug';

interface Finanzas360Data {
  kpis: {
    totalEstudiantes: number;
    totalPactado: number;
    totalRecaudado: number;
    totalPorCobrar: number;
    carteraVencida: number;
    porVencer30d: number;
    tasaCobranza: number;
    tasaMorosidad: number;
    alumnosAlDia: number;
    alumnosConDeuda: number;
    alumnosEnMora: number;
    alumnosBloqueados: number;
  };
  flujoMensual: Array<{ mes: string; recaudado: number; recibos: number }>;
  porPaquete: Array<{ paquete: string; alumnos: number; pactado: number; recaudado: number; deuda: number }>;
  porDiplomado: Array<{ titulo: string; alumnos: number; pactado: number; recaudado: number; deuda: number }>;
  cobrosProximos: Array<{ dni: string; nombre: string; telefono: string; paquete: string; fecha: string; monto: number }>;
  carteraDetalle: Array<{
    id: string;
    dni: string;
    nombre: string;
    email: string;
    telefono: string;
    paquete: string;
    diplomado: string;
    pactado: number;
    pagado: number;
    deuda: number;
    vencido: number;
    diasAtraso: number;
    cuotas: string;
    estadoFinanciero: 'Completado' | 'Al día' | 'Vencido';
    bloqueado: boolean;
    avance: number;
    promedioNota: number | null;
    certificados: number;
    seguimiento: any;
  }>;
}

const fmtS = (n: number) =>
  `S/ ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function AdminDashboard360({ initialTab }: { initialTab?: 'analitica' | 'tesoreria' }) {
  const [activeTab, setActiveTab] = useTabSlug<'analitica' | 'tesoreria'>('analitica', ['analitica', 'tesoreria'] as const, 'tab', initialTab);
  const [data, setData] = useState<Finanzas360Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [incluirPruebas, setIncluirPruebas] = useState(false);

  // Filtros de Cartera
  const [busqueda, setBusqueda] = useState('');
  const [filtroPaquete, setFiltroPaquete] = useState('todos');
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [filtroDiplomado, setFiltroDiplomado] = useState('todos');

  // Modal Seguimiento Rápido
  const [segTarget, setSegTarget] = useState<any | null>(null);
  const [segTipo, setSegTipo] = useState<'Cobranza' | 'Académico'>('Cobranza');
  const [segSituacion, setSegSituacion] = useState('ACTIVO');
  const [segCompromiso, setSegCompromiso] = useState('');
  const [segObs, setSegObs] = useState('');
  const [guardandoSeg, setGuardandoSeg] = useState(false);

  const cargarDatos = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/finanzas-360?incluirPruebas=${incluirPruebas}`);
      const json = await res.json();
      if (res.ok && json.kpis) setData(json);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarDatos();
  }, [incluirPruebas]);

  const paquetesDisponibles = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.carteraDetalle.map((c) => c.paquete))).sort();
  }, [data]);

  const diplomadosDisponibles = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.carteraDetalle.map((c) => c.diplomado))).sort();
  }, [data]);

  const carteraFiltrada = useMemo(() => {
    if (!data) return [];
    const q = busqueda.toLowerCase().trim();
    return data.carteraDetalle.filter((row) => {
      if (filtroPaquete !== 'todos' && row.paquete !== filtroPaquete) return false;
      if (filtroEstado !== 'todos' && row.estadoFinanciero !== filtroEstado) return false;
      if (filtroDiplomado !== 'todos' && row.diplomado !== filtroDiplomado) return false;
      if (q && !row.dni.toLowerCase().includes(q) && !row.nombre.toLowerCase().includes(q) && !row.diplomado.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data, busqueda, filtroPaquete, filtroEstado, filtroDiplomado]);

  const resumenFiltrado = useMemo(() => {
    return carteraFiltrada.reduce(
      (acc, r) => {
        acc.pactado += r.pactado;
        acc.pagado += r.pagado;
        acc.deuda += r.deuda;
        acc.vencido += r.vencido;
        return acc;
      },
      { pactado: 0, pagado: 0, deuda: 0, vencido: 0 }
    );
  }, [carteraFiltrada]);

  const exportarCarteraExcel = () => {
    const rows = carteraFiltrada.map((r) => ({
      DNI: r.dni,
      Estudiante: r.nombre,
      Telefono: r.telefono,
      Email: r.email,
      Paquete: r.paquete,
      Diplomado: r.diplomado,
      Cuotas: r.cuotas,
      'Total Pactado (S/)': r.pactado,
      'Total Pagado (S/)': r.pagado,
      'Saldo Pendiente (S/)': r.deuda,
      'Monto Vencido (S/)': r.vencido,
      'Días Atraso': r.diasAtraso,
      'Estado Financiero': r.estadoFinanciero,
      'Avance (%)': r.avance,
      'Promedio Notas': r.promedioNota ?? '-',
      'Certificados': r.certificados,
      'Último Seguimiento': r.seguimiento ? `${r.seguimiento.tipo}: ${r.seguimiento.observacion}` : '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Finanzas_360');
    XLSX.writeFile(wb, `EDUMIN_Finanzas_360_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const guardarSeguimiento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!segTarget || !segObs.trim()) return;
    setGuardandoSeg(true);
    try {
      const res = await fetch('/api/admin/alumnos-riesgo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numero_documento: segTarget.dni,
          estudiante: segTarget.nombre,
          tipo: segTipo,
          situacion: segSituacion,
          compromiso_fecha: segCompromiso || null,
          observacion: segObs,
        }),
      });
      if (res.ok) {
        setSegTarget(null);
        setSegObs('');
        setSegCompromiso('');
        cargarDatos();
      }
    } finally {
      setGuardandoSeg(false);
    }
  };

  const maxFlujo = useMemo(() => {
    if (!data?.flujoMensual.length) return 1;
    return Math.max(...data.flujoMensual.map((f) => f.recaudado), 1);
  }, [data]);

  const maxPaqPactado = useMemo(() => {
    if (!data?.porPaquete.length) return 1;
    return Math.max(...data.porPaquete.map((p) => p.pactado), 1);
  }, [data]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <AdminSidebar />
      <main className="flex-1 min-w-0 p-5 md:p-8 overflow-y-auto">
        {/* Header Ejecutivo */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-1">
              <Wallet className="w-4 h-4" /> Torre de Control Gerencial
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Dashboard y Finanzas 360°</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Recaudación real desde <code className="text-xs bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">detalle_financiero</code>, cartera vencida, flujo mensual y seguimiento integrado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold cursor-pointer shadow-sm">
              <input
                type="checkbox"
                checked={incluirPruebas}
                onChange={(e) => setIncluirPruebas(e.target.checked)}
                className="rounded accent-indigo-600"
              />
              Incluir cuentas QA/prueba
            </label>

            <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setActiveTab('analitica')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeTab === 'analitica'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Analítica Gerencial
              </button>
              <button
                onClick={() => setActiveTab('tesoreria')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeTab === 'tesoreria'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Cartera y Cobranza
              </button>
            </div>

            <button
              onClick={exportarCarteraExcel}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"
            >
              <Download className="w-4 h-4" /> Excel
            </button>
            <button
              onClick={cargarDatos}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-32 rounded-2xl bg-slate-200 dark:bg-slate-900" />
            ))}
          </div>
        ) : data ? (
          <>
            {/* 6 KPIs Ejecutivos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4 mb-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                  <span>TOTAL PACTADO</span>
                  <Coins className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="text-xl font-extrabold">{fmtS(data.kpis.totalPactado)}</div>
                <div className="text-[11px] text-slate-500 mt-1">{data.kpis.totalEstudiantes} alumnos en cartera</div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/50 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-2">
                  <span>RECAUDADO REAL</span>
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{fmtS(data.kpis.totalRecaudado)}</div>
                <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full mt-2 overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, data.kpis.tasaCobranza)}%` }} />
                </div>
                <div className="text-[11px] text-slate-500 mt-1">{data.kpis.tasaCobranza}% cobrado del total</div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-amber-600 dark:text-amber-400 mb-2">
                  <span>POR COBRAR</span>
                  <Clock className="w-4 h-4" />
                </div>
                <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400">{fmtS(data.kpis.totalPorCobrar)}</div>
                <div className="text-[11px] text-slate-500 mt-1">{data.kpis.alumnosConDeuda} alumnos con saldo</div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-rose-600 dark:text-rose-400 mb-2">
                  <span>CARTERA VENCIDA</span>
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="text-xl font-extrabold text-rose-600 dark:text-rose-400">{fmtS(data.kpis.carteraVencida)}</div>
                <div className="text-[11px] text-rose-500/80 mt-1">{data.kpis.alumnosEnMora} en mora ({data.kpis.tasaMorosidad}%)</div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/50 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-sky-600 dark:text-sky-400 mb-2">
                  <span>POR VENCER (30D)</span>
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="text-xl font-extrabold text-sky-600 dark:text-sky-400">{fmtS(data.kpis.porVencer30d)}</div>
                <div className="text-[11px] text-slate-500 mt-1">{data.cobrosProximos.length} cuotas próximas</div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                  <span>SALUD CARTERA</span>
                  <Users className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="text-xl font-extrabold">{data.kpis.alumnosAlDia} al día</div>
                <div className="text-[11px] text-slate-500 mt-1">{data.kpis.alumnosBloqueados} bloqueados</div>
              </div>
            </div>

            {activeTab === 'analitica' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
                {/* Flujo de Caja Mensual */}
                <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-base font-bold flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-indigo-500" /> Flujo de Ingresos Reales por Mes
                      </h2>
                      <p className="text-xs text-slate-500">Basado en recibos y fechas registradas en detalle_financiero</p>
                    </div>
                  </div>
                  {data.flujoMensual.length === 0 ? (
                    <p className="text-xs text-slate-500 py-10 text-center">Sin datos de recibos fechados.</p>
                  ) : (
                    <div className="flex items-end gap-3 h-52 pt-6">
                      {data.flujoMensual.map((m) => {
                        const pct = Math.max(8, Math.round((m.recaudado / maxFlujo) * 100));
                        return (
                          <div key={m.mes} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 opacity-85 group-hover:opacity-100">
                              S/ {Math.round(m.recaudado).toLocaleString('es-PE')}
                            </span>
                            <div className="w-full max-w-[46px] bg-slate-100 dark:bg-slate-800 rounded-t-lg h-36 flex items-end overflow-hidden">
                              <div
                                className="w-full bg-gradient-to-t from-indigo-600 to-emerald-500 rounded-t-lg transition-all duration-500"
                                style={{ height: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-semibold text-slate-500">{m.mes}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Cartera por Paquete */}
                <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                  <h2 className="text-base font-bold mb-1">Recaudación vs Deuda por Paquete</h2>
                  <p className="text-xs text-slate-500 mb-4">Desglose comercial real de tu cartera</p>
                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {data.porPaquete.map((pk) => {
                      const pagW = Math.round((pk.recaudado / maxPaqPactado) * 100);
                      const deuW = Math.round((pk.deuda / maxPaqPactado) * 100);
                      return (
                        <div key={pk.paquete}>
                          <div className="flex justify-between text-xs font-semibold mb-1">
                            <span>{pk.paquete} <span className="text-slate-400 font-normal">({pk.alumnos})</span></span>
                            <span>
                              <span className="text-emerald-600 dark:text-emerald-400">{fmtS(pk.recaudado)}</span>
                              {pk.deuda > 0 && <span className="text-amber-500 ml-1.5">/ {fmtS(pk.deuda)}</span>}
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                            <div className="bg-emerald-500 h-full" style={{ width: `${pagW}%` }} />
                            <div className="bg-amber-500 h-full" style={{ width: `${deuW}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Próximos Cobros 30 días */}
                <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="text-base font-bold">Proyección de Cobros (Próximos 30 días)</h2>
                      <p className="text-xs text-slate-500">Cuotas próximas a vencer para cobranza preventiva</p>
                    </div>
                    <Link href="/admin/alumnos-riesgo" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 hover:underline">
                      Ver Riesgo <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                  <div className="overflow-x-auto max-h-64 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2">Vence</th>
                          <th className="py-2">Alumno</th>
                          <th className="py-2">Paquete</th>
                          <th className="py-2 text-right">Cuota Est.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {data.cobrosProximos.length === 0 ? (
                          <tr><td colSpan={4} className="py-6 text-center text-slate-400">No hay cuotas por vencer en los próximos 30 días.</td></tr>
                        ) : (
                          data.cobrosProximos.map((c, i) => (
                            <tr key={`${c.dni}-${i}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="py-2 font-mono text-sky-600 dark:text-sky-400 font-semibold">{c.fecha}</td>
                              <td className="py-2">
                                <div className="font-semibold">{c.nombre}</div>
                                <div className="text-[10px] text-slate-400">{c.dni} {c.telefono ? `· ${c.telefono}` : ''}</div>
                              </td>
                              <td className="py-2"><span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">{c.paquete}</span></td>
                              <td className="py-2 text-right font-bold">{fmtS(c.monto)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Top Diplomados por Ingresos */}
                <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="text-base font-bold">Top Diplomados por Cartera</h2>
                      <p className="text-xs text-slate-500">Recaudado vs pendiente por programa</p>
                    </div>
                    <Link href="/admin/resultados" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 hover:underline">
                      Académico <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {data.porDiplomado.map((d) => (
                      <div key={d.titulo} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{d.titulo}</div>
                          <div className="text-[11px] text-slate-500">{d.alumnos} alumnos</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{fmtS(d.recaudado)}</div>
                          <div className="text-[10px] text-amber-500">Deuda: {fmtS(d.deuda)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tabla Maestra de Cartera y Seguimiento */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base font-bold">Cartera Detallada y Seguimiento ({carteraFiltrada.length})</h2>
                  <p className="text-xs text-slate-500">
                    Filtrado — Pactado: <b>{fmtS(resumenFiltrado.pactado)}</b> · Pagado: <b className="text-emerald-500">{fmtS(resumenFiltrado.pagado)}</b> · Deuda: <b className="text-amber-500">{fmtS(resumenFiltrado.deuda)}</b>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                    <input
                      value={busqueda}
                      onChange={(e) => setBusqueda(e.target.value)}
                      placeholder="Buscar DNI, nombre..."
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                  <select
                    value={filtroPaquete}
                    onChange={(e) => setFiltroPaquete(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="todos">Todos los paquetes</option>
                    {paquetesDisponibles.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                  <select
                    value={filtroEstado}
                    onChange={(e) => setFiltroEstado(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="todos">Todos los estados</option>
                    <option value="Completado">Completado</option>
                    <option value="Al día">Al día</option>
                    <option value="Vencido">Vencido / Mora</option>
                  </select>
                  <select
                    value={filtroDiplomado}
                    onChange={(e) => setFiltroDiplomado(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs max-w-[200px]"
                  >
                    <option value="todos">Todos los diplomados</option>
                    {diplomadosDisponibles.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 z-10">
                    <tr>
                      <th className="p-2.5 rounded-tl-lg">DNI / Estudiante</th>
                      <th className="p-2.5">Paquete / Diplomado</th>
                      <th className="p-2.5 text-center">Cuotas</th>
                      <th className="p-2.5 text-right">Pactado</th>
                      <th className="p-2.5 text-right">Pagado</th>
                      <th className="p-2.5 text-right">Deuda</th>
                      <th className="p-2.5 text-center">Académico</th>
                      <th className="p-2.5">Estado / Seguimiento</th>
                      <th className="p-2.5 rounded-tr-lg text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {carteraFiltrada.slice(0, 120).map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-2.5">
                          <div className="font-bold">{r.nombre || 'Sin nombre'}</div>
                          <div className="text-[11px] font-mono text-slate-400">{r.dni} {r.telefono ? `· ${r.telefono}` : ''}</div>
                        </td>
                        <td className="p-2.5 max-w-[230px]">
                          <span className="inline-block px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-[10px] mb-0.5">
                            {r.paquete}
                          </span>
                          <div className="text-[11px] text-slate-500 truncate" title={r.diplomado}>{r.diplomado}</div>
                        </td>
                        <td className="p-2.5 text-center font-mono font-semibold">{r.cuotas}</td>
                        <td className="p-2.5 text-right font-semibold">{fmtS(r.pactado)}</td>
                        <td className="p-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">{fmtS(r.pagado)}</td>
                        <td className="p-2.5 text-right font-bold text-amber-600 dark:text-amber-400">{fmtS(r.deuda)}</td>
                        <td className="p-2.5 text-center">
                          <div className="font-bold">{r.avance}%</div>
                          <div className="text-[10px] text-slate-400">
                            {r.promedioNota !== null ? `Prom: ${r.promedioNota}` : 'Sin notas'}
                          </div>
                        </td>
                        <td className="p-2.5 max-w-[200px]">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.estadoFinanciero === 'Completado'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                : r.estadoFinanciero === 'Vencido'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                : 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                            }`}
                          >
                            {r.estadoFinanciero} {r.diasAtraso > 0 ? `(${r.diasAtraso}d)` : ''}
                          </span>
                          {r.seguimiento && (
                            <div className="text-[10px] text-slate-400 truncate mt-0.5" title={r.seguimiento.observacion}>
                              [{r.seguimiento.tipo}] {r.seguimiento.observacion}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-right">
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => setSegTarget(r)}
                              title="Registrar seguimiento"
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white transition cursor-pointer"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                            </button>
                            <Link
                              href={`/admin/estudiantes?buscar=${r.dni}`}
                              title="Ver en Estudiantes / Ficha 360°"
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white transition"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : null}

        {/* Modal de Seguimiento Rápido */}
        {segTarget && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={guardarSeguimiento} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base">Registrar Seguimiento</h3>
                  <p className="text-xs text-slate-500">{segTarget.nombre} · DNI {segTarget.dni}</p>
                </div>
                <button type="button" onClick={() => setSegTarget(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold block mb-1">Área</label>
                  <select value={segTipo} onChange={(e) => setSegTipo(e.target.value as any)} className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2 text-xs">
                    <option value="Cobranza">Cobranza</option>
                    <option value="Académico">Académico</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">Situación</label>
                  <select value={segSituacion} onChange={(e) => setSegSituacion(e.target.value)} className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2 text-xs">
                    <option value="ACTIVO">ACTIVO</option>
                    <option value="COMPROMISO">COMPROMISO DE PAGO</option>
                    <option value="RESERVA">RESERVA</option>
                    <option value="RETIRADO">RETIRADO</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">Fecha compromiso de pago (opcional)</label>
                <input type="date" value={segCompromiso} onChange={(e) => setSegCompromiso(e.target.value)} className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2 text-xs" />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">Observación / Resultado de llamada</label>
                <textarea
                  required
                  rows={3}
                  value={segObs}
                  onChange={(e) => setSegObs(e.target.value)}
                  placeholder="Ej: Contestó llamada, promete cancelar cuota pendiente el viernes..."
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSegTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">Cancelar</button>
                <button type="submit" disabled={guardandoSeg} className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer">
                  {guardandoSeg ? 'Guardando...' : 'Guardar Gestión'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
