-- =============================================================================
-- Planeamiento › Asignar pickers. Contrato: src/schemas/planificacion/pickers.ts
-- Registro de cada agrupación guardada en el WMS: una fila por ola y una por ola × piso (pickers por piso).
-- Ver: planificar_puede_ver() (noecom.planificar / _ejecutar). Escribir: solo por RPC con noecom.planificar_ejecutar.
-- =============================================================================

create table public.planificar_pickers_asignaciones (
  id                  bigint generated always as identity primary key,
  fecha               date not null default ((now() at time zone 'America/Argentina/Buenos_Aires')::date),
  asignado_en         timestamptz not null default now(),
  asignado_por        uuid references auth.users (id) on delete set null,
  asignado_por_email  text,
  picking_id          bigint not null check (picking_id > 0),
  ola_nombre          text not null check (length(ola_nombre) between 1 and 120),
  agrupacion_nombre   text check (agrupacion_nombre is null or length(agrupacion_nombre) <= 160),
  regla               text not null check (regla in ('cal_perf', 'resto')),
  tipo_orden          text,
  unidades            integer not null check (unidades >= 0),
  pickers_regla       integer not null check (pickers_regla >= 0),
  pickers             integer not null check (pickers between 1 and 12),
  -- [{piso, pasillo, unidades, pickerNumero}] tal como lo devolvió picking/agrupacion/asignar
  reparto_wms         jsonb not null default '[]'::jsonb check (jsonb_typeof(reparto_wms) = 'array')
);
create index planificar_pickers_asignaciones_fecha_idx on public.planificar_pickers_asignaciones (fecha desc, asignado_en desc);
create index planificar_pickers_asignaciones_picking_idx on public.planificar_pickers_asignaciones (picking_id);

create table public.planificar_pickers_pisos (
  asignacion_id   bigint not null references public.planificar_pickers_asignaciones (id) on delete cascade,
  piso            integer not null,
  unidades        integer not null check (unidades >= 0),
  posiciones      integer not null check (posiciones >= 0),
  contenedores    integer not null check (contenedores >= 0),
  pickers_regla   integer not null check (pickers_regla >= 0),
  pickers_wms     integer check (pickers_wms is null or pickers_wms >= 0),
  primary key (asignacion_id, piso)
);

alter table public.planificar_pickers_asignaciones enable row level security;
alter table public.planificar_pickers_pisos        enable row level security;

create policy planificar_pickers_asignaciones_select on public.planificar_pickers_asignaciones
  for select to authenticated using (public.planificar_puede_ver());
create policy planificar_pickers_pisos_select on public.planificar_pickers_pisos
  for select to authenticated using (public.planificar_puede_ver());

revoke all on public.planificar_pickers_asignaciones, public.planificar_pickers_pisos from anon, authenticated;
grant select on public.planificar_pickers_asignaciones, public.planificar_pickers_pisos to authenticated;

-- p: {pickingId, olaNombre, agrupacionNombre, regla, tipoOrden, unidades, pickersRegla, pickers,
--     repartoWms:[…], pisos:[{piso, unidades, posiciones, contenedores, pickersRegla, pickersWms}]}
create or replace function public.planificar_pickers_registrar(p jsonb)
returns bigint language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_id bigint;
begin
  if not public.tiene_permiso_alguna('noecom.planificar_ejecutar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar_ejecutar.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'pisos') <> 'array'
     or jsonb_array_length(p -> 'pisos') > 20 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Registro inválido.';
  end if;
  insert into public.planificar_pickers_asignaciones
    (asignado_por, asignado_por_email, picking_id, ola_nombre, agrupacion_nombre, regla, tipo_orden, unidades,
     pickers_regla, pickers, reparto_wms)
  values
    (v_uid, public.planificar_email(v_uid), (p ->> 'pickingId')::bigint, p ->> 'olaNombre',
     nullif(p ->> 'agrupacionNombre', ''), p ->> 'regla', nullif(p ->> 'tipoOrden', ''), (p ->> 'unidades')::integer,
     (p ->> 'pickersRegla')::integer, (p ->> 'pickers')::integer, coalesce(p -> 'repartoWms', '[]'::jsonb))
  returning id into v_id;
  insert into public.planificar_pickers_pisos (asignacion_id, piso, unidades, posiciones, contenedores, pickers_regla, pickers_wms)
  select v_id, (x ->> 'piso')::integer, (x ->> 'unidades')::integer, (x ->> 'posiciones')::integer,
         (x ->> 'contenedores')::integer, (x ->> 'pickersRegla')::integer, (x ->> 'pickersWms')::integer
  from jsonb_array_elements(p -> 'pisos') x;
  return v_id;
end;
$function$;
revoke all on function public.planificar_pickers_registrar(jsonb) from public, anon;
grant execute on function public.planificar_pickers_registrar(jsonb) to authenticated;

-- Carga inicial: las 2 olas asignadas a mano en el WMS el 18/12/2026 al relevar los endpoints.
with a as (
  insert into public.planificar_pickers_asignaciones
    (fecha, asignado_en, asignado_por_email, picking_id, ola_nombre, agrupacion_nombre, regla, tipo_orden, unidades,
     pickers_regla, pickers, reparto_wms)
  values
    ('2026-12-18', '2026-12-18T13:15:00Z', 'jsilva (WMS)', 128265, '128265-RETIRA C/P CQ', '1605 - RETIRA C/P CQ',
     'cal_perf', 'B2B', 6, 1, 1, '[{"piso":1,"pasillo":2,"unidades":6,"pickerNumero":1}]'),
    ('2026-12-18', '2026-12-18T13:17:00Z', 'jsilva (WMS)', 128266, '128266-RETIRA CQ', '1606 - RETIRA CQ',
     'resto', 'B2B', 53, 4, 4, '[]')
  returning id, picking_id
)
insert into public.planificar_pickers_pisos (asignacion_id, piso, unidades, posiciones, contenedores, pickers_regla, pickers_wms)
select a.id, v.piso, v.unidades, v.posiciones, v.contenedores, v.regla, v.wms
from a
join (values
  (128265, 1, 6, 4, 4, 1, 1),
  (128266, 1, 30, 28, 30, 1, null),
  (128266, 2, 8, 8, 8, 1, null),
  (128266, 3, 12, 12, 12, 1, null),
  (128266, 4, 3, 3, 3, 1, null)
) as v(picking_id, piso, unidades, posiciones, contenedores, regla, wms) on v.picking_id = a.picking_id;
