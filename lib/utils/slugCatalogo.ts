export function slugificarTitulo(titulo?: string | null): string {
  return String(titulo || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Extrae los primeros 8 caracteres antes del primer guion de un UUID
 * (ej. "8b3c1f2a-9d10-4c2b-b3a1-..." -> "8b3c1f2a").
 */
export function extraerPrefijoUuid(id?: string | null): string | null {
  const clean = String(id || '').trim().toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(clean)) {
    return clean.split('-')[0];
  }
  return null;
}

/**
 * Limpia el sufijo de 8 caracteres (hex de UUID o numérico legado) al final de un slug de URL.
 */
export function limpiarSufijoSlug(slug?: string | null): string {
  return String(slug || '').replace(/-(?:[0-9a-f]{8}|\d{6,10})$/i, '');
}

/**
 * Construye el slug final oficial de un programa del catálogo:
 * `${slugificarTitulo(titulo)}-${id.split('-')[0]}` usando el primer bloque del UUID.
 */
export function construirSlugPrograma(params: {
  titulo?: string | null;
  id?: string | null;
}): string {
  const prefijo = extraerPrefijoUuid(params.id);
  const base = slugificarTitulo(params.titulo);
  if (prefijo) {
    return base ? `${base}-${prefijo}` : prefijo;
  }
  return String(base || params.id || '').trim();
}

function normTituloComparacion(s?: string | null): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Resuelve el slug final oficial de un ítem del estudiante contra las filas de `diplomados_y_cursos`.
 */
export function resolverSlugProgramaDesdeCatalogo(
  item: { id?: string; slug?: string; codigo?: string; titulo?: string } | null,
  catalogoItems: Array<{ id?: string; codigo?: string; titulo?: string }>
): string | null {
  if (!item || !Array.isArray(catalogoItems) || catalogoItems.length === 0) return null;
  const codUp = String(item.codigo || '').trim().toUpperCase();
  const idLow = String(item.id || item.slug || '').trim().toLowerCase();
  const titNorm = normTituloComparacion(item.titulo);

  const match = catalogoItems.find((c) => {
    if (codUp && c.codigo && String(c.codigo).trim().toUpperCase() === codUp) return true;
    if (idLow && c.id) {
      const cIdLow = String(c.id).trim().toLowerCase();
      if (cIdLow === idLow || extraerPrefijoUuid(cIdLow) === idLow) return true;
    }
    if (titNorm && c.titulo && normTituloComparacion(c.titulo) === titNorm) return true;
    return false;
  });

  if (!match) return null;
  return construirSlugPrograma({
    titulo: match.titulo || item.titulo,
    id: match.id,
  });
}
