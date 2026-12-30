-- =============================================================================
-- Expedición › KPI de control de guías. Contrato: src/schemas/expedicion/kpiControlGuias.ts
-- Solo lectura sobre los controles de Control de Bultos. No crea tablas ni cambia RLS. No toca el WMS.
-- =============================================================================

/* ---------------- Permiso (el módulo 'expedicion' ya existe) ---------------- */

insert into public.permisos (clave, modulo, descripcion) values
  ('expedicion.kpi_control_guias', 'expedicion', 'Expedición · KPI de control de guías: ver y exportar')
on conflict (clave) do nothing;

/* ---------------- RPC ---------------- */

-- Security definer: quien tiene solo este permiso no puede leer las tablas de controles.

-- Resumen por mes de inicio (hora argentina) y usuario. Bultos y minutos: solo de los terminados, largos incluidos.
-- Largo = más de 60 minutos; tiene que coincidir con MINUTOS_LARGO del contrato.
create or replace function public.expedicion_kpi_control_guias()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if not public.tiene_permiso_alguna('expedicion.kpi_control_guias') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.kpi_control_guias.';
  end if;
  return (
    with bultos as (
      select b.control_id, count(b.leido_en) as escaneados
      from public.expedicion_controles_bultos b
      group by b.control_id
    ), controles as (
      select to_char(c.iniciado_en at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM') as mes,
        coalesce(nullif(btrim(p.nombre), ''), nullif(btrim(c.iniciado_por_nombre), ''), 'Sin nombre') as usuario,
        c.resultado,
        c.finalizado_en is not null as terminado,
        coalesce(c.finalizado_en - c.iniciado_en > interval '60 minutes', false) as largo,
        coalesce(n.escaneados, 0) as escaneados,
        greatest(extract(epoch from c.finalizado_en - c.iniciado_en) / 60, 0) as minutos    -- 0 = en curso
      from public.expedicion_controles c
      left join public.perfiles p on p.user_id = c.iniciado_por
      left join bultos n on n.control_id = c.id
    ), filas as (
      select k.mes, k.usuario,
        count(*) as guias,
        count(*) filter (where k.terminado) as con_tiempo,
        count(*) filter (where k.resultado = 'incompleto') as incompletas,
        coalesce(sum(k.escaneados) filter (where k.terminado), 0) as bultos,
        round(coalesce(sum(k.minutos), 0), 4) as minutos,
        count(*) filter (where k.largo) as largos_guias,
        coalesce(sum(k.escaneados) filter (where k.largo), 0) as largos_bultos,
        round(coalesce(sum(k.minutos) filter (where k.largo), 0), 4) as largos_minutos
      from controles k
      group by k.mes, k.usuario
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'mes', f.mes, 'usuario', f.usuario, 'guias', f.guias, 'conTiempo', f.con_tiempo, 'incompletas', f.incompletas,
      'bultos', f.bultos, 'minutos', f.minutos,
      'largos', jsonb_build_object('guias', f.largos_guias, 'bultos', f.largos_bultos, 'minutos', f.largos_minutos)
    ) order by f.mes desc, f.usuario), '[]'::jsonb)
    from filas f
  );
end;
$function$;
revoke all on function public.expedicion_kpi_control_guias() from public, anon;
grant execute on function public.expedicion_kpi_control_guias() to authenticated;

-- Detalle por control, para el Excel. p_mes 'YYYY-MM' (mes de inicio, hora argentina); null = todos.
create or replace function public.expedicion_kpi_control_guias_detalle(p_mes text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  v_desde timestamptz := '-infinity';
  v_hasta timestamptz := 'infinity';
begin
  if not public.tiene_permiso_alguna('expedicion.kpi_control_guias') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.kpi_control_guias.';
  end if;
  if p_mes is not null then
    if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El mes tiene que venir como AAAA-MM.';
    end if;
    v_desde := (p_mes || '-01')::timestamp at time zone 'America/Argentina/Buenos_Aires';
    v_hasta := ((p_mes || '-01')::timestamp + interval '1 month') at time zone 'America/Argentina/Buenos_Aires';
  end if;

  return (
    with controles as (
      select c.*
      from public.expedicion_controles c
      where c.iniciado_en >= v_desde and c.iniciado_en < v_hasta
    ), bultos as (
      select b.control_id, count(b.leido_en) as escaneados, count(*) as esperados
      from public.expedicion_controles_bultos b
      join controles c on c.id = b.control_id
      group by b.control_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'hojaId', c.hoja_id, 'hojaFecha', c.hoja_fecha,
      'local', jsonb_build_object('codigo', c.local_codigo, 'nombre', coalesce(c.local_nombre, '')),
      'usuario', coalesce(nullif(btrim(p.nombre), ''), nullif(btrim(c.iniciado_por_nombre), ''), 'Sin nombre'),
      'resultado', c.resultado,
      'escaneados', coalesce(n.escaneados, 0), 'esperados', coalesce(n.esperados, 0),
      'iniciadoEn', c.iniciado_en, 'finalizadoEn', c.finalizado_en
    ) order by c.iniciado_en desc, c.id desc), '[]'::jsonb)
    from controles c
    left join public.perfiles p on p.user_id = c.iniciado_por
    left join bultos n on n.control_id = c.id
  );
end;
$function$;
revoke all on function public.expedicion_kpi_control_guias_detalle(text) from public, anon;
grant execute on function public.expedicion_kpi_control_guias_detalle(text) to authenticated;
