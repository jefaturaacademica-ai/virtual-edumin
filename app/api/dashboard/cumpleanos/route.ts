import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  obtenerConfiguracionCumpleanos,
  obtenerFechaHoyPeru,
  esCumpleanosHoy,
  aplicarVariablesCumpleanos,
} from '@/lib/services/cumpleanosService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ mostrar: false });
    }

    const config = await obtenerConfiguracionCumpleanos();
    if (!config.activo || !config.plantillaActivaId) {
      return NextResponse.json({ mostrar: false });
    }

    const plantilla = (config.plantillas || []).find((p) => p.id === config.plantillaActivaId);
    if (!plantilla || !plantilla.html) {
      return NextResponse.json({ mostrar: false });
    }

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from('profiles')
      .select('id, nombres, apellidos, fecha_nacimiento')
      .eq('id', user.id)
      .maybeSingle();

    if (!profile || !esCumpleanosHoy(profile.fecha_nacimiento)) {
      return NextResponse.json({ mostrar: false });
    }

    const primerNombre = String(profile.nombres || '').trim().split(/\s+/)[0] || 'Estudiante';
    const nombreCompleto = `${profile.nombres || ''} ${profile.apellidos || ''}`.trim() || primerNombre;
    const htmlRenderizado = aplicarVariablesCumpleanos(plantilla.html, primerNombre);

    return NextResponse.json({
      mostrar: true,
      userId: profile.id,
      fechaHoy: obtenerFechaHoyPeru(),
      nombre: nombreCompleto,
      plantilla: {
        id: plantilla.id,
        nombre: plantilla.nombre,
        html: htmlRenderizado,
      },
    });
  } catch (err: any) {
    console.error('Error verificando cumpleaños:', err?.message || err);
    return NextResponse.json({ mostrar: false });
  }
}
