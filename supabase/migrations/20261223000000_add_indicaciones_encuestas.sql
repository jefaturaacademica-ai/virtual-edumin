-- Agregar columna indicaciones (formato Markdown) a public.encuestas
ALTER TABLE public.encuestas
  ADD COLUMN IF NOT EXISTS indicaciones TEXT;

-- Poblar indicaciones para las 2 plantillas iniciales
UPDATE public.encuestas
SET indicaciones = $md$¡Felicitaciones por culminar tu curso de IA!

Queremos conocer tu experiencia para seguir mejorando. Esta encuesta es **100% anónima**, no lleva calificación y te tomará **menos de 2 minutos**.

¡Tu opinión es muy importante para nosotros!$md$
WHERE registro_tipo = 'MODELO'
  AND nombre = 'Encuesta específica: IA de 0 a 100'
  AND (indicaciones IS NULL OR indicaciones = '');

UPDATE public.encuestas
SET indicaciones = $md$Estimad@s estudiantes:

Completando esta breve encuesta podremos conocer tu nivel de satisfacción con el curso y seguir mejorando nuestros programas para ti.

Al finalizarla, podrás continuar con la emisión de tu certificado con validación QR. Tus respuestas son confidenciales y **no afectan** la emisión ni el resultado de tu certificado, por lo que te pedimos la mayor honestidad posible.$md$
WHERE registro_tipo = 'MODELO'
  AND nombre = 'Encuesta global para cursos'
  AND (indicaciones IS NULL OR indicaciones = '');
