'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { 
  ShieldCheck, Users, BookOpen, Settings, LogOut,
  Activity, Award, UserCheck, Server, LayoutDashboard,
  Menu, X, Sun, Moon, Sparkles, FileQuestion, User, BarChart3, Code2, ClipboardList
} from 'lucide-react';
import { createBrowserClient } from '@supabase/ssr';
import { cerrarSesionUsuario } from '@/lib/auth/logout';
import { useTheme } from '@/context/theme-context';
import { UserProfileCard } from '@/components/navigation/UserProfileCard';
import { ThemeMenuButton } from '@/components/navigation/ThemeMenuButton';
import { useProfile } from '@/context/profile-context';

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  exact?: boolean;
}

export interface NavGroup {
  categoria: string;
  items: NavItem[];
}

export default function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { esOscuro, mounted, toggleTema } = useTheme();
  const { role } = useProfile();
  const [mobileOpen, setMobileOpen] = useState(false);

  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  useEffect(() => {
    setMobileOpen(false);

    const adminTitles: Record<string, string> = {
      '/admin': 'Dashboard y Finanzas 360°',
      '/admin/catalogo': 'Catálogo',
      '/admin/examenes': 'Evaluaciones',
      '/admin/estudiantes': 'Estudiantes',
      '/admin/certificaciones': 'Certificaciones',
      '/admin/encuestas': 'Encuestas',
      '/admin/alumnos-riesgo': 'Alumnos en Riesgo',
      '/admin/resultados': 'Resultados y Métricas',
      '/admin/reportes': 'Reportes y datos',
      '/admin/auditoria': 'Auditoría y Webhooks',
      '/admin/configuracion': 'Configuración y Roles',
      '/admin/desarrolladores': 'APIs y Desarrolladores',
      '/admin/perfil': 'Mi perfil',
    };

    if (adminTitles[pathname]) {
      document.title = `${adminTitles[pathname]} | EDUMIN Admin`;
    }
  }, [pathname]);

  const handleLogout = async () => {
    await cerrarSesionUsuario(router);
  };

  // Grupos de navegación estructurados por categoría (Opción B: SaaS EdTech)
  const navGroups: NavGroup[] = [
    {
      categoria: 'Gestión académica',
      items: [
        {
          href: '/admin/estudiantes',
          label: 'Estudiantes',
          icon: UserCheck,
          color: 'text-emerald-400'
        },
        {
          href: '/admin/catalogo',
          label: 'Catálogo',
          icon: BookOpen,
          color: 'text-indigo-400'
        },
        {
          href: '/admin/examenes',
          label: 'Evaluaciones',
          icon: FileQuestion,
          color: 'text-purple-400'
        },
        {
          href: '/admin/certificaciones',
          label: 'Certificaciones',
          icon: Award,
          color: 'text-amber-400'
        },
        {
          href: '/admin/encuestas',
          label: 'Encuestas',
          icon: ClipboardList,
          color: 'text-sky-400'
        }
      ]
    },
    {
      categoria: 'Finanzas y retención',
      items: [
        {
          href: '/admin',
          label: 'Dashboard y finanzas 360°',
          icon: LayoutDashboard,
          color: 'text-indigo-400',
          exact: true
        },
        {
          href: '/admin/alumnos-riesgo',
          label: 'Alumnos en riesgo (deserción)',
          icon: Users,
          color: 'text-rose-400'
        }
      ]
    },
    {
      categoria: 'Informes y datos',
      items: [
        {
          href: '/admin/resultados',
          label: 'Resultados',
          icon: BarChart3,
          color: 'text-cyan-400'
        },
        {
          href: '/admin/reportes',
          label: 'Reportes y datos (Excel / CSV)',
          icon: Server,
          color: 'text-sky-400'
        }
      ]
    },
    {
      categoria: 'Sistema y seguridad',
      items: [
        {
          href: '/admin/auditoria',
          label: 'Auditoría y webhooks n8n',
          icon: Activity,
          color: 'text-teal-400'
        },
        {
          href: '/admin/configuracion',
          label: 'Configuración y roles (RBAC)',
          icon: Settings,
          color: 'text-slate-400'
        },
        {
          href: '/admin/personalizacion',
          label: 'Personalización',
          icon: Sparkles,
          color: 'text-violet-400'
        },
        {
          href: '/admin/desarrolladores',
          label: 'APIs y desarrolladores',
          icon: Code2,
          color: 'text-amber-400'
        }
      ]
    },
    {
      categoria: 'Mi cuenta',
      items: [
        {
          href: '/admin/perfil',
          label: 'Mi perfil',
          icon: User,
          color: 'text-indigo-400',
          exact: true
        }
      ]
    }
  ];


  // Filtrar grupos de navegación según permisos del rol administrativo:
  // - SUPERADMIN: Todos los módulos del sidebar
  // - ADMIN: Gestión académica, Finanzas y retención, Informes y datos
  // - FINANCIERO: Exclusivamente Finanzas y retención
  const navGroupsFiltrados = navGroups.map(group => {
    if (role === 'FINANCIERO') {
      if (group.categoria !== 'Finanzas y retención' && group.categoria !== 'Mi cuenta') return null;
    } else if (role === 'ADMIN') {
      if (group.categoria === 'Sistema y seguridad') return null;
    }
    return group;
  }).filter(Boolean) as NavGroup[];

  return (
    <>
      {/* Header Móvil (Pantallas < md) */}
      <header className="md:hidden bg-slate-950 text-slate-100 border-b border-slate-900 px-4 py-3 flex items-center justify-between sticky top-0 z-40 w-full shrink-0">
        <Link href="/admin" className="flex items-center">
          <img 
            src="/logo-blanco.png" 
            alt="Edumin Logo" 
            className="h-9 w-auto object-contain" 
          />
        </Link>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Abrir menú"
            className="p-2 rounded-xl text-slate-300 hover:bg-white/10 hover:text-white transition-colors border border-white/10 cursor-pointer"
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </header>

      {/* Overlay Translúcido Móvil */}
      {mobileOpen && (
        <div 
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 md:hidden transition-opacity"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar Drawer Móvil */}
      <aside 
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-slate-950 text-slate-300 flex flex-col border-r border-slate-900 md:hidden transition-transform duration-300 ease-in-out ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-4 py-2.5 border-b border-white/5 shrink-0 flex items-center justify-between">
          <Link href="/admin/estudiantes" onClick={() => setMobileOpen(false)} className="flex items-center">
            <img 
              src="/logo-blanco.png" 
              alt="Edumin Logo" 
              className="h-8 w-auto object-contain" 
            />
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-xl text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tarjeta de Usuario Admin en Móvil */}
        <div className="p-2.5 border-b border-white/5 shrink-0">
          <UserProfileCard currentView="admin" onNavigate={() => setMobileOpen(false)} />
        </div>

        <nav className="flex-1 p-2.5 space-y-3 overflow-y-auto sidebar-scroll">
          {navGroupsFiltrados.map((grupo) => (
            <div key={grupo.categoria} className="space-y-1">
              <div className="px-3 pt-1 pb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                {grupo.categoria}
              </div>
              <div className="space-y-1">
                {grupo.items.map((item) => {
                  const isActive = item.exact 
                    ? pathname === item.href 
                    : pathname.startsWith(item.href);
                  
                  const IconComponent = item.icon;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-colors duration-150 text-xs font-bold outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-400/50 ${
                        isActive 
                          ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30' 
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <IconComponent className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : item.color}`} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer del Drawer Móvil */}
        <div className="p-4 border-t border-white/5 shrink-0 flex items-center gap-2">
          <button 
            onClick={() => {
              setMobileOpen(false);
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

      {/* Sidebar Fijo Desktop */}
      <aside className="w-64 h-screen bg-slate-950 text-slate-300 flex flex-col hidden md:flex shrink-0 z-20 border-r border-slate-900 sticky top-0">
        {/* Header Logo Desktop */}
        <div className="px-4 py-3 flex items-center justify-start border-b border-white/5 shrink-0">
          <Link href="/admin/estudiantes" className="flex items-center">
            <img 
              src="/logo-blanco.png" 
              alt="Edumin Logo" 
              className="h-9 w-auto object-contain" 
            />
          </Link>
        </div>

        {/* Tarjeta Admin Desktop */}
        <div className="p-2.5 border-b border-white/5 shrink-0">
          <UserProfileCard currentView="admin" />
        </div>
        
        {/* Navegación Desktop Categorizada */}
        <nav className="flex-1 p-2.5 space-y-3 overflow-y-auto sidebar-scroll">
          {navGroupsFiltrados.map((grupo) => (
            <div key={grupo.categoria} className="space-y-1">
              <div className="px-3 pt-1 pb-1 text-[10px] font-black uppercase tracking-wider text-slate-400/80 dark:text-slate-500">
                {grupo.categoria}
              </div>
              <div className="space-y-1">
                {grupo.items.map((item) => {
                  const isActive = item.exact 
                    ? pathname === item.href 
                    : pathname.startsWith(item.href);
                  
                  const IconComponent = item.icon;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl transition-colors duration-150 text-xs font-bold outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-400/50 ${
                        isActive 
                          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30' 
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <IconComponent className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : item.color}`} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer Logout Desktop con Selector de Tema */}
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
    </>
  );
}
