import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { mapEventoFromDB } from '../context/EventosContext';
import { supabase } from '../lib/supabase';
import { ErrorApiWeb } from '../lib/apiWeb';
import { tieneModulo } from '../lib/modulosPro';
import {
  AvisoProgramado,
  CupoWhatsApp,
  cancelarProgramado,
  getProgramados,
  programarAviso,
} from '../lib/whatsappProgramados';
import type { Evento } from '../types';
import { resolverTenantDelEvento, TenantCrm, TipoTenant } from './useTenantCrm';
import { contarPorSegmento } from './useContactosCrm';
import { mensajeApiWeb } from './useCorreoCrm';
import type { SegmentoBroadcast } from './useAvisoWhatsApp';

const MARGEN_EVENTO_MS = 10 * 60_000;

export type ResultadoProgramar =
  | { tipo: 'ok' }
  | { tipo: 'no_conectado'; mensaje: string }
  | { tipo: 'error'; mensaje: string };

interface Leido {
  clave: string;
  disponible: boolean;
  avisos: AvisoProgramado[];
  cupo: CupoWhatsApp | null;
  eventos: Evento[];
  conteos: Record<SegmentoBroadcast, number> | null;
  error: string | null;
}

/**
 * Los mismos filtros que `SeccionWhatsApp` de la web (W-375), que son los que exige el
 * `POST`: la sesión es `owner` del evento, publicado, a más de 10 minutos, y la lista del
 * evento es la de este tenant.
 */
async function leerEventos(userId: string, tipo: TipoTenant, tenantId: string): Promise<Evento[]> {
  const equipo = await supabase
    .from('event_collaborators')
    .select('event_id')
    .eq('user_id', userId)
    .eq('role', 'owner');
  if (equipo.error) throw equipo.error;
  const ids: string[] = (equipo.data ?? []).map((c: any) => c.event_id);
  if (ids.length === 0) return [];

  const { data, error } = await supabase
    .from('events')
    .select('*')
    .in('id', ids)
    .eq('status', 'published')
    .gt('comienza_at', new Date(Date.now() + MARGEN_EVENTO_MS).toISOString())
    .order('comienza_at', { ascending: true });
  if (error) throw error;

  const eventos: Evento[] = (data ?? []).map(mapEventoFromDB);
  const duenos = await Promise.all(eventos.map((e) => resolverTenantDelEvento(e)));
  return eventos.filter((_, i) => duenos[i]?.tipo === tipo && duenos[i]?.id === tenantId);
}

/** `null` si falla, para que la pantalla no diga 0. */
async function leerConteos(
  tipo: TipoTenant,
  tenantId: string
): Promise<Record<SegmentoBroadcast, number> | null> {
  const { data, error } = await supabase
    .from('crm_contactos')
    .select('origenes, acepta_whatsapp')
    .eq('tenant_type', tipo)
    .eq('tenant_id', tenantId);
  if (error) {
    console.error('[useProgramarWhatsApp] no se pudieron contar los contactos:', error.message);
    return null;
  }
  return contarPorSegmento(
    ((data ?? []) as any[]).map((f) => ({
      origenes: f.origenes ?? [],
      aceptaWhatsapp: f.acepta_whatsapp ?? false,
    }))
  );
}

/**
 * Spec 210 — lo que necesita la pantalla para programar avisos de WhatsApp. Sin tenant o
 * sin el módulo `whatsapp` no consulta nada. `eventos` viene sin los que ya tienen un
 * aviso vivo: la base admite uno por evento.
 */
export function useProgramarWhatsApp(tenant: TenantCrm | null): {
  cargando: boolean;
  error: string | null;
  disponible: boolean;
  avisos: AvisoProgramado[];
  cupo: CupoWhatsApp | null;
  eventos: Evento[];
  conteos: Record<SegmentoBroadcast, number> | null;
  recargar: () => Promise<void>;
  programar: (p: {
    eventoId: string;
    segmento: SegmentoBroadcast;
    programadoPara: string;
  }) => Promise<ResultadoProgramar>;
  cancelar: (id: string) => Promise<ResultadoProgramar>;
  ocupado: boolean;
} {
  const { user } = useAuth();
  const userId = user?.id;
  // `tenant` es un objeto nuevo en cada render: se depende solo de sus campos.
  const activo = Boolean(userId) && tieneModulo(tenant, 'whatsapp');
  const tipo = activo ? tenant!.tipo : null;
  const tenantId = activo ? tenant!.id : null;
  const clave = activo ? `${tipo}:${tenantId}:${userId}` : null;

  const [leido, setLeido] = useState<Leido | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Cada lectura toma un número; solo la última escribe el estado.
  const lectura = useRef(0);

  const recargar = useCallback(async () => {
    const turno = ++lectura.current;
    if (!clave || !userId || !tipo || !tenantId) return;

    const [lista, eventos, conteos] = await Promise.allSettled([
      getProgramados(tipo),
      leerEventos(userId, tipo, tenantId),
      leerConteos(tipo, tenantId),
    ]);
    if (turno !== lectura.current) return;

    if (lista.status === 'rejected') {
      console.error('[useProgramarWhatsApp] avisos:', lista.reason?.message ?? lista.reason);
    }
    if (eventos.status === 'rejected') {
      console.error('[useProgramarWhatsApp] eventos:', eventos.reason?.message ?? eventos.reason);
    }

    setLeido((antes) => {
      // Lo que ya estaba en pantalla se queda si esta relectura falla.
      const previo = antes?.clave === clave ? antes : null;
      return {
        clave,
        disponible: lista.status === 'fulfilled' ? lista.value.disponible : previo?.disponible ?? true,
        avisos: lista.status === 'fulfilled' ? lista.value.avisos : previo?.avisos ?? [],
        cupo: lista.status === 'fulfilled' ? lista.value.cupo : previo?.cupo ?? null,
        eventos: eventos.status === 'fulfilled' ? eventos.value : previo?.eventos ?? [],
        conteos: conteos.status === 'fulfilled' ? conteos.value : null,
        error:
          lista.status === 'rejected'
            ? mensajeApiWeb(lista.reason, 'No pudimos leer tus avisos')
            : eventos.status === 'rejected'
              ? 'No pudimos leer tus eventos'
              : null,
      };
    });
  }, [clave, userId, tipo, tenantId]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  /** Escribe por la ruta de la web y siempre relee, haya salido bien o no. */
  const escribir = useCallback(
    async (accion: () => Promise<void>, respaldo: string): Promise<ResultadoProgramar> => {
      setOcupado(true);
      try {
        await accion();
        return { tipo: 'ok' };
      } catch (e) {
        // 503 = Kapso sin conectar, igual que en `useAvisoWhatsApp`.
        if (e instanceof ErrorApiWeb && e.status === 503) {
          return {
            tipo: 'no_conectado',
            mensaje: mensajeApiWeb(e, 'El aviso por WhatsApp todavía no está activo'),
          };
        }
        return { tipo: 'error', mensaje: mensajeApiWeb(e, respaldo) };
      } finally {
        await recargar();
        setOcupado(false);
      }
    },
    [recargar]
  );

  const programar = useCallback(
    (p: { eventoId: string; segmento: SegmentoBroadcast; programadoPara: string }) =>
      escribir(() => programarAviso(p), 'No se pudo programar el aviso'),
    [escribir]
  );

  const cancelar = useCallback(
    (id: string) => escribir(() => cancelarProgramado(id), 'No se pudo cancelar el aviso'),
    [escribir]
  );

  // Los datos de otro tenant o de otra sesión no se muestran mientras llegan los nuevos.
  const actual = clave !== null && leido?.clave === clave ? leido : null;
  const conAviso = new Set(
    (actual?.avisos ?? [])
      .filter((a) => a.estado === 'programado' || a.estado === 'enviando')
      .map((a) => a.eventoId)
  );

  return {
    cargando: clave !== null && !actual,
    error: actual?.error ?? null,
    disponible: actual?.disponible ?? true,
    avisos: actual?.avisos ?? [],
    cupo: actual?.cupo ?? null,
    eventos: (actual?.eventos ?? []).filter((e) => !conAviso.has(e.id)),
    conteos: actual?.conteos ?? null,
    recargar,
    programar,
    cancelar,
    ocupado,
  };
}
