import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  obtenerConfiguracionCumpleanos,
  guardarConfiguracionCumpleanos,
  type CumpleanosConfig,
} from '@/lib/services/cumpleanosService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const config = await obtenerConfiguracionCumpleanos();
    return NextResponse.json({ success: true, config });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const body = await req.json();
    const actual = await obtenerConfiguracionCumpleanos();
    let plantillas = Array.isArray(actual.plantillas) ? [...actual.plantillas] : [];
    let plantillaActivaId = actual.plantillaActivaId;
    let activo = actual.activo;

    // Acción 1: agregar una nueva plantilla HTML
    if (body.accion === 'agregar_plantilla') {
      const nombre = String(body.nombre || '').trim();
      const html = typeof body.html === 'string' ? body.html.trim() : '';
      if (!nombre) {
        return NextResponse.json({ error: 'Ingresa un nombre para la plantilla.' }, { status: 400 });
      }
      if (!html) {
        return NextResponse.json({ error: 'Sube un archivo HTML o pega el contenido HTML.' }, { status: 400 });
      }
      if (plantillas.some((p) => p.nombre.trim().toLowerCase() === nombre.toLowerCase())) {
        return NextResponse.json({ error: 'Ya existe una plantilla guardada con ese nombre.' }, { status: 400 });
      }

      const nueva = {
        id: `bday_${Date.now()}`,
        nombre,
        html,
        fecha: new Date().toISOString(),
      };
      plantillas = [nueva, ...plantillas].slice(0, 30);

      // Si no había ninguna activa, activar la recién subida opcionalmente si lo piden
      if (body.activar) {
        plantillaActivaId = nueva.id;
        activo = true;
      }
    } else {
      // Acción 2: guardar estado activo y plantilla seleccionada
      if (body.activo !== undefined) activo = Boolean(body.activo);
      if (body.plantillaActivaId !== undefined) {
        const nextId = body.plantillaActivaId ? String(body.plantillaActivaId) : null;
        if (nextId && !plantillas.some((p) => p.id === nextId)) {
          return NextResponse.json({ error: 'La plantilla seleccionada no existe.' }, { status: 400 });
        }
        plantillaActivaId = nextId;
      }
    }

    const nuevaConfig: CumpleanosConfig = {
      activo: Boolean(activo && plantillaActivaId),
      plantillaActivaId,
      plantillas,
    };

    const ok = await guardarConfiguracionCumpleanos(nuevaConfig);
    if (!ok) {
      return NextResponse.json(
        { success: false, error: 'No se pudo guardar la configuración en Supabase Storage.' },
        { status: 500 }
      );
    }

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
      return NextResponse.json({ error: 'Falta el id de la plantilla.' }, { status: 400 });
    }

    const actual = await obtenerConfiguracionCumpleanos();
    const plantillas = (actual.plantillas || []).filter((p) => p.id !== id);
    const eraActiva = actual.plantillaActivaId === id;

    const nuevaConfig: CumpleanosConfig = {
      activo: eraActiva ? false : actual.activo,
      plantillaActivaId: eraActiva ? null : actual.plantillaActivaId,
      plantillas,
    };

    const ok = await guardarConfiguracionCumpleanos(nuevaConfig);
    if (!ok) {
      return NextResponse.json({ success: false, error: 'No se pudo eliminar la plantilla.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, config: nuevaConfig });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
