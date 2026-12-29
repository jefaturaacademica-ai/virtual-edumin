import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { parseDiplomadosFromProfile, parseCursosFromProfile } from '@/lib/utils/profileParser';
import { generarCodigoUnicoCertificado, formatearNombreCertificado, normalizarCodigoCertificado, capitalizarPalabras, formatearHorasModulo, calcularFechasCip } from '@/lib/utils/certificateUtils';
import { obtenerModelosCertificados } from '@/lib/utils/modelosCertificados';
import { normalizarTipoDocumento } from '@/lib/utils/documento';

async function obtenerModulosEnDiplomado(admin: any, programaTitulo?: string | null): Promise<string[]> {
  if (!programaTitulo) return [];
  try {
    const { data: dips } = await admin
      .from('diplomados_y_cursos')
      .select('titulo, modulos')
      .eq('tipo', 'diplomado');
    if (!Array.isArray(dips) || dips.length === 0) return [];
    const target = programaTitulo.trim().toUpperCase();
    const match = dips.find((d: any) => String(d.titulo || '').trim().toUpperCase() === target) ||
      dips.find((d: any) => target.includes(String(d.titulo || '').trim().toUpperCase()) || String(d.titulo || '').trim().toUpperCase().includes(target));
    const mods = Array.isArray(match?.modulos) ? match.modulos : [];
    return mods
      .slice(0, 3)
      .map((m: any) => String(m?.nombre_en || m?.nombre || '').trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function normalizarTextoCip(val?: string | null): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^DIPLOMADO\s+(DE\s+ALTA\s+ESPECIALIZACION\s+)?EN\s+/i, '')
    .toLowerCase()
    .trim();
}

function extraerFechaCortaIso(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function separarHorasCreditos(horasRaw: unknown, creditosRaw?: unknown) {
  const horasTexto = String(horasRaw || '').trim();
  const creditosIncluidos = horasTexto.match(/\s+y\s+(\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*)$/i)?.[1] || '';
  const horas = horasTexto.replace(/\s+y\s+\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*$/i, '').trim();
  return { horas: horas || horasTexto, creditos: String(creditosRaw || creditosIncluidos).trim() || null };
}

function resolverDatosFechasCipDesdeRegistros(
  profAlumno: any,
  programaTitulo: string,
  notasRows: any[],
  modularesRows: any[] = []
): {
  fechaInicioBase: string | null;
  fechaFinExamen: string | null;
  fuenteFechaFin: 'EXAMEN' | 'MODULAR' | 'MANUAL';
  tieneExamenRegistrado: boolean;
} {
  const targetNorm = normalizarTextoCip(programaTitulo);
  const dips = profAlumno ? parseDiplomadosFromProfile(profAlumno) : [];
  const dipMatch = dips.find((d: any) => {
    const tNorm = normalizarTextoCip(d.titulo);
    return tNorm === targetNorm || (targetNorm && (tNorm.includes(targetNorm) || targetNorm.includes(tNorm)));
  });

  // Fecha en la que inició clases en ese diplomado (primera clase vista/completada)
  const fechaInicioBase = extraerFechaCortaIso(dipMatch?.fecha_inicio_clases) || null;

  const notasDiplomado = (Array.isArray(notasRows) ? notasRows : []).filter((n: any) => {
    const nomNorm = normalizarTextoCip(n.diplomado_nombre);
    if (!targetNorm) return true;
    return nomNorm === targetNorm || nomNorm.includes(targetNorm) || targetNorm.includes(nomNorm);
  });

  let maxFechaMs = -1;
  let fechaFinExamen: string | null = null;

  for (const row of notasDiplomado) {
    const metaTiempo =
      row?.respuestas && typeof row.respuestas === 'object' && !Array.isArray(row.respuestas)
        ? (row.respuestas as any).__meta_tiempo
        : null;
    const rawFecha = row.fecha_fin || metaTiempo?.fecha_fin || row.updated_at || row.created_at || null;
    if (!rawFecha) continue;
    const ms = Date.parse(String(rawFecha));
    if (!Number.isNaN(ms) && ms > maxFechaMs) {
      maxFechaMs = ms;
      fechaFinExamen = extraerFechaCortaIso(String(rawFecha));
    }
  }

  if (fechaFinExamen) {
    return {
      fechaInicioBase,
      fechaFinExamen,
      fuenteFechaFin: 'EXAMEN',
      tieneExamenRegistrado: true
    };
  }

  // Fallback: última fecha de su certificado modular en ese diplomado
  const modularesDiplomado = (Array.isArray(modularesRows) ? modularesRows : []).filter((m: any) => {
    if (String(m.tipo || '').toUpperCase() !== 'MODULAR') return false;
    const snap = m.plantilla_snapshot || {};
    if (snap.estado_tramite === 'PENDIENTE' || m.estado === 'PENDIENTE') return false;
    const nomNorm = normalizarTextoCip(m.programa_titulo);
    if (!targetNorm) return true;
    return nomNorm === targetNorm || nomNorm.includes(targetNorm) || targetNorm.includes(nomNorm);
  });

  let maxModMs = -1;
  let fechaFinModular: string | null = null;
  for (const modRow of modularesDiplomado) {
    const rawFecha = modRow.fecha_emision || modRow.created_at || null;
    if (!rawFecha) continue;
    const ms = Date.parse(String(rawFecha));
    if (!Number.isNaN(ms) && ms > maxModMs) {
      maxModMs = ms;
      fechaFinModular = extraerFechaCortaIso(String(rawFecha));
    }
  }

  if (fechaFinModular) {
    return {
      fechaInicioBase,
      fechaFinExamen: fechaFinModular,
      fuenteFechaFin: 'MODULAR',
      tieneExamenRegistrado: true
    };
  }

  return {
    fechaInicioBase,
    fechaFinExamen: null,
    fuenteFechaFin: 'MANUAL',
    tieneExamenRegistrado: false
  };
}

async function resolverDatosFechasCip(
  admin: any,
  docAlumno: string,
  programaTitulo: string,
  profAlumnoOptional?: any
): Promise<{
  fechaInicioBase: string | null;
  fechaFinExamen: string | null;
  fuenteFechaFin: 'EXAMEN' | 'MODULAR' | 'MANUAL';
  tieneExamenRegistrado: boolean;
}> {
  let profAlumno = profAlumnoOptional;
  if (!profAlumno && docAlumno) {
    const { data } = await admin
      .from('profiles')
      .select('id, numero_documento, diplomados, created_at')
      .eq('numero_documento', docAlumno)
      .limit(1)
      .maybeSingle();
    profAlumno = data || null;
  }

  let notasRows: any[] = [];
  let modularesRows: any[] = [];
  if (docAlumno) {
    const [{ data: notasData }, { data: modData }] = await Promise.all([
      admin
        .from('notas_modulos')
        .select('diplomado_nombre, diplomado_numero, fecha_fin, updated_at, respuestas')
        .eq('numero_documento', docAlumno),
      admin
        .from('certificaciones')
        .select('tipo, programa_titulo, fecha_emision, created_at, plantilla_snapshot, estado')
        .eq('numero_documento', docAlumno)
        .eq('tipo', 'MODULAR')
    ]);
    if (Array.isArray(notasData)) notasRows = notasData;
    if (Array.isArray(modData)) modularesRows = modData;
  }

  return resolverDatosFechasCipDesdeRegistros(profAlumno, programaTitulo, notasRows, modularesRows);
}

export async function GET(request?: Request) {
  try {
    const admin = createAdminClient();
    const dniParam = request?.url ? new URL(request.url).searchParams.get('dni')?.trim() : null;

    if (dniParam) {
      const { data: certsDni } = await admin
        .from('certificaciones')
        .select('*')
        .eq('numero_documento', dniParam)
        .order('created_at', { ascending: false });
      const { data: profileDni } = await admin
        .from('profiles')
        .select('tipo_documento')
        .eq('numero_documento', dniParam)
        .limit(1)
        .maybeSingle();

      return NextResponse.json({
        certificaciones: Array.isArray(certsDni) ? certsDni.map((cert: any) => {
          const carga = separarHorasCreditos(cert.horas_lectivas, cert.creditos);
          return {
            ...cert,
            horas_lectivas: carga.horas,
            creditos: carga.creditos,
            tipo_documento: normalizarTipoDocumento(profileDni?.tipo_documento || cert.tipo_documento)
          };
        }) : []
      });
    }

    const { data: profiles } = await admin
      .from('profiles')
      .select('*')
      .order('nombres', { ascending: true });

    // Solo devolver certificaciones externas reales (CIP / MIAMI / EXTERNA) registradas en la tabla certificaciones,
    // sin generar registros ficticios desde profiles.
    const solicitudes: any[] = [];

    // 1. Consultar tabla certificaciones en Supabase
    let realEmitidos: any[] = [];
    const codigosExistentes = new Set<string>();

    try {
      const { data: cData } = await admin
        .from('certificaciones')
        .select('*')
        .order('created_at', { ascending: false });
      if (cData && cData.length > 0) {
        const dnisCip = Array.from(
          new Set(
            cData
              .filter((c: any) => String(c.tipo || '').toUpperCase() === 'CIP' && c.numero_documento)
              .map((c: any) => String(c.numero_documento).trim())
          )
        );
        const notasPorDni = new Map<string, any[]>();
        if (dnisCip.length > 0) {
          const { data: notasCipData } = await admin
            .from('notas_modulos')
            .select('numero_documento, diplomado_nombre, diplomado_numero, fecha_fin, updated_at, respuestas')
            .in('numero_documento', dnisCip);
          (notasCipData || []).forEach((n: any) => {
            const k = String(n.numero_documento || '').trim();
            if (!notasPorDni.has(k)) notasPorDni.set(k, []);
            notasPorDni.get(k)!.push(n);
          });
        }
        const modularesPorDni = new Map<string, any[]>();
        cData.forEach((c: any) => {
          if (String(c.tipo || '').toUpperCase() === 'MODULAR' && c.numero_documento) {
            const k = String(c.numero_documento).trim();
            if (!modularesPorDni.has(k)) modularesPorDni.set(k, []);
            modularesPorDni.get(k)!.push(c);
          }
        });
        const profilePorDni = new Map<string, any>();
        (profiles || []).forEach((p: any) => {
          if (p.numero_documento) profilePorDni.set(String(p.numero_documento).trim(), p);
        });

        cData.forEach(c => {
          const tipoUpper = String(c.tipo || '').toUpperCase();
          const snapshot = c.plantilla_snapshot || {};
          let esPendiente = false;
          if (tipoUpper === 'CIP' || tipoUpper === 'MIAMI' || tipoUpper === 'EXTERNA') {
            esPendiente = snapshot.estado_tramite === 'PENDIENTE' || c.estado === 'PENDIENTE';
            const docKey = String(c.numero_documento || '').trim();
            const datosCip = tipoUpper === 'CIP'
              ? resolverDatosFechasCipDesdeRegistros(
                  profilePorDni.get(docKey),
                  c.programa_titulo || '',
                  notasPorDni.get(docKey) || [],
                  modularesPorDni.get(docKey) || []
                )
              : null;

            solicitudes.push({
              id: c.id,
              estudiante: c.estudiante_nombre || c.nombre_estudiante || 'Estudiante',
              dni: c.numero_documento,
              email: c.email || '',
              programa: c.programa_titulo || '',
              tipo: tipoUpper === 'CIP' ? 'CIP (Nacional)' : (tipoUpper === 'MIAMI' ? 'MIAMI (Internacional)' : 'Externa'),
              tipoRaw: tipoUpper,
              fecha: c.fecha_emision || (c.created_at ? String(c.created_at).split('T')[0] : ''),
              estado: esPendiente ? 'Pendiente' : 'Emitido',
              codigo: c.codigo_verificacion,
              archivo_pdf_url: snapshot.archivo_pdf_url || null,
              ...(datosCip ? {
                fechaInicioBase: datosCip.fechaInicioBase,
                fechaFinExamen: datosCip.fechaFinExamen,
                fuenteFechaFin: datosCip.fuenteFechaFin,
                tieneExamenRegistrado: datosCip.tieneExamenRegistrado
              } : {})
            });
          }

          const cod = c.codigo_verificacion || String(c.id);
          codigosExistentes.add(cod);
          codigosExistentes.add(`${c.numero_documento}-${c.tipo}-${c.programa_titulo}-${c.modulo_titulo || 'GENERAL'}`);

          // Las solicitudes CIP/MIAMI/EXTERNA pendientes solo aparecen en Certificaciones Externas hasta ser asignadas
          if (esPendiente) return;

          const defaultModeloId = c.tipo === 'MODULAR' ? 'certificado-modular' : (c.tipo === 'DIPLOMA' ? 'certificado-diploma-general' : 'mod-03');

          realEmitidos.push({
            id: c.id,
            codigo: c.codigo_verificacion,
            tipo: c.tipo,
            estudiante: c.estudiante_nombre,
            dni: c.numero_documento,
            numero_documento: c.numero_documento,
            tipo_documento: normalizarTipoDocumento(profilePorDni.get(String(c.numero_documento || '').trim())?.tipo_documento || c.tipo_documento),
            email: `${c.numero_documento}@edumin.pe`,
            programa: c.programa_titulo,
            modulo: c.modulo_titulo,
            nota: c.nota_final !== null && c.nota_final !== undefined && Number(c.nota_final) > 0
              ? Math.round(Number(c.nota_final))
              : null,
            horas: separarHorasCreditos(c.horas_lectivas || (c.tipo === 'MODULAR' ? '108 horas académicas' : (c.tipo === 'CURSO' ? '40 horas académicas' : (c.tipo === 'TALLER' ? '20 horas académicas' : '325 horas académicas'))), c.creditos).horas,
            creditos: separarHorasCreditos(c.horas_lectivas, c.creditos || snapshot.creditos).creditos,
            fecha: c.fecha_emision ? String(c.fecha_emision) : new Date().toISOString().split('T')[0],
            estadoFinanciero: c.estado_financiero_al_dia ? 'AL_DIA' : 'DEUDA_PENDIENTE',
            habilitado: c.estado_financiero_al_dia !== false,
            modelo_id: snapshot.modelo_id || defaultModeloId,
            plantilla_snapshot: snapshot,
            categoria: c.tipo === 'DIPLOMA' || c.tipo === 'MODULAR' ? 'Diplomados Oficiales' : (c.tipo === 'TALLER' ? 'Talleres' : 'Cursos de Alta Especialización')
          });
        });
      }

      // La emisión de certificados la genera el estudiante desde su portal o manualmente desde admin (sin auto-emisión en GET)
    } catch (err) {
      console.error('Error al consultar tabla certificaciones:', err);
    }

    return NextResponse.json({
      solicitudes,
      emitidos: realEmitidos,
      resumen: {
        totalEmitidos: realEmitidos.length,
        diplomasGenerales: realEmitidos.filter(c => c.tipo === 'DIPLOMA').length,
        modulares: realEmitidos.filter(c => c.tipo === 'MODULAR').length,
        cursosTalleres: realEmitidos.filter(c => c.tipo === 'CURSO' || c.tipo === 'TALLER').length,
        habilitados: realEmitidos.filter(c => c.habilitado).length,
        retenidosDeuda: realEmitidos.filter(c => !c.habilitado).length
      }
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al obtener certificaciones' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const admin = createAdminClient();

    // Emisión manual directa de certificado (sin requerir examen previo del estudiante)
    if (body.accion === 'EMITIR_MANUAL') {
      const {
        estudiante,
        dni,
        programa,
        modulo,
        tipo,
        horas,
        nota,
        fecha,
        modelo_id,
        habilitado,
        plantilla_snapshot
      } = body;

      const codigoGenerado = normalizarCodigoCertificado(
        body.codigo || generarCodigoUnicoCertificado()
      );

      const fechaEmision = fecha || new Date().toISOString().split('T')[0];
      const cargaAcademica = separarHorasCreditos(horas || (tipo === 'MODULAR' ? '108 horas académicas' : (tipo === 'DIPLOMA' ? '325 horas académicas' : '24 horas cronológicas')), body.creditos);
      const horasLectivas = cargaAcademica.horas;
      const notaFinal = nota !== undefined && nota !== null && nota !== '' && Number(nota) > 0
        ? Number(nota)
        : null;
      const estadoHabilitado = habilitado !== false;
      let tipoDocumentoEmitido = normalizarTipoDocumento(body.tipo_documento || (String(dni || '').length === 8 && /^\d+$/.test(String(dni)) ? 'DNI' : 'OTRO'));

      // 1. Guardar en tabla certificaciones
      let certId = `cert-man-${Date.now()}`;
      try {
        let snapshotFinal = plantilla_snapshot || {};
        if (!snapshotFinal.imagenFondoUrl || !snapshotFinal.disenoCoordenadas) {
          try {
            const { modelos } = await obtenerModelosCertificados(admin);
            const mMatch = (modelo_id ? modelos.find((m: any) => m.id === modelo_id) : null) ||
              modelos.find((m: any) => String(m.tipo).toUpperCase() === String(tipo || 'DIPLOMA').toUpperCase() && (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)) ||
              modelos.find((m: any) => String(m.tipo).toUpperCase() === String(tipo || 'DIPLOMA').toUpperCase());
            if (mMatch) {
              snapshotFinal = {
                modelo_id: mMatch.id,
                nombrePlantilla: mMatch.nombre,
                horas: horasLectivas,
                ciudad: 'Arequipa',
                orientacion: mMatch.orientacion || (tipo === 'CURSO' ? 'vertical' : 'horizontal'),
                imagenFondoUrl: mMatch.imagenFondoUrl,
                disenoCoordenadas: mMatch.disenoCoordenadas,
                incluyeQr: mMatch.incluyeQr !== false,
                fechaEmision: fechaEmision
              };
            }
          } catch {
            // Ignorar fallback
          }
        }

        const { data: profDoc } = await admin
          .from('profiles')
          .select('id, tipo_documento, numero_documento, diplomados, created_at')
          .eq('numero_documento', dni)
          .limit(1)
          .maybeSingle();

        tipoDocumentoEmitido = normalizarTipoDocumento(body.tipo_documento || profDoc?.tipo_documento || tipoDocumentoEmitido);

        let modulosEnFinal = Array.isArray(snapshotFinal.modulos_en) ? snapshotFinal.modulos_en : undefined;
        if (String(tipo || '').toUpperCase() === 'MIAMI' && (!modulosEnFinal || modulosEnFinal.length === 0)) {
          modulosEnFinal = await obtenerModulosEnDiplomado(admin, programa);
        }

        let fechasCipManual: { fechaInicio: string; fechaFin: string } | null = null;
        if (String(tipo || '').toUpperCase() === 'CIP') {
          const datosCip = await resolverDatosFechasCip(admin, profDoc?.numero_documento || dni, programa, profDoc);
          const fechaFinBase = body.fechaFinCip || datosCip.fechaFinExamen || fechaEmision;
          const calc = calcularFechasCip(datosCip.fechaInicioBase, fechaFinBase);
          fechasCipManual = { fechaInicio: calc.fechaInicio, fechaFin: calc.fechaFin };
        }

        const { data: certInsertado, error: errInsert } = await admin
          .from('certificaciones')
          .insert({
            codigo_verificacion: codigoGenerado,
            profile_id: profDoc?.id || null,
            estudiante_nombre: capitalizarPalabras(estudiante || ''),
            numero_documento: profDoc?.numero_documento || dni,
            tipo_documento: tipoDocumentoEmitido,
            tipo: tipo || 'DIPLOMA',
            programa_titulo: programa,
            modulo_titulo: modulo || (modulosEnFinal?.[0] ?? null),
            horas_lectivas: horasLectivas,
            ...(cargaAcademica.creditos ? { creditos: cargaAcademica.creditos } : {}),
            nota_final: notaFinal,
            fecha_emision: fechaEmision,
            estado_financiero_al_dia: estadoHabilitado,
            plantilla_snapshot: {
              ...snapshotFinal,
              ...(modulosEnFinal && modulosEnFinal.length > 0 ? { modulos_en: modulosEnFinal } : {}),
              ...(fechasCipManual ? fechasCipManual : {}),
              modelo_id: modelo_id || snapshotFinal.modelo_id || 'certificado-diploma-general',
              horas: [horasLectivas, cargaAcademica.creditos].filter(Boolean).join(' y '),
              estado_tramite: 'EMITIDO'
            }
          })
          .select()
          .maybeSingle();

        if (certInsertado) {
          certId = certInsertado.id;
        } else if (errInsert) {
          console.warn('Advertencia insertando en tabla certificaciones:', errInsert.message);
        }
      } catch (errDb) {
        console.error('Error insertando en certificaciones:', errDb);
      }

      // 2. Si el estudiante existe en profiles, sincronizar su aula virtual
      try {
        const { data: profile } = await admin
          .from('profiles')
          .select('id, diplomados, cursos')
          .eq('numero_documento', dni)
          .maybeSingle();

        if (profile) {
          if (tipo === 'DIPLOMA' || tipo === 'MODULAR') {
            const dList = parseDiplomadosFromProfile(profile);
            let dipTarget = dList.find(d => (d.titulo || '').toLowerCase() === (programa || '').toLowerCase());
            if (!dipTarget && dList.length > 0) {
              dipTarget = dList[0];
            }
            if (dipTarget) {
              if (tipo === 'DIPLOMA') {
                dipTarget.completado = true;
                dipTarget.avance = 100;
                dipTarget.codigo = codigoGenerado;
                dipTarget.fecha = fechaEmision;
                dipTarget.horas = horasLectivas;
                (dipTarget as any).modelo_id = modelo_id;
              } else if (tipo === 'MODULAR') {
                const targetMod = (dipTarget.modulos || []).find((m: any) => 
                  (m.nombre || m.titulo || '').toLowerCase().includes((modulo || '').toLowerCase())
                );
                if (targetMod) {
                  targetMod.completado = true;
                  targetMod.codigo_cert = codigoGenerado;
                  (targetMod as any).fecha_emision = fechaEmision;
                  (targetMod as any).modelo_id = modelo_id;
                }
              }
              await admin.from('profiles').update({
                diplomados: dList
              }).eq('id', profile.id);
            }
          } else if (tipo === 'CURSO' || tipo === 'TALLER') {
            const cList = parseCursosFromProfile(profile);
            let curTarget = cList.find(c => (c.titulo || '').toLowerCase() === (programa || '').toLowerCase());
            if (curTarget) {
              curTarget.completado = true;
              curTarget.codigo = codigoGenerado;
              curTarget.fecha = fechaEmision;
              curTarget.horas = horasLectivas;
              (curTarget as any).modelo_id = modelo_id;
              await admin.from('profiles').update({
                cursos: cList
              }).eq('id', profile.id);
            }
          }
        }
      } catch (eProf) {
        console.warn('Error sincronizando con profile del estudiante:', eProf);
      }

      // 3. Si se emitió un MODULAR, verificar si completó todos los módulos para auto-emitir el DIPLOMA en `certificaciones`
      let diplomaAutoEmitido: any = null;
      if (String(tipo || '').toUpperCase() === 'MODULAR') {
        try {
          const docLookup = dni;
          const [{ data: certsEst }, { data: profEst }] = await Promise.all([
            admin
              .from('certificaciones')
              .select('id, tipo, programa_titulo, modulo_titulo, nota_final, fecha_emision')
              .eq('numero_documento', docLookup),
            admin
              .from('profiles')
              .select('diplomados')
              .eq('numero_documento', docLookup)
              .limit(1)
              .maybeSingle(),
          ]);

          const progNormTarget = normalizarTextoCip(programa);
          const certsArr = Array.isArray(certsEst) ? certsEst : [];
          const yaTieneDiploma = certsArr.some(
            (c: any) =>
              String(c.tipo || '').toUpperCase() === 'DIPLOMA' &&
              normalizarTextoCip(c.programa_titulo) === progNormTarget
          );

          if (!yaTieneDiploma) {
            const dipsEst = profEst ? parseDiplomadosFromProfile(profEst) : [];
            const dipEstMatch = dipsEst.find((d: any) => normalizarTextoCip(d.titulo) === progNormTarget);
            const totalMods = Math.max(3, Array.isArray(dipEstMatch?.modulos) ? dipEstMatch.modulos.length : 3);
            const modularesProg = certsArr.filter(
              (c: any) =>
                String(c.tipo || '').toUpperCase() === 'MODULAR' &&
                normalizarTextoCip(c.programa_titulo) === progNormTarget
            );

            if (modularesProg.length >= totalMods) {
              const { modelos } = await obtenerModelosCertificados(admin);
              const modeloDip =
                modelos.find(
                  (m: any) =>
                    String(m.tipo).toUpperCase() === 'DIPLOMA' &&
                    m.asignacionAlcance === 'PRODUCTO_ESPECIFICO' &&
                    normalizarTextoCip(m.recursoAsignadoNombre) === progNormTarget
                ) ||
                modelos.find(
                  (m: any) =>
                    String(m.tipo).toUpperCase() === 'DIPLOMA' &&
                    (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)
                ) ||
                modelos.find((m: any) => String(m.tipo).toUpperCase() === 'DIPLOMA');

              const sumaNotasDip = modularesProg.reduce((s: number, c: any) => s + (Number(c.nota_final) || 18), 0);
              const promedioDip = Number((sumaNotasDip / modularesProg.length).toFixed(1));
              const codDip = normalizarCodigoCertificado(generarCodigoUnicoCertificado());
              const horasDip = dipEstMatch?.horas || '325 horas académicas y 13 créditos académicos';
              const cargaDip = separarHorasCreditos(horasDip);

              const { data: dipInsertado } = await admin
                .from('certificaciones')
                .insert({
                  codigo_verificacion: codDip,
                  estudiante_nombre: capitalizarPalabras(estudiante || ''),
                  numero_documento: docLookup,
                  tipo_documento: tipoDocumentoEmitido,
                  tipo: 'DIPLOMA',
                  programa_titulo: programa,
                  modulo_titulo: null,
                  horas_lectivas: cargaDip.horas || '325 horas académicas',
                  ...(cargaDip.creditos ? { creditos: cargaDip.creditos } : { creditos: '13 créditos académicos' }),
                  nota_final: promedioDip,
                  fecha_emision: fechaEmision,
                  estado_financiero_al_dia: estadoHabilitado,
                  plantilla_snapshot: {
                    modelo_id: modeloDip?.id || 'certificado-diploma-general',
                    nombrePlantilla: modeloDip?.nombre || 'Diploma Oficial',
                    orientacion: modeloDip?.orientacion || 'horizontal',
                    imagenFondoUrl: modeloDip?.imagenFondoUrl || null,
                    disenoCoordenadas: modeloDip?.disenoCoordenadas || null,
                    incluyeQr: modeloDip?.incluyeQr !== false,
                    horas: horasDip,
                    estado_tramite: 'EMITIDO',
                  },
                })
                .select()
                .maybeSingle();

              if (dipInsertado) {
                diplomaAutoEmitido = dipInsertado;
              }
            }
          }
        } catch (errAutoDip) {
          console.warn('Error verificando auto-emisión de DIPLOMA:', errAutoDip);
        }
      }

      // 4. Auditoría de emisión manual
      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'EMISION_MANUAL_CERTIFICADO',
          detalles: {
            estudiante,
            numero_documento: dni,
            programa,
            modulo,
            tipo,
            codigo: codigoGenerado,
            horas: horasLectivas,
            nota: notaFinal
          }
        });
      } catch (e) {
        console.error(e);
      }

      return NextResponse.json({
        success: true,
        message: `¡Certificado emitido y habilitado con éxito! Código oficial: ${codigoGenerado}`,
        diplomaAutoEmitido,
        certificado: {
          id: certId,
          codigo: codigoGenerado,
          tipo,
          tipo_documento: tipoDocumentoEmitido,
          estudiante,
          dni,
          email: `${dni}@edumin.pe`,
          programa,
          modulo: modulo || null,
          nota: notaFinal,
          horas: horasLectivas,
          fecha: fechaEmision,
          estadoFinanciero: estadoHabilitado ? 'AL_DIA' : 'DEUDA_PENDIENTE',
          habilitado: estadoHabilitado,
          modelo_id: modelo_id || 'certificado-diploma-general',
          plantilla_snapshot: {
            ...(plantilla_snapshot || {}),
            modelo_id: modelo_id || 'certificado-diploma-general',
            horas: horasLectivas
          },
          categoria: tipo === 'DIPLOMA' || tipo === 'MODULAR' ? 'Diplomados Oficiales' : (tipo === 'TALLER' ? 'Talleres' : 'Cursos de Alta Especialización')
        }
      });
    }

    // Aprobar solicitud pendiente de CIP / MIAMI (asignando PDF subido o plantilla del LMS)
    if (body.accion === 'APROBAR_CONVENIO') {
      const { id, dni, codigoQr, modo, archivo_pdf_url, modelo_id } = body;
      const codigoFinal = normalizarCodigoCertificado(codigoQr || generarCodigoUnicoCertificado());
      const fechaHoy = new Date().toISOString().split('T')[0];

      const { data: rowActual } = await admin
        .from('certificaciones')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      const tipoCert = String(rowActual?.tipo || body.tipo || 'CIP').toUpperCase();
      const programaTitulo = rowActual?.programa_titulo || body.programa || 'DIPLOMADO';
      const docAlumno = String(rowActual?.numero_documento || dni || '').trim();

      // Resolver datos reales del diplomado (duración, créditos) y nota final del estudiante
      let notaFinalDip: number | null = rowActual?.nota_final ?? null;
      let estudianteNombreReal = rowActual?.estudiante_nombre || '';
      let horasDipFinal = '';
      let creditosDipFinal = '';

      const [{ data: profAlumno }, { data: catDips }] = await Promise.all([
        docAlumno
          ? admin.from('profiles').select('id, nombres, apellidos, diplomados, created_at').eq('numero_documento', docAlumno).limit(1).maybeSingle()
          : Promise.resolve({ data: null }),
        admin.from('diplomados_y_cursos').select('id, codigo, titulo, horas, creditos')
      ]);

      if (profAlumno) {
        const nomReal = `${profAlumno.nombres || ''} ${profAlumno.apellidos || ''}`.trim();
        if (nomReal) estudianteNombreReal = nomReal;
        const dips = parseDiplomadosFromProfile(profAlumno);
        const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        const dipMatch = dips.find((d: any) => norm(d.titulo) === norm(programaTitulo)) || dips[0];
        if (docAlumno) {
          const { data: notasDip } = await admin
            .from('notas_modulos')
            .select('diplomado_numero, diplomado_nombre, nota')
            .eq('numero_documento', docAlumno);
          const notasMods = (notasDip || [])
            .filter((n: any) =>
              (dipMatch?.codigo && norm(n.diplomado_numero) === norm(dipMatch.codigo)) ||
              norm(n.diplomado_nombre) === norm(programaTitulo)
            )
            .map((n: any) => Number(n.nota || 0))
            .filter((n: number) => n > 0);
          if (notasMods.length > 0) {
            notaFinalDip = Number((notasMods.reduce((a: number, b: number) => a + b, 0) / notasMods.length).toFixed(1));
          }
        }
      }

      if (Array.isArray(catDips) && catDips.length > 0) {
        const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        const catMatch = catDips.find((c: any) => norm(c.titulo) === norm(programaTitulo));
        if (catMatch) {
          if (Number(catMatch.horas) > 0) horasDipFinal = `${catMatch.horas} horas académicas`;
          if (Number(catMatch.creditos) > 0) creditosDipFinal = `${catMatch.creditos} créditos académicos`;
        }
      }

      if (!horasDipFinal) horasDipFinal = '325 horas académicas';
      if (!creditosDipFinal) creditosDipFinal = '13 créditos académicos';

      let snapshotNuevo: any = {
        ...(rowActual?.plantilla_snapshot || {}),
        estado_tramite: 'EMITIDO',
        modo_emision: modo === 'PDF' ? 'PDF' : 'PLANTILLA',
        horas: horasDipFinal,
        creditos: creditosDipFinal
      };

      let moduloTituloFinal = rowActual?.modulo_titulo || null;

      if (modo === 'PDF' && archivo_pdf_url) {
        snapshotNuevo.archivo_pdf_url = archivo_pdf_url;
      } else {
        const { modelos } = await obtenerModelosCertificados();
        const mMatch = (modelo_id ? modelos.find((m: any) => m.id === modelo_id) : null) ||
          modelos.find((m: any) => String(m.tipo).toUpperCase() === tipoCert && (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)) ||
          modelos.find((m: any) => String(m.tipo).toUpperCase() === tipoCert);

        if (mMatch) {
          snapshotNuevo = {
            ...snapshotNuevo,
            modelo_id: mMatch.id,
            nombrePlantilla: mMatch.nombre,
            orientacion: mMatch.orientacion || 'horizontal',
            imagenFondoUrl: mMatch.imagenFondoUrl,
            disenoCoordenadas: mMatch.disenoCoordenadas,
            incluyeQr: mMatch.incluyeQr !== false,
            fechaEmision: fechaHoy
          };
        }

        if (tipoCert === 'MIAMI') {
          const modulosEn = await obtenerModulosEnDiplomado(admin, programaTitulo);
          if (modulosEn.length > 0) {
            snapshotNuevo.modulos_en = modulosEn;
            moduloTituloFinal = modulosEn[0];
          }
        }
      }

      if (tipoCert === 'CIP') {
        const datosCip = await resolverDatosFechasCip(admin, docAlumno, programaTitulo, profAlumno);
        const fechaFinBase = body.fechaFinCip || datosCip.fechaFinExamen || fechaHoy;
        const calcCip = calcularFechasCip(datosCip.fechaInicioBase, fechaFinBase);
        snapshotNuevo.fechaInicio = calcCip.fechaInicio;
        snapshotNuevo.fechaFin = calcCip.fechaFin;
      }

      await admin
        .from('certificaciones')
        .update({
          codigo_verificacion: codigoFinal,
          fecha_emision: fechaHoy,
          modulo_titulo: moduloTituloFinal,
          nota_final: notaFinalDip,
          horas_lectivas: horasDipFinal,
          creditos: creditosDipFinal,
          ...(estudianteNombreReal ? { estudiante_nombre: estudianteNombreReal } : {}),
          plantilla_snapshot: snapshotNuevo
        })
        .eq('id', id);

      return NextResponse.json({
        success: true,
        codigo: codigoFinal,
        message: `Certificación ${tipoCert} emitida y habilitada exitosamente.`
      });
    }

    // Solicitud de certificación CIP / MIAMI desde la vista del estudiante
    const { id, dni, codigoQr, tipo: tipoSolicitado, programa: programaSolicitado } = body;

    if (tipoSolicitado === 'CIP' || tipoSolicitado === 'MIAMI') {
      const { data: prof } = await admin
        .from('profiles')
        .select('id, nombres, apellidos, tipo_documento, numero_documento, solicitud_rectificacion')
        .eq('numero_documento', dni)
        .limit(1)
        .maybeSingle();

      if (prof?.solicitud_rectificacion?.estado === 'Pendiente') {
        return NextResponse.json(
          { error: 'Tienes una solicitud de rectificación de datos pendiente. Espera a que administración la resuelva antes de solicitar este certificado.' },
          { status: 400 }
        );
      }

      const nombreEst = prof
        ? `${prof.nombres || ''} ${prof.apellidos || ''}`.trim() || 'Estudiante EDUMIN'
        : 'Estudiante EDUMIN';

      const { data: yaExiste } = await admin
        .from('certificaciones')
        .select('id')
        .eq('numero_documento', dni)
        .eq('tipo', tipoSolicitado)
        .eq('programa_titulo', programaSolicitado || 'DIPLOMADO')
        .limit(1)
        .maybeSingle();

      if (!yaExiste) {
        const codigoTemp = generarCodigoUnicoCertificado();
        await admin.from('certificaciones').insert({
          codigo_verificacion: codigoTemp,
          profile_id: prof?.id || null,
          estudiante_nombre: nombreEst,
          tipo_documento: prof?.tipo_documento || 'DNI',
          numero_documento: dni,
          tipo: tipoSolicitado,
          programa_titulo: programaSolicitado || 'DIPLOMADO',
          modulo_titulo: null,
          horas_lectivas: '325 horas académicas',
          creditos: '13 créditos académicos',
          fecha_emision: new Date().toISOString().split('T')[0],
          estado_financiero_al_dia: true,
          plantilla_snapshot: {
            estado_tramite: 'PENDIENTE',
            tipo_convenio: tipoSolicitado
          }
        });
      }
    }

    // Registrar en auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: 'EMITIR_CERTIFICADO_CIP_MIAMI',
        detalles: {
          solicitudId: id,
          numero_documento: dni,
          tipo: tipoSolicitado || 'CIP',
          programa: programaSolicitado || null,
          codigoQr: codigoQr || `EDM-CIP-2026-${Math.floor(1000 + Math.random() * 9000)}`
        }
      });
    } catch (e) {
      console.error(e);
    }

    return NextResponse.json({ success: true, message: 'Solicitud registrada exitosamente.' });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al emitir certificado' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, codigo, action, horas, modelo_id, fecha, plantilla_snapshot } = body;
    const admin = createAdminClient();

    let updateFields: any = {};
    const cargaActualizada = horas !== undefined ? separarHorasCreditos(horas, body.creditos) : null;
    if (horas !== undefined) updateFields.horas_lectivas = cargaActualizada?.horas;
    if (cargaActualizada?.creditos) updateFields.creditos = cargaActualizada.creditos;
    if (fecha !== undefined) updateFields.fecha_emision = fecha;
    if (modelo_id !== undefined || plantilla_snapshot !== undefined) {
      updateFields.plantilla_snapshot = {
        ...(plantilla_snapshot || {}),
        modelo_id: modelo_id || plantilla_snapshot?.modelo_id,
        horas: horas !== undefined
          ? [cargaActualizada?.horas, cargaActualizada?.creditos].filter(Boolean).join(' y ')
          : plantilla_snapshot?.horas
      };
    }

    const isUuid = id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    // 1. Actualizar o insertar en la tabla certificaciones
    if (Object.keys(updateFields).length > 0) {
      let updatedRows = 0;
      if (isUuid) {
        const { data } = await admin.from('certificaciones').update(updateFields).eq('id', id).select();
        updatedRows = (data || []).length;
      }
      if (updatedRows === 0 && codigo) {
        const { data } = await admin.from('certificaciones').update(updateFields).eq('codigo_verificacion', codigo).select();
        updatedRows = (data || []).length;
      }

      // Si no existía aún en la tabla certificaciones, registrarlo solo si viene DNI real
      if (updatedRows === 0 && (codigo || isUuid)) {
        const dniReal = String(body.dni || '').trim();
        if (!dniReal) {
          return NextResponse.json(
            { success: false, error: 'El número de documento del estudiante es obligatorio para registrar una certificación.' },
            { status: 400 }
          );
        }
        try {
          await admin.from('certificaciones').insert({
            codigo_verificacion: normalizarCodigoCertificado(codigo || `EDM-CERT-${Date.now()}`),
            tipo: body.tipo || (body.modulo ? 'MODULAR' : 'DIPLOMA'),
            estudiante_nombre: capitalizarPalabras(body.estudiante || 'Estudiante EDUMIN'),
            numero_documento: dniReal,
            programa_titulo: body.programa || 'DIPLOMADO',
            modulo_titulo: body.modulo || null,
            horas_lectivas: cargaActualizada?.horas || '108 horas académicas',
            ...(cargaActualizada?.creditos ? { creditos: cargaActualizada.creditos } : {}),
            nota_final: body.nota || 18,
            fecha_emision: fecha || new Date().toISOString().split('T')[0],
            estado_financiero_al_dia: true,
            plantilla_snapshot: updateFields.plantilla_snapshot || { modelo_id: modelo_id || 'certificado-modular' }
          });
        } catch (e) {
          console.error('Error insertando certificación en PATCH:', e);
        }
      }
    }

    // 2. Sincronizar en profiles (profiles.diplomados y profiles.cursos) para persistencia total
    if (codigo || id) {
      try {
        const { data: allProfiles } = await admin.from('profiles').select('id, diplomados, cursos');
        if (allProfiles) {
          for (const p of allProfiles) {
            let modified = false;
            let dList = parseDiplomadosFromProfile(p);
            let cList = parseCursosFromProfile(p);

            dList.forEach(d => {
              if (d.codigo === codigo) {
                if (modelo_id) (d as any).modelo_id = modelo_id;
                if (horas) d.horas = horas;
                if (fecha) d.fecha = fecha;
                modified = true;
              }
              (d.modulos || []).forEach(m => {
                if (m.codigo_cert === codigo) {
                  if (modelo_id) (m as any).modelo_id = modelo_id;
                  if (horas) m.horas = horas;
                  if (fecha) m.fecha = fecha;
                  modified = true;
                }
              });
            });

            cList.forEach(c => {
              if (c.codigo === codigo) {
                if (modelo_id) (c as any).modelo_id = modelo_id;
                if (horas) c.horas = horas;
                if (fecha) c.fecha = fecha;
                modified = true;
              }
            });

            if (modified) {
              await admin.from('profiles').update({
                diplomados: dList,
                cursos: cList
              }).eq('id', p.id);
            }
          }
        }
      } catch (errProfile) {
        console.error('Error sincronizando modelo en profiles:', errProfile);
      }
    }

    return NextResponse.json({ success: true, message: 'Certificación actualizada exitosamente en Supabase.' });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al actualizar certificación' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id') || '';
    let codigo = searchParams.get('codigo') || '';

    if (!id && !codigo) {
      try {
        const body = await request.json();
        id = body?.id || '';
        codigo = body?.codigo || '';
      } catch {
        // Sin body JSON
      }
    }

    if (!id && !codigo) {
      return NextResponse.json({ error: 'Se requiere id o código de verificación para anular la emisión.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const isUuid = id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    let certEncontrado: any = null;
    if (isUuid) {
      const { data } = await admin.from('certificaciones').select('*').eq('id', id).maybeSingle();
      certEncontrado = data;
    }
    if (!certEncontrado && codigo) {
      const { data } = await admin.from('certificaciones').select('*').eq('codigo_verificacion', codigo).maybeSingle();
      certEncontrado = data;
    }

    if (!certEncontrado) {
      return NextResponse.json({ error: 'No se encontró la emisión del certificado en la base de datos.' }, { status: 404 });
    }

    const codigoReal = certEncontrado.codigo_verificacion;
    const { error: deleteErr } = await admin.from('certificaciones').delete().eq('id', certEncontrado.id);
    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message || 'Error al eliminar la emisión.' }, { status: 500 });
    }

    // Limpiar el código guardado en el perfil del estudiante (si existe), conservando intacto su avance y nota
    if (certEncontrado.profile_id && codigoReal) {
      try {
        const { data: prof } = await admin
          .from('profiles')
          .select('id, diplomados, cursos')
          .eq('id', certEncontrado.profile_id)
          .maybeSingle();

        if (prof) {
          let modified = false;
          const dList = parseDiplomadosFromProfile(prof);
          const cList = parseCursosFromProfile(prof);

          dList.forEach((d: any) => {
            if (d.codigo === codigoReal) {
              delete d.codigo;
              modified = true;
            }
            (d.modulos || []).forEach((m: any) => {
              if (m.codigo_cert === codigoReal) {
                delete m.codigo_cert;
                modified = true;
              }
            });
          });

          cList.forEach((c: any) => {
            if (c.codigo === codigoReal) {
              delete c.codigo;
              modified = true;
            }
            if (c.codigo_cert === codigoReal) {
              delete c.codigo_cert;
              modified = true;
            }
          });

          if (modified) {
            await admin
              .from('profiles')
              .update({
                diplomados: dList,
                cursos: cList
              })
              .eq('id', prof.id);
          }
        }
      } catch (errProf) {
        console.warn('Advertencia limpiando código de certificado en perfil:', errProf);
      }
    }

    try {
      await admin.from('audit_logs').insert({
        accion: 'ANULAR_EMISION_CERTIFICADO',
        usuario_email: 'admin@edumin.pe',
        detalles: {
          certificado_id: certEncontrado.id,
          codigo_verificacion: codigoReal,
          tipo: certEncontrado.tipo,
          estudiante: certEncontrado.estudiante_nombre,
          programa: certEncontrado.programa_titulo,
          modulo: certEncontrado.modulo_titulo || null,
        }
      });
    } catch {
      // No bloquear si falla el log
    }

    return NextResponse.json({
      success: true,
      message: `Emisión ${codigoReal} anulada correctamente. El código ya no es válido y el estudiante puede generar uno nuevo.`
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al anular emisión' }, { status: 500 });
  }
}
