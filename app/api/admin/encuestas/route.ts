import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { PreguntaEncuesta, TipoAplicacionEncuesta } from '@/lib/types/encuestas';

const TIPOS_APLICACION_VALIDOS: TipoAplicacionEncuesta[] = [
  'GLOBAL_MODULO',
  'GLOBAL_CURSO',
  'GLOBAL_TALLER',
  'GLOBAL_DIPLOMADO',
  'ESPECIFICA',
];

function esTablaNoEncontrada(error: any): boolean {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.encuestas" does not exist') ||
    msg.includes('relation "encuestas" does not exist')
  );
}

function normalizarPreguntas(input: any): PreguntaEncuesta[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((p: any, idx: number) => {
      const tipo = ['escala', 'opcion_unica', 'opcion_multiple', 'texto'].includes(p?.tipo)
        ? p.tipo
        : 'escala';
      const opciones = Array.isArray(p?.opciones)
        ? p.opciones.map((o: any) => String(o || '').trim()).filter(Boolean)
        : [];
      return {
        id: String(p?.id || `p${idx + 1}`).trim(),
        orden: idx + 1,
        tipo,
        texto: String(p?.texto || '').trim(),
        opciones: tipo === 'texto' ? [] : opciones,
        requerida: Boolean(p?.requerida ?? true),
      };
    })
    .filter((p) => p.texto.length > 0);
}

export async function GET(request: NextRequest) {
  try {
    const admin = createAdminClient();
    const { searchParams } = new URL(request.url);
    const modeloId = searchParams.get('modelo_id');
    const tipoPrograma = searchParams.get('tipo_programa');

    const { data: modelosData, error: modErr } = await admin
      .from('encuestas')
      .select('*')
      .eq('registro_tipo', 'MODELO')
      .order('es_predeterminada', { ascending: false })
      .order('created_at', { ascending: false });

    if (modErr) {
      if (esTablaNoEncontrada(modErr)) {
        return NextResponse.json({
          success: true,
          tablaCreada: false,
          modelos: [],
          respuestas: [],
          resumen: {
            totalModelos: 0,
            modelosActivos: 0,
            totalRespuestas: 0,
            promedioGeneral: null,
          },
          error: 'La tabla public.encuestas aún no existe en Supabase. Ejecuta la migración SQL.',
        });
      }
      return NextResponse.json({ success: false, error: modErr.message }, { status: 500 });
    }

    let respQuery = admin
      .from('encuestas')
      .select('*')
      .eq('registro_tipo', 'RESPUESTA')
      .order('created_at', { ascending: false })
      .limit(500);

    if (modeloId) respQuery = respQuery.eq('modelo_id', modeloId);
    if (tipoPrograma && tipoPrograma !== 'TODOS') {
      respQuery = respQuery.eq('tipo_programa', tipoPrograma);
    }

    const { data: respuestasData, error: respErr } = await respQuery;
    if (respErr && !esTablaNoEncontrada(respErr)) {
      return NextResponse.json({ success: false, error: respErr.message }, { status: 500 });
    }

    const modelos = Array.isArray(modelosData) ? modelosData : [];
    const respuestas = Array.isArray(respuestasData) ? respuestasData : [];

    const puntajesValidos = respuestas
      .map((r: any) => Number(r.puntaje_promedio))
      .filter((n: number) => !Number.isNaN(n) && n > 0);
    const promedioGeneral =
      puntajesValidos.length > 0
        ? Number((puntajesValidos.reduce((a, b) => a + b, 0) / puntajesValidos.length).toFixed(2))
        : null;

    return NextResponse.json({
      success: true,
      tablaCreada: true,
      modelos,
      respuestas,
      resumen: {
        totalModelos: modelos.length,
        modelosActivos: modelos.filter((m: any) => m.activa).length,
        totalRespuestas: respuestas.length,
        promedioGeneral,
      },
    });
  } catch (err: any) {
    console.error('Error en GET /api/admin/encuestas:', err);
    return NextResponse.json({ success: false, error: err.message || 'Error inesperado' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = createAdminClient();
    const body = await request.json();

    const nombre = String(body?.nombre || '').trim();
    const descripcion = String(body?.descripcion || '').trim() || null;
    const indicaciones = String(body?.indicaciones || '').trim() || null;
    const tipoAplicacion: TipoAplicacionEncuesta = TIPOS_APLICACION_VALIDOS.includes(body?.tipo_aplicacion)
      ? body.tipo_aplicacion
      : 'GLOBAL_CURSO';
    const programasCodigos = Array.isArray(body?.programas_codigos)
      ? body.programas_codigos.map((c: any) => String(c || '').trim().toUpperCase()).filter(Boolean)
      : [];
    const activa = Boolean(body?.activa ?? false);
    const esPredeterminada = Boolean(body?.es_predeterminada ?? false);
    const preguntas = normalizarPreguntas(body?.preguntas);

    if (!nombre) {
      return NextResponse.json({ success: false, error: 'El nombre del modelo de encuesta es obligatorio.' }, { status: 400 });
    }
    if (preguntas.length === 0) {
      return NextResponse.json({ success: false, error: 'Agrega al menos una pregunta válida.' }, { status: 400 });
    }

    if (esPredeterminada && tipoAplicacion !== 'ESPECIFICA') {
      await admin
        .from('encuestas')
        .update({ es_predeterminada: false, updated_at: new Date().toISOString() })
        .eq('registro_tipo', 'MODELO')
        .eq('tipo_aplicacion', tipoAplicacion);
    }

    const { data, error } = await admin
      .from('encuestas')
      .insert({
        registro_tipo: 'MODELO',
        nombre,
        descripcion,
        indicaciones,
        tipo_aplicacion: tipoAplicacion,
        programas_codigos: tipoAplicacion === 'ESPECIFICA' ? programasCodigos : [],
        activa,
        es_predeterminada: tipoAplicacion === 'ESPECIFICA' ? false : esPredeterminada,
        preguntas,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      if (esTablaNoEncontrada(error)) {
        return NextResponse.json(
          { success: false, error: 'La tabla public.encuestas aún no existe en Supabase. Ejecuta la migración SQL primero.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, modelo: data });
  } catch (err: any) {
    console.error('Error en POST /api/admin/encuestas:', err);
    return NextResponse.json({ success: false, error: err.message || 'Error inesperado' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = createAdminClient();
    const body = await request.json();
    const id = String(body?.id || '').trim();

    if (!id) {
      return NextResponse.json({ success: false, error: 'Se requiere el id del modelo.' }, { status: 400 });
    }

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (body.nombre !== undefined) {
      const nom = String(body.nombre || '').trim();
      if (!nom) {
        return NextResponse.json({ success: false, error: 'El nombre no puede estar vacío.' }, { status: 400 });
      }
      updates.nombre = nom;
    }
    if (body.descripcion !== undefined) {
      updates.descripcion = String(body.descripcion || '').trim() || null;
    }
    if (body.indicaciones !== undefined) {
      updates.indicaciones = String(body.indicaciones || '').trim() || null;
    }
    if (body.tipo_aplicacion !== undefined && TIPOS_APLICACION_VALIDOS.includes(body.tipo_aplicacion)) {
      updates.tipo_aplicacion = body.tipo_aplicacion;
    }
    if (body.programas_codigos !== undefined) {
      updates.programas_codigos = Array.isArray(body.programas_codigos)
        ? body.programas_codigos.map((c: any) => String(c || '').trim().toUpperCase()).filter(Boolean)
        : [];
    }
    if (body.activa !== undefined) {
      updates.activa = Boolean(body.activa);
    }
    if (body.es_predeterminada !== undefined) {
      updates.es_predeterminada = Boolean(body.es_predeterminada);
    }
    if (body.preguntas !== undefined) {
      const preguntasNorm = normalizarPreguntas(body.preguntas);
      if (preguntasNorm.length === 0) {
        return NextResponse.json({ success: false, error: 'El modelo debe tener al menos una pregunta.' }, { status: 400 });
      }
      updates.preguntas = preguntasNorm;
    }

    const tipoFinal = updates.tipo_aplicacion;
    if (updates.es_predeterminada === true && tipoFinal && tipoFinal !== 'ESPECIFICA') {
      await admin
        .from('encuestas')
        .update({ es_predeterminada: false, updated_at: new Date().toISOString() })
        .eq('registro_tipo', 'MODELO')
        .eq('tipo_aplicacion', tipoFinal)
        .neq('id', id);
    }

    const { data, error } = await admin
      .from('encuestas')
      .update(updates)
      .eq('id', id)
      .eq('registro_tipo', 'MODELO')
      .select()
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, modelo: data });
  } catch (err: any) {
    console.error('Error en PATCH /api/admin/encuestas:', err);
    return NextResponse.json({ success: false, error: err.message || 'Error inesperado' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const admin = createAdminClient();
    const { searchParams } = new URL(request.url);
    const id = String(searchParams.get('id') || '').trim();

    if (!id) {
      return NextResponse.json({ success: false, error: 'Se requiere el id del modelo.' }, { status: 400 });
    }

    const { error } = await admin
      .from('encuestas')
      .delete()
      .eq('id', id)
      .eq('registro_tipo', 'MODELO');

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Error en DELETE /api/admin/encuestas:', err);
    return NextResponse.json({ success: false, error: err.message || 'Error inesperado' }, { status: 500 });
  }
}
