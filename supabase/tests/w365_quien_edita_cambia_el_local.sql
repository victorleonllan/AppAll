-- Pruebas de W-365 (quien edita el evento cambia su local).
-- Ver sonopolisWeb/specs/w365-datos-quien-edita-cambia-el-local.md
--
-- Corre DENTRO de una transacción que se revierte: no deja nada.
--   supabase/tests/correr.sh supabase/tests/w365_quien_edita_cambia_el_local.sql [migración.sql]
-- Si algo falla, lanza 'FALLA: …' y la transacción entera se cae.

create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALLA: %', msg; end if;
end $$;

create function pg_temp.falla(sql text, esperado text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'FALLA: se esperaba error «%» y no hubo error: %', esperado, sql;
exception when others then
  if sqlerrm like 'FALLA:%' then raise; end if;
  if position(esperado in sqlerrm) = 0 then
    raise exception 'FALLA: se esperaba «%», llegó «%»', esperado, sqlerrm;
  end if;
end $$;

-- Filas que afecta una sentencia (RLS no da error al filtrar: da 0 filas).
create function pg_temp.filas(sql text) returns int language plpgsql as $$
declare n int;
begin
  execute sql;
  get diagnostics n = row_count;
  return n;
end $$;

create function pg_temp.como(usuario uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', usuario, 'role', 'authenticated')::text, true);
end $$;

-- ¿Es colaborador del evento? Devuelve el rol o null. Se lee como postgres (sin RLS).
create function pg_temp.rol(evento uuid, usuario uuid) returns text language sql as $$
  select role || '/' || source from public.event_collaborators where event_id = evento and user_id = usuario
$$;

-- Registros de admin_ediciones de este evento. Se lee como postgres (sin RLS).
create function pg_temp.registros(evento uuid) returns int language sql as $$
  select count(*)::int from public.admin_ediciones where tabla = 'events' and fila_id = evento
$$;

-- Cuentas: A admin (rol fan), L1 y L2 locales, M1 músico (crea los eventos), M2 músico
-- (colaborador editor), M3 músico sin permiso, M4 músico dueño de un local.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
 ('00000000-0000-4000-a365-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'admin@prueba-w365.test', '{"role":"fan","nombre":"Admin W365"}', now(), now(), now()),
 ('00000000-0000-4000-a365-00000000001a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'l1@prueba-w365.test', '{"role":"local","nombre":"Local L1 W365"}', now(), now(), now()),
 ('00000000-0000-4000-a365-00000000002a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'l2@prueba-w365.test', '{"role":"local","nombre":"Local L2 W365"}', now(), now(), now()),
 ('00000000-0000-4000-a365-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'm1@prueba-w365.test', '{"role":"musician","nombre":"Músico M1 W365"}', now(), now(), now()),
 ('00000000-0000-4000-a365-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'm2@prueba-w365.test', '{"role":"musician","nombre":"Músico M2 W365"}', now(), now(), now()),
 ('00000000-0000-4000-a365-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'm3@prueba-w365.test', '{"role":"musician","nombre":"Músico M3 W365"}', now(), now(), now()),
 ('00000000-0000-4000-a365-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'm4@prueba-w365.test', '{"role":"musician","nombre":"Músico M4 dueño de local W365"}', now(), now(), now());

insert into public.platform_admins (user_id) values ('00000000-0000-4000-a365-00000000000a');

insert into public.venues (id, name, type, pais, owner_id) values
 ('00000000-0000-4000-b365-000000000001', 'Bar Uno W365', 'bar', 'CL', '00000000-0000-4000-a365-00000000001a'),
 ('00000000-0000-4000-b365-000000000002', 'Bar Dos W365', 'bar', 'CL', '00000000-0000-4000-a365-00000000002a'),
 ('00000000-0000-4000-b365-000000000003', 'Bar de M4 W365', 'bar', 'CL', '00000000-0000-4000-a365-000000000004'),
 ('00000000-0000-4000-b365-000000000004', 'Cantina W365', 'bar', 'MX', null);

-- Todos los crea M1. E1 y E2 en el Bar Uno (L1 queda admin/venue_owner); E3 en el Bar Uno,
-- con una entrada pendiente; E4 en el bar de M4, con M4 de principal (una sola fila).
insert into public.events (id, artist_name, musico_id, venue_id, venue_name, fecha, hora, genero, precio, created_by, pais) values
 ('00000000-0000-4000-d365-000000000001', 'Músico M1 W365', '00000000-0000-4000-a365-000000000001',
  '00000000-0000-4000-b365-000000000001', 'Bar Uno W365', current_date + 7, '21:00', 'Rock', 5000,
  '00000000-0000-4000-a365-000000000001', 'CL'),
 ('00000000-0000-4000-d365-000000000002', 'Músico M1 W365', '00000000-0000-4000-a365-000000000001',
  '00000000-0000-4000-b365-000000000001', 'Bar Uno W365', current_date + 8, '21:00', 'Rock', 5000,
  '00000000-0000-4000-a365-000000000001', 'CL'),
 ('00000000-0000-4000-d365-000000000003', 'Músico M1 W365', '00000000-0000-4000-a365-000000000001',
  '00000000-0000-4000-b365-000000000001', 'Bar Uno W365', current_date + 9, '21:00', 'Rock', 5000,
  '00000000-0000-4000-a365-000000000001', 'CL'),
 ('00000000-0000-4000-d365-000000000004', 'Músico M4 dueño de local W365', '00000000-0000-4000-a365-000000000004',
  '00000000-0000-4000-b365-000000000003', 'Bar de M4 W365', current_date + 10, '21:00', 'Rock', 5000,
  '00000000-0000-4000-a365-000000000001', 'CL');

insert into public.event_collaborators (event_id, user_id, role, can_delete, source) values
 ('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-000000000002', 'editor', false, 'invited');

insert into public.tickets (evento_id, user_id, status, preference_id, monto, cantidad, moneda, pais_cobro, pasarela) values
 ('00000000-0000-4000-d365-000000000003', '00000000-0000-4000-a365-000000000003', 'pending', 'pref-w365', 5000, 1, 'CLP', 'CL', 'mercadopago');

select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-00000000001a') = 'admin/venue_owner',
                  'arranque: el dueño del local es admin de E1');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000004', '00000000-0000-4000-a365-000000000004') = 'admin/venue_owner',
                  'arranque: M4, dueño del local y principal de E4, tiene una sola fila (venue_owner)');

-- 1. El dueño del evento (creador, no admin) -------------------------------------------------
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000001');
select pg_temp.ok((public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-b365-000000000002')
                   ->>'venue_name') = 'Bar Dos W365', 'dueño del evento: devuelve la fila con el nombre nuevo');
reset role;
select pg_temp.ok((select venue_id = '00000000-0000-4000-b365-000000000002' and venue_name = 'Bar Dos W365'
                          and pais = 'CL' and moneda = 'CLP'
                     from public.events where id = '00000000-0000-4000-d365-000000000001'),
                  'E1 quedó en el Bar Dos, sin tocar el país');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-00000000001a') is null,
                  'E1: el dueño del local anterior ya no es colaborador');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-00000000002a') = 'admin/venue_owner',
                  'E1: el dueño del local nuevo es admin');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-000000000001') = 'owner/claim',
                  'E1: el creador sigue owner');
select pg_temp.ok(pg_temp.registros('00000000-0000-4000-d365-000000000001') = 0,
                  'el dueño del evento no registra en admin_ediciones');

-- 2. Ni un editor ni un admin del evento: solo el owner --------------------------------------
-- M3, sin vínculo con E1, tiene un local propio: si un editor pudiera mover el evento ahí,
-- M3 quedaría admin (addenda del spec, 14-dic-2026).
insert into public.venues (id, name, type, pais, owner_id) values
 ('00000000-0000-4000-b365-000000000005', 'Local de M3 W365', 'bar', 'CL', '00000000-0000-4000-a365-000000000003');
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000002');
select pg_temp.falla($q$select public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-b365-000000000005')$q$,
                     'no tienes permiso para editar este evento');
-- L2, dueño del local actual: admin del evento, no owner.
select pg_temp.como('00000000-0000-4000-a365-00000000002a');
select pg_temp.falla($q$select public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-b365-000000000001')$q$,
                     'no tienes permiso para editar este evento');
reset role;
select pg_temp.ok((select venue_id = '00000000-0000-4000-b365-000000000002' from public.events where id = '00000000-0000-4000-d365-000000000001'),
                  'editor y admin del evento: E1 no se movió');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-000000000003') is null,
                  'el cómplice del editor no queda colaborador');
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000001');
select public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-b365-000000000001');
reset role;
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-00000000002a') is null
                  and pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-00000000001a') = 'admin/venue_owner',
                  'de vuelta al Bar Uno: los permisos siguen al local');

-- 3. Sin permiso, anon y datos que no existen ------------------------------------------------
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000003');
select pg_temp.falla($q$select public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-b365-000000000002')$q$,
                     'no tienes permiso para editar este evento');
select pg_temp.como('00000000-0000-4000-a365-000000000001');
select pg_temp.falla($q$select public.cambiar_local_evento(gen_random_uuid(), '00000000-0000-4000-b365-000000000002')$q$,
                     'no existe ese evento');
select pg_temp.falla($q$select public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', gen_random_uuid())$q$,
                     'no existe ese local');
select pg_temp.falla($q$select public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', null)$q$,
                     'no existe ese local');
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.falla($q$select public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-b365-000000000002')$q$,
                     'permission denied');
reset role;

-- 4. Admin sin rol en el evento --------------------------------------------------------------
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-00000000000a') is null,
                  'arranque: el admin no es colaborador de E1');
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-00000000000a');
select public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-b365-000000000002');
reset role;
select pg_temp.ok(pg_temp.registros('00000000-0000-4000-d365-000000000001') = 1, 'admin: deja una fila en admin_ediciones');
select pg_temp.ok((select accion = 'editar' and por = '00000000-0000-4000-a365-00000000000a'
                          and antes->>'venue_name' = 'Bar Uno W365' and despues->>'venue_name' = 'Bar Dos W365'
                          and antes->>'venue_id' = '00000000-0000-4000-b365-000000000001'
                          and despues->>'venue_id' = '00000000-0000-4000-b365-000000000002'
                          and antes->>'pais' = 'CL' and despues->>'pais' = 'CL'
                     from public.admin_ediciones where tabla = 'events' and fila_id = '00000000-0000-4000-d365-000000000001'),
                  'admin_ediciones guarda local y país, antes y después');

-- 5. Mismo local: no cambia nada ni registra -------------------------------------------------
create temp table antes_mismo as
  select to_jsonb(e) as fila from public.events e where e.id = '00000000-0000-4000-d365-000000000001';
-- Sin la fila del dueño del local: si la función «hiciera algo», la volvería a poner.
delete from public.event_collaborators
 where event_id = '00000000-0000-4000-d365-000000000001' and user_id = '00000000-0000-4000-a365-00000000002a';
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-00000000000a');
select pg_temp.ok((public.cambiar_local_evento('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-b365-000000000002')
                   ->>'venue_name') = 'Bar Dos W365', 'mismo local: devuelve la fila');
reset role;
select pg_temp.ok((select to_jsonb(e) = a.fila from public.events e, antes_mismo a where e.id = '00000000-0000-4000-d365-000000000001'),
                  'mismo local: el evento no cambia');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000001', '00000000-0000-4000-a365-00000000002a') is null,
                  'mismo local: no toca colaboradores');
select pg_temp.ok(pg_temp.registros('00000000-0000-4000-d365-000000000001') = 1, 'mismo local: no registra');

-- 6. Otro país sin entradas ------------------------------------------------------------------
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000001');
select pg_temp.ok((public.cambiar_local_evento('00000000-0000-4000-d365-000000000002', '00000000-0000-4000-b365-000000000004')
                   ->>'pais') = 'MX', 'otro país: la fila devuelta trae el país nuevo');
reset role;
select pg_temp.ok((select pais = 'MX' and moneda = 'MXN' and venue_name = 'Cantina W365'
                     from public.events where id = '00000000-0000-4000-d365-000000000002'),
                  'otro país sin entradas: pais y moneda siguen al local');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000002', '00000000-0000-4000-a365-00000000001a') is null
                  and (select count(*) = 1 from public.event_collaborators where event_id = '00000000-0000-4000-d365-000000000002'),
                  'local sin dueño: sale el anterior y no entra nadie');

-- 7. Otro país con una entrada pending -------------------------------------------------------
create temp table antes_e3 as
  select to_jsonb(e) as fila from public.events e where e.id = '00000000-0000-4000-d365-000000000003';
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000001');
select pg_temp.falla($q$select public.cambiar_local_evento('00000000-0000-4000-d365-000000000003', '00000000-0000-4000-b365-000000000004')$q$,
                     'el evento ya tiene entradas: no se puede mover a un local de otro país');
reset role;
select pg_temp.ok((select to_jsonb(e) = a.fila from public.events e, antes_e3 a where e.id = '00000000-0000-4000-d365-000000000003'),
                  'con entradas: el evento queda igual');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000003', '00000000-0000-4000-a365-00000000001a') = 'admin/venue_owner',
                  'con entradas: los colaboradores quedan igual');

-- Con la entrada puesta, un cambio dentro del mismo país sí se puede.
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000001');
select public.cambiar_local_evento('00000000-0000-4000-d365-000000000003', '00000000-0000-4000-b365-000000000002');
reset role;
select pg_temp.ok((select venue_id = '00000000-0000-4000-b365-000000000002' and pais = 'CL' and moneda = 'CLP'
                     from public.events where id = '00000000-0000-4000-d365-000000000003'),
                  'con entradas, mismo país: cambia de local');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000003', '00000000-0000-4000-a365-00000000001a') is null,
                  'con entradas, mismo país: sale el dueño del local anterior');

-- 8. El dueño del local anterior es además la banda principal --------------------------------
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000001');
select public.cambiar_local_evento('00000000-0000-4000-d365-000000000004', '00000000-0000-4000-b365-000000000002');
reset role;
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000004', '00000000-0000-4000-a365-000000000004') is not null,
                  'M4 sigue colaborador de E4: es la banda principal');
select pg_temp.ok(pg_temp.rol('00000000-0000-4000-d365-000000000004', '00000000-0000-4000-a365-00000000002a') = 'admin/venue_owner',
                  'E4: el dueño del local nuevo es admin');

-- 9. La guardia: nadie cambia venue_id ni venue_name con un UPDATE directo -------------------
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a365-000000000001');
select pg_temp.falla($q$update public.events set venue_id = '00000000-0000-4000-b365-000000000001' where id = '00000000-0000-4000-d365-000000000001'$q$,
                     'el local del evento se cambia con cambiar_local_evento');
select pg_temp.falla($q$update public.events set venue_name = 'Otro nombre' where id = '00000000-0000-4000-d365-000000000001'$q$,
                     'el local del evento se cambia con cambiar_local_evento');
select pg_temp.falla($q$update public.events set venue_id = null where id = '00000000-0000-4000-d365-000000000001'$q$,
                     'el local del evento se cambia con cambiar_local_evento');
select pg_temp.como('00000000-0000-4000-a365-00000000000a');
select pg_temp.falla($q$update public.events set venue_id = '00000000-0000-4000-b365-000000000001' where id = '00000000-0000-4000-d365-000000000001'$q$,
                     'el local del evento se cambia con cambiar_local_evento');
select pg_temp.como('00000000-0000-4000-a365-000000000001');
-- Lo demás sigue funcionando, también si el UPDATE reenvía el local sin cambiarlo.
select pg_temp.ok(pg_temp.filas($q$update public.events set fecha = current_date + 30, pais = 'CL' where id = '00000000-0000-4000-d365-000000000001'$q$) = 1,
                  'el dueño del evento sigue editando fecha y país');
select pg_temp.ok(pg_temp.filas($q$update public.events set hora = '22:00', venue_id = '00000000-0000-4000-b365-000000000002', venue_name = 'Bar Dos W365' where id = '00000000-0000-4000-d365-000000000001'$q$) = 1,
                  'reenviar el mismo local no es un cambio');
reset role;
select pg_temp.ok((select venue_id = '00000000-0000-4000-b365-000000000002' and venue_name = 'Bar Dos W365' and hora = '22:00'
                     from public.events where id = '00000000-0000-4000-d365-000000000001'),
                  'E1 conserva su local después de los intentos');
-- service_role (scrapers, scripts) no pasa por la guardia.
set local role service_role;
select pg_temp.ok(pg_temp.filas($q$update public.events set venue_name = 'Bar Dos W365 (scraper)' where id = '00000000-0000-4000-d365-000000000001'$q$) = 1,
                  'service_role puede escribir venue_name');
reset role;

select 'W-365: todo OK' as resultado;
