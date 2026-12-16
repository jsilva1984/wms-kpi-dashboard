-- Status Remanentes › Predespacho: planes de predespacho (contenedores + local destino) que se ejecutan en el WMS.
-- Contrato: src/schemas/predespacho/predespacho.ts

insert into public.permisos (clave, modulo, descripcion) values
  ('remanentes.predespacho', 'remanentes', 'Status Remanentes · Predespacho: armar planes'),
  ('remanentes.predespacho_ejecutar', 'remanentes', 'Status Remanentes · Predespacho: predespachar en el WMS')
on conflict (clave) do nothing;

create or replace function public.predespacho_puede_ver()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.tiene_permiso_alguna('remanentes.predespacho') or public.tiene_permiso_alguna('remanentes.predespacho_ejecutar');
$function$;
revoke all on function public.predespacho_puede_ver() from public, anon;
grant execute on function public.predespacho_puede_ver() to authenticated;

create table public.predespacho_planes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(nombre) between 1 and 120),
  cliente_wms_id integer not null check (cliente_wms_id > 0),
  cliente_codigo text not null,
  cliente_nombre text not null,
  -- [{contenedor, validacion, clienteActual, unidades, remito, otroPlan}] (validación al armar el plan)
  contenedores jsonb not null check (jsonb_typeof(contenedores) = 'array'),
  unidades numeric not null default 0,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'EJECUTANDO', 'EJECUTADO', 'PARCIAL', 'ERROR')),
  creado_por uuid references auth.users (id) on delete set null,
  creado_por_email text,
  creado_en timestamptz not null default now(),
  ejecutado_por uuid references auth.users (id) on delete set null,
  ejecutado_por_email text,
  ejecutado_en timestamptz,
  -- [{contenedor, ok, reasignadoDesde, remito, error}]
  resultados jsonb not null default '[]'::jsonb check (jsonb_typeof(resultados) = 'array'),
  mensaje text,
  -- PDF de remitos devuelto por el WMS, en base64.
  pdf text,
  tiene_pdf boolean generated always as (pdf is not null) stored
);
create index predespacho_planes_estado_idx on public.predespacho_planes (estado, creado_en desc);

alter table public.predespacho_planes enable row level security;
create policy predespacho_planes_select on public.predespacho_planes for select to authenticated using (public.predespacho_puede_ver());
revoke all on public.predespacho_planes from anon, authenticated;
grant select on public.predespacho_planes to authenticated;

create or replace function public.predespacho_email(p_uid uuid)
returns text language sql stable security definer set search_path to '' as $function$
  select coalesce(u.email, p.email) from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = p_uid;
$function$;
revoke all on function public.predespacho_email(uuid) from public, anon, authenticated;

-- Crea un plan pendiente. Rechaza contenedores que ya estén en otro plan sin terminar.
create or replace function public.predespacho_crear(
  p_nombre text, p_cliente_id integer, p_cliente_codigo text, p_cliente_nombre text, p_contenedores jsonb
) returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_dup text;
begin
  if not public.tiene_permiso_alguna('remanentes.predespacho') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.predespacho.';
  end if;
  if p_contenedores is null or jsonb_typeof(p_contenedores) <> 'array' or jsonb_array_length(p_contenedores) = 0
     or jsonb_array_length(p_contenedores) > 100 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El plan no tiene contenedores (o tiene más de 100).';
  end if;
  select string_agg(distinct x ->> 'contenedor', ', ') into v_dup
  from jsonb_array_elements(p_contenedores) x
  where exists (
    select 1 from public.predespacho_planes p, jsonb_array_elements(p.contenedores) y
    where p.estado in ('PENDIENTE', 'EJECUTANDO') and y ->> 'contenedor' = x ->> 'contenedor');
  if v_dup is not null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Ya están en otro plan pendiente: ' || v_dup;
  end if;
  insert into public.predespacho_planes (nombre, cliente_wms_id, cliente_codigo, cliente_nombre, contenedores, unidades,
                                         creado_por, creado_por_email)
  values (btrim(p_nombre), p_cliente_id, btrim(p_cliente_codigo), btrim(p_cliente_nombre), p_contenedores,
          coalesce((select sum(coalesce((x ->> 'unidades')::numeric, 0)) from jsonb_array_elements(p_contenedores) x), 0),
          v_uid, public.predespacho_email(v_uid))
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.predespacho_crear(text, integer, text, text, jsonb) from public, anon;
grant execute on function public.predespacho_crear(text, integer, text, text, jsonb) to authenticated;

-- Borra un plan pendiente (los ejecutados quedan como historial).
create or replace function public.predespacho_eliminar(p_id uuid)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('remanentes.predespacho') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.predespacho.';
  end if;
  delete from public.predespacho_planes where id = p_id and estado = 'PENDIENTE';
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.predespacho_eliminar(uuid) from public, anon;
grant execute on function public.predespacho_eliminar(uuid) to authenticated;

-- Toma el plan para ejecutarlo (evita dos ejecuciones). También retoma uno que quedó EJECUTANDO > 10 min (corte).
create or replace function public.predespacho_iniciar(p_id uuid)
returns boolean language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_n integer;
begin
  if not public.tiene_permiso_alguna('remanentes.predespacho_ejecutar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.predespacho_ejecutar.';
  end if;
  update public.predespacho_planes
  set estado = 'EJECUTANDO', ejecutado_por = v_uid, ejecutado_por_email = public.predespacho_email(v_uid), ejecutado_en = now()
  where id = p_id and (estado = 'PENDIENTE' or (estado = 'EJECUTANDO' and ejecutado_en < now() - interval '10 minutes'));
  get diagnostics v_n = row_count;
  return v_n = 1;
end;
$function$;
revoke all on function public.predespacho_iniciar(uuid) from public, anon;
grant execute on function public.predespacho_iniciar(uuid) to authenticated;

-- Guarda el resultado de la ejecución.
create or replace function public.predespacho_terminar(p_id uuid, p_estado text, p_resultados jsonb, p_mensaje text, p_pdf text)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if not public.tiene_permiso_alguna('remanentes.predespacho_ejecutar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.predespacho_ejecutar.';
  end if;
  if p_estado not in ('EJECUTADO', 'PARCIAL', 'ERROR') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Estado final inválido.';
  end if;
  update public.predespacho_planes
  set estado = p_estado, resultados = coalesce(p_resultados, '[]'::jsonb), mensaje = nullif(btrim(p_mensaje), ''),
      pdf = coalesce(nullif(p_pdf, ''), pdf), ejecutado_en = now()
  where id = p_id and estado = 'EJECUTANDO';
end;
$function$;
revoke all on function public.predespacho_terminar(uuid, text, jsonb, text, text) from public, anon;
grant execute on function public.predespacho_terminar(uuid, text, jsonb, text, text) to authenticated;
