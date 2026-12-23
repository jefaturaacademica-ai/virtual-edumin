import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';
import { construirSlugPrograma } from '@/lib/utils/slugCatalogo';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const codigoParam = searchParams.get('codigo');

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
        slug: construirSlugPrograma({ titulo: c.titulo, id: c.id }),
      }));

    if (codigoParam !== null) {
      const clean = codigoParam.trim();
      if (!clean) {
        return NextResponse.json({
          success: true,
          existe: true,
          omitido: true,
          codigo_buscado: '',
          diplomado: null,
        });
      }
      const target = clean.toUpperCase();
      const encontrado = diplomados.find(
        (d: any) =>
          String(d.codigo || '').trim().toUpperCase() === target ||
          String(d.titulo || '').trim().toUpperCase() === target ||
          String(d.id || '').trim().toUpperCase() === target
      );
      return NextResponse.json({
        success: true,
        existe: Boolean(encontrado),
        codigo_buscado: clean,
        diplomado: encontrado || null,
      });
    }

    return NextResponse.json({
      success: true,
      total: diplomados.length,
      diplomados,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
