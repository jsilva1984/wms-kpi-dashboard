-- =============================================================================
-- Planificar pedidos No Ecom · Bolsas (insumos: una ola por local, todas las marcas).
-- Contrato: src/schemas/planificacion/grt.ts (GRUPOS_BOLSAS)
--  - planificar_grt_es_bolsas(lineas): true si TODAS las líneas del plan son de los 4 grupos de insumos. No hay columna
--    nueva: un plan nunca mezcla bolsas con mercadería (lo valida el servidor al cerrar).
--  - planificar_grt_crear_corrida: hasta 30 planes como siempre; hasta 100 si todos son de Bolsas.
--  - planificar_pickers_olas_tablero: las olas de Bolsas no se ofrecen en Asignar pickers (ya salen con picker).
-- Sin cambios de tablas ni de RLS.
-- =============================================================================

create or replace function public.planificar_grt_es_bolsas(p_lineas jsonb)
returns boolean
language sql immutable set search_path to '' as $function$
  select coalesce(bool_and(upper(btrim(x ->> 'grupo')) in ('VIDRIERA', 'MATERIALES EMPAQUE', 'PACKAGING', 'PROMOCION')), false)
  from jsonb_array_elements(p_lineas) x;
$function$;
revoke all on function public.planificar_grt_es_bolsas(jsonb) from public, anon;
grant execute on function public.planificar_grt_es_bolsas(jsonb) to authenticated;

create or replace function public.planificar_grt_crear_corrida(p_plan_ids bigint[], p_pausa integer)
returns bigint
language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_id bigint; v_vieja record; v_n integer;
begin
  if p_plan_ids is null or cardinality(p_plan_ids) = 0 or cardinality(p_plan_ids) > 100 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Una corrida lleva de 1 a 30 planes (hasta 100 si son todos de Bolsas).';
  end if;
  perform pg_advisory_xact_lock(hashtext('planificar_grt'));
  if exists (select 1 from public.planificar_grt_planes p where p.id = any (p_plan_ids)
             and not public.tiene_permiso('noecom.planificar_ejecutar', p.marca_id)) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar_ejecutar en la marca de cada plan.';
  end if;
  if cardinality(p_plan_ids) > 30 and exists (
    select 1 from public.planificar_grt_planes p where p.id = any (p_plan_ids) and not public.planificar_grt_es_bolsas(p.lineas)) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Una corrida lleva de 1 a 30 planes (hasta 100 si son todos de Bolsas).';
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

create or replace function public.planificar_pickers_olas_tablero(p_desde timestamptz)
returns table (origen text, nombres text[], desde timestamptz, hasta timestamptz)
language plpgsql stable security definer set search_path to '' as $function$
begin
  if not public.planificar_puede_ver() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar.';
  end if;
  return query
    select 'grt'::text,
           array_remove(array[p.nombre, p.nombre_cal_perf], null),
           coalesce(p.tomado_en, p.ejecutado_en),
           coalesce(p.ejecutado_en, now())
    from public.planificar_grt_planes p
    left join public.marcas m on m.id = p.marca_id
    where coalesce(p.tomado_en, p.ejecutado_en) >= p_desde
      and upper(coalesce(p.seller, '')) <> 'AWADA'
      and upper(coalesce(m.nombre, '')) <> 'AWADA'
      and not public.planificar_grt_es_bolsas(p.lineas)
    union all
    select 'ecom'::text,
           array[o.nombre],
           coalesce(o.tomado_en, o.ejecutada_en),
           coalesce(o.ejecutada_en, now())
    from public.olas_ecom_olas o
    join public.olas_ecom_corridas c on c.id = o.corrida_id
    where coalesce(o.tomado_en, o.ejecutada_en) >= p_desde
      and c.modalidad in ('SU', 'MU')
      and o.estado in ('ok', 'error');
end;
$function$;
