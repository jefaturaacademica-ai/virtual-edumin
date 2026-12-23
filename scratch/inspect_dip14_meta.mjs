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

const { data: dips, error } = await sb
  .from('diplomados_y_cursos')
  .select('*')
  .ilike('codigo', 'DIP-%')
  .order('codigo');

if (error) console.log('err:', error.message);
else {
  console.log('ALL DIP LOGISTICA:');
  for (const d of dips) {
    if (/logist|almac/i.test(JSON.stringify(d))) {
      console.log(JSON.stringify(d, null, 2));
    }
  }
  const dip14 = dips.find(d => d.codigo === 'DIP-14');
  if (dip14) fs.writeFileSync('scratch/dip14_meta.json', JSON.stringify(dip14, null, 2));
}

const raw = JSON.parse(fs.readFileSync('scratch/dip14_raw.json', 'utf8'));
console.log('\nSAMPLE ResumenTexto (lesson 0):');
console.log(raw[0]?.ResumenTexto?.slice(0, 600));
console.log('\nALL ResumenTexto lengths:');
raw.forEach((l, i) => {
  console.log(`${i + 1}. ${l.Modulo} | ${l.Tema} | ${l.Sesion} | len=${(l.ResumenTexto || '').length}`);
});
