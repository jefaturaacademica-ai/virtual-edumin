import { resolverTabInicial } from '@/lib/utils/tabSlug';
import {
  obtenerConfiguracionBienvenida,
  listarImagenesPortadaStorage,
  type BienvenidaConfig,
} from '@/lib/services/bienvenidaService';
import PersonalizacionClient from './PersonalizacionClient';

export const dynamic = 'force-dynamic';

const ALLOWED_TABS = ['login', 'portada', 'cumpleanos'] as const;

export default async function PersonalizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'login', ALLOWED_TABS);

  const [config, storageImgs] = await Promise.all([
    obtenerConfiguracionBienvenida(),
    listarImagenesPortadaStorage(),
  ]);

  const porUrl = new Map<string, NonNullable<BienvenidaConfig['historialImagenes']>[number]>();
  for (const item of [...storageImgs, ...(config.historialImagenes || [])]) {
    if (item?.url && !porUrl.has(item.url)) {
      porUrl.set(item.url, item);
    }
  }

  const initialBienvenida: BienvenidaConfig = {
    ...config,
    historialImagenes: Array.from(porUrl.values()),
  };

  return <PersonalizacionClient initialTab={initialTab} initialBienvenida={initialBienvenida} />;
}
