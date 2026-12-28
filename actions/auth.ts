"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { registrarConexionUsuario } from "@/lib/utils/conexiones";
import { obtenerConfiguracionPaquetes } from "@/lib/services/paquetesService";
import { evaluarVigenciaAccesoEstudiante } from "@/lib/utils/vigenciaPaquetes";

export type UserRoleOption = {
  id: 'estudiante' | 'admin' | 'docente';
  titulo: string;
  subtitulo: string;
  ruta: string;
};

export type LoginState = {
  error?: string;
  requiresRoleSelection?: boolean;
  userRoles?: UserRoleOption[];
  userName?: string;
  userPhoto?: string | null;
};

export type UpdatePasswordState = {
  error?: string;
};

const INVALID_CREDENTIALS: LoginState = {
  error: "El usuario o la contraseña ingresados no son válidos.",
};

async function resolverFotoPerfil(admin: any, profile: any): Promise<string | null> {
  if (!profile) return null;
  let foto: string | null = profile.foto_perfil || null;
  if (foto) return foto;

  const profileId = profile.id;
  if (!profileId) return null;

  try {
    const { data: avatarFiles } = await admin.storage
      .from('avatars')
      .list(profileId)
      .catch(() => ({ data: [] }));

    if (avatarFiles && avatarFiles.length > 0) {
      const avatarFile = avatarFiles.find((f: any) => f.name && f.name.includes('avatar')) || avatarFiles[0];
      const { data: urlData } = admin.storage
        .from('avatars')
        .getPublicUrl(`${profileId}/${avatarFile.name}`);
      if (urlData?.publicUrl) {
        foto = `${urlData.publicUrl}?v=${Date.now()}`;
        await admin
          .from('profiles')
          .update({ foto_perfil: foto })
          .eq('id', profileId)
          .catch(() => {});
      }
    }
  } catch (err) {
    console.warn('Error resolviendo foto de perfil en storage:', err);
  }

  return foto;
}

export async function loginWithDni(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const dni = formData.get("dni")?.toString().trim();
  const password = formData.get("password")?.toString()?.trim();

  if (!dni || !password) {
    return { error: "El usuario o la contraseña ingresados no son válidos." };
  }

  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id, email, numero_documento, tipo_documento, contrasena, roles, bloqueado, nombres, apellidos, diplomados, cursos, foto_perfil, created_at")
    .eq("numero_documento", dni)
    .maybeSingle();

  if (profileError || !profile) {
    return INVALID_CREDENTIALS;
  }

  if (profile.bloqueado) {
    return { error: "Tu cuenta está desactivada, contacta a la institución." };
  }

  const [{ data: rawPagos }, paquetesMap] = await Promise.all([
    admin.from("pagos").select("*").eq("numero_documento", dni),
    obtenerConfiguracionPaquetes().catch(() => ({} as Record<string, any>)),
  ]);
  const vigenciaAcceso = evaluarVigenciaAccesoEstudiante(profile, rawPagos || [], Object.values(paquetesMap));
  if (vigenciaAcceso.accesoRestringido) {
    return { error: vigenciaAcceso.motivo || "Tu periodo de acceso venció, contacta a la institución." };
  }

  // Verificar la contraseña proporcionada contra 'contrasena' (si existe) o contra el documento
  const hasCustomPassword = Boolean(profile.contrasena && profile.contrasena.trim() !== "");
  const isMatchCustom = hasCustomPassword && password === profile.contrasena!.trim();
  const isMatchDni = password === (profile as any).numero_documento;

  if (!isMatchCustom && !isMatchDni) {
    return INVALID_CREDENTIALS;
  }

  // Sincronizar o asegurar la existencia del usuario en auth.users de Supabase
  const userEmail = profile.email || `${(profile as any).numero_documento}@edumin.pe`;

  // 1. Intentar iniciar sesión directamente con Supabase Auth primero.
  // Evitamos invocar updateUserById indiscriminadamente porque actualizar la clave
  // invalida automáticamente todos los tokens y sesiones activas en otros navegadores/dispositivos.
  const supabase = await createClient();
  let { error: signInError } = await supabase.auth.signInWithPassword({
    email: userEmail,
    password: password,
  });

  // 2. Solo si falla el inicio de sesión directo, verificamos o sincronizamos auth.users
  if (signInError) {
    const { data: authUserData, error: getUserError } = await admin.auth.admin.getUserById(profile.id);

    if (getUserError || !authUserData?.user) {
      // Si no existe el usuario en auth.users con profile.id, lo creamos
      const { error: createError } = await admin.auth.admin.createUser({
        id: profile.id,
        email: userEmail,
        password: password,
        email_confirm: true,
        user_metadata: { numero_documento: (profile as any).numero_documento },
      });

      if (createError) {
        console.error("Error al crear usuario en Supabase Auth:", createError.message);
      }
    } else {
      // Si ya existe pero la contraseña no coincidía en auth.users, la actualizamos
      const { error: updateError } = await admin.auth.admin.updateUserById(profile.id, {
        password: password,
        email: userEmail,
        email_confirm: true,
      });

      if (updateError) {
        console.error("Error al sincronizar contraseña en Supabase Auth:", updateError.message);
      }
    }

    const retryRes = await supabase.auth.signInWithPassword({
      email: userEmail,
      password: password,
    });

    if (retryRes.error) {
      console.error("Error definitivo en signInWithPassword:", retryRes.error.message);
      return INVALID_CREDENTIALS;
    }
  }

  // Registrar conexión de inicio de sesión (no bloqueante si aún no existen las columnas)
  try {
    const reqHeaders = await headers();
    await registrarConexionUsuario(admin, profile, "Inicio de sesión", reqHeaders.get("user-agent"));
  } catch {
    // ignore
  }

  // Detección de roles del usuario desde `profiles.roles` (dual: administrativo + académico):
  const rolesObj = profile.roles && typeof profile.roles === "object" ? (profile.roles as any) : null;
  const esAdmin = Boolean(rolesObj?.administrativo);
  const esDocente = rolesObj?.academico === "DOCENTE";

  if (esAdmin) {
    const tienePerfilEstudiante = rolesObj?.academico === "ESTUDIANTE";

    // Solo si tiene acceso dual (Administrador + Estudiante con matrícula) le sale el selector
    if (tienePerfilEstudiante) {
      const cookieStore = await cookies();
      cookieStore.set("edumin_selecting_role", "1", {
        path: "/",
        maxAge: 300,
        sameSite: "lax",
      });
      const nombreCompleto = `${profile.nombres || ''} ${profile.apellidos || ''}`.trim() || 'Usuario';
      const foto = await resolverFotoPerfil(admin, profile);
      return {
        requiresRoleSelection: true,
        userName: nombreCompleto,
        userPhoto: foto,
        userRoles: [
          {
            id: 'estudiante',
            titulo: 'Ingresar como estudiante',
            subtitulo: '',
            ruta: '/dashboard',
          },
          {
            id: 'admin',
            titulo: 'Ingresar como administrador',
            subtitulo: '',
            ruta: '/admin/estudiantes',
          },
        ],
      };
    }

    // Si es personal administrativo puro (sin rol de estudiante), entra directo a /admin
    const cookieStore = await cookies();
    cookieStore.delete("edumin_selecting_role");
    redirect("/admin/estudiantes");
  }

  // Si tiene un solo rol, redirige directamente sin mostrar selector
  const cookieStore = await cookies();
  cookieStore.delete("edumin_selecting_role");
  if (esDocente) {
    redirect("/admin/estudiantes");
  }

  redirect("/dashboard");
}

export async function updatePassword(
  _previousState: UpdatePasswordState,
  formData: FormData,
): Promise<UpdatePasswordState> {
  const password = formData.get("password")?.toString();
  const confirmPassword = formData.get("confirmPassword")?.toString();

  if (!password || password.length < 8) {
    return { error: "La contraseña debe tener al menos 8 caracteres." };
  }

  if (password !== confirmPassword) {
    return { error: "Las contraseñas no coinciden." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { error: passwordError } = await supabase.auth.updateUser({ password });
  if (passwordError) {
    return { error: "No fue posible actualizar tu contraseña. Inténtalo otra vez." };
  }

  const admin = createAdminClient();
  const { error: profileError } = await admin
    .from("profiles")
    .update({ debe_cambiar_password: false, contrasena: password })
    .eq("id", user.id);

  if (profileError) {
    return {
      error:
        "Tu contraseña fue actualizada, pero no pudimos habilitar el acceso. Contacta a soporte.",
    };
  }

  redirect("/dashboard");
}
