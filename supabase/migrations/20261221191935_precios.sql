-- =============================================================================
-- Precios. Contrato: src/schemas/precios/precios.ts
-- Transferencias de SKU desde PT de ingreso a una PA del sector de precios, por endpoint del WMS
-- (wms/transferir_sku, usuario del tablero). Acá solo queda el registro de cada transferencia (auditoría).
-- =============================================================================

/* ---------------- Módulo y permiso ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial', 'remanentes', 'exportaciones', 'expedicion', 'precios']));

insert into public.permisos (clave, modulo, descripcion) values
  ('precios.transferir', 'precios', 'Precios · Validar SKU y transferirlos de PT de ingreso a una PA')
on conflict (clave) do nothing;

/* ---------------- Registro ---------------- */

create table public.precios_transferencias (
  id                bigint generated always as identity primary key,
  sku               text not null check (length(sku) between 1 and 60),
  pt                text not null check (length(pt) between 3 and 14),
  pa                text not null check (length(pa) between 3 and 14),
  cantidad          integer not null check (cantidad between 1 and 100000),
  ok                boolean not null,
  mensaje           text,
  creado_por        uuid references auth.users (id) on delete set null,
  creado_por_email  text,
  creado_en         timestamptz not null default now()
);
create index precios_transferencias_creado_idx on public.precios_transferencias (creado_en desc);

alter table public.precios_transferencias enable row level security;
create policy precios_transferencias_select on public.precios_transferencias
  for select to authenticated using (public.tiene_permiso_alguna('precios.transferir'));

revoke all on public.precios_transferencias from anon, authenticated;
grant select on public.precios_transferencias to authenticated;

/* ---------------- RPC ---------------- */

-- Registra el resultado de una transferencia (un elemento por SKU). Devuelve cuántas filas guardó.
-- p = { "pa": "PA…", "resultados": [{ "sku", "pt", "cantidad", "ok", "mensaje" }] }
create or replace function public.precios_registrar_transferencias(p jsonb)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_n integer;
begin
  if not public.tiene_permiso_alguna('precios.transferir') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere precios.transferir.';
  end if;
  if p is null or jsonb_typeof(p -> 'resultados') is distinct from 'array'
     or coalesce(btrim(p ->> 'pa'), '') = '' or jsonb_array_length(p -> 'resultados') > 300 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Se espera { pa, resultados[] } (máximo 300).';
  end if;
  insert into public.precios_transferencias (sku, pt, pa, cantidad, ok, mensaje, creado_por, creado_por_email)
  select btrim(r ->> 'sku'), btrim(r ->> 'pt'), btrim(p ->> 'pa'), (r ->> 'cantidad')::integer,
         coalesce((r ->> 'ok')::boolean, false), left(nullif(btrim(r ->> 'mensaje'), ''), 1000),
         v_uid, public.planificar_email(v_uid)
  from jsonb_array_elements(p -> 'resultados') r;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.precios_registrar_transferencias(jsonb) from public, anon;
grant execute on function public.precios_registrar_transferencias(jsonb) to authenticated;
