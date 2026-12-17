-- Planeamiento No Ecom: "sin stock" no es un error y un plan nunca se corta a la mitad.
--
-- 1. Estado nuevo `sin_stock`: el WMS respondió ADVERTENCIA de solo "no hay stock en el sector indicado" en alguna ola.
--    Es el resultado normal de planificar algo sin stock; lo que no se surtió queda pendiente en el WMS.
-- 2. `progreso` (jsonb): lo que un tramo de un plan AWADA le deja al siguiente (sin surtir, líneas con falla, olas
--    enviadas, fallas, detalle, avisos). `sin_surtir` queda sin uso (lo sigue leyendo la versión anterior del tablero
--    hasta el deploy); se borra en una migración posterior.
-- 3. planificar_grt_avance (tramo de AWADA) ya no corta la corrida: el plan sigue hasta enviar todas sus olas. El corte
--    por 3 fallas seguidas se evalúa recién en planificar_grt_resultado, entre planes.

alter table public.planificar_grt_planes
  drop constraint planificar_grt_planes_estado_check,
  add constraint planificar_grt_planes_estado_check
    check (estado = any (array['cerrado', 'pendiente', 'ok', 'sin_stock', 'error', 'omitida'])),
  add column progreso jsonb not null default '{}'::jsonb,
  add constraint planificar_grt_planes_progreso_check check (jsonb_typeof(progreso) = 'object');

create or replace function public.planificar_grt_liberar(p_corrida bigint, p_estado text, p_mensaje text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  update public.planificar_grt_planes
  set estado = 'cerrado', corrida_id = null, orden = null, tomado_en = null,
      sin_surtir = '{}'::jsonb, progreso = '{}'::jsonb
  where corrida_id = p_corrida and estado = 'pendiente';
  update public.planificar_grt_corridas
  set estado = p_estado, mensaje = coalesce(p_mensaje, mensaje), finalizada_en = now(), actualizada_en = now()
  where id = p_corrida and estado = 'en_curso';
end;
$function$;
revoke all on function public.planificar_grt_liberar(bigint, text, text) from public, anon, authenticated;

-- Cambia el nombre del último parámetro (p_sin_surtir → p_progreso): hay que recrearla.
drop function public.planificar_grt_avance(bigint, text, text[], jsonb);
create function public.planificar_grt_avance(p_plan bigint, p_mensaje text, p_envios text[], p_progreso jsonb)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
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
      progreso = case when jsonb_typeof(p_progreso) = 'object' then p_progreso else p.progreso end
  where p.id = p_plan;
  -- Solo se lleva la cuenta de fallas seguidas; el corte (si corresponde) lo hace planificar_grt_resultado al terminar
  -- el plan, nunca a la mitad.
  select c.fallas_seguidas into v_fallas from public.planificar_grt_corridas c where c.id = v_p.corrida_id;
  foreach v_e in array coalesce(p_envios, '{}'::text[]) loop
    v_fallas := case when v_e = 'ok' then 0 else v_fallas + 1 end;
  end loop;
  update public.planificar_grt_corridas c set fallas_seguidas = v_fallas, actualizada_en = now() where c.id = v_p.corrida_id;
  select c.estado into v_estado from public.planificar_grt_corridas c where c.id = v_p.corrida_id;
  return v_estado;
end;
$function$;
revoke all on function public.planificar_grt_avance(bigint, text, text[], jsonb) from public, anon;
grant execute on function public.planificar_grt_avance(bigint, text, text[], jsonb) to authenticated;

create or replace function public.planificar_grt_resultado(p_plan bigint, p_resultado text, p_mensaje text, p_planificadas jsonb, p_envios text[])
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare v_uid uuid := (select auth.uid()); v_p record; v_fallas integer; v_e text; v_estado text;
begin
  if p_resultado not in ('ok', 'sin_stock', 'error', 'omitida') then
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
      ejecutado_en = now(), ejecutado_por_email = public.planificar_email(v_uid), progreso = '{}'::jsonb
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
  -- Entre planes: con 3 envíos fallidos seguidos no se toma el plan siguiente (el plan en curso ya terminó entero).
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
