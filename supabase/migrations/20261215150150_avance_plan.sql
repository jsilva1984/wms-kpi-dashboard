-- Avance Plan de Status Carga Inicial y Status Remanentes, y feriados.
-- Contrato: src/schemas/avance/avance.ts

insert into public.permisos (clave, modulo, descripcion) values
  ('carga_inicial.avance', 'carga_inicial', 'Status Carga Inicial · Avance Plan'),
  ('remanentes.avance', 'remanentes', 'Status Remanentes · Avance Plan')
on conflict (clave) do nothing;

/* ---------------- Feriados (comunes; no cuentan como días hábiles) ---------------- */

create table public.feriados (
  fecha date primary key,
  descripcion text,
  creado_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.feriados enable row level security;
create policy feriados_select_autenticados on public.feriados for select to authenticated using (true);
revoke all on public.feriados from anon, authenticated;
grant select on public.feriados to authenticated;

create or replace function public.feriados_guardar(p_fecha date, p_descripcion text, p_agregar boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not (public.tiene_permiso_alguna('carga_inicial.datos') or public.tiene_permiso_alguna('remanentes.datos')) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere carga_inicial.datos o remanentes.datos.';
  end if;
  if p_fecha is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta la fecha.';
  end if;
  if p_agregar then
    insert into public.feriados (fecha, descripcion, creado_por)
    values (p_fecha, nullif(btrim(coalesce(p_descripcion, '')), ''), (select auth.uid()))
    on conflict (fecha) do update set descripcion = excluded.descripcion;
  else
    delete from public.feriados f where f.fecha = p_fecha;
  end if;
end;
$function$;
revoke all on function public.feriados_guardar(date, text, boolean) from public, anon;
grant execute on function public.feriados_guardar(date, text, boolean) to authenticated;

/* ---------------- Datos de avance (totales globales, todas las marcas) ---------------- */

-- Producción diaria de Ropa + Shoes para los procesos pedidos (productividad_cd).
-- Requiere el permiso de avance del módulo.
create or replace function public.avance_produccion(p_modulo text, p_desde date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v jsonb;
begin
  if p_modulo not in ('carga_inicial', 'remanentes') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_modulo debe ser carga_inicial o remanentes.';
  end if;
  if not public.tiene_permiso_alguna(p_modulo || '.avance') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = format('Requiere %s.avance.', p_modulo);
  end if;
  select jsonb_build_object(
    'dias', coalesce((
      select jsonb_agg(jsonb_build_array(x.fecha, x.unidades) order by x.fecha)
      from (select p.fecha, sum(p.unidades)::bigint as unidades
            from public.productividad_cd p
            where p.fecha >= p_desde and p.articulo in ('ROPA', 'SHOES')
              and p.tipo_proceso = any (case when p_modulo = 'carga_inicial' then array['CARGA INICIAL']
                                             else array['SEPARACION', 'DEVOLUCIONES'] end)
            group by p.fecha) x), '[]'::jsonb),
    'ultimo_dia', (select max(d.fecha) from public.productividad_dias d),
    'feriados', coalesce((select jsonb_agg(f.fecha order by f.fecha) from public.feriados f), '[]'::jsonb))
  into v;
  return v;
end;
$function$;
revoke all on function public.avance_produccion(text, date) from public, anon;
grant execute on function public.avance_produccion(text, date) to authenticated;

-- Totales por archivo (todas las marcas) para el plan del módulo.
create or replace function public.avance_archivos(p_modulo text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v jsonb;
begin
  if p_modulo not in ('carga_inicial', 'remanentes') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_modulo debe ser carga_inicial o remanentes.';
  end if;
  if not public.tiene_permiso_alguna(p_modulo || '.avance') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = format('Requiere %s.avance.', p_modulo);
  end if;
  if p_modulo = 'carga_inicial' then
    select jsonb_build_object('archivos', coalesce(jsonb_agg(jsonb_build_array(x.numero, x.pedidas, x.distribuidas) order by x.numero), '[]'::jsonb))
    into v
    from (select c.numero, sum(c.pedidas)::bigint as pedidas, sum(c.distribuidas)::bigint as distribuidas
          from public.carga_inicial c group by c.numero) x;
  else
    select jsonb_build_object(
      'archivos', coalesce((select jsonb_agg(jsonb_build_array(x.numero, x.pedidas, x.distribuidas) order by x.numero)
                            from (select r.numero, sum(r.pedidas)::bigint as pedidas, sum(r.distribuidas)::bigint as distribuidas
                                  from public.remanentes r group by r.numero) x), '[]'::jsonb),
      'manuales', coalesce((select jsonb_agg(m.archivo) from public.remanentes_archivos_manuales m), '[]'::jsonb),
      'ocultos', coalesce((select jsonb_agg(o.archivo order by o.archivo) from public.remanentes_archivos_ocultos o), '[]'::jsonb))
    into v;
  end if;
  return v;
end;
$function$;
revoke all on function public.avance_archivos(text) from public, anon;
grant execute on function public.avance_archivos(text) to authenticated;
