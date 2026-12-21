-- =============================================================================
-- Asignar pickers: solo olas planificadas en el tablero (no AWADA) + regla Ecom.
-- Contrato: src/schemas/planificacion/pickers.ts
--  - regla 'ecom' (olas Ecom SU/MU: cada piso → 1 picker cada 120 u.).
--  - planificar_pickers_olas_tablero(p_desde): nombres y ventana de ejecución de lo que el tablero mandó al WMS
--    (planes GR&T no AWADA y olas Ecom SU/MU). El WMS no guarda quién la planificó: la ola se reconoce por nombre
--    + hora de creación dentro de la ventana. Security definer para no depender de los permisos de marca / Ecom del
--    usuario; se exige planificar_puede_ver(). Solo lectura.
-- =============================================================================

alter table public.planificar_pickers_asignaciones drop constraint planificar_pickers_asignaciones_regla_check;
alter table public.planificar_pickers_asignaciones
  add constraint planificar_pickers_asignaciones_regla_check check (regla in ('cal_perf', 'resto', 'ecom'));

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
revoke all on function public.planificar_pickers_olas_tablero(timestamptz) from public, anon;
grant execute on function public.planificar_pickers_olas_tablero(timestamptz) to authenticated;
