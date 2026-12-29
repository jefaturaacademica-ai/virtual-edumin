-- Migración ordenada: notas_modulos como única fuente de verdad de calificaciones
-- 1. Backfill de seguridad: migrar a public.notas_modulos cualquier nota > 0 que exista
--    en profiles.cursos o profiles.diplomados[].modulos[] y no esté aún en notas_modulos.
-- 2. Limpieza: eliminar las claves redundantes (nota, rendido, fecha_examen, promedio)
--    de los JSONB profiles.cursos y profiles.diplomados.

BEGIN;

-- ---------------------------------------------------------------------------
-- PASO 1: Respaldar notas de cursos/talleres desde profiles.cursos
-- ---------------------------------------------------------------------------
INSERT INTO public.notas_modulos (
  profile_id,
  numero_documento,
  tipo_programa,
  diplomado_numero,
  diplomado_nombre,
  modulo_numero,
  modulo_nombre,
  nota,
  estado,
  respuestas,
  detalles_examen,
  fecha_inicio,
  fecha_fin,
  created_at,
  updated_at
)
SELECT
  p.id AS profile_id,
  TRIM(p.numero_documento) AS numero_documento,
  CASE
    WHEN UPPER(COALESCE(c->>'tipo', '')) = 'TALLER'
      OR UPPER(COALESCE(cat.codigo, c->>'codigo', '')) LIKE 'TAL-%'
      THEN 'taller'
    ELSE 'curso'
  END AS tipo_programa,
  COALESCE(NULLIF(TRIM(cat.codigo), ''), NULLIF(TRIM(c->>'codigo'), '')) AS diplomado_numero,
  UPPER(TRIM(COALESCE(cat.titulo, c->>'titulo', ''))) AS diplomado_nombre,
  0 AS modulo_numero,
  'Examen del Curso' AS modulo_nombre,
  ROUND((c->>'nota')::numeric, 1) AS nota,
  CASE WHEN (c->>'nota')::numeric >= 12 THEN 'APROBADO' ELSE 'DESAPROBADO' END AS estado,
  '{}'::jsonb AS respuestas,
  '[]'::jsonb AS detalles_examen,
  COALESCE(
    CASE
      WHEN NULLIF(TRIM(c->>'fecha'), '') ~ '^\d{4}-\d{2}-\d{2}'
        THEN (LEFT(TRIM(c->>'fecha'), 10) || 'T00:00:00-05:00')::timestamptz
      ELSE NULL
    END,
    NOW()
  ) AS fecha_inicio,
  COALESCE(
    CASE
      WHEN NULLIF(TRIM(c->>'fecha'), '') ~ '^\d{4}-\d{2}-\d{2}'
        THEN (LEFT(TRIM(c->>'fecha'), 10) || 'T00:00:00-05:00')::timestamptz
      ELSE NULL
    END,
    NOW()
  ) AS fecha_fin,
  COALESCE(
    CASE
      WHEN NULLIF(TRIM(c->>'fecha'), '') ~ '^\d{4}-\d{2}-\d{2}'
        THEN (LEFT(TRIM(c->>'fecha'), 10) || 'T00:00:00-05:00')::timestamptz
      ELSE NULL
    END,
    NOW()
  ) AS created_at,
  COALESCE(
    CASE
      WHEN NULLIF(TRIM(c->>'fecha'), '') ~ '^\d{4}-\d{2}-\d{2}'
        THEN (LEFT(TRIM(c->>'fecha'), 10) || 'T00:00:00-05:00')::timestamptz
      ELSE NULL
    END,
    NOW()
  ) AS updated_at
FROM public.profiles p
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(p.cursos) = 'array' THEN p.cursos ELSE '[]'::jsonb END
) AS c
LEFT JOIN LATERAL (
  SELECT dc.codigo, dc.titulo
  FROM public.diplomados_y_cursos dc
  WHERE UPPER(TRIM(dc.titulo)) = UPPER(TRIM(COALESCE(c->>'titulo', '')))
     OR UPPER(TRIM(dc.codigo)) = UPPER(TRIM(COALESCE(c->>'codigo', '')))
  LIMIT 1
) cat ON TRUE
WHERE jsonb_typeof(c) = 'object'
  AND NULLIF(TRIM(p.numero_documento), '') IS NOT NULL
  AND COALESCE(c->>'nota', '') ~ '^\d+(\.\d+)?$'
  AND (c->>'nota')::numeric > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.notas_modulos n
    WHERE TRIM(n.numero_documento) = TRIM(p.numero_documento)
      AND (
        (
          NULLIF(TRIM(COALESCE(cat.codigo, c->>'codigo', '')), '') IS NOT NULL
          AND UPPER(TRIM(COALESCE(n.diplomado_numero, ''))) = UPPER(TRIM(COALESCE(cat.codigo, c->>'codigo', '')))
        )
        OR (
          NULLIF(TRIM(COALESCE(cat.titulo, c->>'titulo', '')), '') IS NOT NULL
          AND UPPER(TRIM(COALESCE(n.diplomado_nombre, ''))) = UPPER(TRIM(COALESCE(cat.titulo, c->>'titulo', '')))
        )
      )
  );

-- ---------------------------------------------------------------------------
-- PASO 2: Respaldar notas de módulos desde profiles.diplomados[].modulos[]
-- ---------------------------------------------------------------------------
INSERT INTO public.notas_modulos (
  profile_id,
  numero_documento,
  tipo_programa,
  diplomado_numero,
  diplomado_nombre,
  modulo_numero,
  modulo_nombre,
  nota,
  estado,
  respuestas,
  detalles_examen,
  fecha_inicio,
  fecha_fin,
  created_at,
  updated_at
)
SELECT
  p.id AS profile_id,
  TRIM(p.numero_documento) AS numero_documento,
  'diplomado' AS tipo_programa,
  COALESCE(NULLIF(TRIM(cat.codigo), ''), NULLIF(TRIM(d->>'codigo'), '')) AS diplomado_numero,
  UPPER(TRIM(COALESCE(cat.titulo, d->>'titulo', ''))) AS diplomado_nombre,
  m_ord.ord::int AS modulo_numero,
  COALESCE(
    NULLIF(TRIM(m_ord.mod->>'nombre'), ''),
    NULLIF(TRIM(m_ord.mod->>'codigo'), ''),
    'MÓDULO ' || LPAD(m_ord.ord::text, 2, '0')
  ) AS modulo_nombre,
  ROUND((m_ord.mod->>'nota')::numeric, 1) AS nota,
  CASE WHEN (m_ord.mod->>'nota')::numeric >= 12 THEN 'APROBADO' ELSE 'DESAPROBADO' END AS estado,
  '{}'::jsonb AS respuestas,
  '[]'::jsonb AS detalles_examen,
  COALESCE(
    CASE
      WHEN NULLIF(TRIM(m_ord.mod->>'fecha'), '') ~ '^\d{4}-\d{2}-\d{2}'
        THEN (LEFT(TRIM(m_ord.mod->>'fecha'), 10) || 'T00:00:00-05:00')::timestamptz
      ELSE NULL
    END,
    NOW()
  ) AS fecha_inicio,
  COALESCE(
    CASE
      WHEN NULLIF(TRIM(m_ord.mod->>'fecha'), '') ~ '^\d{4}-\d{2}-\d{2}'
        THEN (LEFT(TRIM(m_ord.mod->>'fecha'), 10) || 'T00:00:00-05:00')::timestamptz
      ELSE NULL
    END,
    NOW()
  ) AS fecha_fin,
  COALESCE(
    CASE
      WHEN NULLIF(TRIM(m_ord.mod->>'fecha'), '') ~ '^\d{4}-\d{2}-\d{2}'
        THEN (LEFT(TRIM(m_ord.mod->>'fecha'), 10) || 'T00:00:00-05:00')::timestamptz
      ELSE NULL
    END,
    NOW()
  ) AS created_at,
  COALESCE(
    CASE
      WHEN NULLIF(TRIM(m_ord.mod->>'fecha'), '') ~ '^\d{4}-\d{2}-\d{2}'
        THEN (LEFT(TRIM(m_ord.mod->>'fecha'), 10) || 'T00:00:00-05:00')::timestamptz
      ELSE NULL
    END,
    NOW()
  ) AS updated_at
FROM public.profiles p
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(p.diplomados) = 'array' THEN p.diplomados ELSE '[]'::jsonb END
) AS d
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(d->'modulos') = 'array' THEN d->'modulos' ELSE '[]'::jsonb END
) WITH ORDINALITY AS m_ord(mod, ord)
LEFT JOIN LATERAL (
  SELECT dc.codigo, dc.titulo
  FROM public.diplomados_y_cursos dc
  WHERE UPPER(TRIM(dc.titulo)) = UPPER(TRIM(COALESCE(d->>'titulo', '')))
     OR UPPER(TRIM(dc.codigo)) = UPPER(TRIM(COALESCE(d->>'codigo', '')))
  LIMIT 1
) cat ON TRUE
WHERE jsonb_typeof(d) = 'object'
  AND jsonb_typeof(m_ord.mod) = 'object'
  AND NULLIF(TRIM(p.numero_documento), '') IS NOT NULL
  AND COALESCE(m_ord.mod->>'nota', '') ~ '^\d+(\.\d+)?$'
  AND (m_ord.mod->>'nota')::numeric > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.notas_modulos n
    WHERE TRIM(n.numero_documento) = TRIM(p.numero_documento)
      AND n.modulo_numero = m_ord.ord::int
      AND (
        (
          NULLIF(TRIM(COALESCE(cat.codigo, d->>'codigo', '')), '') IS NOT NULL
          AND UPPER(TRIM(COALESCE(n.diplomado_numero, ''))) = UPPER(TRIM(COALESCE(cat.codigo, d->>'codigo', '')))
        )
        OR (
          NULLIF(TRIM(COALESCE(cat.titulo, d->>'titulo', '')), '') IS NOT NULL
          AND UPPER(TRIM(COALESCE(n.diplomado_nombre, ''))) = UPPER(TRIM(COALESCE(cat.titulo, d->>'titulo', '')))
        )
      )
  );

-- ---------------------------------------------------------------------------
-- PASO 3: Eliminar nota, rendido y fecha_examen de profiles.cursos
-- ---------------------------------------------------------------------------
UPDATE public.profiles p
SET cursos = COALESCE(
  (
    SELECT jsonb_agg(
      CASE
        WHEN jsonb_typeof(elem) = 'object'
          THEN elem - 'nota' - 'rendido' - 'fecha_examen'
        ELSE elem
      END
      ORDER BY ord
    )
    FROM jsonb_array_elements(p.cursos) WITH ORDINALITY AS t(elem, ord)
  ),
  '[]'::jsonb
)
WHERE jsonb_typeof(p.cursos) = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p.cursos) AS elem
    WHERE jsonb_typeof(elem) = 'object'
      AND (elem ? 'nota' OR elem ? 'rendido' OR elem ? 'fecha_examen')
  );

-- ---------------------------------------------------------------------------
-- PASO 4: Eliminar nota, promedio, rendido y fecha_examen de profiles.diplomados
-- ---------------------------------------------------------------------------
UPDATE public.profiles p
SET diplomados = COALESCE(
  (
    SELECT jsonb_agg(
      CASE
        WHEN jsonb_typeof(d_elem) = 'object' THEN
          (d_elem - 'nota' - 'promedio' - 'rendido' - 'fecha_examen')
          || CASE
            WHEN jsonb_typeof(d_elem->'modulos') = 'array' THEN
              jsonb_build_object(
                'modulos',
                COALESCE(
                  (
                    SELECT jsonb_agg(
                      CASE
                        WHEN jsonb_typeof(m_elem) = 'object'
                          THEN m_elem - 'nota' - 'rendido' - 'fecha_examen'
                        ELSE m_elem
                      END
                      ORDER BY m_ord
                    )
                    FROM jsonb_array_elements(d_elem->'modulos') WITH ORDINALITY AS mt(m_elem, m_ord)
                  ),
                  '[]'::jsonb
                )
              )
            ELSE '{}'::jsonb
          END
        ELSE d_elem
      END
      ORDER BY d_ord
    )
    FROM jsonb_array_elements(p.diplomados) WITH ORDINALITY AS dt(d_elem, d_ord)
  ),
  '[]'::jsonb
)
WHERE jsonb_typeof(p.diplomados) = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p.diplomados) AS d_elem
    WHERE jsonb_typeof(d_elem) = 'object'
      AND (
        d_elem ? 'nota'
        OR d_elem ? 'promedio'
        OR d_elem ? 'rendido'
        OR d_elem ? 'fecha_examen'
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(d_elem->'modulos') = 'array' THEN d_elem->'modulos' ELSE '[]'::jsonb END
          ) AS m_elem
          WHERE jsonb_typeof(m_elem) = 'object'
            AND (m_elem ? 'nota' OR m_elem ? 'rendido' OR m_elem ? 'fecha_examen')
        )
      )
  );

COMMIT;
