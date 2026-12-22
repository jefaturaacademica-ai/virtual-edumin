import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { EncuestaModelo, PreguntaEncuesta } from '@/lib/types/encuestas';

type TipoPrograma = 'MODULO' | 'CURSO' | 'TALLER' | 'DIPLOMADO';

function normalizarCodigo(s?: string | null): string {
  return String(s || '').trim().toUpperCase();
}

function normalizarTexto(s?: string | null): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function obtenerPerfilAutenticado(admin: any) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  let { data: profile } = await admin
    .from('profiles')
    .select('id, numero_documento, email')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile && user.email) {
    const { data: byEmail } = await admin
      .from('profiles')
      .select('id, numero_documento, email')
      .eq('email', user.email)
      .maybeSingle();
    profile = byEmail;
  }

  return profile || null;
}

function resolverModeloActivo(
  modelos: EncuestaModelo[],
  tipoPrograma: TipoPrograma,
  programaCodigo: string
): EncuestaModelo | null {
  const activos = modelos.filter((m) => m.activa === true);
  if (activos.length === 0) return null;

  const codNorm = normalizarCodigo(programaCodigo);

  // 1. Prioridad: encuesta específica asignada a este código de programa
  if (codNorm) {
    const especifica = activos.find((m) => {
      if (m.tipo_aplicacion !== 'ESPECIFICA') return false;
      const lista = Array.isArray(m.programas_codigos) ? m.programas_codigos : [];
      return lista.some((c) => normalizarCodigo(c) === codNorm);
    });
    if (especifica) return especifica;
  }

  // 2. Fallback: encuesta global activa para este tipo de producto (predeterminada primero)
  const tipoGlobal = `GLOBAL_${tipoPrograma}`;
  const globales = activos.filter((m) => m.tipo_aplicacion === tipoGlobal);
  if (globales.length === 0) return null;

  return globales.find((m) => m.es_predeterminada) || globales[0];
}

export async function GET(request: NextRequest) {
  try {
    const admin = createAdminClient();
    const profile = await obtenerPerfilAutenticado(admin);
    if (!profile) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const tipoRaw = normalizarCodigo(searchParams.get('tipo_programa')) as TipoPrograma;
    const tipoPrograma: TipoPrograma = ['MODULO', 'CURSO', 'TALLER', 'DIPLOMADO'].includes(tipoRaw)
      ? tipoRaw
      : 'CURSO';
    const programaCodigo = String(searchParams.get('programa_codigo') || '').trim();
    const programaTitulo = String(searchParams.get('programa_titulo') || '').trim();
    const moduloTitulo = String(searchParams.get('modulo_titulo') || '').trim();

    // Si el caller no envió un código de catálogo (ej. desde certificados), resolverlo por título en diplomados_y_cursos
    let codigoCatalogo = programaCodigo;
    const esCodigoCatalogo = /^(DIP|CUR|TAL)-/i.test(codigoCatalogo);
    if (!esCodigoCatalogo && programaTitulo) {
      const { data: progRow } = await admin
        .from('diplomados_y_cursos')
        .select('codigo, titulo')
        .ilike('titulo', `%${programaTitulo}%`)
        .limit(1)
        .maybeSingle();
      if (progRow?.codigo) {
        codigoCatalogo = String(progRow.codigo).trim();
      }
    }

    const { data: modelosData, error: modErr } = await admin
      .from('encuestas')
      .select('*')
      .eq('registro_tipo', 'MODELO')
      .eq('activa', true)
      .order('es_predeterminada', { ascending: false })
      .order('updated_at', { ascending: false });

    if (modErr) {
      return NextResponse.json({
        success: true,
        pendiente: false,
        yaRespondida: false,
        modelo: null,
      });
    }

    const modelo = resolverModeloActivo(
      (modelosData || []) as EncuestaModelo[],
      tipoPrograma,
      codigoCatalogo
    );

    if (!modelo) {
      return NextResponse.json({
        success: true,
        pendiente: false,
        yaRespondida: false,
        modelo: null,
      });
    }

    // Verificar si el estudiante ya respondió para este programa (y módulo si aplica)
    const { data: respuestasExistentes } = await admin
      .from('encuestas')
      .select('id, programa_codigo, programa_titulo, modulo_titulo, tipo_programa')
      .eq('registro_tipo', 'RESPUESTA')
      .eq('profile_id', profile.id)
      .eq('tipo_programa', tipoPrograma);

    const codNorm = normalizarCodigo(programaCodigo);
    const titNorm = normalizarTexto(programaTitulo);
    const modNorm = normalizarTexto(moduloTitulo);

    const yaRespondida = (respuestasExistentes || []).some((r: any) => {
      const rCod = normalizarCodigo(r.programa_codigo);
      const rTit = normalizarTexto(r.programa_titulo);
      const rMod = normalizarTexto(r.modulo_titulo);
      const coincidePrograma = (codNorm && rCod === codNorm) || (titNorm && rTit === titNorm);
      if (!coincidePrograma) return false;
      if (tipoPrograma === 'MODULO') {
        return !modNorm || rMod === modNorm;
      }
      return true;
    });

    return NextResponse.json({
      success: true,
      pendiente: !yaRespondida,
      yaRespondida,
      modelo: yaRespondida ? null : modelo,
    });
  } catch (err: any) {
    console.error('Error en GET /api/dashboard/encuestas:', err);
    return NextResponse.json({
      success: true,
      pendiente: false,
      yaRespondida: false,
      modelo: null,
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = createAdminClient();
    const profile = await obtenerPerfilAutenticado(admin);
    if (!profile) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    }

    const body = await request.json();
    const modeloId = String(body?.modelo_id || '').trim();
    const tipoRaw = normalizarCodigo(body?.tipo_programa) as TipoPrograma;
    const tipoPrograma: TipoPrograma = ['MODULO', 'CURSO', 'TALLER', 'DIPLOMADO'].includes(tipoRaw)
      ? tipoRaw
      : 'CURSO';
    const programaCodigo = String(body?.programa_codigo || '').trim().toUpperCase() || null;
    const programaTitulo = String(body?.programa_titulo || '').trim() || null;
    const moduloTitulo = String(body?.modulo_titulo || '').trim() || null;
    const respuestas = body?.respuestas && typeof body.respuestas === 'object' ? body.respuestas : {};

    if (!modeloId) {
      return NextResponse.json({ error: 'Falta el identificador de la encuesta.' }, { status: 400 });
    }

    // Obtener el modelo para validar obligatorias y calcular puntaje promedio
    const { data: modelo } = await admin
      .from('encuestas')
      .select('id, preguntas')
      .eq('id', modeloId)
      .eq('registro_tipo', 'MODELO')
      .maybeSingle();

    const preguntas: PreguntaEncuesta[] = Array.isArray(modelo?.preguntas) ? modelo.preguntas : [];

    for (const p of preguntas) {
      if (!p.requerida) continue;
      const val = respuestas[p.id];
      const vacio =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && val.trim() === '') ||
        (Array.isArray(val) && val.length === 0);
      if (vacio) {
        return NextResponse.json(
          { error: `Por favor responde la pregunta: "${p.texto}"` },
          { status: 400 }
        );
      }
    }

    // Calcular puntaje promedio (1 a 5) a partir de preguntas de tipo escala
    const puntajes: number[] = [];
    let comentario: string | null = null;
    for (const p of preguntas) {
      const val = respuestas[p.id];
      if (p.tipo === 'escala' && typeof val === 'string' && Array.isArray(p.opciones)) {
        const idx = p.opciones.indexOf(val);
        if (idx >= 0) {
          puntajes.push(idx + 1);
        }
      }
      if (p.tipo === 'texto' && typeof val === 'string' && val.trim() && !comentario) {
        comentario = val.trim();
      }
    }

    const puntajePromedio =
      puntajes.length > 0
        ? Number((puntajes.reduce((a, b) => a + b, 0) / puntajes.length).toFixed(2))
        : null;

    const { error: insErr } = await admin.from('encuestas').insert({
      registro_tipo: 'RESPUESTA',
      modelo_id: modeloId,
      profile_id: profile.id,
      numero_documento: profile.numero_documento || null,
      tipo_programa: tipoPrograma,
      programa_codigo: programaCodigo,
      programa_titulo: programaTitulo,
      modulo_titulo: moduloTitulo,
      respuestas,
      puntaje_promedio: puntajePromedio,
      comentario,
    });

    if (insErr) {
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, puntaje_promedio: puntajePromedio });
  } catch (err: any) {
    console.error('Error en POST /api/dashboard/encuestas:', err);
    return NextResponse.json({ error: err.message || 'Error inesperado.' }, { status: 500 });
  }
}
