import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';
import {
  buildCursoEntry,
  buildDetalleFinanciero,
  buildDiplomadoEntry,
  getPaqueteInfo,
  parseJsonList,
  validateCatalogSelection,
} from '@/lib/api/enrollment-helpers';
import { obtenerSiguientePagare } from '@/lib/utils/pagareCorrelativo';
import { obtenerSiguienteCorrelativo } from '@/lib/utils/reciboCorrelativo';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const {
      numero_documento,
      tipo_documento,
      nombres,
      apellidos,
      email,
      telefono,
      fecha_nacimiento,
      residencia,
      pais,
      departamento,
      ciudad,
      paquete,
      diplomado_inicial,
      cursos,
      numero_cuotas,
      monto_total,
      cuota_inicial_pagada,
      tipo_pago,
      metodo_pago,
      nro_recibo,
      nro_operacion,
      nro_pagare,
    } = body;

    const numDoc = String(numero_documento || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanNombres = String(nombres || '').trim();
    const cleanApellidos = String(apellidos || '').trim();

    if (!numDoc || !cleanEmail || !cleanNombres || !cleanApellidos) {
      return NextResponse.json(
        {
          success: false,
          error: 'Campos requeridos faltantes: numero_documento, nombres, apellidos, email',
        },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const fechaInscripcionHoy = new Date().toISOString().split('T')[0];

    const cursosArr = Array.isArray(cursos)
      ? cursos.map((c: unknown) => String(c || '').trim()).filter(Boolean)
      : typeof cursos === 'string'
        ? cursos.split(',').map((c) => c.trim()).filter(Boolean)
        : [];

    const validacion = await validateCatalogSelection(admin, {
      paquete: paquete || 'COMPLETO',
      diplomado_inicial,
      cursosArr,
    });

    if (!validacion.valid) {
      return NextResponse.json(
        {
          success: false,
          error: validacion.error,
        },
        { status: 400 }
      );
    }

    // Normalizar residencia
    let residenciaStr: string | null = null;
    if (residencia && typeof residencia === 'object') {
      residenciaStr = JSON.stringify(residencia);
    } else if (typeof residencia === 'string' && residencia.trim()) {
      residenciaStr = residencia.trim();
    } else if (pais || departamento || ciudad) {
      residenciaStr = JSON.stringify({
        pais: pais || 'Perú',
        departamento: departamento || '',
        ciudad: ciudad || '',
      });
    }

    const dipTituloInput = diplomado_inicial ? String(diplomado_inicial).trim() : '';
    const diplomadoEntry = dipTituloInput
      ? await buildDiplomadoEntry(admin, dipTituloInput, fechaInscripcionHoy)
      : null;

    const cursosEntries = await Promise.all(
      cursosArr.map((c) => buildCursoEntry(admin, c, fechaInscripcionHoy, false))
    );

    const pkgInfo = await getPaqueteInfo(admin, paquete || 'COMPLETO');
    const totalContrato = Number(monto_total) || 540;
    const pagoInicial = Number(cuota_inicial_pagada) || 0;
    const saldoPendiente = Math.max(0, totalContrato - pagoInicial);
    const numCuotas = Math.min(6, Math.max(1, Number(numero_cuotas) || 3));

    // Calcular correlativos oficiales si no se enviaron explícitamente
    let nroPagareFinal = nro_pagare;
    let nroReciboFinal = nro_recibo;
    if (!nroPagareFinal || (pagoInicial > 0 && !nroReciboFinal)) {
      const { data: pagosExistentes } = await admin
        .from('pagos')
        .select('nro_pagare, detalle_financiero');
      if (!nroPagareFinal) {
        nroPagareFinal = obtenerSiguientePagare(pagosExistentes || [], []);
      }
      if (pagoInicial > 0 && !nroReciboFinal) {
        nroReciboFinal = obtenerSiguienteCorrelativo(pagosExistentes || [], []);
      }
    }

    const programaPrincipal = diplomadoEntry ? diplomadoEntry.titulo : (cursosEntries[0]?.titulo || pkgInfo.paquete_id);

    const detalleFinanciero = buildDetalleFinanciero({
      tipo: tipo_pago || 'PAGARE',
      programa: programaPrincipal,
      numCuotas,
      pagoInicial,
      saldoPendiente,
      metodoPago: metodo_pago,
      nroRecibo: nroReciboFinal,
      nroOperacion: nro_operacion ?? null,
    });

    // 1. Verificar si ya existe en profiles
    const { data: existente } = await admin
      .from('profiles')
      .select('id, numero_documento, diplomados, cursos')
      .eq('numero_documento', numDoc)
      .maybeSingle();

    if (existente) {
      const dipActuales = parseJsonList(existente.diplomados, 'DIPLOMADOS_LIST|');
      const yaTieneDip = diplomadoEntry
        ? dipActuales.some(
            (d) => String(d?.titulo || '').trim().toUpperCase() === diplomadoEntry.titulo.toUpperCase()
          )
        : true;

      const cursosActuales = parseJsonList(existente.cursos, 'CURSOS_LIST|');
      let cursosAgregados = 0;
      for (const cEntry of cursosEntries) {
        if (
          !cursosActuales.some(
            (c) => String(c?.titulo || '').trim().toUpperCase() === cEntry.titulo.toUpperCase()
          )
        ) {
          cursosActuales.push(cEntry);
          cursosAgregados++;
        }
      }

      if (yaTieneDip) {
        if (cursosAgregados === 0) {
          return NextResponse.json(
            {
              success: false,
              error: `El estudiante con documento ${numDoc} ya está matriculado en "${programaPrincipal}" (ID: ${existente.id})`,
            },
            { status: 409 }
          );
        }

        const { error: updCursosErr } = await admin
          .from('profiles')
          .update({ cursos: cursosActuales })
          .eq('id', existente.id);

        if (updCursosErr) throw updCursosErr;

        return NextResponse.json({
          success: true,
          message: `Se agregaron ${cursosAgregados} curso(s) faltante(s) al estudiante existente`,
          estudiante: { id: existente.id, numero_documento: numDoc, cursos_agregados: cursosAgregados },
        });
      }

      if (diplomadoEntry) dipActuales.push(diplomadoEntry);

      const { error: updErr } = await admin
        .from('profiles')
        .update({
          diplomados: dipActuales,
          ...(cursosActuales.length > 0 ? { cursos: cursosActuales } : {}),
          ...(fecha_nacimiento ? { fecha_nacimiento } : {}),
          ...(residenciaStr ? { residencia: residenciaStr } : {}),
        })
        .eq('id', existente.id);

      if (updErr) throw updErr;

      await admin.from('pagos').insert({
        profile_id: existente.id,
        numero_documento: numDoc,
        monto: totalContrato,
        nro_pagare: nroPagareFinal,
        paquete_id: pkgInfo.paquete_id,
        paquete_snapshot: pkgInfo.paquete_snapshot,
        creditos: pkgInfo.creditos,
        fecha_vencimiento: pkgInfo.fecha_vencimiento,
        detalle_financiero: detalleFinanciero,
        estado: saldoPendiente === 0 ? 'Pagado' : 'Pendiente',
      });

      return NextResponse.json({
        success: true,
        message: `Nuevo programa "${programaPrincipal}" agregado al estudiante existente vía API`,
        estudiante: {
          id: existente.id,
          numero_documento: numDoc,
          nombres: cleanNombres,
          apellidos: cleanApellidos,
          email: cleanEmail,
          paquete_adquirido: pkgInfo.paquete_id,
          diplomado_inicial: diplomadoEntry?.titulo || null,
          total_facturado: totalContrato,
          cuota_inicial_pagada: pagoInicial,
          saldo_pendiente: saldoPendiente,
        },
      });
    }

    // 2. Crear usuario en Supabase Auth
    let userId: string;
    const { data: authUser, error: authError } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password: numDoc,
      email_confirm: true,
    });

    if (authError) {
      if (authError.message.toLowerCase().includes('already')) {
        const { data: listUsers } = await admin.auth.admin.listUsers();
        const found = listUsers?.users?.find((u) => u.email === cleanEmail);
        if (!found) throw authError;
        userId = found.id;
      } else {
        throw authError;
      }
    } else {
      userId = authUser.user.id;
    }

    // 3. Crear registro en profiles
    const { error: profileError } = await admin.from('profiles').insert({
      id: userId,
      roles: { administrativo: null, academico: 'ESTUDIANTE' },
      numero_documento: numDoc,
      tipo_documento: tipo_documento || (numDoc.length === 8 ? 'DNI' : 'OTRO'),
      nombres: cleanNombres,
      apellidos: cleanApellidos,
      email: cleanEmail,
      telefono: telefono ? String(telefono).trim() : '',
      ...(fecha_nacimiento ? { fecha_nacimiento } : {}),
      ...(residenciaStr ? { residencia: residenciaStr } : {}),
      diplomados: diplomadoEntry ? [diplomadoEntry] : [],
      ...(cursosEntries.length > 0 ? { cursos: cursosEntries } : {}),
      bloqueado: false,
      debe_cambiar_password: false,
      created_at: new Date().toISOString(),
    });

    if (profileError) throw profileError;

    // 4. Crear contrato en pagos
    await admin.from('pagos').insert({
      profile_id: userId,
      numero_documento: numDoc,
      monto: totalContrato,
      nro_pagare: nroPagareFinal,
      paquete_id: pkgInfo.paquete_id,
      paquete_snapshot: pkgInfo.paquete_snapshot,
      creditos: pkgInfo.creditos,
      fecha_vencimiento: pkgInfo.fecha_vencimiento,
      detalle_financiero: detalleFinanciero,
      estado: saldoPendiente === 0 ? 'Pagado' : 'Pendiente',
      created_at: new Date().toISOString(),
    });

    // 5. Auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'api_v1_integration',
        accion: 'MATRICULA_EXTERNA_API',
        detalles: {
          numero_documento: numDoc,
          alumno: `${cleanNombres} ${cleanApellidos}`,
          paquete: pkgInfo.paquete_id,
          monto_total: totalContrato,
        },
      });
    } catch {}

    return NextResponse.json(
      {
        success: true,
        message: 'Estudiante matriculado y activado exitosamente vía API',
        estudiante: {
          id: userId,
          numero_documento: numDoc,
          nombres: cleanNombres,
          apellidos: cleanApellidos,
          email: cleanEmail,
          paquete_adquirido: pkgInfo.paquete_id,
          diplomado_inicial: diplomadoEntry?.titulo || null,
          total_facturado: totalContrato,
          cuota_inicial_pagada: pagoInicial,
          saldo_pendiente: saldoPendiente,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
