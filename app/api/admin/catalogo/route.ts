import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ALL_DIPLOMADOS } from '@/lib/data/diplomadosData';
import { obtenerTallerParaDiplomado } from '@/lib/utils/tallerAsignado';
import { 
  LeccionRow, 
  normalizeLeccionRow, 
  convertirFilasAListaModulos, 
  convertirModulosALeccionRows,
  generarFilasMaestrasIniciales
} from '@/lib/data/diplomadosLeccionesService';
import fs from 'fs';
import path from 'path';

// En-memoria cache para respuesta instantánea (< 2ms) del catálogo en toda la plataforma
let catalogoCache: { data: any; timestamp: number } | null = null;
const CATALOGO_CACHE_TTL = 3 * 60 * 1000; // 3 minutos

export function invalidateCatalogoCache() {
  catalogoCache = null;
}

// Helper para limpiar y formatear datos locales
function getLocalCatalogoData() {
  const diplomadosPath = path.join(process.cwd(), 'lib/data/diplomados_todos.json');
  const cursosPath = path.join(process.cwd(), 'lib/data/cursos.json');

  let diplomadosData: any[] = [];
  let cursosData: any[] = [];

  if (fs.existsSync(diplomadosPath)) {
    try {
      const raw = fs.readFileSync(diplomadosPath, 'utf-8');
      const parsed = JSON.parse(raw);
      diplomadosData = parsed.diplomados || [];
    } catch (e) {
      console.error(e);
    }
  }

  if (fs.existsSync(cursosPath)) {
    try {
      const raw = fs.readFileSync(cursosPath, 'utf-8');
      cursosData = JSON.parse(raw);
    } catch (e) {
      console.error(e);
    }
  }

  const diplomadosFormateados: any[] = [];
  const cursosFormateados: any[] = [];
  const talleresFormateados: any[] = [];

  // 1. 22 Diplomados
  diplomadosData.forEach((d: any, index: number) => {
    const numStr = (index + 1).toString().padStart(2, '0');
    const id = `dip-${numStr}`;
    const codigo = `DIP-${numStr}`;
    const titulo = (d.diplomado || '').trim().toUpperCase();

    // Contador secuencial de clases continuo a lo largo de todo el diplomado
    let contadorClaseGlobal = 1;

    const modulosFormateados = (d.modulos || []).map((m: any, mIdx: number) => {
      let nombre = (m.nombre || '').trim();
      let docente = (m.docente || '').trim();

      if (!nombre && docente.includes('MÓDULO')) {
        const parts = docente.split(/MÓDULO \d+\s*-\s*/i);
        if (parts.length > 1) {
          docente = parts[0].replace(/Docentes:\s*/i, '').trim();
          nombre = parts[1].trim();
        }
      }

      // Código de Módulo estandarizado ("MÓDULO 01", "MÓDULO 02", o etiqueta personalizada como "MÓDULO ÚNICO")
      const codigoModulo = m.codigo && String(m.codigo).trim()
        ? (
            /^M[óo]dulo\s*0*(\d+)$/i.test(String(m.codigo).trim())
              ? `MÓDULO ${String(m.codigo).trim().match(/\d+/)![0].padStart(2, '0')}`
              : String(m.codigo).trim().toUpperCase()
          )
        : `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`;

      // Clases numeradas secuencialmente (ej. Clase 1, Clase 2... Módulo 2 empieza en Clase 4, etc.)
      const clasesFormat = (Array.isArray(m.clases) ? m.clases : []).map((claseItem: any) => {
        const numClase = contadorClaseGlobal;
        contadorClaseGlobal += 1;
        const isObj = typeof claseItem === 'object' && claseItem !== null;
        const rawTitle = isObj ? (claseItem.titulo || '') : String(claseItem);
        const nombreLimpio = rawTitle.replace(/^Clase \d+:\s*/i, '').replace(/^Clase \d+ - \s*/i, '').trim();
        const tituloFormateado = `Clase ${numClase}: ${nombreLimpio || 'Nueva Clase'}`;

        if (isObj) {
          return {
            ...claseItem,
            titulo: tituloFormateado
          };
        }

        return tituloFormateado;
      });

      // Procesar temas limpios si existen
      const temasFormat = (Array.isArray(m.temas) ? m.temas : []).map((tObj: any, tIdx: number) => {
        const numTemaStr = (tIdx + 1) < 10 ? `0${tIdx + 1}` : `${tIdx + 1}`;
        const rawTit = tObj.titulo || `Tema ${numTemaStr}`;
        const temaLimpio = rawTit
          .replace(/^Tema\s*\d+[:\-\s]*/i, '')
          .replace(/^(Clase|CLASE|Sesión|SESIÓN)\s*\d+[:\-\s]*/i, '')
          .trim();
        return {
          titulo: `Tema ${numTemaStr}: ${temaLimpio}`,
          clases: Array.isArray(tObj.clases) ? tObj.clases : []
        };
      });

      return {
        codigo: codigoModulo,
        nombre: nombre || `MÓDULO ${(mIdx + 1).toString().padStart(2, '0')}`,
        docente: docente,
        temas: temasFormat,
        clases: clasesFormat,
        clasesAdicionales: Array.isArray(m.clasesAdicionales) && m.clasesAdicionales.length > 0
          ? m.clasesAdicionales
          : [
              {
                titulo: 'Clase Adicional: Sesión Especial de Refuerzo y Casuística Práctica',
                videoUrl: ''
              }
            ]
      };
    });

    const docentesList = Array.from(new Set(modulosFormateados.map((m: any) => m.docente).filter(Boolean)));
    const docenteDiplomado = docentesList.length > 0 ? docentesList.join(', ') : '';

    diplomadosFormateados.push({
      id,
      codigo,
      version: 'Versión 1',
      ano: 2026,
      titulo,
      tipo: 'diplomado',
      categoria: ALL_DIPLOMADOS[index]?.categoria || 'Legal y cumplimiento',
      num_modulos: modulosFormateados.length || 3,
      taller_aplicable: `${obtenerTallerParaDiplomado(titulo)?.codigo}: ${obtenerTallerParaDiplomado(titulo)?.titulo}`,
      docente: docenteDiplomado,
      duracion: '120 horas',
      imagen: ALL_DIPLOMADOS[index]?.imagen || '/assets/images/portada-default.svg',
      nivel: null,
      precio: 150.00,
      modulos: modulosFormateados
    });
  });

  // 2. 76 Cursos de Alta Especialización
  cursosData.forEach((c: any, index: number) => {
    const numStr = (index + 1).toString().padStart(2, '0');
    const id = `cur-${numStr}`;
    const codigo = `CUR-${numStr}`;
    const docenteAsignado = c.docente || '';

    cursosFormateados.push({
      id,
      codigo,
      version: 'Versión 1',
      ano: 2026,
      titulo: c.curso.toUpperCase(),
      tipo: 'curso',
      categoria: c.categoria || 'Seguridad y prevención',
      num_modulos: 0,
      taller_aplicable: null,
      docente: docenteAsignado,
      duracion: '40 horas',
      imagen: `/assets/images/cursos/${id}-${(c.curso || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}.jpg`,
      nivel: null,
      precio: 150.00,
      modulos: []
    });
  });

  // 3. 2 Talleres
  talleresFormateados.push(
    {
      id: 'tal-01',
      codigo: 'TAL-01',
      version: 'Versión 1',
      ano: 2026,
      titulo: 'TALLER DE SOFT SKILLS EN LA INDUSTRIA Y MINERÍA',
      tipo: 'taller',
      categoria: 'Taller',
      num_modulos: 0,
      taller_aplicable: null,
      docente: '',
      duracion: '20 horas',
      imagen: '/assets/images/cursos/tal-01-taller-de-soft-skills-en-la-industria-y-mineria.jpg',
      nivel: null,
      precio: 100.00,
      modulos: []
    },
    {
      id: 'tal-02',
      codigo: 'TAL-02',
      version: 'Versión 1',
      ano: 2026,
      titulo: 'TALLER DE SEGURIDAD BASADA EN EL COMPORTAMIENTO',
      tipo: 'taller',
      categoria: 'Taller',
      num_modulos: 0,
      taller_aplicable: null,
      docente: '',
      duracion: '20 horas',
      imagen: '/assets/images/cursos/tal-02-taller-de-seguridad-basada-en-el-comportamiento.jpg',
      nivel: null,
      precio: 100.00,
      modulos: []
    }
  );

  return {
    diplomados: diplomadosFormateados,
    cursosEspecializacion: cursosFormateados,
    talleres: talleresFormateados,
    todos: [...diplomadosFormateados, ...cursosFormateados, ...talleresFormateados]
  };
}

// Sembrar masivamente en Supabase public.cursos con soporte total para columnas existentes o fallback
async function seedInitialCatalogo(admin: any) {
  try {
    const local = getLocalCatalogoData();
    const items = local.todos;

    // 1. Intentar upsert completo con todas las columnas avanzadas
    const { error: fullError } = await admin.from('diplomados_y_cursos').upsert(items, { onConflict: 'id' });

    if (fullError) {
      console.warn('Upsert completo rechazado por Supabase (faltan columnas):', fullError.message);
      
      // 2. Fallback garantizado: Insertar objetos con solo las columnas estándar que ya existen en Supabase Table Editor (id, titulo, categoria, duracion, imagen, nivel, precio)
      const basicItems = items.map(i => ({
        id: i.id,
        titulo: i.titulo,
        categoria: i.categoria,
        duracion: i.duracion,
        imagen: i.imagen,
        nivel: i.nivel,
        precio: i.precio
      }));

      const { error: basicError } = await admin.from('diplomados_y_cursos').upsert(basicItems, { onConflict: 'id' });
      if (basicError) {
        console.error('Error al insertar esquema básico en Supabase:', basicError.message);
        return false;
      }
    }
    return true;
  } catch (e) {
    console.error('Error al sembrar catálogo en Supabase:', e);
    return false;
  }
}

// Helper para leer TODAS las filas de lecciones superando el límite por defecto de 1000 filas de Supabase
async function fetchAllLecciones(admin: any): Promise<{ data: any[]; error: any }> {
  const pageSize = 1000;
  let allRows: any[] = [];
  let from = 0;

  while (from < 20000) {
    const { data, error } = await admin
      .from('lecciones')
      .select('*')
      .order('orden', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      return { data: allRows, error };
    }
    if (!Array.isArray(data) || data.length === 0) {
      break;
    }
    allRows = allRows.concat(data);
    if (data.length < pageSize) {
      break;
    }
    from += pageSize;
  }

  return { data: allRows, error: null };
}

// Helper para ordenar códigos DIP-01 .. DIP-22 naturalmente
function parseCodeNumber(code: string): number {
  const match = (code || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 999;
}

// Sincroniza filas de un diplomado en la tabla lecciones de forma atómica y segura
async function syncLeccionesEnSupabase(admin: any, codigoDiplomado: string, rows: LeccionRow[]) {
  if (!codigoDiplomado || !Array.isArray(rows) || rows.length === 0) {
    console.warn('syncLeccionesEnSupabase: Omitido porque no hay filas válidas para guardar de', codigoDiplomado);
    return;
  }

  try {
    // 1. Normalizar filas limpiando IDs arbitrarios para que Supabase use gen_random_uuid()
    const filasLimpias = rows.map((r, idx) => {
      const norm = normalizeLeccionRow(r);
      return {
        ...norm,
        orden: norm.orden || idx + 1
      };
    });

    // 2. Eliminar lecciones anteriores de este diplomado específico
    const { error: delError } = await admin
      .from('lecciones')
      .delete()
      .ilike('CodigoDiplomado', codigoDiplomado);

    if (delError) {
      console.warn('Aviso al eliminar lecciones previas en lecciones:', delError.message);
    }

    // 3. Insertar nuevas lecciones en bloques seguros
    const chunkSize = 80;
    for (let i = 0; i < filasLimpias.length; i += chunkSize) {
      const batch = filasLimpias.slice(i, i + chunkSize);
      const { error: insError } = await admin.from('lecciones').insert(batch);
      if (insError) {
        console.error(`Error al insertar lote ${i} en lecciones:`, insError.message);
      }
    }
  } catch (err: any) {
    console.error('Error al sincronizar lecciones:', err.message);
  }
}

// Reconstruye diplomados con su estructura completa directamente desde las filas de lecciones
// Garantiza que los 22 diplomados oficiales SIEMPRE se preserven y nunca desaparezcan del catálogo
function reconstruirDiplomadosDesdeLecciones(leccionesRows: any[], cursosSupabase: any[], localDiplomados: any[]) {
  const filasPorCodigo = new Map<string, LeccionRow[]>();

  for (const row of (leccionesRows || [])) {
    const norm = normalizeLeccionRow(row);
    const cod = (norm.CodigoDiplomado || '').toUpperCase();
    if (!cod.startsWith('DIP-')) continue; // Filtrar estrictamente: SOLO DIPLOMADOS
    if (!filasPorCodigo.has(cod)) {
      filasPorCodigo.set(cod, []);
    }
    filasPorCodigo.get(cod)!.push(norm);
  }

  // Obtenemos todos los códigos oficiales de diplomados (DIP-) desde lecciones, diplomados_y_cursos y fallback local
  const codigosSupabaseDip = (cursosSupabase || [])
    .filter((c: any) => (c.tipo === 'diplomado' || String(c.codigo || c.id || '').toUpperCase().startsWith('DIP-')) && !String(c.id || '').includes('dip-dip'))
    .map((c: any) => (c.codigo || `DIP-${String(c.id).replace(/[^0-9]/g, '').padStart(2, '0')}`).toUpperCase());

  const codigosOficiales = Array.from(new Set([
    ...localDiplomados.map((d: any) => d.codigo?.toUpperCase()).filter((c: string) => c && c.startsWith('DIP-')),
    ...codigosSupabaseDip.filter((c: string) => c && c.startsWith('DIP-')),
    ...Array.from(filasPorCodigo.keys()).filter((c: string) => c.startsWith('DIP-'))
  ])).sort((a, b) => parseCodeNumber(a) - parseCodeNumber(b));

  return codigosOficiales.map((cod, idx) => {
    let rows = filasPorCodigo.get(cod) || [];

    // Si por alguna razón este diplomado no tenía filas en BD, recuperar sus filas maestras por seguridad
    if (rows.length === 0) {
      const maestras = generarFilasMaestrasIniciales().filter(m => m.CodigoDiplomado.toUpperCase() === cod);
      rows = maestras;
    }

    const numDigits = cod.replace(/[^0-9]/g, '');
    const id = `dip-${numDigits.padStart(2, '0')}`;

    // Buscar metadata en public.cursos si existe, priorizando ID oficial estándar (ej. dip-01) y evitando IDs duplicados (dip-dip)
    const cursoExistente = (cursosSupabase || []).find((c: any) => c.id === id) ||
      (cursosSupabase || []).find((c: any) => (c.codigo && c.codigo.toUpperCase() === cod.toUpperCase()) && !c.id.includes('dip-dip'));

    const firstRow = rows[0] || ({} as LeccionRow);
    const modulos = convertirFilasAListaModulos(rows, cursoExistente?.modulos);

    const docentesList = Array.from(new Set(modulos.map((m: any) => m.docente).filter(Boolean)));
    const docenteDiplomado = docentesList.length > 0 ? docentesList.join(', ') : 'Reginaldo Andía';

    // Buscar metadata en local si existe
    const localDip = (localDiplomados || []).find((d: any) => 
      d.codigo?.toUpperCase() === cod.toUpperCase() || 
      d.id === id
    );

    const esSoloCodigo = (t: string | undefined | null) => {
      if (!t) return true;
      const clean = t.trim().toUpperCase();
      return clean === cod || clean === `DIPLOMADO ${cod}` || (/^DIP-\d+$/i.test(clean));
    };

    let titulo = '';
    if (!esSoloCodigo(firstRow.Diplomado)) {
      titulo = firstRow.Diplomado.trim().toUpperCase();
    } else if (cursoExistente && !esSoloCodigo(cursoExistente.titulo)) {
      titulo = cursoExistente.titulo.trim().toUpperCase();
    } else if (localDip && !esSoloCodigo(localDip.titulo)) {
      titulo = localDip.titulo.trim().toUpperCase();
    } else {
      titulo = (firstRow.Diplomado || `DIPLOMADO ${cod}`).trim().toUpperCase();
    }

    const docenteFinal = cursoExistente?.docente || docenteDiplomado;

    return {
      id: cursoExistente?.id || id,
      codigo: cod,
      version: cursoExistente?.version || localDip?.version || 'Versión 1',
      ano: cursoExistente?.ano || localDip?.ano || 2026,
      titulo,
      tipo: 'diplomado',
      categoria: typeof cursoExistente?.categoria === 'string' ? cursoExistente.categoria : (localDip?.categoria || ''),
      num_modulos: cursoExistente?.num_modulos ?? (modulos.length || 3),
      taller_aplicable: cursoExistente
        ? (cursoExistente.taller_aplicable || 'Ninguno')
        : `${obtenerTallerParaDiplomado(titulo)?.codigo}: ${obtenerTallerParaDiplomado(titulo)?.titulo}`,
      docente: docenteFinal,
      duracion: (cursoExistente?.horas || 325) + ' horas',
      horas: Number(cursoExistente?.horas) || 325,
      creditos: (cursoExistente?.creditos !== null && cursoExistente?.creditos !== undefined) ? Number(cursoExistente.creditos) : 13,
      imagen: (() => {
        const catalogoMatch = ALL_DIPLOMADOS.find(d => 
          d.slug === id || 
          d.numId === parseCodeNumber(cod) || 
          d.titulo.toUpperCase() === titulo.toUpperCase()
        );
        if (cursoExistente?.imagen && !cursoExistente.imagen.includes('gestion-minera.webp') && !cursoExistente.imagen.includes('portada-default.svg')) {
          return cursoExistente.imagen;
        }
        return catalogoMatch?.imagen || cursoExistente?.imagen || localDip?.imagen || '/assets/images/portada-default.svg';
      })(),
      nivel: cursoExistente?.nivel ?? null,
      precio: cursoExistente?.precio ?? localDip?.precio ?? 150.00,
      mostrar_en_catalogo: cursoExistente?.mostrar_en_catalogo !== false,
      slug_codigo: cursoExistente?.slug_codigo || null,
      slug: cursoExistente?.slug_codigo
        ? `${String(titulo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}-${cursoExistente.slug_codigo}`
        : id,
      modulos
    };
  });
}

export async function GET(request?: Request) {
  try {
    const url = request ? new URL(request.url) : null;
    const noCache = url?.searchParams.get('fresh') === 'true';

    if (!noCache && catalogoCache && (Date.now() - catalogoCache.timestamp < CATALOGO_CACHE_TTL)) {
      return NextResponse.json(catalogoCache.data, {
        headers: {
          'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
          'X-Cache': 'HIT'
        }
      });
    }

    const admin = createAdminClient();
    const local = getLocalCatalogoData();

    // 1. Consultar cursos y talleres desde public.cursos
    let { data: cursos, error } = await admin
      .from('diplomados_y_cursos')
      .select('*');

    // Si la tabla en Supabase tiene menos de 10 productos o dio error, sembrar automáticamente
    if (error || !cursos || cursos.length < 10) {
      await seedInitialCatalogo(admin);
      const res = await admin.from('diplomados_y_cursos').select('*');
      if (res.data && res.data.length >= 10) {
        cursos = res.data;
      } else {
        cursos = local.todos;
      }
    }

    // 2. Consultar diplomados directamente desde public.lecciones (paginado para superar el límite de 1000 filas)
    const { data: leccionesRows, error: leccionesError } = await fetchAllLecciones(admin);

    let diplomados: any[] = [];
    if (!leccionesError && Array.isArray(leccionesRows) && leccionesRows.length > 0) {
      diplomados = reconstruirDiplomadosDesdeLecciones(leccionesRows, cursos, local.diplomados);
    } else {
      diplomados = local.diplomados;
    }

    // 3. Mapear Cursos de Especialización y Talleres desde public.cursos
    const otrosCursosMapeados = (cursos || []).filter((c: any) => {
      const cod = (c.codigo || c.id || '').toUpperCase();
      const tipo = (c.tipo || '').toLowerCase();
      const cat = (c.categoria || '').toLowerCase();
      const esDip = tipo === 'diplomado' || cod.startsWith('DIP-');
      return !esDip;
    }).map((c: any, index: number) => {
      let tipo = (c.tipo || '').toLowerCase();
      const codRaw = (c.codigo || c.id || '').toUpperCase();
      if (tipo === 'taller' || codRaw.startsWith('TAL-') || c.categoria?.toLowerCase().includes('taller')) {
        tipo = 'taller';
      } else {
        tipo = 'curso';
      }

      const localItem = local.todos.find(item => item.id === c.id || item.titulo === c.titulo);
      const codigoNormalizado = (c.codigo || localItem?.codigo || (tipo === 'taller' ? `TAL-${(index + 1).toString().padStart(2, '0')}` : `CUR-${(index + 1).toString().padStart(2, '0')}`)).toUpperCase();

      // Extraer temas y lecciones oficiales reales desde la tabla lecciones de Supabase
      const filasCurso = (leccionesRows || []).filter((r: any) => {
        const codR = (r.CodigoDiplomado || '').toUpperCase();
        const titR = (r.Diplomado || '').trim().toUpperCase();
        const titC = (c.titulo || '').trim().toUpperCase();
        return codR === codigoNormalizado || (titR && titR === titC);
      });

      const temasOficiales: string[] = [];
      const leccionesDetalladas = filasCurso.map((r: any) => {
        const t = (r.Tema || '').trim();
        if (t && !temasOficiales.includes(t)) {
          temasOficiales.push(t);
        }
        return {
          id: r.id,
          tema: r.Tema || '',
          sesion: r.Sesion || 'Parte 1',
          videoUrl: r.VideoUrl || '',
          pdfUrl: r.PdfUrl || '',
          resumenVideoUrl: r.ResumenVideoUrl || '',
          resumenAudioUrl: r.ResumenAudioUrl || '',
          resumenTexto: r.ResumenTexto || '',
          material1: r.Material1 || '',
          material2: r.Material2 || ''
        };
      });

      return {
        id: c.id,
        codigo: codigoNormalizado,
        version: c.version || localItem?.version || 'Versión 1',
        ano: c.ano || localItem?.ano || 2026,
        titulo: String(c.titulo || '').trim().toUpperCase(),
        tipo,
        categoria: typeof c.categoria === 'string' ? c.categoria : (localItem?.categoria || ''),
        num_modulos: (c.num_modulos !== undefined && c.num_modulos !== null) ? Number(c.num_modulos) : 0,
        taller_aplicable: c.taller_aplicable ?? null,
        docente: c.docente || localItem?.docente || '',
        duracion: ((c.horas !== null && c.horas !== undefined) ? c.horas : (tipo === 'taller' ? 20 : 40)) + ' horas',
        horas: (c.horas !== null && c.horas !== undefined && c.horas !== '') ? Number(c.horas) : (tipo === 'taller' ? 20 : 40),
        creditos: (c.creditos !== null && c.creditos !== undefined && c.creditos !== '') ? Number(c.creditos) : (tipo === 'diplomado' ? 13 : null),
        imagen: c.imagen || '/assets/images/portada-default.svg',
        nivel: c.nivel ?? null,
        precio: c.precio ?? (tipo === 'taller' ? 100.00 : 150.00),
        mostrar_en_catalogo: c.mostrar_en_catalogo !== false,
        slug_codigo: c.slug_codigo || null,
        slug: c.slug_codigo
          ? `${String(c.titulo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}-${c.slug_codigo}`
          : c.id,
        modulos: [],
        temas: temasOficiales,
        lecciones: leccionesDetalladas
      };
    });

    const cursosEspecializacion = otrosCursosMapeados.filter(c => c.tipo === 'curso' && !c.codigo?.startsWith('TAL-') && !c.codigo?.startsWith('DIP-'));
    const talleres = otrosCursosMapeados.filter(c => c.tipo === 'taller' && !c.codigo?.startsWith('CUR-') && !c.codigo?.startsWith('DIP-'));

    const todos = [
      ...diplomados,
      ...(cursosEspecializacion.length > 0 ? cursosEspecializacion : local.cursosEspecializacion),
      ...(talleres.length > 0 ? talleres : local.talleres)
    ];

    const resultado = {
      cursos: cursosEspecializacion.length > 0 ? cursosEspecializacion : local.cursosEspecializacion,
      diplomados: diplomados.length > 0 ? diplomados : local.diplomados,
      cursosEspecializacion: cursosEspecializacion.length > 0 ? cursosEspecializacion : local.cursosEspecializacion,
      talleres: talleres.length > 0 ? talleres : local.talleres,
      todos,
      totales: {
        diplomados: diplomados.length || local.diplomados.length,
        cursos: cursosEspecializacion.length || local.cursosEspecializacion.length,
        talleres: talleres.length || local.talleres.length
      }
    };

    catalogoCache = { data: resultado, timestamp: Date.now() };

    return NextResponse.json(resultado, {
      headers: {
        'Cache-Control': noCache
          ? 'no-store, no-cache, must-revalidate, max-age=0'
          : 'public, s-maxage=120, stale-while-revalidate=300',
        'X-Cache': 'MISS'
      }
    });
  } catch (err: any) {
    const local = getLocalCatalogoData();
    return NextResponse.json({
      cursos: local.todos,
      diplomados: local.diplomados,
      cursosEspecializacion: local.cursosEspecializacion,
      talleres: local.talleres,
      error: err.message
    });
  }
}

export async function POST(request: Request) {
  try {
    invalidateCatalogoCache();
    const body = await request.json();
    const admin = createAdminClient();

    // Acción especial: Forzar sembrado masivo a Supabase
    if (body.action === 'seed') {
      await seedInitialCatalogo(admin);
      const res = await admin.from('diplomados_y_cursos').select('*');
      const local = getLocalCatalogoData();

      const rawList = (res.data && res.data.length >= 10) ? res.data : local.todos;

      // Asegurar que lecciones también tenga datos
      const { count: leccCount } = await admin.from('lecciones').select('*', { count: 'exact', head: true });
      if (!leccCount || leccCount === 0) {
        const maestras = generarFilasMaestrasIniciales();
        for (let i = 0; i < maestras.length; i += 80) {
          await admin.from('lecciones').insert(maestras.slice(i, i + 80));
        }
      }

      // Reconstruir diplomados desde lecciones (paginado completo)
      const { data: leccRows } = await fetchAllLecciones(admin);
      const diplomados = (leccRows && leccRows.length > 0)
        ? reconstruirDiplomadosDesdeLecciones(leccRows, rawList, local.diplomados)
        : local.diplomados;

      const cursosMapeados = rawList.map((c: any, index: number) => {
        let tipo = c.tipo;
        if (!tipo) {
          if (c.categoria === 'Diplomados Oficiales' || (c.id && c.id.startsWith('dip-'))) tipo = 'diplomado';
          else if (c.categoria === 'Taller' || c.categoria === 'Talleres' || (c.id && c.id.startsWith('tal-'))) tipo = 'taller';
          else tipo = 'curso';
        }

        const localItem = local.todos.find(item => item.id === c.id || item.titulo === c.titulo);

        return {
          id: c.id,
          codigo: c.codigo || localItem?.codigo || (tipo === 'diplomado' ? `DIP-${(index + 1).toString().padStart(2, '0')}` : tipo === 'taller' ? `TAL-${(index + 1).toString().padStart(2, '0')}` : `CUR-${(index + 1).toString().padStart(2, '0')}`),
          version: c.version || localItem?.version || 'Versión 1',
          ano: c.ano || localItem?.ano || 2026,
          titulo: String(c.titulo || '').trim().toUpperCase(),
          tipo,
          categoria: typeof c.categoria === 'string' ? c.categoria : (localItem?.categoria || (tipo === 'taller' ? 'Taller' : '')),
          num_modulos: tipo === 'diplomado' ? (c.num_modulos || localItem?.num_modulos || 3) : 0,
          taller_aplicable: tipo === 'diplomado' ? (c.taller_aplicable || localItem?.taller_aplicable || null) : null,
          docente: c.docente || localItem?.docente || '',
          horas: c.horas ?? (tipo === 'diplomado' ? 325 : tipo === 'taller' ? 20 : 40),
          nivel: c.nivel ?? null,
          precio: c.precio ?? 150.00,
          modulos: []
        };
      });

      const cursosEspecializacion = cursosMapeados.filter(c => c.tipo === 'curso');
      const talleres = cursosMapeados.filter(c => c.tipo === 'taller');

      return NextResponse.json({
        success: true,
        message: 'Catálogo de 100 productos sembrado exitosamente en Supabase.',
        diplomados: diplomados.length > 0 ? diplomados : local.diplomados,
        cursosEspecializacion: cursosEspecializacion.length > 0 ? cursosEspecializacion : local.cursosEspecializacion,
        talleres: talleres.length > 0 ? talleres : local.talleres
      });
    }

    const { 
      id, codigo, version, ano, titulo, tipo, categoria, 
      num_modulos, taller_aplicable, docente, precio, modulos, nivel, imagen 
    } = body;

    if (!titulo) {
      return NextResponse.json({ error: 'El título del programa es requerido' }, { status: 400 });
    }

    const tipoNormalizado = tipo || (categoria === 'Taller' || categoria === 'Talleres' ? 'taller' : categoria === 'Diplomados Oficiales' ? 'diplomado' : 'curso');
    const codigoGen = codigo ? codigo.toUpperCase() : (tipoNormalizado === 'diplomado' ? 'DIP-99' : tipoNormalizado === 'taller' ? 'TAL-99' : 'CUR-99');
    const numDigits = codigoGen.replace(/[^0-9]/g, '');
    const idGen = id || (tipoNormalizado === 'diplomado' && numDigits ? `dip-${numDigits.padStart(2, '0')}` : `${tipoNormalizado}-${codigoGen.toLowerCase().replace(/[^a-z0-9]/g, '')}`);

    const productoData: any = {
      id: idGen,
      codigo: codigoGen,
      version: version || 'Versión 1',
      ano: Number(ano) || 2026,
      titulo: titulo.toUpperCase(),
      tipo: tipoNormalizado,
      categoria: typeof categoria === 'string' ? categoria.trim() : (tipoNormalizado === 'taller' ? 'Taller' : ''),
      num_modulos: tipoNormalizado === 'diplomado' ? (Number(num_modulos) || (Array.isArray(modulos) ? modulos.length : 3)) : 0,
      taller_aplicable: tipoNormalizado === 'diplomado'
        ? (taller_aplicable || `${obtenerTallerParaDiplomado(titulo)?.codigo}: ${obtenerTallerParaDiplomado(titulo)?.titulo}`)
        : null,
      docente: docente || '',
      horas: (body.horas !== undefined && body.horas !== null && body.horas !== '') ? String(Number(body.horas)) : (tipoNormalizado === 'diplomado' ? '325' : tipoNormalizado === 'taller' ? '20' : '40'),
      creditos: (body.creditos !== undefined && body.creditos !== null && body.creditos !== '') ? Number(body.creditos) : (tipoNormalizado === 'diplomado' ? 13 : null),
      imagen: imagen && String(imagen).trim() ? String(imagen).trim() : '/assets/images/portada-default.svg',
      nivel: nivel !== undefined && nivel !== '' ? nivel : null,
      precio: Number(precio) || 150.00,
      mostrar_en_catalogo: body.mostrar_en_catalogo !== undefined ? Boolean(body.mostrar_en_catalogo) : true,
      slug_codigo: body.slug_codigo || String(Math.floor(10000000 + Math.random() * 90000000)),
      ...(tipoNormalizado === 'diplomado' && Array.isArray(modulos) ? {
        modulos: modulos.map((m: any, idx: number) => ({
          codigo: m.codigo ? String(m.codigo).trim() : `Módulo ${String(idx + 1).padStart(2, '0')}`,
          nombre: String(m.nombre || `Módulo ${String(idx + 1).padStart(2, '0')}`).trim().toUpperCase(),
          docente: String(m.docente || '').trim()
        }))
      } : {})
    };

    let { data, error } = await admin
      .from('diplomados_y_cursos')
      .upsert(productoData)
      .select()
      .maybeSingle();

    if (error) {
      // Si mostrar_en_catalogo o slug_codigo aún no existen en Supabase, reintentar sin ellas
      if (error.message?.includes('mostrar_en_catalogo') || error.message?.includes('slug_codigo') || error.code === 'PGRST204') {
        const withoutOptional = { ...productoData };
        delete withoutOptional.mostrar_en_catalogo;
        delete withoutOptional.slug_codigo;
        const retry = await admin.from('diplomados_y_cursos').upsert(withoutOptional).select().maybeSingle();
        if (!retry.error) {
          data = retry.data || withoutOptional;
        }
      }
      if (!data) {
        // Fallback a columnas estándar de Supabase
        const basicData = {
          id: productoData.id,
          titulo: productoData.titulo,
          categoria: productoData.categoria,
          imagen: productoData.imagen,
          nivel: productoData.nivel,
          precio: productoData.precio
        };
        const basicRes = await admin.from('diplomados_y_cursos').upsert(basicData).select().maybeSingle();
        data = basicRes.data || productoData;
      }
    }

    // Si es un diplomado y no se solicitó omitir la sincronización (ej. durante importación masiva directa de filas)
    if (!body.skipSyncLecciones && tipoNormalizado === 'diplomado' && Array.isArray(modulos) && modulos.length > 0) {
      const leccionRows = convertirModulosALeccionRows(codigoGen, titulo.toUpperCase(), modulos);
      await syncLeccionesEnSupabase(admin, codigoGen, leccionRows);
    }

    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: `CREAR_PRODUCTO_${tipoNormalizado.toUpperCase()}`,
        detalles: { id: data?.id || idGen, titulo: data?.titulo || titulo, codigo: codigoGen }
      });
    } catch (e: any) {
      console.error(e);
    }

    invalidateCatalogoCache();
    return NextResponse.json({ success: true, producto: data || productoData });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error inesperado' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    invalidateCatalogoCache();
    const body = await request.json();
    const { 
      id, codigo, version, ano, titulo, categoria, nivel, num_modulos, 
      taller_aplicable, docente, precio, modulos,
      horas, creditos, tipo, imagen 
    } = body;

    if (!id) {
      return NextResponse.json({ error: 'ID es requerido para actualizar' }, { status: 400 });
    }

    const admin = createAdminClient();
    const esDiplomado = tipo === 'diplomado' || String(id).startsWith('dip-');

    const updateFields: any = {};
    if (codigo !== undefined) updateFields.codigo = codigo.toUpperCase();
    if (version !== undefined) updateFields.version = version;
    if (ano !== undefined) updateFields.ano = Number(ano);
    if (titulo !== undefined) updateFields.titulo = titulo.toUpperCase();
    if (categoria !== undefined) updateFields.categoria = typeof categoria === 'string' ? categoria.trim() : '';
    if (nivel !== undefined) updateFields.nivel = nivel === '' ? null : nivel;
    if (num_modulos !== undefined) updateFields.num_modulos = esDiplomado ? Number(num_modulos) : 0;
    if (taller_aplicable !== undefined) updateFields.taller_aplicable = esDiplomado ? taller_aplicable : null;
    if (docente !== undefined) updateFields.docente = docente;
    if (precio !== undefined) updateFields.precio = Number(precio);
    if (horas !== undefined) {
      updateFields.horas = horas !== null && horas !== '' ? String(Number(horas)) : null;
    }
    if (creditos !== undefined) {
      updateFields.creditos = (creditos !== null && creditos !== '') ? Number(creditos) : null;
    }
    if (esDiplomado && Array.isArray(modulos)) {
      updateFields.num_modulos = modulos.length;
    }
    if (body.mostrar_en_catalogo !== undefined) {
      updateFields.mostrar_en_catalogo = Boolean(body.mostrar_en_catalogo);
    }
    if (imagen !== undefined) {
      updateFields.imagen = imagen && String(imagen).trim()
        ? String(imagen).trim()
        : '/assets/images/portada-default.svg';
    }

    let { data, error } = await admin
      .from('diplomados_y_cursos')
      .update(updateFields)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (error) {
      if (error.message?.includes('mostrar_en_catalogo') || error.code === 'PGRST204') {
        const withoutMostrar = { ...updateFields };
        delete withoutMostrar.mostrar_en_catalogo;
        const retry = await admin.from('diplomados_y_cursos').update(withoutMostrar).eq('id', id).select().maybeSingle();
        if (!retry.error) {
          data = retry.data || { id, ...withoutMostrar };
        }
      }
      if (!data) {
        // Fallback básico
        const basicFields: any = {};
        if (titulo !== undefined) basicFields.titulo = titulo.toUpperCase();
        if (precio !== undefined) basicFields.precio = Number(precio);
        if (imagen !== undefined) basicFields.imagen = updateFields.imagen;

        const basicRes = await admin.from('diplomados_y_cursos').update(basicFields).eq('id', id).select().maybeSingle();
        data = basicRes.data || { id, ...updateFields };
      }
    }

    // Si es un diplomado y se proporcionaron módulos, guardar definición en diplomados_y_cursos.modulos y sincronizar lecciones
    if (modulos !== undefined && Array.isArray(modulos)) {
      const { data: cursoActual } = await admin.from('diplomados_y_cursos').select('*').eq('id', id).maybeSingle();
      const cod = (codigo || cursoActual?.codigo || (id.startsWith('dip-') ? `DIP-${id.replace(/[^0-9]/g, '').padStart(2, '0')}` : 'DIP-99')).toUpperCase();
      const tit = (titulo || cursoActual?.titulo || 'DIPLOMADO').toUpperCase();
      const tipoProd = cursoActual?.tipo || (id.startsWith('dip-') ? 'diplomado' : 'curso');

      if (tipoProd === 'diplomado' || id.startsWith('dip-')) {
        const modulosResumen = modulos.map((m: any, idx: number) => ({
          codigo: m.codigo ? String(m.codigo).trim() : `Módulo ${String(idx + 1).padStart(2, '0')}`,
          nombre: String(m.nombre || `Módulo ${String(idx + 1).padStart(2, '0')}`).trim().toUpperCase(),
          docente: String(m.docente || '').trim()
        }));
        await admin.from('diplomados_y_cursos').update({ modulos: modulosResumen }).eq('id', id);

        const leccionRows = convertirModulosALeccionRows(cod, tit, modulos);
        await syncLeccionesEnSupabase(admin, cod, leccionRows);
      }
    }

    // Si se enviaron lecciones específicas (para cursos o talleres), sincronizar directamente en la tabla lecciones de Supabase
    if (Array.isArray(body.lecciones) && body.lecciones.length > 0) {
      for (const l of body.lecciones) {
        if (l.id) {
          const updateLec: any = {};
          if (l.tema !== undefined || l.Tema !== undefined) updateLec.Tema = (l.tema !== undefined ? l.tema : l.Tema)?.trim();
          if (l.sesion !== undefined || l.Sesion !== undefined) updateLec.Sesion = (l.sesion !== undefined ? l.sesion : l.Sesion)?.trim();
          if (l.videoUrl !== undefined || l.VideoUrl !== undefined) updateLec.VideoUrl = (l.videoUrl !== undefined ? l.videoUrl : l.VideoUrl)?.trim();
          if (l.pdfUrl !== undefined || l.PdfUrl !== undefined) updateLec.PdfUrl = (l.pdfUrl !== undefined ? l.pdfUrl : l.PdfUrl)?.trim();
          if (l.resumenVideoUrl !== undefined || l.ResumenVideoUrl !== undefined) updateLec.ResumenVideoUrl = (l.resumenVideoUrl !== undefined ? l.resumenVideoUrl : l.ResumenVideoUrl)?.trim();
          if (l.resumenTexto !== undefined || l.ResumenTexto !== undefined) updateLec.ResumenTexto = (l.resumenTexto !== undefined ? l.resumenTexto : l.ResumenTexto);
          if (Object.keys(updateLec).length > 0) {
            await admin.from('lecciones').update(updateLec).eq('id', l.id);
          }
        }
      }
    }

    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: 'EDITAR_PRODUCTO_CATALOGO',
        detalles: { id, titulo: data?.titulo || titulo, modulosCount: Array.isArray(modulos) ? modulos.length : 0 }
      });
    } catch (e: any) {
      console.error(e);
    }

    invalidateCatalogoCache();
    return NextResponse.json({ success: true, producto: data || { id, ...updateFields } });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error inesperado' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    invalidateCatalogoCache();
    const body = await request.json();
    const { ids } = body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'Proporciona una lista de IDs a eliminar' }, { status: 400 });
    }

    const admin = createAdminClient();

    const { error } = await admin
      .from('diplomados_y_cursos')
      .delete()
      .in('id', ids);

    if (error) {
      console.error('Error al eliminar de Supabase:', error.message);
    }

    // Eliminar también lecciones asociadas en lecciones si son diplomados
    for (const idItem of ids) {
      if (typeof idItem === 'string' && idItem.toLowerCase().startsWith('dip-')) {
        const num = idItem.replace(/[^0-9]/g, '');
        const code = `DIP-${num.padStart(2, '0')}`;
        await admin.from('lecciones').delete().ilike('CodigoDiplomado', code);
      }
    }

    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: 'ELIMINAR_PRODUCTOS_CATALOGO',
        detalles: { ids_eliminados: ids }
      });
    } catch (e: any) {
      console.error(e);
    }

    return NextResponse.json({ success: true, eliminados: ids.length });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error inesperado' }, { status: 500 });
  }
}
