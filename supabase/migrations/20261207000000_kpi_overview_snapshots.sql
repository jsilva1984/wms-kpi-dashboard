-- =============================================================================
-- BORRADOR: kpi_overview_snapshots
-- Snapshots horarios/diarios del Resumen Ejecutivo (WMS KPI Layer).
--
-- Contrato de origen: src/schemas/wms/overview.ts (OverviewResponseSchema).
-- Consumidor previsto: job server-side de snapshots (service_role).
-- Estado: DRAFT. Pendiente de revisión del Senior antes de mover a migrations/.
-- Script re-ejecutable (idempotente).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tipo enum public.kpi_status (espejo de KpiStatusSchema)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'kpi_status'
      and n.nspname = 'public'
  ) then
    create type public.kpi_status as enum ('optimal', 'warning', 'critical', 'neutral');
  end if;
end
$$;

comment on type public.kpi_status is
  'Estado semáforo de un KPI: optimal (verde), warning (ámbar), critical (rojo), neutral (sin meta).';

-- -----------------------------------------------------------------------------
-- 2. Tabla public.kpi_overview_snapshots
-- -----------------------------------------------------------------------------
create table if not exists public.kpi_overview_snapshots (
  id                          uuid primary key default gen_random_uuid(),
  created_at                  timestamptz not null default now(),

  warehouse_id                text not null,
  captured_at                 timestamptz not null,
  granularity                 text not null default 'hourly'
                                check (granularity in ('hourly', 'daily')),

  -- KPI: orders_shipped (pedidos)
  orders_shipped              integer
                                check (orders_shipped is null or orders_shipped >= 0),
  orders_shipped_status       public.kpi_status,

  -- KPI: picking_productivity (líneas/hora)
  picking_lines_per_hour      numeric(10,2)
                                check (picking_lines_per_hour is null or picking_lines_per_hour >= 0),
  picking_productivity_status public.kpi_status,

  -- KPI: inventory_accuracy (%)
  inventory_accuracy_pct      numeric(5,2)
                                check (inventory_accuracy_pct is null
                                       or inventory_accuracy_pct between 0 and 100),
  inventory_accuracy_status   public.kpi_status,

  -- KPI: dock_to_stock (horas)
  dock_to_stock_hours         numeric(6,2)
                                check (dock_to_stock_hours is null or dock_to_stock_hours >= 0),
  dock_to_stock_status        public.kpi_status,

  hourly_throughput           jsonb not null default '[]'::jsonb
                                check (jsonb_typeof(hourly_throughput) = 'array'),
  raw_payload                 jsonb not null,

  constraint kpi_overview_snapshots_wh_gran_captured_key
    unique (warehouse_id, granularity, captured_at)
);

-- Índice para series históricas por almacén (más recientes primero).
create index if not exists kpi_overview_snapshots_wh_captured_idx
  on public.kpi_overview_snapshots (warehouse_id, captured_at desc);

-- -----------------------------------------------------------------------------
-- Comentarios (documentación en español)
-- -----------------------------------------------------------------------------
comment on table public.kpi_overview_snapshots is
  'Snapshots históricos (horarios/diarios) del Resumen Ejecutivo del WMS. '
  'Origen: /api/wms-proxy/overview validado con Zod (OverviewResponseSchema). '
  'Escritura exclusiva de un job server-side con service_role.';

comment on column public.kpi_overview_snapshots.id is 'Identificador único del snapshot.';
comment on column public.kpi_overview_snapshots.created_at is 'Momento de inserción de la fila en Supabase.';
comment on column public.kpi_overview_snapshots.warehouse_id is 'Identificador del almacén en el WMS (OverviewResponse.warehouseId).';
comment on column public.kpi_overview_snapshots.captured_at is 'Instante del snapshot: generatedAt truncado a la hora (hourly) o al día (daily).';
comment on column public.kpi_overview_snapshots.granularity is 'Granularidad del snapshot: hourly o daily.';
comment on column public.kpi_overview_snapshots.orders_shipped is 'KPI orders_shipped: pedidos despachados (acumulado del día).';
comment on column public.kpi_overview_snapshots.orders_shipped_status is 'Estado semáforo del KPI orders_shipped.';
comment on column public.kpi_overview_snapshots.picking_lines_per_hour is 'KPI picking_productivity: productividad de picking en líneas/hora.';
comment on column public.kpi_overview_snapshots.picking_productivity_status is 'Estado semáforo del KPI picking_productivity.';
comment on column public.kpi_overview_snapshots.inventory_accuracy_pct is 'KPI inventory_accuracy: exactitud de inventario en porcentaje (0–100).';
comment on column public.kpi_overview_snapshots.inventory_accuracy_status is 'Estado semáforo del KPI inventory_accuracy.';
comment on column public.kpi_overview_snapshots.dock_to_stock_hours is 'KPI dock_to_stock: tiempo muelle-a-stock en horas.';
comment on column public.kpi_overview_snapshots.dock_to_stock_status is 'Estado semáforo del KPI dock_to_stock.';
comment on column public.kpi_overview_snapshots.hourly_throughput is 'Serie horaria [{hour "HH:00", picked int>=0, shipped int>=0}] del payload.';
comment on column public.kpi_overview_snapshots.raw_payload is 'Respuesta completa del WMS ya validada con Zod, conservada para auditoría.';

-- -----------------------------------------------------------------------------
-- 3. Seguridad: RLS
-- -----------------------------------------------------------------------------
alter table public.kpi_overview_snapshots enable row level security;

-- Lectura: cualquier usuario autenticado.
-- TODO: restringir por almacén (p. ej. tabla de membresía usuario-almacén)
--       cuando exista el modelo de permisos por warehouse_id.
drop policy if exists "kpi_overview_snapshots_select_authenticated"
  on public.kpi_overview_snapshots;

create policy "kpi_overview_snapshots_select_authenticated"
  on public.kpi_overview_snapshots
  for select
  to authenticated
  using (true);

-- Escritura: NO se definen políticas INSERT/UPDATE/DELETE para clientes.
-- Solo el job server-side de snapshots escribe, usando la clave service_role,
-- que hace bypass de RLS. Con RLS activo y sin políticas de escritura,
-- anon/authenticated no pueden escribir; además se revocan los privilegios
-- como defensa en profundidad.
revoke insert, update, delete on public.kpi_overview_snapshots from anon, authenticated;
