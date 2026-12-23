import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  obtenerConfiguracionInvitado,
  guardarConfiguracionInvitado,
  verificarColisionDniInvitado,
} from '@/lib/services/invitadoService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [config, colision] = await Promise.all([
      obtenerConfiguracionInvitado(),
      verificarColisionDniInvitado(),
    ]);
    return NextResponse.json(
      { success: true, config, colision },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    }

    const body = await req.json();
    const config = await guardarConfiguracionInvitado({
      activo: typeof body.activo === 'boolean' ? body.activo : undefined,
      nombresInvitado: typeof body.nombresInvitado === 'string' ? body.nombresInvitado : undefined,
      apellidosInvitado: typeof body.apellidosInvitado === 'string' ? body.apellidosInvitado : undefined,
      creditosDiplomados: body.creditosDiplomados,
      creditosCursos: body.creditosCursos,
      clasesLiberadas: body.clasesLiberadas,
      mostrarDreambuilder:
        typeof body.mostrarDreambuilder === 'boolean' ? body.mostrarDreambuilder : undefined,
      duracionMinutos: body.duracionMinutos,
      mensajeBloqueado:
        typeof body.mensajeBloqueado === 'string' ? body.mensajeBloqueado : undefined,
      perfilesPersonalizados: Array.isArray(body.perfilesPersonalizados)
        ? body.perfilesPersonalizados
        : undefined,
    });

    revalidatePath('/login');
    revalidatePath('/dashboard');
    revalidatePath('/admin/configuracion');

    return NextResponse.json({ success: true, config });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
