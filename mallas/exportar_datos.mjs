import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const ROOT = process.cwd();
const envContent = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
const env = {};
envContent.split(/\r?\n/).forEach(line => {
  const m = line.match(/^\s*([\w_]+)\s*=\s*(.*)?\s*$/);
  if (m) env[m[1]] = (m[2] || '').trim().replace(/^['"]|['"]$/g, '');
});

const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

function normalizeModKey(str) {
  const m = String(str || '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

function toUpperClean(str) {
  return String(str || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function formatTallerSinCodigo(str) {
  if (!str) return '';
  return toUpperClean(String(str).replace(/^[A-Z]{2,5}-\d+\s*[:\-–]\s*/i, ''));
}

async function main() {
  const { data: dips, error: dipErr } = await sb
    .from('diplomados_y_cursos')
    .select('codigo, titulo, imagen, horas, creditos, taller_aplicable, modulos')
    .ilike('codigo', 'DIP-%')
    .order('codigo', { ascending: true });

  if (dipErr) {
    console.error('Error leyendo diplomados:', dipErr.message);
    process.exit(1);
  }

  const { data: lecciones, error: lecErr } = await sb
    .from('lecciones')
    .select('id, CodigoDiplomado, Modulo, Tema, orden')
    .ilike('CodigoDiplomado', 'DIP-%')
    .order('orden', { ascending: true })
    .order('id', { ascending: true });

  if (lecErr) {
    console.error('Error leyendo lecciones:', lecErr.message);
    process.exit(1);
  }

  const resultado = dips.map(dip => {
    const dipLecs = (lecciones || []).filter(l => l.CodigoDiplomado === dip.codigo);
    const modulosMeta = Array.isArray(dip.modulos) ? dip.modulos : [];
    const modulos = [];
    const modByNum = new Map();

    for (const mod of modulosMeta) {
      const num = normalizeModKey(mod.codigo);
      const obj = {
        etiqueta: toUpperClean(mod.codigo),
        nombre: toUpperClean(mod.nombre),
        temas: [],
        _set: new Set(),
        totalClases: 0
      };
      modulos.push(obj);
      modByNum.set(num, obj);
    }

    for (const lec of dipLecs) {
      const num = normalizeModKey(lec.Modulo);
      let modObj = modByNum.get(num);
      if (!modObj) {
        modObj = {
          etiqueta: `MÓDULO ${String(num).padStart(2, '0')}`,
          nombre: toUpperClean(lec.Modulo),
          temas: [],
          _set: new Set(),
          totalClases: 0
        };
        modulos.push(modObj);
        modByNum.set(num, modObj);
      }

      modObj.totalClases += 1;
      const temaUpper = toUpperClean(lec.Tema || '');
      if (temaUpper && !modObj._set.has(temaUpper)) {
        modObj._set.add(temaUpper);
        modObj.temas.push(temaUpper);
      }
    }

    const modulosLimpios = modulos.map(({ _set, ...rest }) => rest);
    const totalTemas = modulosLimpios.reduce((acc, m) => acc + m.temas.length, 0);

    return {
      codigo: dip.codigo,
      titulo: toUpperClean(dip.titulo),
      imagen: dip.imagen ? `../public${dip.imagen}` : '../public/assets/images/portada-default.svg',
      horas: String(dip.horas || '325').replace(/\D+/g, '') || '325',
      creditos: dip.creditos ?? 13,
      taller: formatTallerSinCodigo(dip.taller_aplicable),
      totalTemas,
      totalClases: dipLecs.length,
      modulos: modulosLimpios
    };
  });

  const outDir = path.join(ROOT, 'mallas', 'data');
  fs.mkdirSync(outDir, { recursive: true });
  const jsPath = path.join(outDir, 'diplomados.js');
  fs.writeFileSync(
    jsPath,
    `window.DIPLOMADOS_MALLAS = ${JSON.stringify(resultado, null, 2)};\n`,
    'utf8'
  );
  console.log(`✅ Exportados ${resultado.length} diplomados a ${jsPath}`);
}

main();
