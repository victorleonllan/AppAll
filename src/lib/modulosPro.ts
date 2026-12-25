// Spec 208 — los módulos de Sonópolis Pro: qué es cada uno y quién lo tiene. Port de
// sonopolisWeb/libs/modulosPro.js (W-370), mismos textos y misma regla. Puro: se prueba
// con `tsx` sin red.

import { esPro, GRACIA_MS } from './pro';

export type ClaveModulo = 'mailing' | 'whatsapp' | 'redes';

/** `{ clave: iso }` con lo que hay en `pro_modulos_activos`, vigente o no. */
export type ModulosActivos = Partial<Record<ClaveModulo, string>>;

export interface ModuloPro {
  clave: ClaveModulo;
  nombre: string;
  corto: string;
  /** Nombre de Ionicons. */
  icono: 'mail-outline' | 'logo-whatsapp' | 'megaphone-outline';
  resumen: string;
  funciones: string[];
}

/** En el orden en que se muestran. */
export const MODULOS_PRO: ModuloPro[] = [
  {
    clave: 'mailing',
    nombre: 'Sonópolis Pro Mailing',
    corto: 'Pro Mailing',
    icono: 'mail-outline',
    resumen: 'Más correos para escribirle a tu público',
    funciones: [
      '100 correos al día reservados para ti',
      'Si tu lista es más larga, el resto sale solo los días siguientes',
      'Escribes cuando quieras, sin esperar 24 horas entre un correo y otro',
      'Eliges a quién: compradores, seguidores o ambos',
    ],
  },
  {
    clave: 'whatsapp',
    nombre: 'Sonópolis Pro WhatsApp',
    corto: 'Pro WhatsApp',
    icono: 'logo-whatsapp',
    resumen: 'Avisos automáticos de tus eventos por WhatsApp',
    funciones: [
      'Programas el aviso de cada evento: una semana antes, tres días antes, un día antes o cuando elijas',
      'Llega solo a quienes aceptaron recibir WhatsApp',
      '100 mensajes al mes incluidos',
      'Ves el número de quienes lo dejaron',
    ],
  },
  {
    clave: 'redes',
    nombre: 'Sonópolis Pro Redes sociales',
    corto: 'Pro Redes sociales',
    icono: 'megaphone-outline',
    resumen: 'Publica tus eventos en tus redes desde Sonópolis',
    funciones: [
      'Conectas Instagram, Facebook y Threads',
      'Publicas al momento o lo dejas programado',
      'Una imagen para todas, con el mismo texto o uno distinto por red',
      'Ves qué se publicó y qué falló',
    ],
  },
];

type ConModulos =
  | { sonopolisProHasta?: string | null; modulosPro?: ModulosActivos }
  | null
  | undefined;

export function moduloPorClave(clave: string): ModuloPro | null {
  return MODULOS_PRO.find((m) => m.clave === clave) ?? null;
}

/**
 * Hasta cuándo tiene el módulo: la mayor entre la fecha del módulo y la del Pro anterior
 * (`sonopolisProHasta`, que abre los tres). Puede estar vencida; `null` si nunca tuvo
 * ninguna de las dos.
 */
export function hastaDelModulo(tenant: ConModulos, clave: ClaveModulo): string | null {
  if (!moduloPorClave(clave)) return null;
  const fechas = [tenant?.sonopolisProHasta, tenant?.modulosPro?.[clave]].filter(Boolean) as string[];
  if (fechas.length === 0) return null;
  return fechas.reduce((a, b) => (new Date(b) > new Date(a) ? b : a));
}

export function tieneModulo(tenant: ConModulos, clave: ClaveModulo): boolean {
  if (!moduloPorClave(clave)) return false;
  if (esPro(tenant)) return true;
  const hasta = tenant?.modulosPro?.[clave];
  return Boolean(hasta) && new Date(hasta!) > new Date();
}

/** ¿El acceso lo da el Pro anterior? Sí, salvo que el módulo llegue más lejos. */
export function cubiertoPorPro(tenant: ConModulos, clave: ClaveModulo): boolean {
  return esPro(tenant) && hastaDelModulo(tenant, clave) === tenant!.sonopolisProHasta;
}

/** El módulo del dueño (RPC `pro_mis_modulos`): su fecha y, si lo paga, su cobro. */
export interface MiModulo {
  hasta: string | null;
  suscripcionId: string | null;
  estado: string | null;
  monto: number | null;
  moneda: string | null;
  ultimoPagoAt: string | null;
  proximoCobroAt: string | null;
  canceladaAt: string | null;
}

export type MisModulos = Partial<Record<ClaveModulo, MiModulo>>;

/** El módulo si tiene un cobro que sigue corriendo en Mercado Pago; si no, `null`. */
export function cobroVivo(m: MiModulo | null | undefined): MiModulo | null {
  return m && (m.estado === 'activa' || m.estado === 'pausada') ? m : null;
}

/** La fecha (ISO) hasta la que queda el módulo si el dueño cancela ahora; `null` si
 * termina hoy. Activa: el fin del mes pagado. Pausada: sin la gracia (spec 161). */
export function fechaFinSiCancelaModulo(m: MiModulo, ahora: Date = new Date()): string | null {
  if (m.estado === 'activa' && m.proximoCobroAt) return m.proximoCobroAt;
  if (!m.hasta) return null;
  const fin = new Date(new Date(m.hasta).getTime() - GRACIA_MS);
  if (fin <= ahora) return null;
  return fin.toISOString();
}
