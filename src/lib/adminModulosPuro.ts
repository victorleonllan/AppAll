// Spec 211 — la parte pura del admin de módulos. Aparte de `adminModulos.ts` porque
// ese importa Supabase (y con él `react-native`), que `tsx` no puede cargar.

import { esPro, esProSinVencimiento, fechaLargaPro } from './pro';

export interface EstadoDelModulo {
  texto: string;
  /** El módulo mismo está vigente (hay algo que «Quitar»). El Pro anterior no cuenta:
   * eso se pregunta con `esPro`. */
  vigente: boolean;
}

/** Los textos de `ModulosDelTenant` de la web (W-376). `hasta` es la fecha del módulo y
 * `proHasta` la del Pro anterior, que abre los tres. */
export function estadoDelModulo({
  hasta,
  proHasta,
}: {
  hasta?: string | null;
  proHasta?: string | null;
}): EstadoDelModulo {
  const vigente = Boolean(hasta) && new Date(hasta!) > new Date();
  if (vigente) return { texto: `Activo hasta el ${fechaLargaPro(hasta!)}`, vigente };

  const tenant = { sonopolisProHasta: proHasta };
  if (esPro(tenant)) {
    const cuando = esProSinVencimiento(tenant) ? 'sin vencimiento' : `hasta el ${fechaLargaPro(proHasta!)}`;
    return { texto: `Abierto por el Pro anterior, ${cuando}`, vigente };
  }
  return { texto: hasta ? `Venció el ${fechaLargaPro(hasta)}` : 'Sin módulo', vigente };
}

/** Lo escrito en un campo de cupo: `null` = sin tope (vacío), un entero ≥ 0, o
 * `undefined` si no sirve (negativo, decimal o texto). */
export function leerCupo(texto: string): number | null | undefined {
  const limpio = texto.trim();
  if (limpio === '') return null;
  if (!/^\d+$/.test(limpio)) return undefined;
  const n = Number(limpio);
  return Number.isSafeInteger(n) ? n : undefined;
}
