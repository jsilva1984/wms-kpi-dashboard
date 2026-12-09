-- =============================================================================
-- Aplicada: 20261209173341_ecom_funciones.
-- Fase F5: funciones de lectura de Status de Preparación Ecom.
--
-- Contrato: src/schemas/ecom/ecom.ts
-- Reglas:   src/lib/reglas/ecom.ts (mismas condiciones en SQL)
--   * estado    = upper(btrim(coalesce(estado_pedido, '')))   (null -> '')
--   * cancelado = lower(btrim(coalesce(cancelado, ''))) = 'true'
--   * Contables Resumen: coalesce(p_incluir_todos, false) -> todas; si no,
--       estado NOT IN ('OD_DESPACHADO','OD_CARGA_CAMION','OD_RECIBIDO_DEV')
--       (OD_CANCELADA SÍ entra; el flag `cancelado` NO excluye).
--       pick/sep efectivos: OD_CANCELADA aporta 0.
--       canceladas_cliente:   OD_CANCELADA -> uni.
--       canceladas_sin_stock: OD_CARGA_CAMION con uni - uni_sep > 0 -> uni - uni_sep.
--   * Contables Por Fecha / Por Pedidos: not cancelado y estado NOT IN
--       ('OD_CANCELADA','OD_DESPACHADO','OD_CARGA_CAMION','OD_RECIBIDO_DEV'); sumas crudas.
--   * Fechas: con p_desde o p_hasta no null, las filas sin fecha quedan afuera
--       (comparar null con >= / <= da null -> excluida).
--   * pedidos = count(distinct pedido). Sumas bigint (coalesce 0).
--
-- Funciones (todas: language sql, stable, SECURITY INVOKER, search_path '' ->
-- aplica la RLS del que llama; filtran además marca_id = any(p_marcas)):
--   1. ecom_resumen(p_marcas uuid[], p_desde date, p_hasta date, p_incluir_todos boolean)
--        -> (marca_id, uni, pick, sep, canceladas_cliente, canceladas_sin_stock, pedidos)
--           order: uni desc, marca_id
--   2. ecom_resumen_canal(p_marca uuid, p_desde date, p_hasta date, p_incluir_todos boolean)
--        -> (canal, uni, pick, sep, canceladas_cliente, canceladas_sin_stock, pedidos)
--           order: uni desc, canal
--   3. ecom_fechas(p_marcas uuid[]) -> jsonb ["YYYY-MM-DD", ..., null]  ('[]' si no hay)
--   4. ecom_por_fecha(p_marcas uuid[])
--        -> (fecha, marca_id, canal, uni, pick, sep)
--           order: fecha desc nulls last, uni desc, marca_id, canal
--   5. ecom_por_pedidos(p_marcas uuid[])
--        -> (pedido, nombre_pedido, marca_id, canal, sector, fecha, uni, pick, sep)
--           order: fecha desc nulls last, pedido, marca_id
--
-- Todos los ORDER BY son totales (únicos por la clave de agrupación) para que la
-- paginación con .range() de a 1.000 sea estable.
--
-- Índices: pedidos_ecom (marca_id, fecha_creacion) y (marca_id, canal_ooll) ya
-- existen; no se crean nuevos.
--
-- Requisitos: 20261209134721_ingesta.sql, 20261209160810_maestros_derivados.sql.
-- No crea tablas (solo funciones). Script re-ejecutable.
-- =============================================================================


-- =============================================================================
-- 1. ecom_resumen
-- =============================================================================
create or replace function public.ecom_resumen(
  p_marcas          uuid[],
  p_desde           date,
  p_hasta           date,
  p_incluir_todos   boolean
)
returns table (
  marca_id              uuid,
  uni                   bigint,
  pick                  bigint,
  sep                   bigint,
  canceladas_cliente    bigint,
  canceladas_sin_stock  bigint,
  pedidos               bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    x.marca_id,
    coalesce(sum(x.uni), 0)::bigint,
    coalesce(sum(case when x.estado = 'OD_CANCELADA' then 0 else x.uni_pick end), 0)::bigint,
    coalesce(sum(case when x.estado = 'OD_CANCELADA' then 0 else x.uni_sep end), 0)::bigint,
    coalesce(sum(case when x.estado = 'OD_CANCELADA' then x.uni else 0 end), 0)::bigint,
    coalesce(sum(case when x.estado = 'OD_CARGA_CAMION' and x.uni - x.uni_sep > 0
                      then x.uni - x.uni_sep else 0 end), 0)::bigint,
    count(distinct x.pedido)::bigint
  from (
    select
      pe.marca_id, pe.pedido, pe.uni, pe.uni_pick, pe.uni_sep,
      upper(btrim(coalesce(pe.estado_pedido, ''))) as estado
    from public.pedidos_ecom pe
    where pe.marca_id = any (p_marcas)
      and (p_desde is null or pe.fecha_creacion >= p_desde)
      and (p_hasta is null or pe.fecha_creacion <= p_hasta)
  ) x
  where coalesce(p_incluir_todos, false)
     or x.estado not in ('OD_DESPACHADO', 'OD_CARGA_CAMION', 'OD_RECIBIDO_DEV')
  group by x.marca_id
  order by 2 desc, 1;
$$;

comment on function public.ecom_resumen(uuid[], date, date, boolean) is
  'F5 Resumen Ecom por marca (contables Resumen; filtros opcionales de fecha y demanda total). '
  'Security invoker (RLS del llamador). Orden: uni desc, marca_id.';


-- =============================================================================
-- 2. ecom_resumen_canal
-- =============================================================================
create or replace function public.ecom_resumen_canal(
  p_marca           uuid,
  p_desde           date,
  p_hasta           date,
  p_incluir_todos   boolean
)
returns table (
  canal                 text,
  uni                   bigint,
  pick                  bigint,
  sep                   bigint,
  canceladas_cliente    bigint,
  canceladas_sin_stock  bigint,
  pedidos               bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    x.canal_ooll,
    coalesce(sum(x.uni), 0)::bigint,
    coalesce(sum(case when x.estado = 'OD_CANCELADA' then 0 else x.uni_pick end), 0)::bigint,
    coalesce(sum(case when x.estado = 'OD_CANCELADA' then 0 else x.uni_sep end), 0)::bigint,
    coalesce(sum(case when x.estado = 'OD_CANCELADA' then x.uni else 0 end), 0)::bigint,
    coalesce(sum(case when x.estado = 'OD_CARGA_CAMION' and x.uni - x.uni_sep > 0
                      then x.uni - x.uni_sep else 0 end), 0)::bigint,
    count(distinct x.pedido)::bigint
  from (
    select
      pe.canal_ooll, pe.pedido, pe.uni, pe.uni_pick, pe.uni_sep,
      upper(btrim(coalesce(pe.estado_pedido, ''))) as estado
    from public.pedidos_ecom pe
    where pe.marca_id = p_marca
      and (p_desde is null or pe.fecha_creacion >= p_desde)
      and (p_hasta is null or pe.fecha_creacion <= p_hasta)
  ) x
  where coalesce(p_incluir_todos, false)
     or x.estado not in ('OD_DESPACHADO', 'OD_CARGA_CAMION', 'OD_RECIBIDO_DEV')
  group by x.canal_ooll
  order by 2 desc, 1;
$$;

comment on function public.ecom_resumen_canal(uuid, date, date, boolean) is
  'F5 Resumen Ecom por canal_ooll (MELI | INTRALOG) de UNA marca (mismos filtros que ecom_resumen). '
  'Security invoker (RLS del llamador). Orden: uni desc, canal.';


-- =============================================================================
-- 3. ecom_fechas
-- =============================================================================
-- Sobre TODA la tabla de esas marcas (sin regla de contables ni filtros).
create or replace function public.ecom_fechas(p_marcas uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((
    select jsonb_agg(f.fecha order by f.fecha asc nulls last)
    from (
      select distinct pe.fecha_creacion as fecha
      from public.pedidos_ecom pe
      where pe.marca_id = any (p_marcas)
    ) f
  ), '[]'::jsonb);
$$;

comment on function public.ecom_fechas(uuid[]) is
  'F5 Fechas con datos Ecom de las marcas: jsonb array asc, null al final si hay filas sin fecha; '
  '''[]'' si no hay. Sin filtro de contables. Security invoker.';


-- =============================================================================
-- 4. ecom_por_fecha
-- =============================================================================
create or replace function public.ecom_por_fecha(p_marcas uuid[])
returns table (
  fecha     date,
  marca_id  uuid,
  canal     text,
  uni       bigint,
  pick      bigint,
  sep       bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    pe.fecha_creacion,
    pe.marca_id,
    pe.canal_ooll,
    coalesce(sum(pe.uni), 0)::bigint,
    coalesce(sum(pe.uni_pick), 0)::bigint,
    coalesce(sum(pe.uni_sep), 0)::bigint
  from public.pedidos_ecom pe
  where pe.marca_id = any (p_marcas)
    and lower(btrim(coalesce(pe.cancelado, ''))) <> 'true'
    and upper(btrim(coalesce(pe.estado_pedido, '')))
        not in ('OD_CANCELADA', 'OD_DESPACHADO', 'OD_CARGA_CAMION', 'OD_RECIBIDO_DEV')
  group by pe.fecha_creacion, pe.marca_id, pe.canal_ooll
  order by 1 desc nulls last, 4 desc, 2, 3;
$$;

comment on function public.ecom_por_fecha(uuid[]) is
  'F5 Por Fecha Ecom: contables (no cancelado, sin estados excluidos) agregadas por (fecha, marca, canal_ooll). '
  'Security invoker. Orden: fecha desc nulls last, uni desc, marca_id, canal.';


-- =============================================================================
-- 5. ecom_por_pedidos
-- =============================================================================
-- 1 fila = 1 pedido; se agrupa por (marca_id, pedido) por si hubiera duplicados.
create or replace function public.ecom_por_pedidos(p_marcas uuid[])
returns table (
  pedido         text,
  nombre_pedido  text,
  marca_id       uuid,
  canal          text,
  sector         text,
  fecha          date,
  uni            bigint,
  pick           bigint,
  sep            bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    pe.pedido,
    max(pe.nombre_pedido),
    pe.marca_id,
    max(pe.canal_ooll),
    coalesce(nullif(btrim(max(pe.sector)), ''), 'SIN SECTOR'),
    max(pe.fecha_creacion),
    coalesce(sum(pe.uni), 0)::bigint,
    coalesce(sum(pe.uni_pick), 0)::bigint,
    coalesce(sum(pe.uni_sep), 0)::bigint
  from public.pedidos_ecom pe
  where pe.marca_id = any (p_marcas)
    and lower(btrim(coalesce(pe.cancelado, ''))) <> 'true'
    and upper(btrim(coalesce(pe.estado_pedido, '')))
        not in ('OD_CANCELADA', 'OD_DESPACHADO', 'OD_CARGA_CAMION', 'OD_RECIBIDO_DEV')
  group by pe.marca_id, pe.pedido
  order by 6 desc nulls last, 1, 3;
$$;

comment on function public.ecom_por_pedidos(uuid[]) is
  'F5 Por Pedidos Ecom: una fila por (marca_id, pedido), contables (no cancelado, sin estados excluidos). '
  'Security invoker. Orden: fecha desc nulls last, pedido, marca_id.';


-- =============================================================================
-- 6. Grants de ejecución
-- =============================================================================
revoke execute on function public.ecom_resumen(uuid[], date, date, boolean)     from public, anon;
revoke execute on function public.ecom_resumen_canal(uuid, date, date, boolean) from public, anon;
revoke execute on function public.ecom_fechas(uuid[])                           from public, anon;
revoke execute on function public.ecom_por_fecha(uuid[])                        from public, anon;
revoke execute on function public.ecom_por_pedidos(uuid[])                      from public, anon;

grant execute on function public.ecom_resumen(uuid[], date, date, boolean)     to authenticated;
grant execute on function public.ecom_resumen_canal(uuid, date, date, boolean) to authenticated;
grant execute on function public.ecom_fechas(uuid[])                           to authenticated;
grant execute on function public.ecom_por_fecha(uuid[])                        to authenticated;
grant execute on function public.ecom_por_pedidos(uuid[])                      to authenticated;
