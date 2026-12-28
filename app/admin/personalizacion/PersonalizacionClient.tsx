'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  BookOpen,
  CheckCircle2,
  Save,
  Upload,
  Eye,
  Image as ImageIcon,
  History,
  Trash2,
  Cake,
} from 'lucide-react';
import AdminSidebar from '@/components/admin/admin-sidebar';
import { LoginPersonalizacionTab } from '@/components/admin/configuracion/LoginPersonalizacionTab';
import { CumpleanosPersonalizacionTab } from '@/components/admin/configuracion/CumpleanosPersonalizacionTab';
import { type BienvenidaConfig } from '@/lib/services/bienvenidaService';

const DEFAULT_MENSAJE_BIENVENIDA = '¡Hola, {nombre}, bienvenid@ a tu ruta de aprendizaje!';
const DEFAULT_FONDO_BIENVENIDA =
  'https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80';

export type PersonalizacionTab = 'login' | 'portada' | 'cumpleanos';

export default function PersonalizacionClient({
  initialTab = 'login',
  initialBienvenida,
}: {
  initialTab?: PersonalizacionTab;
  initialBienvenida?: BienvenidaConfig;
}) {
  const router = useRouter();
  const [activeTab, setActiveTabState] = useState<PersonalizacionTab>(initialTab);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const [bienvenidaPlantilla, setBienvenidaPlantilla] = useState(
    initialBienvenida?.mensajePlantilla || DEFAULT_MENSAJE_BIENVENIDA
  );
  const [bienvenidaFondo, setBienvenidaFondo] = useState(
    initialBienvenida?.imagenFondo || DEFAULT_FONDO_BIENVENIDA
  );
  const [nuevoSaludoInput, setNuevoSaludoInput] = useState('');
  const [usandoSaludoTemporal, setUsandoSaludoTemporal] = useState(false);
  const [nuevaImagenUrlInput, setNuevaImagenUrlInput] = useState('');
  const [archivoPortadaPendiente, setArchivoPortadaPendiente] = useState<File | null>(null);
  const [previewLocalUrl, setPreviewLocalUrl] = useState<string | null>(null);
  const [guardandoBienvenida, setGuardandoBienvenida] = useState(false);
  const [guardandoImagen, setGuardandoImagen] = useState(false);
  const [guardandoSaludo, setGuardandoSaludo] = useState(false);
  const [historialSaludos, setHistorialSaludos] = useState<
    Array<{ id: string; mensajePlantilla: string; imagenFondo: string; fecha: string }>
  >(initialBienvenida?.historialSaludos || []);
  const [historialImagenes, setHistorialImagenes] = useState<
    Array<{ id: string; url: string; nombre: string; fecha: string }>
  >(initialBienvenida?.historialImagenes || []);

  const setActiveTab = (tab: PersonalizacionTab) => {
    setActiveTabState(tab);
    router.replace(`/admin/personalizacion?tab=${tab}`, { scroll: false });
  };

  useEffect(() => {
    cargarConfigBienvenida();
  }, []);

  const cargarConfigBienvenida = async () => {
    try {
      const res = await fetch('/api/admin/configuracion-bienvenida', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.config) {
          if (data.config.mensajePlantilla) setBienvenidaPlantilla(data.config.mensajePlantilla);
          if (data.config.imagenFondo) setBienvenidaFondo(data.config.imagenFondo);
          if (Array.isArray(data.config.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
          if (Array.isArray(data.config.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
        }
      }
    } catch (e) {
      console.error('Error cargando bienvenida:', e);
    }
  };

  const faltaVariableNombre = nuevoSaludoInput.trim().length > 0 && !nuevoSaludoInput.includes('{nombre}');
  const mensajeNormalizado = nuevoSaludoInput.trim().toLowerCase();
  const existeMensajeDuplicado =
    Boolean(mensajeNormalizado) &&
    (mensajeNormalizado === DEFAULT_MENSAJE_BIENVENIDA.toLowerCase() ||
      historialSaludos.some((s) => s.mensajePlantilla.trim().toLowerCase() === mensajeNormalizado));

  const urlNormalizada = nuevaImagenUrlInput.trim();
  const existeImagenDuplicada =
    !archivoPortadaPendiente &&
    Boolean(urlNormalizada) &&
    (urlNormalizada === DEFAULT_FONDO_BIENVENIDA ||
      historialImagenes.some((img) => img.url.trim() === urlNormalizada));

  const guardarConfigBienvenida = async () => {
    setGuardandoBienvenida(true);
    try {
      const res = await fetch('/api/admin/configuracion-bienvenida', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mensajePlantilla: bienvenidaPlantilla,
          imagenFondo: bienvenidaFondo,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.config?.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
        if (Array.isArray(data.config?.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
        setMensajeExito('¡Portada del estudiante publicada con éxito!');
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        const errData = await res.json().catch(() => null);
        alert(errData?.error || 'No se pudo guardar la configuración de bienvenida.');
      }
    } catch (e) {
      console.error(e);
      alert('Error al guardar configuración de bienvenida.');
    } finally {
      setGuardandoBienvenida(false);
    }
  };

  const handleElegirArchivoImagen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewLocalUrl) URL.revokeObjectURL(previewLocalUrl);
    setPreviewLocalUrl(URL.createObjectURL(file));
    setArchivoPortadaPendiente(file);
    setNuevaImagenUrlInput(file.name);
    e.target.value = '';
  };

  const handleGuardarNuevaImagen = async () => {
    if (!archivoPortadaPendiente && !urlNormalizada) return;
    if (existeImagenDuplicada) return;
    setGuardandoImagen(true);
    try {
      if (archivoPortadaPendiente) {
        const formData = new FormData();
        formData.append('file', archivoPortadaPendiente);
        const uploadRes = await fetch('/api/admin/configuracion-bienvenida/upload-imagen', {
          method: 'POST',
          body: formData,
        });
        const uploadData = await uploadRes.json().catch(() => null);
        if (!uploadRes.ok || !uploadData?.url) {
          alert(uploadData?.error || 'No se pudo subir la imagen a Supabase.');
          return;
        }
        await cargarConfigBienvenida();
        if (previewLocalUrl) {
          URL.revokeObjectURL(previewLocalUrl);
          setPreviewLocalUrl(null);
        }
        setArchivoPortadaPendiente(null);
        setNuevaImagenUrlInput('');
        setMensajeExito('Imagen guardada en tu galería de portadas.');
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        const res = await fetch('/api/admin/configuracion-bienvenida', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ soloAgregarImagen: urlNormalizada }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          alert(data?.error || 'No se pudo guardar la imagen.');
          return;
        }
        await cargarConfigBienvenida();
        setNuevaImagenUrlInput('');
        setMensajeExito('Imagen guardada en tu galería de portadas.');
        setTimeout(() => setMensajeExito(null), 4000);
      }
    } finally {
      setGuardandoImagen(false);
    }
  };

  const handleGuardarNuevoSaludo = async () => {
    const texto = nuevoSaludoInput.trim();
    if (!texto || faltaVariableNombre || existeMensajeDuplicado) return;
    setGuardandoSaludo(true);
    try {
      const res = await fetch('/api/admin/configuracion-bienvenida', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ soloAgregarSaludo: texto }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        alert(data?.error || 'No se pudo guardar el saludo.');
        return;
      }
      if (Array.isArray(data.config?.historialSaludos)) {
        setHistorialSaludos(data.config.historialSaludos);
      }
      setNuevoSaludoInput('');
      setMensajeExito('Saludo guardado en tu galería.');
      setTimeout(() => setMensajeExito(null), 4000);
    } finally {
      setGuardandoSaludo(false);
    }
  };

  const handleEliminarHistorialBienvenida = async (tipo: 'saludo' | 'imagen', id: string) => {
    try {
      const res = await fetch(
        `/api/admin/configuracion-bienvenida?tipo=${tipo}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.config?.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
        if (Array.isArray(data.config?.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
      }
    } catch {
      // silencioso
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white flex transition-colors duration-200">
      <AdminSidebar />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 h-20 px-8 flex items-center justify-between sticky top-0 z-30 shadow-xs">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
              Personalización
            </h1>
          </div>
        </header>

        <main className="p-8 space-y-6 flex-1 max-w-7xl w-full mx-auto">
          {mensajeExito && (
            <div className="fixed bottom-5 right-5 z-50 max-w-md bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-2xl border border-emerald-500/40 flex items-center gap-3 text-xs sm:text-sm font-bold animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 text-white shrink-0" />
              <span>{mensajeExito}</span>
            </div>
          )}

          {/* Pestañas */}
          <div className="flex border-b border-slate-200 dark:border-slate-800 gap-4 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setActiveTab('login')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'login'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Sparkles className="w-4 h-4" /> Personalización de inicio de sesión
            </button>
            <button
              onClick={() => setActiveTab('portada')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'portada'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <BookOpen className="w-4 h-4" /> Portada del estudiante
            </button>
            <button
              onClick={() => setActiveTab('cumpleanos')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'cumpleanos'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Cake className="w-4 h-4" /> Cumpleaños
            </button>
          </div>

          {activeTab === 'login' ? (
            <div className="space-y-6">
              <LoginPersonalizacionTab />
            </div>
          ) : activeTab === 'cumpleanos' ? (
            <div className="space-y-6">
              <CumpleanosPersonalizacionTab />
            </div>
          ) : (
            <div className="space-y-6">
              {/* 1. Vista previa en vivo */}
              <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase tracking-wider">
                    <Eye className="w-4 h-4 text-indigo-500" /> Vista previa en vivo (así lo verá el estudiante)
                  </h3>
                  <button
                    onClick={guardarConfigBienvenida}
                    disabled={guardandoBienvenida}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-md transition inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Save className="w-4 h-4" /> {guardandoBienvenida ? 'Guardando...' : 'Guardar portada'}
                  </button>
                </div>

                <div className="relative isolate overflow-hidden rounded-2xl px-6 py-12 sm:px-10 lg:px-14 lg:py-16 border border-slate-800 bg-slate-950 shadow-lg">
                  <div
                    className="absolute inset-0 -z-20 bg-cover bg-center bg-no-repeat"
                    style={{
                      backgroundImage: `url('${bienvenidaFondo || DEFAULT_FONDO_BIENVENIDA}')`,
                    }}
                  />
                  <div className="absolute inset-0 -z-10 bg-gradient-to-b from-slate-950/85 via-slate-950/50 to-slate-950/90" />
                  <div className="max-w-2xl">
                    <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-tight tracking-tight text-white drop-shadow-md [text-wrap:balance]">
                      {(() => {
                        const texto = bienvenidaPlantilla || DEFAULT_MENSAJE_BIENVENIDA;
                        const partes = texto.split('{nombre}');
                        if (partes.length === 1) return texto;
                        return partes.map((parte, idx) => (
                          <span key={idx}>
                            {parte}
                            {idx < partes.length - 1 && (
                              <span className="text-blue-400 font-black">Manuel</span>
                            )}
                          </span>
                        ));
                      })()}
                    </h2>
                  </div>
                </div>
              </div>

              {/* 2. Dos columnas de igual altura: Imágenes de portada guardadas | Saludos anteriores */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                {/* Columna Izquierda: Imágenes de portada guardadas */}
                {(() => {
                  const imagenesMostrar = [
                    {
                      id: 'default-imagen-portada',
                      url: DEFAULT_FONDO_BIENVENIDA,
                      nombre: 'Portada predeterminada',
                      fecha: '',
                      esDefault: true,
                    },
                    ...historialImagenes
                      .filter((img) => img.url !== DEFAULT_FONDO_BIENVENIDA)
                      .map((img) => ({ ...img, esDefault: false })),
                  ];
                  const urlTemporalValida =
                    !archivoPortadaPendiente && /^https?:\/\/.+/i.test(urlNormalizada) ? urlNormalizada : null;
                  const imagenTemporalSrc = previewLocalUrl || urlTemporalValida;
                  return (
                    <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4 h-full">
                      <div className="space-y-4">
                        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase tracking-wider">
                          <ImageIcon className="w-4 h-4 text-indigo-500" /> Imágenes de portada guardadas (
                          {imagenesMostrar.length})
                        </h3>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[260px] overflow-y-auto pr-1">
                          {imagenesMostrar.map((img) => (
                            <div
                              key={img.id}
                              className={`group relative rounded-xl overflow-hidden border transition h-24 ${
                                bienvenidaFondo === img.url
                                  ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                                  : 'border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setBienvenidaFondo(img.url)}
                                className="w-full h-full block cursor-pointer"
                                title={`Seleccionar ${img.nombre}`}
                              >
                                <img src={img.url} alt={img.nombre} className="w-full h-full object-cover" />
                              </button>
                              {img.esDefault ? (
                                <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-[9px] font-bold text-white pointer-events-none">
                                  Por defecto
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleEliminarHistorialBienvenida('imagen', img.id)}
                                  className="absolute top-1.5 right-1.5 p-1 rounded-md bg-slate-900/75 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition cursor-pointer"
                                  title="Eliminar imagen"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}

                          {/* Última tarjeta: vista previa temporal o botón para subir nueva imagen */}
                          {imagenTemporalSrc ? (
                            <div
                              className={`relative rounded-xl overflow-hidden border-2 border-amber-500 h-24 transition ${
                                bienvenidaFondo === imagenTemporalSrc ? 'ring-2 ring-amber-500/50' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setBienvenidaFondo(imagenTemporalSrc)}
                                className="w-full h-full block cursor-pointer"
                                title="Probar esta imagen en la vista previa"
                              >
                                <img src={imagenTemporalSrc} alt="Nueva imagen temporal" className="w-full h-full object-cover" />
                              </button>
                              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-600 text-[9px] font-bold text-white pointer-events-none">
                                Sin guardar
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (previewLocalUrl) {
                                    URL.revokeObjectURL(previewLocalUrl);
                                    setPreviewLocalUrl(null);
                                  }
                                  setArchivoPortadaPendiente(null);
                                  setNuevaImagenUrlInput('');
                                }}
                                className="absolute top-1.5 right-1.5 p-1 rounded-md bg-slate-900/75 text-white hover:bg-rose-600 transition cursor-pointer"
                                title="Quitar imagen temporal"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <label className="h-24 rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-950/20 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition text-center px-2">
                              <Upload className="w-4 h-4" />
                              <span className="text-[11px] font-bold leading-tight">Subir imagen</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                onChange={handleElegirArchivoImagen}
                                disabled={guardandoImagen}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                      </div>

                      {/* Fila inferior alineada: URL + Guardar imagen */}
                      <div className="pt-2 space-y-1.5 mt-auto">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={nuevaImagenUrlInput}
                            onChange={(e) => {
                              if (previewLocalUrl) {
                                URL.revokeObjectURL(previewLocalUrl);
                                setPreviewLocalUrl(null);
                              }
                              setArchivoPortadaPendiente(null);
                              setNuevaImagenUrlInput(e.target.value);
                            }}
                            placeholder="Pega la URL de una imagen (https://...)"
                            className={`flex-1 min-w-0 px-3 py-2 bg-slate-50 dark:bg-slate-950 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 ${
                              existeImagenDuplicada
                                ? 'border-rose-500 focus:ring-rose-500'
                                : 'border-slate-200 dark:border-slate-800 focus:ring-indigo-600'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={handleGuardarNuevaImagen}
                            disabled={guardandoImagen || (!archivoPortadaPendiente && !urlNormalizada) || existeImagenDuplicada}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{guardandoImagen ? 'Guardando...' : 'Guardar imagen'}</span>
                          </button>
                        </div>
                        {existeImagenDuplicada && (
                          <p className="text-[11px] font-semibold text-rose-600">
                            Esta imagen ya está guardada en tu galería de portadas.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Columna Derecha: Saludos anteriores */}
                {(() => {
                  const saludosMostrar = [
                    {
                      id: 'default-saludo-portada',
                      mensajePlantilla: DEFAULT_MENSAJE_BIENVENIDA,
                      imagenFondo: DEFAULT_FONDO_BIENVENIDA,
                      fecha: '',
                      esDefault: true,
                    },
                    ...historialSaludos
                      .filter((item) => item.mensajePlantilla !== DEFAULT_MENSAJE_BIENVENIDA)
                      .map((item) => ({ ...item, esDefault: false })),
                  ];
                  return (
                    <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4 h-full">
                      <div className="space-y-4">
                        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase tracking-wider">
                          <History className="w-4 h-4 text-indigo-500" /> Saludos anteriores (
                          {saludosMostrar.length})
                        </h3>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[260px] overflow-y-auto pr-1">
                          {saludosMostrar.map((item) => (
                            <div
                              key={item.id}
                              className={`group relative flex flex-col justify-between p-3 rounded-xl border transition h-24 ${
                                bienvenidaPlantilla === item.mensajePlantilla
                                  ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30 ring-1 ring-indigo-500/20'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-indigo-300'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setUsandoSaludoTemporal(false);
                                  setBienvenidaPlantilla(item.mensajePlantilla);
                                }}
                                className="text-left min-w-0 flex-1 flex flex-col justify-between cursor-pointer"
                                title={item.mensajePlantilla}
                              >
                                <p className="text-[11px] font-bold text-slate-900 dark:text-white line-clamp-3 leading-snug pr-4">
                                  {item.mensajePlantilla}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  {item.esDefault
                                    ? 'Por defecto'
                                    : new Date(item.fecha).toLocaleDateString('es-PE', {
                                        day: '2-digit',
                                        month: 'short',
                                      })}
                                </p>
                              </button>
                              {!item.esDefault && (
                                <button
                                  type="button"
                                  onClick={() => handleEliminarHistorialBienvenida('saludo', item.id)}
                                  className="absolute top-1.5 right-1.5 p-1 rounded-md text-slate-400 opacity-0 group-hover:opacity-100 hover:text-rose-600 transition cursor-pointer"
                                  title="Eliminar del historial"
                                >
                                  <Trash2 className="size-3" />
                                </button>
                              )}
                            </div>
                          ))}

                          {nuevoSaludoInput.trim().length > 0 && (
                            <div
                              className={`relative flex flex-col justify-between p-3 rounded-xl border-2 border-amber-500 bg-amber-50/40 dark:bg-amber-950/20 transition h-24 ${
                                usandoSaludoTemporal ? 'ring-2 ring-amber-500/40' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setUsandoSaludoTemporal(true);
                                  setBienvenidaPlantilla(nuevoSaludoInput);
                                }}
                                className="text-left min-w-0 flex-1 flex flex-col justify-between cursor-pointer"
                                title="Probar este saludo en la vista previa"
                              >
                                <p className="text-[11px] font-bold text-slate-900 dark:text-white line-clamp-3 leading-snug pr-4">
                                  {nuevoSaludoInput}
                                </p>
                                <span className="inline-block w-fit px-1.5 py-0.5 rounded bg-amber-600 text-[9px] font-bold text-white">
                                  Sin guardar
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setUsandoSaludoTemporal(false);
                                  setNuevoSaludoInput('');
                                }}
                                className="absolute top-1.5 right-1.5 p-1 rounded-md text-slate-500 hover:text-rose-600 transition cursor-pointer"
                                title="Limpiar saludo temporal"
                              >
                                <Trash2 className="size-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Fila inferior alineada: Nuevo saludo + Guardar saludo */}
                      <div className="pt-2 space-y-1.5 mt-auto">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={nuevoSaludoInput}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNuevoSaludoInput(val);
                              if (usandoSaludoTemporal) {
                                if (val.trim()) {
                                  setBienvenidaPlantilla(val);
                                } else {
                                  setUsandoSaludoTemporal(false);
                                }
                              }
                            }}
                            placeholder="Escribe un nuevo saludo con {nombre}..."
                            className={`flex-1 min-w-0 px-3 py-2 bg-slate-50 dark:bg-slate-950 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 ${
                              faltaVariableNombre || existeMensajeDuplicado
                                ? 'border-rose-500 focus:ring-rose-500'
                                : 'border-slate-200 dark:border-slate-800 focus:ring-indigo-600'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={handleGuardarNuevoSaludo}
                            disabled={guardandoSaludo || !nuevoSaludoInput.trim() || faltaVariableNombre || existeMensajeDuplicado}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{guardandoSaludo ? 'Guardando...' : 'Guardar saludo'}</span>
                          </button>
                        </div>
                        {faltaVariableNombre && (
                          <p className="text-[11px] font-semibold text-rose-600">
                            El mensaje debe incluir la variable {'{nombre}'} para poder guardar.
                          </p>
                        )}
                        {!faltaVariableNombre && existeMensajeDuplicado && (
                          <p className="text-[11px] font-semibold text-rose-600">
                            Este mensaje ya existe en tu historial de saludos guardados.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
