-- =============================================================================
-- Expedición › Generador de etiquetas. Contrato: src/schemas/expedicion/generador.ts
-- Modelos compartidos: los usa y edita cualquiera con el permiso. No toca el WMS.
-- =============================================================================

insert into public.permisos (clave, modulo, descripcion) values
  ('expedicion.generador_etiquetas', 'expedicion', 'Expedición · Generador de etiquetas: armar modelos e imprimir')
on conflict (clave) do nothing;

create table public.expedicion_modelos_etiquetas (
  id               bigint generated always as identity primary key,
  nombre           text not null check (btrim(nombre) <> '' and length(nombre) <= 60),
  tamano           text not null check (tamano in ('10x15', '10x6')),
  origen           text not null check (origen in ('serie', 'lista')),
  diseno           jsonb not null check (jsonb_typeof(diseno) = 'object'),
  datos            jsonb not null check (jsonb_typeof(datos) = 'object'),   -- serie, o columnas elegidas de la lista
  filas            jsonb check (jsonb_typeof(filas) = 'array' and jsonb_array_length(filas) between 1 and 10000),
  version          integer not null default 1,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  text,
  check ((origen = 'lista') = (filas is not null))
);
create unique index expedicion_modelos_etiquetas_nombre_uidx on public.expedicion_modelos_etiquetas (lower(btrim(nombre)));

create or replace function public.expedicion_modelos_etiquetas_sellar()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  new.version := case when tg_op = 'INSERT' then 1 else old.version + 1 end;
  new.actualizado_en := now();
  new.actualizado_por := public.planificar_email((select auth.uid()));
  return new;
end;
$function$;
revoke all on function public.expedicion_modelos_etiquetas_sellar() from public, anon, authenticated;
create trigger expedicion_modelos_etiquetas_sellar before insert or update on public.expedicion_modelos_etiquetas
  for each row execute function public.expedicion_modelos_etiquetas_sellar();

ALTER TABLE public.expedicion_modelos_etiquetas ENABLE ROW LEVEL SECURITY;
create policy expedicion_modelos_etiquetas_todo on public.expedicion_modelos_etiquetas
  for all to authenticated
  using ((select public.tiene_permiso_alguna('expedicion.generador_etiquetas')))
  with check ((select public.tiene_permiso_alguna('expedicion.generador_etiquetas')));
revoke all on public.expedicion_modelos_etiquetas from anon, authenticated;
grant select, delete on public.expedicion_modelos_etiquetas to authenticated;
grant insert (nombre, tamano, origen, diseno, datos, filas), update (nombre, tamano, origen, diseno, datos, filas)
  on public.expedicion_modelos_etiquetas to authenticated;
