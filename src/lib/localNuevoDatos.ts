/**
 * Spec 218 — la parte pura de `localNuevo.ts`, aparte porque ese módulo arrastra el
 * cliente de Supabase y `tsx` no lo puede cargar. Port de las funciones puras de
 * sonopolisWeb/components/LocalNuevo.js (W-367).
 */
import type { VenueType } from '../types';

export interface LocalNuevoDatos {
  nombre: string;
  tipo: VenueType | '';
  direccion: string;
  comuna: string;
  telefono: string;
  instagram: string;
  pais: string;
  correo: string; // para invitar al dueño; no es un dato del local
}

export function localNuevoVacio(pais: string): LocalNuevoDatos {
  return {
    nombre: '',
    tipo: '',
    direccion: '',
    comuna: '',
    telefono: '',
    instagram: '',
    pais,
    correo: '',
  };
}

export function faltanDatosLocalNuevo(l: LocalNuevoDatos): boolean {
  return !l.nombre.trim() || !l.direccion.trim() || !l.tipo;
}
