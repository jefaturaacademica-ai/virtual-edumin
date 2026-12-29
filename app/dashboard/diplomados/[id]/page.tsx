'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { limpiarSufijoSlug } from '@/lib/utils/slugCatalogo';
import EncuestaModal from '@/components/dashboard/EncuestaModal';
import type { EncuestaModelo } from '@/lib/types/encuestas';
import { 
  CheckCircle2, 
  Circle,
  BookOpen,
  FileText, 
  ChevronLeft, 
  ChevronRight, 
  ChevronDown,
  Folder,
  ArrowLeft, 
  Download, 
  Video, 
  Headphones, 
  Sparkles, 
  Eye, 
  Award,
  Check,
  Loader2,
  Table,
  ExternalLink,
  Network,
  Clapperboard,
  PanelRightClose,
  PanelRightOpen,
  AlertCircle,
  X
} from 'lucide-react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { getDiplomadoBySlug } from '@/lib/data/diplomadosData';
import { getDriveVideoForClass } from '@/lib/data/driveVideos';
import { useTheme } from '@/context/theme-context';
import { useInvitado } from '@/context/invitado-context';
import { esCookieInvitadoActiva } from '@/lib/invitado/sessionStore';
import { useProfile } from '@/context/profile-context';
import { DashboardLoader } from '@/components/dashboard/dashboard-loader';
import { parseDiplomadosFromProfile, formatearCodigoModulo } from '@/lib/utils/profileParser';
import { getClientCachedData, fetchWithClientCache, invalidateClientCache } from '@/lib/utils/clientCache';
import { PreguntaExamenEstudiante, DetalleCalificacionPregunta } from '@/lib/types/examenes';
import {
  guardarEstadoExamenActivo,
  actualizarRespuestasExamenActivo,
  leerEstadoExamenActivo,
  limpiarEstadoExamenActivo,
  listarExamenesActivosPorPrograma,
  calcularSegundosRestantes,
} from '@/lib/utils/examenPersistencia';
import {
  ExamenBarraSuperior,
  ExamenIndicacionesPanel,
  ExamenResultadoYRetroalimentacion,
  ConfigExamenEstudiante
} from '@/components/dashboard/examen-estudiante-ui';
import { formatearTextoCientifico } from '@/lib/utils/textoCientifico';
import { parsearResumenTexto, ResumenData } from '@/lib/utils/resumenParser';
import resumenesCacheJson from '@/lib/data/resumenes_clases_cache.json';
import { 
  obtenerRecursosConLinks, 
  convertirFilasAListaModulos, 
  LeccionRow 
} from '@/lib/data/diplomadosLeccionesService';

export interface RecursoItem {
  id: string;
  tipo: 'pdf' | 'video' | 'audio' | 'interactivo' | 'mapamental' | 'excel' | 'material';
  titulo: string;
  descripcion: string;
  archivo?: string;
  url?: string;
  duracion?: string;
}

export interface ParteClase {
  id: string;
  numero: number;
  titulo: string;
  subtitulo: string;
  duracion: string;
  videoUrl: string;
  completada: boolean;
  resumen?: ResumenData | null;
  recursos: RecursoItem[];
}

export interface ClaseCompleta {
  id: string;
  numeroClase: number;
  tituloClase: string;
  moduloCodigo: string;
  moduloTitulo: string;
  completada: boolean;
  partes: ParteClase[];
}

export default function ReproductorClasesPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const diplomadoId = params.id as string;
  const moduloQuery = searchParams.get('modulo');

  const { esOscuro } = useTheme();
  const { esInvitado, config: invitadoConfig, mostrarAvisoBloqueado } = useInvitado();
  const { nombres, apellidos } = useProfile();

  // Estados de datos de Supabase
  const [loading, setLoading] = useState(true);
  const [completadosMap, setCompletadosMap] = useState<Record<string, boolean>>({});
  const [encuestaModuloModal, setEncuestaModuloModal] = useState<{
    modelo: EncuestaModelo;
    tipoPrograma: 'MODULO' | 'DIPLOMADO';
    moduloTitulo?: string;
  } | null>(null);
  const encuestaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const programarEncuestaModulo = useCallback(
    (modelo: EncuestaModelo, moduloTitulo?: string, tipoPrograma: 'MODULO' | 'DIPLOMADO' = 'MODULO') => {
      if (encuestaTimerRef.current) clearTimeout(encuestaTimerRef.current);
      encuestaTimerRef.current = setTimeout(() => {
        setEncuestaModuloModal({ modelo, tipoPrograma, moduloTitulo });
      }, 8000);
    },
    []
  );
  useEffect(() => {
    return () => {
      if (encuestaTimerRef.current) clearTimeout(encuestaTimerRef.current);
    };
  }, []);
  const [catalogoMateriales, setCatalogoMateriales] = useState<any>(null);
  const [leccionesTabla, setLeccionesTabla] = useState<LeccionRow[]>([]);
  const [recursoUrlActivo, setRecursoUrlActivo] = useState<string>('');
  const [guardandoAvance, setGuardandoAvance] = useState(false);
  const [temasAbiertosMap, setTemasAbiertosMap] = useState<Record<string, boolean>>({});
  const [dniAlumno, setDniAlumno] = useState<string>('71234567');
  const [modoCine, setModoCine] = useState(false);
  const [temarioMovilAbierto, setTemarioMovilAbierto] = useState<boolean>(false);

  // Estados del Examen del Módulo
  const [notasModulosMap, setNotasModulosMap] = useState<Record<string, number>>({});
  const [examenActivoModal, setExamenActivoModal] = useState<{ moduloCodigo: string; moduloNombre: string; moduloIdx: number } | null>(null);
  const [pasoModalExamen, setPasoModalExamen] = useState<'indicaciones' | 'cuestionario' | 'resultado' | 'ver_intento'>('indicaciones');
  const [respuestasExamen, setRespuestasExamen] = useState<Record<number, number>>({});
  const [respuestasExamenDinamicas, setRespuestasExamenDinamicas] = useState<Record<string, number[]>>({});
  const [preguntasExamenDinamicas, setPreguntasExamenDinamicas] = useState<PreguntaExamenEstudiante[]>([]);
  const [errorCargaExamen, setErrorCargaExamen] = useState<string | null>(null);
  const [cargandoPreguntasExamen, setCargandoPreguntasExamen] = useState(false);
  const [cargandoConfigExamen, setCargandoConfigExamen] = useState(false);
  const [detallesCalificacionExamen, setDetallesCalificacionExamen] = useState<DetalleCalificacionPregunta[] | null>(null);
  const [modulosConExamenDisponibles, setModulosConExamenDisponibles] = useState<string[]>([]);
  const [disponibilidadExamenesCargada, setDisponibilidadExamenesCargada] = useState(false);
  const [tiempoRestanteSegundos, setTiempoRestanteSegundos] = useState<number>(30 * 60);
  const [configExamenActivo, setConfigExamenActivo] = useState<ConfigExamenEstudiante | null>(null);
  const [respuestasPorModulo, setRespuestasPorModulo] = useState<Record<string, Record<number, number>>>({});
  const [guardandoExamen, setGuardandoExamen] = useState(false);
  const [resultadoExamen, setResultadoExamen] = useState<{ nota: number; aprobado: boolean } | null>(null);
  const [tiempoRegistroExamen, setTiempoRegistroExamen] = useState<{ inicio: string | null; fin: string | null }>({
    inicio: null,
    fin: null
  });
  const [mostrarRetroalimentacion, setMostrarRetroalimentacion] = useState(false);
  const [cargandoRetroalimentacion, setCargandoRetroalimentacion] = useState(false);
  const [configsModulosMap, setConfigsModulosMap] = useState<Record<string, ConfigExamenEstudiante>>({});
  const [intentosCargados, setIntentosCargados] = useState(false);
  const accionExamenProcesadaRef = useRef(false);
  const fechaInicioExamenRef = useRef<string | null>(null);
  const respuestasExamenRef = useRef<Record<string, number[]>>({});
  const preguntasExamenRef = useRef<PreguntaExamenEstudiante[]>([]);

  useEffect(() => {
    respuestasExamenRef.current = respuestasExamenDinamicas;
  }, [respuestasExamenDinamicas]);

  useEffect(() => {
    preguntasExamenRef.current = preguntasExamenDinamicas;
  }, [preguntasExamenDinamicas]);

  const toggleTema = (temaId: string) => {
    setTemasAbiertosMap(prev => ({
      ...prev,
      [temaId]: prev[temaId] === undefined ? false : !prev[temaId]
    }));
  };

  // Resolver el código oficial de diplomado (DIP-01 .. DIP-22)
  const codigoDipActual: string = useMemo(() => {
    if (leccionesTabla && leccionesTabla[0]?.CodigoDiplomado) {
      return leccionesTabla[0].CodigoDiplomado;
    }
    const dipIdSinToken = limpiarSufijoSlug(diplomadoId);
    if (/^dip-\d+$/i.test(dipIdSinToken)) {
      const num = dipIdSinToken.replace(/[^0-9]/g, '').padStart(2, '0');
      return `DIP-${num}`;
    }
    const matched = getDiplomadoBySlug(dipIdSinToken);
    if (matched && (matched as any).numId) {
      return `DIP-${(matched as any).numId.toString().padStart(2, '0')}`;
    }
    return 'DIP-01';
  }, [leccionesTabla, diplomadoId]);

  // Cargar disponibilidad y configuraciones de exámenes para el diplomado matriculado
  useEffect(() => {
    if (!codigoDipActual) return;
    fetch(`/api/dashboard/examenes?codigoDiplomado=${encodeURIComponent(codigoDipActual)}&accion=disponibilidad`)
      .then(r => r.json())
      .then(d => {
        if (d.success && Array.isArray(d.modulosConPreguntas)) {
          setModulosConExamenDisponibles(d.modulosConPreguntas);
        }
        if (d.success && d.configsPorModulo && typeof d.configsPorModulo === 'object') {
          setConfigsModulosMap(d.configsPorModulo);
        }
      })
      .catch(err => console.warn('Error al verificar modulos con examen:', err))
      .finally(() => setDisponibilidadExamenesCargada(true));
  }, [codigoDipActual]);

  // Hidratar notas guardadas directamente desde public.notas_modulos en Supabase
  useEffect(() => {
    if (loading) return;
    if (!codigoDipActual || !dniAlumno) {
      setIntentosCargados(true);
      return;
    }
    fetch(`/api/dashboard/examenes?codigoDiplomado=${encodeURIComponent(codigoDipActual)}&dni=${encodeURIComponent(dniAlumno)}&accion=mis_intentos`)
      .then(r => r.json())
      .then(d => {
        if (d.success && Array.isArray(d.intentos) && d.intentos.length > 0) {
          const modulosManualesAprobados: string[] = [];
          setNotasModulosMap(prev => {
            const next = { ...prev };
            d.intentos.forEach((it: any) => {
              const notaNum = Number(it.nota ?? 0);
              const modNum = Number(it.modulo_numero || 0);
              const modKey = modNum > 0 ? `MÓDULO ${modNum.toString().padStart(2, '0')}` : '';
              if (modKey && next[modKey] === undefined) {
                next[modKey] = notaNum;
              }
              if (it.modulo_nombre && next[it.modulo_nombre] === undefined) {
                next[it.modulo_nombre] = notaNum;
              }
              const aprobado = notaNum >= 12 || String(it.estado || '').toUpperCase() === 'APROBADO';
              const det = it.detalles_examen;
              const esManual = !det || (Array.isArray(det) && det.length === 0) || (typeof det === 'object' && Object.keys(det).length === 0);
              if (aprobado && esManual && modKey) {
                modulosManualesAprobados.push(modKey);
              }
            });
            return next;
          });
          if (modulosManualesAprobados.length > 0) {
            setCompletadosMap(prev => {
              let changed = false;
              const next = { ...prev };
              modulosManualesAprobados.forEach((k) => {
                if (!next[k]) {
                  next[k] = true;
                  changed = true;
                }
              });
              return changed ? next : prev;
            });
          }
        }
      })
      .catch(err => console.warn('Error al cargar intentos previos del diplomado:', err))
      .finally(() => setIntentosCargados(true));
  }, [loading, codigoDipActual, dniAlumno]);

  const esModuloConExamenDisponible = useCallback((modCodigo: string) => {
    if (!modulosConExamenDisponibles || modulosConExamenDisponibles.length === 0) {
      return false;
    }
    const norm = modCodigo.toLowerCase().replace('ó', 'o');
    return modulosConExamenDisponibles.some(m => m.toLowerCase().replace('ó', 'o').includes(norm));
  }, [modulosConExamenDisponibles]);

  const examenPersistidoRevisadoRef = useRef(false);
  const reemisionModulosRevisadaRef = useRef(false);

  // Sincronizar ?modulo=...&accion=examen en la URL al abrir o cerrar el examen del módulo
  useEffect(() => {
    if (typeof window === 'undefined' || loading) return;
    const url = new URL(window.location.href);
    if (examenActivoModal) {
      if (examenActivoModal.moduloCodigo) {
        url.searchParams.set('modulo', examenActivoModal.moduloCodigo);
      }
      url.searchParams.set('accion', 'examen');
    } else if (url.searchParams.get('accion') === 'examen') {
      url.searchParams.delete('accion');
    }
    window.history.replaceState(null, '', url.toString());
  }, [examenActivoModal, loading]);

  // Al entrar a un diplomado/módulo con módulos ya aprobados (con examen o sin examen al 100%),
  // asegurar que sus certificados (si fueron anulados) se re-emitan automáticamente
  useEffect(() => {
    if (loading || !intentosCargados || !disponibilidadExamenesCargada || !dniAlumno || !codigoDipActual || reemisionModulosRevisadaRef.current) return;
    const entradasNotas = Object.entries(notasModulosMap).filter(([, n]) => typeof n === 'number' && n >= 12);
    const moduloSinExamenCompletado = Object.entries(completadosMap).find(([k, v]) => {
      if (!v) return false;
      const keyUp = k.toUpperCase();
      if (!keyUp.startsWith('MÓDULO') && !keyUp.startsWith('MODULO')) return false;
      const cfg = configsModulosMap[k] || configsModulosMap[keyUp];
      return cfg?.aplica_examen === false || !esModuloConExamenDisponible(k);
    });
    if (entradasNotas.length === 0 && !moduloSinExamenCompletado) return;

    reemisionModulosRevisadaRef.current = true;
    const payload = entradasNotas.length > 0
      ? {
          diplomadoSlug: diplomadoId,
          moduloId: entradasNotas[0][0],
          moduloNombre: entradasNotas[0][0],
          moduloIndex: 0,
          nota: entradasNotas[0][1],
          rendido: true,
          completado: true,
          completadosMap,
          dni: dniAlumno
        }
      : {
          diplomadoSlug: diplomadoId,
          moduloId: moduloSinExamenCompletado![0],
          moduloNombre: moduloSinExamenCompletado![0],
          moduloIndex: 0,
          completado: true,
          completadosMap,
          dni: dniAlumno
        };

    fetch('/api/dashboard/completar-leccion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(() => {
        invalidateClientCache('/api/dashboard/me');
        invalidateClientCache('/api/admin/certificaciones');
      })
      .catch(() => {
        // Silencioso
      });
  }, [loading, intentosCargados, disponibilidadExamenesCargada, dniAlumno, codigoDipActual, diplomadoId, notasModulosMap, completadosMap, configsModulosMap, esModuloConExamenDisponible]);

  // Restaurar examen activo o enviar automáticamente si expiró mientras el alumno estuvo fuera
  useEffect(() => {
    if (loading || !dniAlumno || !codigoDipActual || examenPersistidoRevisadoRef.current) return;
    examenPersistidoRevisadoRef.current = true;

    const activos = listarExamenesActivosPorPrograma(dniAlumno, codigoDipActual);
    if (activos.length === 0) return;
    const activo = activos.sort((a, b) => b.startedAtMs - a.startedAtMs)[0];

    const restantes = calcularSegundosRestantes(activo.startedAtMs, activo.durationSec);
    const modMeta = {
      moduloCodigo: activo.modulo,
      moduloNombre: activo.moduloNombre || activo.modulo,
      moduloIdx: activo.moduloIdx ?? 0,
    };

    setExamenActivoModal(modMeta);
    setPreguntasExamenDinamicas(activo.preguntas);
    preguntasExamenRef.current = activo.preguntas;
    setRespuestasExamenDinamicas(activo.respuestas || {});
    respuestasExamenRef.current = activo.respuestas || {};
    if (activo.config) setConfigExamenActivo(activo.config);
    fechaInicioExamenRef.current = activo.fechaInicioIso;
    setErrorCargaExamen(null);
    setMostrarRetroalimentacion(false);
    setCargandoPreguntasExamen(false);

    if (restantes <= 0) {
      setTiempoRestanteSegundos(0);
      setPasoModalExamen('cuestionario');
      rendirExamenModulo(modMeta);
    } else {
      setTiempoRestanteSegundos(restantes);
      setPasoModalExamen('cuestionario');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, dniAlumno, codigoDipActual]);

  // Contador de tiempo regresivo para el examen
  useEffect(() => {
    if (pasoModalExamen !== 'cuestionario' || cargandoPreguntasExamen || guardandoExamen) {
      return;
    }

    const interval = setInterval(() => {
      setTiempoRestanteSegundos(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          // Tiempo agotado: entregar y calificar automáticamente en el estado en que se encuentre
          rendirExamenModulo();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [pasoModalExamen, cargandoPreguntasExamen, guardandoExamen]);

  const formatearTiempoDisponible = (segundos: number) => {
    const m = Math.floor(segundos / 60);
    const s = segundos % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Generador de 5 preguntas objetivas por módulo
  const generarPreguntasExamenModulo = (modCodigo: string, modNombre: string) => {
    return [
      {
        id: 1,
        pregunta: `¿Cuál es el marco regulatorio y técnico fundamental abordado en ${modNombre}?`,
        opciones: [
          'Reglamentos y estándares técnicos de cumplimiento obligatorio en el sector',
          'Directivas informativas sin carácter vinculante',
          'Manuales de usuario informáticos sin impacto legal',
          'Protocolos internacionales no aplicables a la gestión nacional'
        ],
        respuestaCorrecta: 0
      },
      {
        id: 2,
        pregunta: `En la evaluación técnica de ${modNombre}, ¿qué criterio es prioritario?`,
        opciones: [
          'Desestimar los reportes de campo y priorizar la rapidez',
          'Análisis integral de riesgos y cumplimiento de estándares de calidad y seguridad',
          'Considerar únicamente los costos de inversión inicial',
          'Omitir los procedimientos de fiscalización'
        ],
        respuestaCorrecta: 1
      },
      {
        id: 3,
        pregunta: `¿Qué herramienta o procedimiento se aplica para garantizar la eficiencia operacional en ${modNombre}?`,
        opciones: [
          'Monitoreo continuo de indicadores KPI y auditoría de procesos',
          'Registro manual informal en hojas sueltas',
          'Inspecciones aleatorias sin periodicidad ni formato',
          'Estimaciones empíricas sin sustento técnico'
        ],
        respuestaCorrecta: 0
      },
      {
        id: 4,
        pregunta: `¿Cuál es el objetivo principal del análisis de casuística práctica en ${modNombre}?`,
        opciones: [
          'Cumplir con una formalidad documental',
          'Resolver escenarios reales mediante la aplicación directa de normativas y estándares',
          'Generar archivos administrativos de almacenamiento',
          'Evitar el uso de metodologías modernas de gestión'
        ],
        respuestaCorrecta: 1
      },
      {
        id: 5,
        pregunta: `Para lograr la aprobación del módulo en ${modNombre}, ¿cuál es la nota mínima requerida sobre 20?`,
        opciones: [
          'Nota mínima de 08 / 20',
          'Nota mínima de 10 / 20',
          'Nota mínima aprobatoria de 12 / 20',
          'Nota mínima de 18 / 20'
        ],
        respuestaCorrecta: 2
      }
    ];
  };

  const scrollExamenArriba = () => {
    const cuerpo = document.getElementById('examen-cuerpo-scroll');
    if (cuerpo) {
      cuerpo.scrollTo({ top: 0, behavior: 'smooth' });
    }
    const zona = document.getElementById('zona-reproductor-principal');
    if (zona) {
      zona.scrollTo({ top: 0, behavior: 'smooth' });
      if (zona.parentElement) {
        zona.parentElement.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const abrirModalExamen = async (modCodigo: string, modNombre: string, modIdx: number) => {
    if (esInvitado) {
      mostrarAvisoBloqueado();
      return;
    }
    if (!esModuloConExamenDisponible(modCodigo) && notasModulosMap[modCodigo] === undefined) {
      return;
    }

    setExamenActivoModal({ moduloCodigo: modCodigo, moduloNombre: modNombre, moduloIdx: modIdx });
    setPasoModalExamen('indicaciones');
    setRespuestasExamen({});
    setRespuestasExamenDinamicas({});
    setPreguntasExamenDinamicas([]);
    setResultadoExamen(null);
    setTiempoRegistroExamen({ inicio: null, fin: null });
    setDetallesCalificacionExamen(null);
    setMostrarRetroalimentacion(false);
    setConfigExamenActivo(null);
    fechaInicioExamenRef.current = null;
    setTiempoRestanteSegundos(30 * 60);
    scrollExamenArriba();

    // Cargar configuración oficial y verificar si ya agotó intentos en notas_modulos
    try {
      setCargandoConfigExamen(true);
      const res = await fetch(
        `/api/dashboard/examenes?codigoDiplomado=${encodeURIComponent(codigoDipActual)}&modulo=${encodeURIComponent(modCodigo)}&dni=${encodeURIComponent(dniAlumno || '71234567')}&accion=ver_intento`
      );
      const data = await res.json();
      if (data.config) {
        setConfigExamenActivo(data.config);
        const minutos = data.config.tiempo_minutos || 30;
        setTiempoRestanteSegundos(minutos * 60);
      }
      const permitidos = data.intentosPermitidos ?? data.config?.intentos_permitidos ?? 1;
      const realizados = data.intentosRealizados ?? (data.intento ? 1 : 0);
      if (data.intento && realizados >= permitidos) {
        const notaGuardada = Number(data.intento.nota ?? 0);
        setNotasModulosMap(prev => ({ ...prev, [modCodigo]: notaGuardada }));
        setDetallesCalificacionExamen(data.intento.detalles_examen || null);
        setTiempoRegistroExamen({
          inicio: data.intento.fecha_inicio || null,
          fin: data.intento.fecha_fin || data.intento.updated_at || null
        });
        setResultadoExamen({
          nota: notaGuardada,
          aprobado: notaGuardada >= (data.config?.nota_minima ?? 12)
        });
        setMostrarRetroalimentacion(false);
        setPasoModalExamen('ver_intento');
      }
    } catch (err) {
      console.error('Error al cargar configuración de examen:', err);
    } finally {
      setCargandoConfigExamen(false);
    }
  };

  // Iniciar cuestionario: mantiene la barra superior y carga las preguntas en la segunda parte
  const comenzarExamenModulo = async () => {
    if (!examenActivoModal) return;
    const modCodigo = examenActivoModal.moduloCodigo;
    const dniActual = dniAlumno || '71234567';
    setPasoModalExamen('cuestionario');
    setErrorCargaExamen(null);
    setMostrarRetroalimentacion(false);
    scrollExamenArriba();

    const persistido = leerEstadoExamenActivo(dniActual, codigoDipActual, modCodigo);
    if (persistido && persistido.preguntas.length > 0) {
      const restantes = calcularSegundosRestantes(persistido.startedAtMs, persistido.durationSec);
      setPreguntasExamenDinamicas(persistido.preguntas);
      preguntasExamenRef.current = persistido.preguntas;
      setRespuestasExamenDinamicas(persistido.respuestas || {});
      respuestasExamenRef.current = persistido.respuestas || {};
      if (persistido.config) setConfigExamenActivo(persistido.config);
      fechaInicioExamenRef.current = persistido.fechaInicioIso;
      setCargandoPreguntasExamen(false);

      if (restantes <= 0) {
        setTiempoRestanteSegundos(0);
        rendirExamenModulo({
          moduloCodigo: modCodigo,
          moduloNombre: examenActivoModal.moduloNombre,
          moduloIdx: examenActivoModal.moduloIdx,
        });
      } else {
        setTiempoRestanteSegundos(restantes);
      }
      return;
    }

    setRespuestasExamenDinamicas({});
    setPreguntasExamenDinamicas([]);
    setCargandoPreguntasExamen(true);
    fechaInicioExamenRef.current = new Date().toISOString();
    setTiempoRestanteSegundos((configExamenActivo?.tiempo_minutos || 30) * 60);

    try {
      const res = await fetch(
        `/api/dashboard/examenes?codigoDiplomado=${encodeURIComponent(codigoDipActual)}&modulo=${encodeURIComponent(modCodigo)}&dni=${encodeURIComponent(dniAlumno || '71234567')}`
      );
      const data = await res.json();
      if (data.config) {
        setConfigExamenActivo(data.config);
        const minutos = data.config.tiempo_minutos || 30;
        setTiempoRestanteSegundos(minutos * 60);
      }
      if (data.intentoAgotado && data.intento) {
        const notaGuardada = Number(data.intento.nota ?? 0);
        setNotasModulosMap(prev => ({ ...prev, [modCodigo]: notaGuardada }));
        setDetallesCalificacionExamen(data.intento.detalles_examen || null);
        setTiempoRegistroExamen({
          inicio: data.intento.fecha_inicio || null,
          fin: data.intento.fecha_fin || data.intento.updated_at || null
        });
        setResultadoExamen({
          nota: notaGuardada,
          aprobado: notaGuardada >= (data.config?.nota_minima ?? configExamenActivo?.nota_minima ?? 12)
        });
        setMostrarRetroalimentacion(false);
        setPasoModalExamen('ver_intento');
        return;
      }
      if (!res.ok || !data.success) {
        setErrorCargaExamen(data?.error || 'No se pudo cargar el examen. Verifica tu sesión e intenta nuevamente.');
        setPreguntasExamenDinamicas([]);
      } else if (data.preguntas && data.preguntas.length > 0) {
        const ahoraIso = new Date().toISOString();
        fechaInicioExamenRef.current = ahoraIso;
        setPreguntasExamenDinamicas(data.preguntas);
        const duracionSeg = (data.config?.tiempo_minutos || configExamenActivo?.tiempo_minutos || 30) * 60;
        guardarEstadoExamenActivo(
          {
            startedAtMs: Date.now(),
            fechaInicioIso: ahoraIso,
            durationSec: duracionSeg,
            preguntas: data.preguntas,
            respuestas: {},
            config: data.config || configExamenActivo,
            codigoPrograma: codigoDipActual,
            modulo: modCodigo,
            moduloNombre: examenActivoModal.moduloNombre,
            moduloIdx: examenActivoModal.moduloIdx,
          },
          dniActual
        );
      } else {
        setPreguntasExamenDinamicas([]);
      }
    } catch (err) {
      console.error('Error al cargar preguntas de examen:', err);
      setErrorCargaExamen('Error de conexión al cargar el examen. Intenta nuevamente.');
      setPreguntasExamenDinamicas([]);
    } finally {
      setCargandoPreguntasExamen(false);
    }
  };

  const abrirVerIntento = async (modCodigo: string, modNombre: string, modIdx: number) => {
    setExamenActivoModal({ moduloCodigo: modCodigo, moduloNombre: modNombre, moduloIdx: modIdx });
    setPasoModalExamen('ver_intento');
    setMostrarRetroalimentacion(false);
    const nota = notasModulosMap[modCodigo] || 0;
    setResultadoExamen({ nota, aprobado: nota >= (configExamenActivo?.nota_minima ?? 12) });
    setTiempoRegistroExamen({ inicio: null, fin: null });
    setDetallesCalificacionExamen(null);
    scrollExamenArriba();

    try {
      setCargandoRetroalimentacion(true);
      const res = await fetch(`/api/dashboard/examenes?codigoDiplomado=${encodeURIComponent(codigoDipActual)}&modulo=${encodeURIComponent(modCodigo)}&dni=${encodeURIComponent(dniAlumno || '71234567')}&accion=ver_intento`);
      const data = await res.json();
      if (data.config) {
        setConfigExamenActivo(data.config);
        setResultadoExamen({ nota, aprobado: nota >= (data.config.nota_minima ?? 12) });
      }
      if (data.intento && data.intento.nota !== undefined && data.intento.nota !== null) {
        const n = Number(data.intento.nota);
        setNotasModulosMap(prev => (prev[modCodigo] === n ? prev : { ...prev, [modCodigo]: n }));
        setResultadoExamen({ nota: n, aprobado: n >= (data.config?.nota_minima ?? 12) });
      }
      if (data.intento) {
        setTiempoRegistroExamen({
          inicio: data.intento.fecha_inicio || null,
          fin: data.intento.fecha_fin || data.intento.updated_at || null
        });
      }
      if (data.success && data.intento?.detalles_examen) {
        setDetallesCalificacionExamen(data.intento.detalles_examen);
      }
    } catch (e) {
      console.warn('No se pudo recuperar intento previo de notas_modulos:', e);
    } finally {
      setCargandoRetroalimentacion(false);
    }
  };

  const rendirExamenModulo = async (overrideMod?: { moduloCodigo: string; moduloNombre: string; moduloIdx: number }) => {
    const modObjetivo = overrideMod || examenActivoModal;
    if (!modObjetivo) return;

    setGuardandoExamen(true);
    try {
      const modCodigo = modObjetivo.moduloCodigo;
      const codDip = codigoDipActual;
      const preguntasActuales = preguntasExamenRef.current;
      const respuestasActuales = respuestasExamenRef.current;
      const respuestasCompletas: Record<string, number[]> = {};
      preguntasActuales.forEach(q => {
        respuestasCompletas[q.id] = respuestasActuales[q.id] || [];
      });

      // Llamar al endpoint de calificación de examen
      const resCalificacion = await fetch('/api/dashboard/examenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codigoDiplomado: codDip,
          modulo: modCodigo,
          dni: dniAlumno || '71234567',
          fechaInicio: fechaInicioExamenRef.current,
          respuestasUsuario: Object.keys(respuestasCompletas).length > 0 ? respuestasCompletas : respuestasActuales
        })
      });

      const dataCalificacion = await resCalificacion.json();
      if (dataCalificacion.intentoAgotado && dataCalificacion.intento) {
        limpiarEstadoExamenActivo(dniAlumno || '71234567', codDip, modCodigo);
        const notaGuardada = Number(dataCalificacion.intento.nota ?? 0);
        setNotasModulosMap(prev => ({ ...prev, [modCodigo]: notaGuardada }));
        setDetallesCalificacionExamen(dataCalificacion.intento.detalles_examen || null);
        setTiempoRegistroExamen({
          inicio: dataCalificacion.intento.fecha_inicio || null,
          fin: dataCalificacion.intento.fecha_fin || dataCalificacion.intento.updated_at || null
        });
        setResultadoExamen({
          nota: notaGuardada,
          aprobado: notaGuardada >= (configExamenActivo?.nota_minima ?? 12)
        });
        setMostrarRetroalimentacion(false);
        setPasoModalExamen('resultado');
        scrollExamenArriba();
        return;
      }

      let notaFinal = 0;
      let aprobado = false;
      let detalles = null;

      if (dataCalificacion.success && dataCalificacion.resultado) {
        limpiarEstadoExamenActivo(dniAlumno || '71234567', codDip, modCodigo);
        notaFinal = dataCalificacion.resultado.nota;
        aprobado = dataCalificacion.resultado.aprobado;
        detalles = dataCalificacion.resultado.detalles;
        setDetallesCalificacionExamen(detalles);
        setTiempoRegistroExamen({
          inicio: dataCalificacion.resultado.fechaInicio || fechaInicioExamenRef.current || null,
          fin: dataCalificacion.resultado.fechaFin || new Date().toISOString()
        });
      } else {
        // Fallback local en caso de error
        let aciertos = 0;
        preguntasActuales.forEach((q) => {
          const resp = respuestasActuales[q.id];
          if (resp && resp.length > 0) aciertos++;
        });
        notaFinal = Math.min(20, Math.round((aciertos * (20 / Math.max(1, preguntasActuales.length)))));
        aprobado = notaFinal >= (configExamenActivo?.nota_minima ?? 12);
        setTiempoRegistroExamen({
          inicio: fechaInicioExamenRef.current || null,
          fin: new Date().toISOString()
        });
      }

      const nuevoNotasMap = { ...notasModulosMap, [modCodigo]: notaFinal };
      setNotasModulosMap(nuevoNotasMap);

      const nuevoCompletadosMap = { ...completadosMap };
      if (aprobado) {
        nuevoCompletadosMap[modCodigo] = true;
        setCompletadosMap(nuevoCompletadosMap);
      }

      setResultadoExamen({ nota: notaFinal, aprobado });
      setMostrarRetroalimentacion(false);
      setPasoModalExamen('resultado');
      scrollExamenArriba();

      // Recalcular el porcentaje de avance granular
      let totalClases = 0;
      let clasesCompletadas = 0;
      if (diplomadoActual && diplomadoActual.modulos) {
        diplomadoActual.modulos.forEach((m: any) => {
          m.clases.forEach((c: any) => {
            totalClases++;
            const isDone = nuevoCompletadosMap[c.id] !== undefined 
              ? nuevoCompletadosMap[c.id] 
              : (nuevoCompletadosMap[m.codigo] !== undefined ? nuevoCompletadosMap[m.codigo] : c.completada);
            if (isDone) clasesCompletadas++;
          });
        });
      }
      const nuevoAvance = totalClases > 0 ? Math.round((clasesCompletadas / totalClases) * 100) : 0;

      // Guardar en Supabase via API completar-leccion
      await fetch('/api/dashboard/completar-leccion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diplomadoSlug: diplomadoId,
          diplomadoTitulo: diplomadoActual?.titulo,
          moduloId: modCodigo,
          moduloNombre: modObjetivo.moduloNombre,
          moduloIndex: modObjetivo.moduloIdx,
          nota: notaFinal,
          rendido: true,
          completado: aprobado,
          completadosMap: nuevoCompletadosMap,
          avancePorcentaje: nuevoAvance,
          dni: dniAlumno || '71234567'
        })
      });
      invalidateClientCache('/api/dashboard/me');

      // Mostrar encuesta automática con delay óptimo después de terminar el examen (con "Responder después").
      // Si es el último módulo (o el diplomado quedó al 100%), priorizar GLOBAL_DIPLOMADO.
      encuestaPendienteIngresoRef.current = true;
      try {
        const modTitEnc = modObjetivo.moduloNombre || modCodigo;
        const totalModsDip = diplomadoActual?.modulos?.length || 0;
        const esUltimoModulo =
          (totalModsDip > 0 && modObjetivo.moduloIdx === totalModsDip - 1) || nuevoAvance >= 100;
        let encuestaDipProgramada = false;

        if (esUltimoModulo) {
          const encDipRes = await fetch(
            `/api/dashboard/encuestas?tipo_programa=DIPLOMADO&programa_codigo=${encodeURIComponent(codigoDipActual || diplomadoId)}&programa_titulo=${encodeURIComponent(diplomadoActual?.titulo || '')}`
          );
          if (encDipRes.ok) {
            const encDipData = await encDipRes.json();
            if (encDipData?.pendiente && encDipData?.modelo) {
              programarEncuestaModulo(encDipData.modelo, undefined, 'DIPLOMADO');
              encuestaDipProgramada = true;
            }
          }
        }

        if (!encuestaDipProgramada) {
          const encRes = await fetch(
            `/api/dashboard/encuestas?tipo_programa=MODULO&programa_codigo=${encodeURIComponent(codigoDipActual || diplomadoId)}&programa_titulo=${encodeURIComponent(diplomadoActual?.titulo || '')}&modulo_titulo=${encodeURIComponent(modTitEnc)}`
          );
          if (encRes.ok) {
            const encData = await encRes.json();
            if (encData?.pendiente && encData?.modelo) {
              programarEncuestaModulo(encData.modelo, modTitEnc, 'MODULO');
            }
          }
        }
      } catch {
        // No interrumpir al estudiante si falla la encuesta
      }
    } catch (err) {
      console.error('Error al calificar y guardar examen:', err);
    } finally {
      setGuardandoExamen(false);
    }
  };

  // Cargar datos de Supabase (/api/dashboard/me, /api/admin/catalogo y /api/admin/diplomados-lecciones)
  const cargarDatosSupabase = useCallback(async () => {
    try {
      const dipIdBase = limpiarSufijoSlug(diplomadoId);
      const tieneCacheBasica = Boolean(
        getClientCachedData('/api/dashboard/me') &&
        getClientCachedData('/api/admin/catalogo') &&
        getClientCachedData(`/api/admin/diplomados-lecciones?slug=${encodeURIComponent(dipIdBase)}`)
      );
      if (!tieneCacheBasica) setLoading(true);
      const [meData, catData, leccData] = await Promise.all([
        fetchWithClientCache('/api/dashboard/me').catch(() => null),
        fetchWithClientCache('/api/admin/catalogo').catch(() => null),
        fetchWithClientCache(`/api/admin/diplomados-lecciones?slug=${encodeURIComponent(dipIdBase)}`).catch(() => null)
      ]);

      // 1. Resolver primero el programa oficial en el catálogo (para obtener su código/ID único)
      let catItemResuelto: any = null;
      if (catData) {
        const todos = catData.diplomados || catData.cursos || catData.todos || [];
        const targetLower = diplomadoId.toLowerCase();
        catItemResuelto = todos.find((c: any) =>
          (c.id && String(c.id).toLowerCase() === targetLower) ||
          (c.codigo && String(c.codigo).toLowerCase() === targetLower) ||
          (c.slug && String(c.slug).toLowerCase() === targetLower) ||
          (c.slug_codigo && targetLower.endsWith(`-${String(c.slug_codigo).toLowerCase()}`))
        ) || null;
        if (catItemResuelto) {
          setCatalogoMateriales(catItemResuelto);
        } else {
          if (typeof window !== 'undefined') {
            window.location.replace('/dashboard/diplomados');
          } else {
            router.replace('/dashboard/diplomados');
          }
          return;
        }
      }

      if (meData) {
        const profile = meData.profile || meData;
        if (profile?.numero_documento || profile?.dni) setDniAlumno(profile.numero_documento || profile.dni);
        const diplomados = Array.isArray(profile?.diplomados_json) && profile.diplomados_json.length > 0
          ? profile.diplomados_json
          : parseDiplomadosFromProfile(profile);
        
        // 2. Buscar en el perfil priorizando código único (DIP-XX) e ID/UUID del catálogo; título/slug solo como respaldo legado
        const normKeyDip = (s?: string | null) =>
          String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        const codOficialNorm = normKeyDip(catItemResuelto?.codigo);
        const idOficialNorm = normKeyDip(catItemResuelto?.id);
        const titOficialNorm = normKeyDip(catItemResuelto?.titulo);
        const targetSlugNorm = normKeyDip(limpiarSufijoSlug(diplomadoId));
        const dipEnPerfil = Array.isArray(diplomados)
          ? (diplomados.find((d: any) =>
              (codOficialNorm && normKeyDip(d.codigo) === codOficialNorm) ||
              (idOficialNorm && normKeyDip(d.id) === idOficialNorm)
            ) ||
            diplomados.find((d: any) =>
              (titOficialNorm && normKeyDip(d.titulo) === titOficialNorm) ||
              normKeyDip(d.id) === targetSlugNorm ||
              normKeyDip(d.codigo) === targetSlugNorm ||
              normKeyDip(d.titulo) === targetSlugNorm
            ))
          : null;

        if (dipEnPerfil) {
          const map: Record<string, boolean> = {};
          const nMap: Record<string, number> = {};

          if (dipEnPerfil.completadosMap && typeof dipEnPerfil.completadosMap === 'object') {
            Object.assign(map, dipEnPerfil.completadosMap);
          }
          if (Array.isArray(dipEnPerfil.modulos)) {
            dipEnPerfil.modulos.forEach((m: any, idx: number) => {
              const modKeyEstandar = formatearCodigoModulo(m.codigo || m.id, idx);
              const key = m.codigo || m.id || modKeyEstandar;
              if (map[key] === undefined && m.completado !== undefined) {
                map[key] = Boolean(m.completado);
              }
              if (map[modKeyEstandar] === undefined && m.completado !== undefined) {
                map[modKeyEstandar] = Boolean(m.completado);
              }
              if (m.nota !== undefined && m.nota !== null && (m.rendido === true || m.nota > 0)) {
                const notaNum = Number(m.nota);
                nMap[key] = notaNum;
                nMap[modKeyEstandar] = notaNum;
              }
            });
          }
          setCompletadosMap(map);
          setNotasModulosMap(prev => ({ ...prev, ...nMap }));
        } else {
          setCompletadosMap({});
        }
      }

      if (leccData && Array.isArray(leccData.filas) && leccData.filas.length > 0) {
        setLeccionesTabla(leccData.filas);
      }
    } catch (e) {
      console.error('Error al cargar datos de Supabase:', e);
    } finally {
      setLoading(false);
    }
  }, [diplomadoId]);

  useEffect(() => {
    accionExamenProcesadaRef.current = false;
    setIntentosCargados(false);
    setCompletadosMap({});
    setNotasModulosMap({});
    cargarDatosSupabase();
  }, [diplomadoId, cargarDatosSupabase]);

  // Generar datos combinados con el diplomado base
  const diplomadoActual = useMemo(() => {
    const dipIdBase = limpiarSufijoSlug(diplomadoId);
    const dip = getDiplomadoBySlug(dipIdBase);
    const tituloBase = dip?.titulo || dipIdBase.toUpperCase().replace(/-/g, ' ');
    
    let totalClasesContadas = 0;
    let clasesCompletadasContadas = 0;
    let contadorGlobalTemas = 1;
    let contadorGlobalClases = 1;

    // 1. PRIORIDAD: Usar datos de la tabla lecciones de Supabase si existen
    if (leccionesTabla && leccionesTabla.length > 0) {
      const modulosDeTabla = convertirFilasAListaModulos(leccionesTabla);

      const modulosProcesados = modulosDeTabla.map((mod: any, modIdx: number) => {
        const modCodigoKey = formatearCodigoModulo(mod.codigo, modIdx);
        const modNumNorm = String(modIdx + 1).padStart(2, '0');
        const esModuloCompletadoEnBD = Boolean(
          completadosMap[modCodigoKey] ||
          completadosMap[modCodigoKey.replace('Ó', 'O')] ||
          completadosMap[`M${modNumNorm}`] ||
          completadosMap[`M${modIdx + 1}`] ||
          completadosMap[`MÓDULO ${modNumNorm}`] ||
          completadosMap[`MODULO ${modNumNorm}`]
        );

        const temasProcesados = (mod.temas || []).map((tObj: any, tIdx: number) => {
          const numTema = contadorGlobalTemas++;
          const numTemaStr = numTema < 10 ? `0${numTema}` : `${numTema}`;
          const rawTitulo = tObj.titulo || `Tema ${numTemaStr}`;
          const temaLimpio = rawTitulo
            .replace(/^Tema\s*\d+[:\-\s]*/i, '')
            .replace(/^(Clase|CLASE|Sesión|SESIÓN)\s*\d+[:\-\s]*/i, '')
            .trim();
          const temaTituloFinal = `Tema ${numTemaStr}: ${temaLimpio}`;
          const rawTemaClases = Array.isArray(tObj.clases) ? tObj.clases : [];

          const temaClases: ClaseCompleta[] = rawTemaClases.map((claseRow: any, claseIdx: number) => {
            const numClase = contadorGlobalClases++;
            const isObj = typeof claseRow === 'object' && claseRow !== null;
            const rawClaseTitle = isObj ? (claseRow.titulo || claseRow.Sesion || `Clase ${numClase}`) : String(claseRow);
            let claseTitle = rawClaseTitle.replace(/\s*\(\d{1,2}\/\d{1,2}\)/g, '').trim();

            if (rawTemaClases.length > 1 && (claseTitle.toLowerCase() === temaLimpio.toLowerCase() || /^Clase\s*\d+/i.test(claseTitle) || /^Sesión\s*\d+/i.test(claseTitle))) {
              claseTitle = `Parte ${claseIdx + 1}`;
            }

            const claseId = `${modCodigoKey}-t${tIdx + 1}-c${claseIdx + 1}`;
            const videoUrlFromTable = isObj ? (claseRow.VideoUrl || claseRow.videoUrl || claseRow.iframe_url) : null;
            const driveVideoUrl = videoUrlFromTable || (getDriveVideoForClass(diplomadoId, modIdx, totalClasesContadas) || '');

            totalClasesContadas++;

            const esCompletada = Boolean(
              completadosMap[claseId] !== undefined
                ? completadosMap[claseId]
                : (esModuloCompletadoEnBD && completadosMap[claseId] !== false)
            );
            if (esCompletada) clasesCompletadasContadas++;

            const recursos = isObj ? obtenerRecursosConLinks(claseRow, numClase) : [];

            const rawTextoResumen = (isObj ? (claseRow.resumenTexto || claseRow.ResumenTexto) : null) 
              || (isObj && claseRow.id ? (resumenesCacheJson as Record<string, any>)[claseRow.id]?.markdown : null);
            const resumenData = parsearResumenTexto(rawTextoResumen);

            const partes: ParteClase[] = [
              {
                id: `${claseId}-p1`,
                numero: 1,
                titulo: `Sesión Completa`,
                subtitulo: claseTitle,
                duracion: '60 min',
                videoUrl: driveVideoUrl,
                completada: esCompletada,
                resumen: resumenData,
                recursos
              }
            ];

            return {
              id: claseId,
              numeroClase: numClase,
              tituloClase: claseTitle.startsWith('Clase') ? claseTitle : `CLASE ${numClase}: ${claseTitle}`,
              moduloCodigo: modCodigoKey,
              moduloTitulo: `${modCodigoKey}: ${mod.nombre || ''}`,
              completada: esCompletada,
              partes
            };
          });

          return {
            id: `${modCodigoKey}-t${tIdx + 1}`,
            titulo: temaTituloFinal,
            clases: temaClases
          };
        });

        const clasesAdicionalesProcesadas: ClaseCompleta[] = (mod.clasesAdicionales || []).map((caRow: any, cIdx: number) => {
          const numClase = contadorGlobalClases++;
          const isObj = typeof caRow === 'object' && caRow !== null;
          const claseTitle = isObj ? (caRow.titulo || caRow.Sesion || `Clase Adicional`) : String(caRow);
          const claseId = `${modCodigoKey}-adic-${cIdx + 1}`;
          const videoUrlFromTable = isObj ? (caRow.VideoUrl || caRow.videoUrl || caRow.iframe_url) : null;
          const driveVideoUrl = videoUrlFromTable || (getDriveVideoForClass(diplomadoId, modIdx, totalClasesContadas) || '');

          totalClasesContadas++;

          const esCompletada = Boolean(
            completadosMap[claseId] !== undefined
              ? completadosMap[claseId]
              : (esModuloCompletadoEnBD && completadosMap[claseId] !== false)
          );
          if (esCompletada) clasesCompletadasContadas++;

          const recursos = isObj ? obtenerRecursosConLinks(caRow, numClase) : [];

          const rawTextoResumen = (isObj ? (caRow.resumenTexto || caRow.ResumenTexto) : null) 
            || (isObj && caRow.id ? (resumenesCacheJson as Record<string, any>)[caRow.id]?.markdown : null);
          const resumenData = parsearResumenTexto(rawTextoResumen);

          const partes: ParteClase[] = [
            {
              id: `${claseId}-p1`,
              numero: 1,
              titulo: `Sesión Completa`,
              subtitulo: claseTitle,
              duracion: '60 min',
              videoUrl: driveVideoUrl,
              completada: esCompletada,
              resumen: resumenData,
              recursos
            }
          ];

          return {
            id: claseId,
            numeroClase: numClase,
            tituloClase: `⭐ ${claseTitle}`,
            moduloCodigo: modCodigoKey,
            moduloTitulo: `${modCodigoKey}: ${mod.nombre || ''}`,
            completada: esCompletada,
            partes
          };
        });

        const todasClasesModulo = [
          ...temasProcesados.flatMap((t: any) => t.clases),
          ...clasesAdicionalesProcesadas
        ];

        const nombreRawMod = String(mod.nombre || '').trim();
        const esNombreGenericoMod = !nombreRawMod || /^m[oó]dulo(\s*\d+)?$/i.test(nombreRawMod);
        const nombreOficialSupabase = catalogoMateriales?.modulos?.[modIdx]?.nombre || nombreRawMod;
        const nombreFinalMod = esNombreGenericoMod && nombreOficialSupabase ? String(nombreOficialSupabase).trim() : nombreRawMod;

        return {
          id: modCodigoKey,
          codigo: modCodigoKey,
          nombre: nombreFinalMod,
          docente: mod.docente || '',
          temas: temasProcesados,
          clasesAdicionales: clasesAdicionalesProcesadas,
          clases: todasClasesModulo,
          completado: esModuloCompletadoEnBD || (todasClasesModulo.length > 0 && todasClasesModulo.every(c => c.completada))
        };
      });

      const avancePorcentaje = totalClasesContadas > 0
        ? Math.round((clasesCompletadasContadas / totalClasesContadas) * 100)
        : 0;

      return {
        id: diplomadoId,
        codigo: leccionesTabla[0]?.CodigoDiplomado || codigoDipActual,
        titulo: (leccionesTabla[0]?.Diplomado || tituloBase).toUpperCase(),
        avancePorcentaje,
        progreso: avancePorcentaje,
        modulos: modulosProcesados
      };
    }

    const baseModulos = dip?.modulos || [];
    const modulosInput = catalogoMateriales?.modulos?.length ? catalogoMateriales.modulos : baseModulos;

    const modulosRaw = modulosInput.map((mod: any, mIdx: number) => {
      const baseMod = baseModulos[mIdx] || {};
      const temasCombinados = (Array.isArray(mod.temas) && mod.temas.length > 0)
        ? mod.temas
        : (Array.isArray(baseMod.temas) && baseMod.temas.length > 0 ? baseMod.temas : null);

      return {
        ...mod,
        temas: temasCombinados
      };
    });

    totalClasesContadas = 0;
    clasesCompletadasContadas = 0;
    contadorGlobalTemas = 1;
    contadorGlobalClases = 1;

    const modulosProcesados = modulosRaw.map((mod: any, modIdx: number) => {
      const modCodigoKey = formatearCodigoModulo(mod.codigo, modIdx);
      const esModuloCompletadoEnBD = Boolean(completadosMap[modCodigoKey]);

      // Normalizar e igualar estructura de temas para TODOS los diplomados
      let rawTemasInput = Array.isArray(mod.temas) && mod.temas.length > 0 ? mod.temas : null;

      if (!rawTemasInput) {
        const rawClasesList = Array.isArray(mod.clases) && mod.clases.length > 0 
          ? mod.clases 
          : ['Sesión Magistral de Introducción', 'Casuística Aplicada'];
        
        let hasExplicitOrRepeatingTema = false;
        const temaNamesSeen: string[] = [];

        rawClasesList.forEach((cItem: any) => {
          const isObj = typeof cItem === 'object' && cItem !== null;
          const tName = isObj ? (cItem.tema || cItem.titulo || '') : String(cItem);
          const cleanName = tName.replace(/^(Clase|CLASE|Sesión|SESIÓN)\s*\d+[:\-\s]*/i, '').replace(/\s*\(Parte\s*\d+\)$/i, '').trim();
          if (isObj && cItem.tema) hasExplicitOrRepeatingTema = true;
          if (cleanName && temaNamesSeen.includes(cleanName.toLowerCase())) hasExplicitOrRepeatingTema = true;
          if (cleanName) temaNamesSeen.push(cleanName.toLowerCase());
        });

        rawTemasInput = [];

        if (hasExplicitOrRepeatingTema) {
          let currentGroup: { titulo: string; clases: any[] } | null = null;
          rawClasesList.forEach((cItem: any) => {
            const isObj = typeof cItem === 'object' && cItem !== null;
            const rawTit = isObj ? (cItem.tema || cItem.titulo || '') : String(cItem);
            const temaLimpio = rawTit.replace(/^(Clase|CLASE|Sesión|SESIÓN)\s*\d+[:\-\s]*/i, '').replace(/\s*\(Parte\s*\d+\)$/i, '').trim();

            if (currentGroup && currentGroup.titulo.toLowerCase() === temaLimpio.toLowerCase()) {
              currentGroup.clases.push(cItem);
            } else {
              currentGroup = {
                titulo: temaLimpio || 'Especialización Aplicada',
                clases: [cItem]
              };
              rawTemasInput.push(currentGroup);
            }
          });
        } else {
          for (let i = 0; i < rawClasesList.length; i += 2) {
            const chunk = rawClasesList.slice(i, i + 2);
            const firstItem = chunk[0];
            const firstClaseTitle = typeof firstItem === 'string'
              ? firstItem.replace(/^(Clase|CLASE|Sesión|SESIÓN)\s*\d+[:\-\s]*/i, '').trim()
              : (firstItem?.titulo || 'Especialización Aplicada');

            const tNum = Math.floor(i / 2) + 1;
            const tNumGlobal = (modIdx * 3) + tNum;
            const tNumStr = tNumGlobal < 10 ? `0${tNumGlobal}` : `${tNumGlobal}`;

            rawTemasInput.push({
              titulo: `Tema ${tNumStr}: ${firstClaseTitle || 'Fundamentos y Gestión Aplicada'}`,
              clases: chunk
            });
          }
        }
      }

      const temasProcesados = rawTemasInput.map((tObj: any, tIdx: number) => {
        const numTema = contadorGlobalTemas++;
        const numTemaStr = numTema < 10 ? `0${numTema}` : `${numTema}`;
        const rawTitulo = tObj.titulo || `Tema ${numTemaStr}`;
        const temaLimpio = rawTitulo
          .replace(/^Tema\s*\d+[:\-\s]*/i, '')
          .replace(/^(Clase|CLASE|Sesión|SESIÓN)\s*\d+[:\-\s]*/i, '')
          .trim();
        const temaTituloFinal = `Tema ${numTemaStr}: ${temaLimpio}`;
        const temaClean = temaLimpio;

        const rawTemaClases = Array.isArray(tObj.clases) ? tObj.clases : [];
        const isMultiSession = rawTemaClases.length > 1;

        const temaClases: ClaseCompleta[] = rawTemaClases.map((claseTitleStr: any, claseIdx: number) => {
          const numClase = contadorGlobalClases++;
          const isObj = typeof claseTitleStr === 'object' && claseTitleStr !== null;
          const rawClaseTitle = isObj ? (claseTitleStr.titulo || `Clase ${numClase}`) : String(claseTitleStr);
          let claseTitle = rawClaseTitle.replace(/\s*\(\d{1,2}\/\d{1,2}\)/g, '').trim();

          if (isMultiSession && (claseTitle.toLowerCase() === temaClean.toLowerCase() || /^Clase\s*\d+/i.test(claseTitle) || /^Sesión\s*\d+/i.test(claseTitle))) {
            claseTitle = `Parte ${claseIdx + 1}`;
          }
          const claseId = `${modCodigoKey}-t${tIdx + 1}-c${claseIdx + 1}`;
          const driveVideoUrl = isObj && (claseTitleStr.videoUrl || claseTitleStr.iframe_url)
            ? (claseTitleStr.videoUrl || claseTitleStr.iframe_url)
            : (getDriveVideoForClass(diplomadoId, modIdx, totalClasesContadas) || mod.videoUrl);
          const videoUrlFromCatalog = driveVideoUrl || '';
          const pdfUrlFromCatalog = isObj ? (claseTitleStr.pdfUrl || claseTitleStr.pdf_url) : mod.pdfUrl;
          const excelUrlFromCatalog = isObj ? (claseTitleStr.excelUrl || claseTitleStr.excel_url) : mod.excelUrl;

          totalClasesContadas++;

          const esCompletada = Boolean(
            completadosMap[claseId] !== undefined
              ? completadosMap[claseId]
              : (esModuloCompletadoEnBD && completadosMap[claseId] !== false)
          );
          if (esCompletada) clasesCompletadasContadas++;

          const partes: ParteClase[] = [
            {
              id: `${claseId}-p1`,
              numero: 1,
              titulo: `Sesión Completa`,
              subtitulo: claseTitle,
              duracion: '60 min',
              videoUrl: videoUrlFromCatalog,
              completada: esCompletada,
              resumen: null,
              recursos: isObj 
                ? obtenerRecursosConLinks(claseTitleStr, numClase) 
                : (pdfUrlFromCatalog ? [{
                    id: `rec-${claseId}-pdf`,
                    tipo: 'pdf' as const,
                    titulo: 'Material de clases',
                    descripcion: 'Documento oficial con contenidos y diapositivas de la sesión · PDF',
                    archivo: pdfUrlFromCatalog,
                    url: pdfUrlFromCatalog
                  }] : [])
            }
          ];

          return {
            id: claseId,
            numeroClase: numClase,
            tituloClase: claseTitle.startsWith('Clase') ? claseTitle : `CLASE ${numClase}: ${claseTitle}`,
            moduloCodigo: modCodigoKey,
            moduloTitulo: `${modCodigoKey}: ${mod.nombre || mod.titulo || ''}`,
            completada: esCompletada,
            partes
          };
        });

        return {
          id: `${modCodigoKey}-t${tIdx + 1}`,
          titulo: temaTituloFinal,
          clases: temaClases
        };
      });

      // Sin clases adicionales hardcodeadas (solo contenido real configurado en Supabase)
      const rawAdicionalesInput: any[] = [];

      let clasesAdicionalesProcesadas: ClaseCompleta[] = [];
      if (rawAdicionalesInput.length > 0) {
        clasesAdicionalesProcesadas = rawAdicionalesInput.map((claseTitleStr: any, cIdx: number) => {
          const numClase = contadorGlobalClases++;
          const claseTitle = typeof claseTitleStr === 'string' ? claseTitleStr : (claseTitleStr.titulo || `Clase Adicional`);
          const claseId = `${modCodigoKey}-adic-${cIdx + 1}`;
          const driveVideoUrl = typeof claseTitleStr === 'object' && claseTitleStr.videoUrl 
            ? claseTitleStr.videoUrl 
            : (getDriveVideoForClass(diplomadoId, modIdx, totalClasesContadas) || mod.videoUrl);
          const videoUrlFromCatalog = driveVideoUrl || '';
          const pdfUrlFromCatalog = typeof claseTitleStr === 'object' ? claseTitleStr.pdfUrl : mod.pdfUrl;
          const excelUrlFromCatalog = typeof claseTitleStr === 'object' ? claseTitleStr.excelUrl : mod.excelUrl;

          totalClasesContadas++;

          const esCompletada = Boolean(
            completadosMap[claseId] !== undefined
              ? completadosMap[claseId]
              : (esModuloCompletadoEnBD && completadosMap[claseId] !== false)
          );
          if (esCompletada) clasesCompletadasContadas++;

          const partes: ParteClase[] = [
            {
              id: `${claseId}-p1`,
              numero: 1,
              titulo: `Sesión Completa`,
              subtitulo: claseTitle,
              duracion: '60 min',
              videoUrl: videoUrlFromCatalog,
              completada: esCompletada,
              resumen: null,
              recursos: typeof claseTitleStr === 'object' 
                ? obtenerRecursosConLinks(claseTitleStr, numClase)
                : (pdfUrlFromCatalog ? [{
                    id: `rec-${claseId}-pdf`,
                    tipo: 'pdf' as const,
                    titulo: 'Material de clases',
                    descripcion: 'Documento oficial con contenidos y diapositivas de la sesión · PDF',
                    archivo: pdfUrlFromCatalog,
                    url: pdfUrlFromCatalog
                  }] : [])
            }
          ];

          return {
            id: claseId,
            numeroClase: numClase,
            tituloClase: claseTitle.startsWith('Clase') ? claseTitle : `CLASE ${numClase}: ${claseTitle}`,
            moduloCodigo: modCodigoKey,
            moduloTitulo: `${modCodigoKey}: ${mod.nombre || mod.titulo || ''}`,
            completada: esCompletada,
            partes
          };
        });
      }

      const todasLasClasesDelModulo: ClaseCompleta[] = [
        ...temasProcesados.flatMap((t: any) => t.clases),
        ...clasesAdicionalesProcesadas
      ];

      return {
        id: modCodigoKey,
        codigo: modCodigoKey,
        nombre: mod.nombre || mod.titulo || modCodigoKey,
        titulo: `${modCodigoKey}: ${mod.nombre || ''}`,
        clases: todasLasClasesDelModulo,
        temas: temasProcesados,
        clasesAdicionales: clasesAdicionalesProcesadas,
        completado: esModuloCompletadoEnBD
      };
    });

    const avancePorcentaje = totalClasesContadas > 0 
      ? Math.round((clasesCompletadasContadas / totalClasesContadas) * 100) 
      : 0;

    return {
      titulo: tituloBase,
      avancePorcentaje,
      progreso: avancePorcentaje,
      modulos: modulosProcesados
    };
  }, [diplomadoId, catalogoMateriales, completadosMap, leccionesTabla]);

  useEffect(() => {
    if (diplomadoActual?.titulo) {
      document.title = `${diplomadoActual.titulo} | EDUMIN`;
    }
  }, [diplomadoActual?.titulo]);

  // Si el estudiante vuelve a entrar al diplomado y tiene un módulo ya rendido (o al 100% sin examen) con encuesta pendiente, mostrarla una vez
  const encuestaPendienteIngresoRef = useRef(false);
  useEffect(() => {
    if (loading || !intentosCargados || !disponibilidadExamenesCargada || encuestaPendienteIngresoRef.current || !diplomadoActual?.titulo) {
      return;
    }
    const modConNota = Object.keys(notasModulosMap)[0];
    const modSinEx = !modConNota
      ? (diplomadoActual.modulos || []).find((m: any) => {
          const cod = m.codigo || m.id;
          if (esModuloConExamenDisponible(cod)) return false;
          return Array.isArray(m.clases) && m.clases.length > 0 && m.clases.every((c: any) =>
            completadosMap[c.id] !== undefined ? Boolean(completadosMap[c.id]) : Boolean(c.completada)
          );
        })
      : null;
    const modTit = modConNota || modSinEx?.nombre || modSinEx?.codigo;
    if (!modTit) return;

    encuestaPendienteIngresoRef.current = true;
    fetch(
      `/api/dashboard/encuestas?tipo_programa=MODULO&programa_codigo=${encodeURIComponent(codigoDipActual || diplomadoId)}&programa_titulo=${encodeURIComponent(diplomadoActual.titulo)}&modulo_titulo=${encodeURIComponent(modTit)}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((encData) => {
        if (encData?.pendiente && encData?.modelo) {
          programarEncuestaModulo(encData.modelo, modTit);
        }
      })
      .catch(() => {});
  }, [loading, intentosCargados, disponibilidadExamenesCargada, diplomadoActual, notasModulosMap, completadosMap, codigoDipActual, diplomadoId, esModuloConExamenDisponible]);

  const modInicial = useMemo(() => {
    if (!diplomadoActual?.modulos?.length) return null;
    if (!moduloQuery) return diplomadoActual.modulos[0];

    const queryNorm = moduloQuery.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const queryNum = queryNorm.replace(/[^0-9]/g, '');

    const found = diplomadoActual.modulos.find((m: any, idx: number) => {
      if (m.id === moduloQuery || m.codigo === moduloQuery) return true;
      const idNorm = (m.id || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      const codNorm = (m.codigo || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (idNorm === queryNorm || codNorm === queryNorm) return true;

      const modNum = String(idx + 1);
      if (queryNum && (queryNum === modNum || queryNum === modNum.padStart(2, '0'))) return true;

      return false;
    });

    return found || diplomadoActual.modulos[0];
  }, [diplomadoActual, moduloQuery]);

  const claseInicial = useMemo(() => {
    return modInicial?.clases?.[0] || null;
  }, [modInicial]);

  // Estados de navegación
  const [moduloActivo, setModuloActivo] = useState<string>(modInicial?.id || '');
  const [claseActual, setClaseActual] = useState<ClaseCompleta | null>(claseInicial);
  const [parteSeleccionada, setParteSeleccionada] = useState<number>(1);

  // Tema activo determinado a partir de la clase actual
  const temaActual = useMemo(() => {
    if (!claseActual || !diplomadoActual) return null;
    for (const mod of diplomadoActual.modulos) {
      if (mod.temas) {
        for (const t of mod.temas) {
          if (t.clases.some((c: ClaseCompleta) => c.id === claseActual.id)) {
            return t;
          }
        }
      }
    }
    return null;
  }, [claseActual, diplomadoActual]);

  // Estados de contenido principal y pestañas
  const [contenidoPrincipal, setContenidoPrincipal] = useState<'video_clase' | 'pdf_visor' | 'resumen_video' | 'resumen_audio' | 'resumen_interactivo' | 'mapamental'>('video_clase');
  const [recursoActivoInfo, setRecursoActivoInfo] = useState<string>('Clase principal en video');
  const [tabActiva, setTabActiva] = useState<'resumen' | 'recursos'>('resumen');
  const [menuFormatoAbierto, setMenuFormatoAbierto] = useState<boolean>(false);
  
  const [inicializadoNav, setInicializadoNav] = useState(false);

  // Sincronizar claseActual cuando diplomadoActual o modInicial se actualizan desde Supabase
  useEffect(() => {
    if (!diplomadoActual || !diplomadoActual.modulos?.length) return;

    const esInvitadoNav = esInvitado || esCookieInvitadoActiva();
    const primerModNav = diplomadoActual.modulos[0];

    // En modo invitado siempre forzamos iniciar en módulo 1, tema 1 (ignorando ?modulo= en la URL)
    if (esInvitadoNav && primerModNav && primerModNav.clases?.length) {
      const primeraClaseMod1 = primerModNav.temas?.[0]?.clases?.[0] || primerModNav.clases[0];
      if (moduloActivo !== primerModNav.id || !claseActual || !primerModNav.clases.some((c: ClaseCompleta) => c.id === claseActual.id)) {
        setModuloActivo(primerModNav.id);
        setClaseActual(primeraClaseMod1);
        setParteSeleccionada(1);
        setInicializadoNav(true);
      }
      return;
    }

    // Si ya tenemos una claseActual, buscar su versión actualizada en el nuevo diplomadoActual
    if (claseActual) {
      for (const mod of diplomadoActual.modulos) {
        const found = mod.clases?.find((c: ClaseCompleta) => c.id === claseActual.id);
        if (found) {
          if (found !== claseActual) {
            setClaseActual(found);
          }
          return;
        }
      }
    }

    // Si no había claseActual o cambió el módulo vía URL, seleccionar la primera clase de modInicial
    const targetMod = modInicial || diplomadoActual.modulos[0];
    if (targetMod && targetMod.clases && targetMod.clases.length > 0) {
      setModuloActivo(targetMod.id);
      setClaseActual(targetMod.clases[0]);
      setParteSeleccionada(1);
      setInicializadoNav(true);
    }
  }, [diplomadoActual, modInicial, claseActual, moduloQuery, esInvitado, moduloActivo]);

  // Si la URL viene con ?accion=examen, abrir automáticamente el examen una sola vez al cargar
  useEffect(() => {
    if (loading || !intentosCargados || accionExamenProcesadaRef.current) return;
    if (diplomadoActual && diplomadoActual.modulos) {
      const accion = searchParams.get('accion');
      if (accion === 'examen') {
        const targetMod = modInicial || diplomadoActual.modulos[0];
        if (targetMod) {
          accionExamenProcesadaRef.current = true;
          const idx = diplomadoActual.modulos.findIndex((m: any) => m.id === targetMod.id || m.codigo === targetMod.codigo);
          const modIdx = idx !== -1 ? idx : 0;
          const cod = targetMod.codigo || targetMod.id;
          if (notasModulosMap[cod] !== undefined) {
            abrirVerIntento(cod, targetMod.nombre, modIdx);
          } else {
            abrirModalExamen(cod, targetMod.nombre, modIdx);
          }
        }
      }
    }
  }, [loading, intentosCargados, diplomadoActual, modInicial, searchParams, notasModulosMap]);

  // Actualizar el título de la pestaña del navegador con el nombre del diplomado en mayúsculas
  useEffect(() => {
    if (diplomadoActual?.titulo) {
      document.title = `${diplomadoActual.titulo.toUpperCase()} | EDUMIN`;
    }
  }, [diplomadoActual?.titulo]);

  // Alternar estado completado de la lección y sincronizar con Supabase
  const toggleCompletarLeccion = async (targetId: string) => {
    try {
      setGuardandoAvance(true);
      const estadoActual = Boolean(completadosMap[targetId]);
      const nuevoEstado = !estadoActual;

      // Actualizar estado local inmediatamente
      const nuevoMap = { ...completadosMap, [targetId]: nuevoEstado };

      // Si targetId corresponde a un módulo completo, actualizar todas sus clases
      const modMatch = diplomadoActual?.modulos?.find((m: any) => m.codigo === targetId || m.id === targetId);
      if (modMatch && Array.isArray(modMatch.clases)) {
        modMatch.clases.forEach((c: any) => {
          nuevoMap[c.id] = nuevoEstado;
        });
      }

      setCompletadosMap(nuevoMap);

      // Recalcular el porcentaje de avance granular
      let totalClases = 0;
      let clasesCompletadas = 0;
      if (diplomadoActual && diplomadoActual.modulos) {
        diplomadoActual.modulos.forEach((m: any) => {
          m.clases.forEach((c: any) => {
            totalClases++;
            const isDone = nuevoMap[c.id] !== undefined 
              ? nuevoMap[c.id] 
              : (nuevoMap[m.codigo] !== undefined ? nuevoMap[m.codigo] : c.completada);
            if (isDone) clasesCompletadas++;
          });
        });
      }

      const nuevoAvance = totalClases > 0 ? Math.round((clasesCompletadas / totalClases) * 100) : 0;

      // Enviar actualización a la API en Supabase
      const response = await fetch('/api/dashboard/completar-leccion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diplomadoSlug: diplomadoId,
          claseId: targetId,
          moduloId: targetId,
          completado: nuevoEstado,
          completadosMap: nuevoMap,
          avancePorcentaje: nuevoAvance,
          dni: '71234567'
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error('Error al actualizar lección:', errorData);
      }
    } catch (err) {
      console.error('Error de red al completar lección:', err);
    } finally {
      setGuardandoAvance(false);
    }
  };

  // Lista plana de todas las partes para navegación Secuencial
  const todasLasPartes = useMemo(() => {
    if (!diplomadoActual || !diplomadoActual.modulos) return [];
    const lista: { clase: ClaseCompleta; parte: ParteClase }[] = [];
    diplomadoActual.modulos.forEach((m: any) => {
      m.clases.forEach((c: ClaseCompleta) => {
        c.partes.forEach((p: ParteClase) => {
          lista.push({ clase: c, parte: p });
        });
      });
    });
    return lista;
  }, [diplomadoActual]);

  const parteActiva = useMemo(() => {
    if (!claseActual) return null;
    return claseActual.partes.find((p) => p.numero === parteSeleccionada) || claseActual.partes[0];
  }, [claseActual, parteSeleccionada]);

  // Determina si la clase actual tiene un resumen real asignado
  const tieneResumen = Boolean(
    parteActiva?.resumen?.parrafo || 
    (parteActiva?.resumen?.temasClave && parteActiva.resumen.temasClave.length > 0)
  );

  // Si la clase no tiene resumen y se estaba en la pestaña resumen, redirigir a recursos multimedia
  useEffect(() => {
    if (!tieneResumen && tabActiva === 'resumen') {
      setTabActiva('recursos');
    }
  }, [tieneResumen, tabActiva]);

  const tieneMultiplesPartes = (claseActual?.partes?.length ?? 0) > 1;

  const indiceActualPlano = useMemo(() => {
    if (!claseActual || !parteActiva) return -1;
    return todasLasPartes.findIndex(
      (item) => item.clase.id === claseActual.id && item.parte.numero === parteActiva.numero
    );
  }, [todasLasPartes, claseActual, parteActiva]);

  const itemAnterior = indiceActualPlano > 0 ? todasLasPartes[indiceActualPlano - 1] : null;
  const itemSiguiente = indiceActualPlano >= 0 && indiceActualPlano < todasLasPartes.length - 1 ? todasLasPartes[indiceActualPlano + 1] : null;

  // Lista plana de todos los temas para el contador de navegación
  const todosLosTemas = useMemo(() => {
    if (!diplomadoActual || !diplomadoActual.modulos) return [];
    const lista: { id: string; moduloCodigo: string; titulo: string; clases: ClaseCompleta[] }[] = [];
    diplomadoActual.modulos.forEach((m: any) => {
      if (Array.isArray(m.temas)) {
        m.temas.forEach((t: any) => {
          lista.push({
            id: t.id,
            moduloCodigo: m.codigo,
            titulo: t.titulo,
            clases: t.clases || []
          });
        });
      }
    });
    return lista;
  }, [diplomadoActual]);

  const indiceTemaActual = useMemo(() => {
    if (!temaActual || todosLosTemas.length === 0) return 0;
    const foundIdx = todosLosTemas.findIndex(t => t.id === temaActual.id);
    return foundIdx >= 0 ? foundIdx : 0;
  }, [temaActual, todosLosTemas]);

  const totalTemas = todosLosTemas.length || 1;
  const numeroTemaActual = indiceTemaActual + 1;

  const activarRecursoEnVisor = (tipo: 'video_clase' | 'pdf_visor' | 'resumen_video' | 'resumen_audio' | 'resumen_interactivo' | 'mapamental', info: string, url?: string) => {
    setContenidoPrincipal(tipo);
    setRecursoActivoInfo(info);
    if (url) {
      setRecursoUrlActivo(url);
    }
  };

  const marcarLeccionCompletadaAuto = useCallback(async (claseId: string, modId: string) => {
    if (esInvitado) return;
    if (!claseId || completadosMap[claseId]) return;

    const nuevoMap = { ...completadosMap, [claseId]: true };
    setCompletadosMap(nuevoMap);

    let totalClases = 0;
    let clasesCompletadas = 0;

    if (diplomadoActual && diplomadoActual.modulos) {
      diplomadoActual.modulos.forEach((m: any) => {
        m.clases.forEach((c: any) => {
          totalClases++;
          const isDone = nuevoMap[c.id] !== undefined 
            ? nuevoMap[c.id] 
            : (nuevoMap[m.codigo] !== undefined ? nuevoMap[m.codigo] : c.completada);
          if (isDone) clasesCompletadas++;
        });
      });
    }

    const nuevoAvance = totalClases > 0 ? Math.round((clasesCompletadas / totalClases) * 100) : 0;

    setGuardandoAvance(true);
    try {
      await fetch('/api/dashboard/completar-leccion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diplomadoSlug: diplomadoId,
          claseId: claseId,
          moduloId: modId,
          completado: true,
          completadosMap: nuevoMap,
          avancePorcentaje: nuevoAvance,
          dni: '71234567'
        })
      });

      // Si el módulo NO aplica examen y acaba de completar todas sus clases, mostrar encuesta automáticamente
      const modObj = diplomadoActual?.modulos?.find((m: any) => m.id === modId || m.codigo === modId);
      if (modObj && Array.isArray(modObj.clases) && modObj.clases.length > 0 && !esModuloConExamenDisponible(modObj.codigo || modId)) {
        const modCompleto = modObj.clases.every((c: any) =>
          nuevoMap[c.id] !== undefined ? Boolean(nuevoMap[c.id]) : Boolean(c.completada)
        );
        if (modCompleto) {
          const modTitEnc = modObj.nombre || modObj.codigo || modId;
          const encRes = await fetch(
            `/api/dashboard/encuestas?tipo_programa=MODULO&programa_codigo=${encodeURIComponent(codigoDipActual || diplomadoId)}&programa_titulo=${encodeURIComponent(diplomadoActual?.titulo || '')}&modulo_titulo=${encodeURIComponent(modTitEnc)}`
          );
          if (encRes.ok) {
            const encData = await encRes.json();
            if (encData?.pendiente && encData?.modelo) {
              encuestaPendienteIngresoRef.current = true;
              programarEncuestaModulo(encData.modelo, modTitEnc);
            }
          }
        }
      }
    } catch (err) {
      console.error('Error al autocompletar lección:', err);
    } finally {
      setGuardandoAvance(false);
    }
  }, [completadosMap, diplomadoActual, diplomadoId]);

  const esModoInvitadoActivo = esInvitado || esCookieInvitadoActiva();

  const puedeAccederClaseInvitado = (moduloId: string, claseId?: string) => {
    if (!esModoInvitadoActivo) return true;
    const modulos = diplomadoActual?.modulos || [];
    const primerMod = modulos[0];
    if (!primerMod) return false;
    const esPrimerModulo = moduloId === primerMod.id || moduloId === primerMod.codigo;
    if (!esPrimerModulo) return false;
    if (!claseId) return true;
    const maxClases = Math.max(1, Number(invitadoConfig?.clasesLiberadas ?? 1));

    // 1. Verificar por índice de tema (si el módulo está agrupado por temas)
    if (Array.isArray(primerMod.temas) && primerMod.temas.length > 0) {
      const idxTema = primerMod.temas.findIndex((t: any) =>
        Array.isArray(t?.clases) && t.clases.some((c: any) => c.id === claseId)
      );
      if (idxTema !== -1) return idxTema < maxClases;
    }

    // 2. Fallback por índice de clase directa
    const idxClase = primerMod.clases?.findIndex((c: any) => c.id === claseId) ?? -1;
    return idxClase >= 0 && idxClase < maxClases;
  };

  const seleccionarTema = (moduloId: string, temaObj: any) => {
    const primeraClase = temaObj?.clases?.[0];
    if (!puedeAccederClaseInvitado(moduloId, primeraClase?.id)) {
      mostrarAvisoBloqueado();
      return;
    }
    setExamenActivoModal(null);
    setTemarioMovilAbierto(false);
    setModuloActivo(moduloId);
    if (primeraClase) {
      setClaseActual(primeraClase);
      setParteSeleccionada(1);
      activarRecursoEnVisor('video_clase', 'Video de la Clase');
      marcarLeccionCompletadaAuto(primeraClase.id, moduloId);
    }
  };

  const seleccionarSesion = (moduloId: string, claseObj: ClaseCompleta) => {
    if (!puedeAccederClaseInvitado(moduloId, claseObj?.id)) {
      mostrarAvisoBloqueado();
      return;
    }
    setExamenActivoModal(null);
    setTemarioMovilAbierto(false);
    setModuloActivo(moduloId);
    setClaseActual(claseObj);
    setParteSeleccionada(1);
    activarRecursoEnVisor('video_clase', 'Video de la Clase');
    marcarLeccionCompletadaAuto(claseObj.id, moduloId);
  };

  const seleccionarClaseYParte = (moduloId: string, clase: ClaseCompleta, parteNum: number = 1) => {
    if (!puedeAccederClaseInvitado(moduloId, clase?.id)) {
      mostrarAvisoBloqueado();
      return;
    }
    setModuloActivo(moduloId);
    setTemarioMovilAbierto(false);
    setClaseActual(clase);
    setParteSeleccionada(parteNum);
    activarRecursoEnVisor('video_clase', clase.partes.length > 1 ? `Video de la Clase (Parte ${parteNum})` : 'Video de la Clase');
    marcarLeccionCompletadaAuto(clase.id, moduloId);
  };

  useEffect(() => {
    if (claseActual && !loading && !completadosMap[claseActual.id]) {
      marcarLeccionCompletadaAuto(claseActual.id, claseActual.moduloCodigo);
    }
  }, [claseActual, loading, completadosMap, marcarLeccionCompletadaAuto]);

  const irAAnterior = () => {
    if (itemAnterior) {
      seleccionarClaseYParte(itemAnterior.clase.moduloCodigo, itemAnterior.clase, itemAnterior.parte.numero);
    }
  };

  const irASiguiente = () => {
    if (itemSiguiente) {
      seleccionarClaseYParte(itemSiguiente.clase.moduloCodigo, itemSiguiente.clase, itemSiguiente.parte.numero);
    }
  };

  if (loading || !disponibilidadExamenesCargada || !claseActual || !parteActiva) {
    return <DashboardLoader />;
  }

  const moduloActualObj = diplomadoActual.modulos.find((m: any) => m.id === moduloActivo) || diplomadoActual.modulos[0];
  const leccionEstaCompletada = Boolean(
    completadosMap[claseActual.id] !== undefined
      ? completadosMap[claseActual.id]
      : (completadosMap[moduloActivo] || claseActual.completada)
  );

  return (
    <div className={`w-full h-full max-h-full flex flex-col overflow-hidden transition-colors duration-200 ${
      esOscuro ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
    }`}>
      
      {/* Top Bar FIJA EN EL ENCABEZADO */}
      <header className={`sticky top-0 z-30 h-14 sm:h-16 min-h-14 sm:min-h-16 max-h-14 sm:max-h-16 border-b px-3 sm:px-6 flex items-center justify-between shrink-0 backdrop-blur-md transition-colors ${
        esOscuro ? 'border-slate-800 bg-slate-900/95' : 'border-slate-200 bg-white/95'
      }`}>
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1 pr-2 sm:pr-3">
          <Link 
            href="/dashboard/diplomados"
            className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold transition-colors px-2.5 sm:px-3 py-1.5 rounded-xl border shrink-0 ${
              esOscuro 
                ? 'text-slate-400 hover:text-white bg-slate-800/50 border-slate-700/50' 
                : 'text-slate-600 hover:text-slate-900 bg-slate-100 border-slate-200 hover:bg-slate-200'
            }`}
            title="Volver"
          >
            <ArrowLeft className="w-4 h-4" /> 
            <span className="hidden sm:inline">Volver</span>
          </Link>
          <div className={`h-5 w-px hidden sm:block shrink-0 ${esOscuro ? 'bg-slate-800' : 'bg-slate-200'}`} />
          <div className="min-w-0">
            <h1 className={`text-xs sm:text-sm font-bold line-clamp-1 sm:line-clamp-2 leading-tight ${
              esOscuro ? 'text-white' : 'text-slate-900'
            }`}>
              {diplomadoActual.titulo}
            </h1>
          </div>
        </div>

        {/* Botón Temario: Con el mismo estilo e icono (PanelRight) en desktop y móvil */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                setModoCine(!modoCine);
              } else {
                setTemarioMovilAbierto(!temarioMovilAbierto);
              }
            }}
            className={`text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all cursor-pointer ${
              esOscuro
                ? 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-700'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
            title="Temario"
          >
            {/* Vista Desktop (≥ lg) */}
            <span className="hidden lg:flex items-center gap-1.5">
              {modoCine ? (
                <>
                  <PanelRightOpen className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>Mostrar temario</span>
                </>
              ) : (
                <>
                  <PanelRightClose className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>Ocultar temario</span>
                </>
              )}
            </span>

            {/* Vista Móvil (< lg) */}
            <span className="lg:hidden flex items-center gap-1.5">
              {temarioMovilAbierto ? (
                <>
                  <PanelRightClose className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span className="hidden sm:inline">Ocultar temario</span>
                </>
              ) : (
                <>
                  <PanelRightOpen className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span className="hidden sm:inline">Temario</span>
                </>
              )}
            </span>
          </button>
        </div>
      </header>

      {/* Layout Principal */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden relative">
        
        {/* ZONA PRINCIPAL DE REPRODUCCIÓN (70%) O ENTORNO DE EVALUACIÓN */}
        <div id="zona-reproductor-principal" className={`flex-1 lg:h-full min-h-0 p-3 sm:p-6 lg:p-10 ${modoCine ? 'lg:border-r-0' : 'lg:border-r'} ${
          examenActivoModal ? 'lg:overflow-hidden lg:flex lg:flex-col' : 'lg:overflow-y-auto space-y-6'
        } ${
          esOscuro ? 'lg:border-slate-800' : 'lg:border-slate-200'
        }`}>
          {examenActivoModal ? (
            /* ENTORNO DE EVALUACIÓN OFICIAL INTEGRADO (BARRA SUPERIOR CONTINUA + CUERPO) */
            <div
              className={`w-full shrink-0 lg:shrink lg:min-h-0 lg:max-h-full rounded-2xl overflow-x-clip lg:overflow-hidden shadow-lg border flex flex-col animate-in fade-in duration-200 ${
                esOscuro ? 'border-slate-800 bg-slate-900/90 text-white' : 'border-slate-300 bg-white text-slate-900'
              }`}
            >
              <ExamenBarraSuperior
                titulo={
                  /^M[ÓO]DULO\s+\d+$/i.test(examenActivoModal.moduloCodigo || '')
                    ? `Examen modular ${(examenActivoModal.moduloIdx + 1).toString().padStart(2, '0')}`
                    : (examenActivoModal.moduloCodigo
                        ? `Examen ${formatearCodigoModulo(examenActivoModal.moduloCodigo, examenActivoModal.moduloIdx)}`
                        : `Examen modular ${(examenActivoModal.moduloIdx + 1).toString().padStart(2, '0')}`)
                }
                esOscuro={esOscuro}
                enCuestionario={pasoModalExamen === 'cuestionario'}
                respondidas={Object.values(respuestasExamenDinamicas).filter(arr => arr && arr.length > 0).length}
                totalPreguntas={preguntasExamenDinamicas.length || configExamenActivo?.cantidad_preguntas || 0}
                tiempoRestanteSegundos={tiempoRestanteSegundos}
                tiempoFormateado={formatearTiempoDisponible(tiempoRestanteSegundos)}
              />

              {/* SEGUNDA PARTE: INDICACIONES / CARGADOR / PREGUNTAS / RESULTADO */}
              <div id="examen-cuerpo-scroll" className="p-5 sm:p-8 lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                {/* PASO 1: INDICACIONES PREVIAS AL EXAMEN */}
                {pasoModalExamen === 'indicaciones' && (
                  <ExamenIndicacionesPanel
                    esOscuro={esOscuro}
                    cargandoConfig={cargandoConfigExamen}
                    config={configExamenActivo}
                    tipo="diplomado"
                    onCancelar={() => setExamenActivoModal(null)}
                    onComenzar={comenzarExamenModulo}
                  />
                )}

                {/* PASO 2: CUESTIONARIO */}
                {pasoModalExamen === 'cuestionario' && (
                  <div className="space-y-5">
                    {cargandoPreguntasExamen ? (
                      <div className="py-14 text-center text-slate-400 space-y-3">
                        <Loader2 className="w-8 h-8 animate-spin mx-auto text-indigo-500" />
                        <p className="text-sm font-semibold">Cargando las preguntas oficiales de tu diplomado...</p>
                      </div>
                    ) : errorCargaExamen ? (
                      <div className="p-10 text-center space-y-3 border rounded-2xl border-dashed border-rose-300 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20">
                        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
                        <h4 className="font-bold text-sm text-rose-700 dark:text-rose-300">No se pudo cargar el examen</h4>
                        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                          {errorCargaExamen}
                        </p>
                        <button
                          type="button"
                          onClick={() => setExamenActivoModal(null)}
                          className="mt-2 text-xs font-bold px-4 py-2 bg-indigo-600 text-white rounded-xl cursor-pointer"
                        >
                          Volver a las clases
                        </button>
                      </div>
                    ) : preguntasExamenDinamicas.length === 0 ? (
                      <div className="p-10 text-center space-y-3 border rounded-2xl border-dashed border-slate-300 dark:border-slate-800">
                        <AlertCircle className="w-10 h-10 text-slate-400 mx-auto" />
                        <h4 className="font-bold text-sm">Examen en preparación</h4>
                        <p className="text-xs text-slate-500 max-w-md mx-auto">
                          Aún no se han publicado las preguntas para este módulo de tu diplomado. La coordinación académica las habilitará próximamente.
                        </p>
                        <button
                          type="button"
                          onClick={() => setExamenActivoModal(null)}
                          className="mt-2 text-xs font-bold px-4 py-2 bg-indigo-600 text-white rounded-xl cursor-pointer"
                        >
                          Volver a las clases
                        </button>
                      </div>
                    ) : (
                      <>
                        {preguntasExamenDinamicas.map((q, qIdx) => {
                          const esMultiple = q.tipo === 'multiple_select';
                          const seleccionadasActuales = respuestasExamenDinamicas[q.id] || [];

                          return (
                            <div
                              id={`pregunta-card-${q.id}`}
                              key={q.id}
                              className={`p-5 sm:p-6 rounded-2xl border space-y-3.5 transition-all ${
                                esOscuro ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50/60 border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                                  Pregunta {qIdx + 1} de {preguntasExamenDinamicas.length}
                                </span>

                                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                                  esMultiple 
                                    ? 'bg-purple-500/10 border-purple-500/30 text-purple-400' 
                                    : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-500 dark:text-indigo-400'
                                }`}>
                                  {esMultiple ? 'Selección múltiple' : 'Opción única'}
                                </span>
                              </div>

                              <h3 className="text-sm sm:text-base font-semibold leading-relaxed text-pretty">
                                {formatearTextoCientifico(q.pregunta)}
                              </h3>

                              <div className="space-y-2.5 pt-1">
                                {q.opciones.map((opt, optIndex) => {
                                  const optIdx = typeof opt.indice === 'number' ? opt.indice : optIndex;
                                  const seleccionada = seleccionadasActuales.includes(optIdx);

                                  return (
                                    <button
                                      key={optIdx}
                                      type="button"
                                      onClick={() => {
                                        setRespuestasExamenDinamicas(prev => {
                                          const prevList = prev[q.id] || [];
                                          let nextMap: Record<string, number[]>;
                                          if (esMultiple) {
                                            const yaEsta = prevList.includes(optIdx);
                                            const nueva = yaEsta
                                              ? prevList.filter(x => x !== optIdx)
                                              : [...prevList, optIdx];
                                            nextMap = { ...prev, [q.id]: nueva };
                                          } else {
                                            nextMap = { ...prev, [q.id]: [optIdx] };
                                          }
                                          actualizarRespuestasExamenActivo(
                                            dniAlumno || '71234567',
                                            codigoDipActual,
                                            examenActivoModal?.moduloCodigo || '',
                                            nextMap
                                          );
                                          return nextMap;
                                        });
                                      }}
                                      className={`w-full text-left p-3.5 sm:p-4 rounded-xl text-xs sm:text-sm flex items-center gap-3.5 transition-colors border cursor-pointer ${
                                        seleccionada
                                          ? 'bg-indigo-600/10 border-indigo-600 text-indigo-600 dark:text-indigo-300 font-semibold ring-1 ring-indigo-600'
                                          : esOscuro
                                            ? 'bg-slate-800/40 border-slate-800 hover:bg-slate-800/70 text-slate-300'
                                            : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      <div className={`size-5 rounded-${esMultiple ? 'md' : 'full'} border flex items-center justify-center shrink-0 mt-0.5 ${
                                        seleccionada
                                          ? 'border-indigo-600 bg-indigo-600 text-white'
                                          : esOscuro ? 'border-slate-600' : 'border-slate-300'
                                      }`}>
                                        {seleccionada && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                      </div>
                                      <span className="leading-relaxed flex-1 text-pretty">{formatearTextoCientifico(opt.text)}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}

                        {/* Botón de entrega al lado derecho */}
                        <div className="pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => rendirExamenModulo()}
                            disabled={guardandoExamen}
                            className="w-full sm:w-auto font-bold text-xs sm:text-sm px-6 py-3 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20 disabled:opacity-60"
                          >
                            {guardandoExamen ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Calificando...</span>
                              </>
                            ) : (
                              <>
                                <Award className="w-4 h-4" />
                                <span>Entregar examen</span>
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* PASO 3 y 4: RESULTADO / VER INTENTO PREVIO */}
                {(pasoModalExamen === 'resultado' || pasoModalExamen === 'ver_intento') && (() => {
                  const notaFinalMostrar =
                    pasoModalExamen === 'ver_intento'
                      ? (notasModulosMap[examenActivoModal.moduloCodigo] ?? resultadoExamen?.nota ?? 0)
                      : (resultadoExamen?.nota ?? 0);
                  const notaMinima = configExamenActivo?.nota_minima ?? 12;
                  const aprobadoMostrar =
                    pasoModalExamen === 'ver_intento'
                      ? notaFinalMostrar >= notaMinima
                      : Boolean(resultadoExamen?.aprobado);

                  return (
                    <ExamenResultadoYRetroalimentacion
                      esOscuro={esOscuro}
                      nota={notaFinalMostrar}
                      aprobado={aprobadoMostrar}
                      notaMinima={notaMinima}
                      detalles={detallesCalificacionExamen}
                      cargandoRetroalimentacion={cargandoRetroalimentacion}
                      mostrarRetroalimentacion={mostrarRetroalimentacion}
                      onToggleRetroalimentacion={() => setMostrarRetroalimentacion(prev => !prev)}
                      fechaInicio={tiempoRegistroExamen.inicio}
                      fechaFin={tiempoRegistroExamen.fin}
                      certificadoHref="/dashboard/certificados?tab=modulares"
                      whatsappSustitutorioHref={`https://wa.me/51980694497?text=${encodeURIComponent(`Hola EDUMIN, revisé mi intento en el examen modular ${(examenActivoModal.moduloIdx + 1).toString().padStart(2, '0')} con nota ${notaFinalMostrar}/20 y deseo pagar los S/ 25.00 para rendir el examen sustitutorio.`)}`}
                      formatearTexto={formatearTextoCientifico}
                    />
                  );
                })()}
              </div>
            </div>
          ) : (
            <>
          
          {/* CONTENEDOR INTEGRADO: BARRA DE CONTROL CONTINUA + VISOR MULTIMEDIA */}
          {(() => {
            if (!claseActual || !parteActiva) return null;

            // Determinar información del recurso activo
            let tituloRecurso = 'Grabación de la clase';
            let tipoRecurso: 'video' | 'pdf' | 'excel' | 'audio' | 'interactivo' | 'mapamental' | 'material' = 'video';
            let urlRecurso = (parteActiva.videoUrl || '').replace(/\/preview(\?.*)?$/, '/view');

            if (contenidoPrincipal !== 'video_clase') {
              const recMatch = parteActiva.recursos?.find(r => 
                (r.archivo && r.archivo === recursoUrlActivo) || 
                (r.url && r.url === recursoUrlActivo) ||
                (r.titulo && r.titulo === recursoActivoInfo)
              );

              if (recMatch) {
                tituloRecurso = recMatch.titulo;
                tipoRecurso = recMatch.tipo;
                urlRecurso = recMatch.archivo || recMatch.url || recursoUrlActivo;
              } else if (contenidoPrincipal === 'pdf_visor') {
                const recPdf = parteActiva.recursos?.find(r => r.tipo === 'pdf');
                tituloRecurso = recursoActivoInfo || recPdf?.titulo || 'Material en PDF';
                tipoRecurso = 'pdf';
                urlRecurso = recursoUrlActivo || recPdf?.archivo || recPdf?.url || '';
              } else if (contenidoPrincipal === 'resumen_video') {
                const recVid = parteActiva.recursos?.find(r => r.tipo === 'video');
                tituloRecurso = recursoActivoInfo || recVid?.titulo || 'Resumen en video';
                tipoRecurso = 'video';
                urlRecurso = recursoUrlActivo || recVid?.archivo || recVid?.url || parteActiva.videoUrl || '';
              } else if (contenidoPrincipal === 'resumen_audio') {
                const recAud = parteActiva.recursos?.find(r => r.tipo === 'audio');
                tituloRecurso = recursoActivoInfo || recAud?.titulo || 'Resumen en audio';
                tipoRecurso = 'audio';
                urlRecurso = recursoUrlActivo || recAud?.archivo || recAud?.url || '';
              } else if (contenidoPrincipal === 'resumen_interactivo') {
                const recInt = parteActiva.recursos?.find(r => r.tipo === 'interactivo');
                tituloRecurso = recursoActivoInfo || recInt?.titulo || 'Resumen interactivo';
                tipoRecurso = 'interactivo';
                urlRecurso = recursoUrlActivo || recInt?.archivo || recInt?.url || '';
              } else if (contenidoPrincipal === 'mapamental') {
                const recMap = parteActiva.recursos?.find(r => r.tipo === 'mapamental');
                tituloRecurso = recursoActivoInfo || recMap?.titulo || 'Mapa mental';
                tipoRecurso = 'mapamental';
                urlRecurso = recursoUrlActivo || recMap?.archivo || recMap?.url || '';
              }
            }

            const tieneRecursosAdicionales = (parteActiva.recursos && parteActiva.recursos.length > 0);

            return (
              <div className={`w-full shrink-0 rounded-2xl overflow-hidden shadow-lg border flex flex-col ${
                esOscuro ? 'border-slate-800 bg-slate-900/90' : 'border-slate-300 bg-white'
              }`}>
                {/* BARRA SUPERIOR CONTINUA DEL VISOR */}
                <div className={`px-3.5 sm:px-5 py-3 border-b flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                  esOscuro ? 'border-slate-800 bg-slate-950/80' : 'border-slate-200 bg-slate-50/90'
                }`}>
                  {/* LADO IZQUIERDO: RECURSO ACTUAL (ÍCONO + TÍTULO) */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`size-9 rounded-xl grid place-items-center shrink-0 ${
                      contenidoPrincipal === 'video_clase' ? 'bg-indigo-500/20 text-indigo-400' :
                      tipoRecurso === 'pdf' ? 'bg-rose-500/20 text-rose-500' :
                      tipoRecurso === 'material' ? 'bg-cyan-500/20 text-cyan-400' :
                      tipoRecurso === 'excel' ? 'bg-emerald-500/20 text-emerald-500' :
                      tipoRecurso === 'video' ? 'bg-amber-500/20 text-amber-400' :
                      tipoRecurso === 'audio' ? 'bg-purple-500/20 text-purple-400' :
                      tipoRecurso === 'interactivo' ? 'bg-emerald-500/20 text-emerald-400' :
                      tipoRecurso === 'mapamental' ? 'bg-teal-500/20 text-teal-400' :
                      'bg-cyan-500/20 text-cyan-400'
                    }`}>
                      {contenidoPrincipal === 'video_clase' && <Video className="w-4.5 h-4.5" />}
                      {contenidoPrincipal !== 'video_clase' && tipoRecurso === 'pdf' && <FileText className="w-4.5 h-4.5" />}
                      {contenidoPrincipal !== 'video_clase' && tipoRecurso === 'material' && <Folder className="w-4.5 h-4.5" />}
                      {contenidoPrincipal !== 'video_clase' && tipoRecurso === 'excel' && <Table className="w-4.5 h-4.5" />}
                      {contenidoPrincipal !== 'video_clase' && tipoRecurso === 'video' && <Clapperboard className="w-4.5 h-4.5" />}
                      {contenidoPrincipal !== 'video_clase' && tipoRecurso === 'audio' && <Headphones className="w-4.5 h-4.5" />}
                      {contenidoPrincipal !== 'video_clase' && tipoRecurso === 'interactivo' && <Sparkles className="w-4.5 h-4.5" />}
                      {contenidoPrincipal !== 'video_clase' && tipoRecurso === 'mapamental' && <Network className="w-4.5 h-4.5" />}
                    </div>
                    <div className="min-w-0">
                      <h3 className={`text-xs sm:text-sm font-bold truncate ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                        {tituloRecurso}
                      </h3>
                    </div>
                  </div>

                  {/* LADO DERECHO: ACCIONES Y SELECTOR */}
                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    {/* BOTÓN IR AL VIDEO PRINCIPAL (GRABACIÓN) */}
                    <button
                      type="button"
                      onClick={() => {
                        activarRecursoEnVisor('video_clase', 'Grabación de la clase');
                        setMenuFormatoAbierto(false);
                      }}
                      title="Ver grabación oficial en video"
                      className={`h-8 text-xs font-bold px-3 rounded-xl border flex items-center gap-1.5 transition-all cursor-pointer ${
                        contenidoPrincipal === 'video_clase'
                          ? 'bg-indigo-600 text-white border-indigo-500 shadow-2xs'
                          : esOscuro
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700 hover:text-white'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200 shadow-2xs hover:text-slate-900'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Grabación</span>
                    </button>

                    {/* SELECTOR DESPLEGABLE DE RECURSOS */}
                    {tieneRecursosAdicionales && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setMenuFormatoAbierto(!menuFormatoAbierto)}
                          className={`h-8 text-xs font-bold px-3 rounded-xl border flex items-center gap-1.5 transition-all cursor-pointer ${
                            menuFormatoAbierto || contenidoPrincipal !== 'video_clase'
                              ? 'bg-indigo-600 text-white border-indigo-500 shadow-2xs'
                              : esOscuro
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200 shadow-2xs'
                          }`}
                          title="Elegir otro recurso multimedia"
                        >
                          <span>Cambiar recurso</span>
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${menuFormatoAbierto ? 'rotate-180' : ''}`} />
                        </button>

                        {menuFormatoAbierto && (
                          <>
                            <div 
                              className="fixed inset-0 z-40" 
                              onClick={() => setMenuFormatoAbierto(false)} 
                            />
                            <div className={`absolute right-0 mt-2 w-64 max-h-80 overflow-y-auto rounded-2xl border backdrop-blur-xl shadow-2xl p-1.5 z-50 space-y-1 animate-in fade-in slide-in-from-top-2 duration-150 ${
                              esOscuro ? 'bg-slate-950/95 border-slate-800 text-white' : 'bg-white/95 border-slate-200 text-slate-900'
                            }`}>
                              <div className={`px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider border-b ${
                                esOscuro ? 'text-slate-400 border-slate-800' : 'text-slate-500 border-slate-100'
                              }`}>
                                Recursos disponibles
                              </div>

                              {/* Opción Grabación */}
                              <button
                                type="button"
                                onClick={() => {
                                  activarRecursoEnVisor('video_clase', 'Grabación de la clase');
                                  setMenuFormatoAbierto(false);
                                }}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-left ${
                                  contenidoPrincipal === 'video_clase'
                                    ? 'bg-indigo-600 text-white font-bold'
                                    : esOscuro ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-800 hover:bg-slate-100'
                                }`}
                              >
                                <Video className="w-4 h-4 text-indigo-400 shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <span className="block truncate font-bold">Grabación de la clase</span>
                                </div>
                                {contenidoPrincipal === 'video_clase' && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>

                              {/* Demás recursos de parteActiva */}
                              {parteActiva.recursos?.map((rec) => {
                                const visorTipo = 
                                  rec.tipo === 'video' ? 'resumen_video' :
                                  rec.tipo === 'audio' ? 'resumen_audio' :
                                  rec.tipo === 'interactivo' ? 'resumen_interactivo' :
                                  rec.tipo === 'mapamental' ? 'mapamental' : 'pdf_visor';
                                const esActivo = (contenidoPrincipal === visorTipo) && (
                                  recursoUrlActivo === (rec.archivo || rec.url) ||
                                  recursoActivoInfo === rec.titulo
                                );

                                return (
                                  <button
                                    key={rec.id}
                                    type="button"
                                    onClick={() => {
                                      activarRecursoEnVisor(visorTipo, rec.titulo || 'Recurso', rec.archivo || rec.url);
                                      setMenuFormatoAbierto(false);
                                    }}
                                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-left ${
                                      esActivo
                                        ? 'bg-indigo-600 text-white font-bold'
                                        : esOscuro ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-800 hover:bg-slate-100'
                                    }`}
                                  >
                                    <div className="shrink-0">
                                      {rec.tipo === 'pdf' && <FileText className="w-4 h-4 text-rose-400" />}
                                      {rec.tipo === 'material' && <Folder className="w-4 h-4 text-cyan-400" />}
                                      {rec.tipo === 'excel' && <Table className="w-4 h-4 text-emerald-400" />}
                                      {rec.tipo === 'video' && <Clapperboard className="w-4 h-4 text-amber-400" />}
                                      {rec.tipo === 'audio' && <Headphones className="w-4 h-4 text-purple-400" />}
                                      {rec.tipo === 'interactivo' && <Sparkles className="w-4 h-4 text-emerald-400" />}
                                      {rec.tipo === 'mapamental' && <Network className="w-4 h-4 text-teal-400" />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <span className="block truncate font-bold">{rec.titulo}</span>
                                    </div>
                                    {esActivo && <Check className="w-3.5 h-3.5 shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* BOTÓN VER EN NUEVA PESTAÑA */}
                    {urlRecurso && (
                      <a
                        href={urlRecurso}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir este recurso en una nueva pestaña"
                        className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
                          esOscuro
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700 hover:text-white'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200 shadow-2xs hover:text-slate-900'
                        }`}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>

                {/* ÁREA DE VISOR / IFRAME */}
                <div className="w-full aspect-video shrink-0 bg-black relative flex flex-col items-center justify-center">
                  {contenidoPrincipal === 'video_clase' && (
                    <iframe 
                      key={`${claseActual.id}-p${parteActiva.numero}`}
                      src={(parteActiva.videoUrl || '').replace(/\/view(\?.*)?$/, '/preview')} 
                      title={`${claseActual.tituloClase} - ${parteActiva.titulo}`}
                      className="w-full h-full border-0 absolute inset-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                    />
                  )}

                  {contenidoPrincipal !== 'video_clase' && (() => {
                    let url = recursoUrlActivo;
                    if (!url) {
                      if (contenidoPrincipal === 'pdf_visor') {
                        url = parteActiva.recursos.find(r => r.tipo === 'pdf')?.archivo || '';
                      } else if (contenidoPrincipal === 'resumen_video') {
                        url = parteActiva.recursos.find(r => r.tipo === 'video')?.archivo || parteActiva.videoUrl || '';
                      } else if (contenidoPrincipal === 'resumen_audio') {
                        url = parteActiva.recursos.find(r => r.tipo === 'audio')?.archivo || '';
                      } else if (contenidoPrincipal === 'resumen_interactivo') {
                        url = parteActiva.recursos.find(r => r.tipo === 'interactivo')?.archivo || '';
                      } else if (contenidoPrincipal === 'mapamental') {
                        url = parteActiva.recursos.find(r => r.tipo === 'mapamental')?.archivo || '';
                      }
                    }

                    if (!url) {
                      return (
                        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-400 bg-slate-950">
                          <p className="text-xs sm:text-sm">No hay enlace configurado para este recurso.</p>
                        </div>
                      );
                    }

                    const esAudioDirecto = contenidoPrincipal === 'resumen_audio' && /\.(mp3|wav|ogg|m4a|aac)(\?.*)?$/i.test(url);

                    if (esAudioDirecto) {
                      return (
                        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-950">
                          <div className={`w-full max-w-md p-6 rounded-2xl border text-center space-y-4 ${
                            esOscuro ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900 shadow-xl'
                          }`}>
                            <p className="text-xs sm:text-sm font-bold truncate">
                              {recursoActivoInfo || claseActual.tituloClase}
                            </p>
                            <audio controls autoPlay src={url} className="w-full mt-2" />
                          </div>
                        </div>
                      );
                    }

                    let embedUrl = url;
                    if (embedUrl.includes('drive.google.com') && embedUrl.includes('/view')) {
                      embedUrl = embedUrl.replace(/\/view(\?.*)?$/, '/preview');
                    }

                    return (
                      <iframe 
                        key={`${contenidoPrincipal}-${embedUrl}`}
                        src={embedUrl}
                        title={recursoActivoInfo || 'Recurso Multimedia'}
                        className="w-full h-full border-0 absolute inset-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                      />
                    );
                  })()}
                </div>
              </div>
            );
          })()}

          {/* SECCIÓN UNIFICADA: TEMA ACTIVO, SELECTOR DE PARTES Y NAVEGACIÓN */}
          {(() => {
            const partesDelTema = (temaActual && temaActual.clases && temaActual.clases.length > 0)
              ? temaActual.clases
              : (claseActual ? [claseActual] : []);
            const tituloMostrar = (temaActual?.titulo || claseActual.tituloClase || '').toUpperCase();

            return (
              <div className={`p-4 sm:p-5 shrink-0 rounded-2xl border transition-all space-y-4 ${
                esOscuro ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
              }`}>
                {/* Encabezado: Título en mayúsculas sin etiquetas redundantes */}
                <div className="flex items-center justify-between gap-2.5">
                  <h2 className={`text-sm sm:text-base font-bold leading-snug uppercase ${
                    esOscuro ? 'text-white' : 'text-slate-900'
                  }`}>
                    {tituloMostrar}
                  </h2>
                </div>

                {/* Selector de Partes con ancho fijo y flex-wrap (solo si el tema tiene más de 1 parte) */}
                {partesDelTema.length > 1 && (
                <div className="flex flex-wrap items-center gap-2.5 w-full">
                  {partesDelTema.map((claseItem: ClaseCompleta, pIdx: number) => {
                    const esParteActiva = claseActual?.id === claseItem.id;
                    const esParteCompletada = Boolean(completadosMap[claseItem.id]);

                    return (
                      <button
                        key={claseItem.id}
                        type="button"
                        onClick={() => seleccionarSesion(moduloActivo, claseItem)}
                        className={`w-32 sm:w-36 shrink-0 p-2.5 rounded-xl border flex items-center gap-2.5 transition-all cursor-pointer select-none ${
                          esParteActiva
                            ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm font-bold'
                            : esOscuro
                              ? 'bg-slate-800/80 border-slate-700/80 text-slate-200 hover:bg-slate-800'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <div className="shrink-0">
                          {esParteCompletada ? (
                            <CheckCircle2 
                              className={`w-4 h-4 shrink-0 ${
                                esParteActiva 
                                  ? '[&>circle]:fill-white [&>circle]:stroke-white [&>path]:stroke-indigo-600 [&>path]:stroke-[2.5]' 
                                  : '[&>circle]:fill-emerald-500 [&>circle]:stroke-emerald-500 [&>path]:stroke-white [&>path]:stroke-[2.5]'
                              }`} 
                              strokeWidth={2.2}
                            />
                          ) : (
                            <CheckCircle2 
                              className={`w-4 h-4 shrink-0 ${
                                esParteActiva 
                                  ? 'text-white/70' 
                                  : esOscuro ? 'text-slate-500' : 'text-slate-400'
                              }`} 
                              strokeWidth={1.8}
                            />
                          )}
                        </div>
                        <span className="text-xs font-bold truncate uppercase flex-1 text-left">
                          Parte {String(pIdx + 1).padStart(2, '0')}
                        </span>
                      </button>
                    );
                  })}
                </div>
                )}

                {/* Navegación secuencial de temas (Anterior / Contador de Temas / Siguiente) */}
                <div className="pt-1 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={irAAnterior}
                    disabled={!itemAnterior}
                    className={`inline-flex items-center justify-center gap-1.5 text-xs font-bold px-4 py-2 rounded-xl border transition-all shrink-0 cursor-pointer ${
                      itemAnterior
                        ? esOscuro
                          ? 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                          : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
                        : 'opacity-40 cursor-not-allowed text-slate-500 border-transparent'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" /> 
                    <span>Anterior</span>
                  </button>

                  <div className={`text-center text-xs font-semibold px-4 py-1.5 rounded-lg shrink-0 ${
                    esOscuro ? 'bg-slate-800/60 text-slate-400' : 'bg-slate-100 text-slate-600'
                  }`}>
                    Tema {numeroTemaActual} de {totalTemas}
                  </div>

                  <button
                    type="button"
                    onClick={irASiguiente}
                    disabled={!itemSiguiente}
                    className={`inline-flex items-center justify-center gap-1.5 text-xs font-bold px-4 py-2 rounded-xl border transition-all shrink-0 cursor-pointer ${
                      itemSiguiente
                        ? 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500 shadow-xs'
                        : 'opacity-40 cursor-not-allowed text-slate-500 border-transparent'
                    }`}
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()}

              {/* PESTAÑAS (TABS): RESUMEN Y RECURSOS */}
              <div className="mt-4">
                <div className={`flex flex-wrap items-center gap-2 border-b pb-3 ${
                  esOscuro ? 'border-slate-800' : 'border-slate-200'
                }`}>
                  {tieneResumen && (
                    <button
                      onClick={() => setTabActiva('resumen')}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                        tabActiva === 'resumen' 
                          ? 'bg-indigo-600 text-white shadow-sm' 
                          : esOscuro 
                            ? 'text-slate-400 hover:text-white hover:bg-slate-900' 
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      Resumen
                    </button>
                  )}
                  <button
                    onClick={() => setTabActiva('recursos')}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                      tabActiva === 'recursos' 
                        ? 'bg-indigo-600 text-white shadow-sm' 
                        : esOscuro 
                          ? 'text-slate-400 hover:text-white hover:bg-slate-900' 
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    Recursos multimedia
                  </button>
                </div>

            <div className="mt-5 text-sm leading-relaxed">
              
              {/* TAB RESUMEN */}
              {tabActiva === 'resumen' && tieneResumen && parteActiva.resumen && (
                <div className={`p-6 sm:p-7 rounded-2xl border space-y-6 ${
                  esOscuro ? 'bg-slate-900/60 border-slate-800 text-slate-300' : 'bg-white border-slate-200 text-slate-700 shadow-sm'
                }`}>
                  {/* SECCIÓN RESUMEN */}
                  {parteActiva.resumen.parrafo && (
                    <div className="space-y-2">
                      <h4 className={`text-xs font-black uppercase tracking-wider ${esOscuro ? 'text-indigo-400' : 'text-indigo-600'}`}>
                        Resumen:
                      </h4>
                      <p className={`text-xs sm:text-sm leading-relaxed ${esOscuro ? 'text-slate-200' : 'text-slate-700'}`}>
                        {parteActiva.resumen.parrafo}
                      </p>
                    </div>
                  )}

                  {/* SECCIÓN PUNTOS CLAVE */}
                  {parteActiva.resumen.temasClave && parteActiva.resumen.temasClave.length > 0 && (
                    <div className="space-y-3 pt-4 border-t border-slate-200/60 dark:border-slate-800/60">
                      <h4 className={`text-xs font-black uppercase tracking-wider ${esOscuro ? 'text-indigo-400' : 'text-indigo-600'}`}>
                        Puntos clave:
                      </h4>
                      <ul className="space-y-2.5">
                        {parteActiva.resumen.temasClave.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed">
                            <span className="text-indigo-500 font-bold text-base leading-none select-none shrink-0 mt-0.5">•</span>
                            <div className="flex-1">
                              {item.titulo ? (
                                <>
                                  <strong className={`font-bold ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                                    {item.titulo}:
                                  </strong>{' '}
                                  <span className={esOscuro ? 'text-slate-300' : 'text-slate-700'}>
                                    {item.descripcion}
                                  </span>
                                </>
                              ) : (
                                <span className={esOscuro ? 'text-slate-300' : 'text-slate-700'}>
                                  {item.descripcion}
                                </span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* TAB RECURSOS MULTIMEDIA Y DOCUMENTOS */}
              {tabActiva === 'recursos' && (
                <div className="space-y-3">
                  {/* 1. GRABACIÓN DE LA CLASE (SIEMPRE PRIMER RECURSO) */}
                  {(() => {
                    const esGrabacionActiva = contenidoPrincipal === 'video_clase';

                    return (
                      <div 
                        className={`flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border gap-4 transition-all ${
                          esGrabacionActiva
                            ? esOscuro
                              ? 'bg-indigo-950/40 border-indigo-700/60 ring-1 ring-indigo-500/30 shadow-sm'
                              : 'bg-indigo-50/70 border-indigo-300 ring-1 ring-indigo-400/30 shadow-sm'
                            : esOscuro 
                              ? 'bg-slate-900 border-slate-800 hover:border-slate-700' 
                              : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`size-10 rounded-xl grid place-items-center shrink-0 ${
                            esGrabacionActiva 
                              ? 'bg-indigo-600 text-white shadow-xs' 
                              : 'bg-indigo-500/20 text-indigo-500'
                          }`}>
                            <Video className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <h4 className={`font-bold text-xs sm:text-sm truncate ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                              Grabación de la clase
                            </h4>
                            <span className={`text-[11px] block truncate ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                              Clase magistral completa en video de alta definición.
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button 
                            type="button"
                            onClick={() => activarRecursoEnVisor('video_clase', 'Grabación de la clase')}
                            className={`h-9 text-xs font-bold px-3.5 rounded-xl flex items-center gap-1.5 transition-colors border cursor-pointer ${
                              esGrabacionActiva
                                ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                                : esOscuro ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" /> Ver en visor
                          </button>
                          <a 
                            href={parteActiva.videoUrl || '#'} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            title="Abrir en nueva pestaña"
                            className={`h-9 w-9 rounded-xl flex items-center justify-center transition-colors border cursor-pointer ${
                              esOscuro ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                            }`}
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        </div>
                      </div>
                    );
                  })()}

                  {/* RESTO DE RECURSOS MULTIMEDIA */}
                  {parteActiva.recursos && parteActiva.recursos.length > 0 ? (
                    parteActiva.recursos.map((rec) => {
                      const visorTipo = 
                        rec.tipo === 'video' ? 'resumen_video' :
                        rec.tipo === 'audio' ? 'resumen_audio' :
                        rec.tipo === 'interactivo' ? 'resumen_interactivo' :
                        rec.tipo === 'mapamental' ? 'mapamental' : 'pdf_visor';

                      const recUrl = rec.archivo || rec.url;
                      const esRecursoActivo = (contenidoPrincipal === visorTipo) && (
                        (Boolean(recursoUrlActivo) && recursoUrlActivo === recUrl) ||
                        (Boolean(recursoActivoInfo) && recursoActivoInfo === rec.titulo)
                      );

                      return (
                        <div 
                          key={rec.id}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border gap-4 transition-all ${
                            esRecursoActivo 
                              ? esOscuro
                                ? 'bg-indigo-950/40 border-indigo-700/60 ring-1 ring-indigo-500/30 shadow-sm'
                                : 'bg-indigo-50/70 border-indigo-300 ring-1 ring-indigo-400/30 shadow-sm'
                              : esOscuro 
                                ? 'bg-slate-900 border-slate-800 hover:border-slate-700' 
                                : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`size-10 rounded-xl grid place-items-center shrink-0 ${
                              esRecursoActivo
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : rec.tipo === 'pdf' ? 'bg-rose-500/20 text-rose-500' :
                                  rec.tipo === 'material' ? 'bg-cyan-500/20 text-cyan-500' :
                                  rec.tipo === 'excel' ? 'bg-emerald-500/20 text-emerald-500' :
                                  rec.tipo === 'video' ? 'bg-amber-500/20 text-amber-500' :
                                  rec.tipo === 'audio' ? 'bg-purple-500/20 text-purple-500' :
                                  rec.tipo === 'interactivo' ? 'bg-emerald-500/20 text-emerald-500' :
                                  rec.tipo === 'mapamental' ? 'bg-teal-500/20 text-teal-500' :
                                  'bg-cyan-500/20 text-cyan-500'
                            }`}>
                              {rec.tipo === 'pdf' && <FileText className="w-5 h-5" />}
                              {rec.tipo === 'material' && <Folder className="w-5 h-5" />}
                              {rec.tipo === 'excel' && <Table className="w-5 h-5" />}
                              {rec.tipo === 'video' && <Clapperboard className="w-5 h-5" />}
                              {rec.tipo === 'audio' && <Headphones className="w-5 h-5" />}
                              {rec.tipo === 'interactivo' && <Sparkles className="w-5 h-5" />}
                              {rec.tipo === 'mapamental' && <Network className="w-5 h-5" />}
                            </div>
                            <div className="min-w-0">
                              <h4 className={`font-bold text-xs sm:text-sm truncate ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                                {rec.titulo}
                              </h4>
                              <span className={`text-[11px] block truncate ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                                {rec.descripcion}
                              </span>
                            </div>
                          </div>

                          {/* ÚNICOS 2 BOTONES: VER EN VISOR Y NUEVA PESTAÑA */}
                          <div className="flex items-center gap-2 shrink-0">
                            <button 
                              type="button"
                              onClick={() => {
                                const visorTipo = 
                                  rec.tipo === 'video' ? 'resumen_video' :
                                  rec.tipo === 'audio' ? 'resumen_audio' :
                                  rec.tipo === 'interactivo' ? 'resumen_interactivo' :
                                  rec.tipo === 'mapamental' ? 'mapamental' : 'pdf_visor';
                                activarRecursoEnVisor(visorTipo, rec.titulo || 'Recurso', rec.archivo || rec.url);
                              }}
                              className={`h-9 text-xs font-bold px-3.5 rounded-xl flex items-center gap-1.5 transition-colors border cursor-pointer ${
                                esRecursoActivo
                                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                                  : esOscuro ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
                              }`}
                            >
                              <Eye className="w-3.5 h-3.5" /> Ver en visor
                            </button>
                            <a 
                              href={rec.archivo || rec.url || '#'} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              title="Abrir en nueva pestaña"
                              className={`h-9 w-9 rounded-xl flex items-center justify-center transition-colors border cursor-pointer ${
                                esOscuro ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                              }`}
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          </div>
                        </div>
                      );
                    })
                  ) : null}
                </div>
              )}

            </div>
          </div>
            </>
          )}

        </div>

        {/* BACKDROP OSCURO PARA TEMARIO FLOTANTE EN MÓVIL (< lg) */}
        {temarioMovilAbierto && (
          <div
            className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-xs lg:hidden transition-opacity duration-300 animate-in fade-in"
            onClick={() => setTemarioMovilAbierto(false)}
          />
        )}

        {/* SIDEBAR DERECHO (30% EN DESKTOP) / DRAWER FLOTANTE EN MÓVIL */}
        <aside className={`
          fixed inset-y-0 right-0 z-50 w-[85vw] max-w-sm flex flex-col shadow-2xl transition-transform duration-300 ease-in-out
          ${temarioMovilAbierto ? 'translate-x-0' : 'translate-x-full'}
          lg:static lg:z-auto lg:w-96 lg:translate-x-0 lg:shadow-none lg:border-l lg:h-full lg:overflow-y-auto
          ${modoCine ? 'lg:hidden' : 'lg:flex'}
          ${esOscuro ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}
        `}>
          {/* Header del temario con avance integrado y botón de cierre en móvil */}
          <div className={`p-4 sm:p-5 border-b shrink-0 sticky top-0 z-10 backdrop-blur-md ${
            esOscuro ? 'border-slate-800 bg-slate-900/95' : 'border-slate-200 bg-white/95 shadow-2xs'
          }`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className={`font-bold text-base ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                Temario del diplomado
              </h3>
              <button
                type="button"
                onClick={() => setTemarioMovilAbierto(false)}
                className="lg:hidden p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Cerrar temario"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {/* Barra de progreso real calculada */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className={esOscuro ? 'text-slate-400' : 'text-slate-500'}>
                  Avance
                </span>
                <span className={`font-semibold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>
                  {diplomadoActual.avancePorcentaje}% completado
                </span>
              </div>
              <div className={`w-full h-2 rounded-full overflow-hidden ${esOscuro ? 'bg-slate-800' : 'bg-slate-200'}`}>
                <div 
                  className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                  style={{ width: `${diplomadoActual.avancePorcentaje}%` }}
                />
              </div>
            </div>
          </div>

          {/* Lista Continua de Módulos y Clases (Directo en la columna, separados por línea divisoria completa) */}
          <div className="divide-y divide-slate-200 dark:divide-slate-800 pb-8">
            {diplomadoActual.modulos.map((mod: any, modIdx: number) => {
              const totalClasesMod = mod.clases?.length || 0;
              const estaModCompletado = Boolean(completadosMap[mod.codigo] || mod.completado);
              const completadasMod = estaModCompletado
                ? totalClasesMod
                : (mod.clases || []).filter((c: any) => Boolean(completadosMap[c.id])).length;
              const esModTotalmenteCompletado = estaModCompletado || (totalClasesMod > 0 && completadasMod === totalClasesMod);

              return (
                <div key={mod.id} className="p-4 space-y-3">
                  {/* Encabezado del Módulo: Fila 1 = Código y Contador | Fila 2 = Título Completo */}
                  <div className="space-y-1 pb-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest">
                        {formatearCodigoModulo(mod.codigo, modIdx).toUpperCase()}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0">
                        <span>{`${completadasMod}/${totalClasesMod} clases`}</span>
                        {esModTotalmenteCompletado && (
                          <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" strokeWidth={2.8} />
                        )}
                      </span>
                    </div>
                    <h4 className={`font-bold text-xs leading-snug uppercase ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                      {(mod.nombre || '').toUpperCase()}
                    </h4>
                  </div>

                  {/* Lista de Temas */}
                  {mod.temas && mod.temas.length > 0 ? (
                    <div className="space-y-2 pt-1">
                      {mod.temas.map((tema: any, temaIdx: number) => {
                        const temaClases = tema.clases || [];
                        const esTemaCompletado = temaClases.length > 0 && temaClases.every((c: any) => Boolean(completadosMap[c.id] || completadosMap[mod.codigo]));
                        const esTemaSeleccionado = !examenActivoModal && (temaActual?.id === tema.id);
                        const maxTemasInv = Math.max(1, Number(invitadoConfig?.clasesLiberadas ?? 1));
                        const bloqueadoInvitado = esModoInvitadoActivo && (modIdx > 0 || temaIdx >= maxTemasInv);

                        return (
                          <button
                            key={tema.id}
                            type="button"
                            onClick={() => {
                              if (bloqueadoInvitado) {
                                mostrarAvisoBloqueado();
                                return;
                              }
                              seleccionarTema(mod.id, tema);
                            }}
                            className={`w-full text-left p-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold transition-all border cursor-pointer ${
                              esTemaSeleccionado
                                ? 'bg-indigo-600 text-white border-indigo-500 shadow-md font-bold'
                                : esOscuro
                                  ? 'bg-slate-800/60 border-slate-700/60 text-slate-200 hover:bg-slate-800'
                                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 shadow-2xs'
                            }`}
                          >
                            <div className="shrink-0">
                              {esTemaCompletado ? (
                                <CheckCircle2 className={`w-4 h-4 shrink-0 ${
                                  esTemaSeleccionado 
                                    ? '[&>circle]:fill-white [&>circle]:stroke-white [&>path]:stroke-indigo-600 [&>path]:stroke-[2.5]' 
                                    : '[&>circle]:fill-emerald-500 [&>circle]:stroke-emerald-500 [&>path]:stroke-white [&>path]:stroke-[2.5]'
                                }`} strokeWidth={2.2} />
                              ) : (
                                <CheckCircle2 className={`w-4 h-4 shrink-0 ${
                                  esTemaSeleccionado ? 'text-white/70' : esOscuro ? 'text-slate-500' : 'text-slate-400'
                                }`} strokeWidth={1.8} />
                              )}
                            </div>
                            <span className="truncate text-xs font-bold leading-tight uppercase flex-1 min-w-0">
                              {(tema.titulo || '').toUpperCase()}
                            </span>
                          </button>
                        );
                      })}

                    </div>
                  ) : (
                    <div className="space-y-1">
                      {mod.clases.map((clase: ClaseCompleta, claseIdx: number) => {
                        const esClaseSeleccionada = !examenActivoModal && (claseActual?.id === clase.id);
                        const estaCompletada = estaModCompletado || Boolean(completadosMap[clase.id]);
                        const maxClasesInv = Math.max(1, Number(invitadoConfig?.clasesLiberadas ?? 1));
                        const bloqueadoInvitado = esModoInvitadoActivo && (modIdx > 0 || claseIdx >= maxClasesInv);

                        return (
                          <button 
                            key={clase.id} 
                            onClick={() => {
                              if (bloqueadoInvitado) {
                                mostrarAvisoBloqueado();
                                return;
                              }
                              seleccionarClaseYParte(mod.id, clase, 1);
                            }}
                            className={`w-full p-2.5 rounded-xl flex items-center gap-2.5 text-left transition-all cursor-pointer border ${
                              esClaseSeleccionada 
                                ? 'bg-indigo-600 text-white border-indigo-500 shadow-md font-bold'
                                : esOscuro 
                                  ? 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border-transparent' 
                                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-transparent'
                            }`}
                          >
                            <div className="shrink-0">
                              {estaCompletada ? (
                                <CheckCircle2 className={`w-4 h-4 shrink-0 ${
                                  esClaseSeleccionada 
                                    ? '[&>circle]:fill-white [&>circle]:stroke-white [&>path]:stroke-indigo-600 [&>path]:stroke-[2.5]' 
                                    : '[&>circle]:fill-emerald-500 [&>circle]:stroke-emerald-500 [&>path]:stroke-white [&>path]:stroke-[2.5]'
                                }`} strokeWidth={2.2} />
                              ) : (
                                <CheckCircle2 className={`w-4 h-4 shrink-0 ${
                                  esClaseSeleccionada 
                                    ? 'text-white/70' 
                                    : (esOscuro ? 'text-slate-500' : 'text-slate-400')
                                }`} strokeWidth={1.8} />
                              )}
                            </div>
                            <span className="text-xs leading-snug line-clamp-2 uppercase font-medium flex-1 min-w-0">
                              {clase.tituloClase?.toUpperCase()}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}                  {/* Fila del Examen del Módulo o Certificación Directa */}
                  {(() => {
                    if (!disponibilidadExamenesCargada) return null;

                    // Si el módulo no aplica examen o no tiene evaluación asignada (certificación directa)
                    const tieneExamen = esModuloConExamenDisponible(mod.codigo);
                    if (!tieneExamen && notasModulosMap[mod.codigo] === undefined) {
                      return (
                        <div 
                          className={`mt-2 p-3 rounded-xl border transition-all select-none space-y-2.5 ${
                            esModTotalmenteCompletado
                              ? (esOscuro ? 'bg-emerald-950/20 border-emerald-800/40 text-emerald-200' : 'bg-emerald-50/80 border-emerald-200 text-emerald-900')
                              : (esOscuro ? 'bg-slate-800/60 border-slate-700/60 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800')
                          }`}
                        >
                          {/* Fila 1: Icono + Título + Subtítulo */}
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`size-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                              esModTotalmenteCompletado
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-blue-500/15 text-blue-500'
                            }`}>
                              <Award className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className={`text-xs font-bold block truncate uppercase ${
                                esOscuro ? 'text-slate-100' : 'text-slate-800'
                              }`}>
                                Certificación {formatearCodigoModulo(mod.codigo, modIdx)}
                              </span>
                              <span className="text-[11px] block font-medium truncate text-slate-400">
                                {esModTotalmenteCompletado
                                  ? 'Clases completadas · Certificado listo'
                                  : 'Certificación directa · Sin examen'
                                }
                              </span>
                            </div>
                          </div>

                          {/* Fila 2: Botón Ver certificado */}
                          <div className={`pt-2 border-t flex items-center gap-2 ${
                            esOscuro ? 'border-slate-700/60' : 'border-slate-200'
                          }`}>
                            {esModTotalmenteCompletado ? (
                              <Link
                                href="/dashboard/certificados?tab=modulares"
                                className="w-full inline-flex items-center justify-center gap-1.5 font-bold text-xs px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs transition-colors"
                              >
                                <Award className="w-3.5 h-3.5 shrink-0" />
                                <span>Ver certificado</span>
                              </Link>
                            ) : (
                              <button
                                type="button"
                                disabled
                                className="w-full inline-flex items-center justify-center gap-1.5 font-semibold text-xs px-3 py-1.5 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300/40 dark:border-slate-700/40"
                              >
                                <Award className="w-3.5 h-3.5 shrink-0" />
                                <span>Ver certificado</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }

                    const modKeyCfg = formatearCodigoModulo(mod.codigo, modIdx);
                    const cfgMod = configsModulosMap[mod.codigo] || configsModulosMap[modKeyCfg] || null;
                    const intentosMod = cfgMod?.intentos_permitidos ?? 1;
                    const minutosMod = cfgMod?.tiempo_minutos ?? 30;
                    const notaMinimaMod = cfgMod?.nota_minima ?? 12;

                    const esExamenActivo = Boolean(examenActivoModal && (
                      examenActivoModal.moduloCodigo === mod.codigo || 
                      examenActivoModal.moduloCodigo === mod.id ||
                      examenActivoModal.moduloIdx === modIdx
                    ));
                    const examenRendidoMod = notasModulosMap[mod.codigo] !== undefined;
                    const examenDesaprobadoMod = examenRendidoMod && notasModulosMap[mod.codigo] < notaMinimaMod;

                    return (
                      <div 
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (notasModulosMap[mod.codigo] !== undefined) {
                            abrirVerIntento(mod.codigo, mod.nombre, modIdx);
                          } else {
                            abrirModalExamen(mod.codigo, mod.nombre, modIdx);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (notasModulosMap[mod.codigo] !== undefined) {
                              abrirVerIntento(mod.codigo, mod.nombre, modIdx);
                            } else {
                              abrirModalExamen(mod.codigo, mod.nombre, modIdx);
                            }
                          }
                        }}
                        className={`mt-2 p-3 rounded-xl border transition-all cursor-pointer select-none space-y-2.5 ${
                        esExamenActivo
                          ? (examenDesaprobadoMod
                              ? 'bg-rose-600 text-white border-rose-600 shadow-md font-bold'
                              : 'bg-amber-500 text-white border-amber-500 shadow-md font-bold')
                          : esOscuro 
                            ? 'bg-slate-800/60 border-slate-700/60 text-slate-200 hover:bg-slate-800 shadow-2xs' 
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 shadow-2xs'
                      }`}>
                        {/* Fila Superior: Icono + Título + Subtítulo / Botón Rendir Examen */}
                        <div className="flex items-center justify-between gap-2.5 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className={`size-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                              esExamenActivo
                                ? 'bg-white/20 text-white'
                                : examenDesaprobadoMod
                                  ? 'bg-rose-500/15 text-rose-500'
                                  : 'bg-amber-500/15 text-amber-500'
                            }`}>
                              <FileText className={`w-4 h-4 ${esExamenActivo ? 'text-white' : ''}`} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className={`text-xs font-bold block truncate uppercase ${
                                esExamenActivo
                                  ? 'text-white'
                                  : esOscuro ? 'text-slate-100' : 'text-slate-800'
                              }`}>
                                {/^M[ÓO]DULO\s+\d+$/i.test(modKeyCfg)
                                  ? `EXAMEN MODULAR ${(modIdx + 1).toString().padStart(2, '0')}`
                                  : `EXAMEN ${modKeyCfg}`}
                              </span>
                              <span className={`text-[11px] block font-medium truncate ${
                                esExamenActivo
                                  ? 'text-white/80'
                                  : examenDesaprobadoMod
                                    ? 'text-rose-500 dark:text-rose-400'
                                    : 'text-slate-400'
                              }`}>
                                {notasModulosMap[mod.codigo] !== undefined
                                  ? `Nota: ${notasModulosMap[mod.codigo].toString().padStart(2, '0')}/20 · ${examenDesaprobadoMod ? 'Desaprobado' : 'Aprobado'}`
                                  : `${intentosMod} ${intentosMod === 1 ? 'intento' : 'intentos'} · ${minutosMod} min`
                                }
                              </span>
                            </div>
                          </div>

                          {notasModulosMap[mod.codigo] === undefined && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                abrirModalExamen(mod.codigo, mod.nombre, modIdx);
                              }}
                              className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all flex items-center justify-center shrink-0 cursor-pointer ${
                                esExamenActivo
                                  ? 'bg-white text-amber-600 hover:bg-amber-50 shadow-xs'
                                  : 'bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/20 shadow-sm'
                              }`}
                            >
                              <span>Rendir examen</span>
                            </button>
                          )}
                        </div>

                        {/* Fila Inferior: Botones de Acción (Cuando el examen ya fue rendido) */}
                        {notasModulosMap[mod.codigo] !== undefined && (
                          <div className={`pt-2 border-t flex items-center gap-2 ${
                            esExamenActivo 
                              ? 'border-white/20' 
                              : esOscuro ? 'border-slate-700/60' : 'border-slate-200'
                          }`}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                abrirVerIntento(mod.codigo, mod.nombre, modIdx);
                              }}
                              className={`flex-1 text-xs font-bold px-2.5 py-1.5 rounded-xl border transition-colors flex items-center justify-center gap-1.5 cursor-pointer truncate ${
                                esExamenActivo
                                  ? (examenDesaprobadoMod
                                      ? 'bg-white text-rose-600 border-white hover:bg-rose-50 shadow-xs'
                                      : 'bg-white text-amber-600 border-white hover:bg-amber-50 shadow-xs')
                                  : esOscuro 
                                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700' 
                                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 shadow-2xs'
                              }`}
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">Ver intento</span>
                            </button>

                            {!examenDesaprobadoMod ? (
                              <Link
                                href="/dashboard/certificados?tab=modulares"
                                onClick={(e) => e.stopPropagation()}
                                className={`flex-1 inline-flex items-center justify-center gap-1.5 font-bold text-xs px-2.5 py-1.5 rounded-xl border transition-colors shadow-2xs cursor-pointer truncate ${
                                  esExamenActivo
                                    ? 'bg-white text-amber-600 border-white hover:bg-amber-50 shadow-xs'
                                    : 'bg-amber-500 hover:bg-amber-600 border-amber-500 text-white shadow-amber-500/20 shadow-sm'
                                }`}
                                title="Descargar certificado modular"
                              >
                                <Award className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">Ver certificado</span>
                              </Link>
                            ) : (
                              <a
                                href={`https://wa.me/51980694497?text=${encodeURIComponent(`Hola EDUMIN, desaprobé el Examen Modular ${(modIdx + 1).toString().padStart(2, '0')} en ${diplomadoActual.titulo}. Deseo solicitar el Examen Sustitutorio.`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className={`flex-1 inline-flex items-center justify-center gap-1 font-bold text-xs px-2 py-1.5 rounded-xl border transition-colors shadow-2xs truncate ${
                                  esExamenActivo
                                    ? 'bg-white text-rose-600 border-white hover:bg-rose-50 shadow-xs'
                                    : 'bg-rose-600 hover:bg-rose-700 border-rose-600 text-white shadow-rose-600/20 shadow-sm'
                                }`}
                                title="Pagar examen sustitutorio"
                              >
                                <span className="truncate">Pagar sustitutorio</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </aside>

      </div>

      <EncuestaModal
        abierto={Boolean(encuestaModuloModal)}
        modelo={encuestaModuloModal?.modelo || null}
        tipoPrograma={encuestaModuloModal?.tipoPrograma || 'MODULO'}
        programaCodigo={codigoDipActual || diplomadoId}
        programaTitulo={diplomadoActual?.titulo || ''}
        moduloTitulo={encuestaModuloModal?.tipoPrograma === 'DIPLOMADO' ? undefined : encuestaModuloModal?.moduloTitulo}
        obligatoria={false}
        onClose={() => setEncuestaModuloModal(null)}
        onEnviada={() => setEncuestaModuloModal(null)}
      />
    </div>
  );
}
