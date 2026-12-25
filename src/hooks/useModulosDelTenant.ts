import { useCallback, useEffect, useRef, useState } from 'react';
import {
  bloque,
  getModulosDelTenant,
  getSuscripcionesDeModulos,
  getUltimosCorreos,
  type Bloque,
  type CorreoReciente,
  type SuscripcionesDeModulos,
} from '../lib/adminModulos';
import type { TipoTenant } from '../lib/adminPro';
import { ErrorApiWeb, llamarApiWeb } from '../lib/apiWeb';
import type { ModulosActivos } from '../lib/modulosPro';

// Las formas de `GET /api/whatsapp/programados` (mapeo de
// sonopolisWeb/libs/data/whatsappProgramados.js), solo con lo que el admin muestra.
export interface AvisoDelAdmin {
  id: string;
  programadoPara: string;
  estado: 'programado' | 'enviando' | 'enviado' | 'fallido' | 'cancelado';
  error: string | null;
  recipientsCount: number | null;
  evento?: { artista: string | null; comienzaAt: string | null; pais: string | null };
}

export interface AvisosDelTenant {
  avisos: AvisoDelAdmin[];
  /** `null` si la web no pudo leer el cupo. */
  cupo: { mensual: number | null; usados: number; disponibles: number } | null;
}

async function getAvisos(tipo: TipoTenant, id: string): Promise<AvisosDelTenant> {
  try {
    return await llamarApiWeb<AvisosDelTenant>(
      `/api/whatsapp/programados?tenantType=${tipo}&tenantId=${encodeURIComponent(id)}`
    );
  } catch (e) {
    // La web en producción todavía no tiene la ruta.
    if (e instanceof ErrorApiWeb && e.status === 404) {
      throw new Error('la web todavía no tiene los avisos programados');
    }
    throw e;
  }
}

interface Bloques {
  modulos: Bloque<ModulosActivos>;
  suscripciones: Bloque<SuscripcionesDeModulos>;
  correos: Bloque<CorreoReciente[]>;
  avisos: Bloque<AvisosDelTenant>;
}

const CARGANDO = { error: 'Cargando…' };
const SIN_LEER: Bloques = {
  modulos: CARGANDO, suscripciones: CARGANDO, correos: CARGANDO, avisos: CARGANDO,
};

/**
 * Spec 211 — los módulos de un local o banda para su ficha de admin, con lo último que
 * salió. Cada bloque falla por separado. Solo lectura: se cambia con `darModulo`.
 */
export function useModulosDelTenant(
  tipo: TipoTenant,
  id: string
): Bloques & { cargando: boolean; recargar: () => Promise<void> } {
  const [leido, setLeido] = useState<{ clave: string; bloques: Bloques } | null>(null);
  const [cargando, setCargando] = useState(true);
  // Solo la última lectura pedida escribe: una respuesta tardía no pisa a la nueva.
  const pedido = useRef(0);
  const clave = `${tipo}:${id}`;

  const recargar = useCallback(async () => {
    const este = ++pedido.current;
    setCargando(true);
    const [modulos, suscripciones, correos, avisos] = await Promise.all([
      bloque('módulos', () => getModulosDelTenant(tipo, id)),
      bloque('suscripciones', () => getSuscripcionesDeModulos(tipo, id)),
      bloque('correos', () => getUltimosCorreos(tipo, id)),
      bloque('avisos programados', () => getAvisos(tipo, id)),
    ]);
    if (este !== pedido.current) return;
    setLeido({ clave: `${tipo}:${id}`, bloques: { modulos, suscripciones, correos, avisos } });
    setCargando(false);
  }, [tipo, id]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  // Los datos de otro tenant no se muestran mientras llegan los nuevos.
  const actual = leido?.clave === clave ? leido.bloques : null;
  return { ...(actual ?? SIN_LEER), cargando: cargando || !actual, recargar };
}
