import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { 
  obtenerConfiguracionLogin, 
  guardarConfiguracionLogin,
  type LoginBannerConfig 
} from '@/lib/services/loginBannerService';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const config = await obtenerConfiguracionLogin();
    return NextResponse.json({ success: true, config });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    // Validar usuario autenticado
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const body = await req.json();
    const { modo, tituloCampana, htmlPersonalizado, campanaId } = body;

    if (!modo || !['contactos', 'html', 'vacio'].includes(modo)) {
      return NextResponse.json({ error: 'Modo de visualización no válido' }, { status: 400 });
    }

    const actual = await obtenerConfiguracionLogin();
    let historial = Array.isArray(actual.historial) ? [...actual.historial] : [];
    const htmlLimpio = typeof htmlPersonalizado === 'string' ? htmlPersonalizado : '';
    const tituloLimpio = (tituloCampana || '').trim();
    const campanaIdLimpio = typeof campanaId === 'string' ? campanaId.trim() : '';

    if (modo === 'html' && htmlLimpio.trim()) {
      const porId = campanaIdLimpio
        ? historial.find((h) => h.id === campanaIdLimpio)
        : undefined;

      // Bloquear solo si intenta usar el nombre de OTRA campaña diferente
      const conflictoOtroNombre =
        tituloLimpio &&
        historial.some(
          (h) =>
            h.id !== porId?.id &&
            h.titulo.trim().toLowerCase() === tituloLimpio.toLowerCase()
        );

      if (conflictoOtroNombre) {
        return NextResponse.json(
          { error: 'Ya existe una campaña guardada con ese nombre. Usa un nombre distinto.' },
          { status: 400 }
        );
      }

      if (porId) {
        // Actualizar la campaña existente en lugar de bloquearla como duplicada
        porId.titulo = tituloLimpio || porId.titulo;
        porId.html = htmlLimpio;
        porId.fecha = new Date().toISOString();
        historial = [porId, ...historial.filter((h) => h.id !== porId.id)];
      } else {
        const existeMismoHtml = historial.find((h) => h.html.trim() === htmlLimpio.trim());
        if (existeMismoHtml) {
          existeMismoHtml.titulo = tituloLimpio || existeMismoHtml.titulo;
          existeMismoHtml.fecha = new Date().toISOString();
          historial = [existeMismoHtml, ...historial.filter((h) => h.id !== existeMismoHtml.id)];
        } else {
          historial.unshift({
            id: `camp_${Date.now()}`,
            titulo: tituloLimpio || `Campaña ${new Date().toLocaleDateString('es-PE')}`,
            html: htmlLimpio,
            fecha: new Date().toISOString(),
          });
        }
      }
      historial = historial.slice(0, 20);
    }

    const nuevaConfig: LoginBannerConfig = {
      modo,
      tituloCampana: tituloLimpio,
      htmlPersonalizado: htmlLimpio,
      historial,
    };

    const guardado = await guardarConfiguracionLogin(nuevaConfig);
    if (!guardado) {
      return NextResponse.json({ success: false, error: 'No se pudo guardar la configuración del login en Supabase Storage.' }, { status: 500 });
    }
    revalidatePath('/login');

    return NextResponse.json({ success: true, config: nuevaConfig });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Falta el id del historial' }, { status: 400 });
    }

    const actual = await obtenerConfiguracionLogin();
    const eliminado = (actual.historial || []).find((h) => h.id === id);
    const historial = (actual.historial || []).filter((h) => h.id !== id);

    const eraActivo = Boolean(
      eliminado && (actual.htmlPersonalizado || '').trim() === (eliminado.html || '').trim()
    );
    const siguiente = historial[0] || null;

    const nuevaConfig: LoginBannerConfig = {
      ...actual,
      modo: eraActivo && !siguiente && actual.modo === 'html' ? 'contactos' : actual.modo,
      tituloCampana: eraActivo ? (siguiente?.titulo || '') : actual.tituloCampana,
      htmlPersonalizado: eraActivo ? (siguiente?.html || '') : actual.htmlPersonalizado,
      historial,
    };

    const guardado = await guardarConfiguracionLogin(nuevaConfig);
    if (!guardado) {
      return NextResponse.json({ success: false, error: 'No se pudo actualizar la configuración en Supabase Storage.' }, { status: 500 });
    }
    revalidatePath('/login');
    return NextResponse.json({ success: true, config: nuevaConfig });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
