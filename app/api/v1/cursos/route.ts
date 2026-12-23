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
    const incluirTalleres = searchParams.get('incluir_talleres') === 'true';
    const codigoParam = searchParams.get('codigo');

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('diplomados_y_cursos')
      .select('id, codigo, titulo, categoria, tipo, nivel, horas, creditos, docente, precio')
      .order('titulo', { ascending: true });

    if (error) throw error;

    const cursos = (data || [])
      .filter((c: any) => {
        const t = String(c.tipo || '').toLowerCase();
        const code = String(c.codigo || '').toUpperCase();
        if (incluirTalleres || codigoParam !== null) {
          return t === 'curso' || t === 'taller' || code.startsWith('CUR-') || code.startsWith('TAL-');
        }
        return (t === 'curso' || code.startsWith('CUR-')) && !code.startsWith('DIP-') && !code.startsWith('TAL-');
      })
      .map((c: any) => ({
        ...c,
        titulo: String(c.titulo || '').trim().toUpperCase(),
        slug: construirSlugPrograma({ titulo: c.titulo, id: c.id }),
      }));

    if (codigoParam !== null) {
      const lista = codigoParam
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (lista.length === 0) {
        return NextResponse.json({
          success: true,
          existe: true,
          omitido: true,
          codigos_buscados: [],
          faltantes: [],
          cursos: [],
        });
      }

      const encontrados: any[] = [];
      const faltantes: string[] = [];

      for (const item of lista) {
        const target = item.toUpperCase();
        const match = cursos.find(
          (c: any) =>
            String(c.codigo || '').trim().toUpperCase() === target ||
            String(c.titulo || '').trim().toUpperCase() === target ||
            String(c.id || '').trim().toUpperCase() === target
        );
        if (match) encontrados.push(match);
        else faltantes.push(item);
      }

      return NextResponse.json({
        success: true,
        existe: faltantes.length === 0,
        codigos_buscados: lista,
        faltantes,
        cursos: encontrados,
      });
    }

    return NextResponse.json({
      success: true,
      total: cursos.length,
      cursos,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
