-- =============================================================================
-- Planeamiento F3: Planificar pedidos No Ecom (Reposición y B2B, "Pedidos por GR&T").
-- Contrato: src/schemas/planificacion/grt.ts · Doc: replicar-resto-de-modulos.md §12.2 / §12.9-A.
-- Sin AWADA (F4) ni pedidos en revisión (F2).
--
-- Tablas: planificar_grt_lineas (foto vigente de la última lectura del WMS), planificar_grt_lectura (1 fila),
--         planificar_grt_planes, planificar_grt_corridas. Lectura con RLS por marca; escritura SOLO por RPC.
-- Permisos (módulo noecom, por marca): noecom.planificar (ver / leer / cerrar planes) y
--           noecom.planificar_ejecutar (corridas que escriben en el WMS).
-- =============================================================================

insert into public.permisos (clave, modulo, descripcion) values
  ('noecom.planificar', 'noecom', 'Status No Ecom · Planificar pedidos: ver y armar planes'),
  ('noecom.planificar_ejecutar', 'noecom', 'Status No Ecom · Planificar pedidos: planificar en el WMS')
on conflict (clave) do nothing;

-- Marcas en las que el usuario puede ver la planificación (admin: todas las activas).
create or replace function public.planificar_marcas()
returns setof uuid language sql stable security definer set search_path to '' as $function$
  select m.id from public.marcas m where m.activa and public.es_admin()
  union
  select ump.marca_id
  from public.usuario_marca_permiso ump
  join public.marcas m on m.id = ump.marca_id and m.activa
  where ump.user_id = (select auth.uid())
    and ump.permiso in ('noecom.planificar', 'noecom.planificar_ejecutar')
    and not public.es_admin();
$function$;
revoke all on function public.planificar_marcas() from public, anon;
grant execute on function public.planificar_marcas() to authenticated;

create or replace function public.planificar_puede_ver()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.tiene_permiso_alguna('noecom.planificar') or public.tiene_permiso_alguna('noecom.planificar_ejecutar');
$function$;
revoke all on function public.planificar_puede_ver() from public, anon;
grant execute on function public.planificar_puede_ver() to authenticated;

create or replace function public.planificar_email(p_uid uuid)
returns text language sql stable security definer set search_path to '' as $function$
  select coalesce(u.email, p.email) from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = p_uid;
$function$;
revoke all on function public.planificar_email(uuid) from public, anon, authenticated;

/* ---------------- Tablas ---------------- */

create table public.planificar_grt_lineas (
  pedido          text not null,
  grupo           text not null,
  tienda          text not null,
  tipo_orden      text not null check (tipo_orden in ('REP', 'B2B')),
  marca_id        uuid not null references public.marcas (id) on delete restrict,
  seller          text not null,
  nombre_pedido   text,
  tienda_nombre   text not null,
  grupo_cliente   text,
  subola          text not null,
  uni             integer not null default 0 check (uni >= 0),
  uni_pend        integer not null check (uni_pend >= 1),
  fecha_creacion  date,
  retira          boolean,
  leido_en        timestamptz not null default now(),
  primary key (pedido, grupo, tienda)
);
create index planificar_grt_lineas_marca_idx on public.planificar_grt_lineas (marca_id, tipo_orden);

create table public.planificar_grt_lectura (
  id          smallint primary key default 1 check (id = 1),
  leido_en    timestamptz not null,
  leido_por   uuid references auth.users (id) on delete set null,
  leido_por_email text,
  lineas      integer not null default 0
);

create table public.planificar_grt_corridas (
  id                  bigint generated always as identity primary key,
  estado              text not null default 'en_curso'
                      check (estado in ('en_curso', 'completa', 'cortada', 'cancelada', 'error')),
  pausa_seg           integer not null default 1 check (pausa_seg between 0 and 300),
  planes_pedidos      integer not null default 0,
  fallas_seguidas     integer not null default 0,
  cortada_por_fallas  boolean not null default false,
  mensaje             text,
  creada_por          uuid references auth.users (id) on delete set null,
  creada_por_email    text,
  creada_en           timestamptz not null default now(),
  actualizada_en      timestamptz not null default now(),
  finalizada_en       timestamptz
);
create unique index planificar_grt_corridas_una_en_curso on public.planificar_grt_corridas ((true)) where estado = 'en_curso';

create table public.planificar_grt_planes (
  id                bigint generated always as identity primary key,
  nombre            text not null check (length(nombre) between 1 and 60),
  nombre_cal_perf   text check (nombre_cal_perf is null or length(nombre_cal_perf) between 1 and 60),
  una_sola_ola      boolean not null default false,
  tipo_orden        text not null check (tipo_orden in ('REP', 'B2B')),
  es_pes            boolean,
  retira            boolean,
  marca_id          uuid not null references public.marcas (id) on delete restrict,
  seller            text not null,
  sector_id         integer check (sector_id is null or sector_id > 0),
  sector_nombre     text,
  picker_id         integer check (picker_id is null or picker_id > 0),
  picker_sso        text,
  -- [{pedido, grupo, tienda, subola, fecha}]
  lineas            jsonb not null check (jsonb_typeof(lineas) = 'array' and jsonb_array_length(lineas) between 1 and 1000),
  cantidad_lineas   integer not null check (cantidad_lineas >= 1),
  cantidad_subolas  integer not null check (cantidad_subolas >= 1),
  unidades          integer not null default 0,
  -- [{subola, lineas, unidades}]
  subolas           jsonb not null default '[]'::jsonb check (jsonb_typeof(subolas) = 'array'),
  estado            text not null default 'cerrado' check (estado in ('cerrado', 'pendiente', 'ok', 'error', 'omitida')),
  mensaje           text,
  corrida_id        bigint references public.planificar_grt_corridas (id) on delete set null,
  orden             integer check (orden is null or orden >= 1),
  tomado_en         timestamptz,
  creado_por        uuid references auth.users (id) on delete set null,
  creado_por_email  text,
  creado_en         timestamptz not null default now(),
  ejecutado_por_email text,
  ejecutado_en      timestamptz,
  constraint planificar_grt_planes_b2b check (tipo_orden <> 'B2B' or (es_pes is not null and retira is not null)),
  unique (corrida_id, orden)
);
create index planificar_grt_planes_estado_idx on public.planificar_grt_planes (estado, creado_en desc);
create index planificar_grt_planes_corrida_idx on public.planificar_grt_planes (corrida_id, orden);

alter table public.planificar_grt_lineas   enable row level security;
alter table public.planificar_grt_lectura  enable row level security;
alter table public.planificar_grt_corridas enable row level security;
alter table public.planificar_grt_planes   enable row level security;

create policy planificar_grt_lineas_select on public.planificar_grt_lineas
  for select to authenticated using (marca_id in (select public.planificar_marcas()));
create policy planificar_grt_lectura_select on public.planificar_grt_lectura
  for select to authenticated using (public.planificar_puede_ver());
create policy planificar_grt_corridas_select on public.planificar_grt_corridas
  for select to authenticated using (public.planificar_puede_ver());
create policy planificar_grt_planes_select on public.planificar_grt_planes
  for select to authenticated using (marca_id in (select public.planificar_marcas()));

revoke all on public.planificar_grt_lineas, public.planificar_grt_lectura,
              public.planificar_grt_corridas, public.planificar_grt_planes from anon, authenticated;
grant select on public.planificar_grt_lineas, public.planificar_grt_lectura,
                public.planificar_grt_corridas, public.planificar_grt_planes to authenticated;

/* ---------------- RPC: lectura ---------------- */

-- Reemplaza la foto de líneas pendientes con una lectura completa del WMS (ya filtrada en el servidor).
-- p_filas: [{pedido, grupo, tienda, tipo_orden, marca_id, seller, nombre_pedido, tienda_nombre, grupo_cliente,
--            subola, uni, uni_pend, fecha_creacion, retira}]
create or replace function public.planificar_grt_reemplazar_lineas(p_filas jsonb)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_n integer;
begin
  if not public.planificar_puede_ver() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar.';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 50000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Lectura inválida (o de más de 50.000 líneas).';
  end if;
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  delete from public.planificar_grt_lineas where true;
  insert into public.planificar_grt_lineas (pedido, grupo, tienda, tipo_orden, marca_id, seller, nombre_pedido,
    tienda_nombre, grupo_cliente, subola, uni, uni_pend, fecha_creacion, retira, leido_en)
  select x.pedido, x.grupo, x.tienda, x.tipo_orden, x.marca_id, x.seller, x.nombre_pedido, x.tienda_nombre,
         x.grupo_cliente, x.subola, x.uni, x.uni_pend, x.fecha_creacion, x.retira, now()
  from jsonb_to_recordset(p_filas) as x(pedido text, grupo text, tienda text, tipo_orden text, marca_id uuid,
    seller text, nombre_pedido text, tienda_nombre text, grupo_cliente text, subola text, uni integer,
    uni_pend integer, fecha_creacion date, retira boolean)
  on conflict (pedido, grupo, tienda) do nothing;
  get diagnostics v_n = row_count;
  insert into public.planificar_grt_lectura (id, leido_en, leido_por, leido_por_email, lineas)
  values (1, now(), v_uid, public.planificar_email(v_uid), v_n)
  on conflict (id) do update set leido_en = excluded.leido_en, leido_por = excluded.leido_por,
    leido_por_email = excluded.leido_por_email, lineas = excluded.lineas;
  return v_n;
end;
$function$;
revoke all on function public.planificar_grt_reemplazar_lineas(jsonb) from public, anon;
grant execute on function public.planificar_grt_reemplazar_lineas(jsonb) to authenticated;

/* ---------------- RPC: planes ---------------- */

-- Cierra un plan (no toca el WMS). El servidor ya validó contra la foto vigente; acá se reserva atómicamente:
-- ninguna línea puede estar en otro plan cerrado o pendiente.
create or replace function public.planificar_grt_cerrar(p_plan jsonb)
returns bigint language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_marca uuid; v_id bigint; v_dup text;
begin
  v_marca := (p_plan ->> 'marca_id')::uuid;
  if v_marca is null or not public.tiene_permiso('noecom.planificar', v_marca) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar en la marca del plan.';
  end if;
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  select string_agg(distinct (x ->> 'pedido') || ' · ' || (x ->> 'grupo'), ', ') into v_dup
  from jsonb_array_elements(p_plan -> 'lineas') x
  where exists (
    select 1 from public.planificar_grt_planes p, jsonb_array_elements(p.lineas) y
    where p.estado in ('cerrado', 'pendiente')
      and y ->> 'pedido' = x ->> 'pedido' and y ->> 'grupo' = x ->> 'grupo' and y ->> 'tienda' = x ->> 'tienda');
  if v_dup is not null then
    raise exception 'CONFLICTO' using errcode = '23505', detail = 'Ya están en otro plan: ' || left(v_dup, 300);
  end if;
  insert into public.planificar_grt_planes (nombre, nombre_cal_perf, una_sola_ola, tipo_orden, es_pes, retira, marca_id,
    seller, sector_id, sector_nombre, picker_id, picker_sso, lineas, cantidad_lineas, cantidad_subolas, unidades, subolas,
    creado_por, creado_por_email)
  values (btrim(p_plan ->> 'nombre'), nullif(btrim(p_plan ->> 'nombre_cal_perf'), ''),
    coalesce((p_plan ->> 'una_sola_ola')::boolean, false), p_plan ->> 'tipo_orden',
    (p_plan ->> 'es_pes')::boolean, (p_plan ->> 'retira')::boolean, v_marca, p_plan ->> 'seller',
    (p_plan ->> 'sector_id')::integer, p_plan ->> 'sector_nombre', (p_plan ->> 'picker_id')::integer, p_plan ->> 'picker_sso',
    p_plan -> 'lineas', jsonb_array_length(p_plan -> 'lineas'), (p_plan ->> 'cantidad_subolas')::integer,
    (p_plan ->> 'unidades')::integer, coalesce(p_plan -> 'subolas', '[]'::jsonb), v_uid, public.planificar_email(v_uid))
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.planificar_grt_cerrar(jsonb) from public, anon;
grant execute on function public.planificar_grt_cerrar(jsonb) to authenticated;

-- Deshace un plan cerrado (sus líneas vuelven al árbol). Los que ya entraron a una corrida no se tocan.
create or replace function public.planificar_grt_deshacer(p_id bigint)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_n integer;
begin
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  delete from public.planificar_grt_planes p
  where p.id = p_id and p.estado = 'cerrado' and public.tiene_permiso('noecom.planificar', p.marca_id);
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.planificar_grt_deshacer(bigint) from public, anon;
grant execute on function public.planificar_grt_deshacer(bigint) to authenticated;

/* ---------------- RPC: corridas ---------------- */

-- Cierra una corrida en curso: sus planes sin ejecutar vuelven a cerrado. Solo la usan las otras funciones.
create or replace function public.planificar_grt_liberar(p_corrida bigint, p_estado text, p_mensaje text)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  update public.planificar_grt_planes
  set estado = 'cerrado', corrida_id = null, orden = null, tomado_en = null
  where corrida_id = p_corrida and estado = 'pendiente';
  update public.planificar_grt_corridas
  set estado = p_estado, mensaje = coalesce(p_mensaje, mensaje), finalizada_en = now(), actualizada_en = now()
  where id = p_corrida and estado = 'en_curso';
end;
$function$;
revoke all on function public.planificar_grt_liberar(bigint, text, text) from public, anon, authenticated;

-- Crea una corrida con planes cerrados (en ese orden). Una sola en curso a la vez; una sin actividad hace más de
-- 30 minutos se da por abandonada.
create or replace function public.planificar_grt_crear_corrida(p_plan_ids bigint[], p_pausa integer)
returns bigint language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_id bigint; v_vieja record; v_n integer;
begin
  if p_plan_ids is null or cardinality(p_plan_ids) = 0 or cardinality(p_plan_ids) > 30 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Una corrida lleva de 1 a 30 planes.';
  end if;
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  if exists (select 1 from public.planificar_grt_planes p where p.id = any (p_plan_ids)
             and not public.tiene_permiso('noecom.planificar_ejecutar', p.marca_id)) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar_ejecutar en la marca de cada plan.';
  end if;
  select * into v_vieja from public.planificar_grt_corridas c where c.estado = 'en_curso';
  if found then
    if v_vieja.actualizada_en > now() - interval '30 minutes' then
      raise exception 'CONFLICTO' using errcode = '23505', detail = 'Ya hay una corrida en curso: continuala o cancelala.';
    end if;
    perform public.planificar_grt_liberar(v_vieja.id, 'error', 'Se abandonó sin terminar (sin actividad por más de 30 minutos).');
  end if;
  select count(*) into v_n from public.planificar_grt_planes p where p.id = any (p_plan_ids) and p.estado = 'cerrado';
  if v_n <> cardinality(p_plan_ids) then
    raise exception 'CONFLICTO' using errcode = '23505', detail = 'Algún plan ya no está cerrado (se deshizo o ya se mandó). Actualizá la pantalla.';
  end if;
  insert into public.planificar_grt_corridas (pausa_seg, planes_pedidos, creada_por, creada_por_email)
  values (coalesce(p_pausa, 1), cardinality(p_plan_ids), v_uid, public.planificar_email(v_uid))
  returning id into v_id;
  update public.planificar_grt_planes p
  set estado = 'pendiente', corrida_id = v_id, orden = o.n, tomado_en = null, mensaje = null
  from unnest(p_plan_ids) with ordinality as o(id, n)
  where p.id = o.id and p.estado = 'cerrado';
  return v_id;
end;
$function$;
revoke all on function public.planificar_grt_crear_corrida(bigint[], integer) from public, anon;
grant execute on function public.planificar_grt_crear_corrida(bigint[], integer) to authenticated;

-- Toma el siguiente plan pendiente de la corrida. Devuelve su id, o null si no queda ninguno libre
-- (`ocupado` = hay uno tomado hace menos de 6 minutos por otro pedido: esperar y volver a pedir).
create or replace function public.planificar_grt_tomar(p_corrida bigint)
returns table (plan_id bigint, ocupado boolean, fallas_seguidas integer)
language plpgsql security definer set search_path to '' as $function$
declare v_c record; v_plan bigint;
begin
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  select * into v_c from public.planificar_grt_corridas c where c.id = p_corrida;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe la corrida.';
  end if;
  if v_c.creada_por is distinct from (select auth.uid()) and not public.es_admin() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'La corrida es de otro usuario.';
  end if;
  if v_c.estado <> 'en_curso' then
    return query select null::bigint, false, v_c.fallas_seguidas;
    return;
  end if;
  select p.id into v_plan from public.planificar_grt_planes p
  where p.corrida_id = p_corrida and p.estado = 'pendiente'
    and (p.tomado_en is null or p.tomado_en < now() - interval '6 minutes')
    and public.tiene_permiso('noecom.planificar_ejecutar', p.marca_id)
  order by p.orden limit 1;
  update public.planificar_grt_corridas c set actualizada_en = now() where c.id = p_corrida;
  if v_plan is null then
    return query select null::bigint,
      exists (select 1 from public.planificar_grt_planes p where p.corrida_id = p_corrida and p.estado = 'pendiente'),
      v_c.fallas_seguidas;
    return;
  end if;
  update public.planificar_grt_planes p set tomado_en = now() where p.id = v_plan;
  return query select v_plan, false, v_c.fallas_seguidas;
end;
$function$;
revoke all on function public.planificar_grt_tomar(bigint) from public, anon;
grant execute on function public.planificar_grt_tomar(bigint) to authenticated;

-- Guarda el resultado de un plan. p_envios = resultado de cada envío al WMS en orden ('ok'/'error'), para contar
-- fallas seguidas (3 seguidas cortan la corrida). p_planificadas = [{pedido, grupo, tienda}] que quedaron planificadas:
-- salen de la foto vigente sin esperar otra lectura. Devuelve el estado de la corrida.
create or replace function public.planificar_grt_resultado(
  p_plan bigint, p_resultado text, p_mensaje text, p_planificadas jsonb, p_envios text[]
) returns text language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_p record; v_fallas integer; v_e text; v_estado text;
begin
  if p_resultado not in ('ok', 'error', 'omitida') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Resultado inválido.';
  end if;
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  select * into v_p from public.planificar_grt_planes p where p.id = p_plan;
  if not found or v_p.estado <> 'pendiente' or v_p.corrida_id is null then
    raise exception 'CONFLICTO' using errcode = '23505', detail = 'El plan ya tenía resultado o no está en una corrida.';
  end if;
  if not public.tiene_permiso('noecom.planificar_ejecutar', v_p.marca_id) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar_ejecutar.';
  end if;
  update public.planificar_grt_planes p
  set estado = p_resultado, mensaje = left(nullif(btrim(p_mensaje), ''), 2000), tomado_en = null,
      ejecutado_en = now(), ejecutado_por_email = public.planificar_email(v_uid)
  where p.id = p_plan;
  if p_planificadas is not null and jsonb_typeof(p_planificadas) = 'array' then
    delete from public.planificar_grt_lineas l
    using jsonb_to_recordset(p_planificadas) as x(pedido text, grupo text, tienda text)
    where l.pedido = x.pedido and l.grupo = x.grupo and l.tienda = x.tienda;
  end if;
  select c.fallas_seguidas into v_fallas from public.planificar_grt_corridas c where c.id = v_p.corrida_id;
  foreach v_e in array coalesce(p_envios, '{}'::text[]) loop
    v_fallas := case when v_e = 'ok' then 0 else v_fallas + 1 end;
  end loop;
  update public.planificar_grt_corridas c set fallas_seguidas = v_fallas, actualizada_en = now() where c.id = v_p.corrida_id;
  if v_fallas >= 3 then
    update public.planificar_grt_corridas c set cortada_por_fallas = true where c.id = v_p.corrida_id;
    perform public.planificar_grt_liberar(v_p.corrida_id, 'cortada', 'Se cortó la corrida: fallaron 3 envíos seguidos.');
  elsif not exists (select 1 from public.planificar_grt_planes p where p.corrida_id = v_p.corrida_id and p.estado = 'pendiente') then
    update public.planificar_grt_corridas c set estado = 'completa', finalizada_en = now()
    where c.id = v_p.corrida_id and c.estado = 'en_curso';
  end if;
  select c.estado into v_estado from public.planificar_grt_corridas c where c.id = v_p.corrida_id;
  return v_estado;
end;
$function$;
revoke all on function public.planificar_grt_resultado(bigint, text, text, jsonb, text[]) from public, anon;
grant execute on function public.planificar_grt_resultado(bigint, text, text, jsonb, text[]) to authenticated;

-- Cancela una corrida en curso: los planes sin ejecutar vuelven a cerrado (uno que se está ejecutando termina igual).
create or replace function public.planificar_grt_cancelar(p_corrida bigint)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_c record;
begin
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  select * into v_c from public.planificar_grt_corridas c where c.id = p_corrida;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe la corrida.';
  end if;
  if v_c.creada_por is distinct from (select auth.uid()) and not public.es_admin() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'La corrida es de otro usuario.';
  end if;
  update public.planificar_grt_planes p
  set estado = 'cerrado', corrida_id = null, orden = null
  where p.corrida_id = p_corrida and p.estado = 'pendiente' and (p.tomado_en is null or p.tomado_en < now() - interval '6 minutes');
  if not exists (select 1 from public.planificar_grt_planes p where p.corrida_id = p_corrida and p.estado = 'pendiente') then
    update public.planificar_grt_corridas c
    set estado = 'cancelada', mensaje = 'Cancelada por el usuario.', finalizada_en = now(), actualizada_en = now()
    where c.id = p_corrida and c.estado = 'en_curso';
  end if;
end;
$function$;
revoke all on function public.planificar_grt_cancelar(bigint) from public, anon;
grant execute on function public.planificar_grt_cancelar(bigint) to authenticated;
