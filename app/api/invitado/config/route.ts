import { NextResponse } from 'next/server';
import { obtenerConfiguracionInvitado } from '@/lib/services/invitadoService';
import { aInvitadoPublicConfig } from '@/lib/types/invitado';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const config = await obtenerConfiguracionInvitado();
    return NextResponse.json(
      { success: true, config: aInvitadoPublicConfig(config) },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
