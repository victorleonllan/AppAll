/**
 * Spec 218 — crear un local nuevo con su dirección y su pin. Port de
 * `crearLocalConUbicacion` de sonopolisWeb/libs/data/venues.js (W-366). No valida
 * campos: eso sigue en quien llama (`faltanDatosLocalNuevo`), con sus mensajes.
 */
import { crearDireccion } from '../hooks/useDireccionesVenue';
import type { Venue, VenueType } from '../types';
import type { LocalNuevoDatos } from './localNuevoDatos';
import type { Punto } from './ubicacion';

export { faltanDatosLocalNuevo, localNuevoVacio } from './localNuevoDatos';
export type { LocalNuevoDatos } from './localNuevoDatos';

/**
 * El local se creó y un paso posterior falló. Quien llama deja `venue` elegido para
 * reintentar sin crearlo dos veces.
 */
export class ErrorLocalNuevo extends Error {
  venue: Venue;
  causa: unknown;

  constructor(venue: Venue, causa: unknown) {
    super((causa as { message?: string } | null)?.message ?? 'No se pudo guardar la dirección del local');
    this.name = 'ErrorLocalNuevo';
    this.venue = venue;
    this.causa = causa;
  }
}

/** `createVenue` y `guardarUbicacionLocal` son los de `useVenues()`. */
export async function crearLocalConUbicacion({
  datos,
  ubicacion,
  ownerId,
  createVenue,
  guardarUbicacionLocal,
}: {
  datos: LocalNuevoDatos;
  /** `null` es «Continuar sin ubicación», solo donde no hay mapa. */
  ubicacion: Punto | null;
  ownerId: string;
  createVenue: (venue: Omit<Venue, 'id'> & { ownerId: string }) => Promise<Venue>;
  guardarUbicacionLocal: (venueId: string, punto: Punto) => Promise<Venue>;
}): Promise<Venue> {
  // `address` no va a `createVenue`: entra por `venue_addresses` y el trigger de
  // W-062 escribe `venues.address`.
  const venue = await createVenue({
    name: datos.nombre.trim(),
    type: datos.tipo as VenueType,
    pais: datos.pais,
    telefono: datos.telefono.trim() || undefined,
    instagram: datos.instagram.trim() || undefined,
    ownerId,
    ...(ubicacion ? { lat: ubicacion.lat, lng: ubicacion.lng } : {}),
  });

  try {
    await crearDireccion(venue.id, {
      address: datos.direccion,
      comuna: datos.comuna.trim() || null,
      lat: ubicacion?.lat,
      lng: ubicacion?.lng,
    });
    // Se vuelve a guardar después de la dirección: el trigger de W-062 copia a
    // `venues` las coordenadas de la dirección activa (W-340).
    return ubicacion ? await guardarUbicacionLocal(venue.id, ubicacion) : venue;
  } catch (e) {
    throw new ErrorLocalNuevo(venue, e);
  }
}
