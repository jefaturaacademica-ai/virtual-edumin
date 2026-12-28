import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  try {
    const admin = createAdminClient();

    // Leer solicitudes directamente desde la columna profiles.solicitud_rectificacion
    const { data: profilesConSolicitud, error: solErr } = await admin
      .from('profiles')
      .select('id, numero_documento, tipo_documento, nombres, apellidos, email, solicitud_rectificacion')
      .not('solicitud_rectificacion', 'is', null);

    if (solErr) {
      return NextResponse.json({ error: solErr.message }, { status: 500 });
    }

    const solicitudesFormateadas = (profilesConSolicitud || [])
      .map((p: any) => {
        const det = (p.solicitud_rectificacion || {}) as Record<string, any>;
        const fechaRaw = det.fecha_solicitud || det.fecha_resolucion || new Date().toISOString();
        return {
          id: p.id,
          solicitudId: p.id,
          estudianteId: p.id,
          nombreActual: det.nombres_actuales && det.apellidos_actuales
            ? `${det.nombres_actuales} ${det.apellidos_actuales}`
            : `${p.nombres || ''} ${p.apellidos || ''}`.trim() || 'Estudiante EDUMIN',
          nombresActuales: det.nombres_actuales || p.nombres || '',
          apellidosActuales: det.apellidos_actuales || p.apellidos || '',
          tipoDocumentoActual: det.tipo_documento_actual || p.tipo_documento || 'DNI',
          dniActual: det.dni_actual || p.numero_documento || '',
          email: det.email_actual || p.email || '',
          nombresSolicitados: det.nombres_solicitados || p.nombres || '',
          apellidosSolicitados: det.apellidos_solicitados || p.apellidos || '',
          dniSolicitado: det.dni_solicitado || p.numero_documento || '',
          emailSolicitado: det.email_solicitado || p.email || '',
          tipoDocumentoSolicitado: det.tipo_documento_solicitado || p.tipo_documento || 'DNI',
          motivo: det.motivo || 'Rectificación de datos de certificación',
          declaracionJurada: Boolean(det.declaracion_jurada),
          fecha: String(fechaRaw).split('T')[0],
          _sortDate: fechaRaw,
          estado: det.estado || 'Pendiente'
        };
      })
      .sort((a: any, b: any) => String(b._sortDate).localeCompare(String(a._sortDate)))
      .map(({ _sortDate, ...rest }: any) => rest);

    return NextResponse.json({
      solicitudes: solicitudesFormateadas
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al obtener solicitudes de rectificación' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { studentId, solicitudId, nombres, apellidos, numero_documento, tipo_documento, email, accion } = body;

    const admin = createAdminClient();

    if (accion === 'aprobar' || accion === 'editar_directo') {
      if (!studentId && !numero_documento) {
        return NextResponse.json({ error: 'Identificador de estudiante es requerido' }, { status: 400 });
      }

      // 1. Obtener perfil actual antes de actualizar para conocer DNI/correo previos y contraseña
      let currentQuery = admin
        .from('profiles')
        .select('id, numero_documento, tipo_documento, email, nombres, apellidos, contrasena, solicitud_rectificacion');
      if (studentId) {
        currentQuery = currentQuery.eq('id', studentId);
      } else {
        currentQuery = currentQuery.eq('numero_documento', numero_documento);
      }
      const { data: currentProfile } = await currentQuery.maybeSingle();

      const targetId = currentProfile?.id || studentId;
      const oldDni = String(currentProfile?.numero_documento || '').trim();
      const oldEmail = String(currentProfile?.email || '').trim().toLowerCase();

      const nombresFinal = nombres ? String(nombres).trim() : (currentProfile?.nombres || '');
      const apellidosFinal = apellidos ? String(apellidos).trim() : (currentProfile?.apellidos || '');
      const dniFinal = numero_documento ? String(numero_documento).trim() : oldDni;
      const emailFinal = email ? String(email).trim().toLowerCase() : oldEmail;

      const updateFields: Record<string, any> = {};
      if (nombresFinal) updateFields.nombres = nombresFinal;
      if (apellidosFinal) updateFields.apellidos = apellidosFinal;
      if (dniFinal) {
        updateFields.numero_documento = dniFinal;
      }
      if (tipo_documento && ['DNI', 'CE', 'PASAPORTE', 'OTRO'].includes(String(tipo_documento).toUpperCase().trim())) {
        updateFields.tipo_documento = String(tipo_documento).toUpperCase().trim();
      }
      if (emailFinal) {
        updateFields.email = emailFinal;
      }

      // Si el estudiante mantenía su contraseña inicial igual al DNI anterior, actualizarla al nuevo DNI
      const mantienePasswordInicial =
        !currentProfile?.contrasena ||
        String(currentProfile.contrasena).trim() === '' ||
        (oldDni && String(currentProfile.contrasena).trim() === oldDni);
      if (dniFinal && oldDni && dniFinal !== oldDni && currentProfile?.contrasena && String(currentProfile.contrasena).trim() === oldDni) {
        updateFields.contrasena = dniFinal;
      }

      if (currentProfile?.solicitud_rectificacion) {
        updateFields.solicitud_rectificacion = {
          ...(currentProfile.solicitud_rectificacion as Record<string, any>),
          estado: 'Aprobada',
          fecha_resolucion: new Date().toISOString()
        };
      }

      const { data: updated, error } = await admin
        .from('profiles')
        .update(updateFields)
        .eq('id', targetId)
        .select()
        .maybeSingle();

      if (error) {
        return NextResponse.json({ error: `Error al actualizar datos en Supabase: ${error.message}` }, { status: 500 });
      }

      // 2. Sincronizar Supabase Auth (email, metadata de documento y contraseña inicial si aplica)
      if (targetId && (emailFinal !== oldEmail || (dniFinal && dniFinal !== oldDni))) {
        try {
          const authUpdates: Record<string, any> = {};
          if (emailFinal && emailFinal !== oldEmail) {
            authUpdates.email = emailFinal;
            authUpdates.email_confirm = true;
          }
          if (dniFinal && dniFinal !== oldDni) {
            authUpdates.user_metadata = { numero_documento: dniFinal };
            if (mantienePasswordInicial) {
              authUpdates.password = dniFinal;
            }
          }
          if (Object.keys(authUpdates).length > 0) {
            await admin.auth.admin.updateUserById(targetId, authUpdates);
          }
        } catch (authErr) {
          console.warn('No se pudo sincronizar auth.users al aprobar rectificación:', authErr);
        }
      }

      // 3. Actualizar certificados ya emitidos para que reflejen los datos rectificados
      const tipoDocFinal = updateFields.tipo_documento || null;
      if ((targetId || oldDni) && (nombresFinal || apellidosFinal || dniFinal || tipoDocFinal)) {
        const nombreCompletoFinal = `${nombresFinal} ${apellidosFinal}`.trim();
        const certUpdates: Record<string, any> = {};
        if (nombreCompletoFinal) certUpdates.estudiante_nombre = nombreCompletoFinal;
        if (dniFinal) certUpdates.numero_documento = dniFinal;
        if (tipoDocFinal) certUpdates.tipo_documento = tipoDocFinal;
        if (targetId) certUpdates.profile_id = targetId;
        if (Object.keys(certUpdates).length > 0) {
          try {
            let certQuery = admin.from('certificaciones').update(certUpdates);
            if (targetId && oldDni) {
              certQuery = certQuery.or(`profile_id.eq.${targetId},numero_documento.eq.${oldDni}`);
            } else if (targetId) {
              certQuery = certQuery.eq('profile_id', targetId);
            } else {
              certQuery = certQuery.eq('numero_documento', oldDni);
            }
            await certQuery;
          } catch (certErr) {
            console.warn('No se pudieron actualizar certificados previos:', certErr);
          }
        }
      }

      // 4. Audit Log (solo historial)
      try {
        await admin.from('audit_logs').insert({
          usuario_id: targetId || null,
          usuario_email: emailFinal || 'admin@edumin.pe',
          accion: 'APROBAR_ACTUALIZACION_DATOS',
          detalles: {
            solicitudId,
            studentId: targetId,
            nuevosNombres: updated?.nombres || nombresFinal,
            nuevosApellidos: updated?.apellidos || apellidosFinal,
            nuevoDni: updated?.numero_documento || dniFinal,
            nuevoEmail: updated?.email || emailFinal
          }
        });
      } catch (e: any) {
        console.error(e);
      }

      return NextResponse.json({ success: true, estudiante: updated });
    }

    if (accion === 'rechazar') {
      const targetId = studentId || solicitudId;
      if (targetId) {
        const { data: prof } = await admin
          .from('profiles')
          .select('solicitud_rectificacion')
          .eq('id', targetId)
          .maybeSingle();

        if (prof?.solicitud_rectificacion) {
          await admin
            .from('profiles')
            .update({
              solicitud_rectificacion: {
                ...(prof.solicitud_rectificacion as Record<string, any>),
                estado: 'Rechazada',
                fecha_resolucion: new Date().toISOString()
              }
            })
            .eq('id', targetId);
        }
      }

      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'RECHAZAR_SOLICITUD_DATOS',
          detalles: { solicitudId, studentId }
        });
      } catch (e: any) {
        console.error(e);
      }

      return NextResponse.json({ success: true, message: 'Solicitud rechazada' });
    }

    return NextResponse.json({ success: true, message: 'Solicitud procesada' });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error inesperado' }, { status: 500 });
  }
}
