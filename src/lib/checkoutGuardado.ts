// Spec 217 — la URL del checkout de una compra, para reabrirlo desde «Pago pendiente» (W-358).
// En web vive en `sessionStorage`; en nativo, en `AsyncStorage`. Ninguna función lanza: sin
// almacenamiento no hay botón de reabrir y queda el WhatsApp.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { claveCheckout, esCheckoutValido } from './pagoPendiente';

/** En web escribe antes de devolver la promesa: se puede llamar sin `await` para no perder
 * el gesto del usuario antes de `window.open`. */
export async function guardarCheckout(
  ticketId: string | null | undefined,
  url: string | null | undefined,
): Promise<void> {
  if (!ticketId || !url) return;
  try {
    if (Platform.OS === 'web') sessionStorage.setItem(claveCheckout(ticketId), url);
    else await AsyncStorage.setItem(claveCheckout(ticketId), url);
  } catch {
    // Sin almacenamiento no hay botón; queda el WhatsApp.
  }
}

export async function leerCheckout(ticketId: string | null | undefined): Promise<string | null> {
  if (!ticketId) return null;
  try {
    const clave = claveCheckout(ticketId);
    const url =
      Platform.OS === 'web' ? sessionStorage.getItem(clave) : await AsyncStorage.getItem(clave);
    return esCheckoutValido(url) ? url : null;
  } catch {
    return null;
  }
}

/** En nativo no hay cierre de pestaña que limpie: se borra cuando el pago deja de estar
 * pendiente. */
export async function borrarCheckout(ticketId: string | null | undefined): Promise<void> {
  if (!ticketId) return;
  try {
    if (Platform.OS === 'web') sessionStorage.removeItem(claveCheckout(ticketId));
    else await AsyncStorage.removeItem(claveCheckout(ticketId));
  } catch {
    // Si no se puede borrar, la URL queda sin uso: la pantalla solo la ofrece en `pending`.
  }
}
