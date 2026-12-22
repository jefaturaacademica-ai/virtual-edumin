-- Tabla única para el módulo de encuestas de satisfacción del LMS EDUMIN
-- Almacena tanto modelos/plantillas (registro_tipo = 'MODELO') como respuestas de estudiantes (registro_tipo = 'RESPUESTA').
CREATE TABLE IF NOT EXISTS public.encuestas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registro_tipo TEXT NOT NULL CHECK (registro_tipo IN ('MODELO', 'RESPUESTA')),

  -- Campos para modelos (registro_tipo = 'MODELO')
  nombre TEXT,
  descripcion TEXT,
  tipo_aplicacion TEXT CHECK (
    tipo_aplicacion IS NULL OR tipo_aplicacion IN (
      'GLOBAL_MODULO',
      'GLOBAL_CURSO',
      'GLOBAL_TALLER',
      'GLOBAL_DIPLOMADO',
      'ESPECIFICA'
    )
  ),
  programas_codigos TEXT[] DEFAULT '{}'::TEXT[],
  activa BOOLEAN NOT NULL DEFAULT FALSE,
  es_predeterminada BOOLEAN NOT NULL DEFAULT FALSE,
  preguntas JSONB DEFAULT '[]'::JSONB,

  -- Campos para respuestas (registro_tipo = 'RESPUESTA')
  modelo_id UUID REFERENCES public.encuestas(id) ON DELETE SET NULL,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  numero_documento TEXT,
  tipo_programa TEXT CHECK (
    tipo_programa IS NULL OR tipo_programa IN ('MODULO', 'CURSO', 'TALLER', 'DIPLOMADO')
  ),
  programa_codigo TEXT,
  programa_titulo TEXT,
  modulo_titulo TEXT,
  respuestas JSONB DEFAULT '{}'::JSONB,
  puntaje_promedio NUMERIC(4,2),
  nps INTEGER CHECK (nps IS NULL OR (nps >= 0 AND nps <= 10)),
  comentario TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_encuestas_registro_tipo ON public.encuestas (registro_tipo);
CREATE INDEX IF NOT EXISTS idx_encuestas_tipo_aplicacion ON public.encuestas (tipo_aplicacion) WHERE registro_tipo = 'MODELO';
CREATE INDEX IF NOT EXISTS idx_encuestas_modelo_id ON public.encuestas (modelo_id) WHERE registro_tipo = 'RESPUESTA';
CREATE INDEX IF NOT EXISTS idx_encuestas_profile_programa ON public.encuestas (profile_id, programa_codigo) WHERE registro_tipo = 'RESPUESTA';
CREATE INDEX IF NOT EXISTS idx_encuestas_dni ON public.encuestas (numero_documento) WHERE registro_tipo = 'RESPUESTA';

-- Seguridad RLS (el panel admin opera con service role; estudiantes no ven respuestas ajenas)
ALTER TABLE public.encuestas ENABLE ROW LEVEL SECURITY;

-- Plantilla 1: Encuesta global para cursos (inactiva para estudiantes hasta activar manualmente)
INSERT INTO public.encuestas (
  registro_tipo,
  nombre,
  descripcion,
  tipo_aplicacion,
  programas_codigos,
  activa,
  es_predeterminada,
  preguntas
)
SELECT
  'MODELO',
  'Encuesta global para cursos',
  'Plantilla predeterminada de satisfacción aplicable a cualquier curso del catálogo.',
  'GLOBAL_CURSO',
  '{}'::TEXT[],
  FALSE,
  TRUE,
  '[
    {
      "id": "p1",
      "orden": 1,
      "tipo": "escala",
      "texto": "¿Qué calificación le darías al docente de este curso?",
      "opciones": ["Muy malo", "Malo", "Regular", "Bueno", "Muy bueno"],
      "requerida": true
    },
    {
      "id": "p2",
      "orden": 2,
      "tipo": "escala",
      "texto": "¿Qué calificación le darías al material de este curso?",
      "opciones": ["Muy malo", "Malo", "Regular", "Bueno", "Muy bueno"],
      "requerida": true
    },
    {
      "id": "p3",
      "orden": 3,
      "tipo": "escala",
      "texto": "¿Qué calificación le darías a la calidad de enseñanza de este curso?",
      "opciones": ["Muy malo", "Malo", "Regular", "Bueno", "Muy bueno"],
      "requerida": true
    }
  ]'::JSONB
WHERE NOT EXISTS (
  SELECT 1 FROM public.encuestas
  WHERE registro_tipo = 'MODELO' AND nombre = 'Encuesta global para cursos'
);

-- Plantilla 2: Encuesta específica para el curso de IA de 0 a 100 (inactiva para estudiantes hasta activar manualmente)
INSERT INTO public.encuestas (
  registro_tipo,
  nombre,
  descripcion,
  tipo_aplicacion,
  programas_codigos,
  activa,
  es_predeterminada,
  preguntas
)
SELECT
  'MODELO',
  'Encuesta específica: IA de 0 a 100',
  'Encuesta de satisfacción detallada exclusiva para el curso IA de 0 a 100.',
  'ESPECIFICA',
  '{}'::TEXT[],
  FALSE,
  FALSE,
  '[
    {
      "id": "p1",
      "orden": 1,
      "tipo": "escala",
      "texto": "En general, ¿qué tan satisfecho(a) estás con el curso?",
      "opciones": ["1 — Muy insatisfecho", "2 — Insatisfecho", "3 — Regular", "4 — Satisfecho", "5 — Muy satisfecho"],
      "requerida": true
    },
    {
      "id": "p2",
      "orden": 2,
      "tipo": "escala",
      "texto": "¿Qué tan útil te resultó lo aprendido para tu trabajo o vida personal?",
      "opciones": ["1 — Nada útil", "2 — Poco útil", "3 — Moderadamente útil", "4 — Útil", "5 — Muy útil"],
      "requerida": true
    },
    {
      "id": "p3",
      "orden": 3,
      "tipo": "opcion_multiple",
      "texto": "¿Qué fue lo que más valoraste del curso? (Puedes marcar varias opciones)",
      "opciones": ["Contenido", "Herramientas de IA", "Ejercicios prácticos", "Aplicación al trabajo", "Facilidad para aprender", "Plataforma", "Otro"],
      "requerida": true
    },
    {
      "id": "p4",
      "orden": 4,
      "tipo": "texto",
      "texto": "¿Qué mejorarías del curso?",
      "opciones": [],
      "requerida": false
    },
    {
      "id": "p5",
      "orden": 5,
      "tipo": "opcion_unica",
      "texto": "¿Recomendarías este curso a otra persona?",
      "opciones": ["Sí", "Tal vez", "No"],
      "requerida": true
    },
    {
      "id": "p6",
      "orden": 6,
      "tipo": "opcion_unica",
      "texto": "Después de este curso, ¿te gustaría continuar aprendiendo sobre IA?",
      "opciones": ["Sí", "Tal vez", "No"],
      "requerida": true
    }
  ]'::JSONB
WHERE NOT EXISTS (
  SELECT 1 FROM public.encuestas
  WHERE registro_tipo = 'MODELO' AND nombre = 'Encuesta específica: IA de 0 a 100'
);
