'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  GraduationCap,
  LayoutTemplate,
  Loader2,
  UserCheck,
  X,
} from 'lucide-react';
import { formatearHorasModulo } from '@/lib/utils/certificateUtils';
import { esCursoTaller } from '@/lib/utils/profileParser';
import configuracionExamenesJson from '@/lib/data/configuracion_examenes.json';

export type TipoCertificadoManual = 'DIPLOMA' | 'MODULAR' | 'CURSO' | 'TALLER' | 'CIP' | 'MIAMI';

const OPCION_TODOS_MODULOS = '__TODOS_MODULOS__';

interface HabilitarCertificadoModalProps {
  abierto: boolean;
  onClose: () => void;
  /** Cuando se abre desde Ficha 360, fija al estudiante y filtra programas a su matrícula */
  estudianteFijo?: any;
  /** Certificados ya emitidos (o en trámite) del estudiante para evitar duplicados */
  certificacionesExistentes?: any[];
  /** Opcional: catálogos ya cargados */
  catalogoDiplomados?: any[];
  catalogoCursos?: any[];
  catalogoTalleres?: any[];
  modelosCertificados?: any[];
  onEmitido?: (certificados: any[], message?: string) => void;
}

function normalizarHorasAcademicas(valor: unknown): string {
  const texto = String(valor ?? '').trim();
  if (!texto) return '';
  if (/horas/i.test(texto)) return texto;
  const numero = texto.match(/\d+(?:[.,]\d+)?/)?.[0];
  return numero ? `${numero} horas académicas` : texto;
}

function formatearHorasDiploma(diploma: any): string {
  const horas = normalizarHorasAcademicas(diploma?.horas || diploma?.duracion || 325);
  return `${horas} y ${Number(diploma?.creditos || 13)} créditos académicos`;
}

function normStr(v: unknown): string {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(?:diplomado|programa|curso|taller)\s+(?:de\s+alta\s+especializacion\s+)?(?:en|de)\s+/i, '')
    .replace(/^(?:diplomado|programa|curso|taller)\s+/i, '')
    .trim();
}

function obtenerNotaMinimaExamen(codigoProg?: string, moduloNombre?: string): number {
  const codNorm = String(codigoProg || '').trim().toUpperCase();
  const modNorm = normStr(moduloNombre);
  const items = Object.values(configuracionExamenesJson as Record<string, any>);
  const match =
    (codNorm && modNorm
      ? items.find(
          (i: any) =>
            String(i.codigo_programa || '').toUpperCase() === codNorm &&
            normStr(i.modulo) === modNorm
        )
      : null) ||
    (codNorm ? items.find((i: any) => String(i.codigo_programa || '').toUpperCase() === codNorm) : null);
  return Number(match?.nota_minima ?? 12);
}

function sonEquivalentes(a: unknown, b: unknown): boolean {
  const na = normStr(a);
  const nb = normStr(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

export function HabilitarCertificadoModal({
  abierto,
  onClose,
  estudianteFijo,
  certificacionesExistentes = [],
  catalogoDiplomados: propDiplomados,
  catalogoCursos: propCursos,
  catalogoTalleres: propTalleres,
  modelosCertificados: propModelos,
  onEmitido,
}: HabilitarCertificadoModalProps) {
  const [catDiplomados, setCatDiplomados] = useState<any[]>(propDiplomados || []);
  const [catCursos, setCatCursos] = useState<any[]>(propCursos || []);
  const [catTalleres, setCatTalleres] = useState<any[]>(propTalleres || []);
  const [modelos, setModelos] = useState<any[]>(propModelos || []);
  const [cargandoRecursos, setCargandoRecursos] = useState(false);

  const [nombreInput, setNombreInput] = useState('');
  const [tipoDoc, setTipoDoc] = useState('DNI');
  const [dniInput, setDniInput] = useState('');

  const [tipo, setTipo] = useState<TipoCertificadoManual>('DIPLOMA');
  const [programa, setPrograma] = useState('');
  const [modulo, setModulo] = useState('');
  const [horas, setHoras] = useState('325 horas académicas y 13 créditos académicos');
  const [nota, setNota] = useState('');
  const [fecha, setFecha] = useState(() => new Date().toISOString().split('T')[0]);
  const [loteModulosConfig, setLoteModulosConfig] = useState<
    Record<string, { nota: string; fecha: string; horas: string }>
  >({});
  const [guardando, setGuardando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Cargar catálogo y modelos oficiales si no fueron provistos
  useEffect(() => {
    if (!abierto) return;
    let cancelado = false;

    const faltaCatalogo = !propDiplomados?.length || !propCursos?.length || !propTalleres?.length;
    const faltanModelos = !propModelos?.length;

    if (!faltaCatalogo && !faltanModelos) {
      setCatDiplomados(propDiplomados || []);
      setCatCursos(propCursos || []);
      setCatTalleres(propTalleres || []);
      setModelos(propModelos || []);
      return;
    }

    setCargandoRecursos(true);
    Promise.allSettled([
      faltaCatalogo ? fetch('/api/admin/catalogo') : Promise.resolve(null),
      faltanModelos ? fetch('/api/admin/certificaciones/modelos') : Promise.resolve(null),
    ])
      .then(async ([resCat, resMod]) => {
        if (cancelado) return;
        if (resCat.status === 'fulfilled' && resCat.value && resCat.value.ok) {
          const dataCat = await resCat.value.json();
          setCatDiplomados(dataCat.diplomados || []);
          setCatCursos(dataCat.cursosEspecializacion || []);
          setCatTalleres(dataCat.talleres || []);
        }
        if (resMod.status === 'fulfilled' && resMod.value && resMod.value.ok) {
          const dataMod = await resMod.value.json();
          setModelos(dataMod.modelos || []);
        }
      })
      .finally(() => {
        if (!cancelado) setCargandoRecursos(false);
      });

    return () => {
      cancelado = true;
    };
  }, [abierto, propDiplomados, propCursos, propTalleres, propModelos]);

  // Programas matriculados del estudiante
  const programasEstudiante = useMemo(() => {
    if (!estudianteFijo) {
      return {
        diplomados: catDiplomados,
        cursos: catCursos,
        talleres: catTalleres,
      };
    }

    const rawDips = Array.isArray(estudianteFijo.diplomados_json) ? estudianteFijo.diplomados_json : [];
    const diplomados = rawDips.map((d: any) => {
      const titulo = d.titulo || d.nombre || '';
      const catMatch = catDiplomados.find(
        (c) => sonEquivalentes(c.titulo || c.nombre, titulo) || (d.codigo && normStr(c.codigo) === normStr(d.codigo))
      );
      return {
        ...(catMatch || {}),
        ...d,
        titulo: catMatch?.titulo || titulo,
        modulos: catMatch?.modulos?.length ? catMatch.modulos : d.modulos || [],
      };
    });

    const rawCursos = Array.isArray(estudianteFijo.cursos_json) ? estudianteFijo.cursos_json : [];
    const cursos: any[] = [];
    const talleres: any[] = [];

    rawCursos.forEach((c: any) => {
      const titulo = c.titulo || c.nombre || '';
      if (esCursoTaller(c)) {
        const catMatch = catTalleres.find((t) => sonEquivalentes(t.titulo || t.nombre, titulo));
        talleres.push({ ...(catMatch || {}), ...c, titulo: catMatch?.titulo || titulo });
      } else {
        const catMatch = catCursos.find((cu) => sonEquivalentes(cu.titulo || cu.nombre, titulo));
        cursos.push({ ...(catMatch || {}), ...c, titulo: catMatch?.titulo || titulo });
      }
    });

    return { diplomados, cursos, talleres };
  }, [estudianteFijo, catDiplomados, catCursos, catTalleres]);

  const yaTieneCertificado = (t: TipoCertificadoManual, progNombre: string, modNombre?: string) => {
    return (certificacionesExistentes || []).some((c: any) => {
      const cTipo = String(c.tipo || '').toUpperCase();
      if (t === 'CURSO' || t === 'TALLER') {
        if (cTipo !== 'CURSO' && cTipo !== 'TALLER') return false;
      } else if (cTipo !== t) {
        return false;
      }
      const progCert = c.programa || c.programa_titulo || '';
      if (!sonEquivalentes(progCert, progNombre)) return false;
      if (t === 'MODULAR' && modNombre) {
        const modCert = c.modulo || c.modulo_titulo || '';
        return sonEquivalentes(modCert, modNombre);
      }
      return true;
    });
  };

  // Lista filtrada excluyendo lo ya emitido para evitar duplicados
  const listaProgramasDisponibles = useMemo(() => {
    const base =
      tipo === 'CURSO'
        ? programasEstudiante.cursos
        : tipo === 'TALLER'
          ? programasEstudiante.talleres
          : programasEstudiante.diplomados;

    if (tipo === 'MODULAR') {
      return base
        .map((dip: any) => {
          const mods = Array.isArray(dip.modulos) ? dip.modulos : [];
          const modsPendientes = mods.filter((m: any, idx: number) => {
            const mNom = m.nombre || m.titulo || `Módulo ${String(idx + 1).padStart(2, '0')}`;
            return !yaTieneCertificado('MODULAR', dip.titulo || dip.nombre, mNom);
          });
          return { ...dip, modulosPendientes: modsPendientes };
        })
        .filter((dip: any) => dip.modulosPendientes.length > 0);
    }

    return base.filter((p: any) => !yaTieneCertificado(tipo, p.titulo || p.nombre));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, programasEstudiante, certificacionesExistentes]);

  const resolverModeloAutomatico = (t: TipoCertificadoManual, progNombre: string) => {
    const tipoEsperado = t === 'TALLER' ? 'CURSO' : t;
    const progNorm = normStr(progNombre);
    const especifico = modelos.find(
      (m) =>
        String(m.tipo).toUpperCase() === tipoEsperado &&
        m.asignacionAlcance === 'PRODUCTO_ESPECIFICO' &&
        progNorm &&
        (normStr(m.recursoAsignadoNombre).includes(progNorm) || progNorm.includes(normStr(m.recursoAsignadoNombre)))
    );
    if (especifico) return especifico;
    return (
      modelos.find((m) => String(m.tipo).toUpperCase() === tipoEsperado && m.esPredeterminado) ||
      modelos.find((m) => String(m.tipo).toUpperCase() === tipoEsperado && m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL') ||
      modelos.find((m) => String(m.tipo).toUpperCase() === tipoEsperado) ||
      modelos[0] ||
      null
    );
  };

  const inicializarLoteModulos = (progItem: any, fechaDefault: string) => {
    const modsPendientes = progItem?.modulosPendientes || progItem?.modulos || [];
    const totalMods = progItem?.modulos?.length || modsPendientes.length || 3;
    const cfg: Record<string, { nota: string; fecha: string; horas: string }> = {};
    modsPendientes.forEach((m: any, idx: number) => {
      const mNom = m.nombre || m.titulo || `Módulo ${String(idx + 1).padStart(2, '0')}`;
      const origIdx = (progItem?.modulos || []).findIndex((om: any) => (om.nombre || om.titulo) === (m.nombre || m.titulo));
      const h = normalizarHorasAcademicas(
        m?.horas || formatearHorasModulo(origIdx >= 0 ? origIdx : idx, totalMods, progItem?.horas || 325)
      );
      cfg[mNom] = { nota: '', fecha: fechaDefault, horas: h };
    });
    setLoteModulosConfig(cfg);
  };

  const aplicarValoresPrograma = (t: TipoCertificadoManual, progItem: any, modNombreOpt?: string) => {
    if (!progItem) {
      setPrograma('');
      setModulo('');
      setHoras('');
      setLoteModulosConfig({});
      return;
    }
    const progTitulo = progItem.titulo || progItem.nombre || '';
    setPrograma(progTitulo);

    if (t === 'MODULAR') {
      const modsPendientes = progItem.modulosPendientes || progItem.modulos || [];
      const totalMods = progItem.modulos?.length || modsPendientes.length || 3;
      const modSel =
        modNombreOpt ||
        modsPendientes[0]?.nombre ||
        modsPendientes[0]?.titulo ||
        'Módulo 01';
      setModulo(modSel);
      inicializarLoteModulos(progItem, fecha);

      if (modSel === OPCION_TODOS_MODULOS) {
        setHoras(`${modsPendientes.length} módulos por emitir (horas individuales)`);
      } else {
        const modObj = modsPendientes.find(
          (m: any, i: number) => (m.nombre || m.titulo || `Módulo ${String(i + 1).padStart(2, '0')}`) === modSel
        );
        const origIdx = (progItem.modulos || []).findIndex((om: any) => (om.nombre || om.titulo) === (modObj?.nombre || modObj?.titulo));
        setHoras(
          normalizarHorasAcademicas(
            modObj?.horas || formatearHorasModulo(origIdx >= 0 ? origIdx : 0, totalMods, progItem?.horas || 325)
          )
        );
      }
    } else if (t === 'CURSO' || t === 'TALLER') {
      const h = normalizarHorasAcademicas(progItem?.horas || progItem?.duracion || (t === 'TALLER' ? 20 : 40));
      const c = progItem?.creditos ? ` y ${progItem.creditos} créditos académicos` : '';
      setHoras(`${h}${c}`);
      setModulo('');
    } else {
      setHoras(formatearHorasDiploma(progItem));
      setModulo('');
    }
  };

  // Inicializar al abrir
  useEffect(() => {
    if (!abierto) return;
    setErrorMsg(null);
    const hoy = new Date().toISOString().split('T')[0];
    setFecha(hoy);
    setNota('');

    if (estudianteFijo) {
      const nom =
        estudianteFijo.nombre ||
        `${estudianteFijo.nombres || ''} ${estudianteFijo.apellidos || ''}`.trim();
      setNombreInput(nom);
      setTipoDoc(estudianteFijo.tipo_documento || 'DNI');
      setDniInput(estudianteFijo.numero_documento || '');
    }

    const primero = listaProgramasDisponibles[0] || null;
    aplicarValoresPrograma(tipo, primero);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, estudianteFijo?.numero_documento, tipo, listaProgramasDisponibles.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombreInput.trim() || !dniInput.trim() || !programa.trim()) {
      setErrorMsg('Completa el nombre, documento y programa académico.');
      return;
    }

    setGuardando(true);
    setErrorMsg(null);
    const modeloElegido = resolverModeloAutomatico(tipo, programa) || { id: 'certificado-diploma-general' };

    try {
      const progObj = listaProgramasDisponibles.find((p: any) => (p.titulo || p.nombre) === programa);

      // Emisión en lote de todos los módulos pendientes
      if (tipo === 'MODULAR' && modulo === OPCION_TODOS_MODULOS) {
        const modsPendientes = progObj?.modulosPendientes || [];
        for (const m of modsPendientes) {
          const mNom = m.nombre || m.titulo;
          const cfgMod = loteModulosConfig[mNom];
          const notaNum = Number(cfgMod?.nota);
          const notaMin = obtenerNotaMinimaExamen(progObj?.codigo, mNom);
          if (!cfgMod?.nota || Number.isNaN(notaNum) || notaNum < notaMin || notaNum > 20) {
            setErrorMsg(`La nota de "${mNom}" debe ser aprobatoria (entre ${notaMin} y 20).`);
            setGuardando(false);
            return;
          }
        }
        const emitidosNuevos: any[] = [];
        for (const m of modsPendientes) {
          const mNom = m.nombre || m.titulo;
          const cfgMod = loteModulosConfig[mNom] || { nota: '', fecha, horas: '108 horas académicas' };
          const res = await fetch('/api/admin/certificaciones', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              accion: 'EMITIR_MANUAL',
              estudiante: nombreInput.trim(),
              dni: dniInput.trim(),
              numero_documento: dniInput.trim(),
              tipo_documento: tipoDoc,
              programa: programa.trim(),
              modulo: mNom,
              tipo: 'MODULAR',
              horas: cfgMod.horas,
              nota: Number(cfgMod.nota),
              fecha: cfgMod.fecha || fecha,
              modelo_id: modeloElegido.id,
              habilitado: true,
              plantilla_snapshot: {
                ...modeloElegido,
                horas: cfgMod.horas,
              },
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            setErrorMsg(data.error || `Error emitiendo módulo ${mNom}.`);
            setGuardando(false);
            return;
          }
          if (data.certificado) emitidosNuevos.push(data.certificado);
          if (data.diplomaAutoEmitido) emitidosNuevos.push(data.diplomaAutoEmitido);
        }
        onEmitido?.(emitidosNuevos, `¡Se emitieron ${emitidosNuevos.length} certificado(s) con éxito!`);
        onClose();
        return;
      }

      // Emisión individual
      const notaNumInd = Number(nota);
      const notaMinInd = obtenerNotaMinimaExamen(progObj?.codigo, tipo === 'MODULAR' ? modulo : undefined);
      if (!nota.trim() || Number.isNaN(notaNumInd) || notaNumInd < notaMinInd || notaNumInd > 20) {
        setErrorMsg(`La nota debe ser aprobatoria (entre ${notaMinInd} y 20).`);
        setGuardando(false);
        return;
      }

      const res = await fetch('/api/admin/certificaciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'EMITIR_MANUAL',
          estudiante: nombreInput.trim(),
          dni: dniInput.trim(),
          numero_documento: dniInput.trim(),
          tipo_documento: tipoDoc,
          programa: programa.trim(),
          modulo: tipo === 'MODULAR' ? modulo.trim() : null,
          tipo,
          horas: horas.trim(),
          nota: notaNumInd,
          fecha,
          modelo_id: modeloElegido.id,
          habilitado: true,
          plantilla_snapshot: {
            ...modeloElegido,
            horas: horas.trim(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Error al emitir el certificado.');
        return;
      }
      const nuevos: any[] = [];
      if (data.certificado) nuevos.push(data.certificado);
      if (data.diplomaAutoEmitido) nuevos.push(data.diplomaAutoEmitido);
      onEmitido?.(nuevos, data.message);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error de conexión al emitir certificado.');
    } finally {
      setGuardando(false);
    }
  };

  if (!abierto) return null;

  const programaActualObj = listaProgramasDisponibles.find((p: any) => (p.titulo || p.nombre) === programa);
  const modsPendientesActual: any[] = programaActualObj?.modulosPendientes || [];
  const esEmisionLoteModulos = tipo === 'MODULAR' && modulo === OPCION_TODOS_MODULOS;
  const modeloAuto = resolverModeloAutomatico(tipo, programa);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in"
      onClick={() => !guardando && onClose()}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-indigo-500/10 via-purple-500/5 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/30">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                Habilitar certificado al estudiante
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Emite y habilita de forma inmediata el certificado oficial con código de validación QR sin requerir examen previo
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Sección 1: Datos del estudiante */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
              1. Datos del estudiante
            </label>

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Nombre completo del estudiante *
                </label>
                <input
                  type="text"
                  required
                  readOnly={Boolean(estudianteFijo)}
                  value={nombreInput}
                  onChange={(e) => setNombreInput(e.target.value)}
                  className={`w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-bold uppercase text-xs ${
                    estudianteFijo
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                      : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600'
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Tipo de documento *
                  </label>
                  <select
                    disabled={Boolean(estudianteFijo)}
                    value={tipoDoc}
                    onChange={(e) => setTipoDoc(e.target.value)}
                    className={`w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-xs ${
                      estudianteFijo
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                        : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer'
                    }`}
                  >
                    <option value="DNI">DNI</option>
                    <option value="CE">Carné de extranjería</option>
                    <option value="PASAPORTE">Pasaporte</option>
                    <option value="OTRO">Otro</option>
                  </select>
                </div>

                <div className="sm:col-span-7">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Número de documento ({tipoDoc}) *
                  </label>
                  <input
                    type="text"
                    required
                    readOnly={Boolean(estudianteFijo)}
                    value={dniInput}
                    onChange={(e) => setDniInput(e.target.value)}
                    className={`w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl tabular-nums font-bold font-mono text-xs ${
                      estudianteFijo
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                        : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600'
                    }`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Sección 2: Tipo de Certificado y Programa */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
              2. Certificación y programa académico
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Tipo de certificado
                </label>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as TipoCertificadoManual)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer"
                >
                  <option value="DIPLOMA">Diploma general</option>
                  <option value="MODULAR">Certificado modular</option>
                  <option value="CURSO">Curso</option>
                  <option value="TALLER">Taller</option>
                  <option value="CIP">Certificado CIP</option>
                  <option value="MIAMI">Certificado Miami</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Programa académico * {estudianteFijo ? '(pendientes por emitir)' : ''}
                </label>
                {listaProgramasDisponibles.length > 0 ? (
                  <select
                    value={programa}
                    onChange={(e) => {
                      const sel = listaProgramasDisponibles.find((p: any) => (p.titulo || p.nombre) === e.target.value);
                      aplicarValoresPrograma(tipo, sel);
                    }}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer truncate"
                  >
                    {listaProgramasDisponibles.map((p: any, i: number) => (
                      <option key={p.id || i} value={p.titulo || p.nombre}>
                        {p.titulo || p.nombre}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="px-3 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    {tipo === 'CURSO'
                      ? 'Sin cursos pendientes por emitir para este estudiante.'
                      : tipo === 'TALLER'
                        ? 'Sin talleres pendientes por emitir para este estudiante.'
                        : 'Todos sus diplomados matriculados ya tienen este certificado emitido.'}
                  </div>
                )}
              </div>
            </div>

            {tipo === 'MODULAR' && listaProgramasDisponibles.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[10px] font-bold text-slate-500">
                    Módulo específico *
                  </label>
                  {modsPendientesActual.length >= 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        aplicarValoresPrograma(
                          'MODULAR',
                          programaActualObj,
                          esEmisionLoteModulos
                            ? (modsPendientesActual[0]?.nombre || modsPendientesActual[0]?.titulo || 'Módulo 01')
                            : OPCION_TODOS_MODULOS
                        )
                      }
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                        esEmisionLoteModulos
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
                      }`}
                    >
                      {esEmisionLoteModulos
                        ? 'Volver a módulo individual'
                        : `Emitir todos los pendientes (${modsPendientesActual.length})`}
                    </button>
                  )}
                </div>
                <select
                  value={modulo}
                  onChange={(e) => aplicarValoresPrograma('MODULAR', programaActualObj, e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer"
                >
                  {modsPendientesActual.length >= 2 && (
                    <option value={OPCION_TODOS_MODULOS}>
                      Todos los módulos pendientes ({modsPendientesActual.length} módulos en lote)
                    </option>
                  )}
                  {modsPendientesActual.map((m: any, idx: number) => {
                    const mNom = m.nombre || m.titulo || `Módulo ${String(idx + 1).padStart(2, '0')}`;
                    return (
                      <option key={idx} value={mNom}>
                        {mNom}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {/* Sección 3: Parámetros oficiales (plantilla automática según superplantilla) */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <LayoutTemplate className="w-3.5 h-3.5 text-indigo-600" />
                3. Parámetros oficiales
              </label>
              {modeloAuto && (
                <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                  Plantilla automática: {modeloAuto.nombre}
                </span>
              )}
            </div>

            {esEmisionLoteModulos ? (
              <div className="space-y-2.5">
                {modsPendientesActual.map((m: any, idx: number) => {
                  const mNom = m.nombre || m.titulo || `Módulo ${String(idx + 1).padStart(2, '0')}`;
                  const cfgMod = loteModulosConfig[mNom] || { nota: '18', fecha, horas: '' };
                  return (
                    <div
                      key={mNom}
                      className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                    >
                      <div className="sm:col-span-6">
                        <span className="block text-[10px] font-bold text-slate-500">Módulo</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200 block truncate">{mNom}</span>
                        <span className="text-[10px] text-slate-400">{cfgMod.horas}</span>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">Nota</label>
                        <input
                          type="number"
                          min={obtenerNotaMinimaExamen(programaActualObj?.codigo, mNom)}
                          max={20}
                          required
                          placeholder="Ej. 18"
                          value={cfgMod.nota}
                          onChange={(e) =>
                            setLoteModulosConfig((prev) => ({
                              ...prev,
                              [mNom]: { ...cfgMod, nota: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-bold"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">Fecha de emisión</label>
                        <input
                          type="date"
                          min="2020-01-01"
                          max="9999-12-31"
                          required
                          value={cfgMod.fecha}
                          onChange={(e) =>
                            setLoteModulosConfig((prev) => ({
                              ...prev,
                              [mNom]: { ...cfgMod, fecha: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-medium"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Horas lectivas / académicas
                  </label>
                  <input
                    type="text"
                    value={horas}
                    readOnly
                    className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-600 dark:text-slate-300 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Calificación (nota aprobatoria)
                  </label>
                  <input
                    type="number"
                    min={obtenerNotaMinimaExamen(programaActualObj?.codigo, tipo === 'MODULAR' ? modulo : undefined)}
                    max={20}
                    required
                    placeholder="Ej. 18"
                    value={nota}
                    onChange={(e) => setNota(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Fecha de emisión
                  </label>
                  <input
                    type="date"
                    min="2020-01-01"
                    max="9999-12-31"
                    required
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>
            )}

            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-[11px] font-semibold">
                El certificado se emitirá con <strong>código QR oficial único</strong>, quedará <strong>habilitado para descarga inmediata</strong> y disponible en el validador público.
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={guardando}
              onClick={onClose}
              className="px-4 py-2.5 text-slate-600 dark:text-slate-400 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando || cargandoRecursos || listaProgramasDisponibles.length === 0}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl shadow-lg shadow-indigo-600/20 flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{esEmisionLoteModulos ? `Emitir ${modsPendientesActual.length} módulos` : 'Emitir y habilitar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
