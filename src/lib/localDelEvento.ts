/**
 * Spec 218 — reglas del cambio de local de un evento (sin Supabase y sin imports: se
 * prueban con `tsx`). Port de sonopolisWeb/libs/localDelEvento.js (W-366).
 */

export type EstadoUbicacionLocal = 'con-ubicacion' | 'sin-ubicacion-propio' | 'sin-ubicacion-ajeno';

/**
 * Si un local ya se ve en el mapa y, si no, si quien edita puede marcar su pin
 * (solo el dueño, `venues_update`). Misma regla que al crear el evento.
 * `lat`/`lng` se comparan contra `null`: un 0 es una coordenada válida.
 */
export function estadoUbicacionLocal(
  venue: { lat?: number | null; lng?: number | null; ownerId?: string | null } | null | undefined,
  userId: string | null | undefined,
): EstadoUbicacionLocal | null {
  if (!venue) return null;
  if (venue.lat != null && venue.lng != null) return 'con-ubicacion';
  return venue.ownerId === userId ? 'sin-ubicacion-propio' : 'sin-ubicacion-ajeno';
}

/**
 * Quién puede cambiar el local de un evento: su `owner` y el admin de Sonópolis.
 * Es la regla de `cambiar_local_evento` (W-365); acá solo decide qué se muestra.
 */
export function puedeCambiarLocal({
  rol,
  admin,
}: {
  rol: string | null | undefined;
  admin: boolean;
}): boolean {
  return Boolean(admin) || rol === 'owner';
}
