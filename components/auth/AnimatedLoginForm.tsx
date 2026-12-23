"use client";

import React, { useActionState, useState, useRef, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { 
  Eye, 
  EyeOff, 
  LoaderCircle, 
  LockKeyhole, 
  UserRound, 
  ShieldCheck, 
  GraduationCap, 
  ArrowRight,
  ArrowLeft,
  Mail,
  CheckCircle2,
  AlertCircle,
  Info
} from "lucide-react";
import { loginWithDni, type LoginState } from "@/actions/auth";
import { limpiarSesionLocal } from "@/context/profile-context";
import { cerrarSesionUsuario } from "@/lib/auth/logout";
import { crearSesionInvitadoLocal } from "@/lib/invitado/sessionStore";
import { INVITADO_DNI_RESERVADO } from "@/lib/types/invitado";

const initialState: LoginState = {};

interface AnimatedLoginFormProps {
  className?: string;
  invitadoActivo?: boolean;
}

export function AnimatedLoginForm({ className = "", invitadoActivo = true }: AnimatedLoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [state, formAction, isPending] = useActionState(loginWithDni, initialState);

  const [showPassword, setShowPassword] = useState(false);
  const [dniValue, setDniValue] = useState("");
  const [passwordValue, setPasswordValue] = useState("");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [urlErrorMessage, setUrlErrorMessage] = useState<string | null>(null);
  const [modoInvitado, setModoInvitado] = useState(false);
  const [ingresandoInvitado, setIngresandoInvitado] = useState(false);
  const [ocultarStateError, setOcultarStateError] = useState(false);

  // Estados para Recuperación / Restablecimiento de Contraseña
  const [modoRecuperar, setModoRecuperar] = useState(false);
  const [recuperarPaso, setRecuperarPaso] = useState<1 | 2 | 3>(1);
  const [recuperarUsuario, setRecuperarUsuario] = useState("");
  const [recuperarEmail, setRecuperarEmail] = useState("");
  const [recuperarToken, setRecuperarToken] = useState("");
  const [recuperarNombre, setRecuperarNombre] = useState("");
  const [nuevaPassword, setNuevaPassword] = useState("");
  const [confirmarPassword, setConfirmarPassword] = useState("");
  const [mostrarNuevaPassword, setMostrarNuevaPassword] = useState(false);
  const [cargandoRecuperar, setCargandoRecuperar] = useState(false);
  const [recuperarError, setRecuperarError] = useState<string | null>(null);
  const [cerrandoSesion, setCerrandoSesion] = useState(false);
  const [fotoError, setFotoError] = useState(false);

  const dniInputRef = useRef<HTMLInputElement>(null);

  // Limpiar cualquier residuo de sesión local previa al cargar la pantalla de login
  useEffect(() => {
    limpiarSesionLocal();
  }, []);

  // Notificar al header cuando entra o sale del modo de recuperación de contraseña
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("modo-recuperar-cambiado", { detail: { activo: modoRecuperar } }));
  }, [modoRecuperar]);

  // Auto-ocultar toasts temporales sin botón X
  useEffect(() => {
    if (!infoMessage) return;
    const t = setTimeout(() => setInfoMessage(null), 4000);
    return () => clearTimeout(t);
  }, [infoMessage]);

  useEffect(() => {
    if (!recuperarError) return;
    const t = setTimeout(() => setRecuperarError(null), 4500);
    return () => clearTimeout(t);
  }, [recuperarError]);

  useEffect(() => {
    const errActual = !ocultarStateError ? (state.error || urlErrorMessage) : null;
    if (!errActual) return;
    const t = setTimeout(() => {
      setOcultarStateError(true);
      setUrlErrorMessage(null);
    }, 4500);
    return () => clearTimeout(t);
  }, [state.error, urlErrorMessage, ocultarStateError]);

  // Escuchar si se activa/desactiva el modo invitado desde el botón superior o URL
  useEffect(() => {
    const activarInvitado = () => {
      if (!invitadoActivo) {
        setUrlErrorMessage("El modo invitado se encuentra desactivado en este momento.");
        return;
      }
      setModoRecuperar(false);
      setRecuperarPaso(1);
      setRecuperarError(null);
      setModoInvitado(true);
      setOcultarStateError(true);
      setUrlErrorMessage(null);
      setDniValue(INVITADO_DNI_RESERVADO);
      setPasswordValue(INVITADO_DNI_RESERVADO);
      setInfoMessage("Modo invitado activo, ingresa para explorar el aula.");
      window.dispatchEvent(new CustomEvent("modo-invitado-cambiado", { detail: { activo: true } }));
    };

    const activarEstudiante = () => {
      setModoRecuperar(false);
      setRecuperarPaso(1);
      setRecuperarError(null);
      setModoInvitado(false);
      setOcultarStateError(true);
      setUrlErrorMessage(null);
      setDniValue("");
      setPasswordValue("");
      setInfoMessage(null);
      window.dispatchEvent(new CustomEvent("modo-invitado-cambiado", { detail: { activo: false } }));
      setTimeout(() => dniInputRef.current?.focus(), 50);
    };

    if (searchParams?.get("modo") === "invitado") {
      if (invitadoActivo) {
        activarInvitado();
      } else {
        setUrlErrorMessage("El modo invitado se encuentra desactivado en este momento.");
      }
    }
    const errParam = searchParams?.get("error");
    if (errParam === "cuenta_desactivada") {
      setUrlErrorMessage("Tu cuenta está desactivada, contacta a la institución.");
    } else if (errParam === "paquete_vencido") {
      setUrlErrorMessage("Tu periodo de acceso venció, contacta a la institución.");
    } else {
      setUrlErrorMessage(null);
    }

    const handler = (e: any) => {
      if (e.detail?.modo === "invitado") {
        activarInvitado();
      } else if (e.detail?.modo === "estudiante") {
        activarEstudiante();
      }
    };

    window.addEventListener("toggle-modo-invitado", handler);
    return () => window.removeEventListener("toggle-modo-invitado", handler);
  }, [searchParams, invitadoActivo]);

  const handleIngresarInvitado = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invitadoActivo) {
      setUrlErrorMessage("El modo invitado se encuentra desactivado en este momento.");
      return;
    }
    setIngresandoInvitado(true);
    setOcultarStateError(true);
    setUrlErrorMessage(null);
    try {
      const perfilSlug = searchParams?.get("perfil")?.trim() || "";
      const res = await fetch("/api/invitado/sesion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perfilSlug }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setUrlErrorMessage(data.error || "No se pudo iniciar el modo invitado.");
        setIngresandoInvitado(false);
        return;
      }
      crearSesionInvitadoLocal(data.config);
      router.push("/dashboard");
    } catch {
      setUrlErrorMessage("Ocurrió un error de conexión, inténtalo nuevamente.");
      setIngresandoInvitado(false);
    }
  };

  const handleDniChange = (val: string) => {
    if (modoInvitado) return;
    setDniValue(val);
  };

  const handlePasswordChange = (val: string) => {
    if (modoInvitado) return;
    setPasswordValue(val);
  };

  // Manejador: Verificar identidad (Paso 1)
  const handleVerificarIdentidad = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecuperarError(null);

    const usuarioLimpio = recuperarUsuario.trim();
    const emailLimpio = recuperarEmail.trim().toLowerCase();

    if (!usuarioLimpio || !emailLimpio) {
      setRecuperarError("Verifica que tu usuario y correo sean válidos.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailLimpio)) {
      setRecuperarError("Verifica que tu usuario y correo sean válidos.");
      return;
    }

    setCargandoRecuperar(true);
    try {
      const res = await fetch("/api/auth/recuperar-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accion: "verificar",
          usuario: usuarioLimpio,
          email: emailLimpio,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setRecuperarError(data.error || "Verifica que tu usuario y correo sean válidos.");
      } else {
        setRecuperarToken(data.token);
        setRecuperarNombre(data.nombre || "Estudiante");
        setRecuperarPaso(2);
      }
    } catch (err: any) {
      setRecuperarError("Ocurrió un error de conexión, inténtalo nuevamente.");
    } finally {
      setCargandoRecuperar(false);
    }
  };

  // Manejador: Guardar nueva contraseña (Paso 2)
  const handleGuardarNuevaPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecuperarError(null);

    if (nuevaPassword.length < 8) {
      setRecuperarError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }

    if (nuevaPassword !== confirmarPassword) {
      setRecuperarError("Las contraseñas ingresadas no coinciden entre sí.");
      return;
    }

    setCargandoRecuperar(true);
    try {
      const res = await fetch("/api/auth/recuperar-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accion: "restablecer",
          token: recuperarToken,
          password: nuevaPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setRecuperarError(data.error || "Ocurrió un error de conexión, inténtalo nuevamente.");
      } else {
        setRecuperarPaso(3);
      }
    } catch (err: any) {
      setRecuperarError("Ocurrió un error de conexión, inténtalo nuevamente.");
    } finally {
      setCargandoRecuperar(false);
    }
  };

  // Helper de toast anclado al borde inferior central de la columna de login (sin X, auto-cierre)
  const renderToast = () => {
    const errorLogin = !ocultarStateError ? (state.error || urlErrorMessage) : null;
    const mensajeError = modoRecuperar ? recuperarError : errorLogin;
    if (mensajeError) {
      return (
        <div
          role="alert"
          aria-live="polite"
          className="absolute bottom-7 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-3rem)] max-w-[380px] rounded-2xl bg-slate-900/95 backdrop-blur-md border border-rose-500/40 px-4 py-3 text-xs text-rose-100 shadow-[0_14px_36px_rgba(0,0,0,0.5)] flex items-center gap-2.5 text-left animate-in fade-in slide-in-from-bottom-2 duration-200 pointer-events-none"
        >
          <AlertCircle className="size-4 text-rose-400 shrink-0" />
          <p className="leading-snug font-medium text-balance">{mensajeError}</p>
        </div>
      );
    }
    if (!modoRecuperar && infoMessage) {
      return (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-7 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-3rem)] max-w-[380px] rounded-2xl bg-slate-900/95 backdrop-blur-md border border-indigo-500/35 px-4 py-3 text-xs text-slate-100 shadow-[0_14px_36px_rgba(0,0,0,0.5)] flex items-center gap-2.5 text-left animate-in fade-in slide-in-from-bottom-2 duration-200 pointer-events-none"
        >
          <Info className="size-4 text-indigo-400 shrink-0" />
          <p className="leading-snug font-medium text-balance">{infoMessage}</p>
        </div>
      );
    }
    return null;
  };

  // -------------------------------------------------------------
  // VISTA 1: Flujo de Recuperación / Restablecimiento de Contraseña
  // -------------------------------------------------------------
  if (modoRecuperar) {
    return (
      <>
      <div className={`w-full max-w-[380px] min-h-[416px] flex flex-col justify-start text-center animate-fadeInUp-box opacity-0 [animation-fill-mode:forwards] ${className}`}>
        {/* Logotipo Oficial */}
        <div className="flex flex-col items-center justify-center mb-6 select-none">
          <img
            src="/logo-blanco.png"
            alt="EDUMIN"
            className="h-11 sm:h-12 w-auto object-contain drop-shadow"
          />
        </div>

        {/* PASO 1: Ingreso de Usuario y Correo Registrado */}
        {recuperarPaso === 1 && (
          <div>
            <div className="mb-6 min-h-[48px]">
              <h2 className="text-base sm:text-lg font-bold text-white tracking-wide leading-snug text-balance">
                Restablecer contraseña
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-snug text-balance">
                Ingresa tu usuario y correo registrado para verificar tu identidad
              </p>
            </div>

            <form onSubmit={handleVerificarIdentidad} className="space-y-4 text-left" noValidate>
              {/* Campo Usuario */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between h-5">
                  <label className="text-xs font-semibold text-slate-300 tracking-wide block" htmlFor="rec-usuario">
                    Usuario
                  </label>
                </div>
                <div className="relative">
                  <UserRound className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="rec-usuario"
                    className="h-11 w-full rounded-xl border border-white/15 bg-white/[0.05] pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    value={recuperarUsuario}
                    onChange={(e) => setRecuperarUsuario(e.target.value)}
                    placeholder="Ingresa tu usuario"
                    required
                  />
                </div>
              </div>

              {/* Campo Correo Registrado */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between h-5">
                  <label className="text-xs font-semibold text-slate-300 tracking-wide block" htmlFor="rec-email">
                    Correo electrónico registrado
                  </label>
                </div>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="rec-email"
                    type="email"
                    className="h-11 w-full rounded-xl border border-white/15 bg-white/[0.05] pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    value={recuperarEmail}
                    onChange={(e) => setRecuperarEmail(e.target.value)}
                    placeholder="ejemplo@correo.com"
                    required
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={cargandoRecuperar}
                  className="w-full h-12 py-3 px-6 rounded-xl text-sm font-bold text-white transition-all duration-200 cursor-pointer shadow-lg disabled:cursor-not-allowed disabled:opacity-60 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 border border-indigo-500 shadow-[0_6px_20px_rgba(79,70,229,0.35)]"
                >
                  {cargandoRecuperar && <LoaderCircle className="size-4 animate-spin text-white" />}
                  {cargandoRecuperar ? "Verificando identidad..." : "Verificar datos"}
                </button>

                <div className="h-9 flex items-center justify-center mt-1.5">
                  <button
                    type="button"
                    onClick={() => setModoRecuperar(false)}
                    className="w-full text-center text-xs text-slate-400 hover:text-white transition flex items-center justify-center gap-1.5 cursor-pointer py-1"
                  >
                    <ArrowLeft className="size-3.5" />
                    <span>Volver al inicio de sesión</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* PASO 2: Nueva Contraseña */}
        {recuperarPaso === 2 && (
          <div>
            <div className="mb-6 min-h-[48px]">
              <h2 className="text-base sm:text-lg font-bold text-white tracking-wide leading-snug text-balance">
                Nueva contraseña
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-snug text-balance">
                Hola {recuperarNombre}, ingresa tu nueva contraseña de acceso
              </p>
            </div>

            <form onSubmit={handleGuardarNuevaPassword} className="space-y-4 text-left" noValidate>
              {/* Nueva Contraseña */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between h-5">
                  <label className="text-xs font-semibold text-slate-300 tracking-wide block" htmlFor="nueva-pass">
                    Nueva contraseña
                  </label>
                </div>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="nueva-pass"
                    type={mostrarNuevaPassword ? "text" : "password"}
                    className="h-11 w-full rounded-xl border border-white/15 bg-white/[0.05] pl-11 pr-11 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    value={nuevaPassword}
                    onChange={(e) => setNuevaPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarNuevaPassword(!mostrarNuevaPassword)}
                    className="absolute right-3 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  >
                    {mostrarNuevaPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {/* Confirmar Contraseña */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between h-5">
                  <label className="text-xs font-semibold text-slate-300 tracking-wide block" htmlFor="conf-pass">
                    Confirmar contraseña
                  </label>
                </div>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="conf-pass"
                    type={mostrarNuevaPassword ? "text" : "password"}
                    className="h-11 w-full rounded-xl border border-white/15 bg-white/[0.05] pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    value={confirmarPassword}
                    onChange={(e) => setConfirmarPassword(e.target.value)}
                    placeholder="Repite tu nueva contraseña"
                    required
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={cargandoRecuperar}
                  className="w-full h-12 py-3 px-6 rounded-xl text-sm font-bold text-white transition-all duration-200 cursor-pointer shadow-lg disabled:cursor-not-allowed disabled:opacity-60 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 border border-indigo-500 shadow-[0_6px_20px_rgba(79,70,229,0.35)]"
                >
                  {cargandoRecuperar && <LoaderCircle className="size-4 animate-spin text-white" />}
                  {cargandoRecuperar ? "Guardando contraseña..." : "Guardar y actualizar"}
                </button>

                <div className="h-9 flex items-center justify-center mt-1.5" />
              </div>
            </form>
          </div>
        )}

        {/* PASO 3: Éxito */}
        {recuperarPaso === 3 && (
          <div className="space-y-6 pt-4">
            <div className="space-y-3.5">
              <div className="size-14 mx-auto rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="size-8" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white text-balance">
                  ¡Contraseña restablecida!
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed mt-1 max-w-xs mx-auto text-balance">
                  Tu contraseña ha sido actualizada correctamente. Ya puedes ingresar al aula virtual con tus nuevas credenciales.
                </p>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => {
                  setDniValue(recuperarUsuario);
                  setPasswordValue("");
                  setModoRecuperar(false);
                  setRecuperarPaso(1);
                  setTimeout(() => {
                    const passInput = document.getElementById("password");
                    passInput?.focus();
                  }, 100);
                }}
                className="w-full h-12 py-3 px-6 rounded-xl text-sm font-bold text-white transition-all duration-200 cursor-pointer shadow-lg flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 border border-indigo-500 shadow-[0_6px_20px_rgba(79,70,229,0.35)]"
              >
                <span>Iniciar sesión ahora</span>
                <ArrowRight className="size-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      {renderToast()}
      </>
    );
  }

  // -------------------------------------------------------------
  // VISTA 2: Selector de Roles (Múltiples perfiles)
  // -------------------------------------------------------------
  if (state.requiresRoleSelection && state.userRoles && state.userRoles.length > 0) {
    const primerNombre = state.userName?.split(" ")[0] || "bienvenido";
    const iniciales = state.userName
      ? state.userName
          .split(" ")
          .filter(Boolean)
          .slice(0, 2)
          .map((n) => n[0].toUpperCase())
          .join("")
      : "U";

    return (
      <div className={`w-full max-w-[400px] text-center animate-fadeInUp-box opacity-0 [animation-fill-mode:forwards] space-y-6 ${className}`}>
        {/* Cabecera del Selector de Roles con Foto de Perfil */}
        <div className="flex flex-col items-center justify-center select-none">
          <div className="relative size-16 sm:size-20 rounded-full bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 text-white font-extrabold flex items-center justify-center text-xl sm:text-2xl shadow-xl ring-4 ring-indigo-500/30 mb-3.5 shrink-0 overflow-hidden">
            {state.userPhoto && !fotoError ? (
              <img
                src={state.userPhoto}
                alt="Foto de perfil"
                className="w-full h-full object-cover"
                onError={() => setFotoError(true)}
              />
            ) : (
              <span>{iniciales}</span>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Hola, {primerNombre}
          </h2>
          <p className="text-xs text-slate-300 mt-1 max-w-xs leading-relaxed">
            Tu cuenta cuenta con múltiples entornos disponibles. Selecciona a qué panel deseas ingresar:
          </p>
        </div>

        {/* Tarjetas de Selección de Roles */}
        <div className="space-y-3 text-left">
          {state.userRoles.map((rol) => {
            const esEstudiante = rol.id === "estudiante";
            return (
              <button
                key={rol.id}
                type="button"
                onClick={() => {
                  document.cookie = 'edumin_selecting_role=; path=/; max-age=0; SameSite=Lax';
                  document.cookie = `edumin_active_view=${esEstudiante ? 'estudiante' : 'admin'}; path=/; max-age=31536000; SameSite=Lax`;
                  router.push(rol.ruta);
                }}
                className="w-full group bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 hover:border-indigo-500/50 p-4 rounded-2xl transition-all duration-200 shadow-lg cursor-pointer flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-3.5">
                  <div className={`size-11 rounded-xl grid place-items-center shrink-0 border ${
                    esEstudiante 
                      ? "bg-indigo-600/20 border-indigo-500/30 text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white" 
                      : "bg-purple-600/20 border-purple-500/30 text-purple-400 group-hover:bg-purple-600 group-hover:text-white"
                  } transition-colors`}>
                    {esEstudiante ? <GraduationCap className="size-5" /> : <ShieldCheck className="size-5" />}
                  </div>
                  <span className="text-sm font-bold text-white group-hover:text-indigo-300 transition-colors block">
                    {rol.titulo}
                  </span>
                </div>

                <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-white transition-transform group-hover:translate-x-1 shrink-0 ml-2" />
              </button>
            );
          })}
        </div>

        <div className="pt-2">
          <button
            type="button"
            disabled={cerrandoSesion}
            onClick={async () => {
              setCerrandoSesion(true);
              document.cookie = 'edumin_selecting_role=; path=/; max-age=0; SameSite=Lax';
              await cerrarSesionUsuario();
              window.location.href = '/login';
            }}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition cursor-pointer disabled:opacity-60"
          >
            {cerrandoSesion ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <ArrowLeft className="size-3.5" />
            )}
            <span>{cerrandoSesion ? "Cerrando sesión..." : "Volver al inicio de sesión"}</span>
          </button>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VISTA 3: Formulario de Inicio de Sesión Limpio y Unificado
  // -------------------------------------------------------------
  return (
    <>
    <div className={`w-full max-w-[380px] min-h-[416px] flex flex-col justify-start text-center animate-fadeInUp-box opacity-0 [animation-fill-mode:forwards] ${className}`}>
      {/* Logotipo Oficial Horizontal */}
      <div className="flex flex-col items-center justify-center mb-6 select-none">
        <img
          src="/logo-blanco.png"
          alt="EDUMIN"
          className="h-11 sm:h-12 w-auto object-contain drop-shadow"
        />
      </div>

      {/* Título Institucional */}
      <div className="mb-6 min-h-[48px]">
        <h2 className="text-base sm:text-lg font-bold text-white tracking-wide leading-snug text-balance">
          Acceso a la plataforma
        </h2>
        <p className="text-xs text-slate-400 mt-0.5 leading-snug text-balance">
          Ingresa tus credenciales para acceder al aula virtual
        </p>
      </div>

      {/* Formulario de Inicio de Sesión */}
      <form
        action={modoInvitado ? undefined : formAction}
        onSubmit={(e) => {
          if (modoInvitado) {
            handleIngresarInvitado(e);
            return;
          }
          setOcultarStateError(false);
        }}
        className="space-y-4 text-left"
        noValidate
      >
        {/* Campo Usuario */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between h-5">
            <label className="text-xs font-semibold text-slate-300 tracking-wide block" htmlFor="dni">
              Usuario
            </label>
          </div>
          <div className="relative">
            <UserRound
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400"
            />
            <input
              ref={dniInputRef}
              autoComplete="username"
              className={`h-11 w-full rounded-xl border border-white/15 bg-white/[0.05] pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 ${
                modoInvitado ? "cursor-not-allowed opacity-80 bg-white/[0.03]" : ""
              }`}
              id="dni"
              name="dni"
              readOnly={modoInvitado}
              value={dniValue}
              onChange={(e) => handleDniChange(e.target.value)}
              placeholder="Ingresa tu usuario"
              required
            />
          </div>
        </div>

        {/* Campo Contraseña con Enlace de Recuperación */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between h-5">
            <label className="text-xs font-semibold text-slate-300 tracking-wide block" htmlFor="password">
              Contraseña
            </label>
            {!modoInvitado && (
              <button
                type="button"
                onClick={() => {
                  setModoRecuperar(true);
                  setRecuperarPaso(1);
                  setRecuperarUsuario(dniValue);
                  setRecuperarEmail("");
                  setRecuperarError(null);
                }}
                className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium transition cursor-pointer hover:underline"
              >
                ¿Olvidaste tu contraseña?
              </button>
            )}
          </div>
          <div className="relative">
            <LockKeyhole
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400"
            />
            <input
              autoComplete="current-password"
              className={`h-11 w-full rounded-xl border border-white/15 bg-white/[0.05] pl-11 pr-11 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 ${
                modoInvitado ? "cursor-not-allowed opacity-80 bg-white/[0.03]" : ""
              }`}
              id="password"
              name="password"
              readOnly={modoInvitado}
              value={passwordValue}
              onChange={(e) => handlePasswordChange(e.target.value)}
              placeholder="Ingresa tu contraseña"
              required
              type={showPassword ? "text" : "password"}
            />
            <button
              aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              className="absolute right-3 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white focus:outline-none cursor-pointer"
              onClick={() => setShowPassword((visible) => !visible)}
              type="button"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>

        {/* Botón Principal de Acceso en Indigo Institucional */}
        <div className="pt-2">
          <button
            className="w-full h-12 py-3 px-6 rounded-xl text-sm font-bold text-white transition-colors duration-200 cursor-pointer shadow-lg disabled:cursor-not-allowed disabled:opacity-60 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 border border-indigo-500 shadow-[0_6px_20px_rgba(79,70,229,0.35)]"
            disabled={isPending || ingresandoInvitado}
            type="submit"
          >
            {(isPending || ingresandoInvitado) && <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-white" />}
            {isPending || ingresandoInvitado ? "Verificando acceso..." : modoInvitado ? "Entrar como invitado" : "Ingresar al aula virtual"}
          </button>

          {/* Espacio fijo de la fila secundaria para que Usuario, Contraseña e Ingresar no se muevan entre estados */}
          <div className="h-9 flex items-center justify-center mt-1.5">
            {modoInvitado && (
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent("toggle-modo-invitado", { detail: { modo: "estudiante" } }));
                }}
                className="w-full text-center text-xs text-slate-400 hover:text-white transition flex items-center justify-center gap-1.5 cursor-pointer py-1"
              >
                <ArrowLeft className="size-3.5" />
                <span>Volver al inicio de sesión</span>
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
    {renderToast()}
    </>
  );
}
