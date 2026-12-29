'use client';

import React, { useState, useEffect } from 'react';
import { formatearFechaVisual, resolverFechaVencimiento } from '@/lib/utils/fechasCuotas';
import { HabilitarCertificadoModal } from '@/components/admin/habilitar-certificado-modal';
import { PaqueteDefinicion } from '@/lib/types/paquetes';
import { METODOS_PAGO } from '@/lib/utils/metodosPago';
import { filtrarNumeroDocumento, normalizarTipoDocumento, validarNumeroDocumento } from '@/lib/utils/documento';
import {
  LISTA_PAISES,
  DEPARTAMENTOS_PERU,
  parsearResidencia,
  formatearResidenciaGuardar,
  formatearCelularVisual,
  tieneCodigoPaisCelular,
} from '@/lib/utils/paisesYRegiones';
import { 
  X, Calendar, Plus, Settings, CreditCard, CheckCircle2, RefreshCw, 
  FileText, Download, Award, Send, AlertTriangle, Check, Coins, Receipt, Wallet,
  User, UserCheck, Phone, Mail, Sparkles, BookOpen, Clock, ShieldAlert,
  ChevronRight, Layers, Lock, Unlock, Trash2, ChevronDown, ChevronUp,
  ExternalLink, Copy, KeyRound, Eye, EyeOff, Activity, ShieldCheck, Pencil
} from 'lucide-react';

interface Ficha360ModalProps {
  alumnoSeleccionado: any;
  catalogoDiplomados: any[];
  onClose: () => void;
  onOpenEditCronograma?: () => void;
  onAbrirCronograma?: (cred?: any) => void;
  onSetPagoParaAnular: (pag: any) => void;
  onRegistrarPago: (cuotaIdxParam?: number, cargoExtraParam?: { concepto: string; monto: number }, datosExtraParam?: { nro_recibo?: string; nro_operacion?: string; fecha_pago?: string }) => Promise<void>;
  montoPago: string;
  setMontoPago: (val: string) => void;
  comprobante: string;
  setComprobante: (val: string) => void;
  metodo: string;
  setMetodo: (val: string) => void;
  cargandoPago: boolean;
  mensaje: { texto: string; tipo: 'exito' | 'error' } | null;
  selectedCreditoIdx: number;
  setSelectedCreditoIdx: (idx: number) => void;
  onSetPagoIdParaValidar: (id: string | null) => void;
  onSetReciboImprimir: (pag: any) => void;
  onEnviarAlertaWhatsApp: () => Promise<void>;
  enviandoAlertaWhatsApp: boolean;
  onRefetchEstudiantes?: (forceRefresh?: boolean) => void | Promise<void>;
  siguienteRecibo?: string;
  paquetesConfig?: Record<string, PaqueteDefinicion>;
}

export default function Ficha360Modal({
  alumnoSeleccionado,
  catalogoDiplomados,
  onClose,
  onOpenEditCronograma,
  onAbrirCronograma,
  onSetPagoParaAnular,
  onRegistrarPago,
  montoPago,
  setMontoPago,
  comprobante,
  setComprobante,
  metodo,
  setMetodo,
  cargandoPago,
  mensaje,
  selectedCreditoIdx,
  setSelectedCreditoIdx,
  onSetPagoIdParaValidar,
  onSetReciboImprimir,
  onEnviarAlertaWhatsApp,
  enviandoAlertaWhatsApp,
  onRefetchEstudiantes,
  siguienteRecibo,
  paquetesConfig
}: Ficha360ModalProps) {
  // Pestañas modernas
  const [modalTab, setModalTab] = useState<'datos' | 'cronograma' | 'certificaciones' | 'creditos' | 'academico' | 'retencion' | 'cuenta'>('datos');

  // Catálogo dinámico de paquetes para el selector de paquete contratado
  const [paquetesLocales, setPaquetesLocales] = useState<Record<string, PaqueteDefinicion>>(paquetesConfig || {});

  useEffect(() => {
    if (paquetesConfig && Object.keys(paquetesConfig).length > 0) {
      setPaquetesLocales(paquetesConfig);
    } else {
      fetch('/api/admin/configuracion-paquetes')
        .then(r => r.json())
        .then(data => {
          const map = data?.paquetes && typeof data.paquetes === 'object' ? data.paquetes : data;
          if (map && typeof map === 'object' && Object.keys(map).length > 0) {
            setPaquetesLocales(map);
          }
        })
        .catch(() => {});
    }
  }, [paquetesConfig]);

  // Estado para edición de datos del estudiante
  const [editNombres, setEditNombres] = useState<string>('');
  const [editApellidos, setEditApellidos] = useState<string>('');
  const [editTipoDoc, setEditTipoDoc] = useState<string>('DNI');
  const [editDni, setEditDni] = useState<string>('');
  const [editEmail, setEditEmail] = useState<string>('');
  const [editTelefono, setEditTelefono] = useState<string>('');
  const [editFechaNacimiento, setEditFechaNacimiento] = useState<string>('');
  const [editResPais, setEditResPais] = useState<string>('');
  const [editResDepartamento, setEditResDepartamento] = useState<string>('');
  const [editResCiudad, setEditResCiudad] = useState<string>('');
  const [editPaquete, setEditPaquete] = useState<string>('');
  const [editProrroga, setEditProrroga] = useState<string>('');
  const [fechaPagoForm, setFechaPagoForm] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [guardandoPerfil, setGuardandoPerfil] = useState<boolean>(false);
  const [mensajePerfil, setMensajePerfil] = useState<{ texto: string; tipo: 'exito' | 'error' } | null>(null);

  // Estado para certificaciones emitidas del estudiante
  const [certificaciones, setCertificaciones] = useState<any[]>([]);
  const [cargandoCerts, setCargandoCerts] = useState<boolean>(false);
  const [codigoCopiado, setCodigoCopiado] = useState<string | null>(null);

  // Estado para modal compartido de "Habilitar certificado" en Ficha 360
  const [modalHabilitarCertAbierto, setModalHabilitarCertAbierto] = useState<boolean>(false);
  const [exitoCert360, setExitoCert360] = useState<string | null>(null);
  const [filtroTipoCert360, setFiltroTipoCert360] = useState<'TODOS' | 'MODULAR' | 'DIPLOMA' | 'CURSO_TALLER' | 'ADICIONAL'>('TODOS');

  // Estado para gestión de créditos EDUMIN adicionales
  const [extraDip, setExtraDip] = useState<number>(0);
  const [extraCur, setExtraCur] = useState<number>(0);
  const [guardandoCreditosExtra, setGuardandoCreditosExtra] = useState<boolean>(false);
  const [mensajeCreditosExtra, setMensajeCreditosExtra] = useState<{ texto: string; tipo: 'exito' | 'error' } | null>(null);

  // Sub-filtro para Avance Académico: 'todos' | 'diplomados' | 'cursos' | 'talleres'
  const [filtroAcademico, setFiltroAcademico] = useState<'todos' | 'diplomados' | 'cursos' | 'talleres'>('todos');

  // Estado local para módulo de Cargos Extras
  const [conceptoExtra, setConceptoExtra] = useState<string>('Examen Sustitutorio');
  const [montoExtra, setMontoExtra] = useState<string>('25.00');
  const [nroReciboExtra, setNroReciboExtra] = useState<string>('');
  const [nroOperacionExtra, setNroOperacionExtra] = useState<string>('');
  const [metodoExtra, setMetodoExtra] = useState<string>('Yape / Plin');
  const [mostrarFormContrato, setMostrarFormContrato] = useState(false);
  const [paqueteContrato, setPaqueteContrato] = useState('ILIMITADO');
  const [cuotasContrato, setCuotasContrato] = useState(3);
  const [montoContrato, setMontoContrato] = useState('1500');
  const [fechaCompraContrato, setFechaCompraContrato] = useState(new Date().toISOString().slice(0, 10));
  const [guardandoContrato, setGuardandoContrato] = useState(false);
  const [mensajeContrato, setMensajeContrato] = useState<{ texto: string; tipo: 'exito' | 'error' } | null>(null);

  // Estado para formulario colapsable de pago manual y cargo extra
  const [mostrarFormPago, setMostrarFormPago] = useState<boolean>(false);
  const [mostrarFormCargoExtra, setMostrarFormCargoExtra] = useState<boolean>(false);
  const [cuotaIdxSeleccionada, setCuotaIdxSeleccionada] = useState<number | null>(null);
  const [nroOperacion, setNroOperacion] = useState<string>('');
  const [fotoError, setFotoError] = useState<boolean>(false);

  // Estado para pestaña Gestión de cuenta
  const [nuevaPassword, setNuevaPassword] = useState<string>('');
  const [mostrarPassword, setMostrarPassword] = useState<boolean>(false);
  const [exigirCambioPassword, setExigirCambioPassword] = useState<boolean>(false);
  const [guardandoPassword, setGuardandoPassword] = useState<boolean>(false);
  const [cambiandoEstadoCuenta, setCambiandoEstadoCuenta] = useState<boolean>(false);
  const [cuentaBloqueadaLocal, setCuentaBloqueadaLocal] = useState<boolean>(Boolean(alumnoSeleccionado?.bloqueado));
  const [mensajeCuenta, setMensajeCuenta] = useState<{ texto: string; tipo: 'exito' | 'error' } | null>(null);
  const [mostrarConfirmarEliminar, setMostrarConfirmarEliminar] = useState<boolean>(false);
  const [dniConfirmacionEliminar, setDniConfirmacionEliminar] = useState<string>('');
  const [eliminandoPerfil, setEliminandoPerfil] = useState<boolean>(false);

  useEffect(() => {
    setFotoError(false);
    setNuevaPassword('');
    setMostrarPassword(false);
    setExigirCambioPassword(false);
    setMensajeCuenta(null);
    setCuentaBloqueadaLocal(Boolean(alumnoSeleccionado?.bloqueado));
    setMostrarConfirmarEliminar(false);
    setDniConfirmacionEliminar('');
    setEliminandoPerfil(false);
  }, [alumnoSeleccionado?.id, alumnoSeleccionado?.bloqueado]);

  const supabasePublicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://wluuomwkxywpfotbngwf.supabase.co';
  const fotoEstudiante = (!fotoError && alumnoSeleccionado?.foto_perfil)
    ? alumnoSeleccionado.foto_perfil
    : (!fotoError && alumnoSeleccionado?.id 
        ? `${supabasePublicUrl}/storage/v1/object/public/avatars/${alumnoSeleccionado.id}/avatar.jpg`
        : null);

  // Al abrir la Ficha 360 de un estudiante, seleccionar automáticamente el primer pagaré con deuda pendiente (sin alterar el orden de las pestañas)
  useEffect(() => {
    if (!alumnoSeleccionado?.id) return;
    const creditos = alumnoSeleccionado.creditos || [];
    const idxConDeuda = creditos.findIndex((c: any) => Number(c.total_deuda ?? 0) > 0);
    if (idxConDeuda >= 0) {
      setSelectedCreditoIdx(idxConDeuda);
    } else {
      setSelectedCreditoIdx(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alumnoSeleccionado?.id]);

  // Actualizar monto sugerido según la cuota pendiente del estudiante al abrir o cambiar de crédito
  useEffect(() => {
    if (alumnoSeleccionado) {
      const creditos = alumnoSeleccionado.creditos || [];
      const cred = creditos[selectedCreditoIdx] || creditos[0];
      if (cred) {
        const cuotasRaw = cred.cuotas || [];
        const planRaw = cred.plan_cuotas || null;
        const activas = cuotasRaw
          .map((val: string, idx: number) => ({ val, idx }))
          .filter((item: { val: string; idx: number }) => item.val !== 'no corresponde');
        const totalCuotas = Math.max(1, activas.length);
        const basePlan = Math.round(Number(cred.monto || 0) / totalCuotas);

        // Buscar la primera cuota pendiente considerando plan_cuotas guardado o distribución del saldo
        const montoCred = Number(cred.monto || 0);
        const pendientes = activas.map(({ val, idx }: { val: string; idx: number }) => {
          let plan = basePlan;
          if (planRaw?.[idx] && planRaw[idx] !== 'no corresponde') {
            plan = Number(planRaw[idx]) || basePlan;
          } else {
            const cuota1Pagada = Number(cuotasRaw[0]) || 0;
            if (activas.length > 1 && cuota1Pagada > 0 && cuota1Pagada < montoCred) {
              if (idx === 0) {
                plan = cuota1Pagada;
              } else {
                const saldo = montoCred - cuota1Pagada;
                const restCuotas = activas.length - 1;
                const bRest = Math.floor(saldo / restCuotas);
                const rRest = saldo - (bRest * restCuotas);
                const posR = activas.filter((c: any) => c.idx !== 0).findIndex((c: any) => c.idx === idx);
                plan = posR === restCuotas - 1 ? bRest + rRest : bRest;
              }
            }
          }
          const pagado = Number(val) || 0;
          const pendiente = Math.max(0, plan - pagado);
          return { idx, plan, pagado, pendiente };
        }).filter((c: { idx: number; plan: number; pagado: number; pendiente: number }) => c.pendiente > 0 || c.pagado === 0);

        if (pendientes.length > 0) {
          const next = pendientes[0];
          const deudaTotal = Number(cred.total_deuda ?? 0);
          const sugerido = pendientes.length === 1 && deudaTotal > 0 ? deudaTotal : (next.pendiente > 0 ? next.pendiente : next.plan);
          setMontoPago(String(sugerido > 0 ? sugerido : basePlan));
        } else if (Number(cred.total_deuda) > 0) {
          setMontoPago(String(Number(cred.total_deuda)));
        } else {
          setMontoPago(String(basePlan));
        }
      } else if (alumnoSeleccionado.monto_cuota) {
        setMontoPago(String(Math.round(Number(alumnoSeleccionado.monto_cuota))));
      }
    }
  }, [alumnoSeleccionado, selectedCreditoIdx, setMontoPago]);
  const [nuevoDiplomadoSeleccionado, setNuevoDiplomadoSeleccionado] = useState<string>('');
  const [cargandoDiplomadoAccion, setCargandoDiplomadoAccion] = useState(false);
  const [nuevoCursoSeleccionado, setNuevoCursoSeleccionado] = useState<string>('');
  const [cargandoCursoAccion, setCargandoCursoAccion] = useState(false);
  const [nuevoTallerSeleccionado, setNuevoTallerSeleccionado] = useState<string>('');
  const [cargandoTallerAccion, setCargandoTallerAccion] = useState(false);
  const [reiniciandoExamenKey, setReiniciandoExamenKey] = useState<string | null>(null);
  const [completandoAvanceKey, setCompletandoAvanceKey] = useState<string | null>(null);
  const [notaManualTarget, setNotaManualTarget] = useState<{
    tipoPrograma: 'diplomado' | 'curso' | 'taller';
    programaTitulo: string;
    programaCodigo?: string;
    moduloCodigo?: string;
    moduloNombre?: string;
    moduloIndex?: number;
    notaActual?: number | null;
  } | null>(null);
  const [notaManualValor, setNotaManualValor] = useState('');
  const [notaManualFecha, setNotaManualFecha] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  );
  const [guardandoNotaManual, setGuardandoNotaManual] = useState(false);

  const abrirModalNotaManual = (target: {
    tipoPrograma: 'diplomado' | 'curso' | 'taller';
    programaTitulo: string;
    programaCodigo?: string;
    moduloCodigo?: string;
    moduloNombre?: string;
    moduloIndex?: number;
    notaActual?: number | null;
  }) => {
    setNotaManualTarget(target);
    setNotaManualValor(target.notaActual !== undefined && target.notaActual !== null && target.notaActual > 0 ? String(target.notaActual) : '');
    setNotaManualFecha(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    );
  };

  const handleGuardarNotaManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notaManualTarget) return;
    const num = Number(notaManualValor);
    if (notaManualValor.trim() === '' || !Number.isFinite(num) || num < 0 || num > 20) {
      alert('Ingresa una nota válida entre 0 y 20.');
      return;
    }
    try {
      setGuardandoNotaManual(true);
      const res = await fetch('/api/admin/estudiantes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'asignar_nota_manual',
          studentId: alumnoSeleccionado.id,
          numero_documento: alumnoSeleccionado.numero_documento,
          tipoPrograma: notaManualTarget.tipoPrograma,
          diplomadoTitulo: notaManualTarget.tipoPrograma === 'diplomado' ? notaManualTarget.programaTitulo : undefined,
          diplomadoCodigo: notaManualTarget.tipoPrograma === 'diplomado' ? notaManualTarget.programaCodigo : undefined,
          moduloCodigo: notaManualTarget.moduloCodigo,
          moduloNombre: notaManualTarget.moduloNombre,
          moduloIndex: notaManualTarget.moduloIndex,
          cursoTitulo: notaManualTarget.tipoPrograma !== 'diplomado' ? notaManualTarget.programaTitulo : undefined,
          cursoCodigo: notaManualTarget.tipoPrograma !== 'diplomado' ? notaManualTarget.programaCodigo : undefined,
          nota: num,
          fechaExamen: notaManualFecha,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || 'No se pudo asignar la nota.');
        return;
      }
      setNotaManualTarget(null);
      alert(data.message || 'Nota asignada correctamente.');
      onRefetchEstudiantes?.(true);
    } catch (err: any) {
      alert(`Error de conexión: ${err.message}`);
    } finally {
      setGuardandoNotaManual(false);
    }
  };

  // Catálogo oficial sincronizado con Supabase (diplomados con módulos reales, cursos y talleres)
  const [catalogoFetched, setCatalogoFetched] = useState<any[]>([]);
  const propCatalogoList = Array.isArray(catalogoDiplomados) ? catalogoDiplomados : [];
  const propTieneDiplomadosConModulos = propCatalogoList.some(
    (item: any) =>
      item &&
      (item.tipo === 'diplomado' || String(item.codigo || '').toUpperCase().startsWith('DIP-')) &&
      Array.isArray(item.modulos) &&
      item.modulos.length > 0
  );

  useEffect(() => {
    if (propTieneDiplomadosConModulos) return;

    let cancelado = false;
    fetch('/api/admin/catalogo')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelado || !data) return;
        const todos = Array.isArray(data.todos)
          ? data.todos
          : [
              ...(data.diplomados || []),
              ...(data.cursosEspecializacion || data.cursos || []),
              ...(data.talleres || [])
            ];
        if (todos.length > 0) {
          setCatalogoFetched(todos);
        }
      })
      .catch((err) => console.error('Error cargando catálogo oficial en Ficha 360:', err));

    return () => {
      cancelado = true;
    };
  }, [propTieneDiplomadosConModulos]);

  // Configuración oficial de exámenes (para saber si un módulo, curso o taller aplica examen o no)
  const [configsExamenes, setConfigsExamenes] = useState<any[]>([]);

  useEffect(() => {
    let cancelado = false;
    fetch('/api/admin/examenes/configuracion')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelado || !data) return;
        if (Array.isArray(data.data)) {
          setConfigsExamenes(data.data);
        }
      })
      .catch((err) => console.error('Error cargando configuración de exámenes en Ficha 360:', err));

    return () => {
      cancelado = true;
    };
  }, []);

  // Inicializar estado cuando cambia el alumno seleccionado
  useEffect(() => {
    if (alumnoSeleccionado) {
      setEditNombres(alumnoSeleccionado.nombres || '');
      setEditApellidos(alumnoSeleccionado.apellidos || '');
      setEditTipoDoc(normalizarTipoDocumento(alumnoSeleccionado.tipo_documento));
      setEditDni(alumnoSeleccionado.numero_documento || alumnoSeleccionado.numero_documento || '');
      setEditEmail(alumnoSeleccionado.email || '');
      setEditTelefono(alumnoSeleccionado.telefono && alumnoSeleccionado.telefono !== 'Sin teléfono' ? alumnoSeleccionado.telefono : '');
      setEditFechaNacimiento(alumnoSeleccionado.fecha_nacimiento || '');
      const resParsed = parsearResidencia(alumnoSeleccionado.residencia);
      setEditResPais(resParsed.pais || '');
      setEditResDepartamento(resParsed.departamento || '');
      setEditResCiudad(resParsed.ciudad || '');
      setEditPaquete(alumnoSeleccionado.paquete_adquirido || '');
      setEditProrroga(alumnoSeleccionado.prorroga_hasta || '');
      setExtraDip(alumnoSeleccionado.creditos_extra_diplomados || 0);
      setExtraCur(alumnoSeleccionado.creditos_extra_cursos || 0);
      setMensajePerfil(null);
      setMensajeCreditosExtra(null);
    }
  }, [alumnoSeleccionado]);

  // Cargar certificaciones oficiales del estudiante desde la base de datos
  useEffect(() => {
    if (!alumnoSeleccionado?.numero_documento) {
      setCertificaciones([]);
      return;
    }
    let cancelado = false;
    setCargandoCerts(true);
    fetch(`/api/admin/certificaciones?dni=${encodeURIComponent(alumnoSeleccionado.numero_documento)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelado) return;
        const certsDb = Array.isArray(data?.certificaciones) ? data.certificaciones : [];
        setCertificaciones(certsDb);
      })
      .catch((err) => {
        console.error('Error cargando certificaciones en Ficha 360:', err);
      })
      .finally(() => {
        if (!cancelado) setCargandoCerts(false);
      });

    return () => {
      cancelado = true;
    };
  }, [alumnoSeleccionado?.numero_documento]);

  const [anulandoCertCodigo, setAnulandoCertCodigo] = useState<string | null>(null);

  const handleAnularEmisionCertificado = async (cert: any) => {
    const codigo = cert.codigo_verificacion || cert.codigo || '';
    if (!codigo || codigo === '-') return;

    const confirmado = window.confirm(
      `¿Seguro que deseas anular y eliminar la emisión ${codigo}?\n\n` +
      `• Este código QR dejará de ser válido.\n` +
      `• El estudiante conservará su avance y nota para generar un nuevo certificado.`
    );
    if (!confirmado) return;

    setAnulandoCertCodigo(codigo);
    try {
      const res = await fetch('/api/admin/certificaciones', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: cert.id, codigo })
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No se pudo anular la emisión del certificado.');
        return;
      }
      setCertificaciones(prev => prev.filter(c => c.id !== cert.id && c.codigo_verificacion !== codigo && c.codigo !== codigo));
      // Limpiar referencias en memoria del alumno para refrescar inmediatamente todasCertificaciones
      if (Array.isArray(alumnoSeleccionado?.diplomados_json)) {
        alumnoSeleccionado.diplomados_json.forEach((d: any) => {
          if (d.codigo === codigo) delete d.codigo;
          (d.modulos || []).forEach((m: any) => {
            if (m.codigo_cert === codigo) delete m.codigo_cert;
          });
        });
      }
      if (Array.isArray(alumnoSeleccionado?.cursos_json)) {
        alumnoSeleccionado.cursos_json.forEach((c: any) => {
          if (c.codigo === codigo) delete c.codigo;
          if (c.codigo_cert === codigo) delete c.codigo_cert;
        });
      }
    } catch (err) {
      console.error('Error al anular emisión en Ficha 360:', err);
      alert('Error de red al intentar anular la emisión.');
    } finally {
      setAnulandoCertCodigo(null);
    }
  };

  if (!alumnoSeleccionado) return null;

  const creditosAlumno = alumnoSeleccionado.creditos || [];
  const creditoSeleccionado = creditosAlumno[selectedCreditoIdx] || creditosAlumno[0];
  const resumenCuotasCredito = (() => {
    const cuotasRaw = creditoSeleccionado?.cuotas || ['0', '0', '0', 'no corresponde', 'no corresponde', 'no corresponde'];
    const planCuotasRaw = creditoSeleccionado?.plan_cuotas || null;
    const cuotasActivas = cuotasRaw
      .map((val: string, idx: number) => ({ val, idx }))
      .filter((item: { val: string; idx: number }) => item.val !== 'no corresponde');
    const cuotasAMostrar = cuotasActivas.length > 0 ? cuotasActivas : [{ val: '0', idx: 0 }];
    const totalMontoCredito = Number(creditoSeleccionado?.monto || 0);
    const totalDeudaCredito = Number(creditoSeleccionado?.total_deuda ?? totalMontoCredito);
    const planCuotaBase = Math.round(totalMontoCredito / Math.max(1, cuotasAMostrar.length));
    const obtenerPlanCuota = (targetIdx: number) => {
      if (planCuotasRaw?.[targetIdx] && planCuotasRaw[targetIdx] !== 'no corresponde') {
        const parsed = Number(planCuotasRaw[targetIdx]);
        if (!isNaN(parsed) && parsed > 0) return parsed;
      }
      const cuota1Pagada = Number(cuotasRaw[0]) || 0;
      if (cuotasAMostrar.length > 1 && cuota1Pagada > 0 && cuota1Pagada < totalMontoCredito) {
        if (targetIdx === 0) return cuota1Pagada;
        const saldo = totalMontoCredito - cuota1Pagada;
        const restCuotas = cuotasAMostrar.length - 1;
        const bRest = Math.floor(saldo / restCuotas);
        const rem = saldo - bRest * restCuotas;
        return targetIdx === cuotasAMostrar[cuotasAMostrar.length - 1].idx ? bRest + rem : bRest;
      }
      return planCuotaBase;
    };
    const pendingCuotasList = cuotasAMostrar.map(({ val, idx }: { val: string; idx: number }) => {
      const plan = obtenerPlanCuota(idx);
      const pagado = Number(val) || 0;
      const pendiente = Math.max(0, plan - pagado);
      return { idx, plan, pagado, pendiente };
    }).filter((c: { idx: number; plan: number; pagado: number; pendiente: number }) => c.pendiente > 0 || c.pagado === 0);
    return {
      totalDeudaCredito,
      pendingCuotasList,
      nextPendingCuota: pendingCuotasList[0] || null,
    };
  })();
  const historialPagos = alumnoSeleccionado.historial_pagos || [];
  const cargosExtras = alumnoSeleccionado.cargos_extras || [];

  // Guardar perfil del estudiante
  const handleGuardarPerfilSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editNombres.trim() || !editApellidos.trim() || !editDni.trim()) {
      setMensajePerfil({ texto: 'Por favor complete nombres, apellidos y DNI / CE.', tipo: 'error' });
      return;
    }

    const errorDocumento = validarNumeroDocumento(editDni.trim(), editTipoDoc);
    if (errorDocumento) {
      setMensajePerfil({ texto: errorDocumento, tipo: 'error' });
      return;
    }

    if (editTelefono.trim() && !tieneCodigoPaisCelular(editTelefono.trim())) {
      setMensajePerfil({
        texto: 'El número de celular debe incluir el código de país (ej. +51 987654321).',
        tipo: 'error',
      });
      return;
    }

    setGuardandoPerfil(true);
    setMensajePerfil(null);

    if (editFechaNacimiento.trim()) {
      const mFecha = editFechaNacimiento.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const anioNac = mFecha ? Number(mFecha[1]) : 0;
      const anioActual = new Date().getFullYear();
      if (!mFecha || anioNac < 1900 || anioNac > anioActual) {
        setMensajePerfil({
          texto: `Ingrese una fecha de nacimiento válida (año de 4 dígitos entre 1900 y ${anioActual}).`,
          tipo: 'error'
        });
        setGuardandoPerfil(false);
        return;
      }
    }

    try {
      const res = await fetch('/api/admin/estudiantes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_perfil',
          studentId: alumnoSeleccionado.id,
          nombres: editNombres.trim(),
          apellidos: editApellidos.trim(),
          new_dni_ce: editDni.trim(),
          numero_documento: editDni.trim(),
          tipo_documento: editTipoDoc,
          email: editEmail.trim(),
          telefono: editTelefono.trim(),
          residencia: formatearResidenciaGuardar(editResPais, editResDepartamento, editResCiudad) || null,
          fecha_nacimiento: editFechaNacimiento.trim() || null,
          paquete_adquirido: editPaquete || null,
          prorroga_hasta: editProrroga || null
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMensajePerfil({ texto: 'Los datos del estudiante se actualizaron exitosamente en la base de datos.', tipo: 'exito' });
        onRefetchEstudiantes?.(true);
      } else {
        setMensajePerfil({ texto: data.error || 'Ocurrió un error al actualizar los datos.', tipo: 'error' });
      }
    } catch (err: any) {
      setMensajePerfil({ texto: `Error de conexión: ${err.message}`, tipo: 'error' });
    } finally {
      setGuardandoPerfil(false);
    }
  };

  // Guardar créditos adicionales
  const handleGuardarCreditosExtraSubmit = async () => {
    setGuardandoCreditosExtra(true);
    setMensajeCreditosExtra(null);

    try {
      const res = await fetch('/api/admin/estudiantes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_creditos_extra',
          studentId: alumnoSeleccionado.id,
          numero_documento: alumnoSeleccionado.numero_documento,
          creditos_extra_diplomados: extraDip,
          creditos_extra_cursos: extraCur
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMensajeCreditosExtra({ texto: 'Créditos adicionales actualizados y sincronizados para el estudiante.', tipo: 'exito' });
        onRefetchEstudiantes?.(true);
      } else {
        setMensajeCreditosExtra({ texto: data.error || 'Error al actualizar créditos.', tipo: 'error' });
      }
    } catch (err: any) {
      setMensajeCreditosExtra({ texto: `Error de conexión: ${err.message}`, tipo: 'error' });
    } finally {
      setGuardandoCreditosExtra(false);
    }
  };

  const handleAgregarContratoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alumnoSeleccionado || guardandoContrato) return;
    setGuardandoContrato(true);
    setMensajeContrato(null);
    try {
      const response = await fetch('/api/admin/pagos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'agregar_contrato',
          studentId: alumnoSeleccionado.id,
          numero_documento: alumnoSeleccionado.numero_documento,
          paquete_adquirido: paqueteContrato,
          cuotas_totales: cuotasContrato,
          monto_total: Number(montoContrato),
          fecha_compra: fechaCompraContrato
        })
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setMensajeContrato({ texto: data.error || 'No se pudo registrar el nuevo contrato.', tipo: 'error' });
        return;
      }
      setMensajeContrato({ texto: data.mensaje, tipo: 'exito' });
      setMostrarFormContrato(false);
      setSelectedCreditoIdx(Math.max(0, creditosAlumno.length));
      await onRefetchEstudiantes?.(true);
    } catch (error: any) {
      setMensajeContrato({ texto: `Error de conexión: ${error.message}`, tipo: 'error' });
    } finally {
      setGuardandoContrato(false);
    }
  };

  const handleAgregarCargoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const montoNum = Number(montoExtra);
    if (!conceptoExtra || isNaN(montoNum) || montoNum <= 0) {
      alert('Por favor ingrese un concepto y monto válido para el cargo extra.');
      return;
    }
    await onRegistrarPago(undefined, { concepto: conceptoExtra, monto: montoNum });
  };

  const handleResetExamen = async (params: {
    key: string;
    tipoPrograma: 'diplomado' | 'curso' | 'taller';
    programaTitulo: string;
    programaCodigo?: string;
    programaId?: string;
    moduloCodigo?: string;
    moduloIndex?: number;
  }) => {
    const etiquetaObjetivo =
      params.tipoPrograma === 'diplomado'
        ? `"${params.moduloCodigo}" en "${params.programaTitulo}"`
        : `"${params.programaTitulo}"`;

    const confirmMsg = `¿Desea borrar el intento de examen de ${etiquetaObjetivo} para ${alumnoSeleccionado.nombres} ${alumnoSeleccionado.apellidos}?\n\nEsto eliminará la nota registrada y permitirá al alumno volver a rendir su examen.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      setReiniciandoExamenKey(params.key);
      const res = await fetch('/api/admin/estudiantes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_examen_modulo',
          tipoPrograma: params.tipoPrograma,
          studentId: alumnoSeleccionado.id,
          numero_documento: alumnoSeleccionado.numero_documento,
          diplomadoTitulo: params.tipoPrograma === 'diplomado' ? params.programaTitulo : undefined,
          diplomadoCodigo: params.tipoPrograma === 'diplomado' ? params.programaCodigo : undefined,
          moduloCodigo: params.moduloCodigo,
          moduloIndex: params.moduloIndex,
          cursoTitulo: params.tipoPrograma !== 'diplomado' ? params.programaTitulo : undefined,
          cursoCodigo: params.tipoPrograma !== 'diplomado' ? params.programaCodigo : undefined,
          cursoId: params.tipoPrograma !== 'diplomado' ? params.programaId : undefined
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Error al reiniciar');
      }

      alert('Intento de examen borrado correctamente. El alumno ya puede rendir nuevamente su examen.');
      onRefetchEstudiantes?.(true);
    } catch (err: any) {
      alert(`Error: ${err.message || 'No se pudo reiniciar el intento de examen.'}`);
    } finally {
      setReiniciandoExamenKey(null);
    }
  };

  const handleCompletarAvance100 = async (params: {
    key: string;
    tipoPrograma: 'diplomado' | 'curso' | 'taller';
    programaTitulo: string;
    programaCodigo?: string;
    programaId?: string;
    moduloCodigo?: string;
    moduloNombre?: string;
    moduloIndex?: number;
    totalModulos?: number;
  }) => {
    const etiquetaObjetivo =
      params.tipoPrograma === 'diplomado'
        ? `"${params.moduloCodigo}" en "${params.programaTitulo}"`
        : `"${params.programaTitulo}"`;

    const confirmMsg = `¿Marcar el avance al 100% para ${etiquetaObjetivo}?\n\nEsto solo actualiza el progreso como completado para el estudiante y en esta ficha. No modifica notas ni intentos de examen.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      setCompletandoAvanceKey(params.key);
      const res = await fetch('/api/admin/estudiantes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'completar_avance_100',
          tipoPrograma: params.tipoPrograma,
          studentId: alumnoSeleccionado.id,
          numero_documento: alumnoSeleccionado.numero_documento,
          diplomadoTitulo: params.tipoPrograma === 'diplomado' ? params.programaTitulo : undefined,
          diplomadoCodigo: params.tipoPrograma === 'diplomado' ? params.programaCodigo : undefined,
          moduloCodigo: params.moduloCodigo,
          moduloNombre: params.moduloNombre,
          moduloIndex: params.moduloIndex,
          totalModulos: params.totalModulos,
          cursoTitulo: params.tipoPrograma !== 'diplomado' ? params.programaTitulo : undefined,
          cursoCodigo: params.tipoPrograma !== 'diplomado' ? params.programaCodigo : undefined,
          cursoId: params.tipoPrograma !== 'diplomado' ? params.programaId : undefined
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error al actualizar el avance');
      }

      alert(data.message || 'Avance marcado al 100% correctamente.');
      onRefetchEstudiantes?.(true);
    } catch (err: any) {
      alert(`Error: ${err.message || 'No se pudo marcar el avance al 100%.'}`);
    } finally {
      setCompletandoAvanceKey(null);
    }
  };

  interface TabItem {
    id: 'datos' | 'cronograma' | 'certificaciones' | 'creditos' | 'academico' | 'retencion' | 'cuenta';
    label: string;
    icon: any;
    badge?: string | number;
  }

  // Mostrar únicamente las certificaciones reales registradas en la tabla oficial `certificaciones`
  const todasCertificaciones = React.useMemo(() => {
    return [...certificaciones];
  }, [certificaciones]);

  const certificacionesFiltradas = React.useMemo(() => {
    if (filtroTipoCert360 === 'TODOS') return todasCertificaciones;
    if (filtroTipoCert360 === 'MODULAR') return todasCertificaciones.filter((c: any) => c.tipo === 'MODULAR');
    if (filtroTipoCert360 === 'DIPLOMA') return todasCertificaciones.filter((c: any) => c.tipo === 'DIPLOMA');
    if (filtroTipoCert360 === 'CURSO_TALLER') return todasCertificaciones.filter((c: any) => c.tipo === 'CURSO' || c.tipo === 'TALLER');
    return todasCertificaciones.filter((c: any) => c.tipo === 'CIP' || c.tipo === 'MIAMI' || c.tipo === 'EXTERNA');
  }, [todasCertificaciones, filtroTipoCert360]);

  const tabsConfig: TabItem[] = [
    { id: 'datos', label: 'Datos del estudiante', icon: User },
    { id: 'cronograma', label: 'Finanzas', icon: Calendar, badge: Number(alumnoSeleccionado.deuda_total_pendiente || 0) > 0 ? `Deuda: S/ ${Number(alumnoSeleccionado.deuda_total_pendiente).toFixed(0)}` : 'Al día' },
    { id: 'certificaciones', label: 'Certificaciones', icon: Award, badge: todasCertificaciones.length },
    { id: 'academico', label: 'Avance académico', icon: Award, badge: `${alumnoSeleccionado.avance_porcentaje || 0}%` },
    { id: 'retencion', label: 'Deserción cero', icon: Send, badge: alumnoSeleccionado.nivel_riesgo_churn },
    { id: 'cuenta', label: 'Gestión de cuenta', icon: KeyRound }
  ];

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 bg-slate-950/70 backdrop-blur-md z-[9999] flex items-center justify-center p-3 sm:p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-white dark:bg-slate-900 w-full max-w-5xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] border border-slate-200 dark:border-slate-800 transition-colors animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header Modal con Foto de Perfil */}
        <div className="px-6 sm:px-8 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-4 min-w-0 pr-4">
            {/* Foto de perfil del estudiante o iniciales por defecto (Formato Circular idéntico al Sidebar) */}
            <div className="size-14 sm:size-16 rounded-full bg-gradient-to-tr from-indigo-500 via-indigo-600 to-cyan-400 text-white text-lg sm:text-xl font-black flex items-center justify-center shadow-lg ring-2 ring-indigo-500/40 shrink-0 overflow-hidden select-none">
              {fotoEstudiante && !fotoError ? (
                <img 
                  src={fotoEstudiante} 
                  alt={alumnoSeleccionado.nombres} 
                  className="w-full h-full object-cover rounded-full" 
                  onError={() => setFotoError(true)}
                />
              ) : (
                <span>
                  {(alumnoSeleccionado.nombres?.[0] || 'A').toUpperCase()}{(alumnoSeleccionado.apellidos?.[0] || '').toUpperCase()}
                </span>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-600 text-white px-2.5 py-0.5 rounded-full shrink-0">
                  Ficha 360° del estudiante
                </span>
                <span className="text-xs tabular-nums font-bold text-slate-300 shrink-0 flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 text-[10px] font-semibold">
                    {alumnoSeleccionado.tipo_documento === 'CE' ? 'Carné de extranjería' : alumnoSeleccionado.tipo_documento === 'PASAPORTE' ? 'Pasaporte' : alumnoSeleccionado.tipo_documento === 'OTRO' ? 'Otro' : 'DNI'}
                  </span>
                  {alumnoSeleccionado.numero_documento || alumnoSeleccionado.numero_documento}
                </span>
                {alumnoSeleccionado.deuda_total_pendiente === 0 && (
                  <span className="text-[10px] font-bold bg-emerald-500 text-white px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="size-3" /> Sin deuda pendiente
                  </span>
                )}
                {alumnoSeleccionado.bloqueado && (
                  <span className="text-[10px] font-bold bg-rose-500 text-white px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                    <Lock className="size-3" /> Acceso bloqueado
                  </span>
                )}
              </div>
              <h3 className="text-lg sm:text-2xl font-black text-white truncate">
                {alumnoSeleccionado.nombres} {alumnoSeleccionado.apellidos}
              </h3>
              <p className="text-xs text-slate-300 truncate mt-0.5">
                {alumnoSeleccionado.email} • {formatearCelularVisual(alumnoSeleccionado.telefono)} • Paquete: <strong className="text-amber-400">{alumnoSeleccionado.paquete_adquirido || 'Sin paquete'}</strong>
              </p>
            </div>
          </div>

          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer shrink-0"
            title="Cerrar ficha"
          >
            <X className="size-6" />
          </button>
        </div>

        {/* Pestañas de navegación del modal (ancho fijo estable sin saltos de borde) */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          {tabsConfig.map((t) => {
            const IconComp = t.icon;
            const isActive = modalTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setModalTab(t.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors duration-150 flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                  isActive 
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20' 
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <IconComp className="size-4 shrink-0" />
                <span>{t.label}</span>
                {t.badge !== undefined && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums transition-colors duration-150 ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}>
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Cuerpo del Modal con scroll limpio */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          
          {/* TAB 1: DATOS DEL ESTUDIANTE Y EDICIÓN COMPLETA */}
          {modalTab === 'datos' && (
            <div className="space-y-6">
              
              {/* Notificación de resultado de guardado */}
              {mensajePerfil && (
                <div className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                  mensajePerfil.tipo === 'exito'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                }`}>
                  {mensajePerfil.tipo === 'exito' ? <CheckCircle2 className="size-4 shrink-0" /> : <AlertTriangle className="size-4 shrink-0" />}
                  <span>{mensajePerfil.texto}</span>
                </div>
              )}

              <form onSubmit={handleGuardarPerfilSubmit} className="space-y-5">
                
                {/* Bloque 1: Identificación y Contacto */}
                <div className="bg-slate-50 dark:bg-slate-800/40 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                    <User className="size-4 text-indigo-600 dark:text-indigo-400" />
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                      Información personal y de contacto
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                        Nombres
                      </label>
                      <input 
                        type="text"
                        value={editNombres}
                        onChange={(e) => setEditNombres(e.target.value)}
                        placeholder="Nombres completos"
                        className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                        Apellidos
                      </label>
                      <input 
                        type="text"
                        value={editApellidos}
                        onChange={(e) => setEditApellidos(e.target.value)}
                        placeholder="Apellidos completos"
                        className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                        Tipo de documento
                      </label>
                      <select
                        value={editTipoDoc}
                        onChange={(e) => {
                          setEditTipoDoc(e.target.value);
                          setEditDni((actual) => filtrarNumeroDocumento(actual, e.target.value));
                        }}
                        className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                      >
                        <option value="DNI">DNI</option>
                        <option value="CE">Carné de extranjería</option>
                        <option value="PASAPORTE">Pasaporte</option>
                        <option value="OTRO">Otro</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                        Número de documento
                      </label>
                      <input 
                        type="text"
                        inputMode={editTipoDoc === 'DNI' || editTipoDoc === 'CE' ? 'numeric' : 'text'}
                        pattern={editTipoDoc === 'DNI' ? '\\d{8}' : editTipoDoc === 'CE' ? '\\d{6,12}' : undefined}
                        maxLength={editTipoDoc === 'DNI' ? 8 : editTipoDoc === 'CE' ? 12 : 30}
                        value={editDni}
                        onChange={(e) => setEditDni(filtrarNumeroDocumento(e.target.value, editTipoDoc))}
                        placeholder={editTipoDoc === 'DNI' ? '8 dígitos' : editTipoDoc === 'CE' ? 'Solo números' : editTipoDoc === 'PASAPORTE' || editTipoDoc === 'Pasaporte' ? 'Letras y números' : 'Número de documento'}
                        className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors font-mono"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                        Correo electrónico
                      </label>
                      <input 
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="correo@ejemplo.com"
                        className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                        Teléfono / WhatsApp
                      </label>
                      <input 
                        type="tel"
                        inputMode="tel"
                        value={editTelefono}
                        onChange={(e) => setEditTelefono(e.target.value.replace(/[^0-9+\s-]/g, ''))}
                        placeholder="+51 999888777"
                        className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                        Fecha de nacimiento
                      </label>
                      <input 
                        type="date"
                        min="1900-01-01"
                        max={new Date().toISOString().split('T')[0]}
                        value={editFechaNacimiento}
                        onChange={(e) => {
                          const val = e.target.value;
                          const parts = val.split('-');
                          const anioActual = new Date().getFullYear();
                          if (parts[0]) {
                            if (parts[0].length > 4) parts[0] = parts[0].slice(0, 4);
                            if (parts[0].length === 4 && Number(parts[0]) > anioActual) {
                              parts[0] = String(anioActual);
                            }
                          }
                          setEditFechaNacimiento(parts.join('-'));
                        }}
                        className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors"
                      />
                    </div>

                    <div className="sm:col-span-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                            País de residencia
                          </label>
                          <select
                            value={editResPais}
                            onChange={(e) => {
                              const nuevoP = e.target.value;
                              setEditResPais(nuevoP);
                              if (nuevoP === 'Perú' && !DEPARTAMENTOS_PERU.includes(editResDepartamento)) {
                                setEditResDepartamento('');
                              } else if (!nuevoP) {
                                setEditResDepartamento('');
                              }
                            }}
                            className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                          >
                            <option value="">Selecciona un país</option>
                            {LISTA_PAISES.map((p) => (
                              <option key={p.codigo} value={p.nombre}>
                                {p.nombre}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                            {editResPais === 'Perú' ? 'Departamento' : 'Departamento / Región'}
                          </label>
                          {editResPais === 'Perú' ? (
                            <select
                              value={editResDepartamento}
                              onChange={(e) => setEditResDepartamento(e.target.value)}
                              className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                            >
                              <option value="">Selecciona un departamento</option>
                              {DEPARTAMENTOS_PERU.map((dep) => (
                                <option key={dep} value={dep}>{dep}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={editResDepartamento}
                              onChange={(e) => setEditResDepartamento(e.target.value)}
                              placeholder={editResPais ? 'Ej. Cundinamarca' : 'Selecciona un país'}
                              className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors"
                            />
                          )}
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                            Ciudad / Localidad
                          </label>
                          <input
                            type="text"
                            value={editResCiudad}
                            onChange={(e) => setEditResCiudad(e.target.value)}
                            placeholder="Ej. Lima, Trujillo"
                            className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Botón de Guardado */}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={guardandoPerfil}
                    className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-6 py-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-indigo-600/20"
                  >
                    {guardandoPerfil ? <RefreshCw className="size-4 animate-spin" /> : <Check className="size-4" />}
                    <span>{guardandoPerfil ? 'Guardando cambios...' : 'Guardar datos del estudiante'}</span>
                  </button>
                </div>

              </form>
            </div>
          )}

          {/* TAB 2: CRONOGRAMA DE PAGOS */}
          {modalTab === 'cronograma' && (
            <div className="space-y-6">
              
              {/* Header Unificado: Selector de Pagarés, Datos Variables del Pagaré, Resumen Global y Botón de Nuevo Paquete */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-700/70">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Pagarés del estudiante:
                    </span>
                    {creditosAlumno.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {creditosAlumno.map((cred: any, cIdx: number) => (
                          <button
                            key={cIdx}
                            type="button"
                            onClick={() => setSelectedCreditoIdx(cIdx)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                              selectedCreditoIdx === cIdx
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <CreditCard className="size-3.5" /> Pagaré #{cIdx + 1} (S/ {Number(cred.monto || 0).toFixed(2)})
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 font-semibold">Sin pagarés registrados</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => { setMensajeContrato(null); setMostrarFormContrato(true); }}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-500 cursor-pointer shrink-0"
                  >
                    <Plus className="size-4" /> Registrar nuevo paquete
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                  {/* Contenedor 1: Datos dinámicos según el pagaré seleccionado */}
                  <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-slate-900/70 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
                    <div>
                      <span className="tabular-nums text-[10px] text-slate-400 uppercase block font-semibold">Pagaré N.º</span>
                      <strong className="tabular-nums text-sm text-slate-900 dark:text-white">
                        {creditoSeleccionado?.nro_pagare || '-'}
                      </strong>
                    </div>
                    <div>
                      <span className="tabular-nums text-[10px] text-slate-400 uppercase block font-semibold">Paquete asociado</span>
                      <strong className="text-slate-900 dark:text-white line-clamp-2 font-bold">
                        {creditoSeleccionado?.paquete_nombre || creditoSeleccionado?.paquete || 'Sin paquete'}
                      </strong>
                    </div>
                    <div>
                      <span className="tabular-nums text-[10px] text-slate-400 uppercase block font-semibold">Programa asociado</span>
                      <strong className="text-indigo-600 dark:text-indigo-400 line-clamp-2 font-bold" title={creditoSeleccionado?.programa || alumnoSeleccionado.diplomado_actual || ''}>
                        {creditoSeleccionado?.programa || alumnoSeleccionado.diplomado_actual || 'Sin programa'}
                      </strong>
                    </div>
                  </div>

                  {/* Contenedor 2: Datos estáticos globales del estudiante */}
                  <div className="lg:col-span-5 grid grid-cols-2 gap-3 bg-white dark:bg-slate-900/70 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
                    <div>
                      <span className="tabular-nums text-[10px] text-slate-400 uppercase block font-semibold">Total de pagarés</span>
                      <strong className="text-slate-800 dark:text-slate-200 font-bold tabular-nums text-sm">
                        {creditosAlumno.length} pagaré{creditosAlumno.length === 1 ? '' : 's'}
                      </strong>
                    </div>
                    <div>
                      <span className="tabular-nums text-[10px] text-slate-400 uppercase block font-semibold">Estado global del estudiante</span>
                      <span className={`inline-block font-black text-xs px-2.5 py-0.5 rounded-full mt-0.5 ${
                        alumnoSeleccionado.deuda_total_pendiente === 0 
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' 
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}>
                        {alumnoSeleccionado.deuda_total_pendiente === 0 ? 'Sin deuda global' : `Deuda global: S/ ${alumnoSeleccionado.deuda_total_pendiente.toFixed(2)}`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Barra de Gestión de Cobranzas y Recibos integrada dentro del bloque dinámico de Pagarés */}
                {creditoSeleccionado && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700/70 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
                        <CreditCard className="size-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                          Gestión de Cobranzas y Recibos · Pagaré #{selectedCreditoIdx + 1}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {resumenCuotasCredito.nextPendingCuota && resumenCuotasCredito.totalDeudaCredito > 0
                            ? `Siguiente por cobrar: Cuota ${(resumenCuotasCredito.nextPendingCuota.idx + 1).toString().padStart(2, '0')} (S/ ${(resumenCuotasCredito.pendingCuotasList.length === 1 && resumenCuotasCredito.totalDeudaCredito > 0 ? resumenCuotasCredito.totalDeudaCredito : resumenCuotasCredito.nextPendingCuota.pendiente).toFixed(2)})`
                            : (resumenCuotasCredito.totalDeudaCredito === 0 ? '¡Pagaré cancelado al 100%!' : 'No hay cuotas pendientes.')
                          }
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          if (onAbrirCronograma) {
                            onAbrirCronograma(creditoSeleccionado);
                          } else if (onOpenEditCronograma) {
                            onOpenEditCronograma();
                          }
                        }}
                        className="bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-slate-200 dark:border-slate-700 shadow-xs"
                      >
                        <Settings className="size-3.5 text-slate-500 dark:text-slate-400" />
                        <span>Editar cronograma</span>
                      </button>

                      <button
                        type="button"
                        disabled={!resumenCuotasCredito.nextPendingCuota || resumenCuotasCredito.totalDeudaCredito <= 0}
                        title={!resumenCuotasCredito.nextPendingCuota || resumenCuotasCredito.totalDeudaCredito <= 0 ? 'Este pagaré ya está cancelado al 100%' : 'Registrar pago de la siguiente cuota pendiente'}
                        onClick={() => {
                          const next = resumenCuotasCredito.nextPendingCuota;
                          if (!next || resumenCuotasCredito.totalDeudaCredito <= 0) return;
                          setCuotaIdxSeleccionada(next.idx);
                          const sug = resumenCuotasCredito.pendingCuotasList.length === 1 && resumenCuotasCredito.totalDeudaCredito > 0
                            ? resumenCuotasCredito.totalDeudaCredito
                            : (next.pendiente > 0 ? next.pendiente : next.plan);
                          setMontoPago(String(sug > 0 ? sug : next.plan));
                          const correlativoSugerido = siguienteRecibo || 'REC-2026-00001';
                          setComprobante(correlativoSugerido);
                          setMetodo('');
                          setNroOperacion('');
                          onSetPagoIdParaValidar(creditoSeleccionado?.id || null);
                          setMostrarFormCargoExtra(false);
                          setMostrarFormPago(true);
                        }}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:hover:bg-emerald-600 disabled:cursor-not-allowed text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Coins className="size-4" />
                        <span>Registrar pago de cuota</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setNroReciboExtra(siguienteRecibo || 'REC-2026-00001');
                          setNroOperacionExtra('');
                          setMostrarFormCargoExtra(true);
                          setMostrarFormPago(false);
                        }}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Plus className="size-4" />
                        <span>Cargo extra</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {mensajeContrato && (
                <div className={`rounded-xl border p-3 text-xs font-semibold ${mensajeContrato.tipo === 'exito' ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'}`}>
                  {mensajeContrato.texto}
                </div>
              )}

              {mostrarFormContrato && (
                <div className="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) setMostrarFormContrato(false); }}>
                  <form onSubmit={handleAgregarContratoSubmit} className="w-full max-w-lg space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white">Nuevo contrato de paquete</h4>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Se agregará un contrato independiente y sus créditos. El pago queda pendiente hasta registrar una transacción real.</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Paquete</label>
                      <select
                        required
                        value={paqueteContrato}
                        onChange={(e) => {
                          const id = e.target.value;
                          const definicion = paquetesLocales[id];
                          setPaqueteContrato(id);
                          if (definicion) {
                            setMontoContrato(String(definicion.precioContado));
                            setCuotasContrato(Math.max(1, Math.min(6, definicion.cuotasSugeridas || 1)));
                          }
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        {Object.values(paquetesLocales).map((paquete) => <option key={paquete.id} value={paquete.id}>{paquete.nombre}</option>)}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Fecha de compra</label>
                        <input type="date" min="2020-01-01" max="9999-12-31" required value={fechaCompraContrato} onChange={(e) => setFechaCompraContrato(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Número de cuotas</label>
                        <select value={cuotasContrato} onChange={(e) => setCuotasContrato(Number(e.target.value))} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                          {[1, 2, 3, 4, 5, 6].map((cantidad) => <option key={cantidad} value={cantidad}>{cantidad}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Monto total (S/)</label>
                        <input type="number" min="0.01" step="0.01" required value={montoContrato} onChange={(e) => setMontoContrato(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                      </div>
                    </div>
                    <div className="rounded-xl bg-indigo-50 p-3 text-xs text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
                      Este paquete agrega {paquetesLocales[paqueteContrato]?.creditosDiplomados || 0} crédito(s) de diplomado y {paquetesLocales[paqueteContrato]?.creditosCursos || 0} crédito(s) de curso. Después podrá asignar el diplomado desde «Avance académico».
                    </div>
                    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <button type="button" onClick={() => setMostrarFormContrato(false)} className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">Cancelar</button>
                      <button type="submit" disabled={guardandoContrato || !Object.keys(paquetesLocales).length} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white disabled:opacity-50">
                        {guardandoContrato ? 'Guardando...' : 'Crear contrato'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {creditosAlumno.length === 0 ? (
                <div className="text-center py-12 bg-slate-50 dark:bg-slate-800/40 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 my-4">
                  <CreditCard className="size-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                  <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">Sin plan de pagos registrado</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                    Este estudiante no cuenta con un pagaré o registro formal de pagos en el sistema.
                  </p>
                </div>
              ) : (
                <>
              {/* Tarjetas de Resumen Financiero por Crédito */}
              {creditoSeleccionado && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Monto pagaré #{selectedCreditoIdx + 1}</span>
                    <p className="text-lg font-black tabular-nums text-slate-900 dark:text-white mt-0.5">S/ {Number(creditoSeleccionado.monto || 0).toFixed(2)}</p>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total pagado</span>
                    <p className="text-lg font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">S/ {Number(creditoSeleccionado.total_pagado || 0).toFixed(2)}</p>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Capital pendiente</span>
                    <p className="text-lg font-black tabular-nums text-red-600 dark:text-red-400 mt-0.5">S/ {Number(creditoSeleccionado.total_deuda || 0).toFixed(2)}</p>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Estado pagaré</span>
                    <p className={`text-sm font-black mt-1 ${creditoSeleccionado.total_deuda === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {creditoSeleccionado.total_deuda === 0 ? 'Cancelado' : 'Pendiente'}
                    </p>
                  </div>
                </div>
              )}

              {/* Barra de Acciones del Cronograma y Botón para Registrar Pago */}
              {(() => {
                const cuotasRaw = creditoSeleccionado?.cuotas || ['0', '0', '0', 'no corresponde', 'no corresponde', 'no corresponde'];
                const planCuotasRaw = creditoSeleccionado?.plan_cuotas || null;
                const cuotasActivas = cuotasRaw
                  .map((val: string, idx: number) => ({ val, idx }))
                  .filter((item: { val: string; idx: number }) => item.val !== 'no corresponde');
                const cuotasAMostrar = cuotasActivas.length > 0 ? cuotasActivas : [{ val: '0', idx: 0 }];
                const totalMontoCredito = Number(creditoSeleccionado?.monto || 0);
                const totalDeudaCredito = Number(creditoSeleccionado?.total_deuda ?? totalMontoCredito);
                const planCuotaBase = Math.round(totalMontoCredito / Math.max(1, cuotasAMostrar.length));

                const obtenerPlanCuota = (targetIdx: number) => {
                  if (planCuotasRaw?.[targetIdx] && planCuotasRaw[targetIdx] !== 'no corresponde') {
                    const parsed = Number(planCuotasRaw[targetIdx]);
                    if (!isNaN(parsed) && parsed > 0) return parsed;
                  }
                  const cuota1Pagada = Number(cuotasRaw[0]) || 0;
                  if (cuotasAMostrar.length > 1 && cuota1Pagada > 0 && cuota1Pagada < totalMontoCredito) {
                    if (targetIdx === 0) return cuota1Pagada;
                    const saldo = totalMontoCredito - cuota1Pagada;
                    const restCuotas = cuotasAMostrar.length - 1;
                    const bRest = Math.floor(saldo / restCuotas);
                    const rRest = saldo - (bRest * restCuotas);
                    const posR = cuotasAMostrar.filter((c: any) => c.idx !== 0).findIndex((c: any) => c.idx === targetIdx);
                    return posR === restCuotas - 1 ? bRest + rRest : bRest;
                  }
                  return planCuotaBase;
                };

                const pendingCuotasList = cuotasAMostrar.map(({ val, idx }: { val: string; idx: number }) => {
                  const plan = obtenerPlanCuota(idx);
                  const pagado = Number(val) || 0;
                  const pendiente = Math.max(0, plan - pagado);
                  return { idx, plan, pagado, pendiente };
                }).filter((c: { idx: number; plan: number; pagado: number; pendiente: number }) => c.pendiente > 0 || c.pagado === 0);

                const nextPendingCuota = pendingCuotasList[0] || null;

                return (
                  <div className="space-y-4">
                    {/* Modal Popup de Cargo Extra */}
                    {mostrarFormCargoExtra && (
                      <div 
                        onClick={(e) => { if (e.target === e.currentTarget) setMostrarFormCargoExtra(false); }}
                        className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[10010] flex items-center justify-center p-4 animate-in fade-in duration-200"
                      >
                        <div 
                          onClick={(e) => e.stopPropagation()}
                          className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 animate-in zoom-in-95 duration-200"
                        >
                          <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                              <span className="bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-black text-[10px] px-2.5 py-0.5 rounded-full uppercase">
                                Cargo Extra
                              </span>
                              <h4 className="font-black text-slate-900 dark:text-white text-sm">
                                Añadir Cargo Adicional
                              </h4>
                            </div>
                            <button 
                              type="button" 
                              onClick={() => setMostrarFormCargoExtra(false)}
                              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                            >
                              <X className="size-5" />
                            </button>
                          </div>

                          <form 
                            onSubmit={async (e) => {
                              e.preventDefault();
                              await onRegistrarPago(
                                undefined,
                                { concepto: conceptoExtra, monto: Number(montoExtra) },
                                {
                                  nro_recibo: nroReciboExtra,
                                  nro_operacion: metodoExtra === 'Efectivo' ? '-' : (nroOperacionExtra?.trim() || undefined)
                                }
                              );
                              setMostrarFormCargoExtra(false);
                            }} 
                            className="space-y-3.5"
                          >
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                Concepto del cargo extra
                              </label>
                              <input 
                                type="text"
                                value={conceptoExtra}
                                onChange={(e) => setConceptoExtra(e.target.value)}
                                placeholder="Ej. Examen Sustitutorio, Mora administrativa, Certificado físico"
                                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                                required
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                  Monto a cobrar (S/)
                                </label>
                                <div className="relative flex items-center">
                                  <span className="absolute left-3 text-slate-400 dark:text-slate-500 font-bold text-xs pointer-events-none">
                                    S/
                                  </span>
                                  <input 
                                    type="number"
                                    step="0.01"
                                    value={montoExtra}
                                    placeholder="0.00"
                                    onChange={(e) => setMontoExtra(e.target.value)}
                                    className="w-full pl-8 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-black text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none tabular-nums"
                                    required
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                  Método de pago
                                </label>
                                <select
                                  value={metodoExtra}
                                  onChange={(e) => setMetodoExtra(e.target.value)}
                                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                                >
                                  {METODOS_PAGO.map((metodoPago) => <option key={metodoPago} value={metodoPago}>{metodoPago}</option>)}
                                </select>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                  N.º Recibo (Correlativo)
                                </label>
                                <input 
                                  type="text"
                                  value={nroReciboExtra}
                                  onChange={(e) => setNroReciboExtra(e.target.value)}
                                  placeholder="REC-2026-00001"
                                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs tabular-nums font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                                  required
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                  N.º Operación Bancaria
                                </label>
                                <input 
                                  type="text"
                                  disabled={metodoExtra === 'Efectivo'}
                                  value={metodoExtra === 'Efectivo' ? 'No aplica (efectivo)' : nroOperacionExtra}
                                  onChange={(e) => setNroOperacionExtra(e.target.value)}
                                  placeholder="Número de operación"
                                  className={`w-full px-3.5 py-2.5 border rounded-xl text-xs tabular-nums font-bold focus:ring-2 focus:ring-indigo-500 outline-none ${
                                    metodoExtra === 'Efectivo'
                                      ? 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 border-slate-200 dark:border-slate-800 italic cursor-not-allowed'
                                      : 'bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border-slate-200 dark:border-slate-700'
                                  }`}
                                />
                              </div>
                            </div>

                            <div className="flex gap-2 justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                              <button
                                type="button"
                                onClick={() => setMostrarFormCargoExtra(false)}
                                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="submit"
                                disabled={cargandoPago || Number(montoExtra) <= 0}
                                className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                              >
                                {cargandoPago ? <RefreshCw className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                                <span>Registrar cargo extra</span>
                              </button>
                            </div>
                          </form>
                        </div>
                      </div>
                    )}

                    {/* Modal Popup de Registrar Pago de Cuota */}
                    {mostrarFormPago && (
                      <div 
                        onClick={(e) => { if (e.target === e.currentTarget) setMostrarFormPago(false); }}
                        className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[10010] flex items-center justify-center p-4 animate-in fade-in duration-200"
                      >
                        <div 
                          onClick={(e) => e.stopPropagation()}
                          className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 animate-in zoom-in-95 duration-200"
                        >
                          <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                              <span className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-black text-[10px] px-2.5 py-0.5 rounded-full uppercase">
                                Pago de Cuota
                              </span>
                              <h4 className="font-black text-slate-900 dark:text-white text-sm">
                                {cuotaIdxSeleccionada !== null 
                                  ? `Cuota ${(cuotaIdxSeleccionada + 1).toString().padStart(2, '0')}`
                                  : `Cuota ${(nextPendingCuota ? nextPendingCuota.idx + 1 : 1).toString().padStart(2, '0')}`
                                }
                              </h4>
                            </div>
                            <button 
                              type="button" 
                              onClick={() => setMostrarFormPago(false)}
                              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                            >
                              <X className="size-5" />
                            </button>
                          </div>

                          <div className="space-y-3.5">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                Monto a pagar (S/)
                              </label>
                              <div className="relative flex items-center">
                                <span className="absolute left-3 text-slate-400 dark:text-slate-500 font-bold text-xs pointer-events-none">
                                  S/
                                </span>
                                <input 
                                  type="number"
                                  step="0.5"
                                  value={montoPago}
                                  onChange={(e) => setMontoPago(e.target.value)}
                                  className="w-full pl-8 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-black text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none tabular-nums"
                                />
                              </div>
                              <span className="text-[10px] text-slate-400 mt-1 block">
                                Acepta abono parcial o cancelación total de la cuota.
                              </span>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                Método de pago
                              </label>
                              <select
                                value={metodo}
                                onChange={(e) => {
                                  setMetodo(e.target.value);
                                  if (e.target.value === 'Efectivo') {
                                    setNroOperacion('-');
                                  } else if (nroOperacion === '-' || nroOperacion === 'N/A') {
                                    setNroOperacion('');
                                  }
                                }}
                                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                              >
                                <option value="">Seleccione método de pago...</option>
                                {METODOS_PAGO.map((metodoPago) => <option key={metodoPago} value={metodoPago}>{metodoPago}</option>)}
                              </select>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                  N.º Recibo (Institucional)
                                </label>
                                <input 
                                  type="text"
                                  readOnly
                                  value={comprobante}
                                  placeholder="REC-2026-00001"
                                  className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs tabular-nums font-bold text-slate-600 dark:text-slate-300 cursor-not-allowed outline-none"
                                />
                                <span className="text-[10px] text-slate-400 mt-0.5 block">
                                  Correlativo oficial EDUMIN
                                </span>
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                  N.º Operación Bancaria
                                </label>
                                <input 
                                  type="text"
                                  disabled={metodo === 'Efectivo'}
                                  value={metodo === 'Efectivo' ? 'No aplica (efectivo)' : nroOperacion}
                                  onChange={(e) => setNroOperacion(e.target.value)}
                                  placeholder="Número de operación"
                                  className={`w-full px-3.5 py-2.5 border rounded-xl text-xs tabular-nums font-bold focus:ring-2 focus:ring-emerald-500 outline-none ${
                                    metodo === 'Efectivo'
                                      ? 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 border-slate-200 dark:border-slate-800 italic cursor-not-allowed'
                                      : 'bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border-slate-200 dark:border-slate-700'
                                  }`}
                                />
                                <span className="text-[10px] text-slate-400 mt-0.5 block">
                                  Código de transacción / Yape / Voucher
                                </span>
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                                Fecha de pago
                              </label>
                              <input
                                type="date"
                                value={fechaPagoForm}
                                onChange={(e) => setFechaPagoForm(e.target.value)}
                                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                              />
                              <span className="text-[10px] text-slate-400 mt-0.5 block">
                                Por defecto la fecha de hoy. Puedes cambiarla si pagó en otra fecha.
                              </span>
                            </div>
                          </div>

                          <div className="flex gap-2 justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => setMostrarFormPago(false)}
                              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              onClick={async () => {
                                onSetPagoIdParaValidar(creditoSeleccionado?.id || null);
                                await onRegistrarPago(
                                  cuotaIdxSeleccionada !== null ? cuotaIdxSeleccionada : undefined,
                                  undefined,
                                  {
                                    nro_recibo: comprobante,
                                    nro_operacion: metodo === 'Efectivo' ? '-' : (nroOperacion?.trim() || undefined),
                                    fecha_pago: fechaPagoForm || new Date().toISOString().split('T')[0]
                                  }
                                );
                                setMostrarFormPago(false);
                              }}
                              disabled={cargandoPago || Number(montoPago) <= 0 || !metodo}
                              title={!metodo ? 'Selecciona un método de pago' : undefined}
                              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
                            >
                              {cargandoPago ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Coins className="w-4 h-4" />}
                              <span>{cargandoPago ? 'Procesando...' : `Registrar pago (S/ ${Number(montoPago || 0).toFixed(2)})`}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Tabla de Cuotas (Cuota 01 a Cuota 06 Dinámica) */}
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <Calendar className="size-4 text-indigo-600 dark:text-indigo-400" /> Desglose de cuotas
                        </h4>
                        <span className="text-[10px] text-slate-400 tabular-nums">Sincronizado con Supabase</span>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 shadow-sm">
                        <table className="w-full min-w-[1180px] text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                              <th className="py-2.5 px-4 text-center whitespace-nowrap">Cuota</th>
                              <th className="py-2.5 px-4">Concepto</th>
                              <th className="py-2.5 px-4 whitespace-nowrap">Monto programado</th>
                              <th className="py-2.5 px-4 whitespace-nowrap">Fecha de vencimiento</th>
                              <th className="py-2.5 px-4 whitespace-nowrap">Pagado</th>
                              <th className="py-2.5 px-4 whitespace-nowrap">N.º recibo</th>
                              <th className="py-2.5 px-4 whitespace-nowrap">Estado de cuota</th>
                              <th className="py-2.5 px-4 text-right">Acciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                            {cuotasAMostrar.map(({ val: cuotaVal, idx }: { val: string; idx: number }) => {
                              const nroFmt = (idx + 1).toString().padStart(2, '0');
                              const pagadoNum = Number(cuotaVal) || 0;
                              const planNum = obtenerPlanCuota(idx);
                              const pendienteNum = Math.max(0, planNum - pagadoNum);
                              const esCuotaGratuita = planNum === 0 && totalDeudaCredito <= 0;
                              const estaTotalmentePagada = (pagadoNum >= planNum && planNum > 0) || esCuotaGratuita;
                              const esPagoParcial = pagadoNum > 0 && pagadoNum < planNum;

                              const fechaVencCuota = creditoSeleccionado?.fechas_vencimiento?.[idx] 
                                ? formatearFechaVisual(creditoSeleccionado.fechas_vencimiento[idx]) 
                                : formatearFechaVisual(resolverFechaVencimiento(idx, null, creditoSeleccionado?.created_at));

                              const reciboAsociado = creditoSeleccionado?.cuotas_recibos?.[idx];
                              let nroReciboCuota = reciboAsociado?.nro_recibo || null;
                              if (!nroReciboCuota && pagadoNum > 0) {
                                const otrosConMismoRecibo = Object.entries(creditoSeleccionado?.cuotas_recibos || {})
                                  .some(([k, v]: [string, any]) => Number(k) !== idx && v?.nro_recibo === creditoSeleccionado?.nro_recibo);
                                if (!otrosConMismoRecibo && (idx === 0 || !creditoSeleccionado?.cuotas_recibos?.[0]?.nro_recibo)) {
                                  nroReciboCuota = creditoSeleccionado?.nro_recibo || null;
                                }
                              }
                              const nroOperacionCuota = reciboAsociado?.nro_operacion || (pagadoNum > 0 ? creditoSeleccionado?.nro_operacion : null);
                              const recibosCuotaLista: Array<{ nro_recibo: string; nro_operacion?: string | null; metodo?: string; fecha?: string; monto: number }> =
                                Array.isArray(reciboAsociado?.recibos) && reciboAsociado.recibos.length > 0
                                  ? reciboAsociado.recibos
                                  : (pagadoNum > 0
                                      ? [{
                                          nro_recibo: nroReciboCuota || creditoSeleccionado?.nro_recibo || 'Sin recibo',
                                          nro_operacion: nroOperacionCuota,
                                          metodo: reciboAsociado?.metodo || 'Sin registro',
                                          fecha: reciboAsociado?.fecha || creditoSeleccionado?.created_at,
                                          monto: pagadoNum,
                                        }]
                                      : []);

                              return (
                                <tr key={idx} className={estaTotalmentePagada ? 'bg-emerald-50/30 dark:bg-emerald-950/20' : esPagoParcial ? 'bg-sky-50/30 dark:bg-sky-950/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}>
                                  <td className="py-3 px-4 font-bold text-center whitespace-nowrap text-slate-700 dark:text-slate-300">
                                    Cuota {nroFmt}
                                  </td>
                                  <td className="py-3 px-4 min-w-[340px] whitespace-nowrap font-bold text-slate-900 dark:text-white">
                                    {cuotasAMostrar.length === 1
                                      ? `Cuota única - ${creditoSeleccionado?.programa || alumnoSeleccionado.diplomado_actual || 'Programa'}`
                                      : `Cuota ${nroFmt} - ${creditoSeleccionado?.programa || alumnoSeleccionado.diplomado_actual || 'Programa'}`}
                                  </td>
                                  <td className="py-3 px-4 tabular-nums whitespace-nowrap font-bold text-slate-800 dark:text-slate-200">
                                    S/ {planNum.toFixed(2)}
                                  </td>
                                  <td className="py-3 px-4 tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-400 font-semibold">
                                    {fechaVencCuota}
                                  </td>
                                  <td className="py-3 px-4 tabular-nums whitespace-nowrap font-bold text-emerald-600 dark:text-emerald-400">
                                    S/ {pagadoNum.toFixed(2)}
                                  </td>
                                  <td className="py-3 px-4 text-[11px] whitespace-nowrap">
                                    {pagadoNum > 0 ? (
                                      <div className="flex flex-col gap-0.5">
                                        {recibosCuotaLista.map((rec, rIdx) => (
                                          <span key={rIdx} className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                                            {rec.nro_recibo || 'Registrado'}
                                          </span>
                                        ))}
                                      </div>
                                    ) : esCuotaGratuita ? (
                                      <span className="text-slate-400 dark:text-slate-500 italic text-[10px]">No aplica</span>
                                    ) : (
                                      <span className="text-slate-300 dark:text-slate-600 italic text-[10px]">Por emitir</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 font-bold whitespace-nowrap">
                                    {estaTotalmentePagada ? (
                                      <span className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800 inline-flex items-center gap-1">
                                        <CheckCircle2 className="size-3" /> {esCuotaGratuita ? 'Sin costo' : 'Pagado'}
                                      </span>
                                    ) : esPagoParcial ? (
                                      <span className="bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 text-[10px] px-2.5 py-0.5 rounded-full border border-sky-200 dark:border-sky-800 inline-flex items-center gap-1">
                                        Abono parcial
                                      </span>
                                    ) : (
                                      <span className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-800 inline-flex items-center gap-1">
                                        Pendiente
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-right">
                                    <div className="flex flex-col items-end justify-center gap-1.5">
                                      {pagadoNum > 0 && (
                                        <>
                                          {recibosCuotaLista.map((rec, rIdx) => (
                                            <button
                                              key={rIdx}
                                              type="button"
                                              onClick={() => {
                                                const progCuota = creditoSeleccionado?.programa || alumnoSeleccionado.diplomado_actual || 'Programa';
                                                const conceptoCuota = cuotasAMostrar.length === 1
                                                  ? `Cuota única - ${progCuota}`
                                                  : `Cuota ${nroFmt} - ${progCuota}`;
                                                onSetReciboImprimir({
                                                  id: rec.nro_recibo || nroReciboCuota || creditoSeleccionado?.nro_recibo || 'Sin recibo',
                                                  programa: progCuota,
                                                  concepto: (rec as any).concepto || conceptoCuota,
                                                  monto: Number(rec.monto ?? pagadoNum),
                                                  metodo: rec.metodo || creditoSeleccionado?.cuotas_recibos?.[idx]?.metodo || 'Sin registro',
                                                  fecha: rec.fecha || creditoSeleccionado?.cuotas_recibos?.[idx]?.fecha || creditoSeleccionado?.created_at,
                                                  comprobante: rec.nro_recibo || nroReciboCuota || creditoSeleccionado?.nro_recibo || 'Sin recibo',
                                                  nro_recibo: rec.nro_recibo || nroReciboCuota || creditoSeleccionado?.nro_recibo || 'Sin recibo',
                                                  nro_operacion: rec.nro_operacion && rec.nro_operacion !== 'N/A' ? rec.nro_operacion : '-'
                                                });
                                              }}
                                              className="text-[10px] text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 font-bold underline cursor-pointer"
                                              title="Ver recibo oficial"
                                            >
                                              Ver recibo
                                            </button>
                                          ))}
                                          <button
                                            type="button"
                                            onClick={() => onSetPagoParaAnular({ id: creditoSeleccionado?.id, numero_documento: alumnoSeleccionado.numero_documento, cuota_index: idx, monto: pagadoNum })}
                                            className="text-[10px] text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 font-bold underline cursor-pointer"
                                          >
                                            Anular
                                          </button>
                                        </>
                                      )}
                                      {!estaTotalmentePagada && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setCuotaIdxSeleccionada(idx);
                                            const montoASugerir = pendingCuotasList.length === 1 && totalDeudaCredito > 0 
                                              ? totalDeudaCredito 
                                              : (pendienteNum > 0 ? pendienteNum : planNum);
                                            setMontoPago(String(montoASugerir > 0 ? montoASugerir : planNum));
                                            setComprobante(siguienteRecibo || 'REC-2026-00001');
                                            onSetPagoIdParaValidar(creditoSeleccionado?.id || null);
                                            setMostrarFormPago(true);
                                          }}
                                          disabled={cargandoPago}
                                          className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 rounded-lg text-[10px] font-bold transition shadow-sm cursor-pointer inline-flex items-center gap-1"
                                        >
                                          <CreditCard className="size-3" /> Registrar pago
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Historial Integrado de Cargos Extras */}
                    <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex justify-between items-center">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <Plus className="size-4 text-indigo-600 dark:text-indigo-400" /> Historial de cargos extras registrados
                        </h4>
                        <span className="text-[10px] text-slate-400 tabular-nums font-semibold">
                          {cargosExtras.length} cargo{cargosExtras.length === 1 ? '' : 's'} adicional{cargosExtras.length === 1 ? '' : 'es'}
                        </span>
                      </div>

                      {cargosExtras.length === 0 ? (
                        <div className="bg-slate-50 dark:bg-slate-800/20 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-5 text-center text-xs text-slate-400 font-medium">
                          No se registran cargos adicionales para este estudiante.
                        </div>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 shadow-sm">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                                <th className="py-2.5 px-4">Concepto</th>
                                <th className="py-2.5 px-4">Monto</th>
                                <th className="py-2.5 px-4">N.º Recibo</th>
                                <th className="py-2.5 px-4">Fecha</th>
                                <th className="py-2.5 px-4">Estado</th>
                                <th className="py-2.5 px-4 text-right">Acciones</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {cargosExtras.map((cargo: any, idx: number) => {
                                let nroReciboCargo = cargo.nro_recibo || (cargo.comprobante?.startsWith('REC-') ? cargo.comprobante : null);
                                if (nroReciboCargo && (/CARGO/i.test(nroReciboCargo) || /^REC-\d{4}-\d{4,8}-\d+$/i.test(nroReciboCargo))) {
                                  nroReciboCargo = null;
                                }
                                const nroOperacionCargo = cargo.nro_operacion && cargo.nro_operacion !== 'N/A' ? cargo.nro_operacion : '-';
                                return (
                                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 font-medium">
                                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{cargo.concepto || 'Cargo adicional'}</td>
                                    <td className="py-3 px-4 tabular-nums font-bold text-slate-800 dark:text-slate-200">S/ {Number(cargo.monto || 0).toFixed(2)}</td>
                                    <td className="py-3 px-4 text-[11px]">
                                      <span className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                                        {nroReciboCargo || 'Registrado'}
                                      </span>
                                    </td>
                                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{cargo.created_at ? new Date(cargo.created_at).toLocaleDateString('es-PE') : '-'}</td>
                                    <td className="py-3 px-4">
                                      <span className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800 font-bold">
                                        {cargo.estado || 'Aprobado'}
                                      </span>
                                    </td>
                                    <td className="py-3 px-4 text-right">
                                      <div className="flex items-center justify-end gap-2">
                                        <button
                                          type="button"
                                          onClick={() => onSetReciboImprimir({
                                            id: nroReciboCargo,
                                            monto: cargo.monto,
                                            metodo: cargo.metodo || 'Sin registro',
                                            comprobante: nroReciboCargo,
                                            nro_recibo: nroReciboCargo,
                                            nro_operacion: nroOperacionCargo
                                          })}
                                          className="text-[10px] text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 font-bold underline cursor-pointer"
                                          title="Ver recibo oficial"
                                        >
                                          Ver recibo
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onSetPagoParaAnular({ id: cargo.id, numero_documento: alumnoSeleccionado.numero_documento, is_cargo_extra: true, monto: cargo.monto })}
                                          className="text-[10px] text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 font-bold underline cursor-pointer"
                                        >
                                          Anular cargo
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
                </>
              )}

            </div>
          )}

          {/* TAB 3: CERTIFICACIONES Y DIPLOMAS ASIGNADOS */}
          {modalTab === 'certificaciones' && (
            <div className="space-y-6">
              
              {/* Encabezado y Métricas de Certificaciones */}
              {exitoCert360 && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>{exitoCert360}</span>
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setModalHabilitarCertAbierto(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 transition cursor-pointer shadow-sm"
                >
                  <Award className="size-4" /> Habilitar certificado
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <button
                  type="button"
                  onClick={() => setFiltroTipoCert360('TODOS')}
                  className={`text-left px-3.5 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border transition cursor-pointer ${
                    filtroTipoCert360 === 'TODOS'
                      ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                      : 'border-indigo-200 dark:border-indigo-900/60 hover:border-indigo-400'
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-indigo-700 dark:text-indigo-400 block tracking-wider">
                    Total emitidas
                  </span>
                  <strong className="text-lg font-black text-indigo-900 dark:text-indigo-200 block mt-0.5 tabular-nums">
                    {todasCertificaciones.length}
                  </strong>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTipoCert360((prev) => (prev === 'MODULAR' ? 'TODOS' : 'MODULAR'))}
                  className={`text-left px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border transition cursor-pointer ${
                    filtroTipoCert360 === 'MODULAR'
                      ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                      : 'border-emerald-200 dark:border-emerald-900/60 hover:border-emerald-400'
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400 block tracking-wider">
                    Modulares
                  </span>
                  <strong className="text-lg font-black text-emerald-900 dark:text-emerald-200 block mt-0.5 tabular-nums">
                    {todasCertificaciones.filter((c: any) => c.tipo === 'MODULAR').length}
                  </strong>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTipoCert360((prev) => (prev === 'DIPLOMA' ? 'TODOS' : 'DIPLOMA'))}
                  className={`text-left px-3.5 py-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 border transition cursor-pointer ${
                    filtroTipoCert360 === 'DIPLOMA'
                      ? 'border-purple-500 ring-2 ring-purple-500/30'
                      : 'border-purple-200 dark:border-purple-900/60 hover:border-purple-400'
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-purple-700 dark:text-purple-400 block tracking-wider">
                    Diplomas
                  </span>
                  <strong className="text-lg font-black text-purple-900 dark:text-purple-200 block mt-0.5 tabular-nums">
                    {todasCertificaciones.filter((c: any) => c.tipo === 'DIPLOMA').length}
                  </strong>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTipoCert360((prev) => (prev === 'CURSO_TALLER' ? 'TODOS' : 'CURSO_TALLER'))}
                  className={`text-left px-3.5 py-2.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 border transition cursor-pointer ${
                    filtroTipoCert360 === 'CURSO_TALLER'
                      ? 'border-cyan-500 ring-2 ring-cyan-500/30'
                      : 'border-cyan-200 dark:border-cyan-900/60 hover:border-cyan-400'
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-cyan-700 dark:text-cyan-400 block tracking-wider">
                    Cursos / Talleres
                  </span>
                  <strong className="text-lg font-black text-cyan-900 dark:text-cyan-200 block mt-0.5 tabular-nums">
                    {todasCertificaciones.filter((c: any) => c.tipo === 'CURSO' || c.tipo === 'TALLER').length}
                  </strong>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTipoCert360((prev) => (prev === 'ADICIONAL' ? 'TODOS' : 'ADICIONAL'))}
                  className={`text-left px-3.5 py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border transition cursor-pointer ${
                    filtroTipoCert360 === 'ADICIONAL'
                      ? 'border-sky-500 ring-2 ring-sky-500/30'
                      : 'border-sky-200 dark:border-sky-900/60 hover:border-sky-400'
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-sky-700 dark:text-sky-400 block tracking-wider">
                    Adicionales
                  </span>
                  <strong className="text-lg font-black text-sky-900 dark:text-sky-200 block mt-0.5 tabular-nums">
                    {todasCertificaciones.filter((c: any) => c.tipo === 'CIP' || c.tipo === 'MIAMI' || c.tipo === 'EXTERNA').length}
                  </strong>
                </button>
              </div>

              {/* Contenido: Tabla de certificaciones o Estado Vacío */}
              {cargandoCerts ? (
                <div className="py-16 text-center text-slate-500 dark:text-slate-400">
                  <RefreshCw className="size-6 animate-spin mx-auto mb-2 text-indigo-600" />
                  <p className="text-xs font-semibold">Cargando certificaciones del estudiante...</p>
                </div>
              ) : todasCertificaciones.length === 0 ? (
                <div className="py-16 px-6 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl bg-slate-50/50 dark:bg-slate-900/30">
                  <div className="size-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-3 shadow-inner">
                    <Award className="size-7" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Sin certificaciones emitidas aún
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
                    Este estudiante no registra certificados emitidos hasta el momento. Las certificaciones se generan automáticamente conforme el estudiante apruebe los módulos de sus diplomados o talleres.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Award className="size-4 text-indigo-600 dark:text-indigo-400" />
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                        Certificados y Diplomas Asignados
                      </h4>
                    </div>
                    <span className="text-[10px] text-slate-400 font-semibold tabular-nums">
                      {certificacionesFiltradas.length} registro(s)
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-800/60 text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">
                          <th className="py-3 px-4">Código QR</th>
                          <th className="py-3 px-4">Tipo</th>
                          <th className="py-3 px-4">Programa / Módulo</th>
                          <th className="py-3 px-4 text-center">Nota</th>
                          <th className="py-3 px-4 whitespace-nowrap">Horas / créditos</th>
                          <th className="py-3 px-4">Emisión</th>
                          <th className="py-3 px-4 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {certificacionesFiltradas.map((cert: any, idx: number) => {
                          const codigo = cert.codigo_verificacion || cert.codigo || '-';
                          const esModular = cert.tipo === 'MODULAR';
                          const esDiploma = cert.tipo === 'DIPLOMA';

                          return (
                            <tr key={cert.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="py-3 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                                <div className="flex items-center gap-1.5">
                                  <span>{codigo}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(codigo);
                                      setCodigoCopiado(codigo);
                                      setTimeout(() => setCodigoCopiado(null), 2000);
                                    }}
                                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded transition-colors cursor-pointer"
                                    title="Copiar código de verificación"
                                  >
                                    {codigoCopiado === codigo ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                                  </button>
                                </div>
                              </td>

                              <td className="py-3 px-4">
                                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                  esModular
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                    : esDiploma
                                    ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                                    : 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800'
                                }`}>
                                  {cert.tipo || 'CERTIFICADO'}
                                </span>
                              </td>

                              <td className="py-3 px-4">
                                <p className="font-bold text-slate-900 dark:text-white leading-tight">
                                  {cert.programa_titulo || 'Sin título'}
                                </p>
                                {cert.modulo_titulo && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {cert.modulo_titulo}
                                  </p>
                                )}
                              </td>

                              <td className="py-3 px-4 text-center tabular-nums">
                                <span className="font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800 text-[11px]">
                                  {Number(cert.nota_final ?? cert.nota ?? 20)}
                                </span>
                              </td>

                              <td className="py-3 px-4 text-slate-600 dark:text-slate-300 tabular-nums text-[11px]">
                                <span className="flex min-w-[150px] flex-col gap-1 whitespace-nowrap">
                                  <span>{String(cert.horas_lectivas || '108 horas').split(/\s+y\s+\d+\s+cr[eé]ditos?.*$/i)[0]}</span>
                                  {cert.creditos && <span className="text-slate-500 dark:text-slate-400">{cert.creditos}</span>}
                                  {!cert.creditos && /\d+\s+cr[eé]ditos?/i.test(String(cert.horas_lectivas || '')) && (
                                    <span className="text-slate-500 dark:text-slate-400">{String(cert.horas_lectivas).match(/\d+\s+cr[eé]ditos?.*$/i)?.[0]}</span>
                                  )}
                                </span>
                              </td>

                              <td className="py-3 px-4 text-slate-500 dark:text-slate-400 tabular-nums text-[11px]">
                                {cert.fecha_emision ? String(cert.fecha_emision).split('T')[0] : '-'}
                              </td>

                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <a
                                    href={`/validar/${codigo}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold transition-colors border border-indigo-200/60 dark:border-indigo-800/60 cursor-pointer"
                                  >
                                    <span>Validar</span>
                                    <ExternalLink className="size-3" />
                                  </a>
                                  <button
                                    type="button"
                                    disabled={anulandoCertCodigo === codigo}
                                    onClick={() => handleAnularEmisionCertificado(cert)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 text-[11px] font-bold transition-colors border border-rose-200/60 dark:border-rose-800/60 cursor-pointer disabled:opacity-50"
                                    title="Anular y eliminar emisión"
                                  >
                                    <Trash2 className="size-3" />
                                    <span>{anulandoCertCodigo === codigo ? 'Anulando...' : 'Anular'}</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            </div>
          )}
          {modalTab === 'academico' && (() => {
            const normStr = (s?: string | null) =>
              (s || '')
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '');

            const stripDipPrefix = (s?: string | null) =>
              normStr(s).replace(/^(diplomado-en-|especialista-en-)/, '');

            const esTallerItem = (c: any) => {
              if (!c) return false;
              const tipo = String(c.tipo || '').toUpperCase();
              const id = String(c.id || '').toLowerCase();
              const cod = String(c.codigo || '').toLowerCase();
              const cat = String(c.categoria || '').toLowerCase();
              const tit = String(c.titulo || '').toLowerCase();
              return (
                tipo === 'TALLER' ||
                cat.includes('taller') ||
                id.startsWith('tal-') ||
                cod.startsWith('tal-') ||
                tit.startsWith('taller de') ||
                Boolean(c.esRegalo)
              );
            };

            const catalogoActivo = propTieneDiplomadosConModulos
              ? propCatalogoList
              : catalogoFetched.length > 0
              ? catalogoFetched
              : propCatalogoList;

            const listDiplomadosExistentes = (
              alumnoSeleccionado.diplomados_lista && alumnoSeleccionado.diplomados_lista.length > 0
                ? alumnoSeleccionado.diplomados_lista
                : (alumnoSeleccionado.diplomados_json || []).map((d: any) => d.titulo)
            ) as string[];

            const allCursosYTalleresJson = Array.isArray(alumnoSeleccionado.cursos_json)
              ? alumnoSeleccionado.cursos_json
              : [];

            const cursosRealesJson = allCursosYTalleresJson.filter((c: any) => !esTallerItem(c));
            const talleresJson = allCursosYTalleresJson.filter((c: any) => esTallerItem(c));

            const listCursosExistentes = cursosRealesJson.map((c: any) => c.titulo || c.codigo) as string[];
            const listTalleresExistentes = talleresJson.map((t: any) => t.titulo || t.codigo) as string[];

            // Catálogo oficial desde Supabase separado por tipo
            const catalogoDiplomadosOficiales = catalogoActivo.filter(
              (d: any) => d && (d.tipo === 'diplomado' || String(d.codigo || d.id || '').toUpperCase().startsWith('DIP-'))
            );
            const catalogoCursosOficiales = catalogoActivo.filter(
              (d: any) => d && (d.tipo === 'curso' || String(d.codigo || d.id || '').toUpperCase().startsWith('CUR-'))
            );
            const catalogoTalleresOficiales = catalogoActivo.filter(
              (d: any) => d && (d.tipo === 'taller' || String(d.codigo || d.id || '').toUpperCase().startsWith('TAL-'))
            );

            const titulosCatalogo22 = catalogoDiplomadosOficiales
              .map((d: any) => (d.titulo || d.nombre || '').trim().toUpperCase())
              .filter(Boolean);

            const titulosOficiales22 = titulosCatalogo22.length > 0 ? titulosCatalogo22 : [
              "DERECHO MINERO",
              "ESPECIALISTA EN COMERCIO INTERNACIONAL: GESTIÓN ADUANERA Y LOGÍSTICA",
              "GEOLOGÍA MINERA",
              "GEOMECÁNICA SUBTERRÁNEA Y SUPERFICIAL",
              "GEOMETALURGIA",
              "GEOTECNIA MINERA",
              "GERENCIA DE SISTEMAS INTEGRADOS DE GESTIÓN HSEQ",
              "GERENCIA ESTRATÉGICA Y LIDERAZGO DE EQUIPOS EN LA MINERÍA",
              "GESTIÓN AMBIENTAL PARA EL SECTOR MINERO E INDUSTRIAL",
              "GESTIÓN DE CONTROL OPERATIVO EN PROCESOS MINEROS",
              "GESTIÓN DE OPERACIONES INDUSTRIALES",
              "GESTIÓN ESTRATÉGICA PARA EMPRESAS UTILIZANDO BIG DATA Y ANÁLISIS PREDICTIVO",
              "GESTIÓN LOGÍSTICA: COMPRAS, INVENTARIOS Y MANEJO DE PROVEEDORES",
              "GESTIÓN LOGÍSTICA Y ALMACENES EN MINERÍA",
              "GESTIÓN LOGÍSTICA Y PROVEEDORES EN INDUSTRIA Y MINERÍA",
              "GESTIÓN MINERA",
              "LEGISLACIÓN LABORAL Y ELABORACIÓN DE PLANILLAS",
              "MINERÍA 4.0 Y DIGITALIZACIÓN MINERA",
              "PREVENCIÓN DE LA CONFLICTIVIDAD, RIESGOS SOCIALES Y RESPONSABILIDAD SOCIAL MINERA",
              "SEGURIDAD INDUSTRIAL",
              "SEGURIDAD Y SALUD OCUPACIONAL EN LA INDUSTRIA Y MINERÍA",
              "SUPPLY CHAIN MANAGEMENT EN INDUSTRIA Y MINERÍA"
            ];

            const opcionesCursos76 = catalogoCursosOficiales.map((d: any, idx: number) => ({
              codigo: d.codigo || `CUR-${(idx + 1).toString().padStart(2, '0')}`,
              titulo: (d.titulo || d.nombre || '').trim().toUpperCase()
            })).filter((c: any) => Boolean(c.titulo));

            const opcionesTalleres = catalogoTalleresOficiales.length > 0
              ? catalogoTalleresOficiales.map((t: any, idx: number) => ({
                  codigo: t.codigo || `TAL-${(idx + 1).toString().padStart(2, '0')}`,
                  titulo: (t.titulo || t.nombre || '').trim().toUpperCase()
                }))
              : [
                  { codigo: 'TAL-01', titulo: 'TALLER DE SOFT SKILLS EN LA INDUSTRIA Y MINERÍA' },
                  { codigo: 'TAL-02', titulo: 'TALLER DE SEGURIDAD BASADA EN EL COMPORTAMIENTO' }
                ];

            const handleGuardarDiplomadosSubmit = async (nuevosDips: string[]) => {
              setCargandoDiplomadoAccion(true);
              try {
                const res = await fetch('/api/admin/estudiantes', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'update_diplomados',
                    studentId: alumnoSeleccionado.id,
                    numero_documento: alumnoSeleccionado.numero_documento,
                    diplomados: nuevosDips
                  })
                });

                if (res.ok) {
                  alert('Diplomados actualizados y sincronizados en la base de datos.');
                  if (onRefetchEstudiantes) onRefetchEstudiantes(true);
                } else {
                  const errData = await res.json();
                  alert(`Error al actualizar: ${errData.error}`);
                }
              } catch (e: any) {
                alert(`Error de conexión: ${e.message}`);
              } finally {
                setCargandoDiplomadoAccion(false);
              }
            };

            const handleGuardarCursosYTalleresSubmit = async (
              itemsActualizados: any[],
              tipoActualizado: 'cursos' | 'talleres'
            ) => {
              if (tipoActualizado === 'cursos') setCargandoCursoAccion(true);
              else setCargandoTallerAccion(true);

              try {
                const res = await fetch('/api/admin/estudiantes', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'update_cursos',
                    studentId: alumnoSeleccionado.id,
                    numero_documento: alumnoSeleccionado.numero_documento,
                    cursos: itemsActualizados
                  })
                });

                if (res.ok) {
                  alert(
                    tipoActualizado === 'cursos'
                      ? 'Cursos de especialización actualizados en la base de datos.'
                      : 'Talleres actualizados en la base de datos.'
                  );
                  if (onRefetchEstudiantes) onRefetchEstudiantes(true);
                } else {
                  const errData = await res.json();
                  alert(`Error al actualizar: ${errData.error}`);
                }
              } catch (e: any) {
                alert(`Error de conexión: ${e.message}`);
              } finally {
                if (tipoActualizado === 'cursos') setCargandoCursoAccion(false);
                else setCargandoTallerAccion(false);
              }
            };

            const handleAgregarNuevoDiplomado = () => {
              if (!nuevoDiplomadoSeleccionado) {
                alert('Por favor selecciona un diplomado de la lista.');
                return;
              }
              if (listDiplomadosExistentes.some(d => stripDipPrefix(d) === stripDipPrefix(nuevoDiplomadoSeleccionado))) {
                alert('El alumno ya tiene asignado este diplomado.');
                return;
              }
              const actualizados = [...listDiplomadosExistentes, nuevoDiplomadoSeleccionado];
              handleGuardarDiplomadosSubmit(actualizados);
              setNuevoDiplomadoSeleccionado('');
            };

            const handleQuitarDiplomadoExistente = (indexAQuitar: number) => {
              if (!window.confirm('¿Desea desvincular este diplomado del estudiante?')) return;
              const actualizados = listDiplomadosExistentes.filter((_, idx) => idx !== indexAQuitar);
              handleGuardarDiplomadosSubmit(actualizados);
            };

            const handleAgregarNuevoCurso = () => {
              if (!nuevoCursoSeleccionado) {
                alert('Por favor selecciona un curso de la lista.');
                return;
              }
              if (listCursosExistentes.some(c => normStr(c) === normStr(nuevoCursoSeleccionado))) {
                alert('El alumno ya tiene asignado este curso.');
                return;
              }
              const actualizados = [...cursosRealesJson, { titulo: nuevoCursoSeleccionado, tipo: 'CURSO' }, ...talleresJson];
              handleGuardarCursosYTalleresSubmit(actualizados, 'cursos');
              setNuevoCursoSeleccionado('');
            };

            const handleQuitarCursoExistente = (indexAQuitar: number) => {
              if (!window.confirm('¿Desea desvincular este curso del estudiante?')) return;
              const cursosRestantes = cursosRealesJson.filter((_: any, idx: number) => idx !== indexAQuitar);
              handleGuardarCursosYTalleresSubmit([...cursosRestantes, ...talleresJson], 'cursos');
            };

            const handleAgregarNuevoTaller = () => {
              if (!nuevoTallerSeleccionado) {
                alert('Por favor selecciona un taller de la lista.');
                return;
              }
              if (listTalleresExistentes.some(t => normStr(t) === normStr(nuevoTallerSeleccionado))) {
                alert('El alumno ya tiene asignado este taller.');
                return;
              }
              const tallerCat = catalogoTalleresOficiales.find((t: any) => normStr(t.titulo) === normStr(nuevoTallerSeleccionado));
              const actualizados = [
                ...cursosRealesJson,
                ...talleresJson,
                {
                  titulo: nuevoTallerSeleccionado,
                  codigo: tallerCat?.codigo,
                  id: tallerCat?.id,
                  tipo: 'TALLER'
                }
              ];
              handleGuardarCursosYTalleresSubmit(actualizados, 'talleres');
              setNuevoTallerSeleccionado('');
            };

            const handleQuitarTallerExistente = (indexAQuitar: number) => {
              if (!window.confirm('¿Desea desvincular este taller del estudiante?')) return;
              const talleresRestantes = talleresJson.filter((_: any, idx: number) => idx !== indexAQuitar);
              handleGuardarCursosYTalleresSubmit([...cursosRealesJson, ...talleresRestantes], 'talleres');
            };

            // Créditos base reales exclusivamente desde cupos_creditos de Supabase
            const paqueteNombre = (alumnoSeleccionado.paquete_adquirido || 'SIN PAQUETE').toUpperCase();
            const cuposDipObj = alumnoSeleccionado.cupos_creditos?.diplomados;
            const cuposCurObj = alumnoSeleccionado.cupos_creditos?.cursos;
            const baseDip = Number(cuposDipObj?.asignados ?? 0);
            const baseCur = Number(cuposCurObj?.asignados ?? 0);

            const totalDipContratados = baseDip + extraDip;
            const totalCurContratados = baseCur + extraCur;

            const dipConsumidos = listDiplomadosExistentes.length;
            const curConsumidos = cursosRealesJson.length;

            const dipDisponibles = Math.max(0, totalDipContratados - dipConsumidos);
            const curDisponibles = Math.max(0, totalCurContratados - curConsumidos);

            const obtenerEstadoExamenConfig = (
              codigoPrograma: string,
              tipoPrograma: 'diplomado' | 'curso' | 'taller',
              moduloCodigo?: string,
              nombrePrograma?: string
            ): { aplicaExamen: boolean; notaMinima: number } => {
              const codNorm = normStr(codigoPrograma);
              const nomNorm = normStr(nombrePrograma);
              const modNorm = normStr(moduloCodigo);

              const porPrograma = configsExamenes.filter((cfg: any) => {
                const cCod = normStr(cfg.codigo_programa);
                const cNom = normStr(cfg.nombre_programa);
                return (codNorm && cCod === codNorm) || (nomNorm && cNom === nomNorm);
              });

              let matchCfg: any = null;
              if (porPrograma.length > 0) {
                if (tipoPrograma === 'diplomado' && modNorm) {
                  matchCfg =
                    porPrograma.find((cfg: any) => normStr(cfg.modulo) === modNorm) ||
                    porPrograma.find((cfg: any) => normStr(cfg.id).endsWith(`-${modNorm}`)) ||
                    null;
                } else {
                  matchCfg = porPrograma[0];
                }
              }

              if (matchCfg) {
                return {
                  aplicaExamen: matchCfg.aplica_examen !== false,
                  notaMinima: Number(matchCfg.nota_minima ?? 12)
                };
              }

              return {
                aplicaExamen: tipoPrograma !== 'taller',
                notaMinima: 12
              };
            };

            // Renderizador compartido de tarjetas para Cursos y Talleres (con nota, estado y borrar intento)
            const renderTarjetaProgramaIndividual = (
              item: any,
              idx: number,
              kind: 'curso' | 'taller',
              onRemove: (idx: number) => void
            ) => {
              const catList = kind === 'taller' ? catalogoTalleresOficiales : catalogoCursosOficiales;
              const catMatch = catList.find((d: any) =>
                (item.codigo && d.codigo && normStr(d.codigo) === normStr(item.codigo)) ||
                (item.id && d.id && normStr(d.id) === normStr(item.id)) ||
                (item.titulo && d.titulo && normStr(d.titulo) === normStr(item.titulo))
              );

              const titulo = item.titulo || catMatch?.titulo || item.codigo || (kind === 'taller' ? `Taller ${idx + 1}` : `Curso ${idx + 1}`);
              const codigo = catMatch?.codigo || item.codigo || (kind === 'taller' ? `TAL-0${idx + 1}` : `CUR-0${idx + 1}`);
              const programaId = catMatch?.id || item.id || codigo.toLowerCase();

              const { aplicaExamen, notaMinima } = obtenerEstadoExamenConfig(codigo, kind, undefined, titulo);

              const haRendido = Boolean(
                item.rendido ||
                (item.nota !== undefined && item.nota !== null && Number(item.nota) > 0)
              );
              const tieneNota = haRendido && item.nota !== undefined && item.nota !== null;
              const notaNum = tieneNota ? Number(item.nota) : null;
              const avanceRaw = Math.min(100, Math.max(0, Number(item.avance) || 0));
              const estaAprobado = aplicaExamen
                ? Boolean(item.completado) || (notaNum !== null && notaNum >= notaMinima)
                : Boolean(item.completado) || avanceRaw >= 100;
              const avancePct = estaAprobado ? 100 : avanceRaw;
              const resetKey = `${kind}:${codigo}:${titulo}`;
              const estaReiniciando = reiniciandoExamenKey === resetKey;

              const esVerde = kind === 'curso';

              return (
                <div
                  key={`${codigo}-${idx}`}
                  className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 bg-white dark:bg-slate-900 space-y-3 shadow-sm"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className={`text-white font-bold text-[10px] px-2.5 py-0.5 rounded-full shrink-0 ${
                          esVerde ? 'bg-emerald-600' : 'bg-amber-600'
                        }`}
                      >
                        {kind === 'taller' ? `Taller ${idx + 1}` : `Curso ${idx + 1}`}
                      </span>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {codigo}
                      </span>
                      {kind === 'taller' && item.esRegalo && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shrink-0">
                          Incluido en matrícula
                        </span>
                      )}
                      <h5 className="font-black text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                        {titulo}
                      </h5>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemove(idx)}
                      title={`Desvincular ${kind}`}
                      className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition self-end sm:self-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Estado de culminación */}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          estaAprobado
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : haRendido || avancePct > 0
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {estaAprobado ? (
                          <>
                            <CheckCircle2 className="size-3.5" /> Finalizado
                          </>
                        ) : haRendido || avancePct > 0 ? (
                          <>
                            <Clock className="size-3.5" /> En curso ({avancePct}%)
                          </>
                        ) : (
                          'Sin iniciar'
                        )}
                      </span>

                      {/* Estado y nota del examen (respetando configuración aplica_examen) */}
                      {haRendido && notaNum !== null ? (
                        <span
                          className={`font-bold px-2.5 py-1 rounded-lg text-[11px] border tabular-nums ${
                            notaNum >= notaMinima
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                              : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                          }`}
                        >
                          {notaNum >= notaMinima
                            ? `Examen aprobado · Nota: ${notaNum.toString().padStart(2, '0')}/20`
                            : `Examen desaprobado · Nota: ${notaNum.toString().padStart(2, '0')}/20`}
                        </span>
                      ) : !aplicaExamen ? (
                        <span className="bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-bold px-2.5 py-1 rounded-lg text-[11px] border border-slate-200 dark:border-slate-700">
                          No aplica examen
                        </span>
                      ) : (
                        <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold px-2.5 py-1 rounded-lg text-[11px] border border-slate-200 dark:border-slate-700">
                          Examen pendiente
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {avancePct < 100 && (
                        <button
                          type="button"
                          disabled={completandoAvanceKey === resetKey}
                          onClick={() =>
                            handleCompletarAvance100({
                              key: resetKey,
                              tipoPrograma: kind,
                              programaTitulo: titulo,
                              programaCodigo: codigo,
                              programaId
                            })
                          }
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          title="Marcar el avance al 100% sin modificar exámenes ni notas"
                        >
                          {completandoAvanceKey === resetKey ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{completandoAvanceKey === resetKey ? 'Marcando...' : 'Marcar 100%'}</span>
                        </button>
                      )}

                      {aplicaExamen && (
                        <button
                          type="button"
                          onClick={() =>
                            abrirModalNotaManual({
                              tipoPrograma: kind,
                              programaTitulo: titulo,
                              programaCodigo: codigo,
                              notaActual: notaNum,
                            })
                          }
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                          title="Asignar o actualizar la nota de este examen manualmente"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Asignar nota</span>
                        </button>
                      )}

                      {haRendido && (
                        <button
                          type="button"
                          disabled={estaReiniciando}
                          onClick={() =>
                            handleResetExamen({
                              key: resetKey,
                              tipoPrograma: kind,
                              programaTitulo: titulo,
                              programaCodigo: codigo,
                              programaId
                            })
                          }
                          className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          title="Borrar intento de examen para permitir que el alumno vuelva a rendirlo"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${estaReiniciando ? 'animate-spin' : ''}`} />
                          <span>{estaReiniciando ? 'Borrando...' : 'Borrar intento'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            };

            return (
              <div className="space-y-6">

                {/* PANEL SUPERIOR: CRÉDITOS Y CUPOS TOTALES DEL ESTUDIANTE */}
                <div className="bg-slate-50 dark:bg-slate-800/40 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-widest block">
                        Control de créditos EDUMIN
                      </span>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        Créditos totales y adicionales del estudiante
                      </h4>
                    </div>
                    <div className="text-right">
                      <span className="text-xs bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-3 py-1 rounded-full border border-indigo-200 dark:border-indigo-800 font-bold inline-block">
                        Paquete {paqueteNombre}
                      </span>
                    </div>
                  </div>

                  {mensajeCreditosExtra && (
                    <div className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                      mensajeCreditosExtra.tipo === 'exito'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                    }`}>
                      <CheckCircle2 className="size-4 shrink-0" />
                      <span>{mensajeCreditosExtra.texto}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    
                    {/* Tarjeta 1: Diplomados Totales (Base + Extra) */}
                    <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3 shadow-2xs">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <Award className="size-4 text-indigo-600 dark:text-indigo-400" />
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              Diplomados autorizados
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
                            Base del paquete: <strong className="text-slate-700 dark:text-slate-300">{baseDip} diplomado</strong>
                            {extraDip > 0 && <span className="text-indigo-600 dark:text-indigo-400 font-bold"> (+{extraDip} adicional{extraDip > 1 ? 'es' : ''})</span>}
                          </span>
                        </div>

                        {/* Contador interactivo del total */}
                        <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            disabled={extraDip <= 0}
                            onClick={() => setExtraDip(Math.max(0, extraDip - 1))}
                            className="size-7 rounded-lg bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300 font-bold grid place-items-center cursor-pointer transition shadow-2xs disabled:opacity-30 disabled:cursor-not-allowed"
                            title="Disminuir créditos extra"
                          >
                            -
                          </button>
                          <div className="w-10 text-center">
                            <span className="font-black tabular-nums text-base text-indigo-600 dark:text-indigo-400 block">
                              {totalDipContratados}
                            </span>
                            <span className="text-[9px] text-slate-400 block uppercase font-bold leading-none">
                              Total
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setExtraDip(extraDip + 1)}
                            className="size-7 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold grid place-items-center cursor-pointer transition shadow-2xs"
                            title="Sumar 1 crédito adicional"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Estado de consumo y disponibilidad */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                          Inscritos: <strong className="text-slate-800 dark:text-slate-200">{dipConsumidos}</strong>
                        </span>
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          dipDisponibles > 0 
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' 
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}>
                          {dipDisponibles > 0 ? `${dipDisponibles} disponible(s) para elegir` : 'Todos asignados'}
                        </span>
                      </div>
                    </div>

                    {/* Tarjeta 2: Cursos Totales (Base + Extra) */}
                    <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3 shadow-2xs">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <BookOpen className="size-4 text-emerald-600 dark:text-emerald-400" />
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              Cursos libres autorizados
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
                            Base del paquete: <strong className="text-slate-700 dark:text-slate-300">{baseCur} cursos</strong>
                            {extraCur > 0 && <span className="text-emerald-600 dark:text-emerald-400 font-bold"> (+{extraCur} adicional{extraCur > 1 ? 'es' : ''})</span>}
                          </span>
                        </div>

                        {/* Contador interactivo del total */}
                        <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            disabled={extraCur <= 0}
                            onClick={() => setExtraCur(Math.max(0, extraCur - 1))}
                            className="size-7 rounded-lg bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300 font-bold grid place-items-center cursor-pointer transition shadow-2xs disabled:opacity-30 disabled:cursor-not-allowed"
                            title="Disminuir créditos extra"
                          >
                            -
                          </button>
                          <div className="w-10 text-center">
                            <span className="font-black tabular-nums text-base text-emerald-600 dark:text-emerald-400 block">
                              {totalCurContratados}
                            </span>
                            <span className="text-[9px] text-slate-400 block uppercase font-bold leading-none">
                              Total
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setExtraCur(extraCur + 1)}
                            className="size-7 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold grid place-items-center cursor-pointer transition shadow-2xs"
                            title="Sumar 1 crédito adicional"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Estado de consumo y disponibilidad */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                          Inscritos: <strong className="text-slate-800 dark:text-slate-200">{curConsumidos}</strong>
                        </span>
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          curDisponibles > 0 
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' 
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}>
                          {curDisponibles > 0 ? `${curDisponibles} disponible(s) para elegir` : 'Todos asignados'}
                        </span>
                      </div>
                    </div>

                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={guardandoCreditosExtra}
                      onClick={handleGuardarCreditosExtraSubmit}
                      className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-sm"
                    >
                      {guardandoCreditosExtra ? <RefreshCw className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                      <span>{guardandoCreditosExtra ? 'Guardando créditos...' : 'Guardar créditos adicionales'}</span>
                    </button>
                  </div>
                </div>

                {/* SUB-TABS PARA SEPARAR DIPLOMADOS, CURSOS Y TALLERES */}
                <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setFiltroAcademico('todos')}
                    className={`pb-2.5 px-4 font-bold text-xs transition border-b-2 cursor-pointer whitespace-nowrap ${
                      filtroAcademico === 'todos'
                        ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                  >
                    Ver todo ({listDiplomadosExistentes.length + cursosRealesJson.length + talleresJson.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroAcademico('diplomados')}
                    className={`pb-2.5 px-4 font-bold text-xs transition border-b-2 cursor-pointer whitespace-nowrap ${
                      filtroAcademico === 'diplomados'
                        ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                  >
                    Diplomados ({listDiplomadosExistentes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroAcademico('cursos')}
                    className={`pb-2.5 px-4 font-bold text-xs transition border-b-2 cursor-pointer whitespace-nowrap ${
                      filtroAcademico === 'cursos'
                        ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                  >
                    Cursos ({cursosRealesJson.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroAcademico('talleres')}
                    className={`pb-2.5 px-4 font-bold text-xs transition border-b-2 cursor-pointer whitespace-nowrap ${
                      filtroAcademico === 'talleres'
                        ? 'border-amber-600 text-amber-600 dark:text-amber-400'
                        : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                  >
                    Talleres ({talleresJson.length})
                  </button>
                </div>

                {/* BLOQUE DIPLOMADOS: ASIGNADOR Y AVANCE POR MÓDULOS */}
                {(filtroAcademico === 'todos' || filtroAcademico === 'diplomados') && (
                  <div className="space-y-4">
                    <div className="bg-slate-50 dark:bg-slate-800/40 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                        <div>
                          <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-widest block">
                            Catálogo oficial de diplomados
                          </span>
                          <h4 className="text-base font-black text-slate-900 dark:text-white">
                            Asignar diplomado a {alumnoSeleccionado.nombres}
                          </h4>
                        </div>
                        <span className="text-xs bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 px-3 py-1 rounded-full border border-indigo-500/20 font-bold shrink-0">
                          {listDiplomadosExistentes.length} diplomado(s) inscritos
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 items-center">
                        <select
                          value={nuevoDiplomadoSeleccionado}
                          onChange={(e) => setNuevoDiplomadoSeleccionado(e.target.value)}
                          className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold rounded-xl p-3 outline-none focus:border-indigo-500 transition-colors w-full"
                        >
                          <option value="">Seleccionar diplomado del catálogo</option>
                          {titulosOficiales22.map((t, idx) => (
                            <option
                              key={idx}
                              value={t}
                              disabled={listDiplomadosExistentes.some(d => stripDipPrefix(d) === stripDipPrefix(t))}
                            >
                              {listDiplomadosExistentes.some(d => stripDipPrefix(d) === stripDipPrefix(t))
                                ? `${t} (Ya asignado)`
                                : `[DIP-${(idx + 1).toString().padStart(2, '0')}] ${t}`}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={cargandoDiplomadoAccion || !nuevoDiplomadoSeleccionado}
                          onClick={handleAgregarNuevoDiplomado}
                          className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-5 py-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto shrink-0 shadow-sm"
                        >
                          <Plus className="size-4" />
                          <span>{cargandoDiplomadoAccion ? 'Guardando...' : 'Añadir diplomado'}</span>
                        </button>
                      </div>

                      {/* Chips de diplomados vinculados con botón de quitar */}
                      {listDiplomadosExistentes.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {listDiplomadosExistentes.map((dipName, dIdx) => (
                            <div key={dIdx} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 shadow-2xs">
                              <span className="text-[10px] bg-indigo-600 text-white px-1.5 py-0.5 rounded font-bold">Diplomado {dIdx + 1}</span>
                              <span>{dipName}</span>
                              <button
                                type="button"
                                onClick={() => handleQuitarDiplomadoExistente(dIdx)}
                                title="Desvincular diplomado"
                                className="text-slate-400 hover:text-red-500 p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                              >
                                <X className="size-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Módulos y avance por módulo de cada diplomado (nombres oficiales de Supabase) */}
                    <div className="space-y-4">
                      {listDiplomadosExistentes.length === 0 ? (
                        <div className="bg-slate-50 dark:bg-slate-800/20 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500">
                          El estudiante no tiene diplomados asignados actualmente.
                        </div>
                      ) : (
                        listDiplomadosExistentes.map((nombreDipStr, dipIdx) => {
                          const userDipInfo = (alumnoSeleccionado.diplomados_json || []).find(
                            (d: any) =>
                              stripDipPrefix(d.titulo) === stripDipPrefix(nombreDipStr) ||
                              stripDipPrefix(d.slug) === stripDipPrefix(nombreDipStr)
                          );

                          // Emparejar contra catálogo oficial de Supabase (usando titulo, codigo o slug sin prefijo)
                          const dipObj = catalogoDiplomadosOficiales.find((d: any) => {
                            const catTitle = d.titulo || d.nombre || '';
                            return (
                              (userDipInfo?.codigo && d.codigo && normStr(d.codigo) === normStr(userDipInfo.codigo)) ||
                              normStr(catTitle) === normStr(nombreDipStr) ||
                              stripDipPrefix(catTitle) === stripDipPrefix(nombreDipStr)
                            );
                          });

                          // Usar los módulos oficiales desde Supabase (`lecciones` vía /api/admin/catalogo)
                          const modulosArray =
                            dipObj && Array.isArray(dipObj.modulos) && dipObj.modulos.length > 0
                              ? dipObj.modulos
                              : Array.isArray(userDipInfo?.modulos)
                              ? userDipInfo.modulos
                              : [];

                          const modulosAprobadosCount = modulosArray.filter((m: any, mIdx: number) => {
                            const modCodigoKey = m.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
                            const { aplicaExamen, notaMinima } = obtenerEstadoExamenConfig(
                              dipObj?.codigo || userDipInfo?.codigo || '',
                              'diplomado',
                              modCodigoKey,
                              nombreDipStr
                            );
                            const userModInfo =
                              (userDipInfo?.modulos || []).find(
                                (um: any) =>
                                  normStr(um.codigo) === normStr(modCodigoKey) ||
                                  normStr(um.id) === normStr(modCodigoKey) ||
                                  (um.nombre && m.nombre && normStr(um.nombre) === normStr(m.nombre))
                              ) || userDipInfo?.modulos?.[mIdx];
                            const nota = userModInfo?.nota !== undefined && userModInfo?.nota !== null ? Number(userModInfo.nota) : null;
                            return aplicaExamen
                              ? Boolean(userModInfo?.completado) || (nota !== null && nota >= notaMinima)
                              : Boolean(userModInfo?.completado) || Boolean((userDipInfo?.completadosMap || {})[modCodigoKey]);
                          }).length;

                          const avanceDip =
                            modulosArray.length > 0
                              ? Math.round((modulosAprobadosCount / modulosArray.length) * 100)
                              : (userDipInfo?.avance ?? 0);

                          return (
                            <div key={dipIdx} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-5 bg-white dark:bg-slate-900 space-y-4 shadow-sm">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="bg-indigo-600 text-white font-bold text-[10px] px-2.5 py-0.5 rounded-full shrink-0">
                                    Diplomado {dipIdx + 1}
                                  </span>
                                  <h5 className="font-black text-sm text-slate-900 dark:text-white truncate">{nombreDipStr}</h5>
                                </div>
                                <span className="text-[11px] tabular-nums font-bold text-slate-500 dark:text-slate-400 shrink-0">
                                  {dipObj?.codigo || userDipInfo?.codigo || `DIP-0${dipIdx + 1}`} · {modulosAprobadosCount}/{modulosArray.length} módulos aprobados
                                </span>
                              </div>

                              {/* Barra de progreso visual del diplomado */}
                              <div className="space-y-1">
                                <div className="flex justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                  <span>Avance general del diplomado</span>
                                  <span className="text-indigo-600 dark:text-indigo-400 tabular-nums">{avanceDip}% completado</span>
                                </div>
                                <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                  <div className="h-full bg-indigo-600 rounded-full transition-all" style={{ width: `${avanceDip}%` }}></div>
                                </div>
                              </div>

                              {/* Estado por cada módulo (sin desglose de temas/clases) */}
                              <div className="space-y-2.5">
                                {modulosArray.length === 0 ? (
                                  <div className="text-xs text-slate-400 italic p-3 bg-slate-50 dark:bg-slate-800/30 rounded-xl">
                                    No se encontraron módulos registrados para este diplomado en el catálogo oficial.
                                  </div>
                                ) : (
                                  modulosArray.map((m: any, mIdx: number) => {
                                    const modCodigoKey = m.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
                                    const nombreOficialModulo = (m.nombre || m.titulo || '').trim();
                                    const modTitle =
                                      nombreOficialModulo && !/^m[oó]dulo\s*(\d+|[ivx]+|único)/i.test(nombreOficialModulo)
                                        ? `${modCodigoKey}: ${nombreOficialModulo}`
                                        : (nombreOficialModulo || modCodigoKey);

                                    const userModInfo =
                                      (userDipInfo?.modulos || []).find(
                                        (um: any) =>
                                          normStr(um.codigo) === normStr(modCodigoKey) ||
                                          normStr(um.id) === normStr(modCodigoKey) ||
                                          (um.nombre && nombreOficialModulo && normStr(um.nombre) === normStr(nombreOficialModulo))
                                      ) || userDipInfo?.modulos?.[mIdx];

                                    const { aplicaExamen, notaMinima } = obtenerEstadoExamenConfig(
                                      dipObj?.codigo || userDipInfo?.codigo || '',
                                      'diplomado',
                                      modCodigoKey,
                                      nombreDipStr
                                    );

                                    const haRendido = Boolean(
                                      userModInfo?.rendido ||
                                      (userModInfo?.nota !== undefined && userModInfo?.nota !== null && Number(userModInfo.nota) > 0)
                                    );
                                    const tieneNota = haRendido && userModInfo?.nota !== undefined && userModInfo?.nota !== null;
                                    const notaNum = tieneNota ? Number(userModInfo.nota) : null;
                                    const estaAprobado = aplicaExamen
                                      ? Boolean(userModInfo?.completado) || (notaNum !== null && notaNum >= notaMinima)
                                      : Boolean(userModInfo?.completado) || Boolean((userDipInfo?.completadosMap || {})[modCodigoKey]);
                                    const enProgreso = !estaAprobado && (haRendido || Boolean((userDipInfo?.completadosMap || {})[modCodigoKey]));

                                    const resetKey = `dip:${dipObj?.codigo || nombreDipStr}:${modCodigoKey}`;
                                    const estaReiniciando = reiniciandoExamenKey === resetKey;

                                    return (
                                      <div
                                        key={mIdx}
                                        className="bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                      >
                                        <div className="min-w-0 space-y-0.5">
                                          <div className="flex items-center gap-2">
                                            {estaAprobado ? (
                                              <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                            ) : haRendido ? (
                                              <AlertTriangle className="size-4 text-rose-500 shrink-0" />
                                            ) : (
                                              <Clock className="size-4 text-slate-400 shrink-0" />
                                            )}
                                            <span className="font-bold text-xs text-slate-900 dark:text-white">
                                              {modTitle}
                                            </span>
                                          </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 pl-6 sm:pl-0 shrink-0">
                                          <span
                                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                              estaAprobado
                                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                                : enProgreso
                                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                            }`}
                                          >
                                            {estaAprobado ? 'Módulo terminado' : enProgreso ? 'En curso' : 'Pendiente'}
                                          </span>

                                          {haRendido && notaNum !== null ? (
                                            <span
                                              className={`font-bold px-2.5 py-0.5 rounded-md text-[10px] border tabular-nums ${
                                                notaNum >= notaMinima
                                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                                                  : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                                              }`}
                                            >
                                              {notaNum >= notaMinima
                                                ? `Aprobado · Nota: ${notaNum.toString().padStart(2, '0')}/20`
                                                : `Desaprobado · Nota: ${notaNum.toString().padStart(2, '0')}/20`}
                                            </span>
                                          ) : !aplicaExamen ? (
                                            <span className="bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-bold px-2 py-0.5 rounded-md text-[10px] border border-slate-200 dark:border-slate-700">
                                              No aplica examen
                                            </span>
                                          ) : (
                                            <span className="bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold px-2 py-0.5 rounded-md text-[10px]">
                                              Examen pendiente
                                            </span>
                                          )}

                                          {!estaAprobado && (
                                            <button
                                              type="button"
                                              disabled={completandoAvanceKey === resetKey}
                                              onClick={() =>
                                                handleCompletarAvance100({
                                                  key: resetKey,
                                                  tipoPrograma: 'diplomado',
                                                  programaTitulo: nombreDipStr,
                                                  programaCodigo: dipObj?.codigo || userDipInfo?.codigo,
                                                  moduloCodigo: modCodigoKey,
                                                  moduloNombre: nombreOficialModulo || modCodigoKey,
                                                  moduloIndex: mIdx,
                                                  totalModulos: modulosArray.length
                                                })
                                              }
                                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                              title="Marcar este módulo con 100% de avance sin modificar exámenes ni notas"
                                            >
                                              {completandoAvanceKey === resetKey ? (
                                                <RefreshCw className="w-3 h-3 animate-spin" />
                                              ) : (
                                                <CheckCircle2 className="w-3 h-3" />
                                              )}
                                              <span>{completandoAvanceKey === resetKey ? 'Marcando...' : 'Marcar 100%'}</span>
                                            </button>
                                          )}

                                          {aplicaExamen && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                abrirModalNotaManual({
                                                  tipoPrograma: 'diplomado',
                                                  programaTitulo: nombreDipStr,
                                                  programaCodigo: dipObj?.codigo || userDipInfo?.codigo,
                                                  moduloCodigo: modCodigoKey,
                                                  moduloNombre: nombreOficialModulo || modCodigoKey,
                                                  moduloIndex: mIdx,
                                                  notaActual: notaNum,
                                                })
                                              }
                                              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10px] px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 cursor-pointer"
                                              title="Asignar o actualizar la nota de este módulo manualmente"
                                            >
                                              <Pencil className="w-3 h-3" />
                                              <span>Asignar nota</span>
                                            </button>
                                          )}

                                          {haRendido && (
                                            <button
                                              type="button"
                                              disabled={estaReiniciando}
                                              onClick={() =>
                                                handleResetExamen({
                                                  key: resetKey,
                                                  tipoPrograma: 'diplomado',
                                                  programaTitulo: nombreDipStr,
                                                  programaCodigo: dipObj?.codigo || userDipInfo?.codigo,
                                                  moduloCodigo: modCodigoKey,
                                                  moduloIndex: mIdx
                                                })
                                              }
                                              className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                              title="Borrar intento de examen para permitir que el alumno rinda su examen sustitutorio"
                                            >
                                              <RefreshCw className={`w-3 h-3 ${estaReiniciando ? 'animate-spin' : ''}`} />
                                              <span>{estaReiniciando ? 'Borrando...' : 'Borrar intento'}</span>
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* BLOQUE CURSOS: ASIGNADOR Y AVANCE/EXÁMENES DE CURSOS */}
                {(filtroAcademico === 'todos' || filtroAcademico === 'cursos') && (
                  <div className="space-y-4">
                    <div className="bg-slate-50 dark:bg-slate-800/40 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                        <div>
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest block">
                            Catálogo oficial de cursos especializados
                          </span>
                          <h4 className="text-base font-black text-slate-900 dark:text-white">
                            Cursos de {alumnoSeleccionado.nombres}
                          </h4>
                        </div>
                        <span className="text-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3 py-1 rounded-full border border-emerald-500/20 font-bold shrink-0">
                          {cursosRealesJson.length} curso(s) inscritos
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 items-center">
                        <select
                          value={nuevoCursoSeleccionado}
                          onChange={(e) => setNuevoCursoSeleccionado(e.target.value)}
                          className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold rounded-xl p-3 outline-none focus:border-emerald-500 transition-colors w-full"
                        >
                          <option value="">Seleccionar curso de especialización</option>
                          {opcionesCursos76.map((c: any, idx: number) => (
                            <option
                              key={idx}
                              value={c.titulo}
                              disabled={listCursosExistentes.some(lc => normStr(lc) === normStr(c.titulo))}
                            >
                              {listCursosExistentes.some(lc => normStr(lc) === normStr(c.titulo))
                                ? `${c.titulo} (Ya asignado)`
                                : `[${c.codigo}] ${c.titulo}`}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={cargandoCursoAccion || !nuevoCursoSeleccionado}
                          onClick={handleAgregarNuevoCurso}
                          className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-5 py-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto shrink-0 shadow-sm"
                        >
                          <Plus className="size-4" />
                          <span>{cargandoCursoAccion ? 'Guardando...' : 'Añadir curso'}</span>
                        </button>
                      </div>
                    </div>

                    {cursosRealesJson.length === 0 ? (
                      <div className="bg-slate-50 dark:bg-slate-800/20 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500">
                        El estudiante no tiene cursos de especialización inscritos actualmente.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {cursosRealesJson.map((cursoItem: any, cIdx: number) =>
                          renderTarjetaProgramaIndividual(cursoItem, cIdx, 'curso', handleQuitarCursoExistente)
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* BLOQUE TALLERES: SEPARADO DE CURSOS, CON NOTA Y BORRAR INTENTO */}
                {(filtroAcademico === 'todos' || filtroAcademico === 'talleres') && (
                  <div className="space-y-4">
                    <div className="bg-slate-50 dark:bg-slate-800/40 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                        <div>
                          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-widest block">
                            Catálogo oficial de talleres prácticos
                          </span>
                          <h4 className="text-base font-black text-slate-900 dark:text-white">
                            Talleres de {alumnoSeleccionado.nombres}
                          </h4>
                        </div>
                        <span className="text-xs bg-amber-500/10 text-amber-700 dark:text-amber-400 px-3 py-1 rounded-full border border-amber-500/20 font-bold shrink-0">
                          {talleresJson.length} taller(es) asignados
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 items-center">
                        <select
                          value={nuevoTallerSeleccionado}
                          onChange={(e) => setNuevoTallerSeleccionado(e.target.value)}
                          className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold rounded-xl p-3 outline-none focus:border-amber-500 transition-colors w-full"
                        >
                          <option value="">Seleccionar taller oficial</option>
                          {opcionesTalleres.map((t: any, idx: number) => (
                            <option
                              key={idx}
                              value={t.titulo}
                              disabled={listTalleresExistentes.some(lt => normStr(lt) === normStr(t.titulo))}
                            >
                              {listTalleresExistentes.some(lt => normStr(lt) === normStr(t.titulo))
                                ? `${t.titulo} (Ya asignado)`
                                : `[${t.codigo}] ${t.titulo}`}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={cargandoTallerAccion || !nuevoTallerSeleccionado}
                          onClick={handleAgregarNuevoTaller}
                          className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white px-5 py-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto shrink-0 shadow-sm"
                        >
                          <Plus className="size-4" />
                          <span>{cargandoTallerAccion ? 'Guardando...' : 'Añadir taller'}</span>
                        </button>
                      </div>
                    </div>

                    {talleresJson.length === 0 ? (
                      <div className="bg-slate-50 dark:bg-slate-800/20 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500">
                        El estudiante no tiene talleres asignados actualmente.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {talleresJson.map((tallerItem: any, tIdx: number) =>
                          renderTarjetaProgramaIndividual(tallerItem, tIdx, 'taller', handleQuitarTallerExistente)
                        )}
                      </div>
                    )}
                  </div>
                )}

              </div>
            );
          })()}

          {/* TAB 5: RETENCIÓN Y DESERCIÓN CERO */}
          {modalTab === 'retencion' && (
            <div className="space-y-6">
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-6 rounded-2xl space-y-3">
                <div className="flex justify-between items-center">
                  <h4 className="font-bold text-amber-900 dark:text-amber-300 text-sm">Diagnóstico de riesgo de deserción</h4>
                  <span className={`px-3 py-1 rounded-full text-xs font-black ${
                    alumnoSeleccionado.nivel_riesgo_churn === 'CRÍTICO' ? 'bg-red-600 text-white animate-pulse' : 'bg-amber-600 text-white'
                  }`}>
                    {alumnoSeleccionado.nivel_riesgo_churn}
                  </span>
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  El estudiante registra <strong className="font-bold">{alumnoSeleccionado.dias_inactivo ?? 0} días de inactividad</strong>. Última conexión: {alumnoSeleccionado.ultima_conexion || 'Sin registro'}.
                </p>
              </div>

              <button
                onClick={onEnviarAlertaWhatsApp}
                disabled={enviandoAlertaWhatsApp}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-xl font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {enviandoAlertaWhatsApp ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Disparar alerta WhatsApp de retención</span>
              </button>
            </div>
          )}

          {/* TAB 6: GESTIÓN DE CUENTA (ESTADO, CONTRASEÑA Y ÚLTIMA CONEXIÓN) */}
          {modalTab === 'cuenta' && (() => {
            const formatearFechaHora = (iso?: string | null) => {
              if (!iso) return 'Sin registro';
              const d = new Date(iso);
              if (isNaN(d.getTime())) return String(iso);
              return d.toLocaleString('es-PE', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });
            };

            const handleToggleEstadoCuenta = async () => {
              setCambiandoEstadoCuenta(true);
              setMensajeCuenta(null);
              const nuevoBloqueado = !cuentaBloqueadaLocal;
              try {
                const res = await fetch('/api/admin/estudiantes', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'toggle_estado_cuenta',
                    studentId: alumnoSeleccionado.id,
                    numero_documento: alumnoSeleccionado.numero_documento || alumnoSeleccionado.numero_documento,
                    bloqueado: nuevoBloqueado,
                  }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'No se pudo cambiar el estado de la cuenta.');
                setCuentaBloqueadaLocal(nuevoBloqueado);
                setMensajeCuenta({
                  tipo: 'exito',
                  texto: nuevoBloqueado
                    ? 'La cuenta del estudiante fue desactivada correctamente.'
                    : 'La cuenta del estudiante fue activada correctamente.',
                });
                onRefetchEstudiantes?.(true);
              } catch (err: any) {
                setMensajeCuenta({ tipo: 'error', texto: err.message || 'Error al actualizar el estado.' });
              } finally {
                setCambiandoEstadoCuenta(false);
              }
            };

            const handleGuardarPasswordAdmin = async (e: React.FormEvent) => {
              e.preventDefault();
              if (nuevaPassword.trim().length < 6) {
                setMensajeCuenta({ tipo: 'error', texto: 'La contraseña debe tener al menos 6 caracteres.' });
                return;
              }
              setGuardandoPassword(true);
              setMensajeCuenta(null);
              try {
                const res = await fetch('/api/admin/estudiantes', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'set_password',
                    studentId: alumnoSeleccionado.id,
                    numero_documento: alumnoSeleccionado.numero_documento || alumnoSeleccionado.numero_documento,
                    new_password: nuevaPassword.trim(),
                    exigir_cambio: exigirCambioPassword,
                  }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'No se pudo establecer la contraseña.');
                setNuevaPassword('');
                setMensajeCuenta({
                  tipo: 'exito',
                  texto: 'Contraseña actualizada correctamente. El estudiante ya puede iniciar sesión con la nueva clave.',
                });
                onRefetchEstudiantes?.(true);
              } catch (err: any) {
                setMensajeCuenta({ tipo: 'error', texto: err.message || 'Error al actualizar la contraseña.' });
              } finally {
                setGuardandoPassword(false);
              }
            };

            const dniEstudiante = String(alumnoSeleccionado.numero_documento || alumnoSeleccionado.numero_documento || '');

            return (
              <div className="space-y-6">
                {mensajeCuenta && (
                  <div className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                    mensajeCuenta.tipo === 'exito'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}>
                    {mensajeCuenta.tipo === 'exito' ? <CheckCircle2 className="size-4 shrink-0" /> : <AlertTriangle className="size-4 shrink-0" />}
                    <span>{mensajeCuenta.texto}</span>
                  </div>
                )}

                {/* Vigencia y extensión de acceso a la plataforma */}
                <form
                  onSubmit={handleGuardarPerfilSubmit}
                  className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Calendar className="size-4 text-indigo-600 dark:text-indigo-400" />
                      <span>Vigencia de acceso a la plataforma</span>
                    </h4>
                    <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-3 py-1 rounded-full">
                      Acceso hasta: {alumnoSeleccionado.fecha_fin_acceso ? formatearFechaVisual(alumnoSeleccionado.fecha_fin_acceso) : 'Sin fecha calculada'}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                    <div className="flex-1">
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Extender el acceso hasta (opcional)
                      </label>
                      <input
                        type="date"
                        min="2020-01-01"
                        max="9999-12-31"
                        value={editProrroga}
                        onChange={(e) => setEditProrroga(e.target.value)}
                        className="w-full px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-colors"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={guardandoPerfil}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {guardandoPerfil ? <RefreshCw className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                      <span>Guardar vigencia</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Se toma la fecha más lejana entre los paquetes contratados y la extensión indicada.
                  </p>
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Bloque 1: Estado de la cuenta (Activar / Desactivar) */}
                  <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <ShieldCheck className="size-4 text-indigo-600 dark:text-indigo-400" />
                          <span>Estado de la cuenta</span>
                        </h4>
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 ${
                          cuentaBloqueadaLocal
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                            : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        }`}>
                          {cuentaBloqueadaLocal ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                          <span>{cuentaBloqueadaLocal ? 'Cuenta desactivada' : 'Cuenta activa'}</span>
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {cuentaBloqueadaLocal
                          ? 'El estudiante tiene el acceso bloqueado al aula virtual y no podrá iniciar sesión hasta que actives su perfil.'
                          : 'El estudiante puede iniciar sesión normalmente y acceder a sus programas habilitados.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleEstadoCuenta}
                      disabled={cambiandoEstadoCuenta}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                        cuentaBloqueadaLocal
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                          : 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm'
                      }`}
                    >
                      {cambiandoEstadoCuenta ? (
                        <RefreshCw className="size-4 animate-spin" />
                      ) : cuentaBloqueadaLocal ? (
                        <Unlock className="size-4" />
                      ) : (
                        <Lock className="size-4" />
                      )}
                      <span>{cuentaBloqueadaLocal ? 'Activar perfil del estudiante' : 'Desactivar perfil del estudiante'}</span>
                    </button>
                  </div>

                  {/* Bloque 2: Establecer contraseña directamente */}
                  <form onSubmit={handleGuardarPasswordAdmin} className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <KeyRound className="size-4 text-indigo-600 dark:text-indigo-400" />
                        <span>Establecer contraseña</span>
                      </h4>
                      {dniEstudiante && (
                        <button
                          type="button"
                          onClick={() => setNuevaPassword(dniEstudiante)}
                          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          Usar DNI ({dniEstudiante})
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Nueva contraseña (mínimo 6 caracteres)
                      </label>
                      <div className="relative">
                        <input
                          type={mostrarPassword ? 'text' : 'password'}
                          value={nuevaPassword}
                          onChange={(e) => setNuevaPassword(e.target.value)}
                          placeholder="Ingresa la nueva contraseña"
                          minLength={6}
                          required
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 pr-10 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarPassword((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          title={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        >
                          {mostrarPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={exigirCambioPassword}
                        onChange={(e) => setExigirCambioPassword(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Solicitar cambio de contraseña en el próximo inicio de sesión</span>
                    </label>

                    <button
                      type="submit"
                      disabled={guardandoPassword || nuevaPassword.trim().length < 6}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 px-4 rounded-xl text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {guardandoPassword ? <RefreshCw className="size-4 animate-spin" /> : <Check className="size-4" />}
                      <span>Guardar contraseña</span>
                    </button>
                  </form>
                </div>

                {/* Bloque 3: Registro de cuenta y última conexión */}
                <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Activity className="size-4 text-indigo-600 dark:text-indigo-400" />
                      <span>Registro y última conexión</span>
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Muestra la fecha de creación del perfil y se actualiza cuando el estudiante ingresa al aula virtual.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-semibold tabular-nums flex items-center gap-1.5">
                      <Calendar className="size-3.5 text-indigo-500" />
                      <span>Perfil creado: {formatearFechaHora(alumnoSeleccionado.created_at)}</span>
                    </span>
                    <span className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-semibold tabular-nums flex items-center gap-1.5">
                      <Clock className="size-3.5 text-indigo-500" />
                      <span>Última conexión: {formatearFechaHora(alumnoSeleccionado.ultima_conexion)}</span>
                    </span>
                    {alumnoSeleccionado.dias_inactivo !== null && alumnoSeleccionado.dias_inactivo !== undefined && (
                      <span className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                        Inactividad: {alumnoSeleccionado.dias_inactivo} {alumnoSeleccionado.dias_inactivo === 1 ? 'día' : 'días'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Bloque 4: Eliminar perfil del estudiante (Zona de peligro) */}
                <div className="bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1 max-w-xl">
                      <h4 className="text-sm font-bold text-rose-800 dark:text-rose-300 flex items-center gap-2">
                        <Trash2 className="size-4 text-rose-600 dark:text-rose-400" />
                        <span>Eliminar perfil del estudiante</span>
                      </h4>
                      <p className="text-xs text-rose-700/90 dark:text-rose-300/80 leading-relaxed">
                        Esta acción es irreversible y elimina por completo la cuenta del estudiante en Supabase: acceso, perfil, diplomados, cursos, avances, notas de exámenes, pagos y certificados emitidos.
                      </p>
                    </div>
                    {!mostrarConfirmarEliminar && (
                      <button
                        type="button"
                        onClick={() => {
                          setMostrarConfirmarEliminar(true);
                          setDniConfirmacionEliminar('');
                        }}
                        className="px-4 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition flex items-center gap-2 cursor-pointer shrink-0"
                      >
                        <Trash2 className="size-4" />
                        <span>Eliminar perfil</span>
                      </button>
                    )}
                  </div>

                  {mostrarConfirmarEliminar && (
                    <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-rose-200 dark:border-rose-800 space-y-3">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Para confirmar la eliminación total, escribe el número de documento del estudiante (<span className="font-black text-rose-600 dark:text-rose-400 tabular-nums">{dniEstudiante}</span>):
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={dniConfirmacionEliminar}
                          onChange={(e) => setDniConfirmacionEliminar(e.target.value)}
                          placeholder={`Escribe ${dniEstudiante}`}
                          className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setMostrarConfirmarEliminar(false);
                            setDniConfirmacionEliminar('');
                          }}
                          disabled={eliminandoPerfil}
                          className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={eliminandoPerfil || !dniEstudiante || dniConfirmacionEliminar.trim() !== dniEstudiante}
                          onClick={async () => {
                            setEliminandoPerfil(true);
                            setMensajeCuenta(null);
                            try {
                              const res = await fetch('/api/admin/estudiantes', {
                                method: 'DELETE',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  studentId: alumnoSeleccionado.id,
                                  numero_documento: dniEstudiante,
                                }),
                              });
                              const data = await res.json().catch(() => ({}));
                              if (!res.ok) throw new Error(data.error || 'No se pudo eliminar al estudiante.');
                              onRefetchEstudiantes?.(true);
                              onClose();
                            } catch (err: any) {
                              setMensajeCuenta({
                                tipo: 'error',
                                texto: err.message || 'Error al eliminar al estudiante.',
                              });
                              setEliminandoPerfil(false);
                            }
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {eliminandoPerfil ? <RefreshCw className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                          <span>Confirmar eliminación total</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        </div>
      </div>

      {notaManualTarget && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !guardandoNotaManual) setNotaManualTarget(null);
          }}
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
        >
          <form
            onSubmit={handleGuardarNotaManual}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Asignar nota manualmente
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {notaManualTarget.tipoPrograma === 'diplomado'
                    ? `${notaManualTarget.moduloNombre || notaManualTarget.moduloCodigo} — ${notaManualTarget.programaTitulo}`
                    : notaManualTarget.programaTitulo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotaManualTarget(null)}
                disabled={guardandoNotaManual}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nota (0 a 20) *
                </label>
                <input
                  type="number"
                  min="0"
                  max="20"
                  step="0.1"
                  required
                  value={notaManualValor}
                  onChange={(e) => setNotaManualValor(e.target.value)}
                  placeholder="Ej. 19.5"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Fecha de examen
                </label>
                <input
                  type="date"
                  max="9999-12-31"
                  value={notaManualFecha}
                  onChange={(e) => setNotaManualFecha(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNotaManualTarget(null)}
                disabled={guardandoNotaManual}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardandoNotaManual}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {guardandoNotaManual ? 'Guardando...' : 'Guardar nota'}
              </button>
            </div>
          </form>
        </div>
      )}

      <HabilitarCertificadoModal
        abierto={modalHabilitarCertAbierto}
        onClose={() => setModalHabilitarCertAbierto(false)}
        estudianteFijo={alumnoSeleccionado}
        certificacionesExistentes={todasCertificaciones}
        onEmitido={(certificadosEmitidos, msg) => {
          if (certificadosEmitidos.length > 0) {
            const normalizados = certificadosEmitidos.map((c: any) => ({
              ...c,
              codigo_verificacion: c.codigo_verificacion || c.codigo,
              programa_titulo: c.programa_titulo || c.programa,
              modulo_titulo: c.modulo_titulo ?? c.modulo ?? null,
              fecha_emision: c.fecha_emision || c.fecha,
              horas_lectivas: c.horas_lectivas || c.horas,
              nota_final: c.nota_final ?? c.nota,
            }));
            setCertificaciones((prev) => [...normalizados, ...prev]);
          }
          setExitoCert360(msg || '¡Certificado habilitado y emitido con éxito!');
          onRefetchEstudiantes?.(true);
          setTimeout(() => setExitoCert360(null), 5000);
        }}
      />
    </div>
  );
}
