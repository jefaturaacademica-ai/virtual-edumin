-- Migración ordenada para diplomados_y_cursos:
-- 1. Asegurar codigo único como identificador de negocio
-- 2. Convertir la PK id a UUID automático (gen_random_uuid())
-- 3. Eliminar la columna innecesaria slug_codigo (el slug final usa el primer bloque del UUID)

UPDATE public.diplomados_y_cursos
SET codigo = UPPER(TRIM(id))
WHERE (codigo IS NULL OR TRIM(codigo) = '')
  AND id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_diplomados_y_cursos_codigo_unique
  ON public.diplomados_y_cursos (codigo)
  WHERE codigo IS NOT NULL AND TRIM(codigo) <> '';

DO $$
DECLARE
  col_type TEXT;
  pk_name TEXT;
BEGIN
  SELECT data_type INTO col_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'diplomados_y_cursos'
    AND column_name = 'id';

  IF col_type IS DISTINCT FROM 'uuid' THEN
    ALTER TABLE public.diplomados_y_cursos
      ADD COLUMN IF NOT EXISTS new_uuid_id UUID DEFAULT gen_random_uuid();

    UPDATE public.diplomados_y_cursos
    SET new_uuid_id = gen_random_uuid()
    WHERE new_uuid_id IS NULL;

    SELECT conname INTO pk_name
    FROM pg_constraint
    WHERE conrelid = 'public.diplomados_y_cursos'::regclass
      AND contype = 'p'
    LIMIT 1;

    IF pk_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.diplomados_y_cursos DROP CONSTRAINT %I', pk_name);
    END IF;

    ALTER TABLE public.diplomados_y_cursos DROP COLUMN id;
    ALTER TABLE public.diplomados_y_cursos RENAME COLUMN new_uuid_id TO id;
    ALTER TABLE public.diplomados_y_cursos ALTER COLUMN id SET NOT NULL;
    ALTER TABLE public.diplomados_y_cursos ALTER COLUMN id SET DEFAULT gen_random_uuid();
    ALTER TABLE public.diplomados_y_cursos ADD PRIMARY KEY (id);
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_diplomados_y_cursos_slug_codigo;
ALTER TABLE public.diplomados_y_cursos DROP COLUMN IF EXISTS slug_codigo;
