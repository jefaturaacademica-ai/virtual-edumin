export interface PlantillaCumpleanos {
  id: string;
  nombre: string;
  html: string;
  fecha: string;
}

export interface CumpleanosConfig {
  activo: boolean;
  plantillaActivaId: string | null;
  plantillas: PlantillaCumpleanos[];
  fechaActualizacion?: string;
}
