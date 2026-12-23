import { unstable_noStore as noStore } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  type InvitadoConfig,
  INVITADO_DEFAULT_CONFIG,
  INVITADO_DNI_RESERVADO,
  INVITADO_PERFILES_DEFAULT,
} from '@/lib/types/invitado';

const BUCKET_NAME = 'configuraciones';
const FILE_NAME = 'invitado-config.json';

function normalizarInvitadoConfig(raw: any): InvitadoConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...INVITADO_DEFAULT_CONFIG };
  }
  const nombresInvitado =
    typeof raw.nombresInvitado === 'string' && raw.nombresInvitado.trim()
      ? raw.nombresInvitado.trim()
      : INVITADO_DEFAULT_CONFIG.nombresInvitado;
  const apellidosInvitado =
    typeof raw.apellidosInvitado === 'string' && raw.apellidosInvitado.trim()
      ? raw.apellidosInvitado.trim()
      : INVITADO_DEFAULT_CONFIG.apellidosInvitado;

  return {
    activo: typeof raw.activo === 'boolean' ? raw.activo : INVITADO_DEFAULT_CONFIG.activo,
    dniReservado: INVITADO_DNI_RESERVADO,
    nombresInvitado,
    apellidosInvitado,
    nombreInvitado: [nombresInvitado, apellidosInvitado].filter(Boolean).join(' '),
    creditosDiplomados: Number.isFinite(Number(raw.creditosDiplomados))
      ? Math.max(0, Math.min(50, Math.floor(Number(raw.creditosDiplomados))))
      : INVITADO_DEFAULT_CONFIG.creditosDiplomados,
    creditosCursos: Number.isFinite(Number(raw.creditosCursos))
      ? Math.max(0, Math.min(50, Math.floor(Number(raw.creditosCursos))))
      : INVITADO_DEFAULT_CONFIG.creditosCursos,
    clasesLiberadas: Number.isFinite(Number(raw.clasesLiberadas))
      ? Math.max(1, Math.min(20, Math.floor(Number(raw.clasesLiberadas))))
      : INVITADO_DEFAULT_CONFIG.clasesLiberadas,
    mostrarDreambuilder: Boolean(raw.mostrarDreambuilder),
    duracionMinutos: Number.isFinite(Number(raw.duracionMinutos))
      ? Math.max(5, Math.min(480, Math.floor(Number(raw.duracionMinutos))))
      : INVITADO_DEFAULT_CONFIG.duracionMinutos,
    mensajeBloqueado:
      typeof raw.mensajeBloqueado === 'string' && raw.mensajeBloqueado.trim()
        ? raw.mensajeBloqueado.trim()
        : INVITADO_DEFAULT_CONFIG.mensajeBloqueado,
    perfilesPersonalizados: Array.isArray(raw.perfilesPersonalizados) && raw.perfilesPersonalizados.length > 0
      ? raw.perfilesPersonalizados
          .filter((p: any) => p && typeof p.slug === 'string' && p.slug.trim())
          .map((p: any) => ({
            id: String(p.id || `perfil-${p.slug}`),
            slug: String(p.slug).trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
            etiqueta: String(p.etiqueta || p.slug).trim(),
            creditosDiplomados: Math.max(0, Math.min(50, Math.floor(Number(p.creditosDiplomados ?? 0)))),
            creditosCursos: Math.max(0, Math.min(50, Math.floor(Number(p.creditosCursos ?? 0)))),
            clasesLiberadas: Math.max(1, Math.min(20, Math.floor(Number(p.clasesLiberadas ?? 1)))),
            mostrarDreambuilder: Boolean(p.mostrarDreambuilder),
            diplomadosPreasignados: Array.isArray(p.diplomadosPreasignados) ? p.diplomadosPreasignados : [],
            cursosPreasignados: Array.isArray(p.cursosPreasignados) ? p.cursosPreasignados : [],
            activo: p.activo !== false,
          }))
      : INVITADO_PERFILES_DEFAULT,
    fechaActualizacion:
      typeof raw.fechaActualizacion === 'string' ? raw.fechaActualizacion : undefined,
  };
}

/**
 * Obtiene la configuración global del modo invitado desde el bucket `configuraciones` de Supabase Storage.
 */
export async function obtenerConfiguracionInvitado(): Promise<InvitadoConfig> {
  noStore();
  try {
    const admin = createAdminClient();
    const { data: signed } = await admin.storage
      .from(BUCKET_NAME)
      .createSignedUrl(FILE_NAME, 60);

    if (signed?.signedUrl) {
      const res = await fetch(`${signed.signedUrl}&cb=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const parsed = await res.json();
        return normalizarInvitadoConfig(parsed);
      }
    }

    const { data, error } = await admin.storage
      .from(BUCKET_NAME)
      .download(FILE_NAME);

    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      return normalizarInvitadoConfig(parsed);
    }
  } catch {
    // Usar configuración por defecto si aún no existe el archivo en Storage
  }

  return { ...INVITADO_DEFAULT_CONFIG };
}

/**
 * Guarda la configuración global del modo invitado en el bucket `configuraciones` de Supabase Storage.
 */
export async function guardarConfiguracionInvitado(
  input: Partial<InvitadoConfig>
): Promise<InvitadoConfig> {
  const actual = await obtenerConfiguracionInvitado();
  const nextConfig = normalizarInvitadoConfig({
    ...actual,
    ...input,
    dniReservado: INVITADO_DNI_RESERVADO,
    fechaActualizacion: new Date().toISOString(),
  });

  const admin = createAdminClient();
  const payload = JSON.stringify(nextConfig, null, 2);

  const { error } = await admin.storage
    .from(BUCKET_NAME)
    .upload(FILE_NAME, new Blob([payload], { type: 'application/json' }), {
      contentType: 'application/json',
      upsert: true,
    });

  if (error) {
    throw new Error(`No se pudo guardar la configuración del modo invitado: ${error.message}`);
  }

  return nextConfig;
}

/**
 * Verifica si algún estudiante real en `profiles` utiliza el DNI reservado para el modo invitado.
 */
export async function verificarColisionDniInvitado(dni: string = INVITADO_DNI_RESERVADO): Promise<{
  enUso: boolean;
  estudiante?: { id: string; nombres: string; apellidos: string; email: string | null };
}> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from('profiles')
      .select('id, nombres, apellidos, email')
      .eq('numero_documento', dni)
      .maybeSingle();

    if (data) {
      return {
        enUso: true,
        estudiante: {
          id: String(data.id),
          nombres: String(data.nombres || ''),
          apellidos: String(data.apellidos || ''),
          email: data.email || null,
        },
      };
    }
  } catch {
    // silencioso
  }

  return { enUso: false };
}
