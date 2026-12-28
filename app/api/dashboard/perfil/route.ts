import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { tieneCodigoPaisCelular } from '@/lib/utils/paisesYRegiones';

async function obtenerSolicitudPendiente(admin: any, profileId: string) {
  const { data } = await admin
    .from('profiles')
    .select('solicitud_rectificacion')
    .eq('id', profileId)
    .maybeSingle();

  const sol = data?.solicitud_rectificacion;
  if (sol && sol.estado === 'Pendiente') {
    return { id: profileId, ...sol };
  }
  return null;
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    const admin = createAdminClient();
    const solicitudPendiente = await obtenerSolicitudPendiente(admin, user.id);
    return NextResponse.json({ solicitudPendiente });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al consultar solicitud' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'No autorizado. Inicie sesión.' }, { status: 401 });
    }

    const body = await request.json();
    const { 
      action, 
      foto_perfil, 
      celular, 
      residencia, 
      fecha_nacimiento,
      nombresSolicitados, 
      apellidosSolicitados, 
      dniSolicitado, 
      tipoDocumentoSolicitado,
      emailSolicitado,
      motivo, 
      declaracionJurada 
    } = body;

    const admin = createAdminClient();

    // 1. Obtener Perfil Actual
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
    }

    // 2. Procesar actualización de foto de perfil
    let finalFotoUrl = profile.foto_perfil || null;
    let fotoActualizada = false;

    if (action === 'actualizar_foto') {
      fotoActualizada = true;
      if (!foto_perfil || foto_perfil === '') {
        try {
          const { data: files } = await admin.storage.from('avatars').list(profile.id);
          if (files && files.length > 0) {
            const filePaths = files.map((f: any) => `${profile.id}/${f.name}`);
            await admin.storage.from('avatars').remove(filePaths);
          }
        } catch (delErr) {
          console.warn('Advertencia limpiando foto en Supabase Storage:', delErr);
        }
        finalFotoUrl = null;
      } else if (typeof foto_perfil === 'string' && foto_perfil.startsWith('data:image/')) {
        try {
          const matches = foto_perfil.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
          if (matches && matches.length === 3) {
            const contentType = matches[1];
            const base64Data = matches[2];
            const buffer = Buffer.from(base64Data, 'base64');
            const fileName = `${profile.id}/avatar.jpg`;

            const { data: buckets } = await admin.storage.listBuckets();
            const bucketExiste = buckets?.some((b: any) => b.name === 'avatars');
            if (!bucketExiste) {
              await admin.storage.createBucket('avatars', {
                public: true,
                fileSizeLimit: 5242880,
                allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/jpg']
              });
            }

            const { error: uploadErr } = await admin.storage
              .from('avatars')
              .upload(fileName, buffer, {
                contentType: 'image/jpeg',
                upsert: true
              });

            if (!uploadErr) {
              const { data: { publicUrl } } = admin.storage
                .from('avatars')
                .getPublicUrl(fileName);
              finalFotoUrl = `${publicUrl}?v=${Date.now()}`;
            } else {
              console.warn('Advertencia subiendo foto a storage:', uploadErr.message);
            }
          }
        } catch (storageErr) {
          console.error('Error procesando imagen para Supabase Storage:', storageErr);
        }
      }
    }

    // 3. Actualizar datos de contacto directos (celular/teléfono y residencia) en profiles
    const profileUpdates: any = {};
    if (fotoActualizada) {
      profileUpdates.foto_perfil = finalFotoUrl;
    }
    if (celular !== undefined && celular !== null) {
      const celTrim = String(celular).trim();
      if (celTrim && !tieneCodigoPaisCelular(celTrim)) {
        return NextResponse.json(
          { error: 'El número de celular debe incluir el código de país (ej. +51 987654321).' },
          { status: 400 }
        );
      }
      profileUpdates.telefono = celTrim;
    }
    if (residencia !== undefined && residencia !== null) {
      profileUpdates.residencia = residencia;
    }
    if (fecha_nacimiento !== undefined && fecha_nacimiento !== null) {
      profileUpdates.fecha_nacimiento = fecha_nacimiento ? String(fecha_nacimiento).trim() : null;
    }

    let updatedProfile = profile;
    if (Object.keys(profileUpdates).length > 0) {
      const { data: up, error: updateErr } = await admin
        .from('profiles')
        .update(profileUpdates)
        .eq('id', profile.id)
        .select()
        .single();

      if (!updateErr && up) {
        updatedProfile = up;
      } else if (updateErr) {
        console.error('Error actualizando profiles:', updateErr);
      }
    }

    if (action === 'actualizar_contacto') {
      return NextResponse.json({
        success: true,
        message: 'Datos de contacto actualizados correctamente.',
        profile: updatedProfile
      });
    }

    // 3b. Cambiar contraseña sincronizando auth.users y profiles.contrasena
    if (action === 'cambiar_password') {
      const actual = typeof body.passwordActual === 'string' ? body.passwordActual.trim() : '';
      const nueva = typeof body.nuevaPassword === 'string' ? body.nuevaPassword.trim() : '';

      if (!nueva || nueva.length < 8) {
        return NextResponse.json(
          { error: 'La nueva contraseña debe tener al menos 8 caracteres.' },
          { status: 400 }
        );
      }

      if (actual) {
        const hasCustomPassword = Boolean(profile.contrasena && String(profile.contrasena).trim() !== '');
        const matchCustom = hasCustomPassword && actual === String(profile.contrasena).trim();
        const matchDoc = actual === String(profile.numero_documento || '').trim();
        if (!matchCustom && !matchDoc) {
          return NextResponse.json(
            { error: 'La contraseña actual no es correcta.' },
            { status: 400 }
          );
        }
      }

      const { error: authUpdErr } = await admin.auth.admin.updateUserById(user.id, {
        password: nueva,
      });
      if (authUpdErr) {
        return NextResponse.json(
          { error: authUpdErr.message || 'No se pudo actualizar la contraseña en autenticación.' },
          { status: 500 }
        );
      }

      const { error: profUpdErr } = await admin
        .from('profiles')
        .update({
          contrasena: nueva,
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);

      if (profUpdErr) {
        return NextResponse.json(
          { error: profUpdErr.message || 'No se pudo guardar la contraseña en el perfil.' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        message: 'Contraseña actualizada correctamente.',
      });
    }

    // 4. Si es solicitud de cambio de datos personales (nombres / DNI / correo)
    let solicitudCreada = null;
    if (action === 'solicitud_cambio_datos' || nombresSolicitados || dniSolicitado || emailSolicitado) {
      const dniActual = profile.numero_documento || profile.numero_documento || '';
      const emailActual = (profile.email || user.email || '').trim().toLowerCase();
      const emailNuevo = emailSolicitado ? String(emailSolicitado).trim().toLowerCase() : emailActual;
      const tipoDocActual = profile.tipo_documento || 'DNI';
      const tipoDocNuevo = tipoDocumentoSolicitado ? String(tipoDocumentoSolicitado).trim().toUpperCase() : tipoDocActual;

      const nuevaSolicitud = {
        profile_id: profile.id,
        dni_actual: dniActual,
        tipo_documento_actual: tipoDocActual,
        nombres_actuales: profile.nombres,
        apellidos_actuales: profile.apellidos,
        email_actual: emailActual,
        dni_solicitado: dniSolicitado ? String(dniSolicitado).trim() : dniActual,
        tipo_documento_solicitado: tipoDocNuevo,
        nombres_solicitados: nombresSolicitados ? String(nombresSolicitados).trim() : profile.nombres,
        apellidos_solicitados: apellidosSolicitados ? String(apellidosSolicitados).trim() : profile.apellidos,
        email_solicitado: emailNuevo,
        motivo: motivo || 'Rectificación de datos de certificación',
        declaracion_jurada: Boolean(declaracionJurada),
        estado: 'Pendiente',
        fecha_solicitud: new Date().toISOString()
      };

      // Guardar directamente en la columna profiles.solicitud_rectificacion (1 solicitud pendiente editable por usuario)
      const { error: solUpdateErr } = await admin
        .from('profiles')
        .update({ solicitud_rectificacion: nuevaSolicitud })
        .eq('id', profile.id);

      if (solUpdateErr) {
        return NextResponse.json({ error: `No se pudo guardar la solicitud: ${solUpdateErr.message}` }, { status: 500 });
      }

      solicitudCreada = { id: profile.id, ...nuevaSolicitud };

      // Registro informativo en audit_logs
      try {
        await admin.from('audit_logs').insert({
          usuario_id: profile.id,
          usuario_email: emailActual || 'alumno@edumin.pe',
          accion: 'SOLICITUD_CAMBIO_DATOS_ENVIADA',
          detalles: nuevaSolicitud
        });
      } catch (e) {
        console.error(e);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Datos procesados correctamente.',
      profile: updatedProfile,
      solicitud: solicitudCreada
    });
  } catch (err: any) {
    console.error('Error en /api/dashboard/perfil:', err);
    return NextResponse.json({ error: err.message || 'Error al procesar solicitud de perfil' }, { status: 500 });
  }
}
