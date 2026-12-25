// Spec 210 — los avisos de WhatsApp programados y su cupo, por las rutas de la web
// (`/api/whatsapp/programados`, W-372). La app no escribe la tabla: las escrituras son
// solo de `service_role`.

import { ErrorApiWeb, llamarApiWeb } from './apiWeb';
import type { TipoTenant } from './adminPro';
import type { SegmentoBroadcast } from '../hooks/useAvisoWhatsApp';

const RUTA = '/api/whatsapp/programados';

export type EstadoAviso = 'programado' | 'enviando' | 'enviado' | 'fallido' | 'cancelado';

/** Nombres de `mapProgramado` (sonopolisWeb/libs/data/whatsappProgramados.js). */
export interface AvisoProgramado {
  id: string;
  eventoId: string;
  segmento: SegmentoBroadcast;
  programadoPara: string;
  estado: EstadoAviso;
  error: string | null;
  recipientsCount: number | null;
  enviadoAt: string | null;
  evento: { artista: string; pais: string | null } | null;
}

/** `mensual: null` es sin tope. */
export interface CupoWhatsApp {
  mensual: number | null;
  usados: number;
  disponibles: number;
}

export interface ListaProgramados {
  avisos: AvisoProgramado[];
  cupo: CupoWhatsApp | null; // null: no se pudo leer (el servidor lo revisa al enviar)
  disponible: boolean;       // false: la web todavía no tiene la ruta
}

/** Sin `tenantId`, el tenant propio; con él, la lectura del admin (spec 211). */
export async function getProgramados(
  tipo: TipoTenant,
  tenantId?: string
): Promise<ListaProgramados> {
  const query =
    `tenantType=${encodeURIComponent(tipo)}` +
    (tenantId ? `&tenantId=${encodeURIComponent(tenantId)}` : '');
  try {
    const data = await llamarApiWeb<{ avisos?: AvisoProgramado[]; cupo?: CupoWhatsApp | null }>(
      `${RUTA}?${query}`
    );
    return {
      avisos: (data.avisos ?? []).map((a) => ({ ...a, evento: a.evento ?? null })),
      cupo: data.cupo ?? null,
      disponible: true,
    };
  } catch (e) {
    if (e instanceof ErrorApiWeb && e.status === 404) {
      return { avisos: [], cupo: null, disponible: false };
    }
    throw e;
  }
}

/** No manda nada: el aviso lo manda el cron de la web en la fecha. */
export async function programarAviso(p: {
  eventoId: string;
  segmento: SegmentoBroadcast;
  programadoPara: string;
}): Promise<void> {
  await llamarApiWeb(RUTA, { metodo: 'POST', cuerpo: p });
}

export async function cancelarProgramado(id: string): Promise<void> {
  await llamarApiWeb(`${RUTA}/${encodeURIComponent(id)}`, { metodo: 'DELETE' });
}
