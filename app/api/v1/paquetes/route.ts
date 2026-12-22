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
    const { searchParams } = new URL(request.url);
    const codigoParam = (searchParams.get('codigo') || '').trim();

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('paquetes')
      .select(
        'id, nombre, descripcion, precio_contado, cuotas_sugeridas, creditos_diplomados, creditos_cursos, duracion_meses, beneficios, items_por_defecto'
      )
      .order('nombre', { ascending: true });

    if (error) throw error;
    const paquetes = data || [];

    if (codigoParam) {
      const target = codigoParam.toUpperCase();
      const encontrado = paquetes.find(
        (p: any) =>
          String(p.id || '').trim().toUpperCase() === target ||
          String(p.nombre || '').trim().toUpperCase() === target
      );
      return NextResponse.json({
        success: true,
        existe: Boolean(encontrado),
        codigo_buscado: codigoParam,
        paquete: encontrado || null,
      });
    }

    return NextResponse.json({
      success: true,
      total: paquetes.length,
      paquetes,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
