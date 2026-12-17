-- F4 — Planificar pedidos No Ecom, modo AWADA.
-- Un plan AWADA guarda el reparto de sus líneas en olas de a N unidades (trozos que PARTEN líneas). Se manda una ola
-- del WMS por (subola, ola). Como un plan AWADA puede tener muchas olas, la ejecución avanza por tramos: cada pedido a
-- `siguiente` manda las olas que entran en su tiempo y deja el plan pendiente (planificar_grt_avance) para el próximo.

alter table public.planificar_grt_planes
  add column unidades_por_ola integer check (unidades_por_ola is null or unidades_por_ola between 1 and 3000),
  -- [{pedido, grupo, tienda, subola, ola, unidades}]
  add column olas jsonb check (olas is null or (jsonb_typeof(olas) = 'array' and jsonb_array_length(olas) >= 1)),
  -- {claveLinea: unidades} que el WMS dejó sin surtir (falta de stock) en tramos anteriores de un plan AWADA en curso.
  add column sin_surtir jsonb not null default '{}'::jsonb check (jsonb_typeof(sin_surtir) = 'object'),
  add constraint planificar_grt_planes_awada check ((unidades_por_ola is null) = (olas is null)),
  add constraint planificar_grt_planes_awada_sector check (unidades_por_ola is null or sector_id is not null);

-- Cierra una corrida en curso: sus planes sin ejecutar vuelven a cerrado. Igual que antes, y además olvida sin_surtir:
-- fuera de la corrida ese dato envejece y, si sobrara, podría dar por planificada una ola que no lo está (sin él, lo que
-- no se explique queda "a medias" y no se envía).
create or replace function public.planificar_grt_liberar(p_corrida bigint, p_estado text, p_mensaje text)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  update public.planificar_grt_planes
  set estado = 'cerrado', corrida_id = null, orden = null, tomado_en = null, sin_surtir = '{}'::jsonb
  where corrida_id = p_corrida and estado = 'pendiente';
  update public.planificar_grt_corridas
  set estado = p_estado, mensaje = coalesce(p_mensaje, mensaje), finalizada_en = now(), actualizada_en = now()
  where id = p_corrida and estado = 'en_curso';
end;
$function$;
revoke all on function public.planificar_grt_liberar(bigint, text, text) from public, anon, authenticated;

-- Cierra un plan (no toca el WMS). Igual que antes, más unidades_por_ola y olas en los planes AWADA.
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
    unidades_por_ola, olas, creado_por, creado_por_email)
  values (btrim(p_plan ->> 'nombre'), nullif(btrim(p_plan ->> 'nombre_cal_perf'), ''),
    coalesce((p_plan ->> 'una_sola_ola')::boolean, false), p_plan ->> 'tipo_orden',
    (p_plan ->> 'es_pes')::boolean, (p_plan ->> 'retira')::boolean, v_marca, p_plan ->> 'seller',
    (p_plan ->> 'sector_id')::integer, p_plan ->> 'sector_nombre', (p_plan ->> 'picker_id')::integer, p_plan ->> 'picker_sso',
    p_plan -> 'lineas', jsonb_array_length(p_plan -> 'lineas'), (p_plan ->> 'cantidad_subolas')::integer,
    (p_plan ->> 'unidades')::integer, coalesce(p_plan -> 'subolas', '[]'::jsonb),
    (p_plan ->> 'unidades_por_ola')::integer, nullif(p_plan -> 'olas', 'null'::jsonb), v_uid, public.planificar_email(v_uid))
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.planificar_grt_cerrar(jsonb) from public, anon;
grant execute on function public.planificar_grt_cerrar(jsonb) to authenticated;

-- Avance de un plan que no terminó en este pedido (AWADA con muchas olas): suma sus envíos a las fallas seguidas de la
-- corrida, guarda el mensaje de avance y las unidades sin surtir hasta ahora, y lo suelta (tomado_en = null) para que el próximo `siguiente` lo retome.
-- Con 3 fallas seguidas corta la corrida (sus planes sin terminar vuelven a cerrado). Devuelve el estado de la corrida.
create or replace function public.planificar_grt_avance(p_plan bigint, p_mensaje text, p_envios text[], p_sin_surtir jsonb)
returns text language plpgsql security definer set search_path to '' as $function$
declare v_p record; v_fallas integer; v_e text; v_estado text;
begin
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  select * into v_p from public.planificar_grt_planes p where p.id = p_plan;
  if not found or v_p.estado <> 'pendiente' or v_p.corrida_id is null then
    raise exception 'CONFLICTO' using errcode = '23505', detail = 'El plan ya tenía resultado o no está en una corrida.';
  end if;
  if not public.tiene_permiso('noecom.planificar_ejecutar', v_p.marca_id) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar_ejecutar.';
  end if;
  update public.planificar_grt_planes p
  set mensaje = left(nullif(btrim(p_mensaje), ''), 2000), tomado_en = null,
      sin_surtir = case when jsonb_typeof(p_sin_surtir) = 'object' then p_sin_surtir else p.sin_surtir end
  where p.id = p_plan;
  select c.fallas_seguidas into v_fallas from public.planificar_grt_corridas c where c.id = v_p.corrida_id;
  foreach v_e in array coalesce(p_envios, '{}'::text[]) loop
    v_fallas := case when v_e = 'ok' then 0 else v_fallas + 1 end;
  end loop;
  update public.planificar_grt_corridas c set fallas_seguidas = v_fallas, actualizada_en = now() where c.id = v_p.corrida_id;
  if v_fallas >= 3 then
    update public.planificar_grt_corridas c set cortada_por_fallas = true where c.id = v_p.corrida_id;
    perform public.planificar_grt_liberar(v_p.corrida_id, 'cortada', 'Se cortó la corrida: fallaron 3 envíos seguidos.');
  end if;
  select c.estado into v_estado from public.planificar_grt_corridas c where c.id = v_p.corrida_id;
  return v_estado;
end;
$function$;
revoke all on function public.planificar_grt_avance(bigint, text, text[], jsonb) from public, anon;
grant execute on function public.planificar_grt_avance(bigint, text, text[], jsonb) to authenticated;
