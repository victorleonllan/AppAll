// Spec 211 — lo que el admin de la app lee y cambia de los módulos de Pro (tablas y
// funciones de W-368). Port de sonopolisWeb/libs/data/adminModulos.js (W-376) y de las
// escrituras de admin de libs/data/modulosPro.js (W-370). Todo va con la sesión del
// admin: el permiso lo decide Postgres, no este archivo.

import { supabase } from './supabase';
import { faltaMigracion } from './modulosProDatos';
import type { TipoTenant } from './adminPro';
import type { ClaveModulo, ModulosActivos } from './modulosPro';

export { estadoDelModulo, leerCupo, type EstadoDelModulo } from './adminModulosPuro';

/** Un bloque de pantalla: lo leído, o por qué no se pudo leer. */
export type Bloque<T> = { datos: T; error?: undefined } | { error: string; datos?: undefined };

export const FALTA_MIGRACION = 'Falta aplicar la migración W-368';

// Columna que no existe (Postgres y PostgREST); tabla y función las ve `faltaMigracion`.
const SIN_COLUMNA = new Set(['42703', 'PGRST204']);

/** Un bloque que no se puede leer no tumba la pantalla. */
export async function bloque<T>(nombre: string, leer: () => Promise<T>): Promise<Bloque<T>> {
  try {
    return { datos: await leer() };
  } catch (e: any) {
    console.error(`[adminModulos] ${nombre}:`, e?.message ?? e);
    return {
      error:
        faltaMigracion(e) || SIN_COLUMNA.has(e?.code)
          ? FALTA_MIGRACION
          : `No se pudo leer: ${e?.message ?? e}`,
    };
  }
}

// PostgREST corta cada respuesta en 1000 filas. `pedir()` arma una consulta nueva y
// ordenada por cada página.
const PAGINA = 1000;

async function todas(
  pedir: () => { range: (desde: number, hasta: number) => PromiseLike<{ data: any; error: any }> }
): Promise<any[]> {
  const filas: any[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await pedir().range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGINA) return filas;
  }
}

/** El día y el primer día del mes en UTC, igual que cuentan los cupos. */
function hoyUTC() {
  const dia = new Date().toISOString().slice(0, 10);
  return { dia, mes: `${dia.slice(0, 8)}01` };
}

// ── «Módulos Pro» ──────────────────────────────────────────────────────────────

export interface PrecioModulo {
  pais: string;
  modulo: ClaveModulo;
  precio: number;
  aLaVenta: boolean;
}

/** Todos los países. */
export async function getPreciosDeModulos(): Promise<PrecioModulo[]> {
  const { data, error } = await supabase
    .from('pro_modulos_precios')
    .select('pais, modulo, precio_mensual, a_la_venta');
  if (error) throw error;
  return ((data ?? []) as any[]).map((f) => ({
    pais: f.pais,
    modulo: f.modulo,
    precio: Number(f.precio_mensual),
    aLaVenta: f.a_la_venta,
  }));
}

export interface PaisCobro {
  pais: string;
  moneda: string;
  /** El cobro en ese país está encendido. */
  activo: boolean;
}

export async function getPaisesDeCobro(): Promise<PaisCobro[]> {
  const { data, error } = await supabase
    .from('paises_cobro')
    .select('pais, moneda, activo')
    .order('pais');
  if (error) throw error;
  return (data ?? []) as PaisCobro[];
}

export type ClaveCupo = 'correo_gratis' | 'correo_gratis_total' | 'correo_mailing' | 'whatsapp';
export type CampoCupo = 'diario' | 'mensual';
/** `null` es sin tope. */
export type Cupo = Record<CampoCupo, number | null>;
export type Cupos = Partial<Record<ClaveCupo, Cupo>>;

/** Las cuatro claves de `pro_cupos`, con los textos de `/admin/modulos`. */
export const CUPOS: { clave: ClaveCupo; titulo: string; explicacion: string; campos: CampoCupo[] }[] = [
  {
    clave: 'correo_gratis',
    titulo: 'Correo gratis por local o banda',
    explicacion: 'Cada local o banda sin Pro Mailing.',
    campos: ['diario', 'mensual'],
  },
  {
    clave: 'correo_gratis_total',
    titulo: 'Correo gratis de toda la plataforma',
    explicacion: 'Todos los que no tienen módulo, juntos: así las entradas siempre tienen correos.',
    campos: ['diario', 'mensual'],
  },
  {
    clave: 'correo_mailing',
    titulo: 'Correo con Pro Mailing',
    explicacion: 'Cada local o banda con Pro Mailing.',
    campos: ['diario', 'mensual'],
  },
  {
    clave: 'whatsapp',
    titulo: 'WhatsApp con Pro WhatsApp',
    explicacion: 'Mensajes de cada local o banda con Pro WhatsApp. Se cuentan por mes.',
    campos: ['mensual'],
  },
];

export async function getCuposDeModulos(): Promise<Cupos> {
  const { data, error } = await supabase.from('pro_cupos').select('clave, diario, mensual');
  if (error) throw error;
  return Object.fromEntries(
    ((data ?? []) as any[]).map((f) => [f.clave, { diario: f.diario, mensual: f.mensual }])
  );
}

export type TenantsPorModulo = Record<ClaveModulo, { total: number; porProAnterior: number }>;

/**
 * Cuántos locales y bandas tienen abierto cada módulo: por el módulo mismo o por el Pro
 * anterior, que abre los tres. `porProAnterior` son los que no tienen fila vigente.
 */
export async function getTenantsPorModulo(claves: ClaveModulo[]): Promise<TenantsPorModulo> {
  const ahora = new Date().toISOString();

  const [activos, locales, bandas] = await Promise.all([
    todas(() =>
      supabase
        .from('pro_modulos_activos')
        .select('tenant_type, tenant_id, modulo')
        .gt('hasta', ahora)
        .order('tenant_type')
        .order('tenant_id')
        .order('modulo')
    ),
    todas(() => supabase.from('venues').select('id').gt('sonopolis_pro_hasta', ahora).order('id')),
    todas(() =>
      supabase
        .from('profiles')
        .select('id')
        .gt('sonopolis_pro_hasta', ahora)
        .eq('role', 'musician')
        .order('id')
    ),
  ]);

  const proAnterior = [
    ...locales.map((v) => `venue:${v.id}`),
    ...bandas.map((p) => `musician:${p.id}`),
  ];

  return Object.fromEntries(
    claves.map((clave) => {
      const conModulo = new Set(
        activos.filter((f) => f.modulo === clave).map((f) => `${f.tenant_type}:${f.tenant_id}`)
      );
      const porProAnterior = proAnterior.filter((t) => !conModulo.has(t)).length;
      return [clave, { total: conModulo.size + porProAnterior, porProAnterior }];
    })
  ) as TenantsPorModulo;
}

export type UsoCorreo = Record<'gratis' | 'mailing', { hoy: number; mes: number }>;

/** Correos de toda la plataforma. */
export async function getUsoCorreoPlataforma(): Promise<UsoCorreo> {
  const { dia, mes } = hoyUTC();
  const filas = await todas(() =>
    supabase
      .from('correo_uso')
      .select('dia, plan, enviados')
      .gte('dia', mes)
      .order('tenant_type')
      .order('tenant_id')
      .order('dia')
      .order('plan')
  );
  const uso: UsoCorreo = { gratis: { hoy: 0, mes: 0 }, mailing: { hoy: 0, mes: 0 } };
  for (const f of filas) {
    const plan = uso[f.plan as keyof UsoCorreo];
    plan.mes += f.enviados;
    if (f.dia === dia) plan.hoy += f.enviados;
  }
  return uso;
}

// ── Ficha de un local o banda ──────────────────────────────────────────────────

/** Lo que hay en `pro_modulos_activos`, vigente o no. A diferencia de
 * `getModulosActivos` (spec 208), sin la migración lanza: el bloque lo dice. */
export async function getModulosDelTenant(tipo: TipoTenant, id: string): Promise<ModulosActivos> {
  const { data, error } = await supabase
    .from('pro_modulos_activos')
    .select('modulo, hasta')
    .eq('tenant_type', tipo)
    .eq('tenant_id', id);
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as any[]).map((f) => [f.modulo, f.hasta]));
}

export interface SuscripcionDeModulo {
  codigo: string;
  modulo: ClaveModulo;
  estado: string;
  monto: number;
  moneda: string;
  createdAt: string;
}

export type SuscripcionesDeModulos = Partial<Record<ClaveModulo, SuscripcionDeModulo>>;

/** La suscripción de cada módulo. Gana la que está cobrando; si no hay, la más nueva. */
export async function getSuscripcionesDeModulos(
  tipo: TipoTenant,
  id: string
): Promise<SuscripcionesDeModulos> {
  const { data, error } = await supabase
    .from('pro_suscripciones')
    .select('codigo, modulo, estado, monto, moneda, created_at')
    .eq('tenant_type', tipo)
    .eq('tenant_id', id)
    .not('modulo', 'is', null)
    .neq('estado', 'anulado')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const cobrando = (estado: string) => estado === 'activa' || estado === 'pausada';
  const porModulo: SuscripcionesDeModulos = {};
  for (const s of (data ?? []) as any[]) {
    const clave = s.modulo as ClaveModulo;
    const elegida = porModulo[clave];
    if (!elegida || (cobrando(s.estado) && !cobrando(elegida.estado))) {
      porModulo[clave] = {
        codigo: s.codigo,
        modulo: clave,
        estado: s.estado,
        monto: Number(s.monto),
        moneda: s.moneda,
        createdAt: s.created_at,
      };
    }
  }
  return porModulo;
}

export interface CorreoReciente {
  id: string;
  asunto: string;
  destinatarios: number;
  /** En cola para los días siguientes. */
  pendientes: number;
  estado: string;
  createdAt: string;
}

const ULTIMOS = 5;

export async function getUltimosCorreos(tipo: TipoTenant, id: string): Promise<CorreoReciente[]> {
  const { data, error } = await supabase
    .from('crm_correos')
    .select('id, asunto, destinatarios, pendientes, estado, created_at')
    .eq('tenant_type', tipo)
    .eq('tenant_id', id)
    .order('created_at', { ascending: false })
    .limit(ULTIMOS);
  if (error) throw error;
  return ((data ?? []) as any[]).map((f) => ({
    id: f.id,
    asunto: f.asunto,
    destinatarios: f.destinatarios,
    pendientes: f.pendientes,
    estado: f.estado,
    createdAt: f.created_at,
  }));
}

// ── Escrituras (lanzan siempre) ────────────────────────────────────────────────

/** `dias` > 0 suma; 0 apaga. Devuelve la nueva fecha (ISO). */
export async function darModulo(
  tipo: TipoTenant,
  id: string,
  modulo: ClaveModulo,
  dias: number
): Promise<string> {
  const { data, error } = await supabase.rpc('admin_dar_modulo', {
    p_tenant_type: tipo,
    p_tenant_id: id,
    p_modulo: modulo,
    p_dias: dias,
  });
  if (error) throw error;
  return data as string;
}

/** Precio mensual de un módulo en un país y si está a la venta. */
export async function guardarPrecioModulo(
  pais: string,
  modulo: ClaveModulo,
  precio: number,
  aLaVenta: boolean
): Promise<void> {
  const { error } = await supabase.rpc('admin_modulo_precio', {
    p_pais: pais,
    p_modulo: modulo,
    p_precio: precio,
    p_a_la_venta: aLaVenta,
  });
  if (error) throw error;
}

/** Solo claves que ya existen. */
export async function guardarCupo(
  clave: ClaveCupo,
  diario: number | null,
  mensual: number | null
): Promise<void> {
  const { error } = await supabase.rpc('admin_cupo', {
    p_clave: clave,
    p_diario: diario,
    p_mensual: mensual,
  });
  if (error) throw error;
}
