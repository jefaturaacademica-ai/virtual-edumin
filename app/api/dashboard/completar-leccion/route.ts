import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { parseDiplomadosFromProfile, parseCursosFromProfile, DiplomadoJSON, CursoJSON } from '@/lib/utils/profileParser';
import { getDiplomadoByTitleOrSlug } from '@/lib/data/diplomadosData';
import { obtenerConfiguracionExamen } from '@/lib/services/examenesConfigService';
import { generarCodigoUnicoCertificado, formatearNombreCertificado, normalizarCodigoCertificado, formatearHorasModulo } from '@/lib/utils/certificateUtils';
import { obtenerModelosCertificados } from '@/lib/utils/modelosCertificados';

export async function POST(request: Request) {
  try {
    const admin = createAdminClient();
    const body = await request.json();
    const { 
      diplomadoSlug, 
      diplomadoTitulo, 
      moduloIndex, 
      moduloId, 
      moduloNombre,
      claseId,
      sesionId,
      completado, 
      completadosMap: inputMap,
      avancePorcentaje,
      cursoId, 
      cursoSlug, 
      dni 
    } = body;

    // 1. Obtener usuario autenticado estrictamente
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'No autorizado. Inicie sesión.' }, { status: 401 });
    }

    let profile: any = null;
    const { data: p } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();
    profile = p;

    if (!profile && user.email) {
      const { data: pByEmail } = await admin
        .from('profiles')
        .select('*')
        .eq('email', user.email)
        .maybeSingle();
      profile = pByEmail;
    }

    if (!profile) {
      return NextResponse.json({ error: 'Perfil de estudiante no encontrado en Supabase.' }, { status: 404 });
    }

    // 2. Parsear diplomados y cursos del perfil
    let diplomadosList: DiplomadoJSON[] = parseDiplomadosFromProfile(profile);
    let cursosList: CursoJSON[] = parseCursosFromProfile(profile);

    const normKey = (s?: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const isExplicitCurso = Boolean(cursoId || cursoSlug);
    const targetSlug = normKey(cursoId || cursoSlug || diplomadoSlug || diplomadoTitulo || '').replace(/-\d{6,10}$/, '');

    let targetDip: DiplomadoJSON | undefined = undefined;
    let targetCurso: CursoJSON | undefined = undefined;

    if (isExplicitCurso) {
      targetCurso = cursosList.find(c => 
        (c.id && normKey(c.id) === targetSlug) ||
        (c.codigo && normKey(c.codigo) === targetSlug) ||
        (c.titulo && normKey(c.titulo) === targetSlug)
      );

      if (!targetCurso && body.cursoTitulo) {
        const titKey = normKey(body.cursoTitulo);
        targetCurso = cursosList.find(c => c.titulo && normKey(c.titulo) === titKey);
      }

      if (!targetCurso) {
        // Nunca crear cursos fantasma no matriculados en profiles.cursos
        return NextResponse.json(
          { error: 'El curso no está asignado a este estudiante.', skipped: true },
          { status: 404 }
        );
      }
    } else {
      targetDip = diplomadosList.find(d => 
        (d.slug && normKey(d.slug) === targetSlug) ||
        (d.id && normKey(d.id) === targetSlug) ||
        (d.codigo && normKey(d.codigo) === targetSlug) ||
        (d.titulo && normKey(d.titulo) === targetSlug)
      );

      if (!targetDip) {
        targetCurso = cursosList.find(c => 
          (c.id && normKey(c.id) === targetSlug) ||
          (c.codigo && normKey(c.codigo) === targetSlug) ||
          (c.titulo && normKey(c.titulo) === targetSlug)
        );
      }

      if (!targetDip && !targetCurso) {
        // Nunca crear diplomados fantasma no matriculados en profiles.diplomados
        return NextResponse.json(
          { error: 'El programa no está asignado a este estudiante.', skipped: true },
          { status: 404 }
        );
      }
    }

    const esDiplomado = Boolean(targetDip);

    // Cargar notas reales únicamente desde public.notas_modulos (fuente única de verdad)
    let notasAlumnoDb: any[] = [];
    if (profile.numero_documento) {
      const { data: nRows } = await admin
        .from('notas_modulos')
        .select('diplomado_numero, diplomado_nombre, modulo_numero, modulo_nombre, tipo_programa, nota, estado')
        .eq('numero_documento', String(profile.numero_documento).trim());
      if (Array.isArray(nRows)) notasAlumnoDb = nRows;
    }

    const obtenerNotaModuloDb = (dip: DiplomadoJSON, mIdx: number): number | null => {
      const dipCodNorm = normKey(dip.codigo);
      const dipTitNorm = normKey(dip.titulo);
      const modItem = dip.modulos?.[mIdx];
      const modCodNorm = normKey(modItem?.codigo || modItem?.id);
      const hit = notasAlumnoDb.find((n: any) => {
        const tipo = String(n.tipo_programa || '').toLowerCase();
        const numUp = String(n.diplomado_numero || '').toUpperCase();
        if (tipo && tipo !== 'diplomado' && !numUp.startsWith('DIP')) return false;
        const matchDip =
          (dipCodNorm && normKey(n.diplomado_numero) === dipCodNorm) ||
          (dipTitNorm && normKey(n.diplomado_nombre) === dipTitNorm);
        if (!matchDip) return false;
        return Number(n.modulo_numero) === mIdx + 1 || (modCodNorm && normKey(n.modulo_nombre) === modCodNorm);
      });
      if (hit && hit.nota !== null && hit.nota !== undefined) return Number(hit.nota);
      if (mIdx === idxToUpdate && typeof body.nota === 'number') return body.nota;
      return null;
    };

    const obtenerNotaCursoDb = (curso: CursoJSON): number | null => {
      const cCodNorm = normKey(curso.codigo);
      const cIdNorm = normKey(curso.id);
      const cTitNorm = normKey(curso.titulo);
      const hit = notasAlumnoDb.find((n: any) => {
        const nNumNorm = normKey(n.diplomado_numero);
        const nTitNorm = normKey(n.diplomado_nombre);
        return (
          (cCodNorm && nNumNorm === cCodNorm) ||
          (cIdNorm && nNumNorm === cIdNorm) ||
          (cTitNorm && nTitNorm === cTitNorm)
        );
      });
      if (hit && hit.nota !== null && hit.nota !== undefined) return Number(hit.nota);
      if (typeof body.nota === 'number') return body.nota;
      return null;
    };

    // 3. Actualización Granular por Clase / Módulo para Diplomado
    let idxToUpdate = -1;
    if (esDiplomado && targetDip) {
      if (!targetDip.fecha_inicio_clases) {
        targetDip.fecha_inicio_clases = new Date().toISOString().split('T')[0];
      }
      (targetDip as any).completadosMap = (targetDip as any).completadosMap || {};

      const keyTarget = claseId || moduloId;
      if (keyTarget) {
        (targetDip as any).completadosMap[keyTarget] = Boolean(completado);
      }
      if (inputMap && typeof inputMap === 'object') {
        Object.assign((targetDip as any).completadosMap, inputMap);
      }

      // Actualización de notas y estado por módulo en Supabase
      if (Array.isArray(targetDip.modulos)) {
        if (typeof moduloIndex === 'number' && moduloIndex >= 0 && moduloIndex < targetDip.modulos.length) {
          idxToUpdate = moduloIndex;
        } else if (moduloId) {
          idxToUpdate = targetDip.modulos.findIndex(m => m.id === moduloId || m.codigo === moduloId);
        }

        if (idxToUpdate !== -1) {
          if (typeof body.nota === 'number') {
            if (body.nota >= 12) {
              targetDip.modulos[idxToUpdate].completado = true;
              const fechaHoy = new Date().toISOString().split('T')[0];
              const codUnico = normalizarCodigoCertificado(targetDip.modulos[idxToUpdate].codigo_cert || generarCodigoUnicoCertificado());
              targetDip.modulos[idxToUpdate].codigo_cert = codUnico;
              targetDip.modulos[idxToUpdate].fecha = targetDip.modulos[idxToUpdate].fecha || fechaHoy;
              targetDip.modulos[idxToUpdate].horas = targetDip.modulos[idxToUpdate].horas || formatearHorasModulo(idxToUpdate, targetDip.modulos.length, (targetDip as any).horas || 325);
              if (moduloNombre && !/^M[ÓO]DULO\s*\d+\s*$/i.test(String(moduloNombre).trim())) {
                targetDip.modulos[idxToUpdate].nombre = moduloNombre;
              }
            }
          } else if (completado !== undefined) {
            targetDip.modulos[idxToUpdate].completado = Boolean(completado);
          }
        }

        // Sincronizar estado de cada módulo desde completadosMap
        targetDip.modulos.forEach((m: any, mIdx: number) => {
          const modKey = m.codigo || m.id || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
          if ((targetDip as any).completadosMap[modKey] !== undefined) {
            m.completado = Boolean((targetDip as any).completadosMap[modKey]);
          }
        });
      }

      // Definir porcentaje de avance
      if (typeof avancePorcentaje === 'number' && avancePorcentaje >= 0 && avancePorcentaje <= 100) {
        targetDip.avance = avancePorcentaje;
      } else if (Array.isArray(targetDip.modulos) && targetDip.modulos.length > 0) {
        const completadosCount = targetDip.modulos.filter(m => m.completado).length;
        targetDip.avance = Math.round((completadosCount / targetDip.modulos.length) * 100);
      }

      // Si el avance es menor al 100%, la propiedad completado pasa a FALSE (estado "en_curso")
      (targetDip as any).completado = (targetDip.avance === 100);

    } else if (targetCurso) {
      // Actualizar Curso
      if (!targetCurso.fecha_inicio_clases) {
        targetCurso.fecha_inicio_clases = new Date().toISOString().split('T')[0];
      }
      (targetCurso as any).completadosMap = (targetCurso as any).completadosMap || {};
      const keyTarget = claseId || moduloId || sesionId;
      if (keyTarget) {
        (targetCurso as any).completadosMap[keyTarget] = Boolean(completado);
      }
      if (inputMap && typeof inputMap === 'object') {
        Object.assign((targetCurso as any).completadosMap, inputMap);
      }

      if (typeof avancePorcentaje === 'number') {
        targetCurso.avance = Math.max(0, Math.min(100, avancePorcentaje));
      } else if (typeof body.nota !== 'number' || completado) {
        const isCompleted = completado !== undefined ? Boolean(completado) : !targetCurso.completado;
        targetCurso.avance = isCompleted ? 100 : 0;
      }

      const codProg = targetCurso.codigo || targetCurso.id || targetSlug;
      const esTaller =
        codProg.toUpperCase().startsWith('TAL-') ||
        targetSlug.includes('taller') ||
        String((targetCurso as any).tipo || '').toUpperCase() === 'TALLER' ||
        String(body.tipo || '').toUpperCase() === 'TALLER';
      const modNombre = esTaller ? 'Examen del taller' : 'Examen del curso';
      const confEx = obtenerConfiguracionExamen(codProg, modNombre);
      const noAplicaExamen = esTaller
        ? (confEx?.aplica_examen !== true || !String(confEx?.codigo_programa || '').toUpperCase().startsWith('TAL-'))
        : confEx?.aplica_examen === false;

      const notaCursoDb = obtenerNotaCursoDb(targetCurso);
      const notaNum = notaCursoDb ?? 0;
      const tieneNotaAprobada = !Number.isNaN(notaNum) && notaNum >= 12;
      targetCurso.completado = ((targetCurso.avance || 0) === 100) && (noAplicaExamen || tieneNotaAprobada);

      if (targetCurso.completado && !targetCurso.fecha && profile.numero_documento) {
        targetCurso.fecha = new Date().toISOString().split('T')[0];
        targetCurso.codigo = targetCurso.codigo || `EDUMIN-CUR-${profile.numero_documento}-${targetSlug}`;
      }
    }

    // 4. Guardar arreglos JSONB puros en la tabla profiles de Supabase
    const { data: updatedProfile, error: updateErr } = await admin
      .from('profiles')
      .update({
        diplomados: diplomadosList,
        cursos: cursosList
      })
      .eq('id', profile.id)
      .select()
      .maybeSingle();

    if (updateErr) {
      console.error('Error guardando en Supabase:', updateErr);
      return NextResponse.json({ error: `Error en Supabase: ${updateErr.message}` }, { status: 500 });
    }

    // 5. REGISTRAR DIRECTAMENTE EN LA TABLA certificaciones DE SUPABASE (Certificado Modular, Diploma y Cursos)
    let modelosConfig: any[] = [];
    try {
      const { modelos } = await obtenerModelosCertificados(admin);
      if (Array.isArray(modelos)) {
        modelosConfig = modelos;
      }
    } catch (errMod) {
      console.error('Error cargando modelos_certificados en completar-leccion:', errMod);
    }

    function resolverModeloCertificado(modelos: any[], tipo: string, productoTitulo?: string, productoId?: string) {
      if (!modelos || modelos.length === 0) return null;
      const tipoUpper = tipo.toUpperCase();
      const limpiar = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const titNorm = limpiar(productoTitulo || '');
      const idNorm = (productoId || '').trim().toUpperCase();

      // 1. Asignación específica por producto
      if (productoTitulo || productoId) {
        const porProducto = modelos.find((m: any) => {
          if (String(m.tipo).toUpperCase() !== tipoUpper || m.asignacionAlcance !== 'PRODUCTO_ESPECIFICO') return false;
          if (idNorm && (
            m.recursoAsignadoCodigo?.toUpperCase() === idNorm ||
            m.recursoAsignadoId?.toUpperCase() === idNorm ||
            m.recursoAsignadoId === productoId
          )) return true;
          if (m.recursoAsignadoNombre) {
            const nomNorm = limpiar(m.recursoAsignadoNombre);
            if (nomNorm && titNorm && (titNorm.includes(nomNorm) || nomNorm.includes(titNorm))) return true;
          }
          if (m.nombre) {
            const modNomNorm = limpiar(m.nombre);
            if (modNomNorm && titNorm && (titNorm.includes(modNomNorm) || modNomNorm.includes(titNorm))) return true;
          }
          return false;
        });
        if (porProducto) return porProducto;
      }

      // 2. Superplantilla global del tipo correspondiente
      const superplantilla = modelos.find((m: any) => 
        String(m.tipo).toUpperCase() === tipoUpper && 
        (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)
      );
      if (superplantilla) return superplantilla;

      // 3. Fallback a cualquier modelo del tipo
      return modelos.find((m: any) => String(m.tipo).toUpperCase() === tipoUpper) || null;
    }

    const fechaEmisionHoy = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const nombreEstudianteOficial = formatearNombreCertificado(profile.nombres, profile.apellidos);

    if (esDiplomado && targetDip && Array.isArray(targetDip.modulos)) {
      try {
        const codDip = targetDip.codigo || targetDip.slug || targetDip.id || '';
        const modeloMod = resolverModeloCertificado(modelosConfig, 'MODULAR', targetDip.titulo, codDip);
        const modeloDip = resolverModeloCertificado(modelosConfig, 'DIPLOMA', targetDip.titulo, codDip);

        const { obtenerConfiguracionPaquetes } = await import('@/lib/services/paquetesService');
        const [{ data: pagosPerfil }, paquetesMap] = await Promise.all([
          admin
            .from('pagos')
            .select('paquete_id, paquete_snapshot, detalle_financiero, created_at')
            .eq('profile_id', profile.id)
            .order('created_at', { ascending: false }),
          obtenerConfiguracionPaquetes().catch(() => ({} as Record<string, any>)),
        ]);
        const contratoVigente = (pagosPerfil || []).find((p: any) => {
          const det = p.detalle_financiero;
          if (det && typeof det === 'object') return String(det.tipo || '').toUpperCase() !== 'CARGO_EXTRA';
          return !String(det || '').startsWith('CARGO_EXTRA|');
        });
        const snapVigente = contratoVigente?.paquete_snapshot && typeof contratoVigente.paquete_snapshot === 'object'
          ? contratoVigente.paquete_snapshot
          : null;
        const pkgIdVigente = String(contratoVigente?.paquete_id || '').toUpperCase().trim();
        const pkgCfg = pkgIdVigente ? paquetesMap[pkgIdVigente] : null;
        const incluyeModularesPaquete = snapVigente?.incluyeModulares !== undefined
          ? Boolean(snapVigente.incluyeModulares)
          : (pkgCfg ? pkgCfg.incluyeModulares !== false : true);

        // A. Revisar cada módulo completado (por examen aprobado o por clases 100% si no aplica examen)
        for (let mIdx = 0; mIdx < targetDip.modulos.length; mIdx++) {
          const modItem = targetDip.modulos[mIdx];
          const modCodCfg = modItem.codigo || modItem.id || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;
          const moduloNombreFinal = modItem.nombre || modCodCfg;
          const confMod = obtenerConfiguracionExamen(codDip, modCodCfg);
          const noAplicaExamen = confMod?.aplica_examen === false;
          const notaModDb = obtenerNotaModuloDb(targetDip, mIdx);
          const tieneNotaAprobada = notaModDb !== null && notaModDb >= 12;
          const esModuloAprobado = tieneNotaAprobada || (noAplicaExamen && modItem.completado);

          if (esModuloAprobado && incluyeModularesPaquete) {
            // Nunca emitir un certificado modular con nombre genérico ("MÓDULO 01/02/03")
            if (/^M[ÓO]DULO\s*\d+\s*$/i.test(String(moduloNombreFinal || '').trim())) {
              continue;
            }
            const codVerifModular = normalizarCodigoCertificado(modItem.codigo_cert || generarCodigoUnicoCertificado());
            modItem.codigo_cert = codVerifModular;
            modItem.fecha = modItem.fecha || fechaEmisionHoy;
            modItem.completado = true;

            const { data: certModExistente } = await admin
              .from('certificaciones')
              .select('id, plantilla_snapshot')
              .eq('numero_documento', profile.numero_documento)
              .eq('tipo', 'MODULAR')
              .eq('programa_titulo', targetDip.titulo)
              .eq('modulo_titulo', moduloNombreFinal)
              .maybeSingle();

            const disMod = modeloMod?.disenoCoordenadas;
            const creditosMod = disMod?.creditos?.visible === true
              ? `${String(disMod?.creditos?.creditosValor || modeloMod?.creditos || '4').match(/\d+/)?.[0] || '4'} ${String(disMod?.creditos?.sufijo ?? disMod?.creditos?.sufijoCreditos ?? '').trim() || 'créditos académicos'}`
              : null;

            const horasModCalc = modItem.horas || formatearHorasModulo(idxToUpdate >= 0 ? idxToUpdate : 0, targetDip.modulos.length, (targetDip as any).horas || 325);
            const snapshotModular = {
              modelo_id: modeloMod?.id || 'certificado-modular',
              nombrePlantilla: modeloMod?.nombre || 'Superplantilla Oficial Avanza y EDUMIN - Certificado Modular',
              horas: horasModCalc,
              ...(creditosMod ? { creditos: creditosMod } : {}),
              ciudad: 'Arequipa',
              orientacion: modeloMod?.orientacion || 'horizontal',
              imagenFondoUrl: modeloMod?.imagenFondoUrl || null,
              disenoCoordenadas: modeloMod?.disenoCoordenadas || null,
              incluyeQr: modeloMod?.incluyeQr !== false,
              fechaEmision: fechaEmisionHoy
            };

            if (certModExistente) {
              const tieneSnapshotCompleto = certModExistente.plantilla_snapshot?.imagenFondoUrl && certModExistente.plantilla_snapshot?.disenoCoordenadas;
              await admin
                .from('certificaciones')
                .update({
                  nota_final: notaModDb !== null && notaModDb > 0 ? Number(notaModDb) : null,
                  estado_financiero_al_dia: !profile.bloqueado,
                  ...(!tieneSnapshotCompleto ? { plantilla_snapshot: snapshotModular } : {})
                })
                .eq('id', certModExistente.id);
            } else {
              const fechaModReal = modItem.fecha && /^\d{4}-\d{2}-\d{2}/.test(String(modItem.fecha))
                ? String(modItem.fecha).slice(0, 10)
                : fechaEmisionHoy;
              const payloadMod = {
                codigo_verificacion: codVerifModular,
                profile_id: profile.id,
                numero_documento: profile.numero_documento,
                tipo_documento: profile.tipo_documento || 'DNI',
                estudiante_nombre: nombreEstudianteOficial,
                tipo: 'MODULAR',
                programa_titulo: targetDip.titulo,
                modulo_titulo: moduloNombreFinal,
                horas_lectivas: horasModCalc,
                creditos: creditosMod,
                nota_final: notaModDb !== null && notaModDb > 0 ? Number(notaModDb) : null,
                fecha_emision: fechaModReal,
                estado_financiero_al_dia: !profile.bloqueado,
                plantilla_snapshot: snapshotModular
              };
              const { error: errMod } = await admin.from('certificaciones').insert(payloadMod);
              if (errMod && /creditos/i.test(errMod.message || '')) {
                const { creditos: _omit, ...sinCred } = payloadMod;
                await admin.from('certificaciones').insert(sinCred);
              }
            }
          }
        }

        // B. Verificar si todos los módulos están completados para emitir Diploma General
        const modulosValidos = targetDip.modulos.filter((m: any, mIdx: number) => {
          if (!m.completado) return false;
          const cMod = obtenerConfiguracionExamen(codDip, m.codigo || m.id || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`);
          if (cMod?.aplica_examen === false) return true;
          const nMod = obtenerNotaModuloDb(targetDip!, mIdx);
          return nMod !== null && nMod >= 12;
        });

        if (modulosValidos.length >= targetDip.modulos.length && targetDip.modulos.length > 0) {
          targetDip.completado = true;
          targetDip.avance = 100;

          // Evaluar si el estudiante tiene deuda pendiente antes de emitir definitivamente el Diploma General
          let puedeEmitirDiplomaPorPago = !profile.bloqueado;
          try {
            const { derivePaymentStateForCredits } = await import('@/lib/utils/credits');
            const filterPagos: string[] = [`profile_id.eq.${profile.id}`];
            if (profile.numero_documento) {
              filterPagos.push(`numero_documento.eq.${profile.numero_documento}`);
            }
            const { data: pagosEst } = await admin
              .from('pagos')
              .select('id, paquete_id, detalle_financiero, paquete_snapshot')
              .or(filterPagos.join(','));

            const contratos = (pagosEst || []).filter(
              (p: any) => p && !p.is_cargo_extra && !(p.detalle_financiero?.es_cargo_extra)
            );

            if (contratos.length > 0) {
              let contratosPagados = 0;
              let tieneContado = false;
              for (const pag of contratos) {
                const st = derivePaymentStateForCredits({ pagos: [pag], profile });
                const deuda = pag.detalle_financiero?.total_deuda !== undefined ? Number(pag.detalle_financiero.total_deuda) : 0;
                if (st.tipoPago === 'CONTADO' || (st.cuotasTotales > 0 && st.cuotasPagadas >= st.cuotasTotales && deuda <= 0)) {
                  if (st.tipoPago === 'CONTADO') tieneContado = true;
                  contratosPagados += 1;
                }
              }
              if (!tieneContado) {
                const { count: diplomasYaEmitidos } = await admin
                  .from('certificaciones')
                  .select('id', { count: 'exact', head: true })
                  .eq('numero_documento', profile.numero_documento)
                  .eq('tipo', 'DIPLOMA')
                  .neq('programa_titulo', targetDip.titulo);
                puedeEmitirDiplomaPorPago = contratosPagados > (diplomasYaEmitidos || 0);
              }
            } else {
              const st = derivePaymentStateForCredits({ pagos: [], profile });
              puedeEmitirDiplomaPorPago = st.tipoPago === 'CONTADO' || (st.cuotasTotales > 0 && st.cuotasPagadas >= st.cuotasTotales);
            }
          } catch {
            // Si falla la consulta de pagos, no emitir automáticamente ante duda
            puedeEmitirDiplomaPorPago = false;
          }

          if (puedeEmitirDiplomaPorPago && modeloDip?.imagenFondoUrl && modeloDip?.disenoCoordenadas) {
            const fechasModulos = modulosValidos
              .map((m: any) => (m?.fecha && /^\d{4}-\d{2}-\d{2}/.test(String(m.fecha)) ? String(m.fecha).slice(0, 10) : null))
              .filter((f): f is string => Boolean(f))
              .sort();
            const fechaUltimoModulo = fechasModulos.length > 0
              ? fechasModulos[fechasModulos.length - 1]
              : fechaEmisionHoy;

            const codVerifDip = normalizarCodigoCertificado(targetDip.codigo || generarCodigoUnicoCertificado());
            targetDip.codigo = codVerifDip;
            targetDip.fecha = targetDip.fecha || fechaUltimoModulo;

            const notasConExamen = targetDip.modulos
              .map((_m: any, mIdx: number) => obtenerNotaModuloDb(targetDip!, mIdx))
              .filter((n): n is number => n !== null && n > 0);
            const promedio = notasConExamen.length > 0 
              ? Number((notasConExamen.reduce((sum: number, n: number) => sum + n, 0) / notasConExamen.length).toFixed(1))
              : null;

            const { data: certDipExistente } = await admin
              .from('certificaciones')
              .select('id, plantilla_snapshot')
              .eq('numero_documento', profile.numero_documento)
              .eq('tipo', 'DIPLOMA')
              .eq('programa_titulo', targetDip.titulo)
              .maybeSingle();

            const disDip = modeloDip.disenoCoordenadas;
            const creditosDip = disDip?.creditos?.visible !== false
              ? `${String(disDip?.creditos?.creditosValor || modeloDip?.creditos || '13').match(/\d+/)?.[0] || '13'} ${String(disDip?.creditos?.sufijo ?? disDip?.creditos?.sufijoCreditos ?? '').trim() || 'créditos académicos'}`
              : null;

            const snapshotDiploma = {
              modelo_id: modeloDip.id,
              nombrePlantilla: modeloDip.nombre,
              horas: modeloDip.horas || '325 horas académicas y 13 créditos académicos',
              ...(creditosDip ? { creditos: creditosDip } : {}),
              ciudad: 'Arequipa',
              orientacion: modeloDip.orientacion || 'horizontal',
              imagenFondoUrl: modeloDip.imagenFondoUrl,
              disenoCoordenadas: modeloDip.disenoCoordenadas,
              incluyeQr: modeloDip.incluyeQr !== false,
              fechaEmision: fechaUltimoModulo
            };

            if (certDipExistente) {
              const tieneSnapshotCompleto = certDipExistente.plantilla_snapshot?.imagenFondoUrl && certDipExistente.plantilla_snapshot?.disenoCoordenadas;
              await admin
                .from('certificaciones')
                .update({
                  nota_final: promedio,
                  estado_financiero_al_dia: !profile.bloqueado,
                  ...(!tieneSnapshotCompleto ? { plantilla_snapshot: snapshotDiploma } : {})
                })
                .eq('id', certDipExistente.id);
            } else {
              const payloadDip = {
                codigo_verificacion: codVerifDip,
                profile_id: profile.id,
                numero_documento: profile.numero_documento,
                tipo_documento: profile.tipo_documento || 'DNI',
                estudiante_nombre: nombreEstudianteOficial,
                tipo: 'DIPLOMA',
                programa_titulo: targetDip.titulo,
                modulo_titulo: null,
                horas_lectivas: String(modeloDip.horas || '325 horas académicas')
                  .replace(/\s+y\s+\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*$/i, '')
                  .trim(),
                creditos: creditosDip,
                nota_final: promedio,
                fecha_emision: fechaUltimoModulo,
                estado_financiero_al_dia: !profile.bloqueado,
                plantilla_snapshot: snapshotDiploma
              };
              const { error: errDip } = await admin.from('certificaciones').insert(payloadDip);
              if (errDip && /creditos/i.test(errDip.message || '')) {
                const { creditos: _omit, ...sinCred } = payloadDip;
                await admin.from('certificaciones').insert(sinCred);
              }
            }
          }
        }
      } catch (certErr) {
        console.error('Error procesando certificaciones de diplomado:', certErr);
      }
    }

    if (targetCurso && targetCurso.completado) {
      try {
        const codVerifCurso = normalizarCodigoCertificado((targetCurso as any).codigo_cert || generarCodigoUnicoCertificado());
        (targetCurso as any).codigo_cert = codVerifCurso;
        const codCurso = targetCurso.codigo || targetCurso.id || '';
        const modeloCurso = resolverModeloCertificado(modelosConfig, 'CURSO', targetCurso.titulo, codCurso);

        // Persistir inmediatamente el codigo_cert en el JSON de cursos del perfil del alumno
        try {
          await admin
            .from('profiles')
            .update({
              cursos: cursosList
            })
            .eq('id', profile.id);
        } catch (eUpdCursos) {
          console.warn('Advertencia actualizando codigo_cert en profiles.cursos:', eUpdCursos);
        }

        const { data: certCursoExistente } = await admin
          .from('certificaciones')
          .select('id, plantilla_snapshot')
          .eq('numero_documento', profile.numero_documento)
          .in('tipo', ['CURSO', 'TALLER'])
          .eq('programa_titulo', targetCurso.titulo)
          .maybeSingle();

        const disCur = modeloCurso?.disenoCoordenadas;
        const creditosCur = disCur?.creditos?.visible === true
          ? `${String(disCur?.creditos?.creditosValor || modeloCurso?.creditos || '2').match(/\d+/)?.[0] || '2'} ${String(disCur?.creditos?.sufijo ?? disCur?.creditos?.sufijoCreditos ?? '').trim() || 'créditos académicos'}`
          : null;

        let horasCatBd = '';
        try {
          const { data: prodCatList } = await admin
            .from('diplomados_y_cursos')
            .select('horas, creditos')
            .or(`id.eq.${targetCurso.id || 'none'},codigo.eq.${targetCurso.codigo || targetSlug || 'none'}`)
            .limit(1);
          if (prodCatList && prodCatList.length > 0 && prodCatList[0].horas) {
            horasCatBd = String(prodCatList[0].horas).toLowerCase().includes('hora')
              ? String(prodCatList[0].horas)
              : `${prodCatList[0].horas} horas académicas`;
          }
        } catch (eCat) {
          // Fallback silencioso si falla la consulta
        }

        const duracionRaw = targetCurso.horas || targetCurso.duracion || horasCatBd || '';
        const horasCur = duracionRaw
          ? (String(duracionRaw).toLowerCase().includes('hora') ? String(duracionRaw) : `${duracionRaw} horas académicas`)
          : (modeloCurso?.horas && !modeloCurso.horas.includes('325') ? modeloCurso.horas : '40 horas académicas');

        if (!modeloCurso?.imagenFondoUrl || !modeloCurso?.disenoCoordenadas) {
          console.error('No se emitió certificado de curso/taller: falta superplantilla CURSO configurada con imagen de fondo y diseño.');
        } else {
          const snapshotCurso = {
            modelo_id: modeloCurso.id,
            nombrePlantilla: modeloCurso.nombre,
            horas: horasCur,
            ...(creditosCur ? { creditos: creditosCur } : {}),
            ciudad: 'Arequipa',
            orientacion: modeloCurso.orientacion || 'vertical',
            imagenFondoUrl: modeloCurso.imagenFondoUrl,
            disenoCoordenadas: modeloCurso.disenoCoordenadas,
            incluyeQr: modeloCurso.disenoCoordenadas?.qr?.visible !== undefined ? Boolean(modeloCurso.disenoCoordenadas.qr.visible) : (modeloCurso.incluyeQr !== false),
            fechaEmision: fechaEmisionHoy
          };

          if (certCursoExistente) {
            const tieneSnapshotCompleto = certCursoExistente.plantilla_snapshot?.imagenFondoUrl && certCursoExistente.plantilla_snapshot?.disenoCoordenadas;
            const esModeloEspecificoNuevo = modeloCurso.asignacionAlcance === 'PRODUCTO_ESPECIFICO' && certCursoExistente.plantilla_snapshot?.modelo_id !== modeloCurso.id;
            const notaCursoParaCert = obtenerNotaCursoDb(targetCurso);
            await admin
              .from('certificaciones')
              .update({
                horas_lectivas: horasCur,
                nota_final: notaCursoParaCert !== null && notaCursoParaCert > 0 ? Number(notaCursoParaCert) : null,
                estado_financiero_al_dia: !profile.bloqueado,
                ...(esModeloEspecificoNuevo || !tieneSnapshotCompleto ? { plantilla_snapshot: snapshotCurso } : {})
              })
              .eq('id', certCursoExistente.id);
          } else {
            const notaCursoParaCert = obtenerNotaCursoDb(targetCurso);
            const payloadCur = {
              codigo_verificacion: codVerifCurso,
              profile_id: profile.id,
              numero_documento: profile.numero_documento,
              tipo_documento: profile.tipo_documento || 'DNI',
              estudiante_nombre: nombreEstudianteOficial,
              tipo: 'CURSO',
              programa_titulo: targetCurso.titulo,
              modulo_titulo: null,
              horas_lectivas: horasCur,
              creditos: creditosCur,
              nota_final: notaCursoParaCert !== null && notaCursoParaCert > 0 ? Number(notaCursoParaCert) : null,
              fecha_emision: fechaEmisionHoy,
              estado_financiero_al_dia: !profile.bloqueado,
              plantilla_snapshot: snapshotCurso
            };
            const { error: errCur } = await admin.from('certificaciones').insert(payloadCur);
            if (errCur) {
              if (/creditos/i.test(errCur.message || '')) {
                const { creditos: _omit, ...sinCred } = payloadCur;
                const { error: errCur2 } = await admin.from('certificaciones').insert(sinCred);
                if (errCur2) console.error('Error reintentando insertar certificado de curso sin creditos:', errCur2);
              } else {
                console.error('Error insertando certificado de curso en certificaciones:', errCur);
              }
            }
          }
        }
      } catch (certCursoErr) {
        console.error('Error insertando certificado de curso en certificaciones:', certCursoErr);
      }
    }

    // Registrar en auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: profile.email || 'estudiante@edumin.pe',
        accion: 'CAMBIAR_ESTADO_LECCION_GRANULAR',
        detalles: {
          programa: targetDip?.titulo || targetCurso?.titulo,
          claseId,
          completado,
          avance: targetDip?.avance || targetCurso?.avance
        }
      });
    } catch (e) {
      console.error(e);
    }

    return NextResponse.json({
      success: true,
      message: 'Progreso por clase y porcentaje de avance actualizados en Supabase.',
      diplomado: targetDip,
      curso: targetCurso,
      avance: targetDip ? targetDip.avance : (targetCurso ? targetCurso.avance : 0),
      profile: updatedProfile || profile
    });

  } catch (err: any) {
    console.error('Error en completar-leccion API:', err);
    return NextResponse.json({ error: err.message || 'Error del servidor' }, { status: 500 });
  }
}
