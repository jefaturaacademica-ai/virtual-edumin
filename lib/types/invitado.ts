export interface InvitadoPerfilPersonalizado {
  id: string;
  slug: string;
  etiqueta: string;
  creditosDiplomados: number;
  creditosCursos: number;
  clasesLiberadas: number;
  mostrarDreambuilder: boolean;
  diplomadosPreasignados: Array<{ id: string; codigo?: string; titulo: string }>;
  cursosPreasignados: Array<{ id: string; codigo?: string; titulo: string; tipo?: 'CURSO' | 'TALLER' }>;
  activo: boolean;
}

export interface InvitadoConfig {
  activo: boolean;
  dniReservado: string;
  nombresInvitado: string;
  apellidosInvitado: string;
  nombreInvitado: string;
  creditosDiplomados: number;
  creditosCursos: number;
  clasesLiberadas: number;
  mostrarDreambuilder: boolean;
  duracionMinutos: number;
  mensajeBloqueado: string;
  perfilesPersonalizados?: InvitadoPerfilPersonalizado[];
  fechaActualizacion?: string;
}

export const INVITADO_DNI_RESERVADO = '71234567';

export const INVITADO_PERFILES_DEFAULT: InvitadoPerfilPersonalizado[] = [
  {
    id: 'perfil-curso-ia',
    slug: 'curso-ia',
    etiqueta: 'Curso de IA de 0 a 100',
    creditosDiplomados: 0,
    creditosCursos: 1,
    clasesLiberadas: 1,
    mostrarDreambuilder: false,
    diplomadosPreasignados: [],
    cursosPreasignados: [
      {
        id: '8c5b486b-b8ad-4adf-a41d-29199e280764',
        codigo: 'CUR-IA',
        titulo: 'ESPECIALÍZATE EN INTELIGENCIA ARTIFICIAL DE 0 A 100',
        tipo: 'CURSO',
      },
    ],
    activo: true,
  },
  {
    id: 'perfil-geometalurgia',
    slug: 'geometalurgia',
    etiqueta: 'Diplomado en Geometalurgia',
    creditosDiplomados: 1,
    creditosCursos: 0,
    clasesLiberadas: 1,
    mostrarDreambuilder: false,
    diplomadosPreasignados: [
      {
        id: '772a3c64-f036-4338-952c-e8ed28deaf1a',
        codigo: 'DIP-05',
        titulo: 'GEOMETALURGIA',
      },
    ],
    cursosPreasignados: [],
    activo: true,
  },
];

export const INVITADO_DEFAULT_CONFIG: InvitadoConfig = {
  activo: true,
  dniReservado: INVITADO_DNI_RESERVADO,
  nombresInvitado: 'Juan Carlos',
  apellidosInvitado: 'Mendoza Ramos',
  nombreInvitado: 'Juan Carlos Mendoza Ramos',
  creditosDiplomados: 2,
  creditosCursos: 3,
  clasesLiberadas: 1,
  mostrarDreambuilder: false,
  duracionMinutos: 60,
  mensajeBloqueado: 'Esta función es exclusiva para quienes cuentan con matrícula activa. Escríbenos para activar tu acceso completo.',
  perfilesPersonalizados: INVITADO_PERFILES_DEFAULT,
};

export interface InvitadoPerfilEfectivo {
  slug: string | null;
  etiqueta: string;
  creditosDiplomados: number;
  creditosCursos: number;
  clasesLiberadas: number;
  mostrarDreambuilder: boolean;
  diplomados: any[];
  cursos: any[];
}

export function resolverPerfilInvitado(
  config: InvitadoConfig,
  perfilSlug?: string | null
): InvitadoPerfilEfectivo {
  const slugLimpio = String(perfilSlug || '').trim().toLowerCase();
  const lista =
    Array.isArray(config.perfilesPersonalizados) && config.perfilesPersonalizados.length > 0
      ? config.perfilesPersonalizados
      : INVITADO_PERFILES_DEFAULT;

  const match = slugLimpio
    ? lista.find((p) => p.activo !== false && p.slug.trim().toLowerCase() === slugLimpio)
    : undefined;

  if (!match) {
    return {
      slug: null,
      etiqueta: 'Modo invitado general',
      creditosDiplomados: Math.max(0, Number(config.creditosDiplomados ?? 2)),
      creditosCursos: Math.max(0, Number(config.creditosCursos ?? 3)),
      clasesLiberadas: Math.max(1, Number(config.clasesLiberadas ?? 1)),
      mostrarDreambuilder: Boolean(config.mostrarDreambuilder),
      diplomados: [],
      cursos: [],
    };
  }

  const hoy = new Date().toISOString().split('T')[0];
  const diplomados = (match.diplomadosPreasignados || []).map((d) => ({
    id: d.id,
    codigo: d.codigo,
    titulo: d.titulo,
    slug: d.titulo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    avance: 0,
    completado: false,
    fecha_inicio: hoy,
    modulos: [],
  }));
  const cursos = (match.cursosPreasignados || []).map((c) => ({
    id: c.id,
    codigo: c.codigo,
    titulo: c.titulo,
    tipo: c.tipo || 'CURSO',
    avance: 0,
    completado: false,
    fecha_inicio: hoy,
  }));

  return {
    slug: match.slug,
    etiqueta: match.etiqueta,
    creditosDiplomados: Math.max(diplomados.length, Number(match.creditosDiplomados ?? 0)),
    creditosCursos: Math.max(cursos.length, Number(match.creditosCursos ?? 0)),
    clasesLiberadas: Math.max(1, Number(match.clasesLiberadas ?? config.clasesLiberadas ?? 1)),
    mostrarDreambuilder: Boolean(match.mostrarDreambuilder),
    diplomados,
    cursos,
  };
}

export interface InvitadoPublicConfig {
  activo: boolean;
  nombresInvitado: string;
  apellidosInvitado: string;
  nombreInvitado: string;
  creditosDiplomados: number;
  creditosCursos: number;
  clasesLiberadas: number;
  mostrarDreambuilder: boolean;
  duracionMinutos: number;
  mensajeBloqueado: string;
}

export function aInvitadoPublicConfig(config: InvitadoConfig): InvitadoPublicConfig {
  const nombres = (config.nombresInvitado || INVITADO_DEFAULT_CONFIG.nombresInvitado).trim();
  const apellidos = (config.apellidosInvitado || INVITADO_DEFAULT_CONFIG.apellidosInvitado).trim();
  return {
    activo: Boolean(config.activo),
    nombresInvitado: nombres,
    apellidosInvitado: apellidos,
    nombreInvitado: [nombres, apellidos].filter(Boolean).join(' ') || INVITADO_DEFAULT_CONFIG.nombreInvitado,
    creditosDiplomados: Math.max(0, Number(config.creditosDiplomados ?? INVITADO_DEFAULT_CONFIG.creditosDiplomados)),
    creditosCursos: Math.max(0, Number(config.creditosCursos ?? INVITADO_DEFAULT_CONFIG.creditosCursos)),
    clasesLiberadas: Math.max(1, Number(config.clasesLiberadas ?? INVITADO_DEFAULT_CONFIG.clasesLiberadas)),
    mostrarDreambuilder: Boolean(config.mostrarDreambuilder),
    duracionMinutos: Math.max(5, Number(config.duracionMinutos ?? INVITADO_DEFAULT_CONFIG.duracionMinutos)),
    mensajeBloqueado: config.mensajeBloqueado?.trim() || INVITADO_DEFAULT_CONFIG.mensajeBloqueado,
  };
}
