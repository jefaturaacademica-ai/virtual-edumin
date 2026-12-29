'use client';

import React, { useState, useEffect } from 'react';
import {
  KeyRound,
  CheckCircle2,
  Lock,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  UserCheck,
  Loader2,
} from 'lucide-react';
import { LISTA_PAISES, parsearCelular } from '@/lib/utils/paisesYRegiones';
import { invalidateClientCache } from '@/lib/utils/clientCache';

interface ModalCambioPasswordProps {
  nombres?: string;
  dni?: string;
  onCompletado: () => void;
}

export function ModalCambioPassword({ nombres, dni, onCompletado }: ModalCambioPasswordProps) {
  // Flujo en 2 pasos: 1 = Confirmar datos personales, 2 = Seguridad de acceso
  const [paso, setPaso] = useState<1 | 2>(1);

  // Estados Paso 1 (Datos personales)
  const [cargandoDatos, setCargandoDatos] = useState(true);
  const [editNombres, setEditNombres] = useState(nombres || '');
  const [editApellidos, setEditApellidos] = useState('');
  const [editTipoDoc, setEditTipoDoc] = useState('DNI');
  const [numeroDocSoloLectura, setNumeroDocSoloLectura] = useState(dni || '');
  const [correoSoloLectura, setCorreoSoloLectura] = useState('');
  const [editFechaNac, setEditFechaNac] = useState('');
  const [editDialCode, setEditDialCode] = useState('+51');
  const [editDialOtro, setEditDialOtro] = useState(false);
  const [editCelularNumero, setEditCelularNumero] = useState('');
  const [datosConfirmadosCheck, setDatosConfirmadosCheck] = useState(false);

  // Estados Paso 2 (Contraseña)
  const [nuevaPassword, setNuevaPassword] = useState('');
  const [confirmarPassword, setConfirmarPassword] = useState('');
  const [mostrarPassword, setMostrarPassword] = useState(false);

  // Feedback común
  const [cargando, setCargando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exitoMsg, setExitoMsg] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    fetch('/api/dashboard/seguridad-credenciales')
      .then((r) => r.json())
      .then((d) => {
        if (!activo || !d?.success || !d?.profile) return;
        const p = d.profile;
        setEditNombres(p.nombres || '');
        setEditApellidos(p.apellidos || '');
        setEditTipoDoc(p.tipo_documento || 'DNI');
        setNumeroDocSoloLectura(p.numero_documento || dni || '');
        setCorreoSoloLectura(p.email || '');
        const fn = String(p.fecha_nacimiento || '').trim();
        setEditFechaNac(/^\d{4}-\d{2}-\d{2}$/.test(fn) ? fn : '');
        const celParsed = parsearCelular(p.telefono);
        const dialInicial = celParsed.dialCode || '+51';
        setEditDialCode(dialInicial);
        setEditDialOtro(!LISTA_PAISES.some((pais) => pais.dialCode === dialInicial));
        setEditCelularNumero(celParsed.numero || '');
      })
      .catch(() => {
        if (activo) setErrorMsg('No se pudieron cargar tus datos actuales. Recarga la página.');
      })
      .finally(() => {
        if (activo) setCargandoDatos(false);
      });
    return () => {
      activo = false;
    };
  }, [dni]);

  const handleConfirmarDatos = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setExitoMsg(null);

    if (!editNombres.trim() || !editApellidos.trim()) {
      setErrorMsg('Ingresa tus nombres y apellidos.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editFechaNac.trim())) {
      setErrorMsg('Ingresa tu fecha de nacimiento.');
      return;
    }
    if (!/^\+\d{1,4}$/.test(editDialCode.trim())) {
      setErrorMsg('Ingresa un código de país válido (ej. +44).');
      return;
    }
    if (!editCelularNumero.replace(/\D/g, '')) {
      setErrorMsg('Ingresa tu número de celular.');
      return;
    }
    if (!datosConfirmadosCheck) {
      setErrorMsg('Marca la casilla para confirmar que tus datos son correctos.');
      return;
    }

    setCargando(true);
    try {
      const res = await fetch('/api/dashboard/seguridad-credenciales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'confirmar_datos',
          nombres: editNombres,
          apellidos: editApellidos,
          tipo_documento: editTipoDoc,
          fecha_nacimiento: editFechaNac,
          dialCode: editDialCode,
          celularNumero: editCelularNumero,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        invalidateClientCache('/api/dashboard/me');
        setPaso(2);
      } else {
        setErrorMsg(data.error || 'No se pudieron guardar tus datos.');
      }
    } catch (err: any) {
      setErrorMsg(`Error de conexión: ${err.message}`);
    } finally {
      setCargando(false);
    }
  };

  const handleCambiarPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (nuevaPassword.length < 8) {
      setErrorMsg('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (nuevaPassword !== confirmarPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    setCargando(true);
    try {
      const res = await fetch('/api/dashboard/seguridad-credenciales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'cambiar_password',
          password: nuevaPassword,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setExitoMsg('Contraseña actualizada correctamente. Ingresando a tu aula...');
        setTimeout(() => {
          onCompletado();
        }, 1200);
      } else {
        setErrorMsg(data.error || 'No se pudo actualizar la contraseña.');
      }
    } catch (err: any) {
      setErrorMsg(`Error de conexión: ${err.message}`);
    } finally {
      setCargando(false);
    }
  };

  const handleMantenerActual = async () => {
    setCargando(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/dashboard/seguridad-credenciales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'mantener_actual',
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        onCompletado();
      } else {
        setErrorMsg(data.error || 'No se pudo registrar la preferencia.');
      }
    } catch (err: any) {
      setErrorMsg(`Error de conexión: ${err.message}`);
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-300">
      <div className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto overflow-x-hidden bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-2xl p-5 sm:p-6 text-slate-900 dark:text-slate-100">
        {/* Glow decorativo de fondo recortado dentro del borde redondeado */}
        <div className="absolute inset-0 overflow-hidden rounded-3xl pointer-events-none">
          <div className="absolute -top-12 -right-12 w-48 h-48 bg-indigo-500/10 dark:bg-indigo-500/20 rounded-full blur-3xl" />
        </div>

        {/* Encabezado con título a la izquierda y Paso X de 2 a la derecha */}
        <div className="relative flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              {paso === 1 ? <UserCheck className="size-5" /> : <KeyRound className="size-5" />}
            </div>
            <h2 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white leading-tight truncate">
              {paso === 1
                ? (editNombres ? `¡Hola, ${editNombres.trim().split(' ')[0]}!` : 'Confirma tus datos')
                : 'Configura tu contraseña'}
            </h2>
          </div>
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800 shrink-0">
            Paso {paso} de 2
          </span>
        </div>

        <p className="relative text-xs text-slate-600 dark:text-slate-400 leading-relaxed mb-4">
          {paso === 1
            ? (
                <>
                  Verifica tus datos por única vez. Así aparecerán en tus certificados oficiales; después podrás solicitar cambios desde <strong className="font-bold text-slate-800 dark:text-slate-200">Mi perfil</strong>.
                </>
              )
            : 'Tu cuenta fue configurada con tu número de documento como contraseña inicial. Si lo deseas, puedes establecer una nueva contraseña o mantener la actual.'}
        </p>

        {/* Mensaje de éxito */}
        {exitoMsg && (
          <div className="mb-3 p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300 font-semibold animate-in fade-in">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{exitoMsg}</span>
          </div>
        )}

        {/* Mensaje de error */}
        {errorMsg && (
          <div className="mb-3 p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-2xl text-xs text-red-700 dark:text-red-300 font-semibold">
            {errorMsg}
          </div>
        )}

        {paso === 1 ? (
          cargandoDatos ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="size-5 animate-spin text-indigo-600" />
              <span>Cargando tus datos...</span>
            </div>
          ) : (
            <form onSubmit={handleConfirmarDatos} className="relative space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombres
                  </label>
                  <input
                    type="text"
                    required
                    value={editNombres}
                    onChange={(e) => setEditNombres(e.target.value)}
                    placeholder="Ingresa tus nombres"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Apellidos
                  </label>
                  <input
                    type="text"
                    required
                    value={editApellidos}
                    onChange={(e) => setEditApellidos(e.target.value)}
                    placeholder="Ingresa tus apellidos"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de documento
                  </label>
                  <select
                    value={editTipoDoc}
                    onChange={(e) => setEditTipoDoc(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  >
                    <option value="DNI">DNI</option>
                    <option value="CE">CE</option>
                    <option value="PASAPORTE">Pasaporte</option>
                    <option value="OTRO">Otro</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Número de documento
                  </label>
                  <input
                    type="text"
                    disabled
                    value={numeroDocSoloLectura}
                    className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  disabled
                  value={correoSoloLectura}
                  className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed truncate"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Si necesitas corregir tu número de documento o correo electrónico, contacta al área académica.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código de país
                  </label>
                  <div className={editDialOtro ? 'flex gap-2' : ''}>
                    <select
                      value={editDialOtro ? 'OTRO' : editDialCode}
                      onChange={(e) => {
                        if (e.target.value === 'OTRO') {
                          setEditDialOtro(true);
                          if (LISTA_PAISES.some((pais) => pais.dialCode === editDialCode)) {
                            setEditDialCode('+');
                          }
                        } else {
                          setEditDialOtro(false);
                          setEditDialCode(e.target.value);
                        }
                      }}
                      className={`${editDialOtro ? 'flex-1 min-w-0' : 'w-full'} px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40`}
                    >
                      {LISTA_PAISES.map((p) => (
                        <option key={`${p.codigo}-${p.dialCode}`} value={p.dialCode}>
                          {p.nombre} ({p.dialCode})
                        </option>
                      ))}
                      <option value="OTRO">Otro</option>
                    </select>
                    {editDialOtro && (
                      <input
                        type="text"
                        required
                        value={editDialCode}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                          setEditDialCode(`+${digits}`);
                        }}
                        placeholder="+44"
                        className="w-20 shrink-0 px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 tabular-nums"
                      />
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Número de celular
                  </label>
                  <input
                    type="tel"
                    required
                    value={editCelularNumero}
                    onChange={(e) => setEditCelularNumero(e.target.value.replace(/[^\d\s]/g, ''))}
                    placeholder="987 654 321"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha de nacimiento
                  </label>
                  <input
                    type="date"
                    required
                    value={editFechaNac}
                    onChange={(e) => setEditFechaNac(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
                <label className="flex items-center gap-2.5 sm:h-[38px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={datosConfirmadosCheck}
                    onChange={(e) => setDatosConfirmadosCheck(e.target.checked)}
                    className="size-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300 leading-tight font-medium">
                    Confirmo que mis datos son correctos.
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={cargando}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold transition flex items-center justify-center gap-2 shadow-sm shadow-indigo-600/20 cursor-pointer"
              >
                <span>{cargando ? 'Guardando datos...' : 'Guardar y continuar'}</span>
                {!cargando && <ArrowRight className="size-4" />}
              </button>
            </form>
          )
        ) : (
          <form onSubmit={handleCambiarPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nueva contraseña
              </label>
              <div className="relative">
                <Lock className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={mostrarPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={nuevaPassword}
                  onChange={(e) => setNuevaPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="button"
                  onClick={() => setMostrarPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {mostrarPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Confirmar nueva contraseña
              </label>
              <div className="relative">
                <Lock className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={mostrarPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmarPassword}
                  onChange={(e) => setConfirmarPassword(e.target.value)}
                  placeholder="Repite tu nueva contraseña"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={cargando}
              className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold transition flex items-center justify-center gap-2 shadow-sm shadow-indigo-600/20 cursor-pointer"
            >
              <span>{cargando ? 'Actualizando...' : 'Guardar nueva contraseña'}</span>
              {!cargando && <ArrowRight className="size-4" />}
            </button>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={cargando}
                onClick={() => {
                  setErrorMsg(null);
                  setPaso(1);
                }}
                className="sm:w-auto py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="size-3.5" />
                <span>Volver</span>
              </button>
              <button
                type="button"
                disabled={cargando}
                onClick={handleMantenerActual}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
              >
                Mantener contraseña actual
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
