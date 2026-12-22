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
      .from('paquetes')
      .select(
        'id, nombre, descripcion, precio_contado, cuotas_sugeridas, creditos_diplomados, creditos_cursos, duracion_meses, beneficios, items_por_defecto'
      )
      .order('nombre', { ascending: true });

    if (error) throw error;

    return NextResponse.json({
      success: true,
      total: (data || []).length,
      paquetes: data || [],
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
