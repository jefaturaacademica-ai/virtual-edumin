'use client';

import React, { useState, useEffect } from 'react';
import { 
  CreditCard, ShieldCheck, Users, BookOpen, Settings, LogOut,
  Activity, CheckCircle2, AlertCircle, Search, UserCheck, Layers, Award, Save, RefreshCw, Server,
  GraduationCap, Eye, ExternalLink, Database, Sparkles, Check, Plus, Trash2, Info, ArrowRightLeft, Edit3, X, Upload, History, Image as ImageIcon, ChevronDown, ChevronUp
} from 'lucide-react';
import { createBrowserClient } from '@supabase/ssr';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AdminSidebar from '@/components/admin/admin-sidebar';
import { useTabSlug } from '@/lib/hooks/useTabSlug';
import { fetchWithClientCache } from '@/lib/utils/clientCache';
import { LoginPersonalizacionTab } from '@/components/admin/configuracion/LoginPersonalizacionTab';
import { PaqueteDefinicion, PaqueteItemDefecto } from '@/lib/types/paquetes';
import { PermisosRolesTab } from '@/components/admin/configuracion/PermisosRolesTab';
import { AsignarRolesModal } from '@/components/admin/configuracion/AsignarRolesModal';
import { SimuladorInvitadoTab } from '@/components/admin/configuracion/SimuladorInvitadoTab';
import { RolePermisoDefinicion, ROLES_PREDEFINIDOS } from '@/lib/types/roles';


export default function ConfiguracionRolesPage({ initialTab }: { initialTab?: 'rbac' | 'permisos' | 'paquetes' | 'simulador' | 'login' | 'portada' }) {
  const [activeTab, setActiveTab] = useTabSlug<'rbac' | 'permisos' | 'paquetes' | 'simulador' | 'login' | 'portada'>('rbac', ['rbac', 'permisos', 'paquetes', 'simulador', 'login', 'portada'] as const, 'tab', initialTab);
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  // Configuración de roles y permisos
  const [rolesConfig, setRolesConfig] = useState<Record<string, RolePermisoDefinicion>>(ROLES_PREDEFINIDOS);
  const [guardandoRolId, setGuardandoRolId] = useState<string | null>(null);
  const [usuarioParaAsignar, setUsuarioParaAsignar] = useState<any | null>(null);

  
  // Estado para la configuración de plantillas de paquetes (desde Supabase)
  const [paquetesConfig, setPaquetesConfig] = useState<Record<string, PaqueteDefinicion>>({});
  const [cargandoPaquetes, setCargandoPaquetes] = useState(true);
  const [guardandoPaquetes, setGuardandoPaquetes] = useState(false);
  const [guardandoPaqueteId, setGuardandoPaqueteId] = useState<string | null>(null);
  const [codigosEditados, setCodigosEditados] = useState<Record<string, string>>({});
  const [busquedaPaquete, setBusquedaPaquete] = useState('');
  const [filtroTipoPaquete, setFiltroTipoPaquete] = useState<'todos' | 'base' | 'personalizados' | 'solo_cursos'>('todos');
  const [paqueteEditandoId, setPaqueteEditandoId] = useState<string | null>(null);
  const [mostrarResumenCreditos, setMostrarResumenCreditos] = useState(false);
  const [pasoGuiaCreditos, setPasoGuiaCreditos] = useState<1 | 2 | 3>(1);

  // Modal / Formulario para crear un nuevo paquete personalizado
  const [mostrarModalNuevoPaquete, setMostrarModalNuevoPaquete] = useState(false);
  const [nuevoPkgId, setNuevoPkgId] = useState('');
  const [nuevoPkgNombre, setNuevoPkgNombre] = useState('');
  const [nuevoPkgDescripcion, setNuevoPkgDescripcion] = useState('');
  const [nuevoPkgPrecioContado, setNuevoPkgPrecioContado] = useState(0);
  const [nuevoPkgCuotas, setNuevoPkgCuotas] = useState(1);
  const [nuevoPkgCreditosDip, setNuevoPkgCreditosDip] = useState(1);
  const [nuevoPkgCreditosCur, setNuevoPkgCreditosCur] = useState(3);
  const [nuevoPkgDuracionMeses, setNuevoPkgDuracionMeses] = useState(12);
  const [nuevoPkgDiplomadosRenovables, setNuevoPkgDiplomadosRenovables] = useState(false);
  const [nuevoPkgIncluyeModulares, setNuevoPkgIncluyeModulares] = useState(true);
  const [nuevoPkgCertCip, setNuevoPkgCertCip] = useState(false);
  const [nuevoPkgCertInternacional, setNuevoPkgCertInternacional] = useState(false);
  const [nuevoPkgBolsaRegular, setNuevoPkgBolsaRegular] = useState(true);
  const [nuevoPkgBolsaExclusiva, setNuevoPkgBolsaExclusiva] = useState(false);
  const [nuevoPkgDreambuilder, setNuevoPkgDreambuilder] = useState(true);
  const [nuevoPkgCursosDefecto, setNuevoPkgCursosDefecto] = useState<PaqueteItemDefecto[]>([]);
  const [nuevoPkgDiplomadosDefecto, setNuevoPkgDiplomadosDefecto] = useState<PaqueteItemDefecto[]>([]);
  const [nuevoPkgUsarDefecto, setNuevoPkgUsarDefecto] = useState(false);
  const [editUsarDefecto, setEditUsarDefecto] = useState<Record<string, boolean>>({});
  const [cursosCatalogo, setCursosCatalogo] = useState<PaqueteItemDefecto[]>([]);
  const [diplomadosCatalogo, setDiplomadosCatalogo] = useState<PaqueteItemDefecto[]>([]);

  // Configuración de bienvenida para el Dashboard de estudiantes
  const [bienvenidaPlantilla, setBienvenidaPlantilla] = useState('¡Hola, {nombre}, bienvenido a tu portal de especialización ejecutiva!');
  const [bienvenidaFondo, setBienvenidaFondo] = useState('https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80');
  const [guardandoBienvenida, setGuardandoBienvenida] = useState(false);
  const [subiendoImagenPortada, setSubiendoImagenPortada] = useState(false);
  const [historialSaludos, setHistorialSaludos] = useState<Array<{ id: string; mensajePlantilla: string; imagenFondo: string; fecha: string }>>([]);
  const [historialImagenes, setHistorialImagenes] = useState<Array<{ id: string; url: string; nombre: string; fecha: string }>>([]);

  const router = useRouter();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  useEffect(() => {
    cargarUsuarios();
    cargarConfigRoles();
    cargarConfigPaquetes();
    cargarConfigBienvenida();
    cargarCursosCatalogo();
  }, []);

  const cargarCursosCatalogo = async () => {
    try {
      const data = await fetchWithClientCache('/api/admin/catalogo');
      if (data) {
        const listaCursos = Array.isArray(data.cursosEspecializacion)
          ? data.cursosEspecializacion
          : (Array.isArray(data.cursos) ? data.cursos : []);
        setCursosCatalogo(
          listaCursos
            .filter((c: any) => c && (c.id || c.codigo) && (c.titulo || c.nombre))
            .map((c: any) => ({
              id: String(c.id || c.codigo),
              codigo: c.codigo ? String(c.codigo) : undefined,
              titulo: String(c.titulo || c.nombre).trim(),
            }))
        );
        const listaDips = Array.isArray(data.diplomados) ? data.diplomados : [];
        setDiplomadosCatalogo(
          listaDips
            .filter((d: any) => d && (d.id || d.slug || d.codigo) && (d.titulo || d.nombre))
            .map((d: any) => ({
              id: String(d.slug || d.id || d.codigo),
              codigo: d.codigo ? String(d.codigo) : undefined,
              titulo: String(d.titulo || d.nombre).trim().toUpperCase(),
            }))
        );
      }
    } catch (e) {
      console.error('Error cargando catálogo:', e);
    }
  };

  const cargarConfigBienvenida = async () => {
    try {
      const data = await fetchWithClientCache('/api/admin/configuracion-bienvenida');
      if (data?.config) {
        if (data.config.mensajePlantilla) setBienvenidaPlantilla(data.config.mensajePlantilla);
        if (data.config.imagenFondo) setBienvenidaFondo(data.config.imagenFondo);
        if (Array.isArray(data.config.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
        if (Array.isArray(data.config.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
      }
    } catch (e) {
      console.error('Error cargando bienvenida:', e);
    }
  };

  const guardarConfigBienvenida = async () => {
    setGuardandoBienvenida(true);
    try {
      const res = await fetch('/api/admin/configuracion-bienvenida', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mensajePlantilla: bienvenidaPlantilla,
          imagenFondo: bienvenidaFondo
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.config?.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
        if (Array.isArray(data.config?.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
        setMensajeExito('¡Mensaje de bienvenida y portada del estudiante actualizados con éxito!');
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        alert('No se pudo guardar la configuración de bienvenida.');
      }
    } catch (e) {
      console.error(e);
      alert('Error al guardar configuración de bienvenida.');
    } finally {
      setGuardandoBienvenida(false);
    }
  };

  const handleSubirImagenPortada = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubiendoImagenPortada(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/admin/configuracion-bienvenida/upload-imagen', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setBienvenidaFondo(data.url);
        if (Array.isArray(data.historialImagenes)) setHistorialImagenes(data.historialImagenes);
        setMensajeExito('Imagen subida a Supabase Storage y seleccionada en la vista previa.');
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        alert(data.error || 'No se pudo subir la imagen.');
      }
    } catch (err) {
      console.error(err);
      alert('Error al subir imagen de portada.');
    } finally {
      setSubiendoImagenPortada(false);
      e.target.value = '';
    }
  };

  const handleEliminarHistorialBienvenida = async (tipo: 'saludo' | 'imagen', id: string) => {
    try {
      const res = await fetch(`/api/admin/configuracion-bienvenida?tipo=${tipo}&id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.config?.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
        if (Array.isArray(data.config?.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
      }
    } catch {
      // silencioso
    }
  };

  const cargarUsuarios = async () => {
    setCargando(true);
    try {
      const res = await fetch('/api/admin/roles');
      if (res.ok) {
        const data = await res.json();
        setUsuarios(Array.isArray(data.usuarios) ? data.usuarios : []);
      }
    } catch (e) {
      console.error('Error cargando usuarios:', e);
    } finally {
      setCargando(false);
    }
  };

  const cargarConfigPaquetes = async () => {
    setCargandoPaquetes(true);
    try {
      const res = await fetch('/api/admin/configuracion-paquetes');
      if (res.ok) {
        const data = await res.json();
        if (data.paquetes && typeof data.paquetes === 'object') {
          setPaquetesConfig(data.paquetes);
        }
      }
    } catch (e) {
      console.error('Error cargando configuración de paquetes:', e);
    } finally {
      setCargandoPaquetes(false);
    }
  };

  const cambiarRolUsuario = async (userId: string, nuevoRol: string) => {
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role: nuevoRol })
      });

      if (res.ok) {
        setUsuarios(prev => prev.map(u => {
          if (u.id === userId) {
            const activeRoles = ['ESTUDIANTE'];
            if (nuevoRol === 'ADMIN') activeRoles.push('ADMIN');
            else if (nuevoRol === 'SUPERADMIN') activeRoles.push('SUPERADMIN');
            else if (nuevoRol === 'DOCENTE') activeRoles.push('DOCENTE');
            return {
              ...u,
              role: nuevoRol,
              roles: activeRoles,
              esDual: nuevoRol === 'ADMIN' || nuevoRol === 'SUPERADMIN'
            };
          }
          return u;
        }));
        const labelExito = nuevoRol === 'ADMIN' 
          ? 'Estudiante + Administrador (Acceso dual activado)' 
          : nuevoRol === 'ESTUDIANTE' 
          ? 'Estudiante (Acceso a campus únicamente)' 
          : nuevoRol;
        setMensajeExito(`¡Permisos actualizados con éxito: ${labelExito}!`);
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        alert('No se pudo actualizar el rol en la base de datos.');
      }
    } catch (e) {
      console.error(e);
      alert('Error de comunicación con el servidor.');
    }
  };

  
  const cargarConfigRoles = async () => {
    try {
      const res = await fetch('/api/admin/roles-config');
      if (res.ok) {
        const data = await res.json();
        if (data.roles) setRolesConfig(data.roles);
      }
    } catch (e) {
      console.error('Error cargando roles config:', e);
    }
  };

  const handleGuardarPermisosRol = async (rolId: string, modulos: string[]) => {
    setGuardandoRolId(rolId);
    try {
      const updated = {
        ...rolesConfig,
        [rolId]: {
          ...rolesConfig[rolId],
          modulosPermitidos: modulos
        }
      };
      setRolesConfig(updated);

      const res = await fetch('/api/admin/roles-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roles: updated })
      });

      if (res.ok) {
        setMensajeExito(`¡Permisos de ${rolesConfig[rolId]?.nombre || rolId} guardados exitosamente!`);
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        alert('No se pudieron guardar los permisos.');
      }
    } catch (e) {
      console.error(e);
      alert('Error de red al guardar permisos.');
    } finally {
      setGuardandoRolId(null);
    }
  };

  const handleCrearNuevoRol = async (nuevoRol: RolePermisoDefinicion) => {
    const updated = {
      ...rolesConfig,
      [nuevoRol.id]: nuevoRol
    };
    setRolesConfig(updated);

    const res = await fetch('/api/admin/roles-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roles: updated })
    });

    if (res.ok) {
      setMensajeExito(`¡Rol ${nuevoRol.nombre} creado y disponible para asignación!`);
      setTimeout(() => setMensajeExito(null), 4000);
    }
  };

  const handleEliminarRol = async (rolId: string) => {
    if (rolesConfig[rolId]?.esSistema) {
      alert('No se pueden eliminar los roles base del sistema.');
      return;
    }
    if (!confirm(`¿Eliminar el rol "${rolesConfig[rolId]?.nombre || rolId}"?`)) return;

    const copy = { ...rolesConfig };
    delete copy[rolId];
    setRolesConfig(copy);

    await fetch('/api/admin/roles-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roles: copy })
    });

    setMensajeExito('Rol eliminado correctamente.');
    setTimeout(() => setMensajeExito(null), 4000);
  };

  const handleSuccessAsignarRoles = (userId: string, rolAdmin: string | null, rolAcad: string | null) => {
    setUsuarios(prev => prev.map(u => {
      if (u.id === userId) {
        const rolesActivos: string[] = [];
        if (rolAdmin) {
          rolesActivos.push(rolesConfig[rolAdmin]?.nombre || rolAdmin);
        }
        if (rolAcad) {
          rolesActivos.push(rolAcad === 'DOCENTE' ? 'Docente' : 'Estudiante');
        }
        return {
          ...u,
          rolAdministrativo: rolAdmin,
          rolAcademico: rolAcad,
          rolesActivos,
          esDual: Boolean(rolAdmin && rolAcad)
        };
      }
      return u;
    }));

    setUsuarioParaAsignar(null);
    setMensajeExito('¡Roles de usuario actualizados correctamente!');
    setTimeout(() => setMensajeExito(null), 4000);
  };

  const guardarPaqueteIndividual = async (pkgId: string) => {
    const pkgActual = paquetesConfig[pkgId];
    if (!pkgActual) return;

    setGuardandoPaqueteId(pkgId);
    try {
      const res = await fetch('/api/admin/configuracion-paquetes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paquetes: paquetesConfig })
      });

      if (res.ok) {
        const nombrePkg = pkgActual.nombre || pkgId;
        setPaqueteEditandoId(null);
        setMensajeExito(`¡${nombrePkg} guardado con éxito!`);
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        alert('No se pudo guardar el paquete.');
      }
    } catch (e) {
      console.error('Error guardando paquete:', e);
      alert('Error de red al guardar el paquete.');
    } finally {
      setGuardandoPaqueteId(null);
    }
  };

  const guardarConfigPaquetes = async () => {
    setGuardandoPaquetes(true);
    try {
      const res = await fetch('/api/admin/configuracion-paquetes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paquetes: paquetesConfig })
      });

      if (res.ok) {
        setMensajeExito('¡Plantillas de paquetes actualizadas y guardadas con éxito!');
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        alert('No se pudo guardar la configuración de paquetes.');
      }
    } catch (e) {
      console.error('Error guardando paquetes:', e);
      alert('Error de red al guardar paquetes.');
    } finally {
      setGuardandoPaquetes(false);
    }
  };

  const handleCrearNuevoPaquete = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = nuevoPkgId.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    if (!cleanId) {
      alert('Por favor ingrese un identificador válido para el paquete (Ej: BECA, CORPORATIVO)');
      return;
    }

    const dipNum = Math.max(0, Number.isFinite(Number(nuevoPkgCreditosDip)) ? Number(nuevoPkgCreditosDip) : 0);
    const curNum = Math.max(0, Number.isFinite(Number(nuevoPkgCreditosCur)) ? Number(nuevoPkgCreditosCur) : 0);
    const cursosDefList = dipNum === 0 && curNum > 0 ? nuevoPkgCursosDefecto.slice(0, curNum) : [];
    const dipsDefList = curNum === 0 && dipNum > 0 ? nuevoPkgDiplomadosDefecto.slice(0, dipNum) : [];
    const itemsDefObj = (cursosDefList.length > 0 || dipsDefList.length > 0)
      ? { cursos: cursosDefList, diplomados: dipsDefList }
      : null;

    const nuevoPaquete: PaqueteDefinicion = {
      id: cleanId,
      nombre: nuevoPkgNombre.trim() || `Paquete ${cleanId}`,
      descripcion: nuevoPkgDescripcion.trim() || 'Paquete personalizado configurado desde administración.',
      precioContado: Number(nuevoPkgPrecioContado) || 0,
      cuotasSugeridas: Math.max(1, Number(nuevoPkgCuotas) || 1),
      creditosDiplomados: dipNum,
      creditosCursos: curNum,
      duracionMeses: Math.max(1, Number(nuevoPkgDuracionMeses) || 12),
      diplomadosRenovables: dipNum > 0 ? Boolean(nuevoPkgDiplomadosRenovables) : false,
      incluyeModulares: dipNum > 0 ? Boolean(nuevoPkgIncluyeModulares) : false,
      certCip: Boolean(nuevoPkgCertCip),
      certInternacional: Boolean(nuevoPkgCertInternacional),
      bolsaTrabajoRegular: Boolean(nuevoPkgBolsaRegular),
      bolsaTrabajoExclusiva: Boolean(nuevoPkgBolsaExclusiva),
      dreambuilder: Boolean(nuevoPkgDreambuilder),
      esPersonalizado: true,
      ...(cursosDefList[0] ? { cursoPorDefecto: cursosDefList[0] } : {}),
      ...(itemsDefObj ? { itemsPorDefecto: itemsDefObj } : {}),
    };

    const updated = {
      ...paquetesConfig,
      [cleanId]: nuevoPaquete
    };

    setGuardandoPaquetes(true);
    try {
      const res = await fetch('/api/admin/configuracion-paquetes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paquetes: updated })
      });
      if (!res.ok) {
        alert('No se pudo guardar el nuevo paquete. Intenta nuevamente.');
        return;
      }

      setPaquetesConfig(updated);
      setMostrarModalNuevoPaquete(false);
      setNuevoPkgId('');
      setNuevoPkgNombre('');
      setNuevoPkgDescripcion('');
      setNuevoPkgPrecioContado(0);
      setNuevoPkgCreditosDip(1);
      setNuevoPkgCreditosCur(3);
      setNuevoPkgDuracionMeses(12);
      setNuevoPkgDiplomadosRenovables(false);
      setNuevoPkgIncluyeModulares(true);
      setNuevoPkgCursosDefecto([]);
      setNuevoPkgDiplomadosDefecto([]);
      setNuevoPkgUsarDefecto(false);

      setMensajeExito(`¡Paquete ${cleanId} creado y guardado con éxito!`);
      setTimeout(() => setMensajeExito(null), 4000);
    } catch (err) {
      console.error('Error creando paquete:', err);
      alert('Error de red al guardar el nuevo paquete.');
    } finally {
      setGuardandoPaquetes(false);
    }
  };

  const handleEliminarPaquetePersonalizado = async (pkgId: string) => {
    if (['COMPLETO', 'FULL', 'ILIMITADO'].includes(pkgId)) {
      alert('Los paquetes base COMPLETO, FULL e ILIMITADO no se pueden eliminar.');
      return;
    }

    if (confirm(`¿Estás seguro de eliminar el paquete "${pkgId}"?`)) {
      const copy = { ...paquetesConfig };
      delete copy[pkgId];

      setGuardandoPaquetes(true);
      try {
        const res = await fetch('/api/admin/configuracion-paquetes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paquetes: copy })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          alert(errData.error || 'No se pudo eliminar el paquete.');
          return;
        }
        setPaquetesConfig(copy);
        setMensajeExito(`Paquete ${pkgId} eliminado correctamente.`);
        setTimeout(() => setMensajeExito(null), 4000);
      } catch (err) {
        console.error('Error eliminando paquete:', err);
        alert('Error de red al eliminar el paquete.');
      } finally {
        setGuardandoPaquetes(false);
      }
    }
  };

  const usuariosFiltrados = usuarios.filter(u => {
    const q = busqueda.toLowerCase().trim();
    if (!q) return true;
    const nom = `${u.nombres || ''} ${u.apellidos || ''}`.toLowerCase();
    const dni = (u.numero_documento || '').toLowerCase();
    const mail = (u.email || '').toLowerCase();
    const rol = [
      u.roles?.administrativo || '',
      u.roles?.academico || '',
      ...(Array.isArray(u.rolesActivos) ? u.rolesActivos : []),
      u.role || '',
    ].join(' ').toLowerCase();
    const pkg = (u.paquete_adquirido || '').toLowerCase();
    const esDual = Boolean(u.esDual || u.roles?.administrativo);
    const matchDual = esDual && (q.includes('dual') || q.includes('admin') || q.includes('estudiante') || q.includes('selector'));
    return nom.includes(q) || dni.includes(q) || mail.includes(q) || rol.includes(q) || pkg.includes(q) || matchDual;
  });

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col md:flex-row font-sans relative transition-colors">
      
      {/* Sidebar Unificado */}
      <AdminSidebar />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0 h-full">
        
        <main className="flex-1 p-4 sm:p-8 overflow-y-auto z-10 min-w-0">
          <div className="max-w-7xl mx-auto space-y-6">

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1 tracking-tight">
                Configuración y Roles (RBAC)
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Administración de accesos de personal institucional, plantillas de paquetes y banners de acceso.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={cargarUsuarios}
                disabled={cargando}
                className="bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 px-4 py-2.5 rounded-xl font-bold text-xs shadow-sm transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
                Actualizar lista ({usuarios.length})
              </button>
            </div>
          </div>

          {/* Notificación de Éxito */}
          {mensajeExito && (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-2xl flex items-center gap-3 text-xs font-semibold animate-in fade-in duration-300">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{mensajeExito}</span>
            </div>
          )}

          {/* Pestañas de Navegación */}
          <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2 overflow-x-auto">
            <button
              onClick={() => setActiveTab('rbac')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${activeTab === 'rbac' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            >
              <Users className="w-4 h-4" /> Directorio de Usuarios y Roles ({usuarios.length})
            </button>
            
            <button
              onClick={() => setActiveTab('permisos')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${activeTab === 'permisos' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            >
              <ShieldCheck className="w-4 h-4" /> Permisos y roles del sistema ({Object.keys(rolesConfig).length})
            </button>

            <button
              onClick={() => setActiveTab('paquetes')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${activeTab === 'paquetes' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            >
              <Layers className="w-4 h-4" /> Configuración de paquetes y créditos ({Object.keys(paquetesConfig).length})
            </button>
            <button
              onClick={() => setActiveTab('simulador')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${activeTab === 'simulador' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            >
              <Eye className="w-4 h-4" /> Simulador e invitado
            </button>
          </div>

          {/* CONTENIDOS DE LAS PESTAÑAS */}

          {activeTab === 'rbac' ? (
            /* TAB: GESTIÓN DE USUARIOS Y ROLES (RBAC) */
            <div className="space-y-4">
              
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Buscar por nombre, correo, DNI o rol..."
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Total usuarios: <span className="text-slate-900 dark:text-white font-black">{usuariosFiltrados.length}</span>
                  {usuarios.some(u => u.rolAdministrativo && u.rolAcademico) && (
                    <span className="ml-2 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px]">
                      {usuarios.filter(u => u.rolAdministrativo && u.rolAcademico).length} con acceso dual
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <th className="py-3 px-4">Usuario</th>
                        <th className="py-3 px-4">DNI / CE</th>
                        <th className="py-3 px-4">Correo Institucional</th>
                        <th className="py-3 px-4">Rol Administrativo</th>
                        <th className="py-3 px-4">Rol Académico</th>
                        <th className="py-3 px-4 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                      {usuariosFiltrados.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            No se encontraron usuarios con el criterio de búsqueda.
                          </td>
                        </tr>
                      ) : (
                        usuariosFiltrados.map((u) => {
                          const rolAdminDef = u.rolAdministrativo ? rolesConfig[u.rolAdministrativo] : null;
                          const nombreAdmin = rolAdminDef?.nombre || u.rolAdministrativo;

                          return (
                            <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                              <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                                {u.nombres} {u.apellidos}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-500">
                                {u.numero_documento}
                              </td>
                              <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                                {u.email}
                              </td>
                              <td className="py-3 px-4">
                                {u.rolAdministrativo ? (
                                  <span className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border ${
                                    u.rolAdministrativo === 'SUPERADMIN'
                                      ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800'
                                      : u.rolAdministrativo === 'FINANCIERO'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                      : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                                  }`}>
                                    {nombreAdmin}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-medium text-xs">Ninguno</span>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                {u.rolAcademico === 'ESTUDIANTE' ? (
                                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800">
                                    Estudiante
                                  </span>
                                ) : u.rolAcademico === 'DOCENTE' ? (
                                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                                    Docente
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-medium text-xs">Ninguno</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <button
                                  onClick={() => setUsuarioParaAsignar(u)}
                                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition cursor-pointer inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span>Asignar roles</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : activeTab === 'permisos' ? (
            /* TAB: CONFIGURACIÓN DE PERMISOS POR ROL */
            <PermisosRolesTab
              rolesConfig={rolesConfig}
              onGuardarPermisos={handleGuardarPermisosRol}
              onCrearNuevoRol={handleCrearNuevoRol}
              onEliminarRol={handleEliminarRol}
              guardandoRolId={guardandoRolId}
            />
          ) : activeTab === 'paquetes' ? (
            /* TAB: CONFIGURACIÓN DE PAQUETES Y CRÉDITOS */
            <div className="space-y-6">
              
              {/* Barra de cabecera con botón de agregar paquete */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">Plantillas maestras de paquetes</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Define las reglas comerciales, precios sugeridos y créditos otorgados. Lo que configures aquí se reflejará en la pantalla de matrícula de nuevo estudiante.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setMostrarModalNuevoPaquete(true)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl font-bold text-xs shadow-md transition inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Crear paquete personalizado
                  </button>
                </div>
              </div>

              {/* Resumen visual: cómo funcionan los paquetes por cuotas */}
              <div className="bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-900/70 rounded-3xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setMostrarResumenCreditos((prev) => !prev)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <Info className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        Cómo funcionan los créditos y el acceso a clases según las cuotas
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Resumen de qué puede canjear el alumno, qué clases se le abren y cuándo obtiene sus certificados.
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 shrink-0">
                    {mostrarResumenCreditos ? 'Ocultar' : 'Ver guía'}
                    {mostrarResumenCreditos ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>

                {mostrarResumenCreditos && (
                  <div className="px-5 pb-5 pt-3 border-t border-indigo-200/60 dark:border-indigo-900/60 space-y-3">
                    {/* Selector interactivo 1 - 2 - 3 */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      {(
                        [
                          { id: 1, titulo: 'Canje de créditos', sub: 'Elegir sus cursos y diplomados', color: 'indigo' },
                          { id: 2, titulo: 'Acceso a clases', sub: 'Avanzar según cuotas pagadas', color: 'amber' },
                          { id: 3, titulo: 'Certificados', sub: 'Cuándo se habilitan para descarga', color: 'emerald' },
                        ] as const
                      ).map((paso) => {
                        const activo = pasoGuiaCreditos === paso.id;
                        return (
                          <button
                            key={paso.id}
                            type="button"
                            onClick={() => setPasoGuiaCreditos(paso.id)}
                            className={`rounded-2xl p-3 border text-left transition cursor-pointer flex items-center gap-2.5 ${
                              activo
                                ? 'bg-white dark:bg-slate-900 border-indigo-500 shadow-sm ring-1 ring-indigo-500/20'
                                : 'bg-white/60 dark:bg-slate-900/40 border-indigo-100 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-900'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${
                                activo
                                  ? paso.color === 'indigo'
                                    ? 'bg-indigo-600 text-white'
                                    : paso.color === 'amber'
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-emerald-600 text-white'
                                  : 'bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {paso.id}
                            </span>
                            <div className="min-w-0">
                              <div className={`font-bold truncate ${activo ? 'text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                                {paso.titulo}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {paso.sub}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Contenido resumido según el paso elegido */}
                    <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-indigo-100 dark:border-slate-800 overflow-hidden">
                      {pasoGuiaCreditos === 1 && (
                        <>
                          <p className="px-4 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800 bg-indigo-50/40 dark:bg-indigo-950/20">
                            Cada paquete de abajo tiene definidos sus <strong>créditos de diplomados</strong> y <strong>créditos de cursos</strong>. En todos los paquetes el alumno puede canjear sus créditos desde su 1.ᵉʳ pago:
                          </p>
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                                <th className="py-2.5 px-4">Tipo de paquete</th>
                                <th className="py-2.5 px-4">Créditos disponibles para canjear</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                              <tr>
                                <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">Sin pagos (0 cuotas)</td>
                                <td className="py-2.5 px-4">0 créditos hasta registrar su 1.ᵉʳ pago.</td>
                              </tr>
                              <tr>
                                <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">COMPLETO, FULL y otros personalizados</td>
                                <td className="py-2.5 px-4">El 100% de sus créditos (diplomados y cursos de su paquete) desde la 1.ª cuota pagada.</td>
                              </tr>
                              <tr>
                                <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">ILIMITADO y paquetes renovables</td>
                                <td className="py-2.5 px-4">El 100% de sus créditos desde la 1.ª cuota pagada. Al canjear todos sus diplomados, se renueva un bloque igual.</td>
                              </tr>
                            </tbody>
                          </table>
                        </>
                      )}

                      {pasoGuiaCreditos === 2 && (
                        <div className="space-y-3 p-3">
                          <p className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/60 dark:border-amber-900/50">
                            Al contado (la 1.ª cuota es su primera y última cuota) se abre todo sin restricciones. En cuotas, los <strong>diplomados</strong> y los <strong>cursos</strong> se abren por separado en orden de matrícula:
                          </p>

                          {/* Tabla separada: Diplomados */}
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                            <div className="px-3.5 py-2 bg-slate-100/80 dark:bg-slate-800/60 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                              Diplomados (acceso a clases)
                            </div>
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                                  <th className="py-2 px-3.5">Tipo de paquete</th>
                                  <th className="py-2 px-3.5">Se abre por cada cuota pagada</th>
                                  <th className="py-2 px-3.5">Máximo en curso a la vez</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                                <tr>
                                  <td className="py-2 px-3.5 font-bold text-slate-900 dark:text-white">COMPLETO, FULL y otros personalizados</td>
                                  <td className="py-2 px-3.5">+1 diplomado por cuota pagada</td>
                                  <td className="py-2 px-3.5 font-semibold text-slate-800 dark:text-slate-200">Máx. 1 en curso</td>
                                </tr>
                                <tr>
                                  <td className="py-2 px-3.5 font-bold text-slate-900 dark:text-white">ILIMITADO y paquetes renovables</td>
                                  <td className="py-2 px-3.5">+2 diplomados por cuota pagada</td>
                                  <td className="py-2 px-3.5 font-semibold text-purple-700 dark:text-purple-300">Máx. 2 en curso</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {/* Tabla separada: Cursos libres */}
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                            <div className="px-3.5 py-2 bg-slate-100/80 dark:bg-slate-800/60 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                              Cursos libres (acceso a clases)
                            </div>
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                                  <th className="py-2 px-3.5">Tipo de paquete</th>
                                  <th className="py-2 px-3.5">Se abre por cada cuota pagada</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                                <tr>
                                  <td className="py-2 px-3.5 font-bold text-slate-900 dark:text-white">COMPLETO y otros personalizados</td>
                                  <td className="py-2 px-3.5">+1 curso por cuota pagada (1, 2, 3...)</td>
                                </tr>
                                <tr>
                                  <td className="py-2 px-3.5 font-bold text-slate-900 dark:text-white">FULL</td>
                                  <td className="py-2 px-3.5">+2 cursos por cuota pagada (2, 4, 5...)</td>
                                </tr>
                                <tr>
                                  <td className="py-2 px-3.5 font-bold text-slate-900 dark:text-white">ILIMITADO</td>
                                  <td className="py-2 px-3.5">+3 cursos por cuota pagada (3, 6, 9...)</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          <p className="px-1 text-[10px] text-slate-500 dark:text-slate-400">
                            Los diplomados que excedan el máximo en curso aparecen como <strong>Por iniciar</strong> y se abren automáticamente cuando culmina un diplomado pendiente.
                          </p>
                        </div>
                      )}

                      {pasoGuiaCreditos === 3 && (
                        <>
                          <p className="px-4 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800 bg-emerald-50/50 dark:bg-emerald-950/20">
                            Cuando el alumno termina sus clases y aprueba el examen correspondiente, sus certificados se habilitan así:
                          </p>
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                                <th className="py-2.5 px-4">Tipo de certificado</th>
                                <th className="py-2.5 px-4">Cuándo se habilita</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                              <tr>
                                <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">Certificados modulares</td>
                                <td className="py-2.5 px-4">En cuotas: 1 por cada cuota pagada (en orden de aprobación). Al contado o sin deuda: todos.</td>
                              </tr>
                              <tr>
                                <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">Diploma general</td>
                                <td className="py-2.5 px-4">Al aprobar todos los módulos del diplomado y no tener cuotas pendientes.</td>
                              </tr>
                              <tr>
                                <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">Talleres de regalo</td>
                                <td className="py-2.5 px-4">Al completar el taller, sin restricción por cuotas.</td>
                              </tr>
                            </tbody>
                          </table>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Barra de búsqueda y filtros rápidos */}
              {!cargandoPaquetes && Object.keys(paquetesConfig).length > 0 && (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={busquedaPaquete}
                      onChange={(e) => setBusquedaPaquete(e.target.value)}
                      placeholder="Buscar paquete por nombre o código..."
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'todos', label: 'Todos' },
                        { id: 'base', label: 'Base' },
                        { id: 'personalizados', label: 'Personalizados' },
                        { id: 'solo_cursos', label: 'Solo cursos' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFiltroTipoPaquete(f.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                          filtroTipoPaquete === f.id
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Grid compacto de paquetes configurados */}
              {cargandoPaquetes ? (
                <div className="bg-white dark:bg-slate-900 p-10 rounded-3xl border border-slate-200 dark:border-slate-800 text-center text-xs font-semibold text-slate-400">
                  Cargando paquetes reales desde Supabase...
                </div>
              ) : Object.keys(paquetesConfig).length === 0 ? (
                <div className="bg-white dark:bg-slate-900 p-10 rounded-3xl border border-slate-200 dark:border-slate-800 text-center text-xs font-semibold text-slate-400">
                  No hay paquetes registrados en Supabase.
                </div>
              ) : (() => {
                const q = busquedaPaquete.trim().toLowerCase();
                const listaFiltrada = Object.values(paquetesConfig).filter((pkg) => {
                  const coincideTexto = !q ||
                    pkg.id.toLowerCase().includes(q) ||
                    (pkg.nombre || '').toLowerCase().includes(q) ||
                    (pkg.descripcion || '').toLowerCase().includes(q);
                  if (!coincideTexto) return false;
                  const esBase = ['COMPLETO', 'FULL', 'ILIMITADO'].includes(pkg.id);
                  if (filtroTipoPaquete === 'base') return esBase;
                  if (filtroTipoPaquete === 'personalizados') return !esBase;
                  if (filtroTipoPaquete === 'solo_cursos') {
                    return Number(pkg.creditosDiplomados || 0) === 0 && Number(pkg.creditosCursos || 0) > 0;
                  }
                  return true;
                });

                if (listaFiltrada.length === 0) {
                  return (
                    <div className="bg-white dark:bg-slate-900 p-10 rounded-3xl border border-slate-200 dark:border-slate-800 text-center text-xs font-semibold text-slate-400">
                      No se encontraron paquetes con los filtros aplicados.
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {listaFiltrada.map((pkg) => {
                      const esBase = ['COMPLETO', 'FULL', 'ILIMITADO'].includes(pkg.id);
                      const cursoDefTitulo = pkg.cursoPorDefecto?.titulo || pkg.itemsPorDefecto?.cursos?.[0]?.titulo;

                      return (
                        <div
                          key={pkg.id}
                          onClick={() => setPaqueteEditandoId(pkg.id)}
                          className="bg-white dark:bg-slate-900 p-5 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md transition flex flex-col justify-between cursor-pointer group"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2 mb-3">
                              <code className="text-[11px] font-mono font-black tracking-wider px-2.5 py-1 rounded-md text-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                                {pkg.id}
                              </code>
                              {!esBase && (
                                <button
                                  type="button"
                                  title="Eliminar este paquete"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEliminarPaquetePersonalizado(pkg.id);
                                  }}
                                  className="text-slate-300 hover:text-rose-600 transition p-1 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>

                            <h4 className="text-base font-black text-slate-900 dark:text-white leading-snug mb-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition">
                              {pkg.nombre}
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 min-h-[2rem] mb-4">
                              {pkg.descripcion || 'Sin descripción registrada.'}
                            </p>

                            <div className="bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 mb-3">
                              <div className="flex items-baseline justify-between gap-2">
                                <div className="text-xl font-black text-slate-900 dark:text-white">
                                  S/ {Number(pkg.precioContado || 0).toFixed(0)}
                                  <span className="text-[11px] font-semibold text-slate-400 ml-1">contado</span>
                                </div>
                                <span className="text-[11px] font-semibold text-slate-500">
                                  {pkg.cuotasSugeridas || 1} {pkg.cuotasSugeridas === 1 ? 'cuota' : 'cuotas'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-2.5 text-[11px] font-bold">
                                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                  {pkg.creditosDiplomados} dip.
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                  {pkg.creditosCursos} {pkg.creditosCursos === 1 ? 'curso' : 'cursos'}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                                  {pkg.duracionMeses ?? (pkg.id === 'ILIMITADO' ? 24 : 12)} meses
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                              {Number(pkg.creditosDiplomados || 0) > 0 && Boolean(pkg.diplomadosRenovables ?? (pkg.id === 'ILIMITADO')) && (
                                <span className="px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300">
                                  Renovable
                                </span>
                              )}
                              {Number(pkg.creditosDiplomados || 0) > 0 && (
                                pkg.incluyeModulares !== false ? (
                                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                                    Certificados modulares
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    Solo diploma general
                                  </span>
                                )
                              )}
                              {pkg.certCip && (
                                <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                                  CIP
                                </span>
                              )}
                              {pkg.certInternacional && (
                                <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                                  Internacional
                                </span>
                              )}
                              {pkg.bolsaTrabajoRegular !== false && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                                  Bolsa regular
                                </span>
                              )}
                              {pkg.bolsaTrabajoExclusiva && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                                  Bolsa exclusiva
                                </span>
                              )}
                              {pkg.dreambuilder !== false && (
                                <span className="px-2 py-0.5 rounded-full bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300">
                                  Dreambuilder
                                </span>
                              )}
                              {cursoDefTitulo && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 truncate max-w-full">
                                  Por defecto: {cursoDefTitulo}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 group-hover:underline">
                              <Edit3 className="w-3.5 h-3.5" /> Editar paquete
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          ) : activeTab === 'simulador' ? (
            /* TAB: MODO INVITADO Y SIMULADOR DE ADMINISTRADOR */
            <SimuladorInvitadoTab
              onExito={(msg) => {
                setMensajeExito(msg);
                setTimeout(() => setMensajeExito(null), 4000);
              }}
            />
          ) : null}

          </div>
        </main>
      </div>

      {/* Modal para Editar Paquete Existente */}
      {paqueteEditandoId && paquetesConfig[paqueteEditandoId] && (() => {
        const pkg = paquetesConfig[paqueteEditandoId];
        const esBase = ['COMPLETO', 'FULL', 'ILIMITADO'].includes(pkg.id);
        const dipCount = Number(pkg.creditosDiplomados || 0);
        const curCount = Number(pkg.creditosCursos || 0);
        const esSoloCursos = dipCount === 0 && curCount > 0;
        const esSoloDiplomados = dipCount > 0 && curCount === 0;
        const cursosDefActuales: PaqueteItemDefecto[] = Array.isArray(pkg.itemsPorDefecto?.cursos)
          ? pkg.itemsPorDefecto.cursos
          : pkg.cursoPorDefecto
            ? [pkg.cursoPorDefecto]
            : [];
        const dipsDefActuales: PaqueteItemDefecto[] = Array.isArray(pkg.itemsPorDefecto?.diplomados)
          ? pkg.itemsPorDefecto.diplomados
          : [];

        const toggleItem = (
          lista: PaqueteItemDefecto[],
          item: PaqueteItemDefecto,
          max: number
        ): PaqueteItemDefecto[] => {
          const existe = lista.some((x) => x.id === item.id);
          if (existe) return lista.filter((x) => x.id !== item.id);
          if (lista.length >= max) return lista;
          return [...lista, item];
        };

        return (
          <div
            onClick={() => setPaqueteEditandoId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full shadow-2xl relative max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 pt-6 pb-4 sm:px-8 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
                <div>
                  <code className="text-[10px] font-mono font-black tracking-wider px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                    {pkg.id}
                  </code>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white mt-1">
                    Editar paquete
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPaqueteEditandoId(null)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 sm:px-8 space-y-5 overflow-y-auto flex-1 min-h-0 text-xs">
                {/* 1. Identidad y precio */}
                <div className="space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    1. Identidad y precio
                  </p>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nombre del paquete
                    </label>
                    <input
                      type="text"
                      value={pkg.nombre}
                      onChange={(e) => setPaquetesConfig({
                        ...paquetesConfig,
                        [pkg.id]: { ...pkg, nombre: e.target.value }
                      })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Descripción breve
                    </label>
                    <textarea
                      rows={2}
                      value={pkg.descripcion}
                      onChange={(e) => setPaquetesConfig({
                        ...paquetesConfig,
                        [pkg.id]: { ...pkg, descripcion: e.target.value }
                      })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-700 dark:text-slate-200 resize-none"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Precio contado (S/)
                      </label>
                      <input
                        type="number"
                        value={pkg.precioContado}
                        onChange={(e) => setPaquetesConfig({
                          ...paquetesConfig,
                          [pkg.id]: { ...pkg, precioContado: Number(e.target.value) || 0 }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Cuotas sugeridas
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={pkg.cuotasSugeridas}
                        onChange={(e) => setPaquetesConfig({
                          ...paquetesConfig,
                          [pkg.id]: { ...pkg, cuotasSugeridas: Math.max(1, Number(e.target.value) || 1) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Acceso (meses)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={pkg.duracionMeses ?? (pkg.id === 'ILIMITADO' ? 24 : 12)}
                        onChange={(e) => setPaquetesConfig({
                          ...paquetesConfig,
                          [pkg.id]: { ...pkg, duracionMeses: Math.max(1, parseInt(e.target.value) || 1) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Créditos académicos (con lógica condicional) */}
                <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    2. Créditos académicos
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Créditos diplomados
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pkg.creditosDiplomados}
                        onChange={(e) => setPaquetesConfig({
                          ...paquetesConfig,
                          [pkg.id]: { ...pkg, creditosDiplomados: Math.max(0, parseInt(e.target.value) || 0) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Créditos cursos libres
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pkg.creditosCursos}
                        onChange={(e) => setPaquetesConfig({
                          ...paquetesConfig,
                          [pkg.id]: { ...pkg, creditosCursos: Math.max(0, parseInt(e.target.value) || 0) }
                        })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                      />
                    </div>
                  </div>

                  {dipCount > 0 && (
                    <div className="space-y-2 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <label className="flex items-center gap-2 font-bold text-purple-700 dark:text-purple-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(pkg.diplomadosRenovables ?? (pkg.id === 'ILIMITADO'))}
                          onChange={(e) => setPaquetesConfig({
                            ...paquetesConfig,
                            [pkg.id]: { ...pkg, diplomadosRenovables: e.target.checked }
                          })}
                          className="rounded text-purple-600"
                        />
                        <span>Créditos de diplomados renovables (tipo ilimitado)</span>
                      </label>
                      <label className="flex items-center gap-2 font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pkg.incluyeModulares !== false}
                          onChange={(e) => setPaquetesConfig({
                            ...paquetesConfig,
                            [pkg.id]: { ...pkg, incluyeModulares: e.target.checked }
                          })}
                          className="rounded text-indigo-600"
                        />
                        <span>Incluye certificados modulares (desmarca para solo diploma general)</span>
                      </label>
                    </div>
                  )}

                  {esSoloCursos && (() => {
                    const activo = editUsarDefecto[pkg.id] ?? cursosDefActuales.length > 0;
                    return (
                      <div className="space-y-2.5 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-2xl border border-slate-200/70 dark:border-slate-800">
                        <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activo}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setEditUsarDefecto({ ...editUsarDefecto, [pkg.id]: checked });
                              if (!checked) {
                                setPaquetesConfig({
                                  ...paquetesConfig,
                                  [pkg.id]: {
                                    ...pkg,
                                    cursoPorDefecto: null,
                                    itemsPorDefecto: null,
                                  }
                                });
                              }
                            }}
                            className="rounded text-indigo-600"
                          />
                          <span>Asignar cursos por defecto al inscribir</span>
                        </label>
                        {activo && (
                          <>
                            <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-800">
                              <span className="font-semibold text-slate-600 dark:text-slate-400">
                                Selecciona hasta {curCount} {curCount === 1 ? 'curso' : 'cursos'}
                              </span>
                              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                {cursosDefActuales.length} / {curCount}
                              </span>
                            </div>
                            <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                              {cursosCatalogo.map((c) => {
                                const checked = cursosDefActuales.some((x) => x.id === c.id);
                                const disabled = !checked && cursosDefActuales.length >= curCount;
                                return (
                                  <label
                                    key={c.id}
                                    className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer ${
                                      disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-white dark:hover:bg-slate-900'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={disabled}
                                      onChange={() => {
                                        const next = toggleItem(cursosDefActuales, c, curCount);
                                        setPaquetesConfig({
                                          ...paquetesConfig,
                                          [pkg.id]: {
                                            ...pkg,
                                            cursoPorDefecto: next[0] || null,
                                            itemsPorDefecto: { cursos: next, diplomados: [] },
                                          }
                                        });
                                      }}
                                      className="rounded text-indigo-600"
                                    />
                                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">{c.titulo}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {esSoloDiplomados && (() => {
                    const activo = editUsarDefecto[pkg.id] ?? dipsDefActuales.length > 0;
                    return (
                      <div className="space-y-2.5 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-2xl border border-slate-200/70 dark:border-slate-800">
                        <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activo}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setEditUsarDefecto({ ...editUsarDefecto, [pkg.id]: checked });
                              if (!checked) {
                                setPaquetesConfig({
                                  ...paquetesConfig,
                                  [pkg.id]: {
                                    ...pkg,
                                    cursoPorDefecto: null,
                                    itemsPorDefecto: null,
                                  }
                                });
                              }
                            }}
                            className="rounded text-indigo-600"
                          />
                          <span>Asignar diplomados por defecto al inscribir</span>
                        </label>
                        {activo && (
                          <>
                            <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-800">
                              <span className="font-semibold text-slate-600 dark:text-slate-400">
                                Selecciona hasta {dipCount} {dipCount === 1 ? 'diplomado' : 'diplomados'}
                              </span>
                              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                {dipsDefActuales.length} / {dipCount}
                              </span>
                            </div>
                            <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                              {diplomadosCatalogo.map((d) => {
                                const checked = dipsDefActuales.some((x) => x.id === d.id);
                                const disabled = !checked && dipsDefActuales.length >= dipCount;
                                return (
                                  <label
                                    key={d.id}
                                    className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer ${
                                      disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-white dark:hover:bg-slate-900'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={disabled}
                                      onChange={() => {
                                        const next = toggleItem(dipsDefActuales, d, dipCount);
                                        setPaquetesConfig({
                                          ...paquetesConfig,
                                          [pkg.id]: {
                                            ...pkg,
                                            cursoPorDefecto: null,
                                            itemsPorDefecto: { cursos: [], diplomados: next },
                                          }
                                        });
                                      }}
                                      className="rounded text-indigo-600"
                                    />
                                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">{d.titulo}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* 3. Certificaciones incluidas */}
                <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    3. Certificaciones incluidas
                  </p>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(pkg.certCip)}
                      onChange={(e) => setPaquetesConfig({
                        ...paquetesConfig,
                        [pkg.id]: { ...pkg, certCip: e.target.checked }
                      })}
                      className="rounded text-indigo-600"
                    />
                    <span>Certificación CIP incluida</span>
                  </label>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(pkg.certInternacional)}
                      onChange={(e) => setPaquetesConfig({
                        ...paquetesConfig,
                        [pkg.id]: { ...pkg, certInternacional: e.target.checked }
                      })}
                      className="rounded text-indigo-600"
                    />
                    <span>Certificación internacional</span>
                  </label>
                </div>

                {/* 4. Beneficios y portales adicionales */}
                <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    4. Beneficios y portales adicionales
                  </p>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pkg.bolsaTrabajoRegular !== false}
                      onChange={(e) => setPaquetesConfig({
                        ...paquetesConfig,
                        [pkg.id]: { ...pkg, bolsaTrabajoRegular: e.target.checked }
                      })}
                      className="rounded text-emerald-600"
                    />
                    <span>Bolsa de trabajo regular</span>
                  </label>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(pkg.bolsaTrabajoExclusiva)}
                      onChange={(e) => setPaquetesConfig({
                        ...paquetesConfig,
                        [pkg.id]: { ...pkg, bolsaTrabajoExclusiva: e.target.checked }
                      })}
                      className="rounded text-emerald-600"
                    />
                    <span>Bolsa de trabajo exclusiva</span>
                  </label>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pkg.dreambuilder !== false}
                      onChange={(e) => setPaquetesConfig({
                        ...paquetesConfig,
                        [pkg.id]: { ...pkg, dreambuilder: e.target.checked }
                      })}
                      className="rounded text-violet-600"
                    />
                    <span>Portal Dreambuilder</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-3 px-6 py-4 sm:px-8 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setPaqueteEditandoId(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => guardarPaqueteIndividual(pkg.id)}
                  disabled={guardandoPaqueteId === pkg.id || guardandoPaquetes}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {guardandoPaqueteId === pkg.id ? 'Guardando...' : 'Guardar paquete'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal para Crear Nuevo Paquete Personalizado */}
      {mostrarModalNuevoPaquete && (() => {
        const dipNum = Math.max(0, Number(nuevoPkgCreditosDip) || 0);
        const curNum = Math.max(0, Number(nuevoPkgCreditosCur) || 0);
        const esSoloCursos = dipNum === 0 && curNum > 0;
        const esSoloDiplomados = dipNum > 0 && curNum === 0;

        const toggleNuevoItem = (
          lista: PaqueteItemDefecto[],
          item: PaqueteItemDefecto,
          max: number
        ): PaqueteItemDefecto[] => {
          const existe = lista.some((x) => x.id === item.id);
          if (existe) return lista.filter((x) => x.id !== item.id);
          if (lista.length >= max) return lista;
          return [...lista, item];
        };

        return (
          <div
            onClick={() => setMostrarModalNuevoPaquete(false)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full shadow-2xl relative max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 pt-6 pb-4 sm:px-8 sm:pt-7 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <h3 className="text-xl font-black text-slate-900 dark:text-white mb-1">
                  Crear nuevo paquete personalizado
                </h3>
                <p className="text-xs text-slate-500">
                  Configura un paquete para becas, cursos libres, diplomados o convenios.
                </p>
              </div>

              <form onSubmit={handleCrearNuevoPaquete} className="flex flex-col flex-1 min-h-0">
                <div className="p-6 sm:px-8 space-y-5 overflow-y-auto flex-1 min-h-0 text-xs">
                  {/* 1. Identidad y precio */}
                  <div className="space-y-3">
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      1. Identidad y precio
                    </p>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Código identificador * (Ej: BECA, CURSO_IA)
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: BECA"
                        value={nuevoPkgId}
                        onChange={(e) => setNuevoPkgId(e.target.value.toUpperCase())}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Nombre descriptivo *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: Beca de excelencia 100%"
                        value={nuevoPkgNombre}
                        onChange={(e) => setNuevoPkgNombre(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Descripción breve
                      </label>
                      <input
                        type="text"
                        placeholder="Ej: Acceso a 1 diplomado y 2 cursos para estudiantes destacados."
                        value={nuevoPkgDescripcion}
                        onChange={(e) => setNuevoPkgDescripcion(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Precio contado (S/)
                        </label>
                        <input
                          type="number"
                          value={nuevoPkgPrecioContado}
                          onChange={(e) => setNuevoPkgPrecioContado(Number(e.target.value))}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Cuotas sugeridas
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={nuevoPkgCuotas}
                          onChange={(e) => setNuevoPkgCuotas(Number(e.target.value))}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Acceso (meses)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={nuevoPkgDuracionMeses}
                          onChange={(e) => setNuevoPkgDuracionMeses(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 2. Créditos académicos */}
                  <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      2. Créditos académicos
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Créditos diplomados
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={nuevoPkgCreditosDip}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setNuevoPkgCreditosDip(v);
                            if (v < nuevoPkgDiplomadosDefecto.length) {
                              setNuevoPkgDiplomadosDefecto(nuevoPkgDiplomadosDefecto.slice(0, v));
                            }
                          }}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Créditos cursos libres
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={nuevoPkgCreditosCur}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setNuevoPkgCreditosCur(v);
                            if (v < nuevoPkgCursosDefecto.length) {
                              setNuevoPkgCursosDefecto(nuevoPkgCursosDefecto.slice(0, v));
                            }
                          }}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                        />
                      </div>
                    </div>

                    {dipNum > 0 && (
                      <div className="space-y-2 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-2xl border border-slate-100 dark:border-slate-800">
                        <label className="flex items-center gap-2 font-bold text-purple-700 dark:text-purple-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={nuevoPkgDiplomadosRenovables}
                            onChange={(e) => setNuevoPkgDiplomadosRenovables(e.target.checked)}
                            className="rounded text-purple-600"
                          />
                          <span>Créditos de diplomados renovables (tipo ilimitado)</span>
                        </label>
                        <label className="flex items-center gap-2 font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={nuevoPkgIncluyeModulares}
                            onChange={(e) => setNuevoPkgIncluyeModulares(e.target.checked)}
                            className="rounded text-indigo-600"
                          />
                          <span>Incluye certificados modulares (desmarca para solo diploma general)</span>
                        </label>
                      </div>
                    )}

                    {esSoloCursos && (
                      <div className="space-y-2.5 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-2xl border border-slate-200/70 dark:border-slate-800">
                        <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={nuevoPkgUsarDefecto}
                            onChange={(e) => {
                              setNuevoPkgUsarDefecto(e.target.checked);
                              if (!e.target.checked) setNuevoPkgCursosDefecto([]);
                            }}
                            className="rounded text-indigo-600"
                          />
                          <span>Asignar cursos por defecto al inscribir</span>
                        </label>
                        {nuevoPkgUsarDefecto && (
                          <>
                            <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-800">
                              <span className="font-semibold text-slate-600 dark:text-slate-400">
                                Selecciona hasta {curNum} {curNum === 1 ? 'curso' : 'cursos'}
                              </span>
                              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                {nuevoPkgCursosDefecto.length} / {curNum}
                              </span>
                            </div>
                            <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                              {cursosCatalogo.map((c) => {
                                const checked = nuevoPkgCursosDefecto.some((x) => x.id === c.id);
                                const disabled = !checked && nuevoPkgCursosDefecto.length >= curNum;
                                return (
                                  <label
                                    key={c.id}
                                    className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer ${
                                      disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-white dark:hover:bg-slate-900'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={disabled}
                                      onChange={() => setNuevoPkgCursosDefecto(toggleNuevoItem(nuevoPkgCursosDefecto, c, curNum))}
                                      className="rounded text-indigo-600"
                                    />
                                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">{c.titulo}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {esSoloDiplomados && (
                      <div className="space-y-2.5 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-2xl border border-slate-200/70 dark:border-slate-800">
                        <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={nuevoPkgUsarDefecto}
                            onChange={(e) => {
                              setNuevoPkgUsarDefecto(e.target.checked);
                              if (!e.target.checked) setNuevoPkgDiplomadosDefecto([]);
                            }}
                            className="rounded text-indigo-600"
                          />
                          <span>Asignar diplomados por defecto al inscribir</span>
                        </label>
                        {nuevoPkgUsarDefecto && (
                          <>
                            <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-800">
                              <span className="font-semibold text-slate-600 dark:text-slate-400">
                                Selecciona hasta {dipNum} {dipNum === 1 ? 'diplomado' : 'diplomados'}
                              </span>
                              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                {nuevoPkgDiplomadosDefecto.length} / {dipNum}
                              </span>
                            </div>
                            <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                              {diplomadosCatalogo.map((d) => {
                                const checked = nuevoPkgDiplomadosDefecto.some((x) => x.id === d.id);
                                const disabled = !checked && nuevoPkgDiplomadosDefecto.length >= dipNum;
                                return (
                                  <label
                                    key={d.id}
                                    className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer ${
                                      disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-white dark:hover:bg-slate-900'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={disabled}
                                      onChange={() => setNuevoPkgDiplomadosDefecto(toggleNuevoItem(nuevoPkgDiplomadosDefecto, d, dipNum))}
                                      className="rounded text-indigo-600"
                                    />
                                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">{d.titulo}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3. Certificaciones incluidas */}
                  <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      3. Certificaciones incluidas
                    </p>
                    <label className="flex items-center gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nuevoPkgCertCip}
                        onChange={(e) => setNuevoPkgCertCip(e.target.checked)}
                        className="rounded text-indigo-600"
                      />
                      <span>Certificación CIP incluida</span>
                    </label>
                    <label className="flex items-center gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nuevoPkgCertInternacional}
                        onChange={(e) => setNuevoPkgCertInternacional(e.target.checked)}
                        className="rounded text-indigo-600"
                      />
                      <span>Certificación internacional</span>
                    </label>
                  </div>

                  {/* 4. Beneficios y portales adicionales */}
                  <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      4. Beneficios y portales adicionales
                    </p>
                    <label className="flex items-center gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nuevoPkgBolsaRegular}
                        onChange={(e) => setNuevoPkgBolsaRegular(e.target.checked)}
                        className="rounded text-emerald-600"
                      />
                      <span>Bolsa de trabajo regular</span>
                    </label>
                    <label className="flex items-center gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nuevoPkgBolsaExclusiva}
                        onChange={(e) => setNuevoPkgBolsaExclusiva(e.target.checked)}
                        className="rounded text-emerald-600"
                      />
                      <span>Bolsa de trabajo exclusiva</span>
                    </label>
                    <label className="flex items-center gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nuevoPkgDreambuilder}
                        onChange={(e) => setNuevoPkgDreambuilder(e.target.checked)}
                        className="rounded text-violet-600"
                      />
                      <span>Portal Dreambuilder</span>
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-3 px-6 py-4 sm:px-8 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setMostrarModalNuevoPaquete(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md cursor-pointer"
                  >
                    Guardar y habilitar paquete
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Modal para asignación de roles a usuario */}
      {usuarioParaAsignar && (
        <AsignarRolesModal
          usuario={usuarioParaAsignar}
          rolesConfig={rolesConfig}
          onClose={() => setUsuarioParaAsignar(null)}
          onSuccess={handleSuccessAsignarRoles}
        />
      )}
    </div>
  );
}
