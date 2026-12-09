-- =============================================================================
-- Aplicada: 20261209162903_noecom_funciones.
-- Fase F4: funciones de lectura de Status de Preparación No Ecom.
--
-- Contrato: src/schemas/noecom/noecom.ts
-- Reglas:   src/lib/reglas/noecom.ts (mismas condiciones en SQL)
--   * Grupo contable: grupo null/vacío o upper(btrim(grupo)) NOT IN
--       ('VIDRIERA','MATERIALES EMPAQUE','PACKAGING','PROMOCION').
--   * Estado contable: p_incluir_terminados -> siempre; si no,
--       estado_pedido null o upper(btrim(estado_pedido)) <> 'OD_TERMINADO'.
--   * Grupo para mostrar: coalesce(nullif(btrim(grupo), ''), 'SIN GRUPO').
--   * pedidos = count(distinct pedido). Sumas bigint (coalesce 0).
--
-- Funciones (todas: language sql, stable, SECURITY INVOKER, search_path '' ->
-- aplica la RLS del que llama; filtran además marca_id = any(p_marcas)):
--   1. noecom_resumen(p_marcas uuid[], p_desde date, p_hasta date, p_tipo text,
--                     p_canales text[], p_incluir_terminados boolean)
--        -> (marca_id, uni, pick, sep, pedidos)            order: uni desc, marca_id
--   2. noecom_resumen_canal(p_marca uuid, p_desde date, p_hasta date, p_tipo text,
--                           p_canales text[], p_incluir_terminados boolean)
--        -> (canal, uni, pick, sep, pedidos)               order: uni desc, canal
--   3. noecom_opciones(p_marcas uuid[]) -> jsonb {"fechas": [...], "canales": [...]}
--   4. noecom_semanal(p_marcas uuid[])
--        -> (fecha, marca_id, uni)                         order: fecha, marca_id
--   5. noecom_por_fecha(p_marcas uuid[])
--        -> (fecha, marca_id, canal, grupo, tipo_pedido, uni, pick, sep)
--           order: fecha desc nulls last, uni desc, marca_id, canal, grupo, tipo_pedido
--   6. noecom_por_pedidos(p_marcas uuid[])
--        -> (pedido, grupo, nombre_pedido, codigo_tienda, cliente, grupo_cliente,
--            tipo_pedido, marca_id, canal, fecha, uni, pick, sep)
--           order: fecha desc nulls last, pedido, grupo
--   7. noecom_por_clientes(p_marcas uuid[])
--        -> (pedido, nombre_pedido, tienda, cliente, canal, grupo_cliente, grupo,
--            tipo_pedido, marca_id, fecha, tiendas_pedido, uni, pick, sep)
--           order: pedido, tienda, grupo
--
-- Todos los ORDER BY son totales (únicos por la clave de agrupación) para que la
-- paginación con .range() de a 1.000 sea estable.
--
-- Nota: no hay agregado max()/min() para uuid en PostgreSQL -> marca_id a nivel
-- pedido se toma con min(marca_id::text)::uuid.
--
-- Requisitos: 20261209134721_ingesta.sql, 20261209160810_maestros_derivados.sql.
-- No crea tablas (solo funciones e índice). Script re-ejecutable.
-- =============================================================================


-- =============================================================================
-- 0. Índices
-- =============================================================================
-- grupo_pedidos (marca_id, fecha_creacion) y (marca_id, canal) ya existen.
create index if not exists grupo_tienda_pedidos_marca_pedido_idx
  on public.grupo_tienda_pedidos (marca_id, pedido);


-- =============================================================================
-- 1. noecom_resumen
-- =============================================================================
create or replace function public.noecom_resumen(
  p_marcas              uuid[],
  p_desde               date,
  p_hasta               date,
  p_tipo                text,
  p_canales             text[],
  p_incluir_terminados  boolean
)
returns table (marca_id uuid, uni bigint, pick bigint, sep bigint, pedidos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    gp.marca_id,
    coalesce(sum(gp.uni), 0)::bigint,
    coalesce(sum(gp.uni_pick), 0)::bigint,
    coalesce(sum(gp.uni_sep), 0)::bigint,
    count(distinct gp.pedido)::bigint
  from public.grupo_pedidos gp
  where gp.marca_id = any (p_marcas)
    and (gp.grupo is null or btrim(gp.grupo) = ''
         or upper(btrim(gp.grupo)) not in ('VIDRIERA', 'MATERIALES EMPAQUE', 'PACKAGING', 'PROMOCION'))
    and (coalesce(p_incluir_terminados, false)
         or gp.estado_pedido is null
         or upper(btrim(gp.estado_pedido)) <> 'OD_TERMINADO')
    and (p_desde is null or gp.fecha_creacion >= p_desde)
    and (p_hasta is null or gp.fecha_creacion <= p_hasta)
    and (p_tipo is null or gp.tipo_pedido = p_tipo)
    and (coalesce(cardinality(p_canales), 0) = 0 or gp.canal = any (p_canales))
  group by gp.marca_id
  order by 2 desc, 1;
$$;

comment on function public.noecom_resumen(uuid[], date, date, text, text[], boolean) is
  'F4 Resumen No Ecom por marca (contables; filtros opcionales de fecha, tipo, canales, terminados). '
  'Security invoker (RLS del llamador). Orden: uni desc, marca_id.';


-- =============================================================================
-- 2. noecom_resumen_canal
-- =============================================================================
create or replace function public.noecom_resumen_canal(
  p_marca               uuid,
  p_desde               date,
  p_hasta               date,
  p_tipo                text,
  p_canales             text[],
  p_incluir_terminados  boolean
)
returns table (canal text, uni bigint, pick bigint, sep bigint, pedidos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    gp.canal,
    coalesce(sum(gp.uni), 0)::bigint,
    coalesce(sum(gp.uni_pick), 0)::bigint,
    coalesce(sum(gp.uni_sep), 0)::bigint,
    count(distinct gp.pedido)::bigint
  from public.grupo_pedidos gp
  where gp.marca_id = p_marca
    and (gp.grupo is null or btrim(gp.grupo) = ''
         or upper(btrim(gp.grupo)) not in ('VIDRIERA', 'MATERIALES EMPAQUE', 'PACKAGING', 'PROMOCION'))
    and (coalesce(p_incluir_terminados, false)
         or gp.estado_pedido is null
         or upper(btrim(gp.estado_pedido)) <> 'OD_TERMINADO')
    and (p_desde is null or gp.fecha_creacion >= p_desde)
    and (p_hasta is null or gp.fecha_creacion <= p_hasta)
    and (p_tipo is null or gp.tipo_pedido = p_tipo)
    and (coalesce(cardinality(p_canales), 0) = 0 or gp.canal = any (p_canales))
  group by gp.canal
  order by 2 desc, 1;
$$;

comment on function public.noecom_resumen_canal(uuid, date, date, text, text[], boolean) is
  'F4 Resumen No Ecom por canal de UNA marca (mismos filtros que noecom_resumen). '
  'Security invoker (RLS del llamador). Orden: uni desc, canal.';


-- =============================================================================
-- 3. noecom_opciones
-- =============================================================================
-- Sobre TODA la tabla de esas marcas (sin regla de contables, spec §6.1).
create or replace function public.noecom_opciones(p_marcas uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'fechas',
      coalesce((
        select jsonb_agg(f.fecha order by f.fecha asc nulls last)
        from (
          select distinct gp.fecha_creacion as fecha
          from public.grupo_pedidos gp
          where gp.marca_id = any (p_marcas)
        ) f
      ), '[]'::jsonb),
    'canales',
      coalesce((
        select jsonb_agg(c.canal order by c.canal)
        from (
          select distinct gp.canal
          from public.grupo_pedidos gp
          where gp.marca_id = any (p_marcas)
        ) c
      ), '[]'::jsonb)
  );
$$;

comment on function public.noecom_opciones(uuid[]) is
  'F4 Opciones de filtro No Ecom: {"fechas": [asc, null al final si hay filas sin fecha], '
  '"canales": [alfabéticos]}. Sin filtro de contables. Security invoker.';


-- =============================================================================
-- 4. noecom_semanal
-- =============================================================================
-- Demanda total: excluye los 4 grupos, NO excluye terminados, solo filas con fecha.
create or replace function public.noecom_semanal(p_marcas uuid[])
returns table (fecha date, marca_id uuid, uni bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    gp.fecha_creacion,
    gp.marca_id,
    coalesce(sum(gp.uni), 0)::bigint
  from public.grupo_pedidos gp
  where gp.marca_id = any (p_marcas)
    and gp.fecha_creacion is not null
    and (gp.grupo is null or btrim(gp.grupo) = ''
         or upper(btrim(gp.grupo)) not in ('VIDRIERA', 'MATERIALES EMPAQUE', 'PACKAGING', 'PROMOCION'))
  group by gp.fecha_creacion, gp.marca_id
  order by 1, 2;
$$;

comment on function public.noecom_semanal(uuid[]) is
  'F4 Demanda semanal No Ecom por fecha y marca (grupos excluidos fuera, terminados incluidos, '
  'sin filas sin fecha). Security invoker. Orden: fecha, marca_id.';


-- =============================================================================
-- 5. noecom_por_fecha
-- =============================================================================
create or replace function public.noecom_por_fecha(p_marcas uuid[])
returns table (
  fecha        date,
  marca_id     uuid,
  canal        text,
  grupo        text,
  tipo_pedido  text,
  uni          bigint,
  pick         bigint,
  sep          bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    x.fecha_creacion,
    x.marca_id,
    x.canal,
    x.grupo_n,
    x.tipo_pedido,
    coalesce(sum(x.uni), 0)::bigint,
    coalesce(sum(x.uni_pick), 0)::bigint,
    coalesce(sum(x.uni_sep), 0)::bigint
  from (
    select
      gp.fecha_creacion, gp.marca_id, gp.canal, gp.tipo_pedido,
      gp.uni, gp.uni_pick, gp.uni_sep,
      coalesce(nullif(btrim(gp.grupo), ''), 'SIN GRUPO') as grupo_n
    from public.grupo_pedidos gp
    where gp.marca_id = any (p_marcas)
      and (gp.grupo is null or btrim(gp.grupo) = ''
           or upper(btrim(gp.grupo)) not in ('VIDRIERA', 'MATERIALES EMPAQUE', 'PACKAGING', 'PROMOCION'))
      and (gp.estado_pedido is null or upper(btrim(gp.estado_pedido)) <> 'OD_TERMINADO')
  ) x
  group by x.fecha_creacion, x.marca_id, x.canal, x.grupo_n, x.tipo_pedido
  order by 1 desc nulls last, 6 desc, 2, 3, 4, 5;
$$;

comment on function public.noecom_por_fecha(uuid[]) is
  'F4 Por Fecha No Ecom: contables sin terminados agregadas por (fecha, marca, canal, grupo, tipo). '
  'Security invoker. Orden: fecha desc nulls last, uni desc, marca_id, canal, grupo, tipo_pedido.';


-- =============================================================================
-- 6. noecom_por_pedidos
-- =============================================================================
-- Campos a nivel pedido (iguales en todas sus líneas) con min()/max().
create or replace function public.noecom_por_pedidos(p_marcas uuid[])
returns table (
  pedido         text,
  grupo          text,
  nombre_pedido  text,
  codigo_tienda  text,
  cliente        text,
  grupo_cliente  text,
  tipo_pedido    text,
  marca_id       uuid,
  canal          text,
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
    x.pedido,
    x.grupo_n,
    max(x.nombre_pedido),
    max(x.codigo_tienda),
    max(x.cliente),
    max(x.grupo_cliente),
    max(x.tipo_pedido),
    min(x.marca_id::text)::uuid,
    max(x.canal),
    max(x.fecha_creacion),
    coalesce(sum(x.uni), 0)::bigint,
    coalesce(sum(x.uni_pick), 0)::bigint,
    coalesce(sum(x.uni_sep), 0)::bigint
  from (
    select
      gp.pedido, gp.nombre_pedido, gp.codigo_tienda, gp.cliente, gp.grupo_cliente,
      gp.tipo_pedido, gp.marca_id, gp.canal, gp.fecha_creacion,
      gp.uni, gp.uni_pick, gp.uni_sep,
      coalesce(nullif(btrim(gp.grupo), ''), 'SIN GRUPO') as grupo_n
    from public.grupo_pedidos gp
    where gp.marca_id = any (p_marcas)
      and (gp.grupo is null or btrim(gp.grupo) = ''
           or upper(btrim(gp.grupo)) not in ('VIDRIERA', 'MATERIALES EMPAQUE', 'PACKAGING', 'PROMOCION'))
      and (gp.estado_pedido is null or upper(btrim(gp.estado_pedido)) <> 'OD_TERMINADO')
  ) x
  group by x.pedido, x.grupo_n
  order by 10 desc nulls last, 1, 2;
$$;

comment on function public.noecom_por_pedidos(uuid[]) is
  'F4 Por Pedidos No Ecom: una fila por (pedido, grupo normalizado), contables sin terminados. '
  'Security invoker. Orden: fecha desc nulls last, pedido, grupo.';


-- =============================================================================
-- 7. noecom_por_clientes
-- =============================================================================
create or replace function public.noecom_por_clientes(p_marcas uuid[])
returns table (
  pedido          text,
  nombre_pedido   text,
  tienda          text,
  cliente         text,
  canal           text,
  grupo_cliente   text,
  grupo           text,
  tipo_pedido     text,
  marca_id        uuid,
  fecha           date,
  tiendas_pedido  integer,
  uni             bigint,
  pick            bigint,
  sep             bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    x.pedido,
    max(x.nombre_pedido),
    x.tienda,
    max(x.cliente),
    max(x.canal),
    max(x.grupo_cliente),
    x.grupo_n,
    max(x.tipo_pedido),
    min(x.marca_id::text)::uuid,
    max(x.fecha_creacion),
    max(x.tiendas_pedido),
    coalesce(sum(x.uni), 0)::bigint,
    coalesce(sum(x.uni_pick), 0)::bigint,
    coalesce(sum(x.uni_sep), 0)::bigint
  from (
    select
      gtp.pedido, gtp.nombre_pedido, gtp.tienda, gtp.cliente, gtp.canal, gtp.grupo_cliente,
      gtp.tipo_pedido, gtp.marca_id, gtp.fecha_creacion, gtp.tiendas_pedido,
      gtp.uni, gtp.uni_pick, gtp.uni_sep,
      coalesce(nullif(btrim(gtp.grupo), ''), 'SIN GRUPO') as grupo_n
    from public.grupo_tienda_pedidos gtp
    where gtp.marca_id = any (p_marcas)
      and coalesce(btrim(gtp.pedido), '') <> ''
      and coalesce(btrim(gtp.tienda), '') <> ''
      and (gtp.grupo is null or btrim(gtp.grupo) = ''
           or upper(btrim(gtp.grupo)) not in ('VIDRIERA', 'MATERIALES EMPAQUE', 'PACKAGING', 'PROMOCION'))
      and (gtp.estado_pedido is null or upper(btrim(gtp.estado_pedido)) <> 'OD_TERMINADO')
  ) x
  group by x.pedido, x.tienda, x.grupo_n
  order by 1, 3, 7;
$$;

comment on function public.noecom_por_clientes(uuid[]) is
  'F4 Por Clientes No Ecom (grupo_tienda_pedidos): una fila por (pedido, tienda, grupo normalizado), '
  'contables sin terminados, sin pedido/tienda vacíos. Security invoker. Orden: pedido, tienda, grupo.';


-- =============================================================================
-- 8. Grants de ejecución
-- =============================================================================
revoke execute on function public.noecom_resumen(uuid[], date, date, text, text[], boolean)    from public, anon;
revoke execute on function public.noecom_resumen_canal(uuid, date, date, text, text[], boolean) from public, anon;
revoke execute on function public.noecom_opciones(uuid[])                                       from public, anon;
revoke execute on function public.noecom_semanal(uuid[])                                        from public, anon;
revoke execute on function public.noecom_por_fecha(uuid[])                                      from public, anon;
revoke execute on function public.noecom_por_pedidos(uuid[])                                    from public, anon;
revoke execute on function public.noecom_por_clientes(uuid[])                                   from public, anon;

grant execute on function public.noecom_resumen(uuid[], date, date, text, text[], boolean)    to authenticated;
grant execute on function public.noecom_resumen_canal(uuid, date, date, text, text[], boolean) to authenticated;
grant execute on function public.noecom_opciones(uuid[])                                       to authenticated;
grant execute on function public.noecom_semanal(uuid[])                                        to authenticated;
grant execute on function public.noecom_por_fecha(uuid[])                                      to authenticated;
grant execute on function public.noecom_por_pedidos(uuid[])                                    to authenticated;
grant execute on function public.noecom_por_clientes(uuid[])                                   to authenticated;
