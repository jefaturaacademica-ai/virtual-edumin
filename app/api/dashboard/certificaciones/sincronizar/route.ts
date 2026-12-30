import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { parseDiplomadosFromProfile, parseCursosFromProfile } from '@/lib/utils/profileParser';
import {
  generarCodigoUnicoCertificado,
  formatearNombreCertificado,
  normalizarCodigoCertificado,
  formatearHorasModulo,
} from '@/lib/utils/certificateUtils';
import { obtenerModelosCertificados } from '@/lib/utils/modelosCertificados';

export const dynamic = 'force-dynamic';

const syncEnCurso = new Set<string>();

function normKey(s?: string | null): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toPeruYMD(raw?: string | Date | null): string {
  const d = raw ? new Date(raw) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(safe);
}

function resolverModelo(modelos: any[], tipo: string, programaTitulo?: string | null, programaCodigo?: string | null) {
  const tipoUpper = tipo.toUpperCase();
  const titNorm = normKey(programaTitulo);
  const codNorm = normKey(programaCodigo);

  const especifico = modelos.find((m: any) => {
    if (String(m.tipo || '').toUpperCase() !== tipoUpper) return false;
    if (m.asignacionAlcance !== 'PRODUCTO_ESPECIFICO') return false;
    return (
      (codNorm && normKey(m.recursoAsignadoCodigo) === codNorm) ||
      (titNorm && normKey(m.recursoAsignadoNombre) === titNorm)
    );
  });
  if (especifico) return especifico;

  return (
    modelos.find(
      (m: any) =>
        String(m.tipo || '').toUpperCase() === tipoUpper &&
        (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)
    ) ||
    modelos.find((m: any) => String(m.tipo || '').toUpperCase() === tipoUpper) ||
    null
  );
}

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ emitidos: 0 }, { status: 401 });
    }

    if (syncEnCurso.has(user.id)) {
      return NextResponse.json({ emitidos: 0, enCurso: true });
    }
    syncEnCurso.add(user.id);

    try {

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (!profile || !profile.numero_documento) {
      return NextResponse.json({ emitidos: 0 });
    }

    const dni = String(profile.numero_documento).trim();
    const { obtenerConfiguracionPaquetes } = await import('@/lib/services/paquetesService');
    const [{ data: notasRows }, { data: certsExistentes }, { modelos }, { data: pagosPerfil }, paquetesMap] = await Promise.all([
      admin
        .from('notas_modulos')
        .select('id, diplomado_numero, diplomado_nombre, tipo_programa, modulo_numero, modulo_nombre, nota, estado, fecha_fin, updated_at, created_at')
        .eq('numero_documento', dni),
      admin
        .from('certificaciones')
        .select('id, codigo_verificacion, tipo, programa_titulo, modulo_titulo')
        .or(`profile_id.eq.${profile.id},numero_documento.eq.${dni}`),
      obtenerModelosCertificados(admin).catch(() => ({ modelos: [] as any[] })),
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
    const pkgCfgVigente = pkgIdVigente ? paquetesMap[pkgIdVigente] : null;
    const incluyeModularesPaquete = snapVigente?.incluyeModulares !== undefined
      ? Boolean(snapVigente.incluyeModulares)
      : (pkgCfgVigente ? pkgCfgVigente.incluyeModulares !== false : true);

    const aprobadas = (notasRows || []).filter(
      (n: any) => String(n.estado || '').toUpperCase() === 'APROBADO' || Number(n.nota) >= 12
    );
    if (aprobadas.length === 0) {
      return NextResponse.json({ emitidos: 0 });
    }

    const existingCerts = Array.isArray(certsExistentes) ? [...certsExistentes] : [];
    const diplomadosList = parseDiplomadosFromProfile(profile);
    const cursosList = parseCursosFromProfile(profile);
    const nombreEstudianteOficial = formatearNombreCertificado(profile.nombres, profile.apellidos);
    let emitidos = 0;

    for (const row of aprobadas) {
      const tipoProg = String(row.tipo_programa || '').toLowerCase();
      const notaExacta = Number(row.nota);
      const fechaEmision = toPeruYMD(row.fecha_fin || row.updated_at || row.created_at);

      if (tipoProg === 'diplomado' || Number(row.modulo_numero) > 0) {
        if (!incluyeModularesPaquete) continue;
        const dipMatch = diplomadosList.find((d: any) =>
          (row.diplomado_numero && normKey(d.codigo) === normKey(row.diplomado_numero)) ||
          (row.diplomado_nombre && normKey(d.titulo) === normKey(row.diplomado_nombre))
        );
        const progTitulo = dipMatch?.titulo || String(row.diplomado_nombre || '').trim();
        const progCodigo = dipMatch?.codigo || String(row.diplomado_numero || '').trim();
        if (!progTitulo) continue;

        const modIdx = Math.max(0, Number(row.modulo_numero || 1) - 1);
        const modMatch = Array.isArray(dipMatch?.modulos) ? dipMatch!.modulos[modIdx] : null;
        const rawModNombre = String(modMatch?.nombre || row.modulo_nombre || '').trim();
        const moduloNombreFinal = rawModNombre && !/^M[ÓO]DULO\s*\d+\s*$/i.test(rawModNombre)
          ? rawModNombre
          : `MÓDULO ${String(modIdx + 1).padStart(2, '0')}`;

        const yaExiste = existingCerts.some((c: any) =>
          String(c.tipo || '').toUpperCase() === 'MODULAR' &&
          normKey(c.programa_titulo) === normKey(progTitulo) &&
          (normKey(c.modulo_titulo) === normKey(moduloNombreFinal) ||
            (rawModNombre && normKey(c.modulo_titulo) === normKey(rawModNombre)))
        );
        if (yaExiste) continue;

        const modeloMod = resolverModelo(modelos || [], 'MODULAR', progTitulo, progCodigo);
        if (!modeloMod?.imagenFondoUrl || !modeloMod?.disenoCoordenadas) continue;

        const totalMods = Array.isArray(dipMatch?.modulos) && dipMatch!.modulos.length > 0 ? dipMatch!.modulos.length : 3;
        const horasModCalc = modMatch?.horas || formatearHorasModulo(modIdx, totalMods, (dipMatch as any)?.horas || 325);
        const codigoNuevo = normalizarCodigoCertificado(modMatch?.codigo_cert || generarCodigoUnicoCertificado());

        const payload = {
          codigo_verificacion: codigoNuevo,
          profile_id: profile.id,
          numero_documento: dni,
          tipo_documento: profile.tipo_documento || 'DNI',
          estudiante_nombre: nombreEstudianteOficial,
          tipo: 'MODULAR',
          programa_titulo: progTitulo,
          modulo_titulo: moduloNombreFinal,
          horas_lectivas: horasModCalc,
          nota_final: Number.isFinite(notaExacta) ? notaExacta : null,
          fecha_emision: fechaEmision,
          estado_financiero_al_dia: !profile.bloqueado,
          plantilla_snapshot: {
            modelo_id: modeloMod.id,
            nombrePlantilla: modeloMod.nombre,
            horas: horasModCalc,
            ciudad: 'Arequipa',
            orientacion: modeloMod.orientacion || 'horizontal',
            imagenFondoUrl: modeloMod.imagenFondoUrl,
            disenoCoordenadas: modeloMod.disenoCoordenadas,
            incluyeQr: modeloMod.incluyeQr !== false,
            fechaEmision,
          },
        };

        const { data: inserted, error } = await admin
          .from('certificaciones')
          .insert(payload)
          .select('id, codigo_verificacion, tipo, programa_titulo, modulo_titulo')
          .single();

        if (!error && inserted) {
          existingCerts.push(inserted);
          emitidos++;
        }
      } else {
        const curMatch = cursosList.find((c: any) =>
          (row.diplomado_numero && normKey(c.codigo) === normKey(row.diplomado_numero)) ||
          (row.diplomado_nombre && normKey(c.titulo) === normKey(row.diplomado_nombre))
        );
        const progTitulo = curMatch?.titulo || String(row.diplomado_nombre || '').trim();
        const progCodigo = curMatch?.codigo || String(row.diplomado_numero || '').trim();
        if (!progTitulo) continue;

        const yaExiste = existingCerts.some((c: any) =>
          ['CURSO', 'TALLER'].includes(String(c.tipo || '').toUpperCase()) &&
          normKey(c.programa_titulo) === normKey(progTitulo)
        );
        if (yaExiste) continue;

        const tipoCert = tipoProg === 'taller' ? 'TALLER' : 'CURSO';
        const modeloCur = resolverModelo(modelos || [], tipoCert, progTitulo, progCodigo) ||
          resolverModelo(modelos || [], 'CURSO', progTitulo, progCodigo);
        if (!modeloCur?.imagenFondoUrl || !modeloCur?.disenoCoordenadas) continue;

        const durRaw = curMatch?.horas || curMatch?.duracion || '';
        const horasCur = durRaw
          ? (String(durRaw).toLowerCase().includes('hora') ? String(durRaw) : `${durRaw} horas académicas`)
          : (modeloCur.horas || '40 horas académicas');
        const codigoNuevo = normalizarCodigoCertificado((curMatch as any)?.codigo_cert || generarCodigoUnicoCertificado());

        const payload = {
          codigo_verificacion: codigoNuevo,
          profile_id: profile.id,
          numero_documento: dni,
          tipo_documento: profile.tipo_documento || 'DNI',
          estudiante_nombre: nombreEstudianteOficial,
          tipo: tipoCert,
          programa_titulo: progTitulo,
          modulo_titulo: null,
          horas_lectivas: horasCur,
          nota_final: Number.isFinite(notaExacta) ? notaExacta : null,
          fecha_emision: fechaEmision,
          estado_financiero_al_dia: !profile.bloqueado,
          plantilla_snapshot: {
            modelo_id: modeloCur.id,
            nombrePlantilla: modeloCur.nombre,
            horas: horasCur,
            ciudad: 'Arequipa',
            orientacion: modeloCur.orientacion || 'vertical',
            imagenFondoUrl: modeloCur.imagenFondoUrl,
            disenoCoordenadas: modeloCur.disenoCoordenadas,
            incluyeQr: modeloCur.incluyeQr !== false,
            fechaEmision,
          },
        };

        const { data: inserted, error } = await admin
          .from('certificaciones')
          .insert(payload)
          .select('id, codigo_verificacion, tipo, programa_titulo, modulo_titulo')
          .single();

        if (!error && inserted) {
          existingCerts.push(inserted);
          emitidos++;
        }
      }
    }

    // Emitir DIPLOMA general automáticamente si completó todos los módulos aprobados y tiene el contrato pagado
    const { data: pagosEst } = await admin
      .from('pagos')
      .select('id, monto, estado, detalle_financiero')
      .or(`profile_id.eq.${profile.id},numero_documento.eq.${dni}`);
    const contratos = (pagosEst || []).filter(
      (p: any) => p && !(p.detalle_financiero && String(p.detalle_financiero.tipo || '').toUpperCase() === 'CARGO_EXTRA')
    );
    const sinDeuda =
      !profile.bloqueado &&
      contratos.length > 0 &&
      contratos.every((p: any) => {
        const deuda = p.detalle_financiero?.total_deuda !== undefined ? Number(p.detalle_financiero.total_deuda) : Number(p.monto || 0);
        return deuda <= 0 || String(p.estado || '').toUpperCase() === 'COMPLETADO';
      });

    if (sinDeuda) {
      for (const dip of diplomadosList) {
        const modulos = Array.isArray(dip.modulos) ? dip.modulos : [];
        if (modulos.length === 0) continue;

        const progTit = String(dip.titulo || '').trim();
        const progCod = String(dip.codigo || '').trim();
        if (!progTit) continue;

        const yaTieneDip = existingCerts.some((c: any) =>
          String(c.tipo || '').toUpperCase() === 'DIPLOMA' &&
          normKey(c.programa_titulo) === normKey(progTit)
        );
        if (yaTieneDip) continue;

        const notasDip = aprobadas.filter((n: any) =>
          (progCod && normKey(n.diplomado_numero) === normKey(progCod)) ||
          normKey(n.diplomado_nombre) === normKey(progTit)
        );

        const numerosAprobados = new Set(notasDip.map((n: any) => Number(n.modulo_numero)));
        if (numerosAprobados.size < modulos.length) continue;

        const modeloDip = resolverModelo(modelos || [], 'DIPLOMA', progTit, progCod);
        if (!modeloDip?.imagenFondoUrl || !modeloDip?.disenoCoordenadas) continue;

        const fechas = notasDip
          .map((n: any) => toPeruYMD(n.fecha_fin || n.updated_at || n.created_at))
          .sort();
        const fechaUltimoModulo = fechas[fechas.length - 1] || toPeruYMD(new Date());

        const promedio = Number(
          (notasDip.reduce((s: number, n: any) => s + Number(n.nota || 0), 0) / notasDip.length).toFixed(1)
        );

        const disDip = modeloDip.disenoCoordenadas;
        const creditosDip = disDip?.creditos?.visible !== false
          ? `${String(disDip?.creditos?.creditosValor || modeloDip?.creditos || '13').match(/\d+/)?.[0] || '13'} ${String(disDip?.creditos?.sufijo ?? disDip?.creditos?.sufijoCreditos ?? '').trim() || 'créditos académicos'}`
          : null;
        const horasDip = String(modeloDip.horas || '325 horas académicas')
          .replace(/\s+y\s+\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*$/i, '')
          .trim();

        const codigoDip = normalizarCodigoCertificado((dip as any).codigo_cert || (dip as any).codigo_verificacion || generarCodigoUnicoCertificado());
        const payloadDip = {
          codigo_verificacion: codigoDip,
          profile_id: profile.id,
          numero_documento: dni,
          tipo_documento: profile.tipo_documento || 'DNI',
          estudiante_nombre: nombreEstudianteOficial,
          tipo: 'DIPLOMA',
          programa_titulo: progTit,
          modulo_titulo: null,
          horas_lectivas: horasDip,
          ...(creditosDip ? { creditos: creditosDip } : {}),
          nota_final: Number.isFinite(promedio) ? promedio : null,
          fecha_emision: fechaUltimoModulo,
          estado_financiero_al_dia: true,
          plantilla_snapshot: {
            modelo_id: modeloDip.id,
            nombrePlantilla: modeloDip.nombre,
            horas: modeloDip.horas || '325 horas académicas y 13 créditos académicos',
            ...(creditosDip ? { creditos: creditosDip } : {}),
            ciudad: 'Arequipa',
            orientacion: modeloDip.orientacion || 'horizontal',
            imagenFondoUrl: modeloDip.imagenFondoUrl,
            disenoCoordenadas: modeloDip.disenoCoordenadas,
            incluyeQr: modeloDip.incluyeQr !== false,
            fechaEmision: fechaUltimoModulo,
          },
        };

        const { data: insDip, error: errDip } = await admin
          .from('certificaciones')
          .insert(payloadDip)
          .select('id, codigo_verificacion, tipo, programa_titulo, modulo_titulo')
          .single();

        if (!errDip && insDip) {
          existingCerts.push(insDip);
          emitidos++;
        }
      }
    }

    return NextResponse.json({ emitidos });
    } finally {
      syncEnCurso.delete(user.id);
    }
  } catch (err: any) {
    console.error('Error sincronizando certificaciones:', err?.message || err);
    return NextResponse.json({ emitidos: 0 });
  }
}
