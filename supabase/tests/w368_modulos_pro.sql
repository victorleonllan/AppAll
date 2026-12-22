-- Pruebas de W-368 (módulos de Pro, cupo de correo y avisos programados).
-- Ver sonopolisWeb/specs/w368-datos-modulos-pro.md
--
-- Corre DENTRO de una transacción que se revierte: no deja nada. Contra la base local:
--   (echo 'begin;'; cat supabase/tests/w368_modulos_pro.sql; echo 'rollback;') \
--     | psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 -q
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

create function pg_temp.como(usuario uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', usuario, 'role', 'authenticated')::text, true);
end $$;

-- Lo que hace la Edge Function después de crear el plan en Mercado Pago.
create function pg_temp.con_plan(cod text) returns void language sql as $$
  update public.pro_suscripciones
     set mp_plan_id = 'plan-' || cod, init_point = 'https://mp.test/' || cod
   where codigo = cod
$$;

create function pg_temp.hasta(tenant uuid, m text) returns timestamptz language sql as $$
  select hasta from public.pro_modulos_activos where tenant_id = tenant and modulo = m
$$;

-- Lo que otros hayan dejado en la base local no entra en las cuentas (se revierte).
delete from public.correo_uso;
delete from public.crm_correos where estado = 'en_cola';
delete from public.whatsapp_programados;
update public.pro_modulos_precios set a_la_venta = false, precio_mensual =
  case modulo when 'whatsapp' then 20000 else 10000 end where pais = 'CL';
update public.pro_cupos set diario = null, mensual = 100 where clave = 'correo_gratis';
update public.pro_cupos set diario = 50,   mensual = null where clave = 'correo_gratis_total';
update public.pro_cupos set diario = 100,  mensual = null where clave = 'correo_mailing';
update public.pro_cupos set diario = null, mensual = 100 where clave = 'whatsapp';

-- Cuentas: A admin, L1 y L2 dueños de local, M1 músico.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
 ('00000000-0000-4000-a368-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'admin@prueba-w368.test', '{"role":"fan","nombre":"Admin W368"}', now(), now(), now()),
 ('00000000-0000-4000-a368-00000000001a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'l1@prueba-w368.test', '{"role":"local","nombre":"Local L1 W368"}', now(), now(), now()),
 ('00000000-0000-4000-a368-00000000002a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'l2@prueba-w368.test', '{"role":"local","nombre":"Local L2 W368"}', now(), now(), now()),
 ('00000000-0000-4000-a368-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'm1@prueba-w368.test', '{"role":"musician","nombre":"Músico M1 W368"}', now(), now(), now());

insert into public.platform_admins (user_id) values ('00000000-0000-4000-a368-00000000000a');

insert into public.venues (id, name, type, pais, owner_id) values
 ('00000000-0000-4000-b368-000000000001', 'Bar Uno W368', 'bar', 'CL', '00000000-0000-4000-a368-00000000001a'),
 ('00000000-0000-4000-b368-000000000002', 'Bar Dos W368', 'bar', 'CL', '00000000-0000-4000-a368-00000000002a');
update public.profiles set pais = 'CL' where id = '00000000-0000-4000-a368-000000000001';

insert into public.events (id, artist_name, venue_id, venue_name, fecha, hora, genero, precio, created_by, pais) values
 ('00000000-0000-4000-d368-000000000001', 'Banda W368', '00000000-0000-4000-b368-000000000001', 'Bar Uno W368',
  current_date + 7, '21:00', 'Rock', 0, '00000000-0000-4000-a368-00000000001a', 'CL');

-- 1. Permisos -------------------------------------------------------------------------------
do $$
declare
  f text;
  t text;
begin
  foreach f in array array[
    'pro_tiene_modulo(text,uuid,text)', 'correo_cupo_estado(text,uuid)',
    'correo_reservar(text,uuid,integer,boolean)', 'correo_devolver(text,uuid,date,text,integer)',
    'correo_tomar_cola(integer)', 'whatsapp_tomar_programados(integer)', 'whatsapp_cupo_estado(text,uuid)',
    'pro_registrar_pago(text,text,text,numeric,timestamptz)', 'pro_cerrar_suscripcion(uuid)'
  ] loop
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || f, 'execute'), 'anon no ejecuta ' || f);
    perform pg_temp.ok(not has_function_privilege('authenticated', 'public.' || f, 'execute'), 'authenticated no ejecuta ' || f);
    perform pg_temp.ok(has_function_privilege('service_role', 'public.' || f, 'execute'), 'service_role ejecuta ' || f);
  end loop;

  foreach f in array array[
    'admin_modulo_precio(text,text,numeric,boolean)', 'admin_dar_modulo(text,uuid,text,integer)',
    'admin_cupo(text,integer,integer)', 'pro_crear_mi_codigo_modulo(text,uuid,text)',
    'pro_mis_modulos(text,uuid)', 'correo_cancelar_cola(uuid)', 'correo_tick()', 'whatsapp_tick()'
  ] loop
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || f, 'execute'), 'anon no ejecuta ' || f);
  end loop;
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.correo_tick()', 'execute')
                     and not has_function_privilege('authenticated', 'public.whatsapp_tick()', 'execute'),
                     'authenticated no ejecuta las tareas');

  foreach t in array array[
    'pro_modulos_precios', 'pro_modulos_activos', 'pro_cupos', 'correo_uso',
    'crm_correo_entregas', 'whatsapp_programados'
  ] loop
    perform pg_temp.ok((select relrowsecurity from pg_class where oid = ('public.' || t)::regclass), 'RLS en ' || t);
    perform pg_temp.ok(not has_table_privilege('anon', 'public.' || t, 'insert, update, delete, truncate'),
                       'anon no escribe ' || t);
    perform pg_temp.ok(not has_table_privilege('authenticated', 'public.' || t, 'insert, update, delete, truncate'),
                       'authenticated no escribe ' || t);
  end loop;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok((select count(*) = 3 from public.pro_modulos_precios where pais = 'CL'), 'anon lee los precios');
select pg_temp.ok((select count(*) = 4 from public.pro_cupos), 'anon lee los cupos');
select pg_temp.falla($q$select * from public.pro_modulos_activos$q$, 'permission denied');
reset role;

-- Quien no es admin (dueño de local) no usa las admin_*.
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000001a');
select pg_temp.falla($q$select public.admin_modulo_precio('CL', 'mailing', 1, true)$q$, 'solo el admin');
select pg_temp.falla($q$select public.admin_dar_modulo('venue', '00000000-0000-4000-b368-000000000001', 'mailing', 30)$q$, 'solo el admin');
select pg_temp.falla($q$select public.admin_cupo('whatsapp', null, 999999)$q$, 'solo el admin');

-- 2. Sin venta no hay código, aunque exista uno esperando ----------------------------------
select pg_temp.falla($q$select * from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000001', 'mailing')$q$,
                     'este módulo todavía no está a la venta');
select pg_temp.falla($q$select * from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000001', 'otro')$q$,
                     'módulo inválido');
reset role;
insert into public.pro_suscripciones
  (codigo, tenant_type, tenant_id, cuenta_id, correo_cuenta, pais, moneda, monto, mp_plan_id, init_point, modulo)
values ('AAAAAAAA', 'venue', '00000000-0000-4000-b368-000000000001', '00000000-0000-4000-a368-00000000001a',
        'l1@prueba-w368.test', 'CL', 'CLP', 10000, 'plan-AAAAAAAA', 'https://mp.test/AAAAAAAA', 'mailing');
set local role authenticated;
select pg_temp.falla($q$select * from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000001', 'mailing')$q$,
                     'este módulo todavía no está a la venta');

-- El admin los pone a la venta.
select pg_temp.como('00000000-0000-4000-a368-00000000000a');
select public.admin_modulo_precio('CL', 'mailing', 10000, true);
select public.admin_modulo_precio('CL', 'whatsapp', 20000, true);
select public.admin_modulo_precio('CL', 'redes', 10000, true);
select pg_temp.falla($q$select public.admin_modulo_precio('CL', 'mailing', 0, true)$q$, 'mayor que 0');
select pg_temp.falla($q$select public.admin_modulo_precio('AR', 'mailing', 10, true)$q$, 'paises_cobro');

-- 3. Códigos: cada módulo el suyo, y el Pro anterior aparte ---------------------------------
select pg_temp.como('00000000-0000-4000-a368-00000000001a');
create temp table cod_mailing as
  select * from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000001', 'mailing');
select pg_temp.ok((select codigo = 'AAAAAAAA' and modulo = 'mailing' and monto = 10000 and init_point is not null from cod_mailing),
                  'con la venta prendida reusa el código del mismo módulo y precio');
create temp table cod_pro as
  select * from public.pro_crear_mi_codigo('venue', '00000000-0000-4000-b368-000000000001');
select pg_temp.ok((select codigo <> 'AAAAAAAA' and monto = 20000 and init_point is null from cod_pro),
                  'el Pro anterior no reusa un código de módulo');
reset role;
select pg_temp.con_plan((select codigo from cod_pro));
set local role authenticated;
create temp table cod_redes as
  select * from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000001', 'redes');
select pg_temp.ok((select c.codigo not in ('AAAAAAAA', p.codigo) and c.init_point is null from cod_redes c, cod_pro p),
                  'un módulo no reusa el código del Pro anterior ni el de otro módulo');
select pg_temp.ok((select codigo = (select codigo from cod_pro)
                     from public.pro_crear_mi_codigo('venue', '00000000-0000-4000-b368-000000000001')),
                  'el Pro anterior reusa el suyo');
reset role;
select pg_temp.ok((select modulo is null from public.pro_suscripciones where codigo = (select codigo from cod_pro)),
                  'el código del Pro anterior queda sin módulo');
select pg_temp.con_plan((select codigo from cod_redes));

-- Cambió el precio: el código viejo no se reusa.
update public.pro_modulos_precios set precio_mensual = 12000 where pais = 'CL' and modulo = 'redes';
set local role authenticated;
select pg_temp.ok((select codigo <> (select codigo from cod_redes) and monto = 12000
                     from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000001', 'redes')),
                  'precio nuevo: código nuevo');

select pg_temp.falla($q$select * from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000002', 'mailing')$q$,
                     'solo la cuenta');
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok(public.pro_modulo_del_codigo(' aaaaaaaa ') = 'mailing', 'módulo del código, sin sesión');
select pg_temp.ok(public.pro_modulo_del_codigo('ZZZZZZZZ') is null, 'código inexistente: null');
reset role;
select pg_temp.ok(public.pro_modulo_del_codigo((select codigo from cod_pro)) is null, 'código del Pro anterior: null');

-- 4. Pagar un módulo ------------------------------------------------------------------------
select pg_temp.falla($q$select public.pro_registrar_pago('pago-bajo', 'plan-AAAAAAAA', 'pre-1', 9999, now())$q$,
                     'monto_menor_al_plan');
select pg_temp.ok(public.pro_registrar_pago('pago-1', 'plan-AAAAAAAA', 'pre-1', 10000, now())
                  = now() + interval '1 month' + interval '3 days', 'el pago devuelve la fecha del módulo');
select pg_temp.ok(pg_temp.hasta('00000000-0000-4000-b368-000000000001', 'mailing') = now() + interval '1 month' + interval '3 days',
                  'pagar mailing abre mailing');
select pg_temp.ok((select count(*) = 1 from public.pro_modulos_activos where tenant_id = '00000000-0000-4000-b368-000000000001'),
                  'solo mailing');
select pg_temp.ok((select sonopolis_pro_hasta is null from public.venues where id = '00000000-0000-4000-b368-000000000001'),
                  'no mueve sonopolis_pro_hasta');
select pg_temp.ok(public.pro_tiene_modulo('venue', '00000000-0000-4000-b368-000000000001', 'mailing')
                  and not public.pro_tiene_modulo('venue', '00000000-0000-4000-b368-000000000001', 'whatsapp')
                  and not public.pro_tiene_modulo('venue', '00000000-0000-4000-b368-000000000001', 'redes'),
                  'pro_tiene_modulo: solo mailing');
select public.pro_registrar_pago('pago-1', 'plan-AAAAAAAA', 'pre-1', 10000, now() + interval '2 months');
select pg_temp.ok(pg_temp.hasta('00000000-0000-4000-b368-000000000001', 'mailing') = now() + interval '1 month' + interval '3 days'
                  and (select count(*) = 1 from public.pro_pagos where mp_pago_id = 'pago-1'),
                  'el mismo mp_pago_id no suma');
select pg_temp.ok((select count(*) = 1 and bool_and(modulo = 'mailing' and fuente = 'mercadopago')
                     from public.pro_cambios where tenant_id = '00000000-0000-4000-b368-000000000001'),
                  'pro_cambios guarda el módulo');

set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000001a');
select pg_temp.falla($q$select * from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000001', 'mailing')$q$,
                     'ya tienes este módulo activo');
create temp table cod_wa as
  select * from public.pro_crear_mi_codigo_modulo('venue', '00000000-0000-4000-b368-000000000001', 'whatsapp');
select pg_temp.ok((select modulo = 'whatsapp' from cod_wa), 'tener un módulo no impide contratar otro');
select pg_temp.ok((select codigo = (select codigo from cod_pro)
                     from public.pro_crear_mi_codigo('venue', '00000000-0000-4000-b368-000000000001')),
                  'un módulo activo no bloquea el Pro anterior');
select pg_temp.ok((select count(*) = 0 from public.pro_mi_suscripcion('venue', '00000000-0000-4000-b368-000000000001')),
                  'pro_mi_suscripcion no muestra módulos');
select pg_temp.ok((select string_agg(modulo, ',') = 'mailing,whatsapp,redes'
                     from public.pro_mis_modulos('venue', '00000000-0000-4000-b368-000000000001')),
                  'pro_mis_modulos: siempre los tres, en orden');
select pg_temp.ok((select estado = 'activa' and monto = 10000 and ultimo_pago_at = now()
                          and proximo_cobro_at = now() + interval '1 month' and hasta is not null
                     from public.pro_mis_modulos('venue', '00000000-0000-4000-b368-000000000001') where modulo = 'mailing'),
                  'pro_mis_modulos: datos de mailing');
select pg_temp.ok((select bool_and(hasta is null and suscripcion_id is null and estado is null)
                     from public.pro_mis_modulos('venue', '00000000-0000-4000-b368-000000000001') where modulo <> 'mailing'),
                  'pro_mis_modulos: los demás, nulos (un código esperando no cuenta)');

-- Otra cuenta no lee nada.
select pg_temp.como('00000000-0000-4000-a368-00000000002a');
select pg_temp.ok((select count(*) = 0 from public.pro_mis_modulos('venue', '00000000-0000-4000-b368-000000000001')),
                  'otra cuenta: cero filas');
select pg_temp.ok((select count(*) = 0 from public.pro_modulos_activos), 'otra cuenta no lee los módulos por RLS');
select pg_temp.como('00000000-0000-4000-a368-00000000001a');
select pg_temp.ok((select count(*) = 1 from public.pro_modulos_activos), 'la dueña lee los suyos');
select pg_temp.como('00000000-0000-4000-a368-00000000000a');
select pg_temp.ok((select count(*) >= 1 from public.pro_modulos_activos where tenant_id = '00000000-0000-4000-b368-000000000001'),
                  'el admin los lee');
reset role;

-- 5. Cancelar un módulo ---------------------------------------------------------------------
select pg_temp.con_plan((select codigo from cod_wa));
select public.pro_registrar_pago('pago-wa', 'plan-' || (select codigo from cod_wa), 'pre-wa', 20000, now());
select pg_temp.ok(public.pro_cerrar_suscripcion((select id from cod_mailing)) = now() + interval '1 month',
                  'cancelar quita los 3 días');
select pg_temp.ok(pg_temp.hasta('00000000-0000-4000-b368-000000000001', 'mailing') = now() + interval '1 month',
                  'mailing quedó al fin del mes pagado');
select pg_temp.ok(pg_temp.hasta('00000000-0000-4000-b368-000000000001', 'whatsapp') = now() + interval '1 month' + interval '3 days',
                  'cancelar un módulo no toca los otros');
select pg_temp.ok((select sonopolis_pro_hasta is null from public.venues where id = '00000000-0000-4000-b368-000000000001'),
                  'ni el Pro anterior');
select pg_temp.ok(public.pro_cerrar_suscripcion((select id from cod_mailing)) = now() + interval '1 month',
                  'cancelar dos veces no quita más');
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000001a');
select pg_temp.ok((select estado = 'cancelada' and cancelada_at is not null and proximo_cobro_at is null
                     from public.pro_mis_modulos('venue', '00000000-0000-4000-b368-000000000001') where modulo = 'mailing'),
                  'la cancelada se muestra');
reset role;
-- Una cancelada más nueva no tapa a la que sigue cobrando.
insert into public.pro_suscripciones
  (codigo, tenant_type, tenant_id, cuenta_id, correo_cuenta, pais, moneda, monto, modulo, estado, created_at)
values ('BBBBBBBB', 'venue', '00000000-0000-4000-b368-000000000001', '00000000-0000-4000-a368-00000000001a',
        'l1@prueba-w368.test', 'CL', 'CLP', 20000, 'whatsapp', 'cancelada', now() + interval '1 minute');
set local role authenticated;
select pg_temp.ok((select estado = 'activa'
                     from public.pro_mis_modulos('venue', '00000000-0000-4000-b368-000000000001') where modulo = 'whatsapp'),
                  'la activa gana a una cancelada más nueva');
reset role;

-- 6. El Pro anterior: paga como antes y abre los tres ----------------------------------------
select public.pro_registrar_pago('pago-pro', 'plan-' || (select codigo from cod_pro), 'pre-pro', 20000, now());
select pg_temp.ok((select sonopolis_pro_hasta = now() + interval '1 month' + interval '3 days'
                     from public.venues where id = '00000000-0000-4000-b368-000000000001'),
                  'el Pro anterior sigue corriendo sonopolis_pro_hasta');
select pg_temp.ok(pg_temp.hasta('00000000-0000-4000-b368-000000000001', 'redes') is null,
                  'y no crea filas de módulo');
select pg_temp.ok(public.pro_tiene_modulo('venue', '00000000-0000-4000-b368-000000000001', 'redes')
                  and not public.pro_tiene_modulo('venue', '00000000-0000-4000-b368-000000000001', 'otro'),
                  'el Pro anterior abre los tres módulos y nada más');
set local role authenticated;
select pg_temp.ok((select estado = 'activa' from public.pro_mi_suscripcion('venue', '00000000-0000-4000-b368-000000000001')),
                  'pro_mi_suscripcion muestra la del Pro anterior');
reset role;
select public.pro_cerrar_suscripcion((select id from cod_pro));
select pg_temp.ok((select sonopolis_pro_hasta = now() + interval '1 month'
                     from public.venues where id = '00000000-0000-4000-b368-000000000001'),
                  'cancelar el Pro anterior, como antes');
update public.venues set sonopolis_pro_hasta = now() - interval '1 day' where id = '00000000-0000-4000-b368-000000000001';
select pg_temp.ok(not public.pro_tiene_modulo('venue', '00000000-0000-4000-b368-000000000001', 'redes'),
                  'Pro anterior vencido: no abre');

-- 7. El admin da y quita módulos ------------------------------------------------------------
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000000a');
select pg_temp.ok(public.admin_dar_modulo('musician', '00000000-0000-4000-a368-000000000001', 'redes', 30)
                  = now() + interval '30 days', 'admin: desde hoy');
select pg_temp.ok(public.admin_dar_modulo('musician', '00000000-0000-4000-a368-000000000001', 'redes', 10)
                  = now() + interval '40 days', 'admin: suma sobre la fecha vigente');
select pg_temp.ok(public.admin_dar_modulo('musician', '00000000-0000-4000-a368-000000000001', 'redes', 0) = now(),
                  'admin: 0 lo apaga');
select pg_temp.falla($q$select public.admin_dar_modulo('venue', '00000000-0000-4000-b368-000000000001', 'redes', 367)$q$, 'entre 0 y 366');
select pg_temp.falla($q$select public.admin_dar_modulo('venue', gen_random_uuid(), 'redes', 1)$q$, 'no existe ese venue');
select pg_temp.falla($q$select public.admin_dar_modulo('musician', '00000000-0000-4000-a368-00000000001a', 'redes', 1)$q$,
                     'no existe ese musician');
select pg_temp.falla($q$select public.admin_dar_modulo(null, gen_random_uuid(), 'redes', 1)$q$, 'tenant_type inválido');
reset role;
select pg_temp.ok(not public.pro_tiene_modulo('musician', '00000000-0000-4000-a368-000000000001', 'redes'), 'apagado');
select pg_temp.ok((select count(*) = 3 from public.pro_cambios
                    where tenant_id = '00000000-0000-4000-a368-000000000001' and modulo = 'redes'
                      and por = '00000000-0000-4000-a368-00000000000a' and fuente = 'admin'),
                  'admin: queda en pro_cambios con el módulo');

-- 8. Cupo de correo -------------------------------------------------------------------------
-- L2 (sin módulo) y M1 (sin módulo) comparten el total gratis del día: 50.
select pg_temp.ok((select plan = 'gratis' and mensual = 100 and diario is null and usados_hoy = 0 and disponibles = 50
                          and renueva_at = ((((now() at time zone 'utc')::date) + 1)::timestamp at time zone 'utc')
                     from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000002')),
                  'gratis: lo limita el total del día, renueva a medianoche UTC');
select pg_temp.ok((select reservados = 40 and plan = 'gratis' and dia = (now() at time zone 'utc')::date
                     from public.correo_reservar('venue', '00000000-0000-4000-b368-000000000002', 40, true)),
                  'reserva 40');
select pg_temp.ok((select reservados = 0 from public.correo_reservar('musician', '00000000-0000-4000-a368-000000000001', 11, true)),
                  'todo o nada: no reserva a medias');
select pg_temp.ok((select usados_hoy = 0 and disponibles = 10
                     from public.correo_cupo_estado('musician', '00000000-0000-4000-a368-000000000001')),
                  'el total del día es de todos los tenants sin módulo');
select pg_temp.ok((select reservados = 10 from public.correo_reservar('musician', '00000000-0000-4000-a368-000000000001', 30, false)),
                  'sin todo o nada: reserva lo que queda');
select pg_temp.ok((select disponibles = 0 from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000002')),
                  'total del día agotado');

-- Tope del mes: 95 en días anteriores del mes (hoy, si es día 1).
delete from public.correo_uso;
insert into public.correo_uso (tenant_type, tenant_id, dia, plan, enviados) values
 ('venue', '00000000-0000-4000-b368-000000000002',
  greatest(date_trunc('month', now() at time zone 'utc')::date, (now() at time zone 'utc')::date - 1), 'gratis', 95);
-- Si ayer cae en este mes, el total de hoy está libre y limita el mes; si no, limita el día.
select pg_temp.ok((select usados_mes = 95 and disponibles = case when usados_hoy = 0 then 5 else 0 end
                     from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000002')),
                  'gratis: tope del mes propio');
select pg_temp.ok((select renueva_at = case when usados_hoy = 0
                            then ((date_trunc('month', now() at time zone 'utc') + interval '1 month') at time zone 'utc')
                            else ((((now() at time zone 'utc')::date) + 1)::timestamp at time zone 'utc') end
                     from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000002')),
                  'gratis: si falta el mes, renueva el día 1');
select pg_temp.ok((select reservados = 0 from public.correo_reservar('venue', '00000000-0000-4000-b368-000000000002', 6, true)),
                  'pasarse del mes no reserva');
-- El mes anterior no cuenta, y pasarse del tope no da negativos.
delete from public.correo_uso;
insert into public.correo_uso (tenant_type, tenant_id, dia, plan, enviados) values
 ('venue', '00000000-0000-4000-b368-000000000002', date_trunc('month', now() at time zone 'utc')::date - 1, 'gratis', 100),
 ('venue', '00000000-0000-4000-b368-000000000002', (now() at time zone 'utc')::date, 'gratis', 130);
select pg_temp.ok((select usados_mes = 130 and disponibles = 0
                     from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000002')),
                  'mes anterior fuera, disponibles nunca negativo');

-- Con Mailing: 100 al día, sin mirar lo gratis ni el total de los demás.
select public.pro_registrar_pago('pago-m1', 'plan-AAAAAAAA', 'pre-1', 10000, now());
select pg_temp.ok((select plan = 'mailing' and diario = 100 and mensual is null and usados_hoy = 0 and disponibles = 100
                     from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000001')),
                  'mailing: 100 al día');
select pg_temp.ok((select reservados = 100 and plan = 'mailing'
                     from public.correo_reservar('venue', '00000000-0000-4000-b368-000000000001', 250, false)),
                  'mailing: sale lo que cabe hoy');
select pg_temp.ok((select disponibles = 0 and usados_hoy = 100
                          and renueva_at = ((((now() at time zone 'utc')::date) + 1)::timestamp at time zone 'utc')
                     from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000001')),
                  'mailing agotado hoy');
select public.correo_devolver('venue', '00000000-0000-4000-b368-000000000001', (now() at time zone 'utc')::date, 'mailing', 30);
select pg_temp.ok((select disponibles = 30 from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000001')),
                  'devolver libera cupo');
select public.correo_devolver('venue', '00000000-0000-4000-b368-000000000001', (now() at time zone 'utc')::date, 'mailing', 500);
select pg_temp.ok((select enviados = 0 from public.correo_uso
                    where tenant_id = '00000000-0000-4000-b368-000000000001' and plan = 'mailing'),
                  'devolver no baja de 0');
select pg_temp.falla($q$select public.correo_devolver('venue', '00000000-0000-4000-b368-000000000001', current_date, 'mailing', -5)$q$, 'negativa');
select pg_temp.falla($q$select * from public.correo_reservar('venue', '00000000-0000-4000-b368-000000000001', -5, false)$q$, 'negativa');

set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000001a');
select pg_temp.ok((select count(*) >= 1 and bool_and(tenant_id = '00000000-0000-4000-b368-000000000001') from public.correo_uso),
                  'la dueña lee solo su uso');
reset role;

-- Cupos editables por el admin.
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000000a');
select public.admin_cupo('correo_mailing', null, null);
select pg_temp.falla($q$select public.admin_cupo('inventado', 1, 1)$q$, 'no existe ese cupo');
select pg_temp.falla($q$select public.admin_cupo('whatsapp', null, -1)$q$, 'negativo');
reset role;
select pg_temp.ok((select disponibles = 2147483647 from public.correo_cupo_estado('venue', '00000000-0000-4000-b368-000000000001')),
                  'sin tope: máximo int');

-- 9. Cola de correo -------------------------------------------------------------------------
insert into public.crm_correos (id, tenant_type, tenant_id, segmento, asunto, cuerpo, destinatarios, estado, pendientes) values
 ('00000000-0000-4000-c368-000000000001', 'venue', '00000000-0000-4000-b368-000000000001', 'ambos', 'A', 'c', 100, 'en_cola', 150),
 ('00000000-0000-4000-c368-000000000002', 'venue', '00000000-0000-4000-b368-000000000002', 'ambos', 'B', 'c', 100, 'en_cola', 20);
insert into public.crm_correos (tenant_type, tenant_id, segmento, asunto, cuerpo, destinatarios) values
 ('venue', '00000000-0000-4000-b368-000000000001', 'ambos', 'Viejo', 'c', 5);
select pg_temp.ok((select estado = 'enviado' and pendientes = 0 from public.crm_correos where asunto = 'Viejo'),
                  'el default es enviado');
insert into public.crm_correo_entregas (correo_id, email_hash) values ('00000000-0000-4000-c368-000000000001', 'h1');
select pg_temp.falla($q$insert into public.crm_correo_entregas (correo_id, email_hash) values ('00000000-0000-4000-c368-000000000001', 'h1')$q$,
                     'duplicate key');
select pg_temp.ok((select count(*) = 2 from public.correo_tomar_cola(5)), 'toma las dos en cola');
select pg_temp.ok((select count(*) = 0 from public.correo_tomar_cola(5)), 'recién tomadas no se repiten');
update public.crm_correos set tomado_at = now() - interval '11 minutes' where asunto = 'A';
select pg_temp.ok((select string_agg(asunto, ',') = 'A' from public.correo_tomar_cola(5)), 'a los 10 minutos se retoma');
-- Turnos: con una pasada de 1, sale la que lleva más tiempo sin tomarse, no la más vieja.
update public.crm_correos
   set created_at = now() - case when asunto = 'A' then interval '9 days' else interval '1 day' end,
       tomado_at  = now() - case when asunto = 'A' then interval '20 minutes' else interval '1 day' end
 where estado = 'en_cola';
select pg_temp.ok((select count(*) = 1 and bool_and(asunto <> 'A') from public.correo_tomar_cola(1)), 'la cola va por turnos');
select pg_temp.ok((select string_agg(asunto, ',') = 'A' from public.correo_tomar_cola(1)), 'después le toca a la otra');

set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000002a');
select pg_temp.ok(not public.correo_cancelar_cola('00000000-0000-4000-c368-000000000001'), 'otra cuenta no cancela');
reset role;
select pg_temp.ok((select estado = 'en_cola' and pendientes = 150 from public.crm_correos where asunto = 'A'),
                  'la cola ajena sigue igual');
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000001a');
select pg_temp.ok(public.correo_cancelar_cola('00000000-0000-4000-c368-000000000001'), 'la dueña cancela');
select pg_temp.ok(not public.correo_cancelar_cola('00000000-0000-4000-c368-000000000001'), 'solo en_cola');
reset role;
select pg_temp.ok((select estado = 'cancelado' and pendientes = 0 from public.crm_correos where asunto = 'A'), 'cancelada');
delete from public.crm_correos where id = '00000000-0000-4000-c368-000000000001';
select pg_temp.ok((select count(*) = 0 from public.crm_correo_entregas where correo_id = '00000000-0000-4000-c368-000000000001'),
                  'las entregas se van con el correo');

-- 10. Avisos de WhatsApp programados --------------------------------------------------------
insert into public.whatsapp_programados (id, tenant_type, tenant_id, event_id, segmento, programado_para) values
 ('00000000-0000-4000-e368-000000000001', 'venue', '00000000-0000-4000-b368-000000000001',
  '00000000-0000-4000-d368-000000000001', 'todos', now() - interval '1 minute');
select pg_temp.falla($q$insert into public.whatsapp_programados (tenant_type, tenant_id, event_id, segmento, programado_para)
  values ('venue', '00000000-0000-4000-b368-000000000001', '00000000-0000-4000-d368-000000000001', 'todos', now() + interval '1 day')$q$,
                     'whatsapp_programados_vivo_idx');
select pg_temp.ok((select count(*) = 1 and bool_and(estado = 'enviando' and tomado_at = now())
                     from public.whatsapp_tomar_programados(5)), 'toma el vencido');
select pg_temp.ok((select count(*) = 0 from public.whatsapp_tomar_programados(5)), 'un enviando no se retoma');
select pg_temp.falla($q$insert into public.whatsapp_programados (tenant_type, tenant_id, event_id, segmento, programado_para)
  values ('venue', '00000000-0000-4000-b368-000000000001', '00000000-0000-4000-d368-000000000001', 'todos', now() + interval '1 day')$q$,
                     'whatsapp_programados_vivo_idx');
update public.whatsapp_programados set tomado_at = now() - interval '31 minutes'
 where id = '00000000-0000-4000-e368-000000000001';
select pg_temp.ok((select count(*) = 0 from public.whatsapp_tomar_programados(5)), 'el colgado no se reenvía');
select pg_temp.ok((select estado = 'fallido' and error = 'No se pudo confirmar el envío'
                     from public.whatsapp_programados where id = '00000000-0000-4000-e368-000000000001'),
                  'a los 30 minutos pasa a fallido');
insert into public.whatsapp_programados (tenant_type, tenant_id, event_id, segmento, programado_para) values
 ('venue', '00000000-0000-4000-b368-000000000001', '00000000-0000-4000-d368-000000000001', 'todos', now() + interval '1 day');
select pg_temp.ok((select count(*) = 0 from public.whatsapp_tomar_programados(5)), 'el futuro no se toma');

set local role authenticated;
select pg_temp.como('00000000-0000-4000-a368-00000000002a');
select pg_temp.ok((select count(*) = 0 from public.whatsapp_programados), 'otra cuenta no ve los avisos');
select pg_temp.como('00000000-0000-4000-a368-00000000001a');
select pg_temp.ok((select count(*) = 2 from public.whatsapp_programados), 'la dueña ve los suyos');
select pg_temp.falla($q$update public.whatsapp_programados set estado = 'cancelado'$q$, 'permission denied');
reset role;

delete from public.whatsapp_broadcasts where tenant_id = '00000000-0000-4000-b368-000000000001';
insert into public.whatsapp_broadcasts (tenant_type, tenant_id, template_name, recipients_count, sent_at) values
 ('venue', '00000000-0000-4000-b368-000000000001', 'x', 40, now()),
 ('venue', '00000000-0000-4000-b368-000000000001', 'x', 70,
  (date_trunc('month', now() at time zone 'utc') at time zone 'utc') - interval '1 second');
select pg_temp.ok((select mensual = 100 and usados = 40 and disponibles = 60
                     from public.whatsapp_cupo_estado('venue', '00000000-0000-4000-b368-000000000001')),
                  'whatsapp: cuenta el mes UTC');
insert into public.whatsapp_broadcasts (tenant_type, tenant_id, template_name, recipients_count) values
 ('venue', '00000000-0000-4000-b368-000000000001', 'x', 90);
select pg_temp.ok((select disponibles = 0 from public.whatsapp_cupo_estado('venue', '00000000-0000-4000-b368-000000000001')),
                  'whatsapp: nunca negativo');

delete from public.events where id = '00000000-0000-4000-d368-000000000001';
select pg_temp.ok((select count(*) = 0 from public.whatsapp_programados), 'los avisos se van con el evento');

-- 11. Tareas --------------------------------------------------------------------------------
select public.correo_tick();
select public.whatsapp_tick();
select pg_temp.ok((select schedule = '*/15 14-16 * * *' and command = 'select public.correo_tick()'
                     from cron.job where jobname = 'correo-cola'), 'cron de correo');
select pg_temp.ok((select schedule = '*/5 * * * *' and command = 'select public.whatsapp_tick()'
                     from cron.job where jobname = 'whatsapp-programados'), 'cron de whatsapp');

select 'W-368: todo OK' as resultado;
