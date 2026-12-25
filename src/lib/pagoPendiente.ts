// Spec 217 — reglas puras de la pantalla de pago pendiente. Port de
// sonopolisWeb/libs/pagoPendiente.js (W-357, W-358, W-359). Sin React ni almacenamiento:
// guardar y leer la URL vive en ./checkoutGuardado.

import { MENSAJE_SOPORTE_COMPRA, SOPORTE_WHATSAPP_NUMERO } from '../constants/soporte';

/**
 * W-357 — link de WhatsApp para pedir ayuda con una compra. El mensaje nombra el evento y
 * los 8 primeros caracteres del ticket, con los que Sonópolis encuentra la compra en la base.
 */
export function urlAyudaCompra({
  artista,
  ticketId,
}: { artista?: string | null; ticketId?: string | null } = {}): string {
  const evento = artista ? ` para ${artista}` : '';
  const compra = ticketId ? ` (compra ${ticketId.slice(0, 8)})` : '';
  const mensaje = MENSAJE_SOPORTE_COMPRA.replace('entradas', `entradas${evento}`) + compra;
  return `https://wa.me/${SOPORTE_WHATSAPP_NUMERO}?text=${encodeURIComponent(mensaje)}`;
}

/** Clave donde queda guardado el checkout de una compra, la misma que usa la web. */
export function claveCheckout(ticketId: string): string {
  return `sonopolis:checkout:${ticketId}`;
}

/** Solo `https://`: lo que se lee del almacenamiento se abre tal cual. */
export function esCheckoutValido(url: unknown): url is string {
  return typeof url === 'string' && url.startsWith('https://');
}

export type DestinoReabrirPago =
  | { tipo: 'checkout'; url: string }
  | { tipo: 'evento'; eventoId: string };

/**
 * W-359 — a dónde lleva el botón de «Pago pendiente». Con la URL guardada, reabre ese mismo
 * pago. Sin ella vuelve al evento sin comprar solo (podría cobrar otra cosa). Sin ninguno,
 * no hay botón.
 */
export function destinoReabrirPago({
  checkoutUrl,
  eventoId,
}: { checkoutUrl?: string | null; eventoId?: string | null } = {}): DestinoReabrirPago | null {
  if (checkoutUrl) return { tipo: 'checkout', url: checkoutUrl };
  if (eventoId) return { tipo: 'evento', eventoId };
  return null;
}
