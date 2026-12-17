-- =============================================================================
-- Planeamiento F1: Pendientes de planificar (No Ecom) y ECOM Pendientes.
-- Contratos: src/schemas/noecom/noecom.ts (FilaPendienteNoEcom), src/schemas/ecom/ecom.ts (FilaPendienteEcom).
-- Solo lectura sobre las tablas vigentes; security invoker → RLS por marca del módulo.
-- "Hoy" y la antigüedad se calculan en hora de Argentina.
-- =============================================================================

insert into public.permisos (clave, modulo, descripcion) values
  ('noecom.pendientes', 'noecom', 'Status No Ecom · Pendientes de planificar'),
  ('ecom.pendientes', 'ecom', 'Status Ecom · Pendientes')
on conflict (clave) do nothing;

-- -----------------------------------------------------------------------------
-- noecom_pendientes: una fila por (pedido, grupo) con estado OD_PENDIENTE y uni - uni_plan > 0.
-- Las líneas ya planificadas con saldo (faltante que el WMS no cubrió) no salen: no están OD_PENDIENTE.
-- -----------------------------------------------------------------------------
create or replace function public.noecom_pendientes(p_marcas uuid[], p_mercaderia text default 'producto')
returns table (
  pedido         text,
  grupo          text,
  nombre_pedido  text,
  codigo_tienda  text,
  cliente        text,
  grupo_cliente  text,
  canal          text,
  tipo_pedido    text,
  marca_id       uuid,
  fecha          date,
  dias           integer,
  uni            bigint,
  plan           bigint,
  pend           bigint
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
    max(x.canal),
    max(x.tipo_pedido),
    min(x.marca_id::text)::uuid,
    max(x.fecha_creacion),
    ((now() at time zone 'America/Argentina/Buenos_Aires')::date - max(x.fecha_creacion))::integer,
    coalesce(sum(x.uni), 0)::bigint,
    coalesce(sum(x.uni_plan), 0)::bigint,
    coalesce(sum(greatest(x.uni - x.uni_plan, 0)), 0)::bigint
  from (
    select
      gp.pedido, gp.nombre_pedido, gp.codigo_tienda, gp.cliente, gp.grupo_cliente, gp.canal,
      gp.tipo_pedido, gp.marca_id, gp.fecha_creacion, gp.uni, gp.uni_plan,
      coalesce(nullif(btrim(gp.grupo), ''), 'SIN GRUPO') as grupo_n
    from public.grupo_pedidos gp
    where gp.marca_id = any (p_marcas)
      and public.noecom_es_insumo(gp.grupo) = (coalesce(p_mercaderia, 'producto') = 'insumos')
      and upper(btrim(coalesce(gp.estado_pedido, ''))) = 'OD_PENDIENTE'
      and gp.uni - gp.uni_plan > 0
  ) x
  group by x.pedido, x.grupo_n
  order by 10 asc nulls last, 1, 2;
$$;

comment on function public.noecom_pendientes(uuid[], text) is
  'Planeamiento F1: líneas (pedido, grupo) OD_PENDIENTE con uni - uni_plan > 0. Security invoker. '
  'Orden: fecha asc nulls last, pedido, grupo. dias = hoy AR - fecha.';

-- -----------------------------------------------------------------------------
-- ecom_pendientes: pedidos Ecom no cancelados frenados en planificar / pickear / separar.
-- -----------------------------------------------------------------------------
create or replace function public.ecom_pendientes(p_marcas uuid[])
returns table (
  pedido         text,
  nombre_pedido  text,
  marca_id       uuid,
  canal          text,
  sector         text,
  piso           text,
  same_day       boolean,
  fecha          date,
  dias           integer,
  etapa          text,
  estado         text,
  uni            bigint,
  plan           bigint,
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
    max(x.nombre_pedido),
    x.marca_id,
    max(x.canal_ooll),
    coalesce(nullif(btrim(max(x.sector)), ''), 'SIN SECTOR'),
    coalesce(nullif(btrim(max(x.piso)), ''), '-'),
    bool_or(lower(btrim(coalesce(x.sd, ''))) in ('1', 'true', 'si', 'sí', 's')),
    max(x.fecha_creacion),
    ((now() at time zone 'America/Argentina/Buenos_Aires')::date - max(x.fecha_creacion))::integer,
    case max(x.estado)
      when 'OD_PENDIENTE' then 'planificar'
      when 'OD_PLANIFICADA' then 'pickear'
      when 'OD_PICKEADA_PARCIAL' then 'pickear'
      else 'separar'
    end,
    max(x.estado),
    coalesce(sum(x.uni), 0)::bigint,
    coalesce(sum(x.uni_plan), 0)::bigint,
    coalesce(sum(x.uni_pick), 0)::bigint,
    coalesce(sum(x.uni_sep), 0)::bigint
  from (
    select pe.*, upper(btrim(coalesce(pe.estado_pedido, ''))) as estado
    from public.pedidos_ecom pe
    where pe.marca_id = any (p_marcas)
      and lower(btrim(coalesce(pe.cancelado, ''))) <> 'true'
  ) x
  where x.estado in ('OD_PENDIENTE', 'OD_PLANIFICADA', 'OD_PICKEADA_PARCIAL', 'OD_PICKEADA', 'OD_EN_SEPARACION')
  group by x.marca_id, x.pedido
  order by 8 asc nulls last, 1, 3;
$$;

comment on function public.ecom_pendientes(uuid[]) is
  'Planeamiento F1: pedidos Ecom no cancelados con etapa planificar (OD_PENDIENTE), pickear (OD_PLANIFICADA, '
  'OD_PICKEADA_PARCIAL) o separar (OD_PICKEADA, OD_EN_SEPARACION). Security invoker. Orden: fecha asc nulls last, pedido.';

revoke execute on function public.noecom_pendientes(uuid[], text) from public, anon;
revoke execute on function public.ecom_pendientes(uuid[]) from public, anon;
grant execute on function public.noecom_pendientes(uuid[], text) to authenticated;
grant execute on function public.ecom_pendientes(uuid[]) to authenticated;
