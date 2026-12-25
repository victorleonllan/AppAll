-- Spec W-368 — Módulos de Pro, cupo de correo y avisos de WhatsApp programados.
-- Ver sonopolisWeb/specs/w368-datos-modulos-pro.md
--
-- Sonópolis Pro pasa a venderse por módulo (mailing, whatsapp, redes), cada uno con su
-- suscripción. `sonopolis_pro_hasta` queda como el Pro anterior: mientras no venza abre
-- los tres. `modulo is null` en una suscripción o en un cambio = Pro anterior.
--
-- Cada función revoca `from public, anon, authenticated` y concede solo lo del spec
-- (Supabase da EXECUTE por defecto, spec 093). En las tablas nuevas se revoca también
-- la escritura: la RLS ya la niega, pero TRUNCATE no pasa por RLS.

-- 1. Precios ------------------------------------------------------------------------

create table public.pro_modulos_precios (
  pais           char(2)       not null references public.paises_cobro(pais),
  modulo         text          not null check (modulo in ('mailing', 'whatsapp', 'redes')),
  precio_mensual numeric(12,2) not null check (precio_mensual > 0),
  a_la_venta     boolean       not null default false,
  updated_at     timestamptz   not null default now(),
  primary key (pais, modulo)
);

-- Precios propuestos (los decide Victor). Ninguno a la venta: lo prende un admin.
insert into public.pro_modulos_precios (pais, modulo, precio_mensual) values
  ('CL', 'mailing',  10000),
  ('CL', 'whatsapp', 20000),
  ('CL', 'redes',    10000);

alter table public.pro_modulos_precios enable row level security;
create policy pro_modulos_precios_select_publico on public.pro_modulos_precios
  for select using (true);
revoke all on public.pro_modulos_precios from anon, authenticated;
grant select on public.pro_modulos_precios to anon, authenticated;
grant select, insert, update, delete on public.pro_modulos_precios to service_role;

create or replace function public.admin_modulo_precio(
  p_pais       text,
  p_modulo     text,
  p_precio     numeric,
  p_a_la_venta boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.es_admin_sonopolis() then
    raise exception 'solo el admin de Sonópolis puede cambiar el precio de un módulo';
  end if;
  if p_modulo is null or p_modulo not in ('mailing', 'whatsapp', 'redes') then
    raise exception 'módulo inválido: %', p_modulo;
  end if;
  if p_precio is null or p_precio <= 0 then
    raise exception 'el precio debe ser mayor que 0';
  end if;
  if p_a_la_venta is null then
    raise exception 'falta decir si el módulo está a la venta';
  end if;
  if not exists (select 1 from public.paises_cobro pc where pc.pais = p_pais) then
    raise exception 'ese país no está en paises_cobro: %', p_pais;
  end if;

  insert into public.pro_modulos_precios (pais, modulo, precio_mensual, a_la_venta)
  values (p_pais, p_modulo, p_precio, p_a_la_venta)
  on conflict (pais, modulo) do update
    set precio_mensual = excluded.precio_mensual,
        a_la_venta     = excluded.a_la_venta,
        updated_at     = now();
end;
$$;
revoke all on function public.admin_modulo_precio(text, text, numeric, boolean) from public, anon, authenticated;
grant execute on function public.admin_modulo_precio(text, text, numeric, boolean) to authenticated;

-- 2. Módulos de cada tenant ----------------------------------------------------------

create table public.pro_modulos_activos (
  tenant_type text        not null check (tenant_type in ('venue', 'musician')),
  tenant_id   uuid        not null,
  modulo      text        not null check (modulo in ('mailing', 'whatsapp', 'redes')),
  hasta       timestamptz not null,
  updated_at  timestamptz not null default now(),
  primary key (tenant_type, tenant_id, modulo)
);

alter table public.pro_modulos_activos enable row level security;
create policy pro_modulos_activos_select_owner on public.pro_modulos_activos
  for select to authenticated using (
    (tenant_type = 'venue' and exists (
      select 1 from public.venues v
       where v.id = pro_modulos_activos.tenant_id and v.owner_id = auth.uid()))
    or (tenant_type = 'musician' and tenant_id = auth.uid())
  );
create policy pro_modulos_activos_select_admin on public.pro_modulos_activos
  for select to authenticated using (public.es_admin_sonopolis());
revoke all on public.pro_modulos_activos from anon, authenticated;
grant select on public.pro_modulos_activos to authenticated;
grant select, insert, update, delete on public.pro_modulos_activos to service_role;

create or replace function public.pro_tiene_modulo(p_tenant_type text, p_tenant_id uuid, p_modulo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_modulo in ('mailing', 'whatsapp', 'redes'), false)
     and (
       exists (select 1 from public.pro_modulos_activos m
                where m.tenant_type = p_tenant_type and m.tenant_id = p_tenant_id
                  and m.modulo = p_modulo and m.hasta > now())
       or coalesce(case p_tenant_type
            when 'venue'    then (select v.sonopolis_pro_hasta > now()
                                    from public.venues v where v.id = p_tenant_id)
            when 'musician' then (select p.sonopolis_pro_hasta > now()
                                    from public.profiles p
                                   where p.id = p_tenant_id and p.role = 'musician')
          end, false)
     )
$$;
revoke all on function public.pro_tiene_modulo(text, uuid, text) from public, anon, authenticated;
grant execute on function public.pro_tiene_modulo(text, uuid, text) to service_role;

-- 3. Suscripción por módulo ------------------------------------------------------------

alter table public.pro_suscripciones add column modulo text
  check (modulo in ('mailing', 'whatsapp', 'redes'));
alter table public.pro_cambios add column modulo text
  check (modulo in ('mailing', 'whatsapp', 'redes'));

-- pro_crear_mi_codigo (spec 111): igual, pero solo mira suscripciones del Pro anterior.
create or replace function public.pro_crear_mi_codigo(p_tenant_type text, p_tenant_id uuid)
returns table (
  id            uuid,
  codigo        text,
  pais          char(2),
  moneda        char(3),
  monto         numeric,
  nombre        text,
  correo_cuenta text,
  init_point    text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_existe  boolean;
  v_nombre  text;
  v_pais    char(2);
  v_moneda  char(3);
  v_precio  numeric;
  v_correo  text;
  v_codigo  text;
  v_id      uuid;
  v_intento int := 0;
  s         public.pro_suscripciones;
begin
  if p_tenant_type is null or p_tenant_type not in ('venue', 'musician') then
    raise exception 'tenant_type inválido: %', p_tenant_type;
  end if;

  -- Lock del tenant: dos clics seguidos no crean dos códigos.
  if p_tenant_type = 'venue' then
    select true, v.name, v.pais into v_existe, v_nombre, v_pais
      from public.venues v where v.id = p_tenant_id for update;
  else
    select true, p.nombre, p.pais into v_existe, v_nombre, v_pais
      from public.profiles p where p.id = p_tenant_id and p.role = 'musician' for update;
  end if;
  if v_existe is null then
    raise exception 'no existe ese %', p_tenant_type;
  end if;

  if auth.uid() is null
     or auth.uid() is distinct from public.pro_cuenta_del_tenant(p_tenant_type, p_tenant_id) then
    raise exception 'solo la cuenta de este local o banda puede suscribirlo';
  end if;

  if exists (select 1 from public.pro_suscripciones x
              where x.tenant_type = p_tenant_type and x.tenant_id = p_tenant_id
                and x.modulo is null
                and x.estado in ('activa', 'pausada')) then
    raise exception 'ya tienes una suscripción a Sonópolis Pro activa';
  end if;

  -- Reusar: el código esperando más nuevo con link. Incluye los del admin: si
  -- Victor le pactó un precio de piloto, gana ese.
  select * into s from public.pro_suscripciones x
   where x.tenant_type = p_tenant_type and x.tenant_id = p_tenant_id
     and x.modulo is null
     and x.estado = 'esperando' and x.init_point is not null
   order by x.created_at desc
   limit 1;
  if found then
    update public.pro_suscripciones
       set link_pedido_at = coalesce(link_pedido_at, now())
     where pro_suscripciones.id = s.id;
    return query select s.id, s.codigo, s.pais, s.moneda, s.monto, v_nombre, s.correo_cuenta, s.init_point;
    return;
  end if;

  select pc.moneda, pc.pro_precio_mensual into v_moneda, v_precio
    from public.paises_cobro pc
   where pc.pais = v_pais and pc.activo and pc.pro_precio_mensual is not null;
  if v_precio is null then
    raise exception 'Sonópolis Pro todavía no se vende en tu país';
  end if;

  select u.email into v_correo from auth.users u where u.id = auth.uid();
  if v_correo is null then
    raise exception 'tu cuenta no tiene correo';
  end if;

  loop
    v_intento := v_intento + 1;
    v_codigo  := public.pro_nuevo_codigo();
    begin
      insert into public.pro_suscripciones
        (codigo, tenant_type, tenant_id, cuenta_id, correo_cuenta, pais, moneda, monto, creado_por)
      values
        (v_codigo, p_tenant_type, p_tenant_id, auth.uid(), v_correo, v_pais, v_moneda, v_precio, auth.uid())
      returning pro_suscripciones.id into v_id;
      exit;
    exception when unique_violation then
      if v_intento >= 5 then
        raise;
      end if;
    end;
  end loop;

  return query select v_id, v_codigo, v_pais, v_moneda, v_precio, v_nombre, v_correo, null::text;
end;
$$;
revoke all on function public.pro_crear_mi_codigo(text, uuid) from public, anon, authenticated;
grant execute on function public.pro_crear_mi_codigo(text, uuid) to authenticated;

create or replace function public.pro_crear_mi_codigo_modulo(p_tenant_type text, p_tenant_id uuid, p_modulo text)
returns table (
  id            uuid,
  codigo        text,
  pais          char(2),
  moneda        char(3),
  monto         numeric,
  nombre        text,
  correo_cuenta text,
  init_point    text,
  modulo        text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_existe  boolean;
  v_nombre  text;
  v_pais    char(2);
  v_moneda  char(3);
  v_precio  numeric;
  v_correo  text;
  v_codigo  text;
  v_id      uuid;
  v_intento int := 0;
  s         public.pro_suscripciones;
begin
  if p_tenant_type is null or p_tenant_type not in ('venue', 'musician') then
    raise exception 'tenant_type inválido: %', p_tenant_type;
  end if;
  if p_modulo is null or p_modulo not in ('mailing', 'whatsapp', 'redes') then
    raise exception 'módulo inválido: %', p_modulo;
  end if;

  -- Lock del tenant: dos clics seguidos no crean dos códigos.
  if p_tenant_type = 'venue' then
    select true, v.name, v.pais into v_existe, v_nombre, v_pais
      from public.venues v where v.id = p_tenant_id for update;
  else
    select true, p.nombre, p.pais into v_existe, v_nombre, v_pais
      from public.profiles p where p.id = p_tenant_id and p.role = 'musician' for update;
  end if;
  if v_existe is null then
    raise exception 'no existe ese %', p_tenant_type;
  end if;

  if auth.uid() is null
     or auth.uid() is distinct from public.pro_cuenta_del_tenant(p_tenant_type, p_tenant_id) then
    raise exception 'solo la cuenta de este local o banda puede suscribirlo';
  end if;

  if exists (select 1 from public.pro_suscripciones x
              where x.tenant_type = p_tenant_type and x.tenant_id = p_tenant_id
                and x.modulo = p_modulo
                and x.estado in ('activa', 'pausada')) then
    raise exception 'ya tienes este módulo activo';
  end if;

  -- El precio va antes del reuso: apagar la venta también apaga los links ya creados.
  select pc.moneda, pm.precio_mensual into v_moneda, v_precio
    from public.pro_modulos_precios pm
    join public.paises_cobro pc on pc.pais = pm.pais
   where pm.pais = v_pais and pm.modulo = p_modulo and pm.a_la_venta and pc.activo;
  if v_precio is null then
    raise exception 'este módulo todavía no está a la venta';
  end if;

  -- Reusar solo un código del mismo módulo y al precio de hoy: cada código es un plan
  -- de Mercado Pago con su monto fijo.
  select * into s from public.pro_suscripciones x
   where x.tenant_type = p_tenant_type and x.tenant_id = p_tenant_id
     and x.modulo = p_modulo
     and x.estado = 'esperando' and x.init_point is not null
     and x.monto = v_precio and x.moneda = v_moneda
   order by x.created_at desc
   limit 1;
  if found then
    update public.pro_suscripciones
       set link_pedido_at = coalesce(link_pedido_at, now())
     where pro_suscripciones.id = s.id;
    return query select s.id, s.codigo, s.pais, s.moneda, s.monto, v_nombre, s.correo_cuenta, s.init_point, s.modulo;
    return;
  end if;

  select u.email into v_correo from auth.users u where u.id = auth.uid();
  if v_correo is null then
    raise exception 'tu cuenta no tiene correo';
  end if;

  loop
    v_intento := v_intento + 1;
    v_codigo  := public.pro_nuevo_codigo();
    begin
      insert into public.pro_suscripciones
        (codigo, tenant_type, tenant_id, cuenta_id, correo_cuenta, pais, moneda, monto, creado_por, modulo)
      values
        (v_codigo, p_tenant_type, p_tenant_id, auth.uid(), v_correo, v_pais, v_moneda, v_precio, auth.uid(), p_modulo)
      returning pro_suscripciones.id into v_id;
      exit;
    exception when unique_violation then
      if v_intento >= 5 then
        raise;
      end if;
    end;
  end loop;

  return query select v_id, v_codigo, v_pais, v_moneda, v_precio, v_nombre, v_correo, null::text, p_modulo;
end;
$$;
revoke all on function public.pro_crear_mi_codigo_modulo(text, uuid, text) from public, anon, authenticated;
grant execute on function public.pro_crear_mi_codigo_modulo(text, uuid, text) to authenticated;

-- pro_registrar_pago (spec 110): sin módulo hace lo de siempre; con módulo corre la
-- fecha de pro_modulos_activos y no toca sonopolis_pro_hasta.
create or replace function public.pro_registrar_pago(
  p_mp_pago_id        text,
  p_mp_plan_id        text,
  p_mp_preapproval_id text,
  p_monto             numeric,
  p_pagado_at         timestamptz
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  s        public.pro_suscripciones;
  v_antes  timestamptz;
  v_nuevo  timestamptz;
  v_pago   uuid;
begin
  select * into s from public.pro_suscripciones x
   where x.mp_plan_id = p_mp_plan_id
   for update;
  if not found then
    raise exception 'suscripcion_desconocida: no hay suscripción con el plan %', p_mp_plan_id;
  end if;

  -- Misma guarda que finalizarTicket (spec 105).
  if p_monto is null or p_monto < s.monto then
    raise exception 'monto_menor_al_plan: llegó %, el plan cobra %', p_monto, s.monto;
  end if;

  -- Dos cobros concurrentes no leen la misma fecha. La fila del módulo puede no
  -- existir todavía, así que ahí se bloquea por tenant y módulo.
  if s.modulo is not null then
    perform pg_advisory_xact_lock(hashtextextended(
      concat_ws(':', 'pro_modulo', s.tenant_type, s.tenant_id, s.modulo), 0));
    select m.hasta into v_antes from public.pro_modulos_activos m
     where m.tenant_type = s.tenant_type and m.tenant_id = s.tenant_id and m.modulo = s.modulo;
  elsif s.tenant_type = 'venue' then
    select v.sonopolis_pro_hasta into v_antes from public.venues v
     where v.id = s.tenant_id for update;
  else
    select p.sonopolis_pro_hasta into v_antes from public.profiles p
     where p.id = s.tenant_id for update;
  end if;

  v_nuevo := greatest(coalesce(v_antes, now()),
                      p_pagado_at + interval '1 month' + interval '3 days');

  insert into public.pro_pagos
    (mp_pago_id, suscripcion_id, monto, pagado_at, hasta_antes, hasta_despues)
  values
    (p_mp_pago_id, s.id, p_monto, p_pagado_at, v_antes, v_nuevo)
  on conflict (mp_pago_id) do nothing
  returning id into v_pago;

  if v_pago is null then
    return v_antes;
  end if;

  if s.modulo is not null then
    insert into public.pro_modulos_activos (tenant_type, tenant_id, modulo, hasta)
    values (s.tenant_type, s.tenant_id, s.modulo, v_nuevo)
    on conflict (tenant_type, tenant_id, modulo) do update
      set hasta = excluded.hasta, updated_at = now();
  elsif s.tenant_type = 'venue' then
    update public.venues set sonopolis_pro_hasta = v_nuevo where id = s.tenant_id;
  else
    update public.profiles set sonopolis_pro_hasta = v_nuevo where id = s.tenant_id;
  end if;

  update public.pro_suscripciones
     set mp_preapproval_id = coalesce(mp_preapproval_id, p_mp_preapproval_id),
         estado            = 'activa'
   where id = s.id;

  insert into public.pro_cambios
    (tenant_type, tenant_id, hasta_antes, hasta_despues, por, fuente, pago_id, modulo)
  values
    (s.tenant_type, s.tenant_id, v_antes, v_nuevo, null, 'mercadopago', v_pago, s.modulo);

  return v_nuevo;
end;
$$;
revoke all on function public.pro_registrar_pago(text, text, text, numeric, timestamptz) from public, anon, authenticated;
grant execute on function public.pro_registrar_pago(text, text, text, numeric, timestamptz) to service_role;

-- pro_cerrar_suscripcion (spec 161): mismo criterio sobre la fecha del módulo.
create or replace function public.pro_cerrar_suscripcion(p_suscripcion_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  s        public.pro_suscripciones;
  ult      public.pro_pagos;
  v_antes  timestamptz;
  v_nuevo  timestamptz;
begin
  select * into s from public.pro_suscripciones x
   where x.id = p_suscripcion_id
   for update;
  if not found then
    raise exception 'suscripcion_desconocida: %', p_suscripcion_id;
  end if;

  -- Mismo lock que pro_registrar_pago.
  if s.modulo is not null then
    perform pg_advisory_xact_lock(hashtextextended(
      concat_ws(':', 'pro_modulo', s.tenant_type, s.tenant_id, s.modulo), 0));
    select m.hasta into v_antes from public.pro_modulos_activos m
     where m.tenant_type = s.tenant_type and m.tenant_id = s.tenant_id and m.modulo = s.modulo;
  elsif s.tenant_type = 'venue' then
    select v.sonopolis_pro_hasta into v_antes from public.venues v
     where v.id = s.tenant_id for update;
  else
    select p.sonopolis_pro_hasta into v_antes from public.profiles p
     where p.id = s.tenant_id for update;
  end if;

  if s.estado = 'cancelada' then
    return v_antes;
  end if;

  update public.pro_suscripciones
     set estado = 'cancelada', cancelada_at = now()
   where id = s.id;

  select * into ult from public.pro_pagos pg
   where pg.suscripcion_id = s.id
   order by pg.pagado_at desc
   limit 1;

  if not found or v_antes is distinct from ult.hasta_despues then
    return v_antes;
  end if;

  v_nuevo := greatest(now(), ult.hasta_despues - interval '3 days');

  if s.modulo is not null then
    update public.pro_modulos_activos
       set hasta = v_nuevo, updated_at = now()
     where tenant_type = s.tenant_type and tenant_id = s.tenant_id and modulo = s.modulo;
  elsif s.tenant_type = 'venue' then
    update public.venues set sonopolis_pro_hasta = v_nuevo where id = s.tenant_id;
  else
    update public.profiles set sonopolis_pro_hasta = v_nuevo where id = s.tenant_id;
  end if;

  insert into public.pro_cambios
    (tenant_type, tenant_id, hasta_antes, hasta_despues, por, fuente, pago_id, modulo)
  values
    (s.tenant_type, s.tenant_id, v_antes, v_nuevo, null, 'mercadopago', null, s.modulo);

  return v_nuevo;
end;
$$;
revoke all on function public.pro_cerrar_suscripcion(uuid) from public, anon, authenticated;
grant execute on function public.pro_cerrar_suscripcion(uuid) to service_role;

-- pro_mi_suscripcion (spec 161): solo la del Pro anterior.
create or replace function public.pro_mi_suscripcion(p_tenant_type text, p_tenant_id uuid)
returns table (
  suscripcion_id   uuid,
  estado           text,
  monto            numeric,
  moneda           char(3),
  ultimo_pago_at   timestamptz,
  proximo_cobro_at timestamptz,
  pro_hasta        timestamptz,
  cancelada_at     timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if auth.uid() is null
     or auth.uid() is distinct from public.pro_cuenta_del_tenant(p_tenant_type, p_tenant_id) then
    return;
  end if;

  return query
    select s.id,
           s.estado,
           s.monto,
           s.moneda,
           u.ultimo,
           case when s.estado = 'activa' then u.ultimo + interval '1 month' end,
           case s.tenant_type
             when 'venue'    then (select v.sonopolis_pro_hasta from public.venues v where v.id = s.tenant_id)
             when 'musician' then (select p.sonopolis_pro_hasta from public.profiles p where p.id = s.tenant_id)
           end,
           s.cancelada_at
      from public.pro_suscripciones s
      left join lateral (
        select max(pg.pagado_at) as ultimo
          from public.pro_pagos pg
         where pg.suscripcion_id = s.id
      ) u on true
     where s.tenant_type = p_tenant_type
       and s.tenant_id   = p_tenant_id
       and s.modulo is null
       and s.estado in ('activa', 'pausada', 'cancelada')
     order by s.created_at desc
     limit 1;
end;
$$;
revoke all on function public.pro_mi_suscripcion(text, uuid) from public, anon, authenticated;
grant execute on function public.pro_mi_suscripcion(text, uuid) to anon, authenticated;

-- Los tres módulos de la cuenta dueña. Cero filas para el resto.
create or replace function public.pro_mis_modulos(p_tenant_type text, p_tenant_id uuid)
returns table (
  modulo           text,
  hasta            timestamptz,
  suscripcion_id   uuid,
  estado           text,
  monto            numeric,
  moneda           char(3),
  ultimo_pago_at   timestamptz,
  proximo_cobro_at timestamptz,
  cancelada_at     timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if auth.uid() is null
     or auth.uid() is distinct from public.pro_cuenta_del_tenant(p_tenant_type, p_tenant_id) then
    return;
  end if;

  return query
    select m.clave,
           a.hasta,
           s.id,
           s.estado,
           s.monto,
           s.moneda,
           u.ultimo,
           case when s.estado = 'activa' then u.ultimo + interval '1 month' end,
           s.cancelada_at
      from unnest(array['mailing', 'whatsapp', 'redes']) with ordinality as m(clave, orden)
      left join public.pro_modulos_activos a
        on a.tenant_type = p_tenant_type and a.tenant_id = p_tenant_id and a.modulo = m.clave
      -- La que está cobrando gana a una cancelada más nueva: si no, no se podría cancelar.
      left join lateral (
        select x.* from public.pro_suscripciones x
         where x.tenant_type = p_tenant_type and x.tenant_id = p_tenant_id
           and x.modulo = m.clave
           and x.estado in ('activa', 'pausada', 'cancelada')
         order by (x.estado in ('activa', 'pausada')) desc, x.created_at desc
         limit 1
      ) s on true
      left join lateral (
        select max(pg.pagado_at) as ultimo
          from public.pro_pagos pg
         where pg.suscripcion_id = s.id
      ) u on true
     order by m.orden;
end;
$$;
revoke all on function public.pro_mis_modulos(text, uuid) from public, anon, authenticated;
grant execute on function public.pro_mis_modulos(text, uuid) to authenticated;

create or replace function public.pro_modulo_del_codigo(p_codigo text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.modulo from public.pro_suscripciones s where s.codigo = upper(btrim(p_codigo))
$$;
revoke all on function public.pro_modulo_del_codigo(text) from public, anon, authenticated;
grant execute on function public.pro_modulo_del_codigo(text) to anon, authenticated;

-- 4. El admin da y quita módulos ------------------------------------------------------

create or replace function public.admin_dar_modulo(
  p_tenant_type text,
  p_tenant_id   uuid,
  p_modulo      text,
  p_dias        int
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes timestamptz;
  v_nuevo timestamptz;
begin
  if not public.es_admin_sonopolis() then
    raise exception 'solo el admin de Sonópolis puede cambiar Pro';
  end if;
  if p_tenant_type is null or p_tenant_type not in ('venue', 'musician') then
    raise exception 'tenant_type inválido: %', p_tenant_type;
  end if;
  if p_modulo is null or p_modulo not in ('mailing', 'whatsapp', 'redes') then
    raise exception 'módulo inválido: %', p_modulo;
  end if;
  if p_dias is null or p_dias < 0 or p_dias > 366 then
    raise exception 'p_dias debe estar entre 0 y 366';
  end if;

  if p_tenant_type = 'venue' then
    perform 1 from public.venues where id = p_tenant_id;
  else
    perform 1 from public.profiles where id = p_tenant_id and role = 'musician';
  end if;
  if not found then
    raise exception 'no existe ese %', p_tenant_type;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    concat_ws(':', 'pro_modulo', p_tenant_type, p_tenant_id, p_modulo), 0));
  select m.hasta into v_antes from public.pro_modulos_activos m
   where m.tenant_type = p_tenant_type and m.tenant_id = p_tenant_id and m.modulo = p_modulo;

  v_nuevo := case
    when p_dias = 0 then now()
    else greatest(now(), coalesce(v_antes, now())) + make_interval(days => p_dias)
  end;

  insert into public.pro_modulos_activos (tenant_type, tenant_id, modulo, hasta)
  values (p_tenant_type, p_tenant_id, p_modulo, v_nuevo)
  on conflict (tenant_type, tenant_id, modulo) do update
    set hasta = excluded.hasta, updated_at = now();

  insert into public.pro_cambios (tenant_type, tenant_id, hasta_antes, hasta_despues, por, modulo)
  values (p_tenant_type, p_tenant_id, v_antes, v_nuevo, auth.uid(), p_modulo);

  return v_nuevo;
end;
$$;
revoke all on function public.admin_dar_modulo(text, uuid, text, int) from public, anon, authenticated;
grant execute on function public.admin_dar_modulo(text, uuid, text, int) to authenticated;

-- 5. Cupos ------------------------------------------------------------------------------

create table public.pro_cupos (
  clave   text primary key,
  diario  int check (diario >= 0),    -- null = sin tope
  mensual int check (mensual >= 0)    -- null = sin tope
);

-- Valores propuestos.
insert into public.pro_cupos (clave, diario, mensual) values
  ('correo_gratis',       null,  100),
  ('correo_gratis_total',   50, null),
  ('correo_mailing',       100, null),
  ('whatsapp',            null,  100);

alter table public.pro_cupos enable row level security;
create policy pro_cupos_select_publico on public.pro_cupos for select using (true);
revoke all on public.pro_cupos from anon, authenticated;
grant select on public.pro_cupos to anon, authenticated;
grant select, insert, update, delete on public.pro_cupos to service_role;

create or replace function public.admin_cupo(p_clave text, p_diario int, p_mensual int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.es_admin_sonopolis() then
    raise exception 'solo el admin de Sonópolis puede cambiar los cupos';
  end if;
  if p_diario < 0 or p_mensual < 0 then
    raise exception 'un cupo no puede ser negativo';
  end if;

  update public.pro_cupos set diario = p_diario, mensual = p_mensual where clave = p_clave;
  if not found then
    raise exception 'no existe ese cupo: %', p_clave;
  end if;
end;
$$;
revoke all on function public.admin_cupo(text, int, int) from public, anon, authenticated;
grant execute on function public.admin_cupo(text, int, int) to authenticated;

-- 6. Uso de correo (el día es UTC, igual que el de Resend) --------------------------------

create table public.correo_uso (
  tenant_type text not null check (tenant_type in ('venue', 'musician')),
  tenant_id   uuid not null,
  dia         date not null,
  plan        text not null check (plan in ('gratis', 'mailing')),
  enviados    int  not null default 0 check (enviados >= 0),
  primary key (tenant_type, tenant_id, dia, plan)
);
-- El total gratis del día suma todos los tenants.
create index correo_uso_plan_dia_idx on public.correo_uso (plan, dia);

alter table public.correo_uso enable row level security;
create policy correo_uso_select_owner on public.correo_uso
  for select to authenticated using (
    (tenant_type = 'venue' and exists (
      select 1 from public.venues v
       where v.id = correo_uso.tenant_id and v.owner_id = auth.uid()))
    or (tenant_type = 'musician' and tenant_id = auth.uid())
  );
create policy correo_uso_select_admin on public.correo_uso
  for select to authenticated using (public.es_admin_sonopolis());
revoke all on public.correo_uso from anon, authenticated;
grant select on public.correo_uso to authenticated;
grant select, insert, update, delete on public.correo_uso to service_role;

-- Cada plan cuenta lo suyo: lo enviado con Mailing no gasta el mes gratis, y al revés.
-- least() ignora los null (sin tope); si no hay ningún tope, disponibles es el máximo int.
create or replace function public.correo_cupo_estado(p_tenant_type text, p_tenant_id uuid)
returns table (
  plan        text,
  diario      int,
  mensual     int,
  usados_hoy  int,
  usados_mes  int,
  disponibles int,
  renueva_at  timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_hoy        date := (now() at time zone 'utc')::date;
  v_mes        date := date_trunc('month', (now() at time zone 'utc'))::date;
  v_plan       text;
  v_cupo       public.pro_cupos;
  v_total      public.pro_cupos;
  v_usados_hoy int;
  v_usados_mes int;
  v_total_hoy  int;
  v_total_mes  int;
  v_quedan_dia int;
  v_quedan_mes int;
begin
  v_plan := case when public.pro_tiene_modulo(p_tenant_type, p_tenant_id, 'mailing')
                 then 'mailing' else 'gratis' end;
  select * into v_cupo from public.pro_cupos c where c.clave = 'correo_' || v_plan;
  if not found then
    raise exception 'falta el cupo correo_%', v_plan;
  end if;

  select coalesce(sum(u.enviados) filter (where u.dia = v_hoy), 0),
         coalesce(sum(u.enviados), 0)
    into v_usados_hoy, v_usados_mes
    from public.correo_uso u
   where u.tenant_type = p_tenant_type and u.tenant_id = p_tenant_id
     and u.plan = v_plan and u.dia >= v_mes;

  v_quedan_dia := case when v_cupo.diario is not null then v_cupo.diario - v_usados_hoy end;
  v_quedan_mes := case when v_cupo.mensual is not null then v_cupo.mensual - v_usados_mes end;

  if v_plan = 'gratis' then
    select * into v_total from public.pro_cupos c where c.clave = 'correo_gratis_total';
    if not found then
      raise exception 'falta el cupo correo_gratis_total';
    end if;
    select coalesce(sum(u.enviados) filter (where u.dia = v_hoy), 0),
           coalesce(sum(u.enviados), 0)
      into v_total_hoy, v_total_mes
      from public.correo_uso u
     where u.plan = 'gratis' and u.dia >= v_mes;
    v_quedan_dia := least(v_quedan_dia, v_total.diario - v_total_hoy);
    v_quedan_mes := least(v_quedan_mes, v_total.mensual - v_total_mes);
  end if;

  return query select
    v_plan,
    v_cupo.diario,
    v_cupo.mensual,
    v_usados_hoy,
    v_usados_mes,
    greatest(coalesce(least(v_quedan_dia, v_quedan_mes), 2147483647), 0),
    case when v_quedan_mes is not null and (v_quedan_dia is null or v_quedan_mes <= v_quedan_dia)
         then ((v_mes + interval '1 month')::timestamp at time zone 'utc')
         else ((v_hoy + 1)::timestamp at time zone 'utc')
    end;
end;
$$;
revoke all on function public.correo_cupo_estado(text, uuid) from public, anon, authenticated;
grant execute on function public.correo_cupo_estado(text, uuid) to service_role;

create or replace function public.correo_reservar(
  p_tenant_type   text,
  p_tenant_id     uuid,
  p_cantidad      int,
  p_todo_o_nada   boolean
)
returns table (reservados int, plan text, dia date)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_hoy        date := (now() at time zone 'utc')::date;
  v_estado     record;
  v_reservados int;
begin
  if p_tenant_type is null or p_tenant_type not in ('venue', 'musician') or p_tenant_id is null then
    raise exception 'tenant inválido';
  end if;
  if p_cantidad is null or p_cantidad < 0 then
    raise exception 'la cantidad no puede ser negativa';
  end if;

  -- Siempre en este orden: primero el tenant y después el total gratis.
  perform pg_advisory_xact_lock(hashtextextended(
    concat_ws(':', 'correo', p_tenant_type, p_tenant_id), 0));
  if not public.pro_tiene_modulo(p_tenant_type, p_tenant_id, 'mailing') then
    perform pg_advisory_xact_lock(hashtextextended('correo:gratis_total', 0));
  end if;

  select * into v_estado from public.correo_cupo_estado(p_tenant_type, p_tenant_id);

  v_reservados := case
    when coalesce(p_todo_o_nada, true) and p_cantidad > v_estado.disponibles then 0
    else least(p_cantidad, v_estado.disponibles)
  end;

  if v_reservados > 0 then
    insert into public.correo_uso as u (tenant_type, tenant_id, dia, plan, enviados)
    values (p_tenant_type, p_tenant_id, v_hoy, v_estado.plan, v_reservados)
    on conflict (tenant_type, tenant_id, dia, plan) do update
      set enviados = u.enviados + excluded.enviados;
  end if;

  return query select v_reservados, v_estado.plan::text, v_hoy;
end;
$$;
revoke all on function public.correo_reservar(text, uuid, int, boolean) from public, anon, authenticated;
grant execute on function public.correo_reservar(text, uuid, int, boolean) to service_role;

create or replace function public.correo_devolver(
  p_tenant_type text,
  p_tenant_id   uuid,
  p_dia         date,
  p_plan        text,
  p_cantidad    int
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_cantidad is null or p_cantidad < 0 then
    raise exception 'la cantidad no puede ser negativa';
  end if;
  update public.correo_uso u
     set enviados = greatest(u.enviados - p_cantidad, 0)
   where u.tenant_type = p_tenant_type and u.tenant_id = p_tenant_id
     and u.dia = p_dia and u.plan = p_plan;
end;
$$;
revoke all on function public.correo_devolver(text, uuid, date, text, int) from public, anon, authenticated;
grant execute on function public.correo_devolver(text, uuid, date, text, int) to service_role;

-- 7. Correos largos en varios días --------------------------------------------------------
-- El default 'enviado' cubre las filas que ya existen.

alter table public.crm_correos
  add column estado text not null default 'enviado'
    check (estado in ('enviando', 'enviado', 'en_cola', 'cancelado', 'fallido')),
  add column pendientes int not null default 0 check (pendientes >= 0),
  add column tomado_at timestamptz;
create index crm_correos_cola_idx on public.crm_correos (created_at) where estado = 'en_cola';

-- Solo el hash: sirve para no repetir, no para saber a quién se le escribió.
create table public.crm_correo_entregas (
  correo_id  uuid        not null references public.crm_correos(id) on delete cascade,
  email_hash text        not null,
  created_at timestamptz not null default now(),
  primary key (correo_id, email_hash)
);
alter table public.crm_correo_entregas enable row level security;
revoke all on public.crm_correo_entregas from anon, authenticated;
grant select, insert, update, delete on public.crm_correo_entregas to service_role;

create or replace function public.correo_tomar_cola(p_limite int)
returns setof public.crm_correos
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  return query
  with tomados as (
    select c.id
      from public.crm_correos c
     where c.estado = 'en_cola'
       and (c.tomado_at is null or c.tomado_at < now() - interval '10 minutes')
     -- Primero la que lleva más sin salir: por fecha de creación, las más viejas
     -- ocuparían todas las pasadas y las demás no recibirían su cupo del día.
     order by c.tomado_at nulls first, c.created_at
     limit greatest(coalesce(p_limite, 0), 0)
     for update skip locked
  )
  update public.crm_correos c
     set tomado_at = now()
    from tomados t
   where c.id = t.id
  returning c.*;
end;
$$;
revoke all on function public.correo_tomar_cola(int) from public, anon, authenticated;
grant execute on function public.correo_tomar_cola(int) to service_role;

create or replace function public.correo_cancelar_cola(p_correo_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.crm_correos c
     set estado = 'cancelado', pendientes = 0
   where c.id = p_correo_id
     and c.estado = 'en_cola'
     and auth.uid() is not null
     and auth.uid() = public.pro_cuenta_del_tenant(c.tenant_type, c.tenant_id);
  return found;
end;
$$;
revoke all on function public.correo_cancelar_cola(uuid) from public, anon, authenticated;
grant execute on function public.correo_cancelar_cola(uuid) to authenticated;

-- 8. Avisos de WhatsApp programados -------------------------------------------------------

create table public.whatsapp_programados (
  id               uuid        primary key default gen_random_uuid(),
  tenant_type      text        not null check (tenant_type in ('venue', 'musician')),
  tenant_id        uuid        not null,
  event_id         uuid        not null references public.events(id) on delete cascade,
  segmento         text        not null check (segmento in ('todos', 'compradores', 'seguidores')),
  programado_para  timestamptz not null,
  estado           text        not null default 'programado'
                   check (estado in ('programado', 'enviando', 'enviado', 'fallido', 'cancelado')),
  error            text,
  recipients_count int,
  creado_por       uuid        references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  tomado_at        timestamptz,
  enviado_at       timestamptz
);
-- Un aviso vivo por evento.
create unique index whatsapp_programados_vivo_idx on public.whatsapp_programados (event_id)
  where estado in ('programado', 'enviando');
create index whatsapp_programados_tenant_idx
  on public.whatsapp_programados (tenant_type, tenant_id, programado_para desc);
create index whatsapp_programados_cola_idx on public.whatsapp_programados (programado_para)
  where estado = 'programado';

alter table public.whatsapp_programados enable row level security;
create policy whatsapp_programados_select_owner on public.whatsapp_programados
  for select to authenticated using (
    (tenant_type = 'venue' and exists (
      select 1 from public.venues v
       where v.id = whatsapp_programados.tenant_id and v.owner_id = auth.uid()))
    or (tenant_type = 'musician' and tenant_id = auth.uid())
  );
create policy whatsapp_programados_select_admin on public.whatsapp_programados
  for select to authenticated using (public.es_admin_sonopolis());
revoke all on public.whatsapp_programados from anon, authenticated;
grant select on public.whatsapp_programados to authenticated;
grant select, insert, update, delete on public.whatsapp_programados to service_role;

create or replace function public.whatsapp_tomar_programados(p_limite int)
returns setof public.whatsapp_programados
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- Colgados: no se reintentan. Si el proceso murió después de que Kapso aceptó el
  -- envío, reintentar cobraría y molestaría dos veces.
  update public.whatsapp_programados w
     set estado = 'fallido', error = 'No se pudo confirmar el envío'
   where w.id in (
     select c.id from public.whatsapp_programados c
      where c.estado = 'enviando' and c.tomado_at < now() - interval '30 minutes'
      for update skip locked
   );

  return query
  with tomados as (
    select c.id
      from public.whatsapp_programados c
     where c.estado = 'programado' and c.programado_para <= now()
     order by c.programado_para
     limit greatest(coalesce(p_limite, 0), 0)
     for update skip locked
  )
  update public.whatsapp_programados w
     set estado = 'enviando', tomado_at = now()
    from tomados t
   where w.id = t.id
  returning w.*;
end;
$$;
revoke all on function public.whatsapp_tomar_programados(int) from public, anon, authenticated;
grant execute on function public.whatsapp_tomar_programados(int) to service_role;

create or replace function public.whatsapp_cupo_estado(p_tenant_type text, p_tenant_id uuid)
returns table (mensual int, usados int, disponibles int)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_desde   timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  v_mensual int;
  v_usados  int;
begin
  select c.mensual into v_mensual from public.pro_cupos c where c.clave = 'whatsapp';
  if not found then
    raise exception 'falta el cupo whatsapp';
  end if;

  select coalesce(sum(b.recipients_count), 0) into v_usados
    from public.whatsapp_broadcasts b
   where b.tenant_type = p_tenant_type and b.tenant_id = p_tenant_id
     and b.sent_at >= v_desde;

  return query select
    v_mensual,
    v_usados,
    case when v_mensual is null then 2147483647 else greatest(v_mensual - v_usados, 0) end;
end;
$$;
revoke all on function public.whatsapp_cupo_estado(text, uuid) from public, anon, authenticated;
grant execute on function public.whatsapp_cupo_estado(text, uuid) to service_role;

-- 9. Tareas -----------------------------------------------------------------------------
-- Igual que redes_tick (spec 113): llaman a la web solo si hay algo por hacer.

create or replace function public.correo_tick()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.crm_correos c
     where c.estado = 'en_cola'
       and (c.tomado_at is null or c.tomado_at < now() - interval '10 minutes')
  ) then
    perform public.redes_llamar_web('/api/cron/correo-cola');
  end if;
end;
$$;
revoke all on function public.correo_tick() from public, anon, authenticated;

create or replace function public.whatsapp_tick()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- También los colgados: la llamada es la que los pasa a 'fallido'.
  if exists (
    select 1 from public.whatsapp_programados w
     where (w.estado = 'programado' and w.programado_para <= now())
        or (w.estado = 'enviando' and w.tomado_at < now() - interval '30 minutes')
  ) then
    perform public.redes_llamar_web('/api/cron/whatsapp-programados');
  end if;
end;
$$;
revoke all on function public.whatsapp_tick() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('correo-cola');
exception when others then
  null;
end;
$$;
do $$
begin
  perform cron.unschedule('whatsapp-programados');
exception when others then
  null;
end;
$$;

-- 14:00 UTC = 11:00 en Chile (10:00 en horario de invierno). Cada pasada toma 5
-- correos: 12 pasadas en 3 horas atienden 60 al día. El cupo diario impide que uno
-- mande de más aunque lo tomen dos veces.
select cron.schedule('correo-cola', '*/15 14-16 * * *', 'select public.correo_tick()');
select cron.schedule('whatsapp-programados', '*/5 * * * *', 'select public.whatsapp_tick()');
