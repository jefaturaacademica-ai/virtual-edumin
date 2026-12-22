import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('diplomados_y_cursos')
      .select('id, codigo, titulo, categoria, tipo, nivel, horas, creditos, docente, precio, modulos')
      .order('titulo', { ascending: true });

    if (error) throw error;

    const diplomados = (data || [])
      .filter((c: any) => {
        const t = String(c.tipo || '').toLowerCase();
        const code = String(c.codigo || '').toUpperCase();
        return t === 'diplomado' || code.startsWith('DIP-');
      })
      .map((c: any) => ({
        ...c,
        titulo: String(c.titulo || '').trim().toUpperCase(),
      }));

    return NextResponse.json({
      success: true,
      total: diplomados.length,
      diplomados,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
