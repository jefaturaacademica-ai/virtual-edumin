import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const envContent = fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8');
const env = {};
envContent.split(/\r?\n/).forEach(line => {
  const m = line.match(/^\s*([\w_]+)\s*=\s*(.*)?\s*$/);
  if (m) env[m[1]] = (m[2] || '').trim().replace(/^['"]|['"]$/g, '');
});
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Check candidate tables for DIP-14
for (const table of ['diplomados', 'catalogo', 'cursos', 'programas']) {
  const { data, error } = await sb.from(table).select('*').limit(3);
  if (!error) {
    console.log(`TABLE ${table}: keys =`, data[0] ? Object.keys(data[0]) : 'empty');
    if (data[0]) {
      const { data: match } = await sb.from(table).select('*').ilike(
        Object.keys(data[0]).find(k => /nombre|titulo|title/i.test(k)) || 'id',
        '%almac%'
      );
      if (match && match.length > 0) {
        console.log(`MATCH in ${table}:`, JSON.stringify(match, null, 2));
      }
    }
  }
}

const { data: lecs, error: lecErr } = await sb
  .from('lecciones')
  .select('*')
  .eq('CodigoDiplomado', 'DIP-14')
  .order('orden', { ascending: true })
  .order('id', { ascending: true });

if (lecErr) console.log('lecciones err:', lecErr.message);
else {
  console.log(`\nLECCIONES DIP-14 (${lecs.length}):`);
  console.log('Keys:', lecs[0] ? Object.keys(lecs[0]) : 'none');
  for (const l of lecs) {
    console.log({
      id: l.id,
      orden: l.orden,
      Modulo: l.Modulo,
      Tema: l.Tema,
      Sesion: l.Sesion,
      Duracion: l.Duracion,
      hasResumen: Boolean(l.Resumen || l.resumen || l.ResumenClase),
    });
  }
  fs.writeFileSync('scratch/dip14_raw.json', JSON.stringify(lecs, null, 2));
}
