import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const RAIZ = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const VISOR_PATH = path.join(RAIZ, "visor.html");
const DATA_PATH = path.join(RAIZ, "data", "diplomados.js");
const OUT_DIR = path.join(RAIZ, "pdf");

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) {
  throw new Error("No se encontró Google Chrome instalado.");
}

const raw = fs.readFileSync(DATA_PATH, "utf8");
const diplomados = JSON.parse(raw.replace(/^window\.DIPLOMADOS_MALLAS\s*=\s*/, "").replace(/;\s*$/, ""));

fs.mkdirSync(OUT_DIR, { recursive: true });

// Limpiar PDFs previos para evitar duplicados de versiones piloto
for (const f of fs.readdirSync(OUT_DIR)) {
  if (f.toLowerCase().endsWith(".pdf")) {
    try {
      fs.unlinkSync(path.join(OUT_DIR, f));
    } catch {
      console.warn(`Aviso: no se pudo borrar "${f}" (está abierto en otro programa).`);
    }
  }
}

function limpiarNombreArchivo(texto) {
  return texto
    .replace(/[<>:"/\\|?*]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const visorUrlBase = pathToFileURL(VISOR_PATH).href;
console.log(`Exportando ${diplomados.length} PDFs desde ${VISOR_PATH} hacia ${OUT_DIR}...`);

for (let i = 0; i < diplomados.length; i++) {
  const dip = diplomados[i];
  const nombreArchivo = `MALLA CURRICULAR - ${limpiarNombreArchivo(dip.titulo)}.pdf`;
  const pdfPath = path.join(OUT_DIR, nombreArchivo);
  const url = `${visorUrlBase}?dip=${encodeURIComponent(dip.codigo)}`;

  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-pdf-header-footer",
      "--run-all-compositor-stages-before-draw",
      "--virtual-time-budget=8000",
      `--print-to-pdf=${pdfPath}`,
      url,
    ],
    { stdio: "ignore" },
  );

  const kb = Math.round(fs.statSync(pdfPath).size / 1024);
  console.log(`[${String(i + 1).padStart(2, "0")}/${diplomados.length}] ${nombreArchivo} (${kb} KB)`);
}

console.log("Listo: todos los PDFs fueron generados.");
