import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  mapModeloToDbRow,
  obtenerModelosCertificados,
  requireAdminSession,
} from '@/lib/utils/modelosCertificados';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const admin = createAdminClient();
    const { modelos, fuente, tablaExiste } = await obtenerModelosCertificados(admin);

    if (modelos.length === 0) {
      return NextResponse.json(
        {
          error: 'No hay modelos de certificados configurados en Supabase.',
          modelos: [],
          fuente,
          tablaExiste,
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { modelos, fuente, tablaExiste },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Error al obtener modelos de certificados' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const { modelos, usuarioEmail } = body;

    if (!Array.isArray(modelos)) {
      return NextResponse.json({ error: 'La lista de modelos es inválida.' }, { status: 400 });
    }

    const { admin } = auth;
    const rows = modelos.map(mapModeloToDbRow);

    let sincronizadoEnTabla = false;
    let tablaErrMsg: string | null = null;

    if (rows.length > 0) {
      const { error: upsertErr } = await admin
        .from('modelos_certificados')
        .upsert(rows, { onConflict: 'id' });

      if (upsertErr) {
        console.error('Error guardando modelos en modelos_certificados:', upsertErr);
        return NextResponse.json({ error: upsertErr.message }, { status: 500 });
      }

      sincronizadoEnTabla = true;
      // Eliminar de la tabla los modelos que ya no están en la lista enviada
      const { data: existentes } = await admin.from('modelos_certificados').select('id');
      const idsVigentes = new Set(rows.map((r) => r.id));
      const idsAEliminar = (existentes || [])
        .map((e: any) => String(e.id))
        .filter((id: string) => !idsVigentes.has(id));
      if (idsAEliminar.length > 0) {
        await admin.from('modelos_certificados').delete().in('id', idsAEliminar);
      }
    } else {
      // Si se envía lista vacía, limpiar tabla modelos_certificados
      await admin.from('modelos_certificados').delete().neq('id', '');
      sincronizadoEnTabla = true;
    }

    // audit_logs solo registra el historial de la acción realizada (nunca almacena modelos ni configuraciones)
    const { error: logErr } = await admin.from('audit_logs').insert({
      usuario_email: usuarioEmail || auth.email,
      accion: 'CONFIG_MODELOS_CERTIFICADOS',
      detalles: {
        tabla: 'modelos_certificados',
        ids: rows.map((r) => r.id),
        total: rows.length,
        timestamp: new Date().toISOString(),
      },
    });

    if (logErr) {
      console.error('Error guardando auditoría de modelos en audit_logs:', logErr);
    }

    return NextResponse.json({
      success: true,
      message: 'Modelos de certificados guardados en modelos_certificados.',
      total: modelos.length,
      sincronizadoEnTabla,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error guardando modelos' }, { status: 500 });
  }
}
