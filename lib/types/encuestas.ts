export type TipoPreguntaEncuesta = 'escala' | 'opcion_unica' | 'opcion_multiple' | 'texto';

export type TipoAplicacionEncuesta =
  | 'GLOBAL_MODULO'
  | 'GLOBAL_CURSO'
  | 'GLOBAL_TALLER'
  | 'GLOBAL_DIPLOMADO'
  | 'ESPECIFICA';

export interface PreguntaEncuesta {
  id: string;
  orden: number;
  tipo: TipoPreguntaEncuesta;
  texto: string;
  opciones: string[];
  requerida: boolean;
}

export interface EncuestaModelo {
  id: string;
  registro_tipo: 'MODELO';
  nombre: string;
  descripcion: string | null;
  indicaciones?: string | null;
  tipo_aplicacion: TipoAplicacionEncuesta;
  programas_codigos: string[];
  activa: boolean;
  es_predeterminada: boolean;
  preguntas: PreguntaEncuesta[];
  created_at: string;
  updated_at: string;
}

export interface EncuestaRespuesta {
  id: string;
  registro_tipo: 'RESPUESTA';
  modelo_id: string | null;
  profile_id: string | null;
  numero_documento: string | null;
  tipo_programa: 'MODULO' | 'CURSO' | 'TALLER' | 'DIPLOMADO' | null;
  programa_codigo: string | null;
  programa_titulo: string | null;
  modulo_titulo: string | null;
  respuestas: Record<string, string | string[] | number>;
  puntaje_promedio: number | null;
  nps: number | null;
  comentario: string | null;
  created_at: string;
}

export const LABELS_TIPO_APLICACION: Record<TipoAplicacionEncuesta, string> = {
  GLOBAL_CURSO: 'Global para cursos',
  GLOBAL_DIPLOMADO: 'Global para diplomados',
  GLOBAL_MODULO: 'Global para módulos',
  GLOBAL_TALLER: 'Global para talleres',
  ESPECIFICA: 'Específica por programa',
};

export const LABELS_TIPO_PREGUNTA: Record<TipoPreguntaEncuesta, string> = {
  escala: 'Escala (1 a 5)',
  opcion_unica: 'Opción única',
  opcion_multiple: 'Opción múltiple',
  texto: 'Respuesta abierta',
};

export const ESCALA_CALIDAD_DEFAULT = [
  'Muy malo',
  'Malo',
  'Regular',
  'Bueno',
  'Muy bueno',
];
