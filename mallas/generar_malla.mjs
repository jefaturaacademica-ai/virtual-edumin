import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

// --- Configuración y carga de entorno ---
const ROOT = process.cwd();
const envContent = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
const env = {};
envContent.split(/\r?\n/).forEach(line => {
  const m = line.match(/^\s*([\w_]+)\s*=\s*(.*)?\s*$/);
  if (m) env[m[1]] = (m[2] || '').trim().replace(/^['"]|['"]$/g, '');
});

const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const codigo = (process.argv[2] || 'DIP-13').toUpperCase();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeModKey(str) {
  const m = String(str || '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

function toUpperClean(str) {
  return String(str || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

// Evita que la conjunción "Y" se separe de la palabra anterior en saltos de línea
function keepConjunctionYWithPrev(escapedText) {
  return escapedText.replace(/(\S+)\s+(Y)(?=\s|$)/gi, '$1&nbsp;$2');
}

// Quitar código del taller (ej. "TAL-01: TALLER DE..." -> "TALLER DE...")
function formatTallerSinCodigo(str) {
  if (!str) return '';
  return toUpperClean(String(str).replace(/^[A-Z]{2,5}-\d+\s*[:\-–]\s*/i, ''));
}

// --- Consulta a Supabase ---
async function main() {
  const { data: dip, error: dipErr } = await sb
    .from('diplomados_y_cursos')
    .select('*')
    .eq('codigo', codigo)
    .single();

  if (dipErr || !dip) {
    console.error(`No se encontró ${codigo} en diplomados_y_cursos:`, dipErr?.message);
    process.exit(1);
  }

  const { data: lecciones, error: lecErr } = await sb
    .from('lecciones')
    .select('id, Modulo, Tema, orden')
    .eq('CodigoDiplomado', codigo)
    .order('orden', { ascending: true })
    .order('id', { ascending: true });

  if (lecErr) {
    console.error(`Error leyendo lecciones de ${codigo}:`, lecErr.message);
    process.exit(1);
  }

  // Agrupar módulos, títulos únicos de temas y conteo total de clases (partes)
  const modulosMeta = Array.isArray(dip.modulos) ? dip.modulos : [];
  const modulosAgrupados = [];
  const modByNum = new Map();

  for (const mod of modulosMeta) {
    const num = normalizeModKey(mod.codigo);
    const obj = {
      num,
      etiqueta: toUpperClean(mod.codigo),
      nombre: toUpperClean(mod.nombre),
      temas: [],
      temaSet: new Set(),
      totalClases: 0
    };
    modulosAgrupados.push(obj);
    modByNum.set(num, obj);
  }

  for (const lec of lecciones) {
    const num = normalizeModKey(lec.Modulo);
    let modObj = modByNum.get(num);
    if (!modObj) {
      modObj = {
        num,
        etiqueta: `MÓDULO ${String(num).padStart(2, '0')}`,
        nombre: toUpperClean(lec.Modulo),
        temas: [],
        temaSet: new Set(),
        totalClases: 0
      };
      modulosAgrupados.push(modObj);
      modByNum.set(num, modObj);
    }

    modObj.totalClases += 1;
    const temaUpper = toUpperClean(lec.Tema || '');
    if (temaUpper && !modObj.temaSet.has(temaUpper)) {
      modObj.temaSet.add(temaUpper);
      modObj.temas.push(temaUpper);
    }
  }

  const totalTemas = modulosAgrupados.reduce((acc, m) => acc + m.temas.length, 0);
  const totalClases = lecciones.length;
  const tituloMayus = toUpperClean(dip.titulo);
  const tituloHtml = keepConjunctionYWithPrev(escapeHtml(tituloMayus));
  const taller = formatTallerSinCodigo(dip.taller_aplicable);
  const horas = String(dip.horas || '325').replace(/\D+/g, '') || '325';
  const creditos = dip.creditos ?? 13;

  const logoNegroRel = '../assets/logo-edumin-negro.png';
  const portadaRel = dip.imagen ? `../../public${dip.imagen}` : '../../public/assets/images/portada-default.svg';

  // Paginación limpia para hojas A4 (2 módulos en pág 1 cuando hay taller + resumen, y el resto en bloques de 3 por hoja)
  const paginasModulos = [];
  if (modulosAgrupados.length <= 2) {
    paginasModulos.push(modulosAgrupados);
  } else {
    paginasModulos.push(modulosAgrupados.slice(0, 2));
    for (let i = 2; i < modulosAgrupados.length; i += 3) {
      paginasModulos.push(modulosAgrupados.slice(i, i + 3));
    }
  }
  const totalPaginas = paginasModulos.length;

  // Filas de RESUMEN DE MÓDULOS (sin enlaces ni flechas, contador en 2 filas sin "y")
  const filasTablaResumen = modulosAgrupados
    .map(m => `
      <div class="resumen-row">
        <div class="resumen-left">
          <span class="mod-pill">${escapeHtml(m.etiqueta)}</span>
          <span class="mod-nombre">${escapeHtml(m.nombre)}</span>
        </div>
        <div class="mod-stats tabular-nums">
          <span>${m.temas.length} ${m.temas.length === 1 ? 'tema' : 'temas'}</span>
          <span class="stat-sub">${m.totalClases} ${m.totalClases === 1 ? 'clase' : 'clases'}</span>
        </div>
      </div>
    `)
    .join('');

  // Renderizado de tarjeta de módulo
  const renderModuloCard = (m) => `
    <article class="module-card">
      <div class="module-header">
        <div class="mh-left">
          <span class="mh-badge">${escapeHtml(m.etiqueta)}</span>
          <h3 class="mh-title">${escapeHtml(m.nombre)}</h3>
        </div>
        <div class="mh-count tabular-nums">
          <span>${m.temas.length} ${m.temas.length === 1 ? 'tema' : 'temas'}</span>
          <span class="mh-count-sub">${m.totalClases} ${m.totalClases === 1 ? 'clase' : 'clases'}</span>
        </div>
      </div>
      <ul class="temas-ul">
        ${m.temas.map(t => `<li class="tema-item">${escapeHtml(t)}</li>`).join('')}
      </ul>
    </article>
  `;

  // Tarjeta de taller incluido dentro del grid 2x2 (ancho completo, sin código)
  const tallerKpiHtml = taller
    ? `
      <div class="kpi-card kpi-card-full">
        <div class="kpi-label">Taller incluido</div>
        <div class="kpi-value-taller">${escapeHtml(taller)}</div>
      </div>
    `
    : '';

  // Encabezado idéntico en todas las páginas (mismo estilo en pág 1 y 2+)
  const renderHeader = (isFirstPage) => `
    <header class="page-header">
      <img src="${logoNegroRel}" alt="EDUMIN" class="brand-logo" />
      <div class="header-right">
        ${isFirstPage ? 'MALLA CURRICULAR' : escapeHtml(tituloMayus)}
      </div>
    </header>
  `;

  // Pie de página idéntico en todas las páginas (sin punto final)
  const renderFooter = (pageNum) => `
    <footer class="page-footer">
      <span class="footer-brand">EDUMIN - CENTRO DE CAPACITACIÓN ESPECIALIZADO EN EL SECTOR MINERO</span>
      <span class="footer-page tabular-nums">Página ${pageNum} de ${totalPaginas}</span>
    </footer>
  `;

  // Páginas 2+ (si existen)
  const extraPagesHtml = paginasModulos
    .slice(1)
    .map((grupo, idx) => {
      const pageNum = idx + 2;
      return `
        <section class="page">
          ${renderHeader(false)}
          <div class="page-body">
            <div class="modules-stack">
              ${grupo.map(renderModuloCard).join('')}
            </div>
          </div>
          ${renderFooter(pageNum)}
        </section>
      `;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Malla curricular — ${escapeHtml(tituloMayus)} | EDUMIN</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --navy-950: #020617;
      --navy-900: #0f172a;
      --blue-900: #1e3a8a;
      --blue-800: #1e40af;
      --blue-700: #1d4ed8;
      --blue-600: #2563eb;
      --blue-200: #bfdbfe;
      --blue-100: #dbeafe;
      --blue-50: #eff6ff;

      --slate-800: #1e293b;
      --slate-700: #334155;
      --slate-600: #475569;
      --slate-500: #64748b;
      --slate-200: #e2e8f0;
      --slate-100: #f1f5f9;
      --slate-50: #f8fafc;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    @page {
      size: A4 portrait;
      margin: 0;
    }

    html, body {
      font-family: 'Figtree', system-ui, -apple-system, 'Segoe UI', sans-serif;
      color: var(--slate-800);
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .tabular-nums {
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum";
    }

    /* Hoja A4 vertical exacta */
    .page {
      width: 210mm;
      height: 297mm;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      padding: 12mm 14mm 12mm 14mm;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    /* Vista previa en pantalla sobre fondo oscuro */
    @media screen {
      body {
        background: #0f172a;
        padding: 24px 16px 48px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
      }
      .page {
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
        border-radius: 2px;
      }
    }

    @media print {
      body {
        background: #ffffff;
        padding: 0;
      }
      .page {
        box-shadow: none;
        border-radius: 0;
      }
    }

    /* === ENCABEZADO IDÉNTICO EN TODAS LAS PÁGINAS === */
    .page-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6mm;
      padding-bottom: 3mm;
      border-bottom: 2px solid var(--blue-700);
      flex-shrink: 0;
    }
    .brand-logo {
      height: 9mm;
      width: auto;
      display: block;
      flex-shrink: 0;
    }
    .header-right {
      text-align: right;
      line-height: 1.25;
      font-size: 9pt;
      font-weight: 700;
      color: var(--blue-800);
      letter-spacing: 0.03em;
      max-width: 130mm;
      text-wrap: pretty;
    }

    /* Cuerpo interno de página */
    .page-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      padding-top: 5mm;
      padding-bottom: 4mm;
      min-height: 0;
    }

    /* === HERO EN 2 COLUMNAS CON ALTURA DINÁMICA === */
    .hero-2col {
      display: grid;
      grid-template-columns: 1.05fr 0.95fr;
      gap: 5mm;
      align-items: stretch;
    }
    .hero-left {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 4mm;
      min-width: 0;
    }
    .hero-kicker {
      font-size: 8pt;
      font-weight: 700;
      color: var(--blue-700);
      letter-spacing: 0.04em;
      margin-bottom: 1mm;
    }
    .hero-title {
      font-size: 17pt;
      font-weight: 800;
      color: var(--navy-900);
      line-height: 1.15;
      letter-spacing: -0.02em;
      text-wrap: pretty;
    }

    /* Tarjetitas 2x2 + taller ancho completo (compactas, mismo estilo, 2 líneas) */
    .kpi-grid-2x2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2mm;
    }
    .kpi-card {
      background: var(--blue-50);
      border: 1px solid var(--blue-200);
      border-top: 2px solid var(--blue-700);
      border-radius: 4px;
      padding: 2mm 3mm;
    }
    .kpi-card-full {
      grid-column: 1 / -1;
    }
    .kpi-label {
      font-size: 7pt;
      font-weight: 600;
      color: var(--blue-800);
      margin-bottom: 1px;
    }
    .kpi-value {
      font-size: 11pt;
      font-weight: 800;
      color: var(--navy-900);
      line-height: 1.2;
    }
    .kpi-value-taller {
      font-size: 8pt;
      font-weight: 700;
      color: var(--navy-900);
      line-height: 1.3;
      text-wrap: pretty;
    }

    /* Imagen derecha iguala el alto exacto de la columna izquierda */
    .hero-media {
      position: relative;
      border-radius: 6px;
      overflow: hidden;
      border: 1px solid var(--slate-200);
      background: var(--slate-100);
      min-height: 0;
    }
    .hero-media img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center;
      display: block;
    }

    /* === SECCIONES (Escala entera en pt: 7 / 8 / 9 / 10 / 11 / 17pt) === */
    .block-section {
      margin-top: 5mm;
    }
    .section-heading {
      font-size: 10pt;
      font-weight: 800;
      color: var(--navy-900);
      letter-spacing: 0.03em;
      padding-bottom: 2px;
      border-bottom: 1px solid var(--slate-200);
      margin-bottom: 3mm;
    }

    /* === RESUMEN DE MÓDULOS === */
    .resumen-card {
      border: 1px solid var(--slate-200);
      border-radius: 5px;
      overflow: hidden;
      background: #ffffff;
    }
    .resumen-header {
      background: linear-gradient(135deg, var(--navy-950) 0%, var(--blue-900) 70%, var(--blue-800) 100%);
      color: #ffffff;
      padding: 2mm 3mm;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 7pt;
      font-weight: 700;
      letter-spacing: 0.03em;
    }
    .resumen-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4mm;
      padding: 2mm 3mm;
      border-bottom: 1px solid var(--slate-100);
    }
    .resumen-row:nth-child(even) {
      background: var(--slate-50);
    }
    .resumen-row:last-child {
      border-bottom: none;
    }
    .resumen-left {
      display: flex;
      align-items: center;
      gap: 2mm;
      min-width: 0;
    }
    .mod-pill {
      background: var(--blue-100);
      color: var(--blue-900);
      font-size: 7pt;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 3px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .mod-nombre {
      font-size: 9pt;
      font-weight: 700;
      color: var(--navy-900);
      line-height: 1.3;
      text-wrap: pretty;
    }
    .mod-stats {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      font-size: 7pt;
      font-weight: 700;
      color: var(--navy-900);
      line-height: 1.25;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .stat-sub {
      font-weight: 500;
      color: var(--slate-600);
    }

    /* === PLAN DE ESTUDIOS === */
    .modules-stack {
      display: flex;
      flex-direction: column;
      gap: 3mm;
    }
    .module-card {
      border: 1px solid var(--slate-200);
      border-radius: 5px;
      overflow: hidden;
      background: #ffffff;
    }
    .module-header {
      background: linear-gradient(135deg, var(--navy-950) 0%, var(--blue-900) 70%, var(--blue-800) 100%);
      color: #ffffff;
      padding: 2mm 3mm;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4mm;
    }
    .mh-left {
      display: flex;
      align-items: center;
      gap: 2mm;
      min-width: 0;
    }
    .mh-badge {
      background: rgba(255, 255, 255, 0.16);
      border: 1px solid rgba(191, 219, 254, 0.35);
      color: #dbeafe;
      font-size: 7pt;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 3px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .mh-title {
      font-size: 10pt;
      font-weight: 700;
      line-height: 1.25;
      color: #ffffff;
      text-wrap: pretty;
    }
    .mh-count {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      font-size: 7pt;
      font-weight: 700;
      color: #ffffff;
      line-height: 1.25;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .mh-count-sub {
      font-weight: 500;
      color: #bfdbfe;
    }

    /* Bullets nativos bien definidos para los temas */
    .temas-ul {
      list-style-type: disc;
      list-style-position: outside;
      padding: 2mm 4mm 2mm 8mm;
      margin: 0;
    }
    .tema-item {
      font-size: 9pt;
      font-weight: 600;
      line-height: 1.4;
      color: var(--navy-900);
      padding: 2mm 0;
      border-bottom: 1px solid var(--slate-100);
      text-wrap: pretty;
    }
    .tema-item::marker {
      color: var(--blue-600);
      font-size: 9pt;
    }
    .tema-item:last-child {
      border-bottom: none;
    }

    /* === PIE DE PÁGINA IDÉNTICO EN TODAS LAS PÁGINAS === */
    .page-footer {
      margin-top: auto;
      padding-top: 2mm;
      border-top: 1px solid var(--slate-200);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4mm;
      flex-shrink: 0;
    }
    .footer-brand {
      font-size: 7pt;
      font-weight: 700;
      color: var(--navy-900);
      letter-spacing: 0.02em;
    }
    .footer-page {
      font-size: 7pt;
      font-weight: 500;
      color: var(--slate-600);
      white-space: nowrap;
    }
  </style>
</head>
<body>
  <!-- PÁGINA 1 -->
  <section class="page">
    ${renderHeader(true)}

    <div class="page-body">
      <section class="hero-2col">
        <div class="hero-left">
          <div>
            <div class="hero-kicker">DIPLOMADO DE ALTA ESPECIALIZACIÓN</div>
            <h1 class="hero-title">${tituloHtml}</h1>
          </div>
          <div class="kpi-grid-2x2">
            <div class="kpi-card">
              <div class="kpi-label">Modalidad</div>
              <div class="kpi-value">Asincrónica</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Horas</div>
              <div class="kpi-value tabular-nums">${escapeHtml(horas)} horas</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Créditos</div>
              <div class="kpi-value tabular-nums">${escapeHtml(creditos)} créditos</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Estructura</div>
              <div class="kpi-value tabular-nums">${modulosAgrupados.length} módulos</div>
            </div>
            ${tallerKpiHtml}
          </div>
        </div>

        <div class="hero-media">
          <img src="${portadaRel}" alt="${escapeHtml(tituloMayus)}" />
        </div>
      </section>

      <section class="block-section">
        <h2 class="section-heading">RESUMEN DE MÓDULOS</h2>
        <div class="resumen-card">
          <div class="resumen-header">
            <span>MÓDULO Y DENOMINACIÓN</span>
            <span>CONTENIDO</span>
          </div>
          ${filasTablaResumen}
        </div>
      </section>

      <section class="block-section">
        <h2 class="section-heading">PLAN DE ESTUDIOS</h2>
        <div class="modules-stack">
          ${paginasModulos[0].map(renderModuloCard).join('')}
        </div>
      </section>
    </div>

    ${renderFooter(1)}
  </section>

  <!-- PÁGINAS SIGUIENTES -->
  ${extraPagesHtml}
</body>
</html>
`;

  const outDir = path.join(ROOT, 'mallas', 'html');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${codigo}.html`);
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(`✅ HTML generado: ${outPath}`);
  console.log(`   Módulos: ${modulosAgrupados.length} | Temas: ${totalTemas} | Clases: ${totalClases} | Hojas A4: ${totalPaginas}`);
}

main();
