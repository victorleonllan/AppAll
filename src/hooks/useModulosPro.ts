import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { TipoTenant } from '../lib/adminPro';
import type { MisModulos, ModulosActivos } from '../lib/modulosPro';
import { getMisModulos, getModulosActivos } from '../lib/modulosProDatos';

const SIN_ACTIVOS: ModulosActivos = {};
const SIN_MIOS: MisModulos = {};

/** Spec 208 — los módulos para decidir un permiso: si la lectura falla quedan cerrados,
 * pero la pantalla nunca se cae. */
export async function leerModulosActivos(tipo: TipoTenant, id: string): Promise<ModulosActivos> {
  try {
    return await getModulosActivos(tipo, id);
  } catch (e: any) {
    console.error('[leerModulosActivos] no se pudieron leer los módulos:', e?.message ?? e);
    return SIN_ACTIVOS;
  }
}

/**
 * Spec 208 — solo los activos, para los hooks de tenant. `cargando` se deriva de la clave
 * leída y no de un estado aparte: así no hay un render con el `id` nuevo y los módulos
 * todavía cerrados.
 */
export function useModulosActivos(tipo: TipoTenant | null, id: string | null): {
  modulos: ModulosActivos; cargando: boolean;
} {
  const [leido, setLeido] = useState<{ clave: string; modulos: ModulosActivos } | null>(null);
  const clave = tipo && id ? `${tipo}:${id}` : null;

  useEffect(() => {
    if (!tipo || !id) return;
    let vigente = true;
    leerModulosActivos(tipo, id).then((modulos) => {
      if (vigente) setLeido({ clave: `${tipo}:${id}`, modulos });
    });
    return () => {
      vigente = false;
    };
  }, [tipo, id]);

  const listo = clave !== null && leido?.clave === clave;
  return { modulos: listo ? leido!.modulos : SIN_ACTIVOS, cargando: clave !== null && !listo };
}

interface ModulosProState {
  activos: ModulosActivos;
  mios: MisModulos;
  cargando: boolean;
  error: string | null;
  recargar: () => void;
}

/**
 * Spec 208 — los módulos de un local o banda: `activos` (fechas) y `mios` (con el cobro,
 * solo para la cuenta dueña). `id` nulo → sin consulta. Se leen por separado: si falla
 * uno, el otro igual llega.
 */
export function useModulosPro(tipo: TipoTenant, id: string | null): ModulosProState {
  const { user } = useAuth();
  const userId = user?.id;
  const [leido, setLeido] = useState<{
    clave: string; activos: ModulosActivos; mios: MisModulos; error: string | null;
  } | null>(null);
  const [cargando, setCargando] = useState(Boolean(id));
  const [vuelta, setVuelta] = useState(0);
  // Los datos de otro tenant o de otra sesión no se muestran mientras llegan los nuevos.
  const clave = id ? `${tipo}:${id}:${userId ?? ''}` : null;

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);

  useEffect(() => {
    if (!id) {
      setLeido(null);
      setCargando(false);
      return;
    }
    // Una respuesta que llega después de cambiar tenant o sesión no pisa la nueva.
    let vigente = true;
    setCargando(true);
    Promise.allSettled([getModulosActivos(tipo, id), getMisModulos(tipo, id)]).then(([a, m]) => {
      if (!vigente) return;
      const fallo = a.status === 'rejected' ? a : m.status === 'rejected' ? m : null;
      setLeido({
        clave: `${tipo}:${id}:${userId ?? ''}`,
        activos: a.status === 'fulfilled' ? a.value : SIN_ACTIVOS,
        mios: m.status === 'fulfilled' ? m.value : SIN_MIOS,
        error: fallo ? fallo.reason?.message ?? 'No se pudieron leer tus módulos' : null,
      });
      setCargando(false);
    });
    return () => {
      vigente = false;
    };
  }, [tipo, id, userId, vuelta]);

  const actual = clave !== null && leido?.clave === clave ? leido : null;
  return {
    activos: actual?.activos ?? SIN_ACTIVOS,
    mios: actual?.mios ?? SIN_MIOS,
    cargando: clave !== null && (cargando || !actual),
    error: actual?.error ?? null,
    recargar,
  };
}
