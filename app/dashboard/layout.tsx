'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Home, BookOpen, Award, LogOut, GraduationCap, Wallet, Menu, X, User, Lock, AlertCircle } from 'lucide-react';
import { createBrowserClient } from '@supabase/ssr';
import { cerrarSesionUsuario } from '@/lib/auth/logout';
import { ThemeProvider } from '@/context/theme-context';
import { ProfileProvider, useProfile, limpiarSesionLocal } from '@/context/profile-context';
import { InvitadoProvider, useInvitado } from '@/context/invitado-context';
import { esCookieInvitadoActiva } from '@/lib/invitado/sessionStore';
import { UserProfileCard } from '@/components/navigation/UserProfileCard';
import { ThemeMenuButton } from '@/components/navigation/ThemeMenuButton';
import { ModalCambioPassword } from '@/components/auth/modal-cambio-password';
import { BirthdayModal } from '@/components/common/BirthdayModal';

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { debeCambiarPassword, nombres, dni, marcarPasswordActualizada, tieneDeudaVencida, cuentaDesactivada, paqueteVencido } = useProfile();
  const { esInvitado, cerrarSesionInvitado, mostrarAvisoBloqueado } = useInvitado();

  const RUTAS_RESTRINGIDAS_SET = new Set([
    '/dashboard/diplomados',
    '/dashboard/cursos',
    '/dashboard/certificados',
    '/dashboard/canjear',
    '/dashboard/reproductor'
  ]);

  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  useEffect(() => {
    setMobileMenuOpen(false);

    // En modo invitado no exigimos sesión de Supabase Auth
    if (esCookieInvitadoActiva()) {
      const rutasBloqueadasInvitado = ['/dashboard/pagos', '/dashboard/perfil'];
      if (rutasBloqueadasInvitado.some((r) => pathname === r || pathname.startsWith(r + '/'))) {
        mostrarAvisoBloqueado();
        router.replace('/dashboard');
      }
    } else {
      // Verificar sesión activa en cliente
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (!user) {
          router.replace('/login');
        }
      });

      // Si la cuenta fue desactivada o el periodo del paquete venció, cerrar sesión y expulsar al login
      if (cuentaDesactivada || paqueteVencido) {
        limpiarSesionLocal();
        supabase.auth.signOut().finally(() => {
          router.replace(`/login?error=${cuentaDesactivada ? 'cuenta_desactivada' : 'paquete_vencido'}`);
        });
        return;
      }

      // Si el estudiante tiene cuotas vencidas, restringir acceso a secciones académicas
      if (tieneDeudaVencida) {
        const intentaAcceder = Array.from(RUTAS_RESTRINGIDAS_SET).some(
          r => pathname === r || pathname.startsWith(r + '/')
        );
        if (intentaAcceder) {
          router.replace('/dashboard/pagos?bloqueado=deuda');
        }
      }
    }

    const TITLES_MAP: Record<string, string> = {
      '/dashboard': 'Inicio',
      '/dashboard/diplomados': 'Mis diplomados',
      '/dashboard/cursos': 'Mis cursos',
      '/dashboard/certificados': 'Mis certificados',
      '/dashboard/pagos': 'Mis pagos',
      '/dashboard/perfil': 'Mi perfil',
      '/dashboard/canjear': 'Canjear código',
      '/dashboard/reproductor': 'Reproductor',
    };

    if (TITLES_MAP[pathname]) {
      document.title = `${TITLES_MAP[pathname]} | EDUMIN`;
    }
  }, [pathname, router, tieneDeudaVencida, cuentaDesactivada, paqueteVencido]);

  const handleLogout = async () => {
    if (esInvitado || esCookieInvitadoActiva()) {
      await cerrarSesionInvitado();
      router.replace('/login');
      return;
    }
    await cerrarSesionUsuario(router);
  };

  const menuItems = [
    { name: 'Inicio', path: '/dashboard', icon: Home },
    { name: 'Mis diplomados', path: '/dashboard/diplomados', icon: GraduationCap },
    { name: 'Mis cursos', path: '/dashboard/cursos', icon: BookOpen },
    { name: 'Mis certificados', path: '/dashboard/certificados', icon: Award },
    { name: 'Mis pagos', path: '/dashboard/pagos', icon: Wallet },
    { name: 'Mi perfil', path: '/dashboard/perfil', icon: User },
  ];

  const RUTAS_BLOQUEADAS_INVITADO = new Set(['/dashboard/pagos', '/dashboard/perfil']);

  return (
    <div 
      className="min-h-screen md:h-screen md:overflow-hidden flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200"
      suppressHydrationWarning
    >
      {/* Header Móvil (solo visible en pantallas < md) */}
      <header className="md:hidden bg-slate-950 text-slate-100 border-b border-slate-900 px-4 py-3 flex items-center justify-between sticky top-0 z-30 shrink-0">
        <Link href="/dashboard" className="flex items-center gap-2">
          <img 
            src="/logo-blanco.png" 
            alt="Edumin Logo" 
            className="h-9 w-auto object-contain" 
          />
        </Link>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Abrir menú"
            className="p-2 rounded-xl text-slate-300 hover:bg-white/10 hover:text-white transition-colors border border-white/10 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </header>

      {/* Overlay / Fondo Oscuro Translúcido para Móviles */}
      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-40 md:hidden transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Drawer Móvil Desplegable (Desliza desde la izquierda) */}
      <aside 
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-slate-950 text-slate-300 flex flex-col border-r border-slate-900 md:hidden transition-transform duration-300 ease-in-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header Logo Móvil */}
        <div className="px-4 py-2.5 border-b border-white/5 shrink-0 flex items-center justify-between">
          <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)} className="flex items-center">
            <img 
              src="/logo-blanco.png" 
              alt="Edumin Logo" 
              className="h-8 w-auto object-contain" 
            />
          </Link>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="p-1.5 rounded-xl text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tarjeta de Usuario Estudiante en Móvil */}
        <div className="p-2.5 border-b border-white/5 shrink-0">
          <UserProfileCard currentView="estudiante" onNavigate={() => setMobileMenuOpen(false)} />
        </div>

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto sidebar-scroll">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const esCanjearEnInicio = item.path === '/dashboard' && (pathname === '/dashboard/canjear' || pathname?.startsWith('/dashboard/canjear') || pathname === '/canjear');
            const isActive = pathname === item.path || esCanjearEnInicio;
            const isRestricted = !esInvitado && tieneDeudaVencida && RUTAS_RESTRINGIDAS_SET.has(item.path);
            const isInvitadoLocked = esInvitado && RUTAS_BLOQUEADAS_INVITADO.has(item.path);

            if (isInvitadoLocked) {
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => {
                    mostrarAvisoBloqueado();
                    if (setMobileMenuOpen) setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-transparent text-sm leading-5 font-medium hover:bg-white/5 hover:text-white text-slate-300 transition-colors duration-150 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-5 h-5 shrink-0 text-slate-500" />
                    <span className="truncate">{item.name}</span>
                  </div>
                </button>
              );
            }
            
            return (
              <Link 
                key={item.name} 
                href={isRestricted ? '/dashboard/pagos?bloqueado=deuda' : item.path}
                onClick={(e) => {
                  if (isRestricted) {
                    e.preventDefault();
                    router.push('/dashboard/pagos?bloqueado=deuda');
                  }
                  if (setMobileMenuOpen) setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border text-sm leading-5 transition-colors duration-150 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/50 ${
                  isActive 
                    ? 'bg-blue-600/15 text-blue-400 font-semibold border-blue-500/30' 
                    : 'border-transparent font-medium hover:bg-white/5 hover:text-white text-slate-300'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                  <span className="truncate">{item.name}</span>
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Footer del Drawer Móvil */}
        <div className="p-4 border-t border-white/5 shrink-0 flex items-center gap-2">
          <button 
            onClick={() => {
              setMobileMenuOpen(false);
              handleLogout();
            }}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-slate-400 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20 transition-colors border border-white/5 shadow-sm text-xs font-medium cursor-pointer outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-400/50"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>

          <ThemeMenuButton dropdownAlign="left" />
        </div>
      </aside>

      {/* Sidebar Oscuro Fijo en Pantalla para Escritorio (Desktop) */}
      <aside className="w-64 h-screen bg-slate-950 text-slate-300 flex flex-col hidden md:flex shrink-0 z-20 border-r border-slate-900 sticky top-0">
        {/* Header Logo Desktop */}
        <div className="px-4 py-3 flex items-center justify-start border-b border-white/5 shrink-0">
          <Link href="/dashboard" className="flex items-center">
            <img 
              src="/logo-blanco.png" 
              alt="Edumin Logo" 
              className="h-9 w-auto object-contain" 
            />
          </Link>
        </div>

        {/* Tarjeta Estudiante Desktop */}
        <div className="p-2.5 border-b border-white/5 shrink-0">
          <UserProfileCard currentView="estudiante" />
        </div>
        
        {/* Links de Navegación Scrollable */}
        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto sidebar-scroll">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const esCanjearEnInicio = item.path === '/dashboard' && (pathname === '/dashboard/canjear' || pathname?.startsWith('/dashboard/canjear') || pathname === '/canjear');
            const isActive = pathname === item.path || esCanjearEnInicio;
            const isRestricted = !esInvitado && tieneDeudaVencida && RUTAS_RESTRINGIDAS_SET.has(item.path);
            const isInvitadoLocked = esInvitado && RUTAS_BLOQUEADAS_INVITADO.has(item.path);

            if (isInvitadoLocked) {
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => mostrarAvisoBloqueado()}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-transparent text-sm leading-5 font-medium hover:bg-white/5 hover:text-white text-slate-300 transition-colors duration-150 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-5 h-5 shrink-0 text-slate-500" />
                    <span className="truncate">{item.name}</span>
                  </div>
                </button>
              );
            }
            
            return (
              <Link 
                key={item.name} 
                href={isRestricted ? '/dashboard/pagos?bloqueado=deuda' : item.path}
                onClick={(e) => {
                  if (isRestricted) {
                    e.preventDefault();
                    router.push('/dashboard/pagos?bloqueado=deuda');
                  }
                  if (setMobileMenuOpen) setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border text-sm leading-5 transition-colors duration-150 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/50 ${
                  isActive 
                    ? 'bg-blue-600/15 text-blue-400 font-semibold border-blue-500/30' 
                    : 'border-transparent font-medium hover:bg-white/5 hover:text-white text-slate-300'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                  <span className="truncate">{item.name}</span>
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Footer del Sidebar Desktop */}
        <div className="p-4 border-t border-white/5 shrink-0 flex items-center gap-2">
          <button 
            onClick={handleLogout}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-slate-400 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20 transition-colors border border-white/5 shadow-sm text-xs font-medium cursor-pointer outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-400/50"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>

          <ThemeMenuButton dropdownAlign="right" />
        </div>
      </aside>

      {/* Área Principal Dinámica (Sin la barra superior redundante) */}
      <div 
        className="flex-1 flex flex-col overflow-hidden min-w-0 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200"
        suppressHydrationWarning
      >
        <div className="flex-1 min-h-0 overflow-y-auto">
          {children}
        </div>
      </div>

      {/* Modal Flotante de Cambio / Confirmación de Contraseña */}
      {!esInvitado && debeCambiarPassword && (
        <ModalCambioPassword 
          nombres={nombres}
          dni={dni}
          onCompletado={marcarPasswordActualizada}
        />
      )}

      {/* Modal de cumpleaños (si coincide con la fecha actual y no está en modo invitado) */}
      {!esInvitado && !debeCambiarPassword && <BirthdayModal />}
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <InvitadoProvider>
        <ProfileProvider>
          <DashboardLayoutContent>{children}</DashboardLayoutContent>
        </ProfileProvider>
      </InvitadoProvider>
    </ThemeProvider>
  );
}