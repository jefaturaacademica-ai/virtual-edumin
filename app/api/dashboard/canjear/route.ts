import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { obtenerConfiguracionInvitado } from '@/lib/services/invitadoService';
import { resolverPerfilInvitado } from '@/lib/types/invitado';
import {
  INVITADO_CANJES_COOKIE,
  leerCanjesInvitadoDesdeCookie,
  serializarCanjesInvitado,
  fusionarProgramasUnicos,
} from '@/lib/invitado/canjesCookie';
import { createAdminClient } from '@/lib/supabase/admin';
import { calculateEduminCredits, derivePaymentStateForCredits, sumarCreditosDesdePagos } from '@/lib/utils/credits';
import { obtenerTallerParaDiplomado } from '@/lib/utils/tallerAsignado';
import { getDiplomadoByTitleOrSlug } from '@/lib/data/diplomadosData';
import {
  parseDiplomadosFromProfile,
  parseCursosFromProfile,
  parseCuposCreditosFromProfile,
  buildUpdatedCuposCreditos,
  filtrarCursosReales,
  resolverConfigPaqueteEstudiante,
  CursoJSON,
  DiplomadoJSON,
  ModuloJSON
} from '@/lib/utils/profileParser';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      const cookieStore = await cookies();
      const esInvitado = cookieStore.get('edumin_invitado')?.value === '1';
      if (esInvitado) {
        const cfg = await obtenerConfiguracionInvitado();
        if (!cfg.activo) {
          return NextResponse.json({ error: 'El modo invitado se encuentra desactivado.' }, { status: 403 });
        }

        const body = await request.json();
        const { seleccionados, programaTitulos, tipo = 'DIPLOMADO' } = body;
        if (!Array.isArray(seleccionados) || seleccionados.length === 0) {
          return NextResponse.json({ error: 'Debe seleccionar al menos un programa para canjear.' }, { status: 400 });
        }

        const perfilSlug = cookieStore.get('edumin_invitado_perfil')?.value || null;
        const efectivo = resolverPerfilInvitado(cfg, perfilSlug);
        const actuales = leerCanjesInvitadoDesdeCookie(cookieStore.get(INVITADO_CANJES_COOKIE)?.value);

        const dipActuales = fusionarProgramasUnicos(efectivo.diplomados, actuales.diplomados);
        const curActuales = fusionarProgramasUnicos(efectivo.cursos, actuales.cursos);
        const esDiplomado = String(tipo || '').toUpperCase() === 'DIPLOMADO';
        const hoy = new Date().toISOString().split('T')[0];

        const titulosObj: Record<string, string> =
          programaTitulos && typeof programaTitulos === 'object' ? programaTitulos : {};

        const slugify = (s: string) =>
          String(s || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');

        if (esDiplomado) {
          const disp = Math.max(0, efectivo.creditosDiplomados - dipActuales.length);
          if (seleccionados.length > disp) {
            return NextResponse.json(
              { error: `No tienes suficientes créditos de diplomados disponibles (${disp}).` },
              { status: 400 }
            );
          }
          const nuevos = seleccionados.map((raw: any) => {
            const esObj = raw && typeof raw === 'object';
            const id = String(esObj ? (raw.id || raw.codigo || raw.slug || '') : raw).trim();
            const codigo = esObj && raw.codigo ? String(raw.codigo).trim() : undefined;
            const titulo = String(
              (esObj && raw.titulo) || titulosObj[id] || (codigo ? titulosObj[codigo] : '') || id
            ).trim();
            return {
              id: id || slugify(titulo),
              codigo,
              titulo,
              slug: slugify((esObj && raw.slug) || titulo || id),
              avance: 0,
              completado: false,
              fecha_inicio: hoy,
              modulos: [],
            };
          });
          actuales.diplomados = fusionarProgramasUnicos(actuales.diplomados, nuevos);
        } else {
          const disp = Math.max(0, efectivo.creditosCursos - curActuales.length);
          if (seleccionados.length > disp) {
            return NextResponse.json(
              { error: `No tienes suficientes créditos de cursos disponibles (${disp}).` },
              { status: 400 }
            );
          }
          const nuevos = seleccionados.map((raw: any) => {
            const esObj = raw && typeof raw === 'object';
            const id = String(esObj ? (raw.id || raw.codigo || '') : raw).trim();
            const codigo = esObj && raw.codigo ? String(raw.codigo).trim() : id;
            const titulo = String(
              (esObj && raw.titulo) || titulosObj[id] || titulosObj[codigo] || id
            ).trim();
            return {
              id: id || codigo,
              codigo,
              titulo,
              tipo: 'CURSO',
              avance: 0,
              completado: false,
              fecha_inicio: hoy,
            };
          });
          actuales.cursos = fusionarProgramasUnicos(actuales.cursos, nuevos);
        }

        const maxAgeSeconds = Math.max(300, Number(cfg.duracionMinutos || 60) * 60);
        const res = NextResponse.json({
          success: true,
          esInvitado: true,
          message: 'Programa canjeado en tu sesión de invitado.',
          canjes: actuales,
        });
        res.cookies.set(INVITADO_CANJES_COOKIE, serializarCanjesInvitado(actuales), {
          path: '/',
          maxAge: maxAgeSeconds,
          sameSite: 'lax',
          httpOnly: false,
        });
        return res;
      }

      return NextResponse.json({ error: 'No autorizado. Inicie sesión.' }, { status: 401 });
    }

    const body = await request.json();
    const { seleccionados, programaTitulos, tipo = 'DIPLOMADO' } = body;

    if (!Array.isArray(seleccionados) || seleccionados.length === 0) {
      return NextResponse.json({ error: 'Debe seleccionar al menos un programa para canjear.' }, { status: 400 });
    }

    const admin = createAdminClient();

    // 1. Verificar Perfil del Estudiante
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Perfil de estudiante no encontrado.' }, { status: 404 });
    }

    // 2. Verificar Créditos Disponibles desde `profiles.cupos_creditos` y pagos reales
    const diplomadosActuales: DiplomadoJSON[] = parseDiplomadosFromProfile(profile);
    const cursosPerfilActuales: CursoJSON[] = parseCursosFromProfile(profile);
    const { obtenerConfiguracionPaquetes } = await import('@/lib/services/paquetesService');
    const paquetesMap = await obtenerConfiguracionPaquetes().catch(() => ({} as Record<string, any>));
    const pkgCfg = resolverConfigPaqueteEstudiante(profile, paquetesMap);
    const cuposActuales = parseCuposCreditosFromProfile(profile, pkgCfg ? {
      diplomadosRenovables: pkgCfg.diplomadosRenovables,
      creditosDiplomadosBase: pkgCfg.creditosDiplomados,
      creditosCursosBase: pkgCfg.creditosCursos,
    } : undefined);

    let rawPagos: any[] = [];
    if (profile.numero_documento) {
      const { data: pData } = await admin
        .from('pagos')
        .select('*')
        .or(`profile_id.eq.${profile.id},numero_documento.eq.${profile.numero_documento}`)
        .order('created_at', { ascending: true });
      rawPagos = pData || [];
    } else {
      const { data: pData } = await admin
        .from('pagos')
        .select('*')
        .eq('profile_id', profile.id)
        .order('created_at', { ascending: true });
      rawPagos = pData || [];
    }

    const paymentState = derivePaymentStateForCredits({
      pagos: rawPagos,
      profile,
    });

    const creditosPagos = sumarCreditosDesdePagos(rawPagos);

    const eduminCredits = calculateEduminCredits({
      paqueteAdquirido: creditosPagos.paquetePrincipalId || profile.paquete_adquirido || 'COMPLETO',
      cuotasPagadas: paymentState.cuotasPagadas,
      cuotasTotales: paymentState.cuotasTotales,
      tipoPago: paymentState.tipoPago,
      diplomadosConsumidos: diplomadosActuales.length,
      cursosConsumidos: filtrarCursosReales(cursosPerfilActuales).length,
      creditosExtraDiplomados: creditosPagos.tieneDatosEnPagos ? 0 : cuposActuales.diplomados.adicionales,
      creditosExtraCursos: creditosPagos.tieneDatosEnPagos ? 0 : cuposActuales.cursos.adicionales,
      diplomadosRenovables: creditosPagos.tieneDatosEnPagos ? creditosPagos.diplomadosRenovables : pkgCfg?.diplomadosRenovables,
      creditosDiplomadosBase: creditosPagos.tieneDatosEnPagos
        ? creditosPagos.creditosDiplomadosTotal
        : Math.max(Number(pkgCfg?.creditosDiplomados ?? 0), cuposActuales.diplomados.asignados),
      creditosCursosBase: creditosPagos.tieneDatosEnPagos
        ? creditosPagos.creditosCursosTotal
        : Math.max(Number(pkgCfg?.creditosCursos ?? 0), cuposActuales.cursos.asignados),
    });

    const esCurso = tipo === 'CURSO';
    const disponibles = esCurso ? eduminCredits.cursos.disponibles : eduminCredits.diplomados.disponibles;

    if (seleccionados.length > disponibles) {
      return NextResponse.json({ 
        error: `No posee suficientes créditos de ${esCurso ? 'cursos' : 'diplomados'} disponibles. Intenta canjear ${seleccionados.length} pero solo dispone de ${disponibles}.` 
      }, { status: 400 });
    }

    const nuevasMatriculas: any[] = [];

    if (esCurso) {
      // CANJE DE CURSOS LIBRES
      const cursosNuevos = [...cursosPerfilActuales];

      seleccionados.forEach((item: any) => {
        const itemId = typeof item === 'object' ? item.id : String(item);
        const itemTitulo = (programaTitulos && programaTitulos[itemId]) 
          ? programaTitulos[itemId] 
          : (typeof item === 'object' ? item.titulo || item.curso : `CURSO ${itemId}`);
        const categoria = (typeof item === 'object' && typeof item.categoria === 'string') ? item.categoria : '';
        const duracion = (typeof item === 'object' && item.duracion) ? item.duracion : '25 Horas Académicas';
        const horas = (typeof item === 'object' && item.horas) ? item.horas : '25';
        const imagen = (typeof item === 'object' && item.imagen) ? item.imagen : undefined;

        nuevasMatriculas.push({
          profile_id: profile.id,
          numero_documento: profile.numero_documento,
          item_id: String(itemId),
          tipo: 'CURSO',
          titulo: itemTitulo,
          avance_porcentaje: 0,
          estado: 'EN_CURSO'
        });

        const normTitulo = (s?: string) =>
          String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

        if (!cursosNuevos.some(c => String(c.id) === String(itemId) || normTitulo(c.titulo) === normTitulo(itemTitulo))) {
          cursosNuevos.push({
            id: String(itemId),
            codigo: (typeof item === 'object' && item.codigo) ? item.codigo : `CUR-${itemId}`,
            titulo: itemTitulo,
            tipo: 'CURSO',
            nota: 0,
            completado: false,
            avance: 0,
            categoria,
            duracion,
            horas,
            imagen
          });
        }
      });

      const { error: updateError } = await admin
        .from('profiles')
        .update({
          cursos: cursosNuevos
        })
        .eq('id', profile.id);

      if (updateError) {
        console.error('Error al actualizar profile.cursos:', updateError);
        return NextResponse.json({ error: `Error al registrar curso: ${updateError.message}` }, { status: 500 });
      }

      try {
        await admin.from('audit_logs').insert({
          usuario_email: profile.email || user.email || 'alumno@edumin.pe',
          accion: 'CANJE_CURSOS_CREDITO',
          detalles: {
            profile_id: profile.id,
            numero_documento: profile.numero_documento,
            estudiante: `${profile.nombres} ${profile.apellidos}`,
            seleccionados,
            cupos_consumidos: seleccionados.length,
            total_cursos_enrolados: cursosNuevos.length
          }
        });
      } catch (e) {
        console.error(e);
      }

      const updatedCredits = calculateEduminCredits({
        paqueteAdquirido: creditosPagos.paquetePrincipalId || profile.paquete_adquirido || 'COMPLETO',
        cuotasPagadas: paymentState.cuotasPagadas,
        cuotasTotales: paymentState.cuotasTotales,
        tipoPago: paymentState.tipoPago,
        diplomadosConsumidos: diplomadosActuales.length,
        cursosConsumidos: filtrarCursosReales(cursosNuevos).length,
        creditosExtraDiplomados: creditosPagos.tieneDatosEnPagos ? 0 : cuposActuales.diplomados.adicionales,
        creditosExtraCursos: creditosPagos.tieneDatosEnPagos ? 0 : cuposActuales.cursos.adicionales,
        diplomadosRenovables: creditosPagos.tieneDatosEnPagos ? creditosPagos.diplomadosRenovables : pkgCfg?.diplomadosRenovables,
        creditosDiplomadosBase: creditosPagos.tieneDatosEnPagos
          ? creditosPagos.creditosDiplomadosTotal
          : Math.max(Number(pkgCfg?.creditosDiplomados ?? 0), cuposActuales.diplomados.asignados),
        creditosCursosBase: creditosPagos.tieneDatosEnPagos
          ? creditosPagos.creditosCursosTotal
          : Math.max(Number(pkgCfg?.creditosCursos ?? 0), cuposActuales.cursos.asignados),
      });

      return NextResponse.json({
        success: true,
        message: `¡${seleccionados.length} curso(s) libre(s) canjeado(s) exitosamente!`,
        cuposConsumidos: seleccionados.length,
        cuposDisponiblesRestantes: updatedCredits.cursos.disponibles,
        eduminCredits: updatedCredits,
        matriculas: nuevasMatriculas
      });
    }

    // CANJE DE DIPLOMADOS
    const diplomadosNuevos = [...diplomadosActuales];
    const cursosNuevos = [...cursosPerfilActuales];

    seleccionados.forEach((itemId: string) => {
      const tituloProg = (programaTitulos && programaTitulos[itemId]) 
        ? programaTitulos[itemId] 
        : `DIPLOMADO EN ${itemId.toUpperCase().replace(/-/g, ' ')}`;

      const normDipTit = (s?: string) =>
        String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

      // Agregar a diplomados_json si no existe (comparando por slug, id y título normalizado)
      if (!diplomadosNuevos.some(d => d.slug === itemId || d.id === itemId || normDipTit(d.titulo) === normDipTit(tituloProg))) {
        const dipInfo = getDiplomadoByTitleOrSlug(itemId) || getDiplomadoByTitleOrSlug(tituloProg);
        const modulosList: ModuloJSON[] = (dipInfo?.modulos && dipInfo.modulos.length > 0)
          ? dipInfo.modulos.map((m: any, mIdx: number) => {
              const modCod = m.codigo || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
              return {
                id: modCod,
                codigo: modCod,
                nombre: m.nombre || modCod,
                nota: 0,
                completado: false
              };
            })
          : [
              { id: 'MÓDULO 01', codigo: 'MÓDULO 01', nombre: 'MÓDULO 01', nota: 0, completado: false },
              { id: 'MÓDULO 02', codigo: 'MÓDULO 02', nombre: 'MÓDULO 02', nota: 0, completado: false },
              { id: 'MÓDULO 03', codigo: 'MÓDULO 03', nombre: 'MÓDULO 03', nota: 0, completado: false }
            ];

        const fechaHoyCanje = new Date().toISOString().split('T')[0];
        diplomadosNuevos.push({
          id: itemId,
          titulo: tituloProg,
          avance: 0,
          completado: false,
          fecha_inscripcion: fechaHoyCanje,
          modulos: modulosList
        });
      }

      // Matrícula del Diplomado
      nuevasMatriculas.push({
        profile_id: profile.id,
        numero_documento: profile.numero_documento,
        item_id: itemId,
        tipo: 'DIPLOMADO',
        titulo: tituloProg,
        avance_porcentaje: 0,
        estado: 'EN_CURSO'
      });

      // Inyectar el taller de regalo incluido con este diplomado
      const taller = obtenerTallerParaDiplomado(tituloProg);
      if (taller && !cursosNuevos.some(c => c.id === taller.id || c.codigo === taller.codigo)) {
        const fechaHoyTaller = new Date().toISOString().split('T')[0];
        cursosNuevos.push({
          id: taller.id,
          codigo: taller.codigo,
          titulo: taller.titulo,
          nota: 0,
          completado: false,
          avance: 0,
          fecha_inscripcion: fechaHoyTaller,
          categoria: 'Talleres',
          duracion: taller.duracion,
          horas: '20',
          tipo: 'TALLER',
          esRegalo: true,
          imagen: taller.imagen
        });
      }
    });

    // 4. Actualizar diplomados y cursos (talleres de regalo) en profiles
    const { error: updateError } = await admin
      .from('profiles')
      .update({
        diplomados: diplomadosNuevos,
        cursos: cursosNuevos
      })
      .eq('id', profile.id);

    if (updateError) {
      console.error('Error al actualizar diplomados en profile:', updateError);
      return NextResponse.json({ error: `Error al registrar diplomado: ${updateError.message}` }, { status: 500 });
    }

    // 5. Registrar auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: profile.email || user.email || 'alumno@edumin.pe',
        accion: 'CANJE_DIPLOMADOS_CREDITO',
        detalles: {
          profile_id: profile.id,
          numero_documento: profile.numero_documento,
          estudiante: `${profile.nombres} ${profile.apellidos}`,
          seleccionados,
          cupos_consumidos: seleccionados.length,
          total_cupos_usados: diplomadosNuevos.length
        }
      });
    } catch (e) {
      console.error(e);
    }

    const updatedCredits = calculateEduminCredits({
      paqueteAdquirido: creditosPagos.paquetePrincipalId || profile.paquete_adquirido || 'COMPLETO',
      cuotasPagadas: paymentState.cuotasPagadas,
      cuotasTotales: paymentState.cuotasTotales,
      tipoPago: paymentState.tipoPago,
      diplomadosConsumidos: diplomadosNuevos.length,
      cursosConsumidos: filtrarCursosReales(cursosNuevos).length,
      creditosExtraDiplomados: creditosPagos.tieneDatosEnPagos ? 0 : cuposActuales.diplomados.adicionales,
      creditosExtraCursos: creditosPagos.tieneDatosEnPagos ? 0 : cuposActuales.cursos.adicionales,
      diplomadosRenovables: creditosPagos.tieneDatosEnPagos ? creditosPagos.diplomadosRenovables : pkgCfg?.diplomadosRenovables,
      creditosDiplomadosBase: creditosPagos.tieneDatosEnPagos
        ? creditosPagos.creditosDiplomadosTotal
        : Math.max(Number(pkgCfg?.creditosDiplomados ?? 0), cuposActuales.diplomados.asignados),
      creditosCursosBase: creditosPagos.tieneDatosEnPagos
        ? creditosPagos.creditosCursosTotal
        : Math.max(Number(pkgCfg?.creditosCursos ?? 0), cuposActuales.cursos.asignados),
    });

    return NextResponse.json({
      success: true,
      message: `¡${seleccionados.length} diplomado(s) canjeado(s) exitosamente!`,
      cuposConsumidos: seleccionados.length,
      cuposDisponiblesRestantes: updatedCredits.diplomados.disponibles,
      eduminCredits: updatedCredits,
      matriculas: nuevasMatriculas
    });
  } catch (err: any) {
    console.error('Error en /api/dashboard/canjear:', err);
    return NextResponse.json({ error: err.message || 'Error al procesar el canje' }, { status: 500 });
  }
}
