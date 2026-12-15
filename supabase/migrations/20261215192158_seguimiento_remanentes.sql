-- Status Remanentes › Seguimiento: Excel de pedidos a locales + estado de cada contenedor en el WMS.
-- Contrato: src/schemas/seguimiento/seguimiento.ts

insert into public.permisos (clave, modulo, descripcion) values
  ('remanentes.seguimiento', 'remanentes', 'Status Remanentes · Seguimiento'),
  ('remanentes.seguimiento_importar', 'remanentes', 'Status Remanentes · Seguimiento: importar Excel y asociar locales')
on conflict (clave) do nothing;

create or replace function public.seguimiento_puede_ver()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.tiene_permiso_alguna('remanentes.seguimiento') or public.tiene_permiso_alguna('remanentes.seguimiento_importar');
$function$;
revoke all on function public.seguimiento_puede_ver() from public, anon;
grant execute on function public.seguimiento_puede_ver() to authenticated;

create table public.seguimiento_importaciones (
  id uuid primary key default gen_random_uuid(),
  archivo text not null,
  hojas jsonb not null default '{}'::jsonb,
  contenedores integer not null default 0,
  importado_por uuid references auth.users (id) on delete set null,
  importado_por_email text,
  importado_en timestamptz not null default now(),
  estados_en timestamptz
);
create index seguimiento_importaciones_fecha_idx on public.seguimiento_importaciones (importado_en desc);

create table public.seguimiento_contenedores (
  id bigint generated always as identity primary key,
  importacion_id uuid not null references public.seguimiento_importaciones (id) on delete cascade,
  hoja text not null,
  origen text,
  contenedor text not null,
  enviar_a text not null,
  unidades integer not null default 0,
  observacion text,
  estado text not null default 'SIN' check (estado in ('DESP', 'ENV', 'OK', 'OTRO', 'SIN')),
  pre_cliente text,
  guia integer,
  guia_estado text,
  guia_fecha timestamptz,
  transporte text,
  unique (importacion_id, contenedor)
);

-- ENVIAR A (normalizado) → código de cliente. Común a todas las importaciones.
create table public.seguimiento_equivalencias (
  enviar_a_norm text primary key,
  enviar_a text not null,
  cliente_codigo text not null check (cliente_codigo ~ '^[0-9]+$'),
  creado_por uuid references auth.users (id) on delete set null,
  actualizado_en timestamptz not null default now()
);

alter table public.seguimiento_importaciones enable row level security;
alter table public.seguimiento_contenedores enable row level security;
alter table public.seguimiento_equivalencias enable row level security;
create policy seguimiento_importaciones_select on public.seguimiento_importaciones for select to authenticated using (public.seguimiento_puede_ver());
create policy seguimiento_contenedores_select on public.seguimiento_contenedores for select to authenticated using (public.seguimiento_puede_ver());
create policy seguimiento_equivalencias_select on public.seguimiento_equivalencias for select to authenticated using (public.seguimiento_puede_ver());
revoke all on public.seguimiento_importaciones, public.seguimiento_contenedores, public.seguimiento_equivalencias from anon, authenticated;
grant select on public.seguimiento_importaciones, public.seguimiento_contenedores, public.seguimiento_equivalencias to authenticated;

-- Importa un Excel: p_filas = [{hoja, origen, contenedor, enviarA, unidades, observacion}] → id de la importación.
create or replace function public.seguimiento_importar(p_archivo text, p_hojas jsonb, p_filas jsonb)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_n integer;
begin
  if not public.tiene_permiso_alguna('remanentes.seguimiento_importar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.seguimiento_importar.';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 or jsonb_array_length(p_filas) > 5000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El Excel no tiene contenedores (o tiene más de 5000).';
  end if;
  insert into public.seguimiento_importaciones (archivo, hojas, importado_por, importado_por_email)
  values (left(btrim(p_archivo), 250), coalesce(p_hojas, '{}'::jsonb), v_uid,
          (select coalesce(u.email, p.email) from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = v_uid))
  returning id into v_id;
  begin
    insert into public.seguimiento_contenedores (importacion_id, hoja, origen, contenedor, enviar_a, unidades, observacion)
    select v_id, left(btrim(f ->> 'hoja'), 100), nullif(btrim(f ->> 'origen'), ''), upper(btrim(f ->> 'contenedor')),
      left(btrim(f ->> 'enviarA'), 200), coalesce((f ->> 'unidades')::integer, 0), nullif(btrim(f ->> 'observacion'), '')
    from jsonb_array_elements(p_filas) f
    where coalesce(btrim(f ->> 'contenedor'), '') <> '' and coalesce(btrim(f ->> 'enviarA'), '') <> ''
    on conflict (importacion_id, contenedor) do nothing;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Fila con tipo inválido: ' || sqlerrm;
  end;
  get diagnostics v_n = row_count;
  update public.seguimiento_importaciones set contenedores = v_n where id = v_id;
  return v_id;
end;
$function$;
revoke all on function public.seguimiento_importar(text, jsonb, jsonb) from public, anon;
grant execute on function public.seguimiento_importar(text, jsonb, jsonb) to authenticated;

-- Guarda los estados consultados al WMS: p_estados = [{contenedor, estado, preCliente, guia, guiaEstado, guiaFecha, transporte}].
create or replace function public.seguimiento_guardar_estados(p_id uuid, p_estados jsonb)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('remanentes.seguimiento_importar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.seguimiento_importar.';
  end if;
  update public.seguimiento_contenedores c
  set estado = e ->> 'estado', pre_cliente = nullif(btrim(e ->> 'preCliente'), ''), guia = (e ->> 'guia')::integer,
      guia_estado = e ->> 'guiaEstado', guia_fecha = (e ->> 'guiaFecha')::timestamptz, transporte = nullif(btrim(e ->> 'transporte'), '')
  from jsonb_array_elements(p_estados) e
  where c.importacion_id = p_id and c.contenedor = e ->> 'contenedor';
  get diagnostics v_n = row_count;
  update public.seguimiento_importaciones set estados_en = now() where id = p_id;
  return v_n;
end;
$function$;
revoke all on function public.seguimiento_guardar_estados(uuid, jsonb) from public, anon;
grant execute on function public.seguimiento_guardar_estados(uuid, jsonb) to authenticated;

create or replace function public.seguimiento_asociar(p_norm text, p_enviar_a text, p_codigo text)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if not public.tiene_permiso_alguna('remanentes.seguimiento_importar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.seguimiento_importar.';
  end if;
  if coalesce(btrim(p_norm), '') = '' or coalesce(btrim(p_codigo), '') !~ '^[0-9]+$' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Local o código de cliente inválido.';
  end if;
  insert into public.seguimiento_equivalencias (enviar_a_norm, enviar_a, cliente_codigo, creado_por)
  values (p_norm, btrim(p_enviar_a), btrim(p_codigo), (select auth.uid()))
  on conflict (enviar_a_norm) do update set enviar_a = excluded.enviar_a, cliente_codigo = excluded.cliente_codigo,
    creado_por = excluded.creado_por, actualizado_en = now();
end;
$function$;
revoke all on function public.seguimiento_asociar(text, text, text) from public, anon;
grant execute on function public.seguimiento_asociar(text, text, text) to authenticated;

-- Maestro para resolver locales: clientes, grupos por código y equivalencias guardadas.
create or replace function public.seguimiento_maestro()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v jsonb;
begin
  if not public.seguimiento_puede_ver() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.seguimiento.';
  end if;
  select jsonb_build_object(
    'clientes', coalesce((select jsonb_agg(jsonb_build_array(c.codigo, c.nombre, c.canal)) from public.clientes c), '[]'::jsonb),
    'grupos', coalesce((select jsonb_object_agg(x.codigo_cliente, x.nombres) from (
        select gm.codigo_cliente, jsonb_agg(g.nombre order by g.nombre) as nombres
        from public.grupos_clientes_miembros gm join public.grupos_clientes g on g.id = gm.grupo_id group by gm.codigo_cliente) x), '{}'::jsonb),
    'equivalencias', coalesce((select jsonb_object_agg(e.enviar_a_norm, e.cliente_codigo) from public.seguimiento_equivalencias e), '{}'::jsonb))
  into v;
  return v;
end;
$function$;
revoke all on function public.seguimiento_maestro() from public, anon;
grant execute on function public.seguimiento_maestro() to authenticated;

-- Candidatos para asociar un local: maestro de clientes y clientes vistos en Pre despacho.
create or replace function public.seguimiento_candidatos(p_q text)
returns table (codigo text, nombre text, origen text) language plpgsql stable security definer set search_path to '' as $function$
declare v_q text := '%' || regexp_replace(upper(btrim(coalesce(p_q, ''))), '\s+', '%', 'g') || '%';
begin
  if not public.seguimiento_puede_ver() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.seguimiento.';
  end if;
  if length(btrim(coalesce(p_q, ''))) < 2 then return; end if;
  return query
  (select c.codigo, c.nombre, 'maestro'::text from public.clientes c
   where upper(c.nombre) like v_q or c.codigo = btrim(p_q) order by c.nombre limit 15)
  union all
  (select distinct on (x.codigo) x.codigo, x.nombre, 'pre_despacho'::text from (
     select d.codigo_cliente as codigo, btrim(regexp_replace(d.cliente_wms, '^\s*\d+\s*-?\s*', '')) as nombre
     from public.despacho_propios d
     where d.codigo_cliente is not null and upper(d.cliente_wms) like v_q
       and not exists (select 1 from public.clientes c where c.codigo = d.codigo_cliente)) x
   order by x.codigo limit 10);
end;
$function$;
revoke all on function public.seguimiento_candidatos(text) from public, anon;
grant execute on function public.seguimiento_candidatos(text) to authenticated;
