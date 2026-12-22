-- =============================================================================
-- Planificar No Ecom, AWADA modo "Pickeados". Contrato: src/schemas/planificacion/grt.ts
-- Pedidos de AWADA en OD_PICKEADA u OD_PLANIFICADA con unidades sin planificar: se planifican SOLO esas unidades,
-- con las mismas olas de a N unidades (por grupo o unificadas) que el modo actual. El modo actual (OD_PENDIENTE) no
-- cambia.
--  - planificar_grt_lineas.pickeado: la línea viene de un pedido pickeado (solo AWADA). Default false = como antes.
--  - planificar_grt_planes.pickeados: el plan AWADA se armó con líneas pickeadas (al ejecutar, una línea está hecha
--    cuando no le quedan unidades sin planificar, sin mirar OD_PENDIENTE).
-- =============================================================================

alter table public.planificar_grt_lineas
  add column if not exists pickeado boolean not null default false;

alter table public.planificar_grt_planes
  add column if not exists pickeados boolean not null default false;
alter table public.planificar_grt_planes
  add constraint planificar_grt_planes_pickeados_awada check (not pickeados or unidades_por_ola is not null);

/* ---------------- RPC: lectura (igual que antes + pickeado) ---------------- */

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
    tienda_nombre, grupo_cliente, subola, uni, uni_pend, fecha_creacion, retira, pickeado, leido_en)
  select x.pedido, x.grupo, x.tienda, x.tipo_orden, x.marca_id, x.seller, x.nombre_pedido, x.tienda_nombre,
         x.grupo_cliente, x.subola, x.uni, x.uni_pend, x.fecha_creacion, x.retira, coalesce(x.pickeado, false), now()
  from jsonb_to_recordset(p_filas) as x(pedido text, grupo text, tienda text, tipo_orden text, marca_id uuid,
    seller text, nombre_pedido text, tienda_nombre text, grupo_cliente text, subola text, uni integer,
    uni_pend integer, fecha_creacion date, retira boolean, pickeado boolean)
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

/* ---------------- RPC: cerrar (igual que antes + pickeados) ---------------- */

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
    unidades_por_ola, olas, pickeados, creado_por, creado_por_email)
  values (btrim(p_plan ->> 'nombre'), nullif(btrim(p_plan ->> 'nombre_cal_perf'), ''),
    coalesce((p_plan ->> 'una_sola_ola')::boolean, false), p_plan ->> 'tipo_orden',
    (p_plan ->> 'es_pes')::boolean, (p_plan ->> 'retira')::boolean, v_marca, p_plan ->> 'seller',
    (p_plan ->> 'sector_id')::integer, p_plan ->> 'sector_nombre', (p_plan ->> 'picker_id')::integer, p_plan ->> 'picker_sso',
    p_plan -> 'lineas', jsonb_array_length(p_plan -> 'lineas'), (p_plan ->> 'cantidad_subolas')::integer,
    (p_plan ->> 'unidades')::integer, coalesce(p_plan -> 'subolas', '[]'::jsonb),
    (p_plan ->> 'unidades_por_ola')::integer, nullif(p_plan -> 'olas', 'null'::jsonb),
    coalesce((p_plan ->> 'pickeados')::boolean, false), v_uid, public.planificar_email(v_uid))
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.planificar_grt_cerrar(jsonb) from public, anon;
grant execute on function public.planificar_grt_cerrar(jsonb) to authenticated;
