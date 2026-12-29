'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, ShieldCheck, GraduationCap, Check, ArrowRight } from 'lucide-react';
import { useProfile } from '@/context/profile-context';
import { useInvitado } from '@/context/invitado-context';

interface UserProfileCardProps {
  currentView?: 'estudiante' | 'admin';
  className?: string;
  onNavigate?: () => void;
}

export function UserProfileCard({
  currentView = 'estudiante',
  className = '',
  onNavigate
}: UserProfileCardProps) {
  const router = useRouter();
  const { nombres, apellidos, iniciales, fotoPerfil, role, cargando } = useProfile();
  const { esInvitado, config: invitadoConfig, mostrarAvisoBloqueado } = useInvitado();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Solo se considera que tiene 2 o más roles si es ADMIN o SUPERADMIN (o si está en vista admin)
  const hasMultipleRoles = role === 'ADMIN' || role === 'SUPERADMIN' || currentView === 'admin';

  const primerNombre = nombres ? nombres.trim().split(/\s+/)[0] : '';
  const primerApellido = apellidos ? apellidos.trim().split(/\s+/)[0] : '';
  const nombreParaMostrar = [primerNombre, primerApellido].filter(Boolean).join(' ');

  const rolLabel = role === 'SUPERADMIN' 
    ? 'Superadministrador' 
    : (role === 'ADMIN' ? 'Administrador' : (role === 'FINANCIERO' ? 'Financiero' : 'Personal institucional'));

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLinkClick = () => {
    setOpen(false);
    if (onNavigate) onNavigate();
  };

  // CASO 0: MODO INVITADO (sin menú ni perfil editable, badge "Modo invitado")
  if (esInvitado) {
    const pNombre = (invitadoConfig.nombresInvitado || 'Juan Carlos').trim().split(/\s+/)[0] || '';
    const pApellido = (invitadoConfig.apellidosInvitado || 'Mendoza Ramos').trim().split(/\s+/)[0] || '';
    const nombreInv = [pNombre, pApellido].filter(Boolean).join(' ') || 'Invitado';
    const inicialesInv = `${pNombre[0] || ''}${pApellido[0] || ''}`.toUpperCase() || 'MI';

    return (
      <button
        type="button"
        onClick={() => mostrarAvisoBloqueado()}
        className={`w-full flex items-center gap-3 p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 transition-colors border border-white/5 text-left group shadow-sm select-none cursor-pointer ${className}`}
        title="Modo invitado"
      >
        <div className="relative size-10 rounded-full bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white font-extrabold flex items-center justify-center text-xs shadow-md ring-2 ring-indigo-400/30 shrink-0 overflow-hidden">
          <span className="leading-none text-center select-none">{inicialesInv}</span>
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-xs leading-tight font-bold text-white truncate">{nombreInv}</h4>
          <div className="flex items-center gap-1.5 mt-1">
            <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[10px] leading-none font-semibold text-amber-300 bg-amber-500/15 rounded-md border border-amber-500/25 truncate">
              <span className="size-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span>Modo invitado</span>
            </span>
          </div>
        </div>
      </button>
    );
  }

  // CASO 1: USUARIO CON UN SOLO ROL (Estudiante regular)
  // Muestra nombre en fila 1 y badge de rol en fila 2; sin flecha ni menú desplegable
  if (!hasMultipleRoles) {
    return (
      <Link
        href="/dashboard/perfil"
        onClick={handleLinkClick}
        className={`flex items-center gap-3 p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 transition-colors border border-white/5 group shadow-sm select-none outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-400/50 ${className}`}
        title="Ver mi perfil"
      >
        <div className="relative size-10 rounded-full bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white font-extrabold flex items-center justify-center text-xs shadow-md ring-2 ring-indigo-400/30 shrink-0 overflow-hidden">
          {cargando && !fotoPerfil && !iniciales ? (
            <div className="w-full h-full bg-slate-800/80 animate-pulse flex items-center justify-center">
              <div className="size-3.5 rounded-full bg-indigo-400/30 animate-ping" />
            </div>
          ) : fotoPerfil ? (
            <img src={fotoPerfil} alt="Foto de perfil" className="w-full h-full object-cover" />
          ) : iniciales ? (
            <span className="leading-none text-center select-none">{iniciales}</span>
          ) : (
            ''
          )}
        </div>
        <div className="min-w-0 flex-1">
          {/* Fila 1: Nombre */}
          {cargando && !nombreParaMostrar ? (
            <div className="h-[15px] w-24 bg-white/20 rounded animate-pulse" />
          ) : (
            <h4 className="text-xs leading-tight font-bold text-white truncate group-hover:text-indigo-400 transition-colors">
              {nombreParaMostrar || 'Mi perfil'}
            </h4>
          )}
          {/* Fila 2: Rol del usuario */}
          <div className="flex items-center gap-1.5 mt-1 min-h-[20px]">
            <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[10px] leading-none font-semibold text-emerald-300 bg-emerald-500/15 rounded-md border border-emerald-500/25 truncate">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span>Estudiante</span>
            </span>
          </div>
        </div>
      </Link>
    );
  }

  // CASO 2: USUARIO CON 2 O MÁS ROLES (ADMIN / SUPERADMIN)
  // Fila 1: Nombre
  // Fila 2: Badge del rol actual + flecha para expandir el selector de roles
  return (
    <div ref={containerRef} className={`relative w-full select-none ${className}`}>
      {/* Botón Tarjeta con Selector Integrado */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 transition-all border border-white/5 text-left group shadow-sm cursor-pointer"
        title="Cambiar rol"
      >
        <div className="relative size-10 rounded-full bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white font-extrabold flex items-center justify-center text-xs shadow-md ring-2 ring-indigo-400/30 shrink-0 overflow-hidden">
          {cargando && !fotoPerfil && !iniciales ? (
            <div className="w-full h-full bg-slate-800/80 animate-pulse flex items-center justify-center">
              <div className="size-3.5 rounded-full bg-indigo-400/30 animate-ping" />
            </div>
          ) : fotoPerfil ? (
            <img src={fotoPerfil} alt="Foto de perfil" className="w-full h-full object-cover" />
          ) : iniciales ? (
            <span className="leading-none text-center select-none">{iniciales}</span>
          ) : (
            <span className="leading-none text-center select-none">U</span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          {/* Fila 1: Nombre */}
          {cargando && !nombreParaMostrar ? (
            <div className="h-[15px] w-24 bg-white/20 rounded animate-pulse" />
          ) : (
            <h4 className="text-xs leading-tight font-bold text-white truncate group-hover:text-indigo-400 transition-colors">
              {nombreParaMostrar || 'Mi perfil'}
            </h4>
          )}

          {/* Fila 2: Badge del rol a la izquierda y Chevron a la derecha */}
          <div className="flex items-center justify-between gap-1.5 mt-1 min-h-[20px]">
            {currentView === 'admin' && cargando && role === 'ESTUDIANTE' ? (
              <div className="h-5 w-28 bg-indigo-500/20 border border-indigo-500/20 rounded-md animate-pulse" />
            ) : (
              <span className={`inline-flex items-center gap-1.5 px-2 py-1 text-[10px] leading-none font-semibold rounded-md border ${
                currentView === 'admin'
                  ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/25'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
              }`}>
                <span className={`size-1.5 rounded-full shrink-0 ${currentView === 'admin' ? 'bg-indigo-400' : 'bg-emerald-400 animate-pulse'}`} />
                <span>{currentView === 'admin' ? rolLabel : 'Estudiante'}</span>
              </span>
            )}

            <ChevronDown
              className={`size-3.5 text-slate-400 group-hover:text-white transition-transform duration-200 shrink-0 ${
                open ? 'rotate-180 text-white' : ''
              }`}
            />
          </div>
        </div>
      </button>

      {/* Menú Desplegable Exclusivo de Cambio de Rol */}
      {open && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-1.5 z-50 text-xs text-slate-200 animate-in fade-in zoom-in-95">
          <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            Cambiar rol
          </div>

          {/* Opción 1: Vista Estudiante */}
          {currentView === 'estudiante' ? (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-300 font-semibold cursor-default">
              <div className="flex items-center gap-2">
                <GraduationCap className="size-4 text-emerald-400" />
                <span>Estudiante</span>
              </div>
              <Check className="size-3.5 text-emerald-400" />
            </div>
          ) : (
            <Link
              href="/dashboard"
              onClick={() => {
                document.cookie = "edumin_active_view=estudiante; path=/; max-age=31536000; SameSite=Lax";
                handleLinkClick();
              }}
              className="flex items-center justify-between px-3 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 transition-colors font-medium group"
            >
              <div className="flex items-center gap-2">
                <GraduationCap className="size-4 text-slate-400 group-hover:text-emerald-400 transition-colors" />
                <span>Estudiante</span>
              </div>
              <span className="flex items-center justify-center p-1 rounded-md text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 group-hover:bg-emerald-500/20 transition-all">
                <ArrowRight className="size-3.5" />
              </span>
            </Link>
          )}

          {/* Opción 2: Vista Administrador */}
          {currentView === 'admin' ? (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-indigo-500/10 text-indigo-300 font-semibold cursor-default mt-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-indigo-400" />
                <span>{rolLabel}</span>
              </div>
              <Check className="size-3.5 text-indigo-400" />
            </div>
          ) : (
            <Link
              href="/admin/estudiantes"
              onClick={() => {
                document.cookie = "edumin_active_view=admin; path=/; max-age=31536000; SameSite=Lax";
                handleLinkClick();
              }}
              className="flex items-center justify-between px-3 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 transition-colors font-medium mt-1 group"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-slate-400 group-hover:text-indigo-400 transition-colors" />
                <span>{rolLabel}</span>
              </div>
              <span className="flex items-center justify-center p-1 rounded-md text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 group-hover:bg-indigo-500/20 transition-all">
                <ArrowRight className="size-3.5" />
              </span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export default UserProfileCard;
