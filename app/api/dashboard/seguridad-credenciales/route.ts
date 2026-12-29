import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { formatearCelularGuardar } from '@/lib/utils/paisesYRegiones';
import { normalizarTipoDocumento } from '@/lib/utils/documento';

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authErr } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: profile, error: profErr } = await admin
      .from('profiles')
      .select('id, nombres, apellidos, tipo_documento, numero_documento, email, fecha_nacimiento, telefono')
      .eq('id', user.id)
      .single();

    if (profErr || !profile) {
      return NextResponse.json({ success: false, error: profErr?.message || 'Perfil no encontrado' }, { status: 404 });
    }

    return NextResponse.json({ success: true, profile });
  } catch (err: any) {
    console.error('Error GET /api/dashboard/seguridad-credenciales:', err);
    return NextResponse.json({ success: false, error: err.message || 'Error del servidor' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authErr } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    }

    const body = await req.json();
    const { accion, password } = body;

    const admin = createAdminClient();

    // Paso 1: Confirmación / actualización única de datos personales en primer ingreso
    if (accion === 'confirmar_datos') {
      const nombresNuevo = String(body.nombres ?? '').trim();
      const apellidosNuevo = String(body.apellidos ?? '').trim();
      const tipoDocNuevo = normalizarTipoDocumento(String(body.tipo_documento ?? 'DNI'));
      const fechaNacNueva = String(body.fecha_nacimiento ?? '').trim();
      const dialCode = String(body.dialCode ?? '').trim();
      const celularNumero = String(body.celularNumero ?? '').trim();

      if (!nombresNuevo || !apellidosNuevo) {
        return NextResponse.json({ success: false, error: 'Ingresa tus nombres y apellidos.' }, { status: 400 });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaNacNueva)) {
        return NextResponse.json({ success: false, error: 'Ingresa una fecha de nacimiento válida.' }, { status: 400 });
      }
      const anioNac = Number(fechaNacNueva.slice(0, 4));
      const anioActual = new Date().getFullYear();
      if (anioNac < 1900 || anioNac > anioActual) {
        return NextResponse.json({ success: false, error: `La fecha de nacimiento debe estar entre 1900 y ${anioActual}.` }, { status: 400 });
      }
      if (!dialCode || !dialCode.startsWith('+') || !celularNumero.replace(/\D/g, '')) {
        return NextResponse.json({ success: false, error: 'Selecciona el código de país e ingresa tu número de celular.' }, { status: 400 });
      }
      const celularNuevo = formatearCelularGuardar(dialCode, celularNumero);

      const { data: actual, error: getErr } = await admin
        .from('profiles')
        .select('id, nombres, apellidos, tipo_documento, numero_documento, email, fecha_nacimiento, telefono')
        .eq('id', user.id)
        .single();

      if (getErr || !actual) {
        return NextResponse.json({ success: false, error: getErr?.message || 'Perfil no encontrado' }, { status: 404 });
      }

      const antes = {
        nombres: actual.nombres ?? '',
        apellidos: actual.apellidos ?? '',
        tipo_documento: actual.tipo_documento ?? 'DNI',
        fecha_nacimiento: actual.fecha_nacimiento ?? '',
        telefono: actual.telefono ?? ''
      };
      const despues = {
        nombres: nombresNuevo,
        apellidos: apellidosNuevo,
        tipo_documento: tipoDocNuevo,
        fecha_nacimiento: fechaNacNueva,
        telefono: celularNuevo
      };

      // Detectar cambios exactos (incluye diferencias de mayúsculas/minúsculas)
      const cambios: Record<string, { antes: string; despues: string }> = {};
      (Object.keys(despues) as Array<keyof typeof despues>).forEach((campo) => {
        if (String(antes[campo]) !== String(despues[campo])) {
          cambios[campo] = {
            antes: String(antes[campo]),
            despues: String(despues[campo])
          };
        }
      });

      const { error: updErr } = await admin
        .from('profiles')
        .update({
          nombres: nombresNuevo,
          apellidos: apellidosNuevo,
          tipo_documento: tipoDocNuevo,
          fecha_nacimiento: fechaNacNueva,
          telefono: celularNuevo
        })
        .eq('id', user.id);

      if (updErr) {
        return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
      }

      // Sincronizar certificados ya emitidos si cambiaron nombres, apellidos o tipo de documento
      if (cambios.nombres || cambios.apellidos || cambios.tipo_documento) {
        const nombreCompleto = `${nombresNuevo} ${apellidosNuevo}`.trim();
        await admin
          .from('certificaciones')
          .update({
            estudiante_nombre: nombreCompleto,
            tipo_documento: tipoDocNuevo
          })
          .or(`profile_id.eq.${user.id},numero_documento.eq.${actual.numero_documento}`);
      }

      // Registrar en auditoría (siempre con antes y después exacto)
      await admin.from('audit_logs').insert({
        usuario_email: actual.email || user.email || 'estudiante@edumin.pe',
        accion: 'CONFIRMACION_DATOS_PRIMER_INGRESO',
        detalles: {
          profile_id: user.id,
          numero_documento: actual.numero_documento,
          hubo_cambios: Object.keys(cambios).length > 0,
          cambios,
          antes,
          despues
        }
      });

      return NextResponse.json({
        success: true,
        hubo_cambios: Object.keys(cambios).length > 0,
        cambios,
        message: 'Datos personales confirmados correctamente.'
      });
    }

    // Opción 1: El estudiante decide mantener su contraseña actual (DNI)
    if (accion === 'mantener_actual') {
      const { error: updErr } = await admin
        .from('profiles')
        .update({ debe_cambiar_password: false })
        .eq('id', user.id);

      if (updErr) {
        return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, message: 'Se mantuvo tu contraseña actual.' });
    }

    // Opción 2: El estudiante establece una nueva contraseña
    if (accion === 'cambiar_password') {
      if (!password || password.length < 8) {
        return NextResponse.json({ success: false, error: 'La nueva contraseña debe tener al menos 8 caracteres.' }, { status: 400 });
      }

      // Actualizar en auth de Supabase
      const { error: passErr } = await supabase.auth.updateUser({ password });
      if (passErr) {
        return NextResponse.json({ success: false, error: `Error en autenticación: ${passErr.message}` }, { status: 400 });
      }

      // Actualizar en profiles
      const { error: profErr } = await admin
        .from('profiles')
        .update({
          debe_cambiar_password: false,
          contrasena: password
        })
        .eq('id', user.id);

      if (profErr) {
        return NextResponse.json({ success: false, error: profErr.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, message: '¡Contraseña actualizada con éxito!' });
    }

    return NextResponse.json({ success: false, error: 'Acción no válida' }, { status: 400 });
  } catch (err: any) {
    console.error('Error en /api/dashboard/seguridad-credenciales:', err);
    return NextResponse.json({ success: false, error: err.message || 'Error del servidor' }, { status: 500 });
  }
}
