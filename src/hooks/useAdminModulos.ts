import { useCallback, useEffect, useState } from 'react';
import {
  bloque,
  getCuposDeModulos,
  getPaisesDeCobro,
  getPreciosDeModulos,
  getTenantsPorModulo,
  getUsoCorreoPlataforma,
  type Bloque,
  type Cupos,
  type PaisCobro,
  type PrecioModulo,
  type TenantsPorModulo,
  type UsoCorreo,
} from '../lib/adminModulos';
import { MODULOS_PRO } from '../lib/modulosPro';

interface Bloques {
  precios: Bloque<PrecioModulo[]>;
  paises: Bloque<PaisCobro[]>;
  tenants: Bloque<TenantsPorModulo>;
  cupos: Bloque<Cupos>;
  usoCorreo: Bloque<UsoCorreo>;
}

// Antes de la primera lectura no hay datos que mostrar: un `datos` vacío diría «0».
const CARGANDO = { error: 'Cargando…' };
const SIN_LEER: Bloques = {
  precios: CARGANDO, paises: CARGANDO, tenants: CARGANDO, cupos: CARGANDO, usoCorreo: CARGANDO,
};

/**
 * Spec 211 — lo que `/admin/modulos` de la web muestra y la app puede leer con la sesión
 * del admin. Cada bloque falla por separado. Al recargar quedan los datos anteriores
 * hasta que llegan los nuevos.
 */
export function useAdminModulos(): Bloques & { cargando: boolean; recargar: () => Promise<void> } {
  const [bloques, setBloques] = useState<Bloques>(SIN_LEER);
  const [cargando, setCargando] = useState(true);

  const recargar = useCallback(async () => {
    setCargando(true);
    const [precios, paises, tenants, cupos, usoCorreo] = await Promise.all([
      bloque('precios', getPreciosDeModulos),
      bloque('países', getPaisesDeCobro),
      bloque('tenants', () => getTenantsPorModulo(MODULOS_PRO.map((m) => m.clave))),
      bloque('cupos', getCuposDeModulos),
      bloque('uso de correo', getUsoCorreoPlataforma),
    ]);
    setBloques({ precios, paises, tenants, cupos, usoCorreo });
    setCargando(false);
  }, []);

  useEffect(() => {
    recargar();
  }, [recargar]);

  return { ...bloques, cargando, recargar };
}
