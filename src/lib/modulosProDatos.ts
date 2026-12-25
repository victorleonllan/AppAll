import { supabase } from './supabase';
import { errorLegible, TipoTenant } from './adminPro';
import type { ClaveModulo, MisModulos, ModulosActivos } from './modulosPro';

/**
 * Spec 208 — los datos de los módulos de Pro (tablas y funciones de W-368). Port de
 * sonopolisWeb/libs/data/modulosPro.js (W-370). El permiso lo decide Postgres.
 *
 * La app tiene que funcionar antes de que la migración W-368 esté en la base: si la tabla
 * o la función no existe, las LECTURAS devuelven vacío y lo registran.
 *
 * No hay función para contratar: Pro no se vende en la app (specs 154 y 169).
 */

// Postgres: tabla / función que no existe. PostgREST: lo mismo desde su caché.
const SIN_MIGRACION = new Set(['42P01', '42883', 'PGRST205', 'PGRST202']);

export function faltaMigracion(error: unknown): boolean {
  const codigo = (error as { code?: string } | null | undefined)?.code;
  return Boolean(codigo) && SIN_MIGRACION.has(codigo!);
}

/** `data` de una lectura; `null` si la migración todavía no está en la base. */
function leer(nombre: string, { data, error }: { data: any; error: any }): any[] | null {
  if (!error) return data;
  if (!faltaMigracion(error)) throw error;
  console.error(`[modulosPro] ${nombre}: falta la migración de W-368 (${error.code})`);
  return null;
}

export async function getModulosActivos(tipo: TipoTenant, id: string): Promise<ModulosActivos> {
  const filas = leer(
    'pro_modulos_activos',
    await supabase
      .from('pro_modulos_activos')
      .select('modulo, hasta')
      .eq('tenant_type', tipo)
      .eq('tenant_id', id)
  );
  return Object.fromEntries((filas ?? []).map((f) => [f.modulo, f.hasta]));
}

/** `{}` para quien no es la cuenta dueña (RPC `pro_mis_modulos`). */
export async function getMisModulos(tipo: TipoTenant, id: string): Promise<MisModulos> {
  const filas = leer(
    'pro_mis_modulos',
    await supabase.rpc('pro_mis_modulos', { p_tenant_type: tipo, p_tenant_id: id })
  );
  return Object.fromEntries(
    (filas ?? []).map((f) => [
      f.modulo,
      {
        hasta: f.hasta,
        suscripcionId: f.suscripcion_id,
        estado: f.estado,
        monto: f.monto == null ? null : Number(f.monto),
        moneda: f.moneda,
        ultimoPagoAt: f.ultimo_pago_at,
        proximoCobroAt: f.proximo_cobro_at,
        canceladaAt: f.cancelada_at,
      },
    ])
  );
}

/** Cancela en Mercado Pago (Edge Function `cancelar-suscripcion-pro`). Un error se lanza
 * con el motivo del cuerpo. */
export async function cancelarModulo(
  tipo: TipoTenant,
  id: string,
  modulo: ClaveModulo
): Promise<{ hasta: string }> {
  const { data, error } = await supabase.functions.invoke('cancelar-suscripcion-pro', {
    body: { tenant_type: tipo, tenant_id: id, modulo },
  });
  if (error) throw await errorLegible(error);
  return { hasta: data.pro_hasta };
}
