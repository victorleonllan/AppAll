import { useCallback, useEffect, useState } from 'react';
import { ErrorApiWeb, llamarApiWeb } from '../lib/apiWeb';
import { supabase } from '../lib/supabase';
import type { TipoTenant } from './useTenantCrm';

export type SegmentoCorreo = 'compradores' | 'seguidores' | 'ambos';

export interface CupoCorreo {
  plan: 'gratis' | 'mailing';
  diario: number | null;
  mensual: number | null;
  usadosHoy: number;
  usadosMes: number;
  disponibles: number;
  renuevaAt: string | null;
}

/** El correo que sigue saliendo en varios días (W-371). */
export interface ColaCorreo {
  id: string;
  asunto: string;
  enviados: number;
  pendientes: number;
}

export interface EstadoCorreo {
  conteos: { compradores: number; seguidores: number };
  ultimoEnvio: { createdAt: string; destinatarios: number; segmento: SegmentoCorreo } | null;
  proximoEnvio: string | null;
  // Spec 209 — opcionales a propósito: la web en producción todavía no los manda.
  cupo?: CupoCorreo | null;
  cola?: ColaCorreo | null;
}

export const MAX_ASUNTO_CORREO = 120;
export const MAX_CUERPO_CORREO = 3000;

/** Copia de `MOTIVOS` de `sonopolisWeb/libs/emails/correoCrm.js:34-37`: por qué le
 * llega el correo a cada persona (Ley 19.496, art. 28 B). */
export const MOTIVOS_CORREO: Record<'compradores' | 'seguidores', (nombre: string) => string> = {
  compradores: () => 'compraste una entrada para uno de sus shows',
  seguidores: (nombre) => `sigues a ${nombre} en Sonópolis`,
};

const ESPERA_ENTRE_ENVIOS_MS = 24 * 60 * 60 * 1000;

/**
 * Spec 149 — mensaje para la persona a partir de un error de `llamarApiWeb`. En las
 * rutas del CRM `codigo` es la frase del servidor («Ya mandaste un correo…»), no un
 * código; `HTTP <status>` significa que la ruta no trajo frase.
 */
export function mensajeApiWeb(e: unknown, respaldo: string): string {
  if (e instanceof ErrorApiWeb) {
    if (e.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
    if (e.codigo.startsWith('HTTP ')) return respaldo;
    return e.codigo;
  }
  return 'No pudimos conectar con Sonópolis. Revisa tu conexión e intenta de nuevo.';
}

/**
 * Spec 149 — conteos y envío del correo del CRM vía `/api/crm/correo` de la web (W-249).
 * Con `tipo === null` no pide nada: todavía no se sabe de quién es el CRM. El correo no
 * exige Pro (W-276); lo que frena es el cupo (spec 209).
 */
export function useCorreoCrm(tipo: TipoTenant | null): {
  estado: EstadoCorreo | null; cargando: boolean; error: string | null; enviando: boolean;
  enviar: (p: { segmento: SegmentoCorreo; asunto: string; cuerpo: string }) =>
    Promise<{ ok: true; enviados: number; enMuro?: boolean; enCola?: number } | { ok: false; mensaje: string }>;
  cancelarCola: () => Promise<{ ok: boolean; mensaje: string }>;
  cancelandoCola: boolean;
} {
  const [estado, setEstado] = useState<EstadoCorreo | null>(null);
  const [cargando, setCargando] = useState(tipo !== null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [cancelandoCola, setCancelandoCola] = useState(false);

  const pedirEstado = useCallback(
    () => llamarApiWeb<EstadoCorreo>(`/api/crm/correo?tenantType=${tipo}`),
    [tipo]
  );

  useEffect(() => {
    if (tipo === null) {
      setEstado(null);
      setCargando(false);
      setError(null);
      return;
    }
    let vigente = true;
    setCargando(true);
    setError(null);
    pedirEstado()
      .then((e) => {
        if (vigente) setEstado(e);
      })
      .catch((e) => {
        if (vigente) setError(mensajeApiWeb(e, 'No se pudo cargar el correo de tu CRM'));
      })
      .finally(() => {
        if (vigente) setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, [tipo, pedirEstado]);

  // Después de mandar o cancelar, el cupo y la cola cambian. Si la lectura falla se
  // queda lo que había: el servidor vuelve a comprobar todo en el siguiente envío.
  const releer = useCallback(async () => {
    try {
      setEstado(await pedirEstado());
    } catch (err) {
      console.error('[useCorreoCrm] no se pudo releer el estado:', (err as any)?.message ?? err);
    }
  }, [pedirEstado]);

  const enviar = useCallback(
    async (p: { segmento: SegmentoCorreo; asunto: string; cuerpo: string }) => {
      if (tipo === null) return { ok: false as const, mensaje: 'No se pudo mandar el correo' };
      setEnviando(true);
      try {
        // `enMuro` (spec 186): desde W-279 la ruta dice si el correo quedó también en el
        // muro; una web que todavía no lo manda lo deja en `undefined`.
        const data = await llamarApiWeb<{ enviados: number; enMuro?: boolean; enCola?: number }>('/api/crm/correo', {
          metodo: 'POST',
          cuerpo: { tenantType: tipo, segmento: p.segmento, asunto: p.asunto, cuerpo: p.cuerpo },
        });
        // Como RedactarCorreo.js de la web: el envío recién hecho y la próxima ventana a 24 h.
        const ahora = new Date();
        setEstado((prev) =>
          prev
            ? {
                ...prev,
                ultimoEnvio: { createdAt: ahora.toISOString(), destinatarios: data.enviados, segmento: p.segmento },
                // La espera de 24 h es solo del plan gratis (W-371).
                proximoEnvio:
                  prev.cupo?.plan === 'mailing'
                    ? null
                    : new Date(ahora.getTime() + ESPERA_ENTRE_ENVIOS_MS).toISOString(),
              }
            : prev
        );
        return { ok: true as const, enviados: data.enviados, enMuro: data.enMuro, enCola: data.enCola };
      } catch (e) {
        return { ok: false as const, mensaje: mensajeApiWeb(e, 'No se pudo mandar el correo') };
      } finally {
        // También tras un error: puede haber salido una parte (502) o faltar cupo (429),
        // y ErrorApiWeb pierde el `cupo` y el `proximoEnvio` de la respuesta.
        await releer();
        setEnviando(false);
      }
    },
    [tipo, releer]
  );

  const cancelarCola = useCallback(async () => {
    const id = estado?.cola?.id;
    if (!id) return { ok: false, mensaje: 'Ese correo ya no se puede cancelar' };
    setCancelandoCola(true);
    try {
      const { data, error: fallo } = await supabase.rpc('correo_cancelar_cola', { p_correo_id: id });
      if (fallo) throw fallo;
      return data
        ? { ok: true, mensaje: 'Listo. Lo que faltaba ya no se manda.' }
        : { ok: false, mensaje: 'Ese correo ya no se puede cancelar' };
    } catch (e) {
      return { ok: false, mensaje: (e as any)?.message ?? 'No se pudo cancelar el envío' };
    } finally {
      await releer();
      setCancelandoCola(false);
    }
  }, [estado?.cola?.id, releer]);

  return { estado, cargando, error, enviando, enviar, cancelarCola, cancelandoCola };
}
