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

const { data: dips } = await sb.from('diplomados_y_cursos').select('codigo, titulo, num_modulos, modulos, imagen').ilike('codigo', 'DIP-%').order('codigo');
const { data: lecs } = await sb.from('lecciones').select('CodigoDiplomado, Modulo, Tema, Sesion').ilike('CodigoDiplomado', 'DIP-%');

const stats = dips.map(d => {
  const dLecs = (lecs || []).filter(l => l.CodigoDiplomado === d.codigo);
  const byMod = new Map();
  for (const l of dLecs) {
    const k = l.Modulo || 'SIN';
    if (!byMod.has(k)) byMod.set(k, { temas: new Set(), clases: 0 });
    byMod.get(k).temas.add(l.Tema || 'SIN');
    byMod.get(k).clases += 1;
  }
  const modCounts = [...byMod.entries()].map(([m, v]) => `${m}:${v.temas.size}t/${v.clases}c`);
  const maxTemasEnMod = Math.max(0, ...[...byMod.values()].map(v => v.temas.size));
  return {
    codigo: d.codigo,
    titulo: d.titulo.slice(0, 42),
    mods: byMod.size || d.num_modulos,
    totalTemas: [...byMod.values()].reduce((a, b) => a + b.temas.size, 0),
    totalClases: dLecs.length,
    maxTemasEnMod,
    detalle: modCounts.join(', ')
  };
});

stats.sort((a, b) => b.maxTemasEnMod - a.maxTemasEnMod || b.totalTemas - a.totalTemas);
console.table(stats);
