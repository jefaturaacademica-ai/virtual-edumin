'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle, Search, Lock, Unlock, Clock, CheckCircle2,
  MessageSquarePlus, RefreshCw, Users, Coins, GraduationCap, X
} from 'lucide-react';
import AdminSidebar from '@/components/admin/admin-sidebar';
import { useTabSlug } from '@/lib/hooks/useTabSlug';

export default function AlumnosRiesgoPage({ initialTab }: { initialTab?: 'todos' | 'deuda' | 'bloqueado' }) {
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useTabSlug<'todos' | 'deuda' | 'bloqueado'>('todos', ['todos', 'deuda', 'bloqueado'] as const, 'filtro', initialTab);
  const [soloAcademico, setSoloAcademico] = useState(false);
  const [incluirPruebas, setIncluirPruebas] = useState(false);
  const [estudiantes, setEstudiantes] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  // Modal Prórroga
  const [alumnoProrroga, setAlumnoProrroga] = useState<any | null>(null);
  const [diasProrroga, setDiasProrroga] = useState('5');

  // Modal Seguimiento
  const [alumnoSeg, setAlumnoSeg] = useState<any | null>(null);
  const [segTipo, setSegTipo] = useState<'Cobranza' | 'Académico'>('Cobranza');
  const [segSituacion, setSegSituacion] = useState('ACTIVO');
  const [segCompromiso, setSegCompromiso] = useState('');
  const [segObs, setSegObs] = useState('');

  const cargar = async () => {
    setCargando(true);
    try {
      const res = await fetch(`/api/admin/alumnos-riesgo?incluirPruebas=${incluirPruebas}`);
      const json = await res.json();
      if (res.ok) setEstudiantes(json.estudiantes || []);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, [incluirPruebas]);

  const kpis = useMemo(() => {
    const enMora = estudiantes.filter((e) => e.montoVencido > 0);
    const bloqueados = estudiantes.filter((e) => e.bloqueado);
    const riesgoAcad = estudiantes.filter((e) => e.enRiesgoAcademico);
    const montoVencidoTotal = enMora.reduce((a, e) => a + (Number(e.montoVencido) || 0), 0);
    return {
      totalEnRiesgo: estudiantes.filter((e) => e.enRiesgoFinanciero || e.enRiesgoAcademico).length,
      enMora: enMora.length,
      bloqueados: bloqueados.length,
      riesgoAcad: riesgoAcad.length,
      montoVencidoTotal,
    };
  }, [estudiantes]);

  const filtrados = useMemo(() => {
    const q = busqueda.toLowerCase().trim();
    return estudiantes.filter((e) => {
      if (filtroEstado === 'deuda' && !(e.montoVencido > 0 || e.deudaTotal > 0)) return false;
      if (filtroEstado === 'bloqueado' && !e.bloqueado) return false;
      if (soloAcademico && !e.enRiesgoAcademico) return false;
      if (filtroEstado === 'todos' && !soloAcademico && !e.enRiesgoFinanciero && !e.enRiesgoAcademico && e.deudaTotal <= 0) {
        return false;
      }
      if (q) {
        const nom = `${e.nombres || ''} ${e.apellidos || ''}`.toLowerCase();
        if (!String(e.numero_documento || '').toLowerCase().includes(q) && !nom.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => (b.montoVencido || 0) - (a.montoVencido || 0));
  }, [estudiantes, busqueda, filtroEstado, soloAcademico]);

  const toggleBloqueo = async (est: any) => {
    const nuevo = !est.bloqueado;
    const res = await fetch('/api/admin/alumnos-riesgo', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: est.id, action: 'bloqueo', bloqueado: nuevo }),
    });
    if (res.ok) {
      setMensajeExito(`${est.nombres} ${nuevo ? 'bloqueado' : 'desbloqueado'} correctamente.`);
      cargar();
    }
  };

  const aplicarProrroga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alumnoProrroga) return;
    const d = new Date();
    d.setDate(d.getDate() + Math.max(1, Number(diasProrroga) || 3));
    const hasta = d.toISOString().slice(0, 10);
    const res = await fetch('/api/admin/alumnos-riesgo', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: alumnoProrroga.id, action: 'prorroga', prorroga_hasta: hasta }),
    });
    if (res.ok) {
      setMensajeExito(`Prórroga otorgada a ${alumnoProrroga.nombres} hasta ${hasta}.`);
      setAlumnoProrroga(null);
      cargar();
    }
  };

  const guardarSeguimiento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alumnoSeg || !segObs.trim()) return;
    const res = await fetch('/api/admin/alumnos-riesgo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        numero_documento: alumnoSeg.numero_documento,
        estudiante: `${alumnoSeg.nombres} ${alumnoSeg.apellidos}`.trim(),
        tipo: segTipo,
        situacion: segSituacion,
        compromiso_fecha: segCompromiso || null,
        observacion: segObs,
      }),
    });
    if (res.ok) {
      setMensajeExito(`Gestión registrada para ${alumnoSeg.nombres}.`);
      setAlumnoSeg(null);
      setSegObs('');
      setSegCompromiso('');
      cargar();
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <AdminSidebar />
      <main className="flex-1 min-w-0 p-5 md:p-8 overflow-y-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-500 mb-1">
              <AlertTriangle className="w-4 h-4" /> Retención & Cobranza Preventiva
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold">Alumnos en Riesgo (Deserción & Mora)</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Detecta cuotas vencidas e inactividad académica, otorga prórrogas y registra llamadas o compromisos de pago.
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

        {mensajeExito && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex justify-between items-center">
            <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> {mensajeExito}</span>
            <button onClick={() => setMensajeExito(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-4">
            <div className="text-xs font-bold text-rose-500 flex items-center justify-between">MONTO VENCIDO <Coins className="w-4 h-4" /></div>
            <div className="text-2xl font-extrabold mt-1 text-rose-600 dark:text-rose-400">
              S/ {kpis.montoVencidoTotal.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-slate-500">{kpis.enMora} alumnos con cuotas vencidas</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-bold text-amber-500 flex items-center justify-between">EN RIESGO TOTAL <Users className="w-4 h-4" /></div>
            <div className="text-2xl font-extrabold mt-1">{kpis.totalEnRiesgo}</div>
            <div className="text-[11px] text-slate-500">Financiero o académico</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-bold text-indigo-500 flex items-center justify-between">SIN AVANCE (0%) <GraduationCap className="w-4 h-4" /></div>
            <div className="text-2xl font-extrabold mt-1">{kpis.riesgoAcad}</div>
            <div className="text-[11px] text-slate-500">Sin avance ni notas registradas</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-500 flex items-center justify-between">BLOQUEADOS <Lock className="w-4 h-4" /></div>
            <div className="text-2xl font-extrabold mt-1">{kpis.bloqueados}</div>
            <div className="text-[11px] text-slate-500">Acceso restringido al campus</div>
          </div>
        </div>

        {/* Filtros */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              ['todos', 'Todos en Riesgo / Saldo'],
              ['deuda', 'Con Deuda / Mora'],
              ['bloqueado', 'Bloqueados'],
            ].map(([val, lbl]) => (
              <button
                key={val}
                onClick={() => setFiltroEstado(val as any)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                  filtroEstado === val ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
            <button
              onClick={() => setSoloAcademico(!soloAcademico)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                soloAcademico ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              Solo Riesgo Académico (0%)
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar DNI o nombre..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none"
            />
          </div>
        </div>

        {/* Tabla */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 z-10">
                <tr>
                  <th className="p-3">Estudiante</th>
                  <th className="p-3 text-right">Vencido</th>
                  <th className="p-3 text-right">Deuda Total</th>
                  <th className="p-3 text-center">Avance / Notas</th>
                  <th className="p-3">Último Seguimiento / Prórroga</th>
                  <th className="p-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtrados.slice(0, 120).map((est) => (
                  <tr key={est.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-3">
                      <div className="font-bold">{est.nombres} {est.apellidos}</div>
                      <div className="text-[11px] font-mono text-slate-400">{est.numero_documento} {est.telefono ? `· ${est.telefono}` : ''}</div>
                    </td>
                    <td className="p-3 text-right">
                      {est.montoVencido > 0 ? (
                        <div>
                          <span className="font-bold text-rose-600 dark:text-rose-400">S/ {est.montoVencido.toFixed(2)}</span>
                          <div className="text-[10px] text-rose-500">{est.diasAtraso} días atraso</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">S/ 0.00</span>
                      )}
                    </td>
                    <td className="p-3 text-right font-semibold">S/ {(est.deudaTotal || 0).toFixed(2)}</td>
                    <td className="p-3 text-center">
                      <span className={`font-bold ${est.avanceAcademico === 0 ? 'text-amber-500' : 'text-emerald-500'}`}>
                        {est.avanceAcademico}%
                      </span>
                      <div className="text-[10px] text-slate-400">{est.notasRegistradas} notas</div>
                    </td>
                    <td className="p-3 max-w-[240px]">
                      {est.prorroga_hasta && (
                        <div className="text-[10px] text-sky-500 font-bold">Prórroga hasta: {est.prorroga_hasta}</div>
                      )}
                      {est.ultimaGestion ? (
                        <div className="text-[11px] text-slate-500 truncate" title={est.ultimaGestion.observacion}>
                          <b className="text-indigo-500">[{est.ultimaGestion.tipo}]</b> {est.ultimaGestion.observacion}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Sin gestiones</span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => setAlumnoSeg(est)}
                          title="Registrar llamada / seguimiento"
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 font-bold hover:bg-indigo-600 hover:text-white transition cursor-pointer flex items-center gap-1"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" /> Gestión
                        </button>
                        <button
                          onClick={() => setAlumnoProrroga(est)}
                          title="Otorgar prórroga temporal"
                          className="px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-300 font-bold hover:bg-sky-600 hover:text-white transition cursor-pointer flex items-center gap-1"
                        >
                          <Clock className="w-3.5 h-3.5" /> Prórroga
                        </button>
                        <button
                          onClick={() => toggleBloqueo(est)}
                          className={`px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1 ${
                            est.bloqueado
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 hover:bg-rose-600 hover:text-white'
                          }`}
                        >
                          {est.bloqueado ? <><Unlock className="w-3.5 h-3.5" /> Desbloquear</> : <><Lock className="w-3.5 h-3.5" /> Bloquear</>}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal Prórroga */}
        {alumnoProrroga && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form onSubmit={aplicarProrroga} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-sm p-6 space-y-4">
              <h3 className="font-bold text-base">Otorgar Prórroga Temporal</h3>
              <p className="text-xs text-slate-500">{alumnoProrroga.nombres} {alumnoProrroga.apellidos} ({alumnoProrroga.numero_documento})</p>
              <div>
                <label className="text-xs font-bold block mb-1">Días de prórroga</label>
                <input type="number" min="1" max="30" value={diasProrroga} onChange={(e) => setDiasProrroga(e.target.value)} className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAlumnoProrroga(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-600 text-white cursor-pointer">Aplicar Prórroga</button>
              </div>
            </form>
          </div>
        )}

        {/* Modal Seguimiento */}
        {alumnoSeg && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form onSubmit={guardarSeguimiento} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-4">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-base">Bitácora de Seguimiento</h3>
                  <p className="text-xs text-slate-500">{alumnoSeg.nombres} {alumnoSeg.apellidos}</p>
                </div>
                <button type="button" onClick={() => setAlumnoSeg(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              {alumnoSeg.gestiones?.length > 0 && (
                <div className="max-h-28 overflow-y-auto space-y-1.5 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl text-[11px]">
                  {alumnoSeg.gestiones.slice(0, 5).map((g: any, i: number) => (
                    <div key={i}><b className="text-indigo-500">{String(g.fecha).slice(0, 10)} [{g.tipo}]:</b> {g.observacion}</div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <select value={segTipo} onChange={(e) => setSegTipo(e.target.value as any)} className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2 text-xs">
                  <option value="Cobranza">Cobranza</option>
                  <option value="Académico">Académico</option>
                </select>
                <select value={segSituacion} onChange={(e) => setSegSituacion(e.target.value)} className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2 text-xs">
                  <option value="ACTIVO">ACTIVO</option>
                  <option value="COMPROMISO">COMPROMISO</option>
                  <option value="RESERVA">RESERVA</option>
                  <option value="RETIRADO">RETIRADO</option>
                </select>
              </div>
              <input type="date" value={segCompromiso} onChange={(e) => setSegCompromiso(e.target.value)} className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2 text-xs" />
              <textarea required rows={3} value={segObs} onChange={(e) => setSegObs(e.target.value)} placeholder="Resultado de llamada o seguimiento..." className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2.5 text-xs" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAlumnoSeg(null)} className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 cursor-pointer">Cerrar</button>
                <button type="submit" className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white cursor-pointer">Guardar</button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
