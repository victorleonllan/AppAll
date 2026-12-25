// Spec 210 — cuándo se puede programar el aviso de WhatsApp de un evento y qué dice.
// Port de sonopolisWeb/libs/programarAviso.js (W-372), mismos mensajes y límites. La
// ruta de la web vuelve a validar: si las dos reglas difieren, la app ofrece fechas que
// el servidor rechaza. Puro: se prueba con `tsx` sin red.

import { PAIS_POR_DEFECTO, PAISES } from '../constants/paises';
import { URL_WEB } from '../constants/web';
import { formatearProgramada } from './redes/horario';

const MIN_MS = 60_000;
const DIA_MS = 86_400_000;

const MARGEN_MINIMO_MS = 10 * MIN_MS;
const HORIZONTE_MS = 90 * DIA_MS;
const HORA_DEL_AVISO = 12;

export type ClaveOpcion = 'semana' | 'tresDias' | 'unDia';

export interface OpcionDeFecha {
  clave: ClaveOpcion;
  etiqueta: string;
  programadoPara: string;
}

export interface EventoDelAviso {
  comienzaAt?: string | null;
  pais?: string | null;
  status?: string;
}

const OPCIONES: { clave: ClaveOpcion; etiqueta: string; dias: number }[] = [
  { clave: 'semana', etiqueta: 'Una semana antes', dias: 7 },
  { clave: 'tresDias', etiqueta: 'Tres días antes', dias: 3 },
  { clave: 'unDia', etiqueta: 'Un día antes', dias: 1 },
];

/** El huso del país del evento; sin país reconocido, el de Chile. */
export function zonaDelEvento(pais: string | null | undefined): string {
  return (PAISES[pais ?? ''] ?? PAISES[PAIS_POR_DEFECTO]).zonaHoraria;
}

const CIUDAD_DEL_HUSO: Record<string, string> = {
  'America/Santiago': 'Santiago',
  'America/Mexico_City': 'Ciudad de México',
};

export function ciudadDelHuso(zona: string): string {
  return CIUDAD_DEL_HUSO[zona] ?? zona;
}

/**
 * `null` si el aviso se puede programar para esa fecha; si no, el mensaje que ve la
 * persona. Sin hora de inicio no se puede saber si saldría antes del evento, y un
 * mensaje mandado no se deshace: se rechaza.
 */
export function validarProgramacion({
  programadoPara,
  evento,
  ahora = new Date(),
}: {
  programadoPara: string | null | undefined;
  evento: EventoDelAviso | null | undefined;
  ahora?: Date;
}): string | null {
  if (evento?.status === 'cancelled') return 'No se avisa de un evento cancelado';

  const desde = new Date(ahora).getTime();
  const cuando = programadoPara ? new Date(programadoPara).getTime() : NaN;
  if (!(cuando - desde >= MARGEN_MINIMO_MS)) {
    return 'Elige una fecha al menos 10 minutos después de ahora';
  }
  if (!evento?.comienzaAt || !(cuando < new Date(evento.comienzaAt).getTime())) {
    return 'El aviso tiene que salir antes de que empiece el evento';
  }
  if (cuando - desde > HORIZONTE_MS) return 'Elige una fecha dentro de los próximos 90 días';
  return null;
}

/** Fecha y hora de reloj en ese huso, leídas como si fueran UTC (para restarlas). */
function relojEn(instante: number, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(instante))
      .map((parte) => [parte.type, Number(parte.value)])
  ) as Record<string, number>;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** El instante de las 12:00, hora local, `dias` días de calendario antes del evento. */
function mediodiaAntes(comienzaAt: string, dias: number, timeZone: string): string {
  const local = new Date(relojEn(new Date(comienzaAt).getTime(), timeZone));
  const buscado = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() - dias,
    HORA_DEL_AVISO
  );
  return new Date(buscado - (relojEn(buscado, timeZone) - buscado)).toISOString();
}

/**
 * Las fechas sugeridas: una semana, tres días y un día antes, a las 12:00 en el huso del
 * país del evento. Solo las que todavía se pueden programar.
 */
export function opcionesDeFecha(
  evento: EventoDelAviso | null | undefined,
  ahora: Date = new Date()
): OpcionDeFecha[] {
  if (!evento?.comienzaAt) return [];
  const comienzaAt = evento.comienzaAt;
  const zona = zonaDelEvento(evento.pais);
  return OPCIONES.map(({ clave, etiqueta, dias }) => ({
    clave,
    etiqueta,
    programadoPara: mediodiaAntes(comienzaAt, dias, zona),
  })).filter(
    ({ programadoPara }) => validarProgramacion({ programadoPara, evento, ahora }) === null
  );
}

/** Copia de `WHATSAPP_TEMPLATES.eventoNuevo.texto` (sonopolisWeb/libs/constants.js). No
 * se edita: es la plantilla que Meta aprobó, y lo que se ve tiene que ser lo que llega. */
const TEXTO_EVENTO_NUEVO =
  'Nuevo evento en Sonópolis: {{artista}} en {{local}}, {{fecha}}. Entradas: {{link}}';

export function mensajeDelAviso({
  artista,
  local,
  fecha,
  eventoId,
}: {
  artista: string;
  local: string;
  fecha: string;
  eventoId: string;
}): string {
  const variables: Record<string, string> = {
    artista,
    local,
    fecha,
    link: `${URL_WEB}/cartelera/${eventoId}`,
  };
  return TEXTO_EVENTO_NUEVO.replace(/\{\{(\w+)\}\}/g, (_, nombre) => variables[nombre] ?? '');
}

/** Día y hora en el huso del evento, no en el del teléfono. */
export function cuandoEs(iso: string, pais: string | null | undefined): string {
  return formatearProgramada(iso, zonaDelEvento(pais));
}
