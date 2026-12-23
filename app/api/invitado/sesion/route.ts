import { NextResponse } from 'next/server';
import { obtenerConfiguracionInvitado } from '@/lib/services/invitadoService';
import { aInvitadoPublicConfig } from '@/lib/types/invitado';

export const dynamic = 'force-dynamic';

export const INVITADO_COOKIE_NAME = 'edumin_invitado';
export const INVITADO_PERFIL_COOKIE_NAME = 'edumin_invitado_perfil';
export const INVITADO_CANJES_COOKIE_NAME = 'edumin_invitado_canjes';

export async function POST(req: Request) {
  try {
    const config = await obtenerConfiguracionInvitado();
    if (!config.activo) {
      return NextResponse.json(
        { success: false, error: 'El modo invitado se encuentra desactivado en este momento.' },
        { status: 403 }
      );
    }

    let perfilSlug = '';
    try {
      const body = await req.json();
      if (typeof body?.perfilSlug === 'string') {
        perfilSlug = body.perfilSlug.trim().toLowerCase();
      }
    } catch {
      // body opcional
    }

    const publicConfig = aInvitadoPublicConfig(config);
    const maxAgeSeconds = Math.max(300, publicConfig.duracionMinutos * 60);

    const res = NextResponse.json({ success: true, config: publicConfig, perfilSlug: perfilSlug || null });
    res.cookies.set(INVITADO_COOKIE_NAME, '1', {
      path: '/',
      maxAge: maxAgeSeconds,
      sameSite: 'lax',
      httpOnly: false,
    });
    if (perfilSlug) {
      res.cookies.set(INVITADO_PERFIL_COOKIE_NAME, perfilSlug, {
        path: '/',
        maxAge: maxAgeSeconds,
        sameSite: 'lax',
        httpOnly: false,
      });
    } else {
      res.cookies.set(INVITADO_PERFIL_COOKIE_NAME, '', {
        path: '/',
        maxAge: 0,
        sameSite: 'lax',
      });
    }
    res.cookies.set('edumin_active_view', 'estudiante', {
      path: '/',
      maxAge: maxAgeSeconds,
      sameSite: 'lax',
      httpOnly: false,
    });
    res.cookies.set(INVITADO_CANJES_COOKIE_NAME, '', {
      path: '/',
      maxAge: 0,
      sameSite: 'lax',
    });
    return res;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(INVITADO_COOKIE_NAME, '', {
    path: '/',
    maxAge: 0,
    sameSite: 'lax',
  });
  res.cookies.set(INVITADO_PERFIL_COOKIE_NAME, '', {
    path: '/',
    maxAge: 0,
    sameSite: 'lax',
  });
  res.cookies.set(INVITADO_CANJES_COOKIE_NAME, '', {
    path: '/',
    maxAge: 0,
    sameSite: 'lax',
  });
  return res;
}
