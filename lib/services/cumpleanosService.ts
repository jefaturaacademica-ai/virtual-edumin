import { unstable_noStore as noStore } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import type { CumpleanosConfig, PlantillaCumpleanos } from '@/lib/types/cumpleanos';

export type { CumpleanosConfig, PlantillaCumpleanos };

const STORAGE_FILE = 'cumpleanos-config.json';

const DEFAULT_CONFIG: CumpleanosConfig = {
  activo: false,
  plantillaActivaId: null,
  plantillas: [],
  fechaActualizacion: new Date().toISOString(),
};

/**
 * Obtiene la fecha actual (YYYY-MM-DD) en zona horaria de Perú (America/Lima).
 */
export function obtenerFechaHoyPeru(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date()); // YYYY-MM-DD
}

/**
 * Comprueba si `fechaNacimiento` (YYYY-MM-DD o DD/MM/YYYY) coincide en mes y día con hoy (Perú).
 */
export function esCumpleanosHoy(fechaNacimiento?: string | null): boolean {
  if (!fechaNacimiento) return false;
  const raw = String(fechaNacimiento).trim();
  if (!raw) return false;

  let mmddNac = '';
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    mmddNac = `${isoMatch[2]}-${isoMatch[3]}`;
  } else {
    const dmyMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmyMatch) {
      mmddNac = `${dmyMatch[2]}-${dmyMatch[1]}`;
    }
  }
  if (!mmddNac) return false;

  const hoy = obtenerFechaHoyPeru(); // YYYY-MM-DD
  return hoy.slice(5) === mmddNac;
}

/**
 * Reemplaza `{nombre}` / `{{nombre}}` en el HTML de cumpleaños con el nombre real del usuario.
 */
export function aplicarVariablesCumpleanos(html: string, nombre: string): string {
  const nombreSeguro = String(nombre || 'Estudiante')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return String(html || '')
    .replace(/\{\{\s*nombre\s*\}\}/gi, nombreSeguro)
    .replace(/\{\s*nombre\s*\}/gi, nombreSeguro);
}

/**
 * Obtiene la configuración de cumpleaños desde Supabase Storage (bucket configuraciones).
 */
export async function obtenerConfiguracionCumpleanos(): Promise<CumpleanosConfig> {
  noStore();
  try {
    const admin = createAdminClient();
    const { data: signed } = await admin.storage
      .from('configuraciones')
      .createSignedUrl(STORAGE_FILE, 60);

    if (signed?.signedUrl) {
      const res = await fetch(`${signed.signedUrl}&cb=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const parsed = await res.json();
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_CONFIG,
            ...(parsed as CumpleanosConfig),
            plantillas: Array.isArray(parsed.plantillas) ? parsed.plantillas : [],
          };
        }
      }
    }

    const { data, error } = await admin.storage
      .from('configuraciones')
      .download(STORAGE_FILE);

    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        return {
          ...DEFAULT_CONFIG,
          ...(parsed as CumpleanosConfig),
          plantillas: Array.isArray(parsed.plantillas) ? parsed.plantillas : [],
        };
      }
    }
  } catch {
    // Aún no existe el archivo en Storage -> devolver por defecto (sin plantillas)
  }

  return DEFAULT_CONFIG;
}

/**
 * Guarda la configuración de cumpleaños en Supabase Storage (bucket configuraciones).
 */
export async function guardarConfiguracionCumpleanos(config: CumpleanosConfig): Promise<boolean> {
  const configFinal: CumpleanosConfig = {
    activo: Boolean(config.activo),
    plantillaActivaId: config.plantillaActivaId || null,
    plantillas: Array.isArray(config.plantillas) ? config.plantillas : [],
    fechaActualizacion: new Date().toISOString(),
  };

  const admin = createAdminClient();
  const payload = Buffer.from(JSON.stringify(configFinal, null, 2), 'utf-8');
  let { error } = await admin.storage
    .from('configuraciones')
    .upload(STORAGE_FILE, payload, {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });

  if (error && /bucket not found/i.test(error.message || '')) {
    await admin.storage.createBucket('configuraciones', { public: false });
    const retry = await admin.storage
      .from('configuraciones')
      .upload(STORAGE_FILE, payload, {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
    error = retry.error;
  }

  if (error) {
    console.error('Error guardando cumpleanos-config.json en Storage:', error);
    return false;
  }
  return true;
}
