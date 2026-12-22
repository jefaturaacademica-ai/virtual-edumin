export function slugificarTitulo(titulo?: string | null): string {
  return String(titulo || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Construye el slug final oficial de un programa del catálogo:
 * `${slugificarTitulo(titulo)}-${slug_codigo}` si tiene `slug_codigo`, o `fallbackId` en caso contrario.
 */
export function construirSlugPrograma(params: {
  titulo?: string | null;
  slug_codigo?: string | null;
  id?: string | null;
}): string {
  const codigo = String(params.slug_codigo || '').trim();
  const base = slugificarTitulo(params.titulo);
  if (codigo) {
    return base ? `${base}-${codigo}` : codigo;
  }
  return String(params.id || base || '').trim();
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
  catalogoItems: Array<{ id?: string; codigo?: string; titulo?: string; slug_codigo?: string | null }>
): string | null {
  if (!item || !Array.isArray(catalogoItems) || catalogoItems.length === 0) return null;
  const codUp = String(item.codigo || '').trim().toUpperCase();
  const idLow = String(item.id || item.slug || '').trim().toLowerCase();
  const titNorm = normTituloComparacion(item.titulo);

  const match = catalogoItems.find((c) => {
    if (codUp && c.codigo && String(c.codigo).trim().toUpperCase() === codUp) return true;
    if (
      idLow &&
      (String(c.id || '').trim().toLowerCase() === idLow ||
        String(c.slug_codigo || '').trim().toLowerCase() === idLow)
    ) {
      return true;
    }
    if (titNorm && c.titulo && normTituloComparacion(c.titulo) === titNorm) return true;
    return false;
  });

  if (!match) return null;
  return construirSlugPrograma({
    titulo: match.titulo || item.titulo,
    slug_codigo: match.slug_codigo,
    id: match.id,
  });
}
