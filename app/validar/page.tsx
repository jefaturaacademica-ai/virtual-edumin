'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  ShieldCheck,
  ArrowLeft,
  BookOpen,
  Calendar,
  UserCheck,
  GraduationCap,
  Clock,
  AlertCircle,
  IdCard,
  Award,
  LogIn,
} from 'lucide-react';
import Link from 'next/link';
import AvanzaCertificateRenderer from '@/components/certificates/AvanzaCertificateRenderer';
import {
  encriptarTokenCertificado,
  desencriptarTokenCertificado,
  normalizarCodigoCertificado,
} from '@/lib/utils/certificateUtils';
import { formatearDocumentoOficial } from '@/lib/utils/documento';
import { formatearFechaVisual } from '@/lib/utils/fechasCuotas';

function obtenerEtiquetaPrograma(tipo?: string | null): string {
  const t = String(tipo || '').trim().toUpperCase();
  if (t === 'MODULAR') return 'Módulo';
  if (t === 'DIPLOMA' || t === 'DIPLOMADO' || t === 'CIP' || t === 'MIAMI') return 'Diplomado';
  if (t === 'CURSO') return 'Curso';
  if (t === 'TALLER') return 'Taller';
  return 'Programa';
}

function ValidarCertificadoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Parámetros de URL seguros (?v=... o ?token=... o ?codigo=...)
  const tokenParam = searchParams.get('v') || searchParams.get('token');
  const codigoParam = searchParams.get('codigo') || searchParams.get('c');
  const tieneParametro = Boolean(tokenParam || codigoParam);

  const [codigoInput, setCodigoInput] = useState('');
  const [errorInput, setErrorInput] = useState<string | null>(null);

  const [cargando, setCargando] = useState(tieneParametro);
  const [certificado, setCertificado] = useState<any>(null);
  const [errorConsulta, setErrorConsulta] = useState<string | null>(null);
  const [esEscaneoQr, setEsEscaneoQr] = useState(Boolean(tokenParam));

  const ejecutarValidacion = async (codigoABuscar: string) => {
    const limpio = normalizarCodigoCertificado(codigoABuscar);
    if (!limpio) {
      setErrorConsulta('Código de certificado no válido o no encontrado.');
      setCertificado(null);
      setCargando(false);
      return;
    }

    setCargando(true);
    setErrorConsulta(null);
    try {
      const res = await fetch(`/api/validar/${encodeURIComponent(limpio)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.certificado) {
        setErrorConsulta(data?.error || 'Código de certificado no válido o no encontrado.');
        setCertificado(null);
      } else {
        setCertificado(data.certificado);
      }
    } catch {
      setErrorConsulta('Error de conexión al validar el certificado.');
      setCertificado(null);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    document.title = 'Validación de certificado | EDUMIN';

    if (tokenParam) {
      setEsEscaneoQr(true);
      const codigoReal = desencriptarTokenCertificado(tokenParam);
      if (!codigoReal) {
        setErrorConsulta('El enlace o código QR de verificación es inválido o ha sido alterado.');
        setCertificado(null);
        setCargando(false);
        return;
      }
      ejecutarValidacion(codigoReal);
    } else if (codigoParam) {
      setEsEscaneoQr(false);
      ejecutarValidacion(normalizarCodigoCertificado(codigoParam));
    } else {
      setCertificado(null);
      setErrorConsulta(null);
      setCargando(false);
      setEsEscaneoQr(false);
    }
  }, [tokenParam, codigoParam]);

  const handleSubmitBusqueda = (e: React.FormEvent) => {
    e.preventDefault();
    const codigoLimpio = normalizarCodigoCertificado(codigoInput);
    if (!codigoLimpio) {
      setErrorInput('Por favor, ingresa el código del certificado.');
      return;
    }
    setErrorInput(null);
    const tokenSeguro = encriptarTokenCertificado(codigoLimpio);

    // Si el usuario vuelve a consultar el mismo código ya presente en la URL, ejecutar directamente
    if (tokenParam === tokenSeguro) {
      ejecutarValidacion(codigoLimpio);
      return;
    }

    setCargando(true);
    setErrorConsulta(null);
    router.push(`/validar?v=${encodeURIComponent(tokenSeguro)}`);
  };

  const handleLimpiarBusqueda = () => {
    setCodigoInput('');
    setCertificado(null);
    setErrorConsulta(null);
    setErrorInput(null);
    setCargando(false);
    setEsEscaneoQr(false);
    router.push('/validar');
  };

  const estaVerificando = cargando;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col md:flex-row font-sans antialiased">
      {/* Header móvil */}
      <header className="md:hidden bg-slate-950 border-b border-slate-900 text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <Link href="/validar" onClick={handleLimpiarBusqueda} className="flex items-center gap-3 hover:opacity-90 transition">
          <img
            src="/logo-blanco.png"
            alt="EDUMIN"
            className="h-8 w-auto object-contain"
          />
        </Link>
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold transition"
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>Iniciar sesión</span>
        </Link>
      </header>

      {/* Sidebar izquierdo estilo vista estudiantes */}
      <aside className="hidden md:flex md:w-72 md:shrink-0 bg-slate-950 text-slate-300 flex-col border-r border-slate-900 md:sticky md:top-0 md:h-screen">
        <div className="px-6 py-5 border-b border-white/5">
          <Link href="/validar" onClick={handleLimpiarBusqueda} className="flex items-center gap-3 hover:opacity-90 transition">
            <img
              src="/logo-blanco.png"
              alt="EDUMIN"
              className="h-9 w-auto object-contain"
            />
          </Link>
        </div>

        <div className="p-5 flex-1 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-indigo-400">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <h1 className="text-sm font-bold text-white tracking-tight">
                  Sistema oficial de verificación
                </h1>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Verifica la autenticidad de los certificados emitidos por EDUMIN mediante código o escaneo QR.
              </p>
            </div>

            <button
              type="button"
              onClick={handleLimpiarBusqueda}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600/30 hover:text-white transition cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>Validar otro certificado</span>
            </button>
          </div>

          <div className="pt-4 border-t border-white/10">
            <Link
              href="/login"
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-white/5 hover:bg-white/10 text-slate-200 hover:text-white border border-white/10 transition"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>Iniciar sesión</span>
            </Link>
          </div>
        </div>
      </aside>

      {/* Contenido principal */}
      <main className="flex-1 min-w-0 p-4 sm:p-8 flex flex-col justify-center">
        <div className="max-w-5xl w-full mx-auto">
          {estaVerificando ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-5 max-w-md mx-auto shadow-sm w-full animate-in fade-in duration-150">
              <div className="relative size-16 mx-auto flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border-4 border-indigo-200 animate-ping opacity-60"></div>
                <div className="size-16 rounded-full bg-indigo-50 border-2 border-indigo-200 grid place-items-center text-indigo-600 relative z-10 shadow-xs">
                  <ShieldCheck className="w-8 h-8 animate-pulse text-indigo-600" />
                </div>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {esEscaneoQr ? 'Validando código QR oficial' : 'Verificando documento oficial'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                  {esEscaneoQr
                    ? 'Comprobando firma digital y autenticidad del registro en EDUMIN...'
                    : 'Consultando registro en la base de datos central...'}
                </p>
              </div>

              <div className="pt-1 flex justify-center items-center gap-1.5">
                <div className="size-2 rounded-full bg-indigo-600 animate-bounce"></div>
                <div className="size-2 rounded-full bg-indigo-600 animate-bounce [animation-delay:0.15s]"></div>
                <div className="size-2 rounded-full bg-indigo-600 animate-bounce [animation-delay:0.3s]"></div>
              </div>
            </div>
          ) : errorConsulta ? (
            <div className="bg-white border border-rose-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 max-w-lg mx-auto shadow-sm w-full">
              <div className="size-12 rounded-full bg-rose-100 text-rose-600 grid place-items-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                  Certificado no válido
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {errorConsulta}
                </p>
              </div>

              <form onSubmit={handleSubmitBusqueda} className="space-y-3 pt-2">
                <div className="relative">
                  <input
                    type="text"
                    value={codigoInput}
                    onChange={(e) => {
                      setCodigoInput(e.target.value.toUpperCase());
                      if (errorInput) setErrorInput(null);
                    }}
                    placeholder="Código del certificado"
                    className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-indigo-600 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm tabular-nums text-slate-900 outline-none uppercase"
                    autoFocus
                  />
                </div>
                {errorInput && (
                  <p className="text-xs text-rose-600 font-medium text-left">{errorInput}</p>
                )}
                <button
                  type="submit"
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 px-4 rounded-xl text-xs sm:text-sm transition cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Search className="w-4 h-4" />
                  <span>Verificar</span>
                </button>
              </form>

              <div>
                <button
                  type="button"
                  onClick={handleLimpiarBusqueda}
                  className="text-xs text-slate-500 hover:text-slate-800 transition font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Volver a la búsqueda principal</span>
                </button>
              </div>
            </div>
          ) : certificado ? (
            (() => {
              const snap = certificado.plantilla_snapshot || {};
              const orientacionFinal = snap.orientacion || (certificado.tipo === 'CURSO' ? 'vertical' : 'horizontal');
              const tipoUpper = String(certificado.tipo || '').trim().toUpperCase();
              const esModular = tipoUpper === 'MODULAR' && Boolean(certificado.modulo);
              const etiquetaPrograma = obtenerEtiquetaPrograma(certificado.tipo);
              const documentoFormateado = certificado.numero_documento || certificado.dni
                ? formatearDocumentoOficial(certificado.tipo_documento, certificado.numero_documento || certificado.dni)
                : '';
              const tieneCreditos = certificado.creditos !== null && certificado.creditos !== undefined && String(certificado.creditos).trim() !== '';
              const tieneNota = certificado.nota !== null && certificado.nota !== undefined && !Number.isNaN(Number(certificado.nota));

              return (
                <div className="space-y-5 w-full animate-in fade-in duration-200">
                  {/* Banner de verificación */}
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
                    <div className="flex items-center gap-3.5 text-center sm:text-left">
                      <div className="size-11 rounded-xl bg-emerald-100 border border-emerald-300 grid place-items-center shrink-0 text-emerald-700">
                        <ShieldCheck className="w-6 h-6" />
                      </div>
                      <div>
                        <h2 className="text-base sm:text-lg font-bold text-slate-900">
                          Certificado auténtico y registrado en EDUMIN
                        </h2>
                        <p className="text-xs text-slate-600 tabular-nums">
                          Código de registro: <strong className="text-slate-900">{certificado.codigo}</strong>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleLimpiarBusqueda}
                      className="text-xs font-bold text-indigo-700 hover:text-indigo-900 bg-white border border-slate-200 hover:border-slate-300 px-4 py-2.5 rounded-xl transition shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Validar otro certificado</span>
                    </button>
                  </div>

                  {/* Disposición en 2 columnas */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Columna izquierda: Datos del certificado */}
                    <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-3">
                      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100 pb-2.5">
                        Datos del certificado
                      </h3>

                      {/* Estudiante */}
                      <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-semibold">
                          <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Estudiante</span>
                        </div>
                        <p className="text-sm font-bold text-slate-900">{certificado.estudiante}</p>
                      </div>

                      {/* Documento de identidad */}
                      {documentoFormateado && (
                        <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 space-y-0.5">
                          <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-semibold">
                            <IdCard className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Documento de identidad</span>
                          </div>
                          <p className="text-sm font-bold text-slate-900 tabular-nums">{documentoFormateado}</p>
                        </div>
                      )}

                      {/* Programa / Diplomado / Curso / Módulo */}
                      <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-semibold">
                          <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                          <span>{etiquetaPrograma}</span>
                        </div>
                        {esModular ? (
                          <>
                            <p className="text-sm font-bold text-slate-900 uppercase">{certificado.modulo}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Diplomado: <span className="uppercase">{certificado.programa}</span>
                            </p>
                          </>
                        ) : (
                          <p className="text-sm font-bold text-slate-900 uppercase">{certificado.programa}</p>
                        )}
                      </div>

                      {/* Horas, créditos y nota en secciones separadas */}
                      <div className={`grid gap-3 ${tieneCreditos ? 'grid-cols-2' : 'grid-cols-2'}`}>
                        <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-0.5">
                          <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-semibold">
                            <Clock className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Horas</span>
                          </div>
                          <p className="text-xs sm:text-sm font-bold text-slate-900">{certificado.horas || '—'}</p>
                        </div>

                        {tieneCreditos && (
                          <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-0.5">
                            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-semibold">
                              <Award className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Créditos</span>
                            </div>
                            <p className="text-xs sm:text-sm font-bold text-slate-900">{String(certificado.creditos)}</p>
                          </div>
                        )}

                        <div className={`bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-0.5 ${tieneCreditos ? 'col-span-2' : ''}`}>
                          <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-semibold">
                            <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Nota</span>
                          </div>
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            {tieneNota ? `${certificado.nota} / 20` : '—'}
                          </p>
                        </div>
                      </div>

                      {/* Fecha de emisión */}
                      <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-semibold">
                          <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Fecha de emisión</span>
                        </div>
                        <p className="text-sm font-bold text-slate-900">{certificado.fecha ? formatearFechaVisual(certificado.fecha) : '—'}</p>
                      </div>
                    </div>

                    {/* Columna derecha: Certificado oficial emitido */}
                    <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 shadow-sm">
                      <div
                        className="bg-slate-100/70 border border-slate-200 rounded-xl p-2 sm:p-4 flex items-center justify-center select-none relative overflow-hidden"
                        onContextMenu={(e) => e.preventDefault()}
                        onDragStart={(e) => e.preventDefault()}
                      >
                        <div className={`w-full flex items-center justify-center relative ${orientacionFinal === 'vertical' ? 'max-w-sm' : 'max-w-xl'}`}>
                          <AvanzaCertificateRenderer
                            tipo={certificado.tipo}
                            orientacion={orientacionFinal}
                            estudiante={certificado.estudiante}
                            tipoDocumento={certificado.tipo_documento || snap.tipo_documento || undefined}
                            numeroDocumento={certificado.numero_documento || snap.numero_documento || certificado.dni || undefined}
                            programa={certificado.programa}
                            modulo={certificado.modulo}
                            horas={certificado.horas}
                            creditos={certificado.creditos}
                            fecha={certificado.fecha}
                            codigo={certificado.codigo}
                            imagenFondoUrl={snap.imagenFondoUrl}
                            diseno={snap.disenoCoordenadas}
                            incluyeQr={snap.incluyeQr !== false}
                          />

                          {/* Capa protectora transparente */}
                          <div
                            className="absolute inset-0 z-30 cursor-default bg-transparent select-none"
                            onContextMenu={(e) => e.preventDefault()}
                            onDragStart={(e) => e.preventDefault()}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6 max-w-xl mx-auto w-full animate-in fade-in duration-150">
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  Validar certificado
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Ingresa el código del certificado para verificar su validez.
                </p>
              </div>

              <form onSubmit={handleSubmitBusqueda} className="space-y-4">
                <div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Search className="w-5 h-5" />
                    </div>
                    <input
                      id="codigo-input"
                      type="text"
                      value={codigoInput}
                      onChange={(e) => {
                        setCodigoInput(e.target.value.toUpperCase());
                        if (errorInput) setErrorInput(null);
                      }}
                      placeholder="Código del certificado"
                      className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-300 focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 rounded-xl text-slate-900 placeholder:text-slate-400 text-sm sm:text-base outline-none transition tabular-nums uppercase"
                      autoFocus
                    />
                  </div>
                  {errorInput && (
                    <p className="text-xs text-rose-600 mt-2 font-medium">
                      {errorInput}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold py-3 px-5 rounded-xl transition flex items-center justify-center gap-2 shadow-sm cursor-pointer text-sm sm:text-base"
                >
                  <ShieldCheck className="w-5 h-5" />
                  <span>Verificar</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function ValidarBusquedaPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 max-w-sm mx-auto shadow-sm">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-3 border-indigo-600 border-t-transparent"></div>
            <p className="text-xs font-semibold text-slate-600">Iniciando verificación oficial...</p>
          </div>
        </div>
      }
    >
      <ValidarCertificadoContent />
    </Suspense>
  );
}
