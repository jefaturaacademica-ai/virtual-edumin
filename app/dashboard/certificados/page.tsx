'use client';

import { useState, useEffect, useMemo, useRef, Suspense, Fragment } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { 
  Award, 
  FileText, 
  Download, 
  CheckCircle2, 
  AlertTriangle, 
  ShieldCheck, 
  Globe, 
  BookOpen, 
  GraduationCap, 
  Lock, 
  X,
  Eye,
  Share2,
  Copy,
  Check,
  LayoutGrid,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Rocket,
  Clock,
  Send,
  FileSearch,
  Loader2
} from 'lucide-react';
import { useTheme } from '@/context/theme-context';
import { useInvitado } from '@/context/invitado-context';
import { esCookieInvitadoActiva } from '@/lib/invitado/sessionStore';
import { StudentPageHeader } from '@/components/dashboard/StudentPageHeader';
import { DashboardLoader } from '@/components/dashboard/dashboard-loader';
import { TarjetaBloqueoOverlay } from '@/components/dashboard/TarjetaBloqueoOverlay';
import { parseDiplomadosFromProfile, parseCursosFromProfile, esCursoTaller } from '@/lib/utils/profileParser';
import { evaluarReglasCertificados, parseFechaCertificadoMs } from '@/lib/utils/credits';
import { getClientCachedData, fetchWithClientCache } from '@/lib/utils/clientCache';
import configuracionExamenesJson from '@/lib/data/configuracion_examenes.json';
import AvanzaCertificateRenderer from '@/components/certificates/AvanzaCertificateRenderer';
import { generarUrlQRValidacion, formatearNotaCertificado, formatearHorasModulo } from '@/lib/utils/certificateUtils';
import { descargarCertificadoA4Pdf } from '@/lib/utils/certificatePdf';
import EncuestaModal from '@/components/dashboard/EncuestaModal';
import type { EncuestaModelo } from '@/lib/types/encuestas';

function obtenerConfigNotaExamen(codigoProg?: string, modulo?: string) {
  const codNorm = String(codigoProg || '').trim().toUpperCase();
  const modNorm = String(modulo || '').trim().toLowerCase().replace(/ó/g, 'o');
  const items = Object.values(configuracionExamenesJson as Record<string, any>);
  const match =
    (codNorm && modNorm
      ? items.find(
          (i: any) =>
            String(i.codigo_programa || '').toUpperCase() === codNorm &&
            String(i.modulo || '').trim().toLowerCase().replace(/ó/g, 'o') === modNorm
        )
      : null) ||
    (codNorm
      ? items.find((i: any) => String(i.codigo_programa || '').toUpperCase() === codNorm)
      : null);

  const esTaller = codNorm.startsWith('TAL-');
  return {
    aplicaExamen: match?.aplica_examen !== undefined ? Boolean(match.aplica_examen) : !esTaller,
    notaMinima: Number(match?.nota_minima ?? 12)
  };
}

function esModuloAprobadoParaCertificado(dip: any, mod: any, mIdx: number): { aprobado: boolean; nota: number } {
  const modClave = mod.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
  const { aplicaExamen, notaMinima } = obtenerConfigNotaExamen(dip.codigo || dip.slug, modClave);
  const tieneNotaNumerica = mod.nota !== undefined && mod.nota !== null && mod.nota !== '';
  const notaNum = tieneNotaNumerica ? Number(mod.nota) : 0;

  if (mod.codigo_cert) {
    return { aprobado: true, nota: notaNum > 0 ? notaNum : 18 };
  }
  if (!aplicaExamen) {
    const ok = Boolean(mod.completado);
    return { aprobado: ok, nota: notaNum > 0 ? notaNum : 18 };
  }
  if (tieneNotaNumerica) {
    return { aprobado: notaNum >= notaMinima, nota: notaNum };
  }
  return { aprobado: Boolean(mod.completado), nota: mod.completado ? 18 : 0 };
}

function normalizarProgramaTitulo(titulo?: string | null): string {
  return String(titulo || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^diplomado\s+(?:de\s+alta\s+especializaci[oó]n\s+)?en\s+/i, '')
    .replace(/^diplomado\s+en\s+/i, '')
    .replace(/^diplomado\s+/i, '')
    .replace(/^curso\s+(?:de\s+alta\s+especializaci[oó]n\s+)?en\s+/i, '')
    .replace(/^curso\s+en\s+/i, '')
    .replace(/^curso\s+/i, '')
    .replace(/^taller\s+(?:de\s+alta\s+especializaci[oó]n\s+)?(?:en|de)\s+/i, '')
    .replace(/^taller\s+(?:en|de)\s+/i, '')
    .replace(/^taller\s+/i, '')
    .trim();
}

function combinarHorasCreditos(horas?: string | null, creditos?: string | null): string {
  const textoHoras = String(horas || '').trim();
  const creditosIncluidos = textoHoras.match(/\s+y\s+(\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*)$/i)?.[1];
  const horasLimpias = textoHoras.replace(/\s+y\s+\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*$/i, '').trim();
  const creditosLimpios = String(creditos || creditosIncluidos || '').trim();
  return [horasLimpias, creditosLimpios].filter(Boolean).join(' y ');
}

export function limpiarTituloDiplomado(titulo?: string | null): string {
  if (!titulo) return '';
  return String(titulo)
    .replace(/^(?:diplomado|programa)\s+(?:de\s+alta\s+especializaci[oó]n\s+)?en\s+/i, '')
    .replace(/^(?:diplomado|programa)\s+en\s+/i, '')
    .replace(/^(?:diplomado|programa)\s+/i, '')
    .trim();
}

function sonProgramasEquivalentes(p1?: string | null, p2?: string | null): boolean {
  if (!p1 || !p2) return false;
  const n1 = normalizarProgramaTitulo(p1);
  const n2 = normalizarProgramaTitulo(p2);
  if (!n1 || !n2) return false;
  return n1 === n2 || n1.includes(n2) || n2.includes(n1);
}

function formatearFechaDDMMYYYY(fecha?: string | null): string {
  const raw = String(fecha || '').trim();
  if (!raw) return '';
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  const slashYmdMatch = raw.match(/^(\d{4})\/(\d{2})\/(\d{2})/);
  if (slashYmdMatch) {
    return `${slashYmdMatch[3]}/${slashYmdMatch[2]}/${slashYmdMatch[1]}`;
  }
  const dmyDashMatch = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmyDashMatch) {
    return `${dmyDashMatch[1]}/${dmyDashMatch[2]}/${dmyDashMatch[3]}`;
  }
  return raw;
}

function obtenerMetadatosTarjeta({
  modelo,
  horas,
  creditos,
  fecha,
  codigo,
  esDiploma = false,
  bloqueadoPorCuota = false,
}: {
  modelo: any;
  horas?: string | number | null;
  creditos?: string | number | null;
  fecha?: string | null;
  codigo?: string | null;
  esDiploma?: boolean;
  bloqueadoPorCuota?: boolean;
}): Array<{ label: string; value: string; mono?: boolean }> {
  const diseno = modelo?.disenoCoordenadas || {};
  const filas: Array<{ label: string; value: string; mono?: boolean }> = [];

  // 1. Duración (siempre visible en la card según la duración oficial del producto/emisión)
  const rawHoras = String(horas ?? modelo?.horas ?? diseno?.horas?.horasValor ?? '').trim();
  const matchNumH = rawHoras.match(/\d+/);
  const sufijoH = String(diseno?.horas?.sufijo ?? diseno?.horas?.sufijoHoras ?? '').trim() || 'horas académicas';
  if (matchNumH) {
    filas.push({ label: 'Duración', value: `${matchNumH[0]} ${sufijoH}` });
  } else if (rawHoras) {
    filas.push({ label: 'Duración', value: rawHoras });
  }

  // 2. Créditos (solo si el modelo tiene visible la variable de créditos)
  if (diseno?.creditos?.visible === true) {
    const rawCred = String(creditos ?? modelo?.creditos ?? diseno?.creditos?.creditosValor ?? '').trim();
    const matchNumC = rawCred.match(/\d+/);
    const numCred = matchNumC ? matchNumC[0] : (esDiploma ? '13' : '4');
    const sufijoC = String(diseno?.creditos?.sufijo ?? diseno?.creditos?.sufijoCreditos ?? '').trim() || 'créditos académicos';
    filas.push({ label: 'Créditos', value: `${numCred} ${sufijoC}` });
  }

  // 3. Fecha de emisión en formato DD/MM/YYYY
  if (diseno?.fecha?.visible !== false && fecha) {
    const fechaFmt = formatearFechaDDMMYYYY(fecha);
    if (fechaFmt) {
      filas.push({ label: 'Emisión', value: fechaFmt, mono: true });
    }
  }

  // 4. Código de verificación (oculto si el certificado está bloqueado por cuota)
  if (diseno?.codigo?.visible !== false && codigo) {
    filas.push({
      label: 'Código',
      value: bloqueadoPorCuota ? '•••••••' : String(codigo).trim(),
      mono: true,
    });
  }

  return filas;
}

/**
 * Cabecera visual de tarjeta con el certificado real usando AvanzaCertificateRenderer.
 * Se integra directamente en la parte superior de la tarjeta (sin bordes anidados),
 * mostrando la hoja A4 completa en su alto total tanto en horizontal como en vertical,
 * junto con su QR oficial real.
 */
function CertificadoMiniatura({
  tipo,
  orientacion = 'horizontal',
  estudiante,
  tipoDocumento,
  numeroDocumento,
  programa,
  modulo,
  horas,
  fecha,
  fechaInicio,
  fechaFin,
  codigo,
  imagenFondoUrl,
  diseno,
  incluyeQr = true,
  bloqueadoPorCuota = false,
  difuminado = false,
  overlayVisible = false,
  overlayMensaje,
  onOverlayAutoHide,
  onOverlayToggle,
  onAction,
  actionTitle,
  onPreview,
  esOscuro = true,
}: {
  tipo: 'DIPLOMA' | 'MODULAR' | 'CURSO' | 'TALLER' | 'CIP' | 'MIAMI';
  orientacion?: 'horizontal' | 'vertical';
  estudiante: string;
  tipoDocumento?: string | null;
  numeroDocumento?: string | null;
  programa: string;
  modulo?: string | null;
  horas?: string;
  fecha?: string;
  fechaInicio?: string;
  fechaFin?: string;
  codigo: string;
  imagenFondoUrl?: string | null;
  diseno?: React.ComponentProps<typeof AvanzaCertificateRenderer>['diseno'];
  incluyeQr?: boolean;
  bloqueadoPorCuota?: boolean;
  difuminado?: boolean;
  overlayVisible?: boolean;
  overlayMensaje?: string;
  onOverlayAutoHide?: () => void;
  onOverlayToggle?: () => void;
  onAction?: () => void;
  actionTitle?: string;
  onPreview?: () => void;
  esOscuro?: boolean;
}) {
  const esVertical = orientacion === 'vertical';
  const tituloAccesible = modulo || programa;
  const aplicarBlur = bloqueadoPorCuota || difuminado;

  const contenido = (
    <div
      className={`relative w-full h-48 sm:h-52 border-b flex items-center justify-center p-3 overflow-hidden transition-colors ${
        esOscuro
          ? 'bg-slate-950/75 border-slate-800/90'
          : 'bg-slate-100/85 border-slate-200/80'
      }`}
    >
      {/* Hoja A4 completa centrada sobre el fondo superior neutro de la tarjeta */}
      <div
        className={`relative z-0 isolate pointer-events-none select-none h-full flex items-center justify-center ${
          esVertical ? 'aspect-[210/297]' : 'aspect-[297/210] max-w-full'
        }`}
      >
        <AvanzaCertificateRenderer
          tipo={tipo}
          orientacion={orientacion}
          estudiante={estudiante}
          tipoDocumento={tipoDocumento}
          numeroDocumento={numeroDocumento}
          programa={programa}
          modulo={modulo}
          horas={horas}
          fecha={fecha}
          fechaInicio={fechaInicio}
          fechaFin={fechaFin}
          codigo={aplicarBlur ? 'EDUMIN-BLOQUEADO' : codigo}
          imagenFondoUrl={imagenFondoUrl}
          diseno={diseno}
          incluyeQr={aplicarBlur ? false : incluyeQr}
          blurContenido={aplicarBlur}
          className="!shadow-md !border-slate-200/70 !rounded-md"
        />
      </div>

      {overlayMensaje && (
        <TarjetaBloqueoOverlay
          visible={overlayVisible}
          mensaje={overlayMensaje}
          onAutoHide={onOverlayAutoHide}
          centradoExacto={true}
        />
      )}
    </div>
  );

  if (onPreview && !aplicarBlur) {
    return (
      <button
        type="button"
        onClick={onPreview}
        className="w-full text-left cursor-pointer focus:outline-none block"
        title={`Vista previa de ${tituloAccesible}`}
      >
        {contenido}
      </button>
    );
  }

  if (onAction) {
    return (
      <button
        type="button"
        onClick={onAction}
        className="w-full text-left cursor-pointer focus:outline-none block"
        title={actionTitle}
        aria-label={actionTitle}
      >
        {contenido}
      </button>
    );
  }

  if (onOverlayToggle && overlayMensaje) {
    return (
      <button
        type="button"
        onClick={onOverlayToggle}
        className="w-full text-left cursor-pointer focus:outline-none block"
        aria-label={overlayMensaje}
      >
        {contenido}
      </button>
    );
  }

  return contenido;
}


type TabTipo = 'TODOS' | 'DIPLOMAS' | 'MODULARES' | 'CONVENIOS' | 'CURSOS_TALLERES';

const TAB_SLUG_MAP: Record<TabTipo, string> = {
  CURSOS_TALLERES: 'cursos',
  MODULARES: 'modulares',
  DIPLOMAS: 'diplomas',
  CONVENIOS: 'convenios',
  TODOS: 'todos',
};

function parseTabFromSlug(param?: string | null): TabTipo | null {
  if (!param) return null;
  const p = param.trim().toLowerCase();
  if (p === 'cursos' || p === 'curso' || p === 'talleres' || p === 'taller' || p === 'cursos_talleres') {
    return 'CURSOS_TALLERES';
  }
  if (p === 'modulares' || p === 'modular' || p === 'modulos' || p === 'modulo') {
    return 'MODULARES';
  }
  if (p === 'diplomas' || p === 'diploma' || p === 'diplomados' || p === 'diplomado') {
    return 'DIPLOMAS';
  }
  if (p === 'convenios' || p === 'convenio' || p === 'adicionales' || p === 'adicional') {
    return 'CONVENIOS';
  }
  if (p === 'todos' || p === 'all') {
    return 'TODOS';
  }
  return null;
}

function CertificadosContent() {
  const { esOscuro } = useTheme();
  const { esInvitado, config: invitadoConfig } = useInvitado();
  const esModoInvitadoCert = esInvitado || esCookieInvitadoActiva();

  // Perfil real del estudiante y estado de créditos/cuotas desde Supabase
  const [loading, setLoading] = useState<boolean>(true);
  const [perfilEstudiante, setPerfilEstudiante] = useState<any>(null);
  const [pagosEstudiante, setPagosEstudiante] = useState<any[]>([]);
  const [eduminCredits, setEduminCredits] = useState<any>(null);
  const [modelosCertificados, setModelosCertificados] = useState<any[]>([]);
  const [certificadosEmitidosDb, setCertificadosEmitidosDb] = useState<any[]>([]);
  const [descargandoCertificado, setDescargandoCertificado] = useState<string | null>(null);
  const [paquetesConfig, setPaquetesConfig] = useState<Record<string, any>>({});
  const [tarjetaOverlayId, setTarjetaOverlayId] = useState<string | null>(null);

  useEffect(() => {
    function procesarCertificadosPayload(data: any, modData: any, paqData: any, certData?: any) {
      if (modData && Array.isArray(modData.modelos)) {
        setModelosCertificados(modData.modelos);
      }
      if (paqData && paqData.paquetes) {
        setPaquetesConfig(paqData.paquetes);
      }
      if (certData && Array.isArray(certData.certificaciones)) {
        setCertificadosEmitidosDb(certData.certificaciones);
      }
      if (data) {
        if (Array.isArray(data.pagos)) {
          setPagosEstudiante(data.pagos);
        }
        if (data.eduminCredits) {
          setEduminCredits(data.eduminCredits);
        }
        if (data.profile) {
          setPerfilEstudiante(data.profile);
          if (data.profile.diplomado_1) {
            setDiplomadoSeleccionado(data.profile.diplomado_1);
          }
        }
      }
    }

    // 1. Hidratación instantánea desde caché si existe (solo si los modelos también están en caché para evitar parpadeo)
    const cachedMe = getClientCachedData('/api/dashboard/me');
    const cachedModelos = getClientCachedData('/api/admin/certificaciones/modelos');
    const cachedPaquetes = getClientCachedData('/api/admin/configuracion-paquetes');
    const cachedDni = cachedMe?.profile?.numero_documento || cachedMe?.profile?.dni;
    const cachedCerts = cachedDni ? getClientCachedData(`/api/admin/certificaciones?dni=${encodeURIComponent(cachedDni)}`) : null;

    if (cachedMe && cachedModelos && Array.isArray(cachedModelos.modelos) && cachedModelos.modelos.length > 0) {
      procesarCertificadosPayload(cachedMe, cachedModelos, cachedPaquetes, cachedCerts);
      setLoading(false);
    }

    // 2. Carga en paralelo (sin cascada) + sincronización de certificados en segundo plano
    const fetchMe = async () => {
      try {
        const dniInicial = cachedDni || '';
        const syncPromise = fetch('/api/dashboard/certificaciones/sincronizar', { method: 'POST' })
          .then(r => (r.ok ? r.json() : null))
          .catch(() => null);

        const [meData, modData, paqData, certDataInicial] = await Promise.all([
          fetchWithClientCache('/api/dashboard/me'),
          fetchWithClientCache('/api/admin/certificaciones/modelos').catch(() => null),
          fetchWithClientCache('/api/admin/configuracion-paquetes').catch(() => null),
          dniInicial
            ? fetchWithClientCache(`/api/admin/certificaciones?dni=${encodeURIComponent(dniInicial)}`).catch(() => null)
            : Promise.resolve(null)
        ]);

        let certData: any = certDataInicial;
        const dni = meData?.profile?.numero_documento || meData?.profile?.dni;
        if (dni && (!certDataInicial || dni !== dniInicial)) {
          try {
            certData = await fetchWithClientCache(`/api/admin/certificaciones?dni=${encodeURIComponent(dni)}`).catch(() => null);
          } catch {
            // Continuar con datos del perfil
          }
        }

        procesarCertificadosPayload(meData, modData, paqData, certData);
        setLoading(false);

        // Si la sincronización emitió certificados nuevos, refrescar solo la lista de certificados sin bloquear la UI
        const syncRes = await syncPromise;
        const huboCambiosSync = Boolean(
          (typeof syncRes?.emitidos === 'number' && syncRes.emitidos > 0) ||
          (Array.isArray(syncRes?.emitidos) && syncRes.emitidos.length > 0) ||
          (Array.isArray(syncRes?.actualizados) && syncRes.actualizados.length > 0) ||
          (typeof syncRes?.totalEmitidos === 'number' && syncRes.totalEmitidos > 0)
        );
        if (huboCambiosSync && dni) {
          const [meFresh, certFresh] = await Promise.all([
            fetchWithClientCache('/api/dashboard/me', { forceRefresh: true }).catch(() => meData),
            fetchWithClientCache(`/api/admin/certificaciones?dni=${encodeURIComponent(dni)}`, { forceRefresh: true }).catch(() => certData)
          ]);
          procesarCertificadosPayload(meFresh, modData, paqData, certFresh);
        }
      } catch (e) {
        console.error('Error fetching student profile for certificates:', e);
      } finally {
        setLoading(false);
      }
    };
    fetchMe();
  }, []);

  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tabFromUrl = useMemo(() => parseTabFromSlug(tabParam), [tabParam]);

  // Navegación por pestañas (Tabs Navigation)
  const [tabSeleccionada, setTabSeleccionada] = useState<TabTipo | null>(() => tabFromUrl || null);

  useEffect(() => {
    if (tabFromUrl) {
      setTabSeleccionada(tabFromUrl);
    }
  }, [tabFromUrl]);

  const cambiarTab = (nuevaTab: TabTipo) => {
    setTabSeleccionada(nuevaTab);
    if (typeof window !== 'undefined') {
      const slug = TAB_SLUG_MAP[nuevaTab] || 'todos';
      const url = new URL(window.location.href);
      url.searchParams.set('tab', slug);
      window.history.replaceState(null, '', url.toString());
    }
  };

  // Estado para controlar la carga visual de la portada DreamBuilder en armonía con el resto de miniaturas
  const [dreambuilderCargada, setDreambuilderCargada] = useState(false);

  // Control de despliegue de acordeón por diplomado en Certificados Modulares
  const [modularesAbiertos, setModularesAbiertos] = useState<Record<string, boolean>>({});

  const toggleModularesDiplomado = (diplomadoNombre: string) => {
    setModularesAbiertos(prev => ({
      ...prev,
      [diplomadoNombre]: prev[diplomadoNombre] === false ? true : false
    }));
  };

  // Estados de modal de convenios (CIP / MIAMI)
  const [modalAbierto, setModalAbierto] = useState(false);
  const [tipoCertificacion, setTipoCertificacion] = useState<'CIP' | 'MIAMI'>('CIP');
  const [terminosAceptados, setTerminosAceptados] = useState(false);
  const [solicitudEnviada, setSolicitudEnviada] = useState(false);
  const [modalOpcionesDiplomado, setModalOpcionesDiplomado] = useState<any[]>([]);
  const [modalEsRenovable, setModalEsRenovable] = useState(false);

  // Estados de Vista Previa de Certificado
  const [modalVistaPrevia, setModalVistaPrevia] = useState<{
    abierto: boolean;
    id?: string;
    titulo: string;
    subtitulo: string;
    categoria?: string;
    fecha: string;
    fechaInicio?: string;
    fechaFin?: string;
    codigo: string;
    horas?: string;
    modelo_id?: string;
    nota?: number;
    modulosEn?: string[];
    tipo: 'Diplomado' | 'Modular' | 'Curso' | 'Taller' | 'CIP' | 'MIAMI';
  } | null>(null);

  const [copiadoLink, setCopiadoLink] = useState(false);

  // Resolución dinámica de superplantilla/modelo para vista previa o descarga directa
  const resolverModeloParaCertificado = useMemo(() => {
    return (certParams: {
      tipo: 'Diplomado' | 'Modular' | 'Curso' | 'Taller' | 'CIP' | 'MIAMI';
      titulo: string;
      codigo?: string;
      horas?: string;
      modelo_id?: string;
    }) => {
      const tipoEsperado = certParams.tipo === 'Diplomado'
        ? 'DIPLOMA'
        : certParams.tipo === 'Modular'
          ? 'MODULAR'
          : certParams.tipo === 'CIP'
            ? 'CIP'
            : certParams.tipo === 'MIAMI'
              ? 'MIAMI'
              : 'CURSO'; // Taller usa internamente la plantilla de CURSO

      // 1. Buscar coincidencia en BD de certificados emitidos
      let certDb: any = null;
      if (certificadosEmitidosDb.length > 0) {
        certDb = certificadosEmitidosDb.find((c: any) => {
          if (certParams.codigo && c.codigo_verificacion === certParams.codigo) return true;
          if (certParams.tipo === 'Modular') {
            return c.tipo === 'MODULAR' && (
              c.modulo_titulo?.toLowerCase().includes(certParams.titulo.toLowerCase()) ||
              certParams.titulo.toLowerCase().includes(c.modulo_titulo?.toLowerCase() || '')
            );
          }
          if (c.tipo === tipoEsperado || (tipoEsperado === 'CURSO' && c.tipo === 'TALLER')) {
            return sonProgramasEquivalentes(c.programa_titulo, certParams.titulo);
          }
          return false;
        });
      }

      // 2. Prioridad ABSOLUTA: Buscar si existe un modelo de producto específico asignado
      const snap = certDb?.plantilla_snapshot || null;
      const limpiar = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const titNorm = limpiar(certParams.titulo);
      const codNorm = (certParams.codigo || '').trim().toUpperCase();

      let modeloSuperplantilla = (modelosCertificados || []).find((m: any) => {
        const mTipo = String(m.tipo).toUpperCase();
        const coincideTipo = mTipo === tipoEsperado || (certParams.tipo === 'Taller' && mTipo === 'TALLER');
        if (!coincideTipo || m.asignacionAlcance !== 'PRODUCTO_ESPECIFICO') return false;
        if (codNorm && (
          m.recursoAsignadoCodigo?.toUpperCase() === codNorm ||
          m.recursoAsignadoId?.toUpperCase() === codNorm
        )) return true;
        if (m.recursoAsignadoNombre) {
          const nomNorm = limpiar(m.recursoAsignadoNombre);
          if (nomNorm && titNorm && (titNorm.includes(nomNorm) || nomNorm.includes(titNorm) || sonProgramasEquivalentes(m.recursoAsignadoNombre, certParams.titulo))) return true;
        }
        if (m.nombre) {
          const modNomNorm = limpiar(m.nombre);
          if (modNomNorm && titNorm && (titNorm.includes(modNomNorm) || modNomNorm.includes(titNorm) || sonProgramasEquivalentes(m.nombre, certParams.titulo))) return true;
        }
        return false;
      });

      // 3. Si no hay modelo específico, buscar por snapshot congelado de BD o modelo_id explícito
      if (!modeloSuperplantilla) {
        const modeloIdBuscado = snap?.modelo_id || certDb?.modelo_id || certParams.modelo_id;
        if (modeloIdBuscado) {
          modeloSuperplantilla = (modelosCertificados || []).find((m: any) => m.id === modeloIdBuscado);
        }
      }

      // 4. Superplantilla global del tipo correspondiente (sin fallbacks a otros tipos ni modelos arbitrarios)
      if (!modeloSuperplantilla && modelosCertificados && modelosCertificados.length > 0) {
        modeloSuperplantilla = modelosCertificados.find((m: any) =>
          String(m.tipo).toUpperCase() === tipoEsperado &&
          (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)
        );
      }

      // 5. Priorizar la superplantilla actual vigente; solo usar snapshot completo si no existe superplantilla vigente
      const esSnapshotIncompleto = Boolean(
        snap &&
        !snap.disenoCoordenadas &&
        typeof snap.imagenFondoUrl === 'string' &&
        snap.imagenFondoUrl.startsWith('/assets/certificates/')
      );
      const snapEfectivo = esSnapshotIncompleto ? null : snap;

      const orientacionDefecto = tipoEsperado === 'CURSO' ? 'vertical' : 'horizontal';
      const orientacionFinal = modeloSuperplantilla?.orientacion || snapEfectivo?.orientacion || orientacionDefecto;
      const fondoFinal = modeloSuperplantilla?.imagenFondoUrl || snapEfectivo?.imagenFondoUrl || null;

      const coordsFinal = modeloSuperplantilla?.disenoCoordenadas || snapEfectivo?.disenoCoordenadas || null;
      const incluyeQrFinal = coordsFinal?.qr?.visible !== undefined
        ? Boolean(coordsFinal.qr.visible)
        : (modeloSuperplantilla?.incluyeQr !== undefined ? modeloSuperplantilla.incluyeQr !== false : (snapEfectivo?.incluyeQr !== false));

      const sinPlantilla = !fondoFinal || !coordsFinal;

      return {
        ...(snapEfectivo || {}),
        ...(modeloSuperplantilla || {}),
        sinPlantilla,
        estudiante_nombre: certDb?.estudiante_nombre || null,
        codigo_verificacion: certDb?.codigo_verificacion || null,
        programa_titulo: certDb?.programa_titulo || null,
        orientacion: orientacionFinal,
        imagenFondoUrl: fondoFinal,
        disenoCoordenadas: coordsFinal,
        incluyeQr: incluyeQrFinal,
        horas: certParams.horas || certDb?.horas_lectivas || snapEfectivo?.horas || modeloSuperplantilla?.horas
      };
    };
  }, [modelosCertificados, certificadosEmitidosDb]);

  const modeloActivo = useMemo(() => {
    if (!modalVistaPrevia) return null;
    return resolverModeloParaCertificado(modalVistaPrevia);
  }, [modalVistaPrevia, resolverModeloParaCertificado]);

  // Nombre completo del estudiante desde Supabase
  const nombreEstudianteCompleto = perfilEstudiante
    ? `${perfilEstudiante.nombres || ''} ${perfilEstudiante.apellidos || ''}`.trim()
    : 'Estudiante EDUMIN';

  const ultimoPagoContrato = useMemo(() => {
    const reales = (pagosEstudiante || []).filter((p: any) => p && !p.is_cargo_extra);
    return reales.length > 0 ? reales[reales.length - 1] : null;
  }, [pagosEstudiante]);
  const paqueteUsuario =
    ultimoPagoContrato?.paquete_id ||
    ultimoPagoContrato?.paquete ||
    ultimoPagoContrato?.paquete_snapshot?.id ||
    perfilEstudiante?.paquete_adquirido ||
    '';
  const configPaqueteEstudiante =
    ultimoPagoContrato?.paquete_snapshot && typeof ultimoPagoContrato.paquete_snapshot === 'object'
      ? ultimoPagoContrato.paquete_snapshot
      : paqueteUsuario
        ? (paquetesConfig[String(paqueteUsuario).toUpperCase().trim()] || null)
        : null;
  const tieneActividadAcademica = Boolean(
    perfilEstudiante &&
    (
      (perfilEstudiante.cupos_creditos?.diplomados?.asignados ?? 0) > 0 ||
      (perfilEstudiante.cupos_creditos?.cursos?.asignados ?? 0) > 0 ||
      parseDiplomadosFromProfile(perfilEstudiante).length > 0 ||
      parseCursosFromProfile(perfilEstudiante).length > 0
    )
  );
  // Reglas financieras centralizadas para emisión de certificados (cuotas pagadas vs saldo pendiente)
  const reglasCertificados = useMemo(() => {
    return evaluarReglasCertificados({
      cuotasPagadas: eduminCredits?.cuotasPagadas ?? perfilEstudiante?.cuotas_pagadas ?? 0,
      cuotasTotales: eduminCredits?.cuotasTotales ?? perfilEstudiante?.cuotas_totales ?? 3,
      tipoPago: perfilEstudiante?.tipo_pago,
      esContado: eduminCredits?.esContado
    });
  }, [perfilEstudiante, eduminCredits]);

  // Verifica si el crédito asociado a un diplomado específico ya está 100% pagado
  const estaDiplomadoPagadoEnCreditos = (tituloDiplomado?: string | null, dipIdx?: number): boolean => {
    if (reglasCertificados.sinRestriccionPago) return true;
    const creditos = (pagosEstudiante || []).filter((p: any) => p && !p.is_cargo_extra);
    if (creditos.length === 0 || !tituloDiplomado) return reglasCertificados.sinRestriccionPago;

    const credPorPrograma = creditos.find(
      (p: any) => p.programa && sonProgramasEquivalentes(p.programa, tituloDiplomado)
    );
    const credAsociado = credPorPrograma || (typeof dipIdx === 'number' && creditos[dipIdx] ? creditos[dipIdx] : null);
    if (!credAsociado) return reglasCertificados.sinRestriccionPago;

    const tieneCuotaPendiente = Array.isArray(credAsociado.cuotas)
      ? credAsociado.cuotas.some((c: string) => c !== 'no corresponde' && Number(c) === 0)
      : false;
    return Number(credAsociado.total_deuda || 0) <= 0 && !tieneCuotaPendiente;
  };

  // 1. DIPLOMAS GENERALES DINÁMICOS DESDE SUPABASE (prioridad: habilitados > bloqueados por cuota > en progreso)
  const diplomadosProgresoBase = useMemo(() => {
    if (!perfilEstudiante) return [];

    const rawDiplomados = parseDiplomadosFromProfile(perfilEstudiante);
    const mapeados = rawDiplomados.map((d: any, idx: number) => {
      const modulos = d.modulos || [];
      const evalModulos: { aprobado: boolean; nota: number }[] = modulos.map((m: any, mIdx: number) =>
        esModuloAprobadoParaCertificado(d, m, mIdx)
      );
      const modulosAprobadosEval = evalModulos.filter((e) => e.aprobado);
      const modularesAprobados = modulosAprobadosEval.length;
      const modularesTotales = Math.max(3, modulos.length || 3);
      const sumaNotas = modulosAprobadosEval.reduce((sum, e) => sum + e.nota, 0);
      const promedio = modularesAprobados > 0 ? Number((sumaNotas / modularesAprobados).toFixed(1)) : 0;

      // Buscar si ya tiene certificado oficial de diploma en DB (búsqueda flexible por título equivalente)
      const certDbDip = certificadosEmitidosDb.find(c => c.tipo === 'DIPLOMA' && sonProgramasEquivalentes(c.programa_titulo, d.titulo));
      const modularesEmitidosDip = certificadosEmitidosDb.filter(
        c => c.tipo === 'MODULAR' && sonProgramasEquivalentes(c.programa_titulo, d.titulo)
      ).length;

      // REGLA ACADÉMICA + FINANCIERA + EMISIÓN REAL:
      // Se considera aprobado académicamente si tiene DIPLOMA emitido en `certificaciones` o si ya emitió la totalidad de módulos (`modularesTotales`, sean 3, 5, etc.).
      const aprobadoAcademico = Boolean(certDbDip) || modularesEmitidosDip >= modularesTotales;
      const programaSinRestriccion = estaDiplomadoPagadoEnCreditos(d.titulo, idx);
      const bloqueadoPorCuota = aprobadoAcademico && !programaSinRestriccion;
      const completado = aprobadoAcademico && programaSinRestriccion;

      return {
        id: d.id || d.slug || `dip-${idx + 1}`,
        titulo: limpiarTituloDiplomado(certDbDip?.programa_titulo || d.titulo || 'Diplomado'),
        modularesAprobados,
        modularesTotales,
        promedio: certDbDip?.nota_final !== undefined && certDbDip.nota_final !== null ? Number(certDbDip.nota_final) : (d.promedio || promedio),
        aprobadoAcademico,
        bloqueadoPorCuota,
        completado,
        horas: combinarHorasCreditos(certDbDip?.horas_lectivas || d.horas || '325 horas académicas', certDbDip?.creditos) || '325 horas académicas y 13 créditos académicos',
        modelo_id: certDbDip?.plantilla_snapshot?.modelo_id || (d as any).modelo_id || 'certificado-diploma-general',
        fecha: certDbDip?.fecha_emision ? String(certDbDip.fecha_emision) : (d.fecha || ''),
        codigo: certDbDip?.codigo_verificacion || '',
        plantilla_snapshot: certDbDip?.plantilla_snapshot || null
      };
    });

    // B. Añadir cualquier diploma oficial emitido en BD que no estuviera ya en el listado
    certificadosEmitidosDb.forEach((cd: any, idx: number) => {
      if (cd.tipo === 'DIPLOMA' && !mapeados.some((m: any) => m.codigo === cd.codigo_verificacion || sonProgramasEquivalentes(m.titulo, cd.programa_titulo))) {
        const programaSinRestriccion = estaDiplomadoPagadoEnCreditos(cd.programa_titulo);
        mapeados.push({
          id: cd.id || `db-dip-${idx + 1}`,
          titulo: limpiarTituloDiplomado(cd.programa_titulo || 'Diplomado'),
          modularesAprobados: 3,
          modularesTotales: 3,
          promedio: cd.nota_final !== undefined && cd.nota_final !== null ? Number(cd.nota_final) : 18,
          aprobadoAcademico: true,
          bloqueadoPorCuota: !programaSinRestriccion,
          completado: programaSinRestriccion,
          horas: combinarHorasCreditos(cd.horas_lectivas || '325 horas académicas', cd.creditos) || '325 horas académicas y 13 créditos académicos',
          modelo_id: cd.plantilla_snapshot?.modelo_id || 'certificado-diploma-general',
          fecha: cd.fecha_emision ? String(cd.fecha_emision) : '15/03/2026',
          codigo: cd.codigo_verificacion,
          plantilla_snapshot: cd.plantilla_snapshot || null
        });
      }
    });

    const prioridadPeso = (d: any) => (d.completado ? 0 : d.bloqueadoPorCuota ? 1 : 2);
    return [...mapeados].sort((a, b) => prioridadPeso(a) - prioridadPeso(b));
  }, [perfilEstudiante, certificadosEmitidosDb, pagosEstudiante, reglasCertificados.sinRestriccionPago]);

  // 2. CERTIFICADOS MODULARES DINÁMICOS DESDE SUPABASE
  // Regla global: 1ra cuota = 1er modular aprobado, 2da cuota = 2do modular aprobado, ..., sin deuda = todos.
  // Si el paquete no incluye certificados modulares, los módulos aprobados sin emitir se muestran en estado "Adicional" para incentivar su compra.
  const certificadosModulares = useMemo(() => {
    if (!perfilEstudiante) return [];
    const incluyeModularesPaquete = configPaqueteEstudiante?.incluyeModulares !== false;

    const rawDiplomados = parseDiplomadosFromProfile(perfilEstudiante);
    const acumulados: any[] = [];
    const codigosVistos = new Set<string>();
    let counter = 1;

    const normalizarProgKey = (titulo?: string) =>
      String(titulo || '')
        .toLowerCase()
        .replace(/^diplomado\s+(?:de\s+alta\s+especializaci[oó]n\s+)?en\s+/i, '')
        .trim();

    // A. Módulos aprobados del perfil del estudiante
    rawDiplomados.forEach((d: any, dIdx: number) => {
      (d.modulos || []).forEach((m: any, mIdx: number) => {
        const evalMod = esModuloAprobadoParaCertificado(d, m, mIdx);
        if (evalMod.aprobado) {
          const codModStd = m.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
          const modNombre = m.nombre ? `${codModStd}: ${m.nombre}` : codModStd;

          const certDb = certificadosEmitidosDb.find(c =>
            (m.codigo_cert && c.codigo_verificacion === m.codigo_cert) ||
            (c.tipo === 'MODULAR' && (
              c.modulo_titulo?.toLowerCase().includes((m.nombre || '').toLowerCase()) ||
              (m.nombre && (m.nombre || '').toLowerCase().includes(c.modulo_titulo?.toLowerCase() || ''))
            ))
          );

          // Si aún no está emitido en `certificaciones`:
          // - Si el paquete NO incluye modulares, mostrar tarjeta en estado "Adicional" para compra.
          // - Si sí incluye modulares, solo mostrar los ya emitidos.
          if (!certDb) {
            if (!incluyeModularesPaquete) {
              const modKeyFallback = `${normalizarProgKey(d.titulo)}::${String(m.nombre || codModStd).toLowerCase().trim()}`;
              if (!codigosVistos.has(modKeyFallback)) {
                codigosVistos.add(modKeyFallback);
                const fechaOrdenRaw = (m as any).fecha_examen || m.fecha || null;
                acumulados.push({
                  id: counter++,
                  diplomadoIdx: dIdx,
                  moduloIdx: mIdx,
                  modulo: modNombre,
                  moduloNombreSolo: m.nombre || m.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`,
                  diplomado: limpiarTituloDiplomado(d.titulo),
                  nota: evalMod.nota,
                  horas: m.horas || formatearHorasModulo(mIdx, d.modulos.length, (d as any).horas || 325),
                  modelo_id: (m as any).modelo_id || 'certificado-modular',
                  fecha: m.fecha || '',
                  fechaOrdenMs: parseFechaCertificadoMs(fechaOrdenRaw),
                  codigo: '',
                  esAdicional: true,
                });
              }
            }
            return;
          }

          const codFinal = certDb.codigo_verificacion;
          codigosVistos.add(codFinal);
          if (m.nombre) codigosVistos.add(`${normalizarProgKey(d.titulo)}::${m.nombre.toLowerCase().trim()}`);

          const fechaOrdenRaw =
            (m as any).fecha_examen ||
            certDb?.created_at ||
            certDb?.fecha_emision ||
            m.fecha ||
            null;

          acumulados.push({
            id: counter++,
            diplomadoIdx: dIdx,
            moduloIdx: mIdx,
            modulo: modNombre,
            moduloNombreSolo: m.nombre || m.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`,
            diplomado: limpiarTituloDiplomado(d.titulo),
            nota: certDb?.nota_final !== undefined && certDb.nota_final !== null ? Number(certDb.nota_final) : evalMod.nota,
            horas: certDb?.horas_lectivas || m.horas || formatearHorasModulo(mIdx, d.modulos.length, (d as any).horas || 325),
            modelo_id: certDb?.plantilla_snapshot?.modelo_id || (m as any).modelo_id || 'certificado-modular',
            fecha: certDb?.fecha_emision ? String(certDb.fecha_emision) : (m.fecha || '15/01/2026'),
            fechaOrdenMs: parseFechaCertificadoMs(fechaOrdenRaw),
            codigo: codFinal
          });
        }
      });
    });

    // B. Añadir cualquier certificación modular oficial emitida en BD que no estuviera ya listada
    // Procesar en orden cronológico ascendente (del más antiguo al más reciente) para preservar el orden 1, 2, 3
    [...certificadosEmitidosDb].reverse().forEach((c: any) => {
      const claveModDb = `${normalizarProgKey(c.programa_titulo)}::${String(c.modulo_titulo || '').toLowerCase().trim()}`;
      if (c.tipo === 'MODULAR' && !codigosVistos.has(c.codigo_verificacion) && !codigosVistos.has(claveModDb)) {
        codigosVistos.add(c.codigo_verificacion);
        const modTituloCard = /^M[ÓO]DULO\b/i.test(c.modulo_titulo || '') ? c.modulo_titulo : `MÓDULO: ${c.modulo_titulo}`;
        acumulados.push({
          id: counter++,
          diplomadoIdx: 99,
          moduloIdx: counter,
          modulo: modTituloCard,
          moduloNombreSolo: c.modulo_titulo,
          diplomado: limpiarTituloDiplomado(c.programa_titulo),
          nota: Number(c.nota_final) || 16,
          horas: c.horas_lectivas || '108 horas académicas',
          modelo_id: c.plantilla_snapshot?.modelo_id || 'certificado-modular',
          fecha: c.fecha_emision ? String(c.fecha_emision) : '15/01/2026',
          fechaOrdenMs: parseFechaCertificadoMs(c.created_at || c.fecha_emision),
          codigo: c.codigo_verificacion
        });
      }
    });

    // Orden cronológico real (el 1er módulo terminado obtiene prioridad en cuota 1, 2do en cuota 2, etc.)
    const ordenadosPorFinalizacion = [...acumulados].sort((a, b) => {
      const msA = a.fechaOrdenMs ?? 0;
      const msB = b.fechaOrdenMs ?? 0;
      if (msA !== msB) return msA - msB;
      if (a.diplomadoIdx !== b.diplomadoIdx) return a.diplomadoIdx - b.diplomadoIdx;
      return a.moduloIdx - b.moduloIdx;
    });

    return ordenadosPorFinalizacion.map((item, rank) => {
      if (item.esAdicional) {
        return {
          ...item,
          ordenDesbloqueo: rank + 1,
          cuotaRequerida: rank + 1,
          bloqueadoPorCuota: false,
        };
      }
      const habilitadoPorCuota =
        estaDiplomadoPagadoEnCreditos(item.diplomado) || rank < reglasCertificados.limiteModularesPorCuota;
      return {
        ...item,
        ordenDesbloqueo: rank + 1,
        cuotaRequerida: rank + 1,
        bloqueadoPorCuota: !habilitadoPorCuota
      };
    });
  }, [perfilEstudiante, certificadosEmitidosDb, pagosEstudiante, reglasCertificados.sinRestriccionPago, reglasCertificados.limiteModularesPorCuota, configPaqueteEstudiante?.incluyeModulares]);

  // Agrupación de modulares por diplomado: habilitados primero, luego bloqueados por cuota y orden del temario
  const modularesPorDiplomado = useMemo(() => {
    const grouped = certificadosModulares.reduce((acc: Record<string, any[]>, cert: any) => {
      if (!acc[cert.diplomado]) {
        acc[cert.diplomado] = [];
      }
      acc[cert.diplomado].push(cert);
      return acc;
    }, {});
    Object.values(grouped).forEach((lista) => {
      lista.sort((a, b) => {
        const pA = a.bloqueadoPorCuota ? 1 : 0;
        const pB = b.bloqueadoPorCuota ? 1 : 0;
        if (pA !== pB) return pA - pB;
        return (a.moduloIdx ?? 0) - (b.moduloIdx ?? 0);
      });
    });
    return grouped;
  }, [certificadosModulares]);

  // Si todos los certificados modulares de un diplomado ya están desbloqueados por cuotas pagadas,
  // su Diploma general también se desbloquea automáticamente.
  const diplomadosProgreso = useMemo(() => {
    const ajustados = diplomadosProgresoBase.map((d: any) => {
      if (!d.aprobadoAcademico || !d.bloqueadoPorCuota) return d;
      const modsDip = certificadosModulares.filter((m: any) =>
        sonProgramasEquivalentes(m.diplomado, d.titulo)
      );
      const todosModularesDesbloqueados =
        modsDip.length >= (d.modularesTotales || 3) &&
        modsDip.every((m: any) => !m.bloqueadoPorCuota);
      if (todosModularesDesbloqueados) {
        return {
          ...d,
          bloqueadoPorCuota: false,
          completado: true,
        };
      }
      return d;
    });
    const prioridadPeso = (d: any) => (d.completado ? 0 : d.bloqueadoPorCuota ? 1 : 2);
    return [...ajustados].sort((a, b) => prioridadPeso(a) - prioridadPeso(b));
  }, [diplomadosProgresoBase, certificadosModulares]);

  // 3. CERTIFICADOS DE CURSOS Y TALLERES DINÁMICOS DESDE SUPABASE
  // Talleres de regalo: se habilitan al completarlos en cualquier momento sin bloqueo por cuotas.
  const certificadosCursos = useMemo(() => {
    if (!perfilEstudiante) return [];

    const rawCursos = parseCursosFromProfile(perfilEstudiante);
    const result: any[] = [];
    const codigosVistos = new Set<string>();

    const normalizarHorasTexto = (val: any, fallback: string) => {
      if (val === undefined || val === null || val === '') return fallback;
      const str = String(val).trim();
      if (/horas|hrs/i.test(str)) return str;
      return `${str} horas académicas`;
    };

    rawCursos
      .filter((c: any) => {
        if (c.codigo_cert) return true;

        const { aplicaExamen, notaMinima } = obtenerConfigNotaExamen(c.codigo || c.id);
        const tieneNota = c.nota !== undefined && c.nota !== null && c.nota !== '';
        const examenAprobado = tieneNota && Number(c.nota) >= notaMinima;

        // Si aprobó el examen, califica directamente para su certificado
        if (examenAprobado) return true;

        // Si no aplica examen, requiere haber completado las lecciones
        if (!aplicaExamen) {
          return Boolean(c.completado) || Number(c.avance) >= 100;
        }

        // Si no aprobó el examen todavía, requiere avance 100% y aprobación
        return (Boolean(c.completado) || Number(c.avance) >= 100) && examenAprobado;
      })
      .forEach((c: any, idx: number) => {
        const certDb = certificadosEmitidosDb.find(cd =>
          (c.codigo_cert && cd.codigo_verificacion === c.codigo_cert) ||
          ((cd.tipo === 'CURSO' || cd.tipo === 'TALLER') && sonProgramasEquivalentes(cd.programa_titulo, c.titulo))
        );
        // Solo mostrar el certificado si existe emitido oficialmente en la tabla `certificaciones`
        if (!certDb) return;

        const esTaller = esCursoTaller(c) || certDb?.tipo === 'TALLER';

        // Buscar modelo de producto específico directamente en el catálogo de modelos
        const modeloEspecifico = (modelosCertificados || []).find((m: any) =>
          m.asignacionAlcance === 'PRODUCTO_ESPECIFICO' &&
          (m.tipo === (esTaller ? 'TALLER' : 'CURSO')) &&
          (
            (c.codigo && m.recursoAsignadoCodigo?.toUpperCase() === c.codigo.toUpperCase()) ||
            (c.id && m.recursoAsignadoId?.toUpperCase() === c.id.toUpperCase()) ||
            (c.titulo && m.recursoAsignadoNombre && sonProgramasEquivalentes(m.recursoAsignadoNombre, c.titulo)) ||
            (c.titulo && m.nombre && sonProgramasEquivalentes(m.nombre, c.titulo))
          )
        );

        // NUNCA usar c.codigo (el código del curso como CUR-IA) como código de verificación de certificado
        const docEstudiante = String(perfilEstudiante.numero_documento || '').trim();
        const codFinal = certDb?.codigo_verificacion || c.codigo_cert || (docEstudiante ? `EDUMIN-${c.codigo || 'CUR'}-${docEstudiante}` : `EDUMIN-${c.codigo || 'CUR'}`);

        codigosVistos.add(codFinal);
        if (c.titulo) codigosVistos.add(c.titulo.toLowerCase());

        const rawHoras = certDb?.horas_lectivas || c.horas || c.duracion || modeloEspecifico?.horas;
        const horasFinal = normalizarHorasTexto(rawHoras, esTaller ? '20 horas académicas' : '40 horas académicas');
        const modeloIdFinal = certDb?.plantilla_snapshot?.modelo_id || modeloEspecifico?.id || (c as any).modelo_id || 'certificado-cursos';

        result.push({
          id: c.id || `cur-${idx + 1}`,
          titulo: c.titulo,
          tipo: (esTaller ? 'Taller' : 'Curso') as 'Curso' | 'Taller',
          esRegalo: esTaller,
          horas: horasFinal,
          modelo_id: modeloIdFinal,
          fecha: certDb?.fecha_emision ? String(certDb.fecha_emision) : (c.fecha || '18/02/2026'),
          nota: typeof certDb?.nota_final === 'number' && certDb.nota_final > 0
            ? Number(certDb.nota_final)
            : (typeof c.nota === 'number' && c.nota > 0 ? Number(c.nota) : undefined),
          codigo: codFinal,
          bloqueadoPorCuota: false
        });
      });

    // Añadir certificaciones de cursos o talleres emitidas en BD que no aparecían en el JSON
    certificadosEmitidosDb.forEach((cd: any, idx: number) => {
      if ((cd.tipo === 'CURSO' || cd.tipo === 'TALLER') && !codigosVistos.has(cd.codigo_verificacion) && !codigosVistos.has(cd.programa_titulo?.toLowerCase())) {
        codigosVistos.add(cd.codigo_verificacion);
        const esTaller = cd.tipo === 'TALLER' || cd.programa_titulo?.toUpperCase().includes('TALLER');
        const modeloEspecifico = (modelosCertificados || []).find((m: any) =>
          m.asignacionAlcance === 'PRODUCTO_ESPECIFICO' &&
          (m.tipo === (esTaller ? 'TALLER' : 'CURSO')) &&
          (
            (cd.programa_titulo && m.recursoAsignadoNombre && sonProgramasEquivalentes(m.recursoAsignadoNombre, cd.programa_titulo)) ||
            (cd.programa_titulo && m.nombre && sonProgramasEquivalentes(m.nombre, cd.programa_titulo))
          )
        );
        result.push({
          id: cd.id || `db-cur-${idx + 1}`,
          titulo: cd.programa_titulo,
          tipo: (esTaller ? 'Taller' : 'Curso') as 'Curso' | 'Taller',
          esRegalo: esTaller,
          horas: normalizarHorasTexto(cd.horas_lectivas || modeloEspecifico?.horas, esTaller ? '20 horas académicas' : '40 horas académicas'),
          modelo_id: cd.plantilla_snapshot?.modelo_id || modeloEspecifico?.id || 'certificado-cursos',
          fecha: cd.fecha_emision ? String(cd.fecha_emision) : '18/02/2026',
          nota: typeof cd.nota_final === 'number' && cd.nota_final > 0 ? Number(cd.nota_final) : undefined,
          codigo: cd.codigo_verificacion,
          bloqueadoPorCuota: false
        });
      }
    });

    return result;
  }, [perfilEstudiante, certificadosEmitidosDb]);

  const encuestasCacheRef = useRef<Map<string, { pendiente: boolean; modelo: EncuestaModelo | null }>>(new Map());
  const [encuestaPendienteCert, setEncuestaPendienteCert] = useState<{
    modelo: EncuestaModelo;
    tipoPrograma: 'MODULO' | 'CURSO' | 'TALLER' | 'DIPLOMADO';
    programaCodigo: string;
    programaTitulo: string;
    moduloTitulo?: string;
    certParams?: {
      tipo: 'Diplomado' | 'Modular' | 'Curso' | 'Taller';
      titulo: string;
      subtitulo?: string;
      horas?: string;
      fecha: string;
      fechaInicio?: string;
      fechaFin?: string;
      codigo: string;
      modelo_id?: string;
    };
    previewParams?: {
      titulo: string;
      subtitulo: string;
      categoria?: string;
      fecha: string;
      fechaInicio?: string;
      fechaFin?: string;
      codigo: string;
      horas?: string;
      modelo_id?: string;
      nota?: number;
      modulosEn?: string[];
      tipo: 'Diplomado' | 'Modular' | 'Curso' | 'Taller' | 'CIP' | 'MIAMI';
    };
  } | null>(null);

  const descargarCertificadoDirecto = async (
    certParams: {
      tipo: 'Diplomado' | 'Modular' | 'Curso' | 'Taller';
      titulo: string;
      subtitulo?: string;
      horas?: string;
      fecha: string;
      fechaInicio?: string;
      fechaFin?: string;
      codigo: string;
      modelo_id?: string;
    },
    omitirVerificacionEncuesta = false
  ) => {
    setDescargandoCertificado(certParams.codigo);
    try {
      // Verificar si hay una encuesta activa pendiente antes de descargar el certificado
      if (!omitirVerificacionEncuesta) {
        const tipoProgramaMap: Record<string, 'MODULO' | 'CURSO' | 'TALLER' | 'DIPLOMADO'> = {
          Diplomado: 'DIPLOMADO',
          Modular: 'MODULO',
          Curso: 'CURSO',
          Taller: 'TALLER',
        };
        const tipoProg = tipoProgramaMap[certParams.tipo] || 'CURSO';
        const progTit = certParams.tipo === 'Modular' ? (certParams.subtitulo || certParams.titulo) : certParams.titulo;
        const modTit = certParams.tipo === 'Modular' ? certParams.titulo : '';
        try {
          const encRes = await fetch(
            `/api/dashboard/encuestas?tipo_programa=${encodeURIComponent(tipoProg)}&programa_codigo=${encodeURIComponent(certParams.codigo)}&programa_titulo=${encodeURIComponent(progTit)}${modTit ? `&modulo_titulo=${encodeURIComponent(modTit)}` : ''}`
          );
          if (encRes.ok) {
            const encData = await encRes.json();
            if (encData?.pendiente && encData?.modelo) {
              setEncuestaPendienteCert({
                modelo: encData.modelo,
                tipoPrograma: tipoProg,
                programaCodigo: certParams.codigo,
                programaTitulo: progTit,
                moduloTitulo: modTit || undefined,
                certParams,
              });
              setDescargandoCertificado(null);
              return;
            }
          }
        } catch {
          // Si falla la consulta de encuesta, no bloquear la descarga
        }
      }

      const modelo = resolverModeloParaCertificado(certParams);
      if (!modelo || modelo.sinPlantilla || !modelo.imagenFondoUrl || !modelo.disenoCoordenadas) {
        alert('Error: No existe una superplantilla configurada para este tipo de certificado. Comunícate con administración.');
        return;
      }
      const tipoPdf =
        certParams.tipo === 'Diplomado'
          ? 'DIPLOMA'
          : certParams.tipo === 'Modular'
            ? 'MODULAR'
            : 'CURSO';
      const defaultHoras =
        certParams.tipo === 'Diplomado'
          ? '325 horas académicas y 13 créditos académicos'
          : certParams.tipo === 'Modular'
            ? '108 horas académicas'
            : '24 horas académicas';

      const docDni = (perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim();
      const sufijoDoc = docDni ? `_${docDni}` : '';
      const cod = certParams.codigo || 'EDUMIN';

      await descargarCertificadoA4Pdf(
        {
          tipo: tipoPdf,
          estudiante: modelo.estudiante_nombre || nombreEstudianteCompleto || 'ESTUDIANTE EDUMIN',
          programa: certParams.tipo === 'Modular' ? (certParams.subtitulo || certParams.titulo) : (modelo.programa_titulo || certParams.titulo),
          modulo: certParams.tipo === 'Modular' ? certParams.titulo : undefined,
          horas: certParams.horas || modelo.horas || defaultHoras,
          fecha: certParams.fecha,
          codigo: cod,
          dni: docDni,
          tipoDocumento: perfilEstudiante?.tipo_documento || undefined,
          numeroDocumento: docDni || undefined,
          orientacion: modelo.orientacion,
          imagenFondoUrl: modelo.imagenFondoUrl,
          diseno: modelo.disenoCoordenadas,
          incluyeQr: modelo.incluyeQr !== false
        },
        `Certificado_${cod}${sufijoDoc}.pdf`
      );
    } catch (e) {
      console.error('Error al descargar certificado:', e);
      alert('Error al descargar el certificado en PDF.');
    } finally {
      setDescargandoCertificado(null);
    }
  };

  const [diplomadoSeleccionado, setDiplomadoSeleccionado] = useState('');

  useEffect(() => {
    if (diplomadosProgreso.length > 0 && (!diplomadoSeleccionado || !diplomadosProgreso.some(d => d.titulo === diplomadoSeleccionado))) {
      setDiplomadoSeleccionado(diplomadosProgreso[0].titulo);
    }
  }, [diplomadosProgreso, diplomadoSeleccionado]);

  // Habilitación de Certificados Especiales
  const tieneDiplomaGeneral = diplomadosProgreso.some(d => d.completado);

  // Acumulación de beneficios adicionales por cada crédito / paquete del estudiante
  // - Paquete normal: 1 slot por crédito/diplomado, amarrado estrictamente a su paquete.
  // - Paquete con diplomados renovables (ej. ILIMITADO): 1 único beneficio CIP + 1 único beneficio Miami para elegir entre los diplomados aprobados de ese paquete.
  const slotsCertificadosAdicionales = useMemo(() => {
    if (!tieneActividadAcademica) return [];

    // En modo invitado, mostrar únicamente una tanda de certificaciones adicionales sin repetir tarjetas aunque elija varios diplomados
    if (esModoInvitadoCert) {
      return [{
        dip: diplomadosProgreso[0] || null,
        diplomadosDelSlot: diplomadosProgreso,
        codPkg: 'INVITADO',
        pkgCfg: configPaqueteEstudiante,
        esRenovable: true,
        incluidoCip: true,
        incluidoMiami: true,
        incluidoDreambuilder: Boolean(invitadoConfig?.mostrarDreambuilder),
      }];
    }
    const creditos = (pagosEstudiante || []).filter((p: any) => p && !p.is_cargo_extra);

    const resolverPaqueteParaDiplomado = (tituloDip?: string, idx?: number) => {
      const buscarCfgPaquete = (codigo: string) => {
        if (!codigo) return null;
        return (
          paquetesConfig[codigo] ||
          Object.values(paquetesConfig).find(
            (p: any) => String(p?.id || '').toUpperCase().trim() === codigo || String(p?.nombre || '').toUpperCase().trim() === codigo
          ) ||
          null
        );
      };

      const credPorProg = tituloDip
        ? creditos.find((p: any) => p.programa && sonProgramasEquivalentes(p.programa, tituloDip))
        : null;
      const credPorIdx = typeof idx === 'number' && idx < creditos.length ? creditos[idx] : null;
      const credRenovable = creditos.find((p: any) => {
        const c = String(p?.paquete || '').toUpperCase().trim();
        const cfg = buscarCfgPaquete(c);
        return Boolean(cfg?.diplomadosRenovables) || c === 'ILIMITADO';
      });
      const credFallback = credPorProg || credPorIdx || credRenovable || (creditos.length === 1 ? creditos[0] : null);
      const codPkg = String(credFallback?.paquete || (!credFallback ? paqueteUsuario : '') || '').toUpperCase().trim();
      const pkgCfg = buscarCfgPaquete(codPkg) || (!credFallback?.paquete ? configPaqueteEstudiante : null);
      return { cred: credFallback, codPkg, pkgCfg };
    };

    if (diplomadosProgreso.length > 0) {
      const slots: any[] = [];
      const renovablesPorCredito = new Map<string, any>();

      diplomadosProgreso.forEach((dip: any, idx: number) => {
        const { cred, codPkg, pkgCfg } = resolverPaqueteParaDiplomado(dip.titulo, idx);
        const esRenovable = Boolean(pkgCfg?.diplomadosRenovables) || codPkg === 'ILIMITADO';

        if (esRenovable) {
          const grupoKey = String(cred?.id || `renovable-${codPkg || 'DEFAULT'}`);
          if (renovablesPorCredito.has(grupoKey)) {
            const existente = renovablesPorCredito.get(grupoKey);
            existente.diplomadosDelSlot.push(dip);
            if (!existente.dip?.completado && dip.completado) {
              existente.dip = dip;
            }
          } else {
            const nuevoSlot = {
              dip,
              cred,
              diplomadosDelSlot: [dip],
              codPkg,
              pkgCfg,
              esRenovable: true,
              incluidoCip: Boolean(pkgCfg?.certCip),
              incluidoMiami: Boolean(pkgCfg?.certInternacional) || codPkg === 'ILIMITADO',
              incluidoDreambuilder: Boolean(pkgCfg?.dreambuilder),
            };
            renovablesPorCredito.set(grupoKey, nuevoSlot);
            slots.push(nuevoSlot);
          }
        } else {
          slots.push({
            dip,
            cred,
            diplomadosDelSlot: [dip],
            codPkg,
            pkgCfg,
            esRenovable: false,
            incluidoCip: Boolean(pkgCfg?.certCip),
            incluidoMiami: Boolean(pkgCfg?.certInternacional) || codPkg === 'ILIMITADO',
            incluidoDreambuilder: Boolean(pkgCfg?.dreambuilder),
          });
        }
      });

      return slots;
    }

    const codPkgBase = String(paqueteUsuario || '').toUpperCase().trim();
    const esRenovableBase = Boolean(configPaqueteEstudiante?.diplomadosRenovables) || codPkgBase === 'ILIMITADO';
    return [{
      dip: null,
      diplomadosDelSlot: [],
      codPkg: codPkgBase,
      pkgCfg: configPaqueteEstudiante,
      esRenovable: esRenovableBase,
      incluidoCip: Boolean(configPaqueteEstudiante?.certCip),
      incluidoMiami: Boolean(configPaqueteEstudiante?.certInternacional),
      incluidoDreambuilder: Boolean(configPaqueteEstudiante?.dreambuilder),
    }];
  }, [tieneActividadAcademica, esModoInvitadoCert, invitadoConfig?.mostrarDreambuilder, pagosEstudiante, diplomadosProgreso, paquetesConfig, paqueteUsuario, configPaqueteEstudiante]);

  const incluyeDreambuilderEstudiante = useMemo(() => {
    if (!tieneActividadAcademica) return false;
    if (slotsCertificadosAdicionales.some(s => s.incluidoDreambuilder)) return true;
    const creditos = (pagosEstudiante || []).filter((p: any) => p && !p.is_cargo_extra);
    return creditos.some((p: any) => {
      const cod = String(p?.paquete || '').toUpperCase().trim();
      return Boolean(cod && paquetesConfig[cod]?.dreambuilder);
    }) || Boolean(configPaqueteEstudiante?.dreambuilder);
  }, [tieneActividadAcademica, slotsCertificadosAdicionales, pagosEstudiante, paquetesConfig, configPaqueteEstudiante]);

  const totalCertificadosAdicionales = useMemo(() => {
    if (!tieneActividadAcademica) return 0;
    let total = slotsCertificadosAdicionales.length * 2 + (incluyeDreambuilderEstudiante ? 1 : 0);
    slotsCertificadosAdicionales.forEach((slot) => {
      if (!slot.esRenovable) return;
      const dips = Array.isArray(slot.diplomadosDelSlot) ? slot.diplomadosDelSlot : [];
      const tieneCipEmitido = certificadosEmitidosDb.some((c: any) =>
        String(c.tipo || '').toUpperCase() === 'CIP' &&
        c.plantilla_snapshot?.estado_tramite !== 'PENDIENTE' &&
        (dips.some((d: any) => c.programa_titulo && sonProgramasEquivalentes(c.programa_titulo, d.titulo)) || slotsCertificadosAdicionales.length === 1)
      );
      const tieneMiamiEmitido = certificadosEmitidosDb.some((c: any) =>
        String(c.tipo || '').toUpperCase() === 'MIAMI' &&
        c.plantilla_snapshot?.estado_tramite !== 'PENDIENTE' &&
        (dips.some((d: any) => c.programa_titulo && sonProgramasEquivalentes(c.programa_titulo, d.titulo)) || slotsCertificadosAdicionales.length === 1)
      );
      if (slot.incluidoCip && tieneCipEmitido) total += 1;
      if (slot.incluidoMiami && tieneMiamiEmitido) total += 1;
    });
    return total;
  }, [tieneActividadAcademica, slotsCertificadosAdicionales, incluyeDreambuilderEstudiante, certificadosEmitidosDb]);

  const dreambuilderUrl = "https://dreambuilder.bluedrop.io/client/dreambuilder/?cl=program&lang=es";

  const abrirModal = (
    tipo: 'CIP' | 'MIAMI',
    programaTitulo?: string,
    opcionesDiplomados?: any[],
    esRenovableModal = false
  ) => {
    setTipoCertificacion(tipo);
    const opciones = Array.isArray(opcionesDiplomados) ? opcionesDiplomados : [];
    setModalOpcionesDiplomado(opciones);
    setModalEsRenovable(esRenovableModal);
    if (programaTitulo) {
      setDiplomadoSeleccionado(programaTitulo);
    } else if (opciones.length > 0) {
      setDiplomadoSeleccionado(opciones[0].titulo);
    }
    setTerminosAceptados(false);
    setSolicitudEnviada(false);
    setModalAbierto(true);
  };

  const enviarSolicitud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminosAceptados) return;
    setSolicitudEnviada(true);

    try {
      const resPost = await fetch('/api/admin/certificaciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: tipoCertificacion,
          programa: diplomadoSeleccionado,
          dni: perfilEstudiante?.numero_documento
        })
      });
      const dataPost = await resPost.json().catch(() => null);

      if (resPost.ok) {
        // Actualización inmediata (optimista) para que la tarjeta cambie de estado al instante
        const certNuevo = dataPost?.certificacion || {
          id: `temp-${tipoCertificacion}-${Date.now()}`,
          tipo: tipoCertificacion,
          programa_titulo: diplomadoSeleccionado,
          numero_documento: perfilEstudiante?.numero_documento,
          estado: 'PENDIENTE',
          plantilla_snapshot: { estado_tramite: 'PENDIENTE' },
          created_at: new Date().toISOString()
        };
        setCertificadosEmitidosDb((prev: any[]) => [
          certNuevo,
          ...prev.filter((c: any) =>
            !(
              String(c.tipo || '').toUpperCase() === tipoCertificacion &&
              sonProgramasEquivalentes(c.programa_titulo || '', diplomadoSeleccionado || '')
            )
          )
        ]);

        // Sincronizar en segundo plano con el servidor sin bloquear el cambio visual
        if (perfilEstudiante?.numero_documento) {
          fetchWithClientCache(
            `/api/admin/certificaciones?dni=${encodeURIComponent(perfilEstudiante.numero_documento)}`,
            { forceRefresh: true }
          )
            .then((resCerts: any) => {
              if (resCerts && Array.isArray(resCerts.certificaciones)) {
                setCertificadosEmitidosDb(resCerts.certificaciones);
              }
            })
            .catch(() => null);
        }
      }
    } catch (err) {
      console.error('Error registrando solicitud de certificado CIP/Miami:', err);
    }

    setTimeout(() => {
      setModalAbierto(false);
      setSolicitudEnviada(false);
    }, 1200);
  };

  const abrirVistaPrevia = async (
    certData: {
      titulo: string;
      subtitulo: string;
      categoria?: string;
      fecha: string;
      fechaInicio?: string;
      fechaFin?: string;
      codigo: string;
      horas?: string;
      modelo_id?: string;
      nota?: number;
      modulosEn?: string[];
      tipo: 'Diplomado' | 'Modular' | 'Curso' | 'Taller' | 'CIP' | 'MIAMI';
    },
    omitirVerificacionEncuesta = false
  ) => {
    if (!omitirVerificacionEncuesta && ['Diplomado', 'Modular', 'Curso', 'Taller'].includes(certData.tipo)) {
      const tipoProgramaMap: Record<string, 'MODULO' | 'CURSO' | 'TALLER' | 'DIPLOMADO'> = {
        Diplomado: 'DIPLOMADO',
        Modular: 'MODULO',
        Curso: 'CURSO',
        Taller: 'TALLER',
      };
      const tipoProg = tipoProgramaMap[certData.tipo] || 'CURSO';
      const progTit = certData.tipo === 'Modular' ? (certData.subtitulo || certData.titulo) : certData.titulo;
      const modTit = certData.tipo === 'Modular' ? certData.titulo : '';
      const cacheKey = `${tipoProg}|${certData.codigo}|${progTit}|${modTit}`;
      const cachedEnc = encuestasCacheRef.current.get(cacheKey);
      if (cachedEnc) {
        if (cachedEnc.pendiente && cachedEnc.modelo) {
          setEncuestaPendienteCert({
            modelo: cachedEnc.modelo,
            tipoPrograma: tipoProg,
            programaCodigo: certData.codigo,
            programaTitulo: progTit,
            moduloTitulo: modTit || undefined,
            previewParams: certData,
          });
          return;
        }
      } else {
        try {
          const encRes = await fetch(
            `/api/dashboard/encuestas?tipo_programa=${encodeURIComponent(tipoProg)}&programa_codigo=${encodeURIComponent(certData.codigo)}&programa_titulo=${encodeURIComponent(progTit)}${modTit ? `&modulo_titulo=${encodeURIComponent(modTit)}` : ''}`
          );
          if (encRes.ok) {
            const encData = await encRes.json();
            const entry = {
              pendiente: Boolean(encData?.pendiente && encData?.modelo),
              modelo: encData?.modelo || null,
            };
            encuestasCacheRef.current.set(cacheKey, entry);
            if (entry.pendiente && entry.modelo) {
              setEncuestaPendienteCert({
                modelo: entry.modelo,
                tipoPrograma: tipoProg,
                programaCodigo: certData.codigo,
                programaTitulo: progTit,
                moduloTitulo: modTit || undefined,
                previewParams: certData,
              });
              return;
            }
          }
        } catch {
          // Si falla la consulta de encuesta, no bloquear la vista previa
        }
      }
    }
    setCopiadoLink(false);
    setModalVistaPrevia({ abierto: true, ...certData });
  };

  const copiarLinkValidacion = () => {
    if (!modalVistaPrevia) return;
    const urlValidacion = generarUrlQRValidacion(modalVistaPrevia.codigo);
    navigator.clipboard.writeText(urlValidacion);
    setCopiadoLink(true);
    setTimeout(() => setCopiadoLink(false), 2500);
  };

  const compartirLinkedIn = () => {
    if (!modalVistaPrevia) return;
    const urlValidacion = generarUrlQRValidacion(modalVistaPrevia.codigo);

    // Extraer año y mes reales de modalVistaPrevia.fecha (soporta DD/MM/YYYY y YYYY-MM-DD)
    const fechaFmt = formatearFechaDDMMYYYY(modalVistaPrevia.fecha);
    const matchFecha = fechaFmt.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const ahora = new Date();
    const issueMonth = matchFecha ? Number(matchFecha[2]) : (ahora.getMonth() + 1);
    const issueYear = matchFecha ? Number(matchFecha[3]) : ahora.getFullYear();

    const params = new URLSearchParams({
      startTask: 'CERTIFICATION_NAME',
      name: modalVistaPrevia.titulo,
      organizationId: '108379620',
      issueYear: String(issueYear),
      issueMonth: String(issueMonth),
      certId: modalVistaPrevia.codigo || '',
      certUrl: urlValidacion,
    });

    window.open(`https://www.linkedin.com/profile/add?${params.toString()}`, '_blank', 'noopener,noreferrer');
  };

  const totalModularesCount = Object.values(modularesPorDiplomado).flat().length;
  const modularesHabilitadosCount = certificadosModulares.filter(c => !c.esAdicional && !c.bloqueadoPorCuota).length;
  const modularesBloqueadosCount = certificadosModulares.filter(c => !c.esAdicional && c.bloqueadoPorCuota).length;
  const totalCursosCount = certificadosCursos.length;

  // Mostrar en Diplomas generales todos los diplomados matriculados del estudiante (incluyendo recién inscritos en progreso)
  const diplomadosVisibles = useMemo(
    () => diplomadosProgreso,
    [diplomadosProgreso]
  );

  // Orden dinámico de pestañas según el avance del estudiante ('Todos' siempre al final)
  const tabsOrdenadas = useMemo(() => {
    const tabDiplomas = {
      id: 'DIPLOMAS' as TabTipo,
      label: 'Diplomas generales',
      icon: GraduationCap,
      badge: diplomadosVisibles.length,
    };
    const tabModulares = {
      id: 'MODULARES' as TabTipo,
      label: 'Certificados modulares',
      icon: FileText,
      badge: totalModularesCount,
    };
    const tabCursos = {
      id: 'CURSOS_TALLERES' as TabTipo,
      label: 'Certificados de cursos',
      icon: BookOpen,
      badge: totalCursosCount,
    };
    const tabConvenios = {
      id: 'CONVENIOS' as TabTipo,
      label: 'Certificados adicionales',
      icon: Globe,
      badge: totalCertificadosAdicionales,
    };
    const tabTodos = {
      id: 'TODOS' as TabTipo,
      label: 'Todos',
      icon: LayoutGrid,
      badge: diplomadosVisibles.length + totalModularesCount + totalCursosCount + totalCertificadosAdicionales,
    };

    return [tabDiplomas, tabModulares, tabCursos, tabConvenios, tabTodos];
  }, [diplomadosVisibles, totalModularesCount, totalCursosCount, totalCertificadosAdicionales]);

  const tabPorDefecto = useMemo<TabTipo>(() => {
    const contratos = (pagosEstudiante || []).filter(
      (p: any) => p && !p.is_cargo_extra && !(p.detalle_financiero?.es_cargo_extra)
    );

    let incluyeDiplomado = false;
    if (contratos.length > 0) {
      incluyeDiplomado = contratos.some((p: any) => {
        if (p?.creditos && typeof p.creditos === 'object' && p.creditos.diplomados !== undefined) {
          return Number(p.creditos.diplomados) > 0;
        }
        if (p?.paquete_snapshot && typeof p.paquete_snapshot === 'object' && p.paquete_snapshot.creditosDiplomados !== undefined) {
          return Number(p.paquete_snapshot.creditosDiplomados) > 0;
        }
        const cod = String(p?.paquete_id || p?.paquete || '').toUpperCase().trim();
        const cfg = cod ? paquetesConfig[cod] : null;
        if (cfg && cfg.creditosDiplomados !== undefined) {
          return Number(cfg.creditosDiplomados) > 0;
        }
        return true;
      });
    } else {
      incluyeDiplomado = Number(eduminCredits?.diplomados?.contratados ?? 0) > 0 || diplomadosProgreso.length > 0;
    }

    return incluyeDiplomado ? 'DIPLOMAS' : 'CURSOS_TALLERES';
  }, [pagosEstudiante, paquetesConfig, eduminCredits, diplomadosProgreso]);

  const tabActiva: TabTipo = tabSeleccionada ?? tabPorDefecto;

  if (loading) {
    return (
      <div className="w-full h-full min-h-[calc(100vh-5rem)] flex items-center justify-center">
        <DashboardLoader minHeight="min-h-full" />
      </div>
    );
  }

  return (
    <main className={`min-h-screen p-6 sm:p-10 lg:p-16 pb-24 transition-colors duration-200 ${esOscuro ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        
        {/* Encabezado Unificado */}
        <StudentPageHeader
          icon={Award}
          title="Mis certificados"
        />

        {/* NAVEGACIÓN POR PESTAÑAS (TABS) */}
        <div className="flex items-center gap-2 overflow-x-auto max-w-full touch-pan-x pb-2 pr-4 border-b border-slate-200 dark:border-slate-800 no-scrollbar shrink-0">
          {tabsOrdenadas.map((tab) => {
            const Icon = tab.icon;
            const esActiva = tabActiva === tab.id;
            const esTabTodos = tab.id === 'TODOS';
            return (
              <button
                key={tab.id}
                onClick={() => cambiarTab(tab.id as TabTipo)}
                className={`px-4 py-2.5 rounded-2xl text-xs font-bold border transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  esActiva
                    ? esTabTodos
                      ? 'bg-slate-800 text-white dark:bg-slate-700 border-transparent shadow-md shadow-slate-900/20'
                      : 'bg-indigo-600 text-white border-transparent shadow-md shadow-indigo-600/20'
                    : (esOscuro 
                        ? 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white hover:bg-slate-800' 
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100')
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  esActiva 
                    ? 'bg-white/20 text-white' 
                    : (esOscuro ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700')
                }`}>
                  {tab.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* ==========================================
            SECCIÓN 1: DIPLOMAS GENERALES DE DIPLOMADOS
           ========================================== */}
        {(tabActiva === 'TODOS' || tabActiva === 'DIPLOMAS') && (
          <div className="space-y-5">
            <div className="pb-3 pt-1 px-1 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 select-none">
              <h2 className={`text-lg sm:text-xl font-bold tracking-tight ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                Diplomas generales
              </h2>

              <span className="text-xs sm:text-sm font-bold text-amber-500 dark:text-amber-400">
                {(() => {
                  const habilitados = diplomadosVisibles.filter(d => d.completado).length;
                  return `${habilitados} ${habilitados === 1 ? 'habilitado' : 'habilitados'}`;
                })()}
              </span>
            </div>

            {diplomadosVisibles.length === 0 ? (
              <div className={`text-center py-10 px-6 rounded-2xl border ${
                esOscuro ? 'bg-slate-900/60 border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
              }`}>
                <GraduationCap className="size-10 mx-auto text-amber-400 mb-3 opacity-60" />
                <p className={`text-sm font-bold text-balance ${esOscuro ? 'text-slate-200' : 'text-slate-800'}`}>
                  Aún no tienes diplomas generales disponibles
                </p>
                <p className="text-xs mt-1 max-w-md mx-auto text-balance">
                  Aprueba todos los módulos de tu diplomado para habilitar tu diploma general.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
                {diplomadosVisibles.map((dip) => {
                const whatsappCuotaDipUrl = `https://wa.me/51980694497?text=${encodeURIComponent(
                  `Hola EDUMIN, ya aprobé los módulos de ${dip.titulo} y deseo orientación para pagar mi siguiente cuota y habilitar mi Diploma General.`
                )}`;
                const modeloDip = resolverModeloParaCertificado({
                  tipo: 'Diplomado',
                  titulo: dip.titulo,
                  codigo: dip.codigo,
                  horas: dip.horas,
                  modelo_id: dip.modelo_id,
                });
                const abrirPreviewDip = () =>
                  abrirVistaPrevia({
                    titulo: dip.titulo,
                    subtitulo: 'DIPLOMA GENERAL DE ESPECIALIZACIÓN',
                    categoria: 'Diplomado Oficial EDUMIN',
                    fecha: dip.fecha || '15/03/2026',
                    horas: dip.horas,
                    codigo: dip.codigo,
                    modelo_id: dip.modelo_id,
                    nota: dip.promedio,
                    tipo: 'Diplomado',
                  });

                if (dip.completado) {
                  const filasDip = obtenerMetadatosTarjeta({
                    modelo: modeloDip,
                    horas: dip.horas,
                    fecha: dip.fecha || '15/03/2026',
                    codigo: dip.codigo,
                    esDiploma: true,
                  });
                  /* DIPLOMA HABILITADO 100% */
                  return (
                    <div 
                      key={dip.id} 
                      className={`rounded-2xl overflow-hidden relative flex flex-col justify-between transition-all border ${
                        esOscuro
                          ? 'bg-slate-900/80 border-slate-800 hover:border-indigo-500/40'
                          : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                      }`}
                    >
                      <CertificadoMiniatura
                        tipo="DIPLOMA"
                        orientacion={modeloDip.orientacion}
                        estudiante={nombreEstudianteCompleto || 'ESTUDIANTE EDUMIN'}
                        tipoDocumento={perfilEstudiante?.tipo_documento || undefined}
                        numeroDocumento={(perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim() || undefined}
                        programa={dip.titulo}
                        horas={dip.horas}
                        fecha={dip.fecha || '15/03/2026'}
                        codigo={dip.codigo}
                        imagenFondoUrl={modeloDip.imagenFondoUrl}
                        diseno={modeloDip.disenoCoordenadas}
                        incluyeQr={modeloDip.incluyeQr !== false}
                        onPreview={abrirPreviewDip}
                        esOscuro={esOscuro}
                      />

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow-xs">
                              <CheckCircle2 className="size-3 shrink-0" /> Habilitado
                            </span>
                            {formatearNotaCertificado(dip.promedio) && (
                              <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold px-2 py-0.5 rounded-lg text-[11px] tabular-nums shrink-0">
                                Nota: {formatearNotaCertificado(dip.promedio)}
                              </span>
                            )}
                          </div>
                          <h3 title={limpiarTituloDiplomado(dip.titulo)} className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                            {limpiarTituloDiplomado(dip.titulo)}
                          </h3>
                          <div className={`text-[11px] space-y-1 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                            {filasDip.map((fila) => (
                              <div key={fila.label} className="grid grid-cols-[78px_minmax(0,1fr)] gap-x-2 items-baseline">
                                <span className={`font-bold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>{fila.label}:</span>
                                <span className={fila.mono ? 'tabular-nums truncate' : 'truncate'}>{fila.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            onClick={abrirPreviewDip}
                            className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-colors border cursor-pointer flex items-center justify-center ${
                              esOscuro
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                            title="Vista Previa"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          <button
                            disabled={descargandoCertificado === dip.codigo}
                            onClick={() => descargarCertificadoDirecto({
                              tipo: 'Diplomado',
                              titulo: dip.titulo,
                              horas: dip.horas,
                              fecha: dip.fecha || '15/03/2026',
                              codigo: dip.codigo,
                              modelo_id: dip.modelo_id
                            })}
                            className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                          >
                            {descargandoCertificado === dip.codigo ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Descargando…</> : <><Download className="w-3.5 h-3.5" /> Descargar</>}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }

                if (dip.bloqueadoPorCuota) {
                  const filasDipBloq = obtenerMetadatosTarjeta({
                    modelo: modeloDip,
                    horas: dip.horas,
                    fecha: dip.fecha || '15/03/2026',
                    codigo: dip.codigo,
                    esDiploma: true,
                    bloqueadoPorCuota: true,
                  });
                  /* DIPLOMA APROBADO ACADÉMICAMENTE, BLOQUEADO POR CUOTA PENDIENTE */
                  const overlayKeyDipBloq = `dip-bloq-${dip.id}`;
                  return (
                    <div
                      key={dip.id}
                      className={`rounded-2xl overflow-hidden relative flex flex-col justify-between transition-all border ${esOscuro ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}
                    >
                      <CertificadoMiniatura
                        tipo="DIPLOMA"
                        orientacion={modeloDip.orientacion}
                        estudiante={nombreEstudianteCompleto || 'ESTUDIANTE EDUMIN'}
                        tipoDocumento={perfilEstudiante?.tipo_documento || undefined}
                        numeroDocumento={(perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim() || undefined}
                        programa={dip.titulo}
                        horas={dip.horas}
                        fecha={dip.fecha || '15/03/2026'}
                        codigo={dip.codigo}
                        imagenFondoUrl={modeloDip.imagenFondoUrl}
                        diseno={modeloDip.disenoCoordenadas}
                        incluyeQr={modeloDip.incluyeQr !== false}
                        bloqueadoPorCuota={true}
                        overlayVisible={tarjetaOverlayId === overlayKeyDipBloq}
                        overlayMensaje="Este certificado se habilitará automáticamente en tu perfil cuando completes el pago de tus cuotas."
                        onOverlayAutoHide={() => setTarjetaOverlayId(prev => prev === overlayKeyDipBloq ? null : prev)}
                        onOverlayToggle={() => setTarjetaOverlayId(prev => prev === overlayKeyDipBloq ? null : overlayKeyDipBloq)}
                        esOscuro={esOscuro}
                      />

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-600 text-white shadow-xs">
                              <Lock className="size-3 shrink-0" /> Bloqueado
                            </span>
                            {formatearNotaCertificado(dip.promedio) && (
                              <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold px-2 py-0.5 rounded-lg text-[11px] tabular-nums shrink-0">
                                Nota: {formatearNotaCertificado(dip.promedio)}
                              </span>
                            )}
                          </div>
                          <h3 title={limpiarTituloDiplomado(dip.titulo)} className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                            {limpiarTituloDiplomado(dip.titulo)}
                          </h3>
                          <div className={`text-[11px] space-y-1 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                            {filasDipBloq.map((fila) => (
                              <div key={fila.label} className="grid grid-cols-[78px_minmax(0,1fr)] gap-x-2 items-baseline">
                                <span className={`font-bold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>{fila.label}:</span>
                                <span className={fila.mono ? 'tabular-nums truncate' : 'truncate'}>{fila.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <a
                          href={whatsappCuotaDipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full text-xs font-bold px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white shadow-sm shadow-purple-600/20 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span>Pagar cuota</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                }

                /* DIPLOMA EN PROGRESO (MINIATURA DIFUMINADA UNIFORME, SIN DATOS LISTADOS) */
                const overlayKeyDipProg = `dip-prog-${dip.id}`;
                return (
                  <div
                    key={dip.id}
                    className={`border rounded-2xl overflow-hidden relative flex flex-col justify-between transition-all ${esOscuro ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}
                  >
                    <CertificadoMiniatura
                      tipo="DIPLOMA"
                      orientacion={modeloDip.orientacion}
                      estudiante=""
                      programa={dip.titulo}
                      horas=""
                      fecha=""
                      codigo=""
                      imagenFondoUrl={modeloDip.imagenFondoUrl}
                      diseno={modeloDip.disenoCoordenadas}
                      incluyeQr={false}
                      difuminado={true}
                      overlayVisible={tarjetaOverlayId === overlayKeyDipProg}
                      overlayMensaje="Aprueba todos los módulos y evaluaciones del diplomado para habilitar la emisión de tu diploma."
                      onOverlayAutoHide={() => setTarjetaOverlayId(prev => prev === overlayKeyDipProg ? null : prev)}
                      onOverlayToggle={() => setTarjetaOverlayId(prev => prev === overlayKeyDipProg ? null : overlayKeyDipProg)}
                      esOscuro={esOscuro}
                    />

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-600 text-white shadow-xs">
                            <Clock className="size-3 shrink-0" /> En progreso
                          </span>
                        </div>
                        <h3 title={limpiarTituloDiplomado(dip.titulo)} className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                          {limpiarTituloDiplomado(dip.titulo)}
                        </h3>
                        <p className={`text-xs leading-relaxed ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                          Diploma general que acredita la culminación exitosa de todos los módulos y evaluaciones del programa de especialización.
                        </p>
                      </div>

                      <Link
                        href="/dashboard/diplomados"
                        className="w-full font-bold py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-1.5 text-xs bg-amber-600 hover:bg-amber-700 text-white shadow-sm cursor-pointer"
                      >
                        <span>Ir a mis diplomados</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
              </div>
            )}
          </div>
        )}

        {/* ==========================================
            SECCIÓN 2: CERTIFICADOS MODULARES
           ========================================== */}
        {(tabActiva === 'TODOS' || tabActiva === 'MODULARES') && (
          <div className="space-y-5">
            <div className="pb-3 pt-1 px-1 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 select-none">
              <h2 className={`text-lg sm:text-xl font-bold tracking-tight ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                Certificados modulares
              </h2>

              <span className="text-xs sm:text-sm font-bold text-indigo-600 dark:text-indigo-400">
                {modularesHabilitadosCount} de {totalModularesCount} {totalModularesCount === 1 ? 'habilitado' : 'habilitados'}
              </span>
            </div>

            {/* Contenido Modular limpio con divisor por Diplomado al mismo nivel de cuadrícula */}
            {Object.keys(modularesPorDiplomado).length === 0 ? (
              <div className={`text-center py-10 px-6 rounded-2xl border ${
                esOscuro ? 'bg-slate-900/60 border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
              }`}>
                <FileText className="size-10 mx-auto text-indigo-400 mb-3 opacity-60" />
                <p className={`text-sm font-bold text-balance ${esOscuro ? 'text-slate-200' : 'text-slate-800'}`}>
                  Aún no cuentas con certificados modulares emitidos
                </p>
                <p className="text-xs mt-1 max-w-md mx-auto text-balance">
                  Completa y aprueba las evaluaciones de los módulos de tu diplomado para obtener tu certificación modular.
                </p>
              </div>
            ) : (
              <div className="space-y-8 pt-2">
                {Object.entries(modularesPorDiplomado).map(([diplomadoNombre, modulares]) => {
                  return (
                    <div key={diplomadoNombre} className="space-y-4">
                      {/* Cabecera limpia de diplomado sin caja envolvente */}
                      <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800/80">
                        <div className="flex items-center gap-2">
                          <h3 className={`text-xs sm:text-sm font-bold uppercase tracking-wide ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                            {limpiarTituloDiplomado(diplomadoNombre)}
                          </h3>
                        </div>

                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {modulares.length} {modulares.length === 1 ? 'módulo aprobado' : 'módulos aprobados'}
                        </span>
                      </div>

                      {/* Tarjetas de certificados modulares alineadas directamente con el grid de los demás certificados */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {modulares.map((cert) => {
                          const whatsappCuotaModUrl = `https://wa.me/51980694497?text=${encodeURIComponent(
                            `Hola EDUMIN, aprobé "${cert.modulo}" en ${cert.diplomado} y deseo orientación para pagar mi cuota ${cert.cuotaRequerida} y habilitar este certificado modular.`
                          )}`;
                          const whatsappAdicionalModUrl = `https://wa.me/51980694497?text=${encodeURIComponent(
                            `Hola, aprobé "${cert.modulo}" en ${cert.diplomado} y deseo información de costos para adquirir este certificado modular.`
                          )}`;
                          const esModAdicional = Boolean(cert.esAdicional);
                          const modeloMod = resolverModeloParaCertificado({
                            tipo: 'Modular',
                            titulo: cert.modulo,
                            codigo: cert.codigo,
                            horas: cert.horas,
                            modelo_id: cert.modelo_id,
                          });
                          const abrirPreviewMod = () =>
                            abrirVistaPrevia({
                              titulo: cert.modulo,
                              subtitulo: cert.diplomado,
                              categoria: 'Certificado Modular (PAE)',
                              fecha: cert.fecha,
                              horas: cert.horas,
                              codigo: cert.codigo,
                              modelo_id: cert.modelo_id,
                              nota: cert.nota,
                              tipo: 'Modular',
                            });

                          const filasMod = obtenerMetadatosTarjeta({
                            modelo: modeloMod,
                            horas: cert.horas,
                            fecha: cert.fecha,
                            codigo: cert.codigo,
                            esDiploma: false,
                            bloqueadoPorCuota: Boolean(cert.bloqueadoPorCuota),
                          });

                          const overlayKeyMod = `mod-${cert.id}`;
                          return (
                            <div
                              key={cert.id}
                              className={`rounded-2xl overflow-hidden border flex flex-col justify-between transition-all ${
                                cert.bloqueadoPorCuota
                                  ? esOscuro
                                    ? 'bg-slate-900/80 border-slate-800'
                                    : 'bg-white border-slate-200 shadow-sm'
                                  : esOscuro
                                    ? 'bg-slate-900/80 border-slate-800 hover:border-indigo-500/40'
                                    : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                              }`}
                            >
                              <CertificadoMiniatura
                                tipo="MODULAR"
                                orientacion={modeloMod.orientacion}
                                estudiante={esModAdicional ? '' : (nombreEstudianteCompleto || 'ESTUDIANTE EDUMIN')}
                        tipoDocumento={perfilEstudiante?.tipo_documento || undefined}
                        numeroDocumento={(perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim() || undefined}
                                programa={cert.diplomado}
                                modulo={cert.modulo}
                                horas={esModAdicional ? '' : cert.horas}
                                fecha={esModAdicional ? '' : cert.fecha}
                                codigo={esModAdicional ? '' : cert.codigo}
                                imagenFondoUrl={modeloMod.imagenFondoUrl}
                                diseno={modeloMod.disenoCoordenadas}
                                incluyeQr={esModAdicional ? false : modeloMod.incluyeQr !== false}
                                difuminado={esModAdicional}
                                bloqueadoPorCuota={cert.bloqueadoPorCuota}
                                overlayVisible={(esModAdicional || Boolean(cert.bloqueadoPorCuota)) && tarjetaOverlayId === overlayKeyMod}
                                overlayMensaje={
                                  esModAdicional
                                    ? 'Este certificado modular no está incluido en tu paquete, pero puedes adquirirlo de forma adicional.'
                                    : cert.bloqueadoPorCuota
                                      ? 'Este certificado se habilitará automáticamente en tu perfil cuando completes el pago de tus cuotas.'
                                      : undefined
                                }
                                onOverlayAutoHide={() => setTarjetaOverlayId(prev => prev === overlayKeyMod ? null : prev)}
                                onOverlayToggle={(esModAdicional || cert.bloqueadoPorCuota) ? () => setTarjetaOverlayId(prev => prev === overlayKeyMod ? null : overlayKeyMod) : undefined}
                                onPreview={(esModAdicional || cert.bloqueadoPorCuota) ? undefined : abrirPreviewMod}
                                esOscuro={esOscuro}
                              />

                              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                                <div className="space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    {esModAdicional ? (
                                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-600 text-white shadow-xs">
                                        <Award className="size-3 shrink-0" /> Adicional
                                      </span>
                                    ) : cert.bloqueadoPorCuota ? (
                                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-600 text-white shadow-xs">
                                        <Lock className="size-3 shrink-0" /> Bloqueado
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow-xs">
                                        <CheckCircle2 className="size-3 shrink-0" /> Habilitado
                                      </span>
                                    )}

                                    {formatearNotaCertificado(cert.nota) && (
                                      <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold px-2 py-0.5 rounded-lg text-[11px] tabular-nums shrink-0">
                                        Nota: {formatearNotaCertificado(cert.nota)}
                                      </span>
                                    )}
                                  </div>

                                  <h3 title={cert.modulo} className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                                    {cert.modulo}
                                  </h3>

                                  {esModAdicional ? (
                                    <p className={`text-xs leading-relaxed ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                                      Acreditación modular oficial que valida tus conocimientos, la nota obtenida y las horas académicas logradas en este módulo.
                                    </p>
                                  ) : (
                                    <div className={`text-[11px] space-y-1 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                                      {filasMod.map((fila) => (
                                        <div key={fila.label} className="grid grid-cols-[78px_minmax(0,1fr)] gap-x-2 items-baseline">
                                          <span className={`font-bold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>{fila.label}:</span>
                                          <span className={fila.mono ? 'tabular-nums truncate' : 'truncate'}>{fila.value}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {esModAdicional ? (
                                  <a
                                    href={whatsappAdicionalModUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full bg-slate-600 hover:bg-slate-700 text-white font-bold py-2.5 px-3.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                                  >
                                    <span>Adquirir certificación</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </a>
                                ) : cert.bloqueadoPorCuota ? (
                                  <a
                                    href={whatsappCuotaModUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full inline-flex items-center justify-center gap-1.5 bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
                                  >
                                    <span>Pagar cuota</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </a>
                                ) : (
                                  <div className="flex items-center gap-2 pt-1">
                                    <button
                                      onClick={abrirPreviewMod}
                                      className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-all border cursor-pointer inline-flex items-center justify-center ${
                                        esOscuro
                                          ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                                      }`}
                                      title="Vista Previa"
                                    >
                                      <Eye className="w-4 h-4" />
                                    </button>
                                    <button
                                      disabled={descargandoCertificado === cert.codigo}
                                      onClick={() => descargarCertificadoDirecto({
                                        tipo: 'Modular',
                                        titulo: cert.modulo,
                                        subtitulo: cert.diplomado,
                                        horas: cert.horas,
                                        fecha: cert.fecha,
                                        codigo: cert.codigo,
                                        modelo_id: cert.modelo_id
                                      })}
                                      className="flex-1 inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
                                    >
                                      {descargandoCertificado === cert.codigo ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Descargando…</> : <><Download className="w-3.5 h-3.5" /> Descargar</>}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==========================================
            SECCIÓN 3: CURSOS Y TALLERES (UNIFICADO)
           ========================================== */}
        {(tabActiva === 'TODOS' || tabActiva === 'CURSOS_TALLERES') && (
          <div className="space-y-5">
            <div className="pb-3 pt-1 px-1 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 select-none">
              <h2 className={`text-lg sm:text-xl font-bold tracking-tight ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                Certificados de cursos
              </h2>

              <span className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {totalCursosCount} {totalCursosCount === 1 ? 'certificado' : 'certificados'}
              </span>
            </div>

            {/* Grid unificado de Cursos y Talleres sin división ni docentes */}
            {certificadosCursos.length === 0 ? (
              <div className={`text-center py-10 px-6 rounded-2xl border ${
                esOscuro ? 'bg-slate-900/60 border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
              }`}>
                <BookOpen className="size-10 mx-auto text-emerald-400 mb-3 opacity-60" />
                <p className={`text-sm font-bold text-balance ${esOscuro ? 'text-slate-200' : 'text-slate-800'}`}>
                  Aún no tienes certificados de cursos o talleres habilitados
                </p>
                <p className="text-xs mt-1 max-w-md mx-auto text-balance">
                  Completa y aprueba tus cursos o talleres para habilitar automáticamente su certificado oficial.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
                {certificadosCursos.map((curso) => {
                  const modeloCurso = resolverModeloParaCertificado({
                    tipo: curso.tipo,
                    titulo: curso.titulo,
                    codigo: curso.codigo,
                    horas: curso.horas,
                    modelo_id: curso.modelo_id,
                  });
                  const abrirPreviewCurso = () =>
                    abrirVistaPrevia({
                      titulo: curso.titulo,
                      subtitulo: curso.titulo,
                      fecha: curso.fecha,
                      horas: curso.horas,
                      codigo: curso.codigo,
                      modelo_id: curso.modelo_id,
                      nota: curso.nota,
                      tipo: curso.tipo as any,
                    });

                  const filasCurso = obtenerMetadatosTarjeta({
                    modelo: modeloCurso,
                    horas: curso.horas,
                    fecha: curso.fecha,
                    codigo: curso.codigo,
                    esDiploma: false,
                  });

                  return (
                    <div
                      key={curso.id}
                      className={`rounded-2xl overflow-hidden border flex flex-col justify-between transition-all ${
                        esOscuro ? 'bg-slate-900/80 border-slate-800 hover:border-indigo-500/40' : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                      }`}
                    >
                      <CertificadoMiniatura
                        tipo={curso.tipo === 'Taller' ? 'TALLER' : 'CURSO'}
                        orientacion={modeloCurso.orientacion}
                        estudiante={nombreEstudianteCompleto || 'ESTUDIANTE EDUMIN'}
                        tipoDocumento={perfilEstudiante?.tipo_documento || undefined}
                        numeroDocumento={(perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim() || undefined}
                        programa={curso.titulo}
                        horas={curso.horas}
                        fecha={curso.fecha}
                        codigo={curso.codigo}
                        imagenFondoUrl={modeloCurso.imagenFondoUrl}
                        diseno={modeloCurso.disenoCoordenadas}
                        incluyeQr={modeloCurso.incluyeQr !== false}
                        onPreview={abrirPreviewCurso}
                        esOscuro={esOscuro}
                      />

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow-xs">
                              <CheckCircle2 className="size-3 shrink-0" /> Habilitado
                            </span>
                            {formatearNotaCertificado(curso.nota) && (
                              <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold px-2 py-0.5 rounded-lg text-[11px] tabular-nums shrink-0">
                                Nota: {formatearNotaCertificado(curso.nota)}
                              </span>
                            )}
                          </div>
                          <h3 title={curso.titulo} className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                            {curso.titulo}
                          </h3>

                          {/* Metadatos dinámicos del certificado (Duración, Créditos, Emisión, Código) */}
                          <div className={`text-[11px] space-y-1 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                            {filasCurso.map((fila) => (
                              <div key={fila.label} className="grid grid-cols-[78px_minmax(0,1fr)] gap-x-2 items-baseline">
                                <span className={`font-bold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>{fila.label}:</span>
                                <span className={fila.mono ? 'tabular-nums truncate' : 'truncate'}>{fila.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            onClick={abrirPreviewCurso}
                            className={`px-3 py-2.5 rounded-xl text-xs transition-colors border cursor-pointer flex items-center justify-center ${
                              esOscuro
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                            title="Vista Previa"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            disabled={descargandoCertificado === curso.codigo}
                            onClick={() => descargarCertificadoDirecto({
                              tipo: curso.tipo,
                              titulo: curso.titulo,
                              horas: curso.horas,
                              fecha: curso.fecha,
                              codigo: curso.codigo,
                              modelo_id: curso.modelo_id
                            })}
                            className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                          >
                            {descargandoCertificado === curso.codigo ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Descargando…</> : <><Download className="w-3.5 h-3.5" /> Descargar</>}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==========================================
            SECCIÓN 4: CERTIFICADOS ADICIONALES
           ========================================== */}
        {(tabActiva === 'CONVENIOS' || (tabActiva === 'TODOS' && totalCertificadosAdicionales > 0)) && (
          <div className="space-y-5">
            <div className="pb-3 pt-1 px-1 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 select-none">
              <h2 className={`text-lg sm:text-xl font-bold tracking-tight ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                Certificados adicionales
              </h2>

              <span className="text-xs sm:text-sm font-bold text-cyan-600 dark:text-cyan-400">
                {totalCertificadosAdicionales} {totalCertificadosAdicionales === 1 ? 'certificación adicional' : 'certificaciones adicionales'}
              </span>
            </div>

            {totalCertificadosAdicionales === 0 ? (
              <div className={`rounded-3xl p-8 text-center border shadow-sm ${esOscuro ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                <div className="size-16 mx-auto rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-500 grid place-items-center mb-4">
                  <Globe className="size-8" />
                </div>
                <h3 className={`text-xl font-bold text-balance ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                  Aún no cuentas con certificados adicionales habilitados
                </h3>
                <p className={`mt-2 max-w-md mx-auto text-sm text-balance ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                  Los convenios y certificaciones adicionales se muestran aquí cuando cuentas con un paquete activo que los incluya.
                </p>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              
              {/* Tarjetas CIP y MIAMI acumuladas por cada crédito / diplomado */}
              {slotsCertificadosAdicionales.map((slot, slotIdx) => {
                const dipSlot = slot.dip;
                const diplomadosDelSlot: any[] = Array.isArray(slot.diplomadosDelSlot) && slot.diplomadosDelSlot.length > 0
                  ? slot.diplomadosDelSlot
                  : (dipSlot ? [dipSlot] : []);
                // Regla CIP y MIAMI:
                // 1. Sin ningún diplomado aprobado -> En progreso
                // 2. Al menos 1 diplomado aprobado + deuda en pagaré -> Bloqueado por deuda
                // 3. Al menos 1 diplomado aprobado + pagaré pagado al 100% -> Por solicitar (mostrando todos los aprobados en paquetes renovables)
                const diplomadosAprobadosSlot = diplomadosDelSlot.filter((d: any) => d.aprobadoAcademico || d.completado);
                const credSlot = slot.cred;
                const pagareSlotPagado =
                  reglasCertificados.sinRestriccionPago ||
                  (credSlot
                    ? (Number(credSlot.total_deuda || 0) <= 0 &&
                        !(Array.isArray(credSlot.cuotas) && credSlot.cuotas.some((c: string) => c !== 'no corresponde' && Number(c) === 0)))
                    : estaDiplomadoPagadoEnCreditos(dipSlot?.titulo));
                const tieneAprobadoSlot = diplomadosAprobadosSlot.length > 0;
                const dipSlotElegible = tieneAprobadoSlot && pagareSlotPagado;
                const dipBloqueadoPorCuotaSlot = tieneAprobadoSlot && !pagareSlotPagado;
                const dipEnProgresoSlot = !tieneAprobadoSlot;
                const diplomadosElegiblesSlot = dipSlotElegible ? diplomadosAprobadosSlot : [];
                const tituloDipSlot = diplomadosAprobadosSlot[0]?.titulo || dipSlot?.titulo || diplomadosProgreso[0]?.titulo || 'DIPLOMADO';

                const buscarCertPorTipoYDiplomado = (tipoBuscado: 'CIP' | 'MIAMI') => {
                  const delTipo = certificadosEmitidosDb.filter((c: any) => String(c.tipo || '').toUpperCase() === tipoBuscado);
                  const porPrograma = delTipo.find((c: any) =>
                    c.programa_titulo && diplomadosDelSlot.some((d: any) => sonProgramasEquivalentes(c.programa_titulo, d.titulo))
                  );
                  if (porPrograma) return porPrograma;
                  if (slotsCertificadosAdicionales.length === 1) return delTipo[0] || null;
                  return null;
                };

                const certCipDb = buscarCertPorTipoYDiplomado('CIP');
                const cipPendiente = Boolean(certCipDb && certCipDb.plantilla_snapshot?.estado_tramite === 'PENDIENTE');
                const cipEmitido = Boolean(certCipDb && certCipDb.plantilla_snapshot?.estado_tramite !== 'PENDIENTE');
                const cipPdfUrl = certCipDb?.plantilla_snapshot?.archivo_pdf_url || null;
                const modeloCip = resolverModeloParaCertificado({
                  tipo: 'CIP',
                  titulo: certCipDb?.programa_titulo || tituloDipSlot,
                  codigo: certCipDb?.codigo_verificacion,
                  horas: certCipDb?.horas_lectivas,
                  modelo_id: certCipDb?.plantilla_snapshot?.modelo_id
                });

                const certMiamiDb = buscarCertPorTipoYDiplomado('MIAMI');
                const miamiPendiente = Boolean(certMiamiDb && certMiamiDb.plantilla_snapshot?.estado_tramite === 'PENDIENTE');
                const miamiEmitido = Boolean(certMiamiDb && certMiamiDb.plantilla_snapshot?.estado_tramite !== 'PENDIENTE');
                const miamiPdfUrl = certMiamiDb?.plantilla_snapshot?.archivo_pdf_url || null;
                const miamiModulosEn: string[] = Array.isArray(certMiamiDb?.plantilla_snapshot?.modulos_en)
                  ? certMiamiDb.plantilla_snapshot.modulos_en
                  : (certMiamiDb?.modulo_titulo ? [certMiamiDb.modulo_titulo] : []);
                const modeloMiami = resolverModeloParaCertificado({
                  tipo: 'MIAMI',
                  titulo: certMiamiDb?.programa_titulo || tituloDipSlot,
                  codigo: certMiamiDb?.codigo_verificacion,
                  horas: certMiamiDb?.horas_lectivas,
                  modelo_id: certMiamiDb?.plantilla_snapshot?.modelo_id
                });

                const waCipUrl = `https://wa.me/51980694497?text=${encodeURIComponent(`Hola, deseo información de costos para adquirir el Certificado CIP del diplomado: ${limpiarTituloDiplomado(tituloDipSlot)}.`)}`;
                const waMiamiUrl = `https://wa.me/51980694497?text=${encodeURIComponent(`Hola, deseo información de costos para adquirir la Certificación Internacional (Miami) del diplomado: ${limpiarTituloDiplomado(tituloDipSlot)}.`)}`;
                const waCuotaSlotUrl = `https://wa.me/51980694497?text=${encodeURIComponent(`Hola EDUMIN, deseo orientación para regularizar mis cuotas de ${limpiarTituloDiplomado(tituloDipSlot)} y habilitar mi certificación.`)}`;

                const cipPorSolicitar = !cipEmitido && !cipPendiente && Boolean(slot.incluidoCip) && !dipEnProgresoSlot && !dipBloqueadoPorCuotaSlot;
                const overlayKeyCip = `cip-${dipSlot?.id || slotIdx}`;
                const overlayMsgCip = cipPendiente
                  ? 'Tu solicitud fue recibida correctamente y se encuentra en validación académica para su emisión.'
                  : !slot.incluidoCip
                    ? 'Esta certificación no está incluida en tu paquete, pero puedes adquirirla como opción adicional.'
                    : dipEnProgresoSlot
                      ? 'Aprueba todos los módulos y evaluaciones del diplomado para poder solicitar esta certificación.'
                      : dipBloqueadoPorCuotaSlot
                        ? 'Este certificado se habilitará automáticamente en tu perfil cuando completes el pago de tus cuotas.'
                        : undefined;

                const miamiPorSolicitar = !miamiEmitido && !miamiPendiente && Boolean(slot.incluidoMiami) && !dipEnProgresoSlot && !dipBloqueadoPorCuotaSlot;
                const overlayKeyMiami = `miami-${dipSlot?.id || slotIdx}`;
                const overlayMsgMiami = miamiPendiente
                  ? 'Tu solicitud fue recibida correctamente y se encuentra en validación académica para su emisión.'
                  : !slot.incluidoMiami
                    ? 'Esta certificación no está incluida en tu paquete, pero puedes adquirirla como opción adicional.'
                    : dipEnProgresoSlot
                      ? 'Aprueba todos los módulos y evaluaciones del diplomado para poder solicitar esta certificación.'
                      : dipBloqueadoPorCuotaSlot
                        ? 'Este certificado se habilitará automáticamente en tu perfil cuando completes el pago de tus cuotas.'
                        : undefined;

                return (
                <Fragment key={`slot-${dipSlot?.id || slotIdx}`}>
                {/* Tarjeta CIP */}
                <div
                  className={`rounded-2xl overflow-hidden border flex flex-col justify-between transition-all ${
                    esOscuro
                      ? 'bg-slate-900/80 border-slate-800 hover:border-indigo-500/40'
                      : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                  }`}
                >
                  <CertificadoMiniatura
                    tipo="CIP"
                    orientacion={modeloCip.orientacion || 'horizontal'}
                    estudiante={cipEmitido ? (modeloCip.estudiante_nombre || nombreEstudianteCompleto || 'ESTUDIANTE EDUMIN') : ''}
                    programa={cipEmitido ? (certCipDb.programa_titulo || diplomadosProgreso[0]?.titulo || 'DIPLOMADO') : tituloDipSlot}
                    horas={cipEmitido ? (certCipDb.horas_lectivas || '325 horas académicas') : ''}
                    fecha={cipEmitido ? certCipDb.fecha_emision : ''}
                    fechaInicio={cipEmitido ? certCipDb.plantilla_snapshot?.fechaInicio : undefined}
                    fechaFin={cipEmitido ? certCipDb.plantilla_snapshot?.fechaFin : undefined}
                    codigo={cipEmitido ? (certCipDb.codigo_verificacion || 'EDUMIN') : ''}
                    imagenFondoUrl={modeloCip.imagenFondoUrl}
                    diseno={modeloCip.disenoCoordenadas}
                    incluyeQr={cipEmitido && !cipPdfUrl ? modeloCip.incluyeQr !== false : false}
                    difuminado={!cipEmitido}
                    overlayVisible={!cipEmitido && !cipPorSolicitar && tarjetaOverlayId === overlayKeyCip}
                    overlayMensaje={!cipEmitido && !cipPorSolicitar ? overlayMsgCip : undefined}
                    onOverlayAutoHide={() => setTarjetaOverlayId(prev => prev === overlayKeyCip ? null : prev)}
                    onOverlayToggle={!cipEmitido && !cipPorSolicitar ? () => setTarjetaOverlayId(prev => prev === overlayKeyCip ? null : overlayKeyCip) : undefined}
                    onAction={cipPorSolicitar ? () => abrirModal('CIP', tituloDipSlot, diplomadosElegiblesSlot, Boolean(slot.esRenovable)) : undefined}
                    actionTitle={cipPorSolicitar ? 'Solicitar certificación CIP' : undefined}
                    onPreview={cipEmitido && !cipPdfUrl ? () => abrirVistaPrevia({
                      titulo: certCipDb.programa_titulo || 'Certificación CIP',
                      subtitulo: 'Colegio de Ingenieros del Perú (CIP)',
                      fecha: certCipDb.fecha_emision || new Date().toISOString().split('T')[0],
                      fechaInicio: certCipDb.plantilla_snapshot?.fechaInicio,
                      fechaFin: certCipDb.plantilla_snapshot?.fechaFin,
                      codigo: certCipDb.codigo_verificacion,
                      horas: certCipDb.horas_lectivas,
                      modelo_id: modeloCip.modelo_id,
                      tipo: 'CIP'
                    }) : undefined}
                    esOscuro={esOscuro}
                  />

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        {cipEmitido ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow-xs">
                            <CheckCircle2 className="size-3" /> Habilitado
                          </span>
                        ) : cipPendiente ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-600 text-white shadow-xs">
                            <Clock className="size-3" /> En trámite
                          </span>
                        ) : !slot.incluidoCip ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-600 text-white shadow-xs">
                            <Award className="size-3" /> Adicional
                          </span>
                        ) : dipEnProgresoSlot ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-600 text-white shadow-xs">
                            <Clock className="size-3" /> En progreso
                          </span>
                        ) : dipBloqueadoPorCuotaSlot ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-600 text-white shadow-xs">
                            <Lock className="size-3" /> Bloqueado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-600 text-white shadow-xs">
                            <Clock className="size-3" /> Por solicitar
                          </span>
                        )}
                        {cipEmitido && formatearNotaCertificado(certCipDb?.nota_final ?? dipSlot?.promedio) && (
                          <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold px-2 py-0.5 rounded-lg text-[11px] tabular-nums shrink-0">
                            Nota: {formatearNotaCertificado(certCipDb?.nota_final ?? dipSlot?.promedio)}
                          </span>
                        )}
                      </div>
                      <h3 className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                        Colegio de Ingenieros del Perú (CIP)
                      </h3>
                      {cipEmitido ? (
                        <div className={`text-[11px] space-y-1 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                          <div className="grid grid-cols-[78px_minmax(0,1fr)] gap-x-2 items-baseline">
                            <span className={`font-bold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>Diplomado:</span>
                            <span className="line-clamp-2">{limpiarTituloDiplomado(certCipDb.programa_titulo || tituloDipSlot)}</span>
                          </div>
                          {obtenerMetadatosTarjeta({
                            modelo: modeloCip || undefined,
                            horas: certCipDb.horas_lectivas || '325 horas académicas',
                            fecha: certCipDb.fecha_emision || '',
                            codigo: certCipDb.codigo_verificacion || '',
                          }).map((fila) => (
                            <div key={fila.label} className="grid grid-cols-[78px_minmax(0,1fr)] gap-x-2 items-baseline">
                              <span className={`font-bold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>{fila.label}:</span>
                              <span className={fila.mono ? 'tabular-nums truncate' : 'truncate'}>{fila.value}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className={`text-xs leading-relaxed ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                          Acreditación respaldada institucionalmente por el CIP para validar tus horas lectivas y tu especialización profesional.
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {cipEmitido ? (
                        <>
                          {!cipPdfUrl && (
                            <button
                              onClick={() => abrirVistaPrevia({
                                titulo: certCipDb.programa_titulo || 'Certificación CIP',
                                subtitulo: 'Colegio de Ingenieros del Perú (CIP)',
                                fecha: certCipDb.fecha_emision || new Date().toISOString().split('T')[0],
                                codigo: certCipDb.codigo_verificacion,
                                horas: certCipDb.horas_lectivas,
                                modelo_id: modeloCip.modelo_id,
                                tipo: 'CIP'
                              })}
                              className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-colors border cursor-pointer flex items-center justify-center ${
                                esOscuro
                                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                  : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                              }`}
                              title="Vista previa"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          {cipPdfUrl ? (
                            <a
                              href={cipPdfUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              download
                              className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" /> Descargar
                            </a>
                          ) : (
                            <button
                              onClick={async () => {
                                try {
                                  const docDni = (perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim();
                                  const sufijoDoc = docDni ? `_${docDni}` : '';
                                  const cod = certCipDb.codigo_verificacion || 'EDUMIN';
                                  await descargarCertificadoA4Pdf({
                                    tipo: 'CIP',
                                    estudiante: nombreEstudianteCompleto || modeloCip?.estudiante_nombre || 'ESTUDIANTE EDUMIN',
                                    programa: certCipDb.programa_titulo || 'DIPLOMADO',
                                    horas: certCipDb.horas_lectivas || '325 horas académicas',
                                    fecha: certCipDb.fecha_emision,
                                    fechaInicio: certCipDb.plantilla_snapshot?.fechaInicio,
                                    fechaFin: certCipDb.plantilla_snapshot?.fechaFin,
                                    codigo: cod,
                                    dni: docDni,
                                    orientacion: modeloCip?.orientacion || 'horizontal',
                                    imagenFondoUrl: modeloCip?.imagenFondoUrl,
                                    diseno: modeloCip?.disenoCoordenadas,
                                    incluyeQr: modeloCip?.incluyeQr !== false
                                  }, `Certificado_CIP_${cod}${sufijoDoc}.pdf`);
                                } catch (e) {
                                  console.error(e);
                                  alert('Error al descargar el certificado CIP.');
                                }
                              }}
                              className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" /> Descargar
                            </button>
                          )}
                        </>
                      ) : cipPendiente ? (
                        <button
                          disabled
                          className={`w-full font-bold py-2.5 rounded-xl border flex items-center justify-center gap-2 text-xs cursor-not-allowed ${
                            esOscuro ? 'bg-slate-800 text-slate-400 border-slate-700' : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          <FileSearch className="w-4 h-4" /> Solicitud en revisión
                        </button>
                      ) : !slot.incluidoCip ? (
                        <a
                          href={waCipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full bg-slate-600 hover:bg-slate-700 text-white font-bold py-2.5 px-3.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <span>Adquirir certificación</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      ) : dipEnProgresoSlot ? (
                        <Link
                          href="/dashboard/diplomados"
                          className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <span>Ir a mis diplomados</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      ) : dipBloqueadoPorCuotaSlot ? (
                        <a
                          href={waCuotaSlotUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <span>Pagar cuota</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <button
                          onClick={() => abrirModal('CIP', tituloDipSlot, diplomadosElegiblesSlot, Boolean(slot.esRenovable))}
                          className="w-full font-bold py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 text-xs bg-sky-600 hover:bg-sky-700 text-white shadow-sm cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Solicitar certificación CIP</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Tarjeta MIAMI */}
                <div
                  className={`rounded-2xl overflow-hidden border flex flex-col justify-between transition-all ${
                    esOscuro
                      ? 'bg-slate-900/80 border-slate-800 hover:border-indigo-500/40'
                      : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                  }`}
                >
                  <CertificadoMiniatura
                    tipo="MIAMI"
                    orientacion={modeloMiami.orientacion || 'horizontal'}
                    estudiante={miamiEmitido ? (modeloMiami.estudiante_nombre || nombreEstudianteCompleto || 'ESTUDIANTE EDUMIN') : ''}
                    programa={miamiEmitido ? (certMiamiDb.programa_titulo || diplomadosProgreso[0]?.titulo || 'DIPLOMADO') : tituloDipSlot}
                    modulo={miamiEmitido ? (miamiModulosEn[0] || certMiamiDb.modulo_titulo || undefined) : undefined}
                    horas={miamiEmitido ? (certMiamiDb.horas_lectivas || '108 horas académicas') : ''}
                    fecha={miamiEmitido ? certMiamiDb.fecha_emision : ''}
                    codigo={miamiEmitido ? (certMiamiDb.codigo_verificacion || 'EDUMIN') : ''}
                    imagenFondoUrl={modeloMiami.imagenFondoUrl}
                    diseno={modeloMiami.disenoCoordenadas}
                    incluyeQr={miamiEmitido && !miamiPdfUrl ? modeloMiami.incluyeQr !== false : false}
                    difuminado={!miamiEmitido}
                    overlayVisible={!miamiEmitido && !miamiPorSolicitar && tarjetaOverlayId === overlayKeyMiami}
                    overlayMensaje={!miamiEmitido && !miamiPorSolicitar ? overlayMsgMiami : undefined}
                    onOverlayAutoHide={() => setTarjetaOverlayId(prev => prev === overlayKeyMiami ? null : prev)}
                    onOverlayToggle={!miamiEmitido && !miamiPorSolicitar ? () => setTarjetaOverlayId(prev => prev === overlayKeyMiami ? null : overlayKeyMiami) : undefined}
                    onAction={miamiPorSolicitar ? () => abrirModal('MIAMI', tituloDipSlot, diplomadosElegiblesSlot, Boolean(slot.esRenovable)) : undefined}
                    actionTitle={miamiPorSolicitar ? 'Solicitar certificación internacional' : undefined}
                    onPreview={miamiEmitido && !miamiPdfUrl ? () => abrirVistaPrevia({
                      titulo: certMiamiDb.programa_titulo || 'Certificación MIAMI',
                      subtitulo: miamiModulosEn[0] || 'San Ignacio University (Miami, Florida)',
                      fecha: certMiamiDb.fecha_emision || new Date().toISOString().split('T')[0],
                      codigo: certMiamiDb.codigo_verificacion,
                      horas: certMiamiDb.horas_lectivas,
                      modelo_id: modeloMiami.modelo_id,
                      modulosEn: miamiModulosEn,
                      tipo: 'MIAMI'
                    }) : undefined}
                    esOscuro={esOscuro}
                  />

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        {miamiEmitido ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow-xs">
                            <CheckCircle2 className="size-3" /> Habilitado
                          </span>
                        ) : miamiPendiente ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-600 text-white shadow-xs">
                            <Clock className="size-3" /> En trámite
                          </span>
                        ) : !slot.incluidoMiami ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-600 text-white shadow-xs">
                            <Award className="size-3" /> Adicional
                          </span>
                        ) : dipEnProgresoSlot ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-600 text-white shadow-xs">
                            <Clock className="size-3" /> En progreso
                          </span>
                        ) : dipBloqueadoPorCuotaSlot ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-600 text-white shadow-xs">
                            <Lock className="size-3" /> Bloqueado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-600 text-white shadow-xs">
                            <Clock className="size-3" /> Por solicitar
                          </span>
                        )}
                        {miamiEmitido && formatearNotaCertificado(certMiamiDb?.nota_final ?? dipSlot?.promedio) && (
                          <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold px-2 py-0.5 rounded-lg text-[11px] tabular-nums shrink-0">
                            Nota: {formatearNotaCertificado(certMiamiDb?.nota_final ?? dipSlot?.promedio)}
                          </span>
                        )}
                      </div>
                      <h3 className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                        San Ignacio University (Miami, Florida)
                      </h3>

                      {miamiEmitido ? (
                        <div className={`text-[11px] space-y-1 ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>
                          <div className="grid grid-cols-[78px_minmax(0,1fr)] gap-x-2 items-baseline">
                            <span className={`font-bold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>Diplomado:</span>
                            <span className="line-clamp-2">{limpiarTituloDiplomado(certMiamiDb.programa_titulo || tituloDipSlot)}</span>
                          </div>
                          {obtenerMetadatosTarjeta({
                            modelo: modeloMiami || undefined,
                            horas: certMiamiDb.horas_lectivas || '325 horas académicas',
                            fecha: certMiamiDb.fecha_emision || '',
                            codigo: certMiamiDb.codigo_verificacion || '',
                            esDiploma: true,
                          }).map((fila) => (
                            <div key={fila.label} className="grid grid-cols-[78px_minmax(0,1fr)] gap-x-2 items-baseline">
                              <span className={`font-bold ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>{fila.label}:</span>
                              <span className={fila.mono ? 'tabular-nums truncate' : 'truncate'}>{fila.value}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className={`text-xs leading-relaxed ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                          Certificación académica internacional expedida desde EE. UU. con validez global en tu programa de alta especialización.
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {miamiEmitido ? (
                        <>
                          {!miamiPdfUrl && (
                            <button
                              onClick={() => abrirVistaPrevia({
                                titulo: certMiamiDb.programa_titulo || 'Certificación MIAMI',
                                subtitulo: miamiModulosEn[0] || 'San Ignacio University (Miami, Florida)',
                                fecha: certMiamiDb.fecha_emision || new Date().toISOString().split('T')[0],
                                codigo: certMiamiDb.codigo_verificacion,
                                horas: certMiamiDb.horas_lectivas,
                                modelo_id: modeloMiami.modelo_id,
                                modulosEn: miamiModulosEn,
                                tipo: 'MIAMI'
                              })}
                              className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-colors border cursor-pointer flex items-center justify-center ${
                                esOscuro
                                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                  : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                              }`}
                              title="Vista previa"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          {miamiPdfUrl ? (
                            <a
                              href={miamiPdfUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              download
                              className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" /> Descargar
                            </a>
                          ) : (
                            <button
                              onClick={async () => {
                                try {
                                  const docDni = (perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim();
                                  const sufijoDoc = docDni ? `_${docDni}` : '';
                                  const cod = certMiamiDb.codigo_verificacion || 'EDUMIN';
                                  await descargarCertificadoA4Pdf({
                                    tipo: 'MIAMI',
                                    estudiante: nombreEstudianteCompleto || modeloMiami?.estudiante_nombre || 'ESTUDIANTE EDUMIN',
                                    programa: certMiamiDb.programa_titulo || 'DIPLOMADO',
                                    modulo: miamiModulosEn[0] || certMiamiDb.modulo_titulo || undefined,
                                    modulosEn: miamiModulosEn,
                                    horas: certMiamiDb.horas_lectivas || '325 horas académicas',
                                    fecha: certMiamiDb.fecha_emision,
                                    codigo: cod,
                                    dni: docDni,
                                    orientacion: modeloMiami?.orientacion || 'horizontal',
                                    imagenFondoUrl: modeloMiami?.imagenFondoUrl,
                                    diseno: modeloMiami?.disenoCoordenadas,
                                    incluyeQr: modeloMiami?.incluyeQr !== false
                                  }, `Certificado_MIAMI_${cod}${sufijoDoc}.pdf`);
                                } catch (e) {
                                  console.error(e);
                                  alert('Error al descargar el certificado MIAMI.');
                                }
                              }}
                              className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" /> Descargar
                            </button>
                          )}
                        </>
                      ) : miamiPendiente ? (
                        <button
                          disabled
                          className={`w-full font-bold py-2.5 rounded-xl border flex items-center justify-center gap-2 text-xs cursor-not-allowed ${
                            esOscuro ? 'bg-slate-800 text-slate-400 border-slate-700' : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          <FileSearch className="w-4 h-4" /> Solicitud en revisión
                        </button>
                      ) : !slot.incluidoMiami ? (
                        <a
                          href={waMiamiUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full bg-slate-600 hover:bg-slate-700 text-white font-bold py-2.5 px-3.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <span>Adquirir certificación</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      ) : dipEnProgresoSlot ? (
                        <Link
                          href="/dashboard/diplomados"
                          className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <span>Ir a mis diplomados</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      ) : dipBloqueadoPorCuotaSlot ? (
                        <a
                          href={waCuotaSlotUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <span>Pagar cuota</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <button
                          onClick={() => abrirModal('MIAMI', tituloDipSlot, diplomadosElegiblesSlot, Boolean(slot.esRenovable))}
                          className="w-full bg-sky-600 hover:bg-sky-700 text-white font-bold py-2.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Solicitar certificación internacional</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Tarjeta extra Adicional CIP si el paquete es de diplomados renovables y ya tiene su CIP incluido habilitado */}
                {slot.esRenovable && slot.incluidoCip && cipEmitido && (() => {
                  const overlayKeyCipExtra = `cip-extra-${dipSlot?.id || slotIdx}`;
                  return (
                    <div
                      className={`rounded-2xl overflow-hidden border flex flex-col justify-between transition-all ${
                        esOscuro
                          ? 'bg-slate-900/80 border-slate-800 hover:border-indigo-500/40'
                          : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                      }`}
                    >
                      <CertificadoMiniatura
                        tipo="CIP"
                        orientacion={modeloCip.orientacion || 'horizontal'}
                        estudiante=""
                        programa={tituloDipSlot}
                        horas=""
                        fecha=""
                        codigo=""
                        imagenFondoUrl={modeloCip.imagenFondoUrl}
                        diseno={modeloCip.disenoCoordenadas}
                        incluyeQr={false}
                        difuminado={true}
                        overlayVisible={tarjetaOverlayId === overlayKeyCipExtra}
                        overlayMensaje="Ya utilizaste el beneficio CIP de tu paquete, pero puedes adquirir una nueva certificación aparte."
                        onOverlayAutoHide={() => setTarjetaOverlayId(prev => prev === overlayKeyCipExtra ? null : prev)}
                        onOverlayToggle={() => setTarjetaOverlayId(prev => prev === overlayKeyCipExtra ? null : overlayKeyCipExtra)}
                        esOscuro={esOscuro}
                      />
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-600 text-white shadow-xs">
                              <Award className="size-3" /> Adicional
                            </span>
                          </div>
                          <h3 className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                            Colegio de Ingenieros del Perú (CIP)
                          </h3>
                          <p className={`text-xs leading-relaxed ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                            Acreditación respaldada institucionalmente por el CIP para validar tus horas lectivas y tu especialización profesional.
                          </p>
                        </div>
                        <a
                          href={waCipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full bg-slate-600 hover:bg-slate-700 text-white font-bold py-2.5 px-3.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <span>Adquirir certificación</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                })()}

                {/* Tarjeta extra Adicional MIAMI si el paquete es de diplomados renovables y ya tiene su MIAMI incluido habilitado */}
                {slot.esRenovable && slot.incluidoMiami && miamiEmitido && (() => {
                  const overlayKeyMiamiExtra = `miami-extra-${dipSlot?.id || slotIdx}`;
                  return (
                    <div
                      className={`rounded-2xl overflow-hidden border flex flex-col justify-between transition-all ${
                        esOscuro
                          ? 'bg-slate-900/80 border-slate-800 hover:border-indigo-500/40'
                          : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                      }`}
                    >
                      <CertificadoMiniatura
                        tipo="MIAMI"
                        orientacion={modeloMiami.orientacion || 'horizontal'}
                        estudiante=""
                        programa={tituloDipSlot}
                        horas=""
                        fecha=""
                        codigo=""
                        imagenFondoUrl={modeloMiami.imagenFondoUrl}
                        diseno={modeloMiami.disenoCoordenadas}
                        incluyeQr={false}
                        difuminado={true}
                        overlayVisible={tarjetaOverlayId === overlayKeyMiamiExtra}
                        overlayMensaje="Ya utilizaste el beneficio internacional de tu paquete, pero puedes adquirir otro de forma aparte."
                        onOverlayAutoHide={() => setTarjetaOverlayId(prev => prev === overlayKeyMiamiExtra ? null : prev)}
                        onOverlayToggle={() => setTarjetaOverlayId(prev => prev === overlayKeyMiamiExtra ? null : overlayKeyMiamiExtra)}
                        esOscuro={esOscuro}
                      />
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-600 text-white shadow-xs">
                              <Award className="size-3" /> Adicional
                            </span>
                          </div>
                          <h3 className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                            San Ignacio University (Miami, Florida)
                          </h3>
                          <p className={`text-xs leading-relaxed ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                            Certificación académica internacional expedida desde EE. UU. con validez global en tu programa de alta especialización.
                          </p>
                        </div>
                        <a
                          href={waMiamiUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full bg-slate-600 hover:bg-slate-700 text-white font-bold py-2.5 px-3.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                        >
                          <span>Adquirir certificación</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                })()}
                </Fragment>
                );
              })}

              {/* Tarjeta DreamBuilder (solo visible si el paquete del estudiante la incluye) */}
              {incluyeDreambuilderEstudiante && (
                <div
                  className={`rounded-2xl overflow-hidden border flex flex-col justify-between transition-all ${
                    esOscuro
                      ? 'bg-slate-900/80 border-slate-800 hover:border-indigo-500/40'
                      : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                  }`}
                >
                  {/* Miniatura A4 horizontal del portal DreamBuilder sobre fondo neutro uniforme */}
                  <a
                    href={dreambuilderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`relative w-full h-48 sm:h-52 border-b flex items-center justify-center p-3 overflow-hidden transition-colors cursor-pointer ${
                      esOscuro ? 'bg-slate-950/75 border-slate-800/90' : 'bg-slate-100/85 border-slate-200/80'
                    }`}
                    title="Ingresar al portal DreamBuilder"
                  >
                    <div className="relative h-full aspect-[297/210] max-w-full bg-white rounded-md shadow-md border border-slate-200/70 overflow-hidden">
                      {!dreambuilderCargada && (
                        <div className="absolute inset-0 z-20 bg-slate-100 dark:bg-slate-900 flex items-center justify-center pointer-events-none">
                          <div className="absolute inset-0 bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
                          <Loader2 className="relative z-10 w-6 h-6 animate-spin text-indigo-600 dark:text-indigo-400" />
                        </div>
                      )}
                      <img
                        src="/assets/dreambuilder/portada-a4.png"
                        alt="Portada oficial del Programa DreamBuilder"
                        onLoad={() => setDreambuilderCargada(true)}
                        onError={() => setDreambuilderCargada(true)}
                        className="h-full w-full object-cover object-top"
                      />
                    </div>
                  </a>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-600 text-white shadow-xs">
                          <Award className="size-3" /> Incluido
                        </span>
                      </div>
                      <h3 className={`text-sm font-bold uppercase leading-snug text-balance line-clamp-2 min-h-[2.45rem] ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                        Programa DreamBuilder
                      </h3>
                      <p className={`text-xs leading-relaxed ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                        Acreditación en gestión empresarial y emprendimiento internacional respaldada por Universidad de Arizona y Freeport-McMoRan.
                      </p>
                    </div>

                    <a
                      href={dreambuilderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full bg-sky-600 hover:bg-sky-700 text-white font-bold py-2.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 text-xs cursor-pointer"
                    >
                      <Rocket className="w-4 h-4" /> Ingresar al portal
                    </a>
                  </div>
                </div>
              )}

            </div>
            )}
          </div>
        )}

        {/* MODAL DE VISTA PREVIA DEL CERTIFICADO (SOLO DOCUMENTO A4 REAL + BARRA DE ACCIONES) */}
        {modalVistaPrevia?.abierto && (() => {
          const orientacionFinal = modeloActivo?.orientacion || (modalVistaPrevia.tipo === 'Curso' || modalVistaPrevia.tipo === 'Taller' ? 'vertical' : 'horizontal');
          const esVerticalModal = orientacionFinal === 'vertical';

          return (
            <div 
              onClick={(e) => {
                if (e.target === e.currentTarget) setModalVistaPrevia(null);
              }}
              className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-md animate-in fade-in overflow-y-auto"
            >
              <div 
                onClick={(e) => e.stopPropagation()}
                className={`rounded-3xl w-full ${
                  esVerticalModal ? 'max-w-[520px]' : 'max-w-[840px]'
                } p-4 sm:p-5 shadow-2xl relative border flex flex-col gap-3 my-auto ${
                  esOscuro ? 'bg-slate-900 text-white border-slate-800' : 'bg-white text-slate-900 border-slate-200'
                }`}
              >
                {/* BARRA SUPERIOR: Código + Botón Principal [Descargar PDF] en esquina superior + Cierre [✕] */}
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800/80 shrink-0 z-30">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-slate-700 dark:text-slate-300 font-mono tracking-wider">
                      {modalVistaPrevia.codigo || 'EDUMIN'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button 
                      disabled={descargandoCertificado === (modalVistaPrevia.codigo || 'EDUMIN')}
                      onClick={async () => {
                        const cod = modalVistaPrevia.codigo || 'EDUMIN';
                        if (!modeloActivo || modeloActivo.sinPlantilla || !modeloActivo.imagenFondoUrl || !modeloActivo.disenoCoordenadas) {
                          alert('Error: No existe una superplantilla configurada para este tipo de certificado. Comunícate con administración.');
                          return;
                        }
                        setDescargandoCertificado(cod);
                        try {
                          const docDni = (perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim();
                          const sufijoDoc = docDni ? `_${docDni}` : '';
                          await descargarCertificadoA4Pdf({
                            tipo: modalVistaPrevia.tipo === 'Diplomado' ? 'DIPLOMA' : (modalVistaPrevia.tipo === 'Modular' ? 'MODULAR' : (modalVistaPrevia.tipo === 'CIP' ? 'CIP' : (modalVistaPrevia.tipo === 'MIAMI' ? 'MIAMI' : (modalVistaPrevia.tipo === 'Taller' ? 'TALLER' : 'CURSO')))),
                            estudiante: nombreEstudianteCompleto || modeloActivo?.estudiante_nombre || 'ESTUDIANTE EDUMIN',
                            programa: modalVistaPrevia.tipo === 'Modular' ? (modalVistaPrevia.subtitulo || modalVistaPrevia.titulo) : (modeloActivo?.programa_titulo || modalVistaPrevia.titulo),
                            modulo: modalVistaPrevia.tipo === 'Modular' ? modalVistaPrevia.titulo : (modalVistaPrevia.tipo === 'MIAMI' ? (modalVistaPrevia.modulosEn?.[0] || modalVistaPrevia.subtitulo) : undefined),
                            modulosEn: modalVistaPrevia.modulosEn,
                            horas: modalVistaPrevia.horas || (modalVistaPrevia.tipo === 'Diplomado' ? '325 horas académicas y 13 créditos académicos' : (modalVistaPrevia.tipo === 'Modular' ? '108 horas académicas' : '24 horas académicas')),
                            fecha: modalVistaPrevia.fecha,
                            fechaInicio: modalVistaPrevia.fechaInicio,
                            fechaFin: modalVistaPrevia.fechaFin,
                            codigo: cod,
                            dni: docDni,
                            orientacion: orientacionFinal,
                            imagenFondoUrl: modeloActivo?.imagenFondoUrl,
                            diseno: modeloActivo?.disenoCoordenadas,
                            incluyeQr: modeloActivo?.incluyeQr !== false
                          }, `Certificado_${cod}${sufijoDoc}.pdf`);
                        } catch (e) {
                          console.error('Error al descargar certificado:', e);
                          alert('Error al descargar el certificado en PDF.');
                        } finally {
                          setDescargandoCertificado(null);
                        }
                      }}
                      className="min-w-[132px] bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-5 py-2 rounded-xl text-xs whitespace-nowrap transition flex items-center justify-center gap-2 shadow-md cursor-pointer"
                    >
                      {descargandoCertificado === (modalVistaPrevia.codigo || 'EDUMIN') ? (
                        <>
                          <Loader2 className="size-3.5 sm:size-4 shrink-0 animate-spin" />
                          <span>Descargando...</span>
                        </>
                      ) : (
                        <>
                          <Download className="size-3.5 sm:size-4 shrink-0" />
                          <span>Descargar</span>
                        </>
                      )}
                    </button>

                    <button 
                      onClick={() => setModalVistaPrevia(null)} 
                      className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                        esOscuro
                          ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                      title="Cerrar"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* CERTIFICADO A4 COMPLETO (SIN RECORTE NI SOLAPAMIENTO EN HORIZONTAL NI EN VERTICAL) */}
                <div className="w-full flex flex-col items-center p-3 sm:p-4 shrink max-h-[70vh] overflow-y-auto space-y-5">
                  {modalVistaPrevia.tipo === 'MIAMI' && Array.isArray(modalVistaPrevia.modulosEn) && modalVistaPrevia.modulosEn.length > 0 ? (
                    modalVistaPrevia.modulosEn.slice(0, 3).map((modEn: string, idxHoja: number) => (
                      <div key={idxHoja} className="w-full flex flex-col items-center">
                        <div
                          className="relative mx-auto flex items-center justify-center"
                          style={{
                            width: esVerticalModal
                              ? 'min(86vw, calc((76vh - 110px) * 210 / 297), 460px)'
                              : 'min(86vw, calc((76vh - 110px) * 297 / 210), 780px)',
                            aspectRatio: esVerticalModal ? '210 / 297' : '297 / 210'
                          }}
                        >
                          <AvanzaCertificateRenderer
                            tipo="MIAMI"
                            orientacion={orientacionFinal}
                            estudiante={nombreEstudianteCompleto || modeloActivo?.estudiante_nombre || 'ESTUDIANTE EDUMIN'}
                            tipoDocumento={perfilEstudiante?.tipo_documento || undefined}
                            numeroDocumento={(perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim() || undefined}
                            programa={modeloActivo?.programa_titulo || modalVistaPrevia.titulo}
                            modulo={modEn}
                            horas={modalVistaPrevia.horas || '325 horas académicas'}
                            fecha={modalVistaPrevia.fecha}
                            codigo={modalVistaPrevia.codigo}
                            imagenFondoUrl={modeloActivo?.imagenFondoUrl}
                            diseno={modeloActivo?.disenoCoordenadas}
                            incluyeQr={modeloActivo?.incluyeQr !== false}
                            className="!shadow-xl !rounded-lg"
                          />
                          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none shadow-md text-[11px] font-bold px-3 py-0.5 rounded-full bg-slate-900/80 text-white border border-white/15 backdrop-blur-xs">
                            Hoja {idxHoja + 1} de {Math.min(3, modalVistaPrevia.modulosEn!.length)}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div
                      className="mx-auto flex items-center justify-center"
                      style={{
                        width: esVerticalModal
                          ? 'min(86vw, calc((76vh - 110px) * 210 / 297), 460px)'
                          : 'min(86vw, calc((76vh - 110px) * 297 / 210), 780px)',
                        aspectRatio: esVerticalModal ? '210 / 297' : '297 / 210'
                      }}
                    >
                      <AvanzaCertificateRenderer
                        tipo={modalVistaPrevia.tipo === 'Diplomado' ? 'DIPLOMA' : (modalVistaPrevia.tipo === 'Modular' ? 'MODULAR' : (modalVistaPrevia.tipo === 'CIP' ? 'CIP' : (modalVistaPrevia.tipo === 'MIAMI' ? 'MIAMI' : (modalVistaPrevia.tipo === 'Taller' ? 'TALLER' : 'CURSO'))))}
                        orientacion={orientacionFinal}
                        estudiante={nombreEstudianteCompleto || modeloActivo?.estudiante_nombre || 'ESTUDIANTE EDUMIN'}
                        tipoDocumento={perfilEstudiante?.tipo_documento || undefined}
                        numeroDocumento={(perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '').trim() || undefined}
                        programa={modalVistaPrevia.tipo === 'Modular' ? (modalVistaPrevia.subtitulo || modalVistaPrevia.titulo) : (modeloActivo?.programa_titulo || modalVistaPrevia.titulo)}
                        modulo={modalVistaPrevia.tipo === 'Modular' ? modalVistaPrevia.titulo : (modalVistaPrevia.tipo === 'MIAMI' ? (modalVistaPrevia.modulosEn?.[0] || modalVistaPrevia.subtitulo) : undefined)}
                        horas={modalVistaPrevia.horas || (modalVistaPrevia.tipo === 'Diplomado' ? '325 horas académicas' : (modalVistaPrevia.tipo === 'Modular' ? '108 horas académicas' : '24 horas académicas'))}
                        fecha={modalVistaPrevia.fecha}
                        fechaInicio={modalVistaPrevia.fechaInicio}
                        fechaFin={modalVistaPrevia.fechaFin}
                        codigo={modalVistaPrevia.codigo}
                        imagenFondoUrl={modeloActivo?.imagenFondoUrl}
                        diseno={modeloActivo?.disenoCoordenadas}
                        incluyeQr={modeloActivo?.incluyeQr !== false}
                        className="!shadow-xl !rounded-lg"
                      />
                    </div>
                  )}
                </div>

                {/* BARRA INFERIOR: Única fila compartida con acciones secundarias (Añadir a LinkedIn + Copiar enlace) */}
                <div className="pt-1 shrink-0 z-20 grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                  <button
                    onClick={compartirLinkedIn}
                    className="w-full bg-[#0A66C2] hover:bg-[#084e96] text-white font-bold px-4 py-2 rounded-xl text-xs whitespace-nowrap transition flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Share2 className="size-4 shrink-0" />
                    <span>Añadir a LinkedIn</span>
                  </button>

                  <button
                    onClick={copiarLinkValidacion}
                    className={`w-full px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center justify-center gap-2 border cursor-pointer ${
                      copiadoLink 
                        ? (esOscuro ? 'bg-slate-700 text-slate-200 border-slate-700' : 'bg-slate-200 text-slate-800 border-slate-200')
                        : (esOscuro ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200')
                    }`}
                  >
                    {copiadoLink ? <Check className="size-4 shrink-0" /> : <Copy className="size-4 shrink-0" />}
                    <span>{copiadoLink ? 'Enlace copiado' : 'Copiar enlace de validación'}</span>
                  </button>
                </div>

              </div>
            </div>
          );
        })()}

        {/* MODAL DE VALIDACIÓN UNIFICADO (CIP / MIAMI) */}
        {modalAbierto && (
          <div 
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalAbierto(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in"
          >
            <div 
              onClick={(e) => e.stopPropagation()}
              className={`rounded-3xl w-full max-w-lg p-8 shadow-2xl relative border ${esOscuro ? 'bg-slate-900 text-white border-slate-800' : 'bg-white text-slate-900 border-slate-200'}`}
            >
              <button 
                onClick={() => setModalAbierto(false)} 
                aria-label="Cerrar modal"
                className="absolute right-6 top-6 text-slate-400 hover:text-slate-200 font-bold p-1 rounded-lg cursor-pointer"
              >
                <X className="size-5" />
              </button>

              {solicitudEnviada ? (
                <div className="text-center py-8">
                  <div className="mx-auto size-16 bg-emerald-500/10 text-emerald-400 rounded-full flex items-center justify-center mb-4 border border-emerald-500/20">
                    <CheckCircle2 className="size-8" />
                  </div>
                  <h3 className={`text-2xl font-bold mb-2 ${esOscuro ? 'text-white' : 'text-slate-900'}`}>Solicitud de {tipoCertificacion} enviada</h3>
                  <p className={`text-sm ${esOscuro ? 'text-slate-400' : 'text-slate-500'}`}>Tus datos de verificación han sido ingresados al sistema para su trámite institucional.</p>
                </div>
              ) : (() => {
                const tieneSolicitudRectificacionPendiente = perfilEstudiante?.solicitud_rectificacion?.estado === 'Pendiente';
                const tipoDocRaw = String(perfilEstudiante?.tipo_documento || 'DNI').toUpperCase();
                const tipoDocLabel = tipoDocRaw === 'CE' ? 'Carné de extranjería' : (tipoDocRaw === 'PASAPORTE' ? 'Pasaporte' : tipoDocRaw);
                const numDocVal = perfilEstudiante?.numero_documento || perfilEstudiante?.dni || '';
                const docIdentidadTexto = numDocVal ? `${tipoDocLabel} - ${numDocVal}` : 'No registrado';
                const boxClass = `w-full border rounded-xl px-4 py-2.5 text-sm font-medium cursor-default select-text min-h-[42px] flex items-center ${esOscuro ? 'bg-slate-950 border-slate-800 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'}`;

                return (
                <>
                  <div className="flex items-start gap-3.5 mb-4 pr-6">
                    <div className="size-11 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 grid place-items-center shrink-0">
                      <ShieldCheck className="size-5" />
                    </div>
                    <div className="space-y-0.5">
                      <h3 className={`text-lg sm:text-xl font-bold leading-snug ${esOscuro ? 'text-white' : 'text-slate-900'}`}>
                        {tipoCertificacion === 'CIP' ? 'Solicitar Certificado CIP' : 'Solicitar Triple Certificación Internacional'}
                      </h3>
                      <p className={`text-xs font-medium leading-relaxed ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                        Verifica tus datos antes de enviar la solicitud. Una vez emitida, no se podrán realizar cambios.
                      </p>
                    </div>
                  </div>

                  {tieneSolicitudRectificacionPendiente && (
                    <div className={`rounded-2xl p-3.5 mb-4 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${esOscuro ? 'bg-amber-950/40 border-amber-800/60 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="size-4 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          Tienes una <strong>solicitud de rectificación de datos pendiente</strong>. Espera a que administración la apruebe o rechace antes de solicitar tu certificado {tipoCertificacion}.
                        </span>
                      </div>
                      <Link
                        href="/dashboard/perfil"
                        className="font-bold underline underline-offset-2 text-amber-700 dark:text-amber-300 hover:opacity-80 whitespace-nowrap shrink-0"
                      >
                        Ver en Mi perfil
                      </Link>
                    </div>
                  )}

                  <form onSubmit={enviarSolicitud} className="space-y-4 mt-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={`block text-xs font-bold mb-1 ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>Nombres</label>
                        <div className={boxClass}>
                          <span className="truncate">{perfilEstudiante?.nombres || 'No registrado'}</span>
                        </div>
                      </div>
                      <div>
                        <label className={`block text-xs font-bold mb-1 ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>Apellidos</label>
                        <div className={boxClass}>
                          <span className="truncate">{perfilEstudiante?.apellidos || 'No registrado'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={`block text-xs font-bold mb-1 ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>Documento de identidad</label>
                        <div className={boxClass}>
                          <span className="truncate">{docIdentidadTexto}</span>
                        </div>
                      </div>
                      <div>
                        <label className={`block text-xs font-bold mb-1 ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>Número de celular</label>
                        <div className={boxClass}>
                          <span className="truncate">{perfilEstudiante?.telefono || 'No registrado'}</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>Correo electrónico</label>
                      <div className={boxClass}>
                        <span className="truncate">{perfilEstudiante?.email || 'No registrado'}</span>
                      </div>
                    </div>

                    {!tieneSolicitudRectificacionPendiente && (
                      <div className={`rounded-xl px-3.5 py-2.5 border text-xs flex flex-wrap items-center justify-between gap-2 ${esOscuro ? 'bg-indigo-950/30 border-indigo-800/50 text-indigo-200' : 'bg-indigo-50/70 border-indigo-200/70 text-indigo-900'}`}>
                        <span>¿Alguno de tus datos es incorrecto?</span>
                        <Link
                          href="/dashboard/perfil"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition shadow-sm whitespace-nowrap"
                        >
                          Solicitar rectificación en Mi perfil
                        </Link>
                      </div>
                    )}

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${esOscuro ? 'text-slate-300' : 'text-slate-700'}`}>Diplomado aplicado</label>
                      {modalEsRenovable && modalOpcionesDiplomado.length > 1 ? (
                        <select
                          value={diplomadoSeleccionado}
                          onChange={(e) => setDiplomadoSeleccionado(e.target.value)}
                          disabled={tieneSolicitudRectificacionPendiente}
                          className={`w-full border rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60 ${esOscuro ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                        >
                          {modalOpcionesDiplomado.map((dip: any) => (
                            <option key={dip.id} value={dip.titulo}>{dip.titulo}</option>
                          ))}
                        </select>
                      ) : (
                        <div className={boxClass}>
                          <span className="truncate">{diplomadoSeleccionado || modalOpcionesDiplomado[0]?.titulo || diplomadosProgreso[0]?.titulo || 'DIPLOMADO'}</span>
                        </div>
                      )}
                    </div>

                    <div className="pt-2">
                      <label className={`flex items-start gap-3 ${tieneSolicitudRectificacionPendiente ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                        <input 
                          type="checkbox" 
                          required
                          disabled={tieneSolicitudRectificacionPendiente}
                          checked={terminosAceptados}
                          onChange={(e) => setTerminosAceptados(e.target.checked)}
                          className="mt-1 w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                        />
                        <span className={`text-xs ${esOscuro ? 'text-slate-400' : 'text-slate-600'}`}>
                          Confirmo que mis datos están escritos correctamente (incluyendo tildes) y asumo la responsabilidad sobre la emisión institucional.
                        </span>
                      </label>
                    </div>

                    <button 
                      type="submit"
                      disabled={!terminosAceptados || tieneSolicitudRectificacionPendiente}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition-all shadow-md mt-2 text-sm cursor-pointer"
                    >
                      Enviar solicitud a secretaría
                    </button>
                  </form>
                </>
                );
              })()}
            </div>
          </div>
        )}

      </div>

      <EncuestaModal
        abierto={Boolean(encuestaPendienteCert)}
        modelo={encuestaPendienteCert?.modelo || null}
        tipoPrograma={encuestaPendienteCert?.tipoPrograma || 'CURSO'}
        programaCodigo={encuestaPendienteCert?.programaCodigo || ''}
        programaTitulo={encuestaPendienteCert?.programaTitulo || ''}
        moduloTitulo={encuestaPendienteCert?.moduloTitulo}
        obligatoria={true}
        onClose={() => setEncuestaPendienteCert(null)}
        onEnviada={() => {
          if (encuestaPendienteCert) {
            const sentKey = `${encuestaPendienteCert.tipoPrograma}|${encuestaPendienteCert.programaCodigo}|${encuestaPendienteCert.programaTitulo}|${encuestaPendienteCert.moduloTitulo || ''}`;
            encuestasCacheRef.current.set(sentKey, { pendiente: false, modelo: null });
          }
          const params = encuestaPendienteCert?.certParams;
          const preview = encuestaPendienteCert?.previewParams;
          setEncuestaPendienteCert(null);
          if (params) {
            descargarCertificadoDirecto(params, true);
          } else if (preview) {
            abrirVistaPrevia(preview, true);
          }
        }}
      />

    </main>
  );
}

export default function CertificadosPage() {
  return (
    <Suspense fallback={
      <div className="w-full h-full min-h-[calc(100vh-5rem)] flex items-center justify-center">
        <DashboardLoader minHeight="min-h-full" />
      </div>
    }>
      <CertificadosContent />
    </Suspense>
  );
}
