// Spec 209 — el cupo de correo del CRM: qué se le dice a la persona antes de mandar.
// Puro (los tipos llegan con `import type`, así corre con `tsx`). Port de
// `libs/correoCupo.js` (W-371), `components/modulos/CupoCorreo.js` y
// `components/RedactarCorreo.js` (W-375) de la web: los textos son los mismos.
import type { ColaCorreo, CupoCorreo } from '../hooks/useCorreoCrm';

const POCO_CUPO = 0.2; // bajo este resto la barra se pone amarilla

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const correos = (n: number) => (n === 1 ? 'correo' : 'correos');
const quedan = (n: number) => (n === 1 ? 'queda' : 'quedan');

/** El texto de por qué no salió. `mensual` y `usadosMes` vienen de `correo_cupo_estado`. */
export function mensajeCupo({
  motivo,
  plan,
  destinatarios,
  disponibles,
  mensual,
  usadosMes,
}: {
  motivo: 'lista_vacia' | 'espera' | 'cola' | 'cupo';
  plan: CupoCorreo['plan'];
  destinatarios: number;
  disponibles: number;
  mensual: number | null;
  usadosMes: number;
}): string {
  if (motivo === 'lista_vacia') return 'Nadie en esa lista todavía';
  if (motivo === 'espera') return 'Ya mandaste un correo en las últimas 24 horas';
  if (motivo === 'cola') {
    return 'Todavía tienes un correo saliendo. Cuando termine puedes mandar otro.';
  }
  if (plan === 'mailing') return 'Ya usaste tus correos de hoy. Mañana puedes mandar de nuevo.';

  // Si queda menos que lo que sobra del mes propio, lo que frena es el total del día.
  const periodo = mensual != null && disponibles >= mensual - usadosMes ? 'este mes' : 'hoy';
  return (
    `Tu lista tiene ${plural(destinatarios, 'persona', 'personas')} y te quedan ` +
    `${plural(disponibles, 'correo gratis', 'correos gratis')} ${periodo}. ` +
    'Con Sonópolis Pro Mailing mandas 100 al día.'
  );
}

/** La línea y la barra del cupo. `null` sin tope: no hay nada que contar. */
export function resumenCupo(cupo: CupoCorreo): { texto: string; porcentaje: number; poco: boolean } | null {
  const mailing = cupo.plan === 'mailing';
  const total = mailing ? cupo.diario : cupo.mensual;
  if (total == null) return null;

  const { disponibles } = cupo;
  const usados = mailing ? cupo.usadosHoy : cupo.usadosMes;
  // En gratis también hay un total diario de todos los tenants: si queda menos que
  // lo que sobra del mes propio, lo que frena es el día (como en `mensajeCupo`).
  const frenaElDia = !mailing && disponibles < total - usados;
  const texto = mailing
    ? `Hoy te ${quedan(disponibles)} ${disponibles} de ${total} correos`
    : frenaElDia
      ? `Hoy te ${quedan(disponibles)} ${disponibles} ${correos(disponibles)} gratis`
      : `Te ${quedan(disponibles)} ${disponibles} de ${total} correos gratis este mes`;
  return {
    texto,
    porcentaje: total > 0 ? Math.min(100, Math.round((usados / total) * 100)) : 100,
    poco: disponibles <= total * POCO_CUPO,
  };
}

/**
 * Qué pasa con esta lista antes de mandarla. Gratis: sale entera o no sale
 * (`bloqueo`). Mailing: sale lo de hoy y sigue otro día (`partido`). Con un correo
 * en cola no hay texto: el botón lo bloquea la cola.
 */
export function planDeEnvio({
  cupo,
  cola,
  destinatarios,
}: {
  cupo: CupoCorreo | null | undefined;
  cola: ColaCorreo | null | undefined;
  destinatarios: number;
}): { mailing: boolean; bloqueo: string | null; partido: string | null } {
  const mailing = cupo?.plan === 'mailing';
  const nada = { mailing, bloqueo: null, partido: null };
  if (!cupo || cola || !(destinatarios > cupo.disponibles)) return nada;

  if (!mailing || cupo.disponibles === 0) {
    return { ...nada, bloqueo: mensajeCupo({ ...cupo, motivo: 'cupo', destinatarios }) };
  }
  if (!(cupo.disponibles > 0)) return nada;

  const hoy = `Hoy ${cupo.disponibles === 1 ? 'sale' : 'salen'} ${cupo.disponibles} y el resto en `;
  // Sin tope diario no hay cuántos días calcular (la web divide igual).
  if (cupo.diario == null) return { ...nada, partido: `${hoy}los próximos días` };
  const dias = Math.ceil((destinatarios - cupo.disponibles) / cupo.diario);
  return { ...nada, partido: `${hoy}${dias === 1 ? 'el próximo día' : `los próximos ${dias} días`}` };
}
