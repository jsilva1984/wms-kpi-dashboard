-- Predespacho también desde Pendiente de Despacho: mismos planes, con `origen` ('remanentes' | 'despacho').
-- Los de despacho no reasignan ni tienen un cliente único (cada contenedor ya tiene su local en el WMS).
-- Contrato: src/schemas/predespacho/predespacho.ts

insert into public.permisos (clave, modulo, descripcion) values
  ('despacho.predespacho', 'despacho', 'Pendiente de Despacho · Predespacho: armar planes'),
  ('despacho.predespacho_ejecutar', 'despacho', 'Pendiente de Despacho · Predespacho: predespachar en el WMS')
on conflict (clave) do nothing;

alter table public.predespacho_planes
  add column origen text not null default 'remanentes' check (origen in ('remanentes', 'despacho'));
alter table public.predespacho_planes alter column cliente_wms_id drop not null;
alter table public.predespacho_planes alter column cliente_codigo drop not null;
alter table public.predespacho_planes alter column cliente_nombre drop not null;
alter table public.predespacho_planes
  add constraint predespacho_planes_cliente_remanentes check (origen <> 'remanentes' or cliente_wms_id is not null);
create index predespacho_planes_origen_idx on public.predespacho_planes (origen, estado, creado_en desc);

-- Permisos por origen.
create or replace function public.predespacho_puede(p_origen text, p_ejecutar boolean)
returns boolean language sql stable security definer set search_path to '' as $function$
  select case p_origen
    when 'remanentes' then public.tiene_permiso_alguna(case when p_ejecutar then 'remanentes.predespacho_ejecutar' else 'remanentes.predespacho' end)
    when 'despacho' then public.tiene_permiso_alguna(case when p_ejecutar then 'despacho.predespacho_ejecutar' else 'despacho.predespacho' end)
    else false end;
$function$;
revoke all on function public.predespacho_puede(text, boolean) from public, anon;
grant execute on function public.predespacho_puede(text, boolean) to authenticated;

drop policy predespacho_planes_select on public.predespacho_planes;
create policy predespacho_planes_select on public.predespacho_planes for select to authenticated
  using (public.predespacho_puede(origen, false) or public.predespacho_puede(origen, true));

drop function public.predespacho_crear(text, integer, text, text, jsonb);
drop function public.predespacho_puede_ver();

-- Crea un plan pendiente. Rechaza contenedores que ya estén en otro plan sin terminar (de cualquier origen).
create or replace function public.predespacho_crear(
  p_origen text, p_nombre text, p_cliente_id integer, p_cliente_codigo text, p_cliente_nombre text, p_contenedores jsonb
) returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_dup text;
begin
  if not public.predespacho_puede(p_origen, false) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ' || coalesce(p_origen, '?') || '.predespacho.';
  end if;
  if p_contenedores is null or jsonb_typeof(p_contenedores) <> 'array' or jsonb_array_length(p_contenedores) = 0
     or jsonb_array_length(p_contenedores) > 100 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El plan no tiene contenedores (o tiene más de 100).';
  end if;
  if p_origen = 'remanentes' and p_cliente_id is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta el cliente destino.';
  end if;
  select string_agg(distinct x ->> 'contenedor', ', ') into v_dup
  from jsonb_array_elements(p_contenedores) x
  where exists (
    select 1 from public.predespacho_planes p, jsonb_array_elements(p.contenedores) y
    where p.estado in ('PENDIENTE', 'EJECUTANDO') and y ->> 'contenedor' = x ->> 'contenedor');
  if v_dup is not null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Ya están en otro plan pendiente: ' || v_dup;
  end if;
  insert into public.predespacho_planes (origen, nombre, cliente_wms_id, cliente_codigo, cliente_nombre, contenedores, unidades,
                                         creado_por, creado_por_email)
  values (p_origen, btrim(p_nombre), p_cliente_id, nullif(btrim(p_cliente_codigo), ''), nullif(btrim(p_cliente_nombre), ''), p_contenedores,
          coalesce((select sum(coalesce((x ->> 'unidades')::numeric, 0)) from jsonb_array_elements(p_contenedores) x), 0),
          v_uid, public.predespacho_email(v_uid))
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.predespacho_crear(text, text, integer, text, text, jsonb) from public, anon;
grant execute on function public.predespacho_crear(text, text, integer, text, text, jsonb) to authenticated;

create or replace function public.predespacho_eliminar(p_id uuid)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_n integer; v_origen text;
begin
  select origen into v_origen from public.predespacho_planes where id = p_id;
  if v_origen is null then return 0; end if;
  if not public.predespacho_puede(v_origen, false) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ' || v_origen || '.predespacho.';
  end if;
  delete from public.predespacho_planes where id = p_id and estado = 'PENDIENTE';
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;

create or replace function public.predespacho_iniciar(p_id uuid)
returns boolean language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_n integer; v_origen text;
begin
  select origen into v_origen from public.predespacho_planes where id = p_id;
  if v_origen is null then return false; end if;
  if not public.predespacho_puede(v_origen, true) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ' || v_origen || '.predespacho_ejecutar.';
  end if;
  update public.predespacho_planes
  set estado = 'EJECUTANDO', ejecutado_por = v_uid, ejecutado_por_email = public.predespacho_email(v_uid), ejecutado_en = now()
  where id = p_id and (estado = 'PENDIENTE' or (estado = 'EJECUTANDO' and ejecutado_en < now() - interval '10 minutes'));
  get diagnostics v_n = row_count;
  return v_n = 1;
end;
$function$;

create or replace function public.predespacho_terminar(p_id uuid, p_estado text, p_resultados jsonb, p_mensaje text, p_pdf text)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_origen text;
begin
  select origen into v_origen from public.predespacho_planes where id = p_id;
  if v_origen is null or not public.predespacho_puede(v_origen, true) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere permiso para predespachar.';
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
