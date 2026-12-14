-- Spec W-365 (sonopolisWeb) — El dueño del evento cambia su local.
-- Ver sonopolisWeb/specs/w365-datos-quien-edita-cambia-el-local.md
--
-- El mapa y «Cómo llegar» leen venues.lat/lng por events.venue_id: cambiar el local es cambiar
-- venue_id (y venue_name, que muestra la cartelera) y reasignar quién administra el evento.
-- La policy events_update solo mira can_edit_event, así que hasta hoy cualquier colaborador
-- podía escribir venue_id/venue_name a mano sin reasignar nada: la guardia del punto 2 lo cierra.
--
-- Solo el owner del evento y el admin de Sonópolis (decisión del 14-dic-2026, addenda del spec):
-- la función reparte permisos, así que un editor podría dejar de admin a una cuenta cómplice
-- moviendo el evento a su local.

-- 1. cambiar_local_evento ---------------------------------------------------------------------
create or replace function public.cambiar_local_evento(p_event uuid, p_venue uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ev        public.events%rowtype;
  v_nuevo     public.venues%rowtype;
  v_dueno_ant uuid;
  v_fila      public.events%rowtype;
begin
  -- El bloqueo también serializa con _reservar_ticket_shared: no nace una entrada entre la
  -- consulta de entradas de abajo y el cambio de país.
  select * into v_ev from public.events where id = p_event for update;
  if not found then
    raise exception 'no existe ese evento';
  end if;
  if public.event_role_of(p_event) is distinct from 'owner' and public.es_admin_sonopolis() is not true then
    raise exception 'no tienes permiso para editar este evento';
  end if;
  select * into v_nuevo from public.venues where id = p_venue;
  if not found then
    raise exception 'no existe ese local';
  end if;

  if v_ev.venue_id is not distinct from p_venue then
    return to_jsonb(v_ev);
  end if;

  select owner_id into v_dueno_ant from public.venues where id = v_ev.venue_id;

  if v_nuevo.pais is distinct from v_ev.pais then
    -- Misma condición que events_set_moneda (spec 100), preguntada antes para dar un error
    -- que se entienda.
    if exists (
      select 1 from public.tickets
       where evento_id = p_event and status in ('pending', 'completed')
    ) then
      raise exception 'el evento ya tiene entradas: no se puede mover a un local de otro país';
    end if;
    update public.events
       set venue_id = p_venue, venue_name = v_nuevo.name, pais = v_nuevo.pais
     where id = p_event
    returning * into v_fila;
  else
    update public.events
       set venue_id = p_venue, venue_name = v_nuevo.name
     where id = p_event
    returning * into v_fila;
  end if;

  -- El dueño del local anterior sale solo si no le queda otro motivo (creador, banda). Una
  -- fila owner/claim nunca se borra: solo 'venue_owner' o 'artist'.
  if v_dueno_ant is not null and not public._admin_sigue_en_evento(p_event, v_dueno_ant) then
    delete from public.event_collaborators
     where event_id = p_event and user_id = v_dueno_ant and source in ('venue_owner', 'artist');
  end if;

  -- Mismo insert que events_claim_owner (W-347).
  if v_nuevo.owner_id is not null and v_nuevo.owner_id <> v_ev.created_by then
    insert into public.event_collaborators (event_id, user_id, role, can_delete, source)
    values (p_event, v_nuevo.owner_id, 'admin', false, 'venue_owner')
    on conflict (event_id, user_id) do nothing;
  end if;

  -- Solo queda registro de lo que hace el admin de Sonópolis (W-341); el dueño edita lo suyo.
  if public.es_admin_sonopolis() then
    perform public._admin_registrar('events', p_event, 'editar',
      jsonb_build_object('venue_id', v_ev.venue_id, 'venue_name', v_ev.venue_name, 'pais', v_ev.pais),
      jsonb_build_object('venue_id', v_fila.venue_id, 'venue_name', v_fila.venue_name, 'pais', v_fila.pais));
  end if;

  return to_jsonb(v_fila);
end $$;

revoke all on function public.cambiar_local_evento(uuid, uuid) from public, anon;
grant execute on function public.cambiar_local_evento(uuid, uuid) to authenticated;

-- 2. Guardia del local ------------------------------------------------------------------------
-- security invoker a propósito: dentro de una función security definer (cambiar_local_evento,
-- admin_cambiar_local_evento) current_user es su dueño y pasa, igual que service_role y
-- postgres. Con definer, current_user sería siempre el dueño de este trigger.
create or replace function public.events_guard_local()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (new.venue_id is distinct from old.venue_id or new.venue_name is distinct from old.venue_name)
     and current_user in ('authenticated', 'anon') then
    raise exception 'el local del evento se cambia con cambiar_local_evento';
  end if;
  return new;
end $$;

revoke all on function public.events_guard_local() from public, anon, authenticated;

drop trigger if exists events_guard_local on public.events;
create trigger events_guard_local
  before update of venue_id, venue_name on public.events
  for each row execute function public.events_guard_local();
