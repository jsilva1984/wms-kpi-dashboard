-- Status Remanentes (módulo "remanentes"): líneas por pedido REMA, archivos manuales y ocultos, plan.
-- Contrato: src/schemas/remanentes/remanentes.ts
--
-- Reemplazo por pedido: cada actualización reemplaza solo los pedidos que leyó del WMS; los demás
-- quedan hasta que alguien con remanentes.eliminar los borre.

/* ---------------- Módulo y permisos ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial', 'remanentes']));

insert into public.permisos (clave, modulo, descripcion) values
  ('remanentes.resumen', 'remanentes', 'Status Remanentes · Resumen'),
  ('remanentes.datos', 'remanentes', 'Status Remanentes · Carga de datos (plan y archivos manuales)'),
  ('remanentes.actualizar', 'remanentes', 'Status Remanentes · Actualizar desde el WMS'),
  ('remanentes.eliminar', 'remanentes', 'Status Remanentes · Borrar archivos'),
  ('remanentes.ocultar', 'remanentes', 'Status Remanentes · Ocultar archivos')
on conflict (clave) do nothing;

alter table public.ingesta_ejecuciones drop constraint ingesta_ejecuciones_modulo_check;
alter table public.ingesta_ejecuciones add constraint ingesta_ejecuciones_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial', 'remanentes']));

/* ---------------- Líneas vigentes y staging ---------------- */

create table public.remanentes (
  id bigint generated always as identity primary key,
  marca_id uuid not null references public.marcas (id),
  ingesta_id uuid references public.ingesta_ejecuciones (id) on delete set null,
  numero text not null check (btrim(numero) <> ''),
  curva text,
  fecha_creacion timestamptz,
  sku text,
  master text,
  descripcion text,
  grupo text,
  origen text,
  cod_color text,
  color text,
  cod_talle text,
  talle text,
  pedidas integer not null default 0,
  distribuidas integer not null default 0,
  pendientes integer not null default 0,
  stock_sp integer not null default 0,
  stock integer not null default 0,
  reservado integer not null default 0,
  stock_total integer not null default 0,
  created_at timestamptz not null default now()
);
create index remanentes_marca_idx on public.remanentes (marca_id);
create index remanentes_numero_idx on public.remanentes (numero);
alter table public.remanentes enable row level security;
create policy remanentes_select_marca on public.remanentes
  for select to authenticated using (marca_id in (select public.marcas_del_modulo('remanentes')));
revoke all on public.remanentes from anon, authenticated;
grant select on public.remanentes to authenticated;

create table public.ingesta_staging_remanentes (
  id bigint generated always as identity primary key,
  ingesta_id uuid not null,
  numero text not null,
  curva text,
  fecha_creacion timestamptz,
  sku text,
  master text,
  descripcion text,
  grupo text,
  origen text,
  cod_color text,
  color text,
  cod_talle text,
  talle text,
  pedidas integer not null default 0,
  distribuidas integer not null default 0,
  pendientes integer not null default 0,
  stock_sp integer not null default 0,
  stock integer not null default 0,
  reservado integer not null default 0,
  stock_total integer not null default 0
);
create index ingesta_staging_remanentes_ingesta_idx on public.ingesta_staging_remanentes (ingesta_id);
alter table public.ingesta_staging_remanentes enable row level security;
revoke all on public.ingesta_staging_remanentes from anon, authenticated;

/* ---------------- Archivos manuales, ocultos y plan (comunes a todas las marcas) ---------------- */

create table public.remanentes_archivos_manuales (
  id bigint generated always as identity primary key,
  archivo text not null unique check (btrim(archivo) <> ''),
  nota text,
  creado_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.remanentes_archivos_manuales enable row level security;
create policy remanentes_manuales_select_modulo on public.remanentes_archivos_manuales
  for select to authenticated using (exists (select 1 from public.marcas_del_modulo('remanentes')));
revoke all on public.remanentes_archivos_manuales from anon, authenticated;
grant select on public.remanentes_archivos_manuales to authenticated;

create table public.remanentes_archivos_ocultos (
  archivo text primary key,
  creado_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.remanentes_archivos_ocultos enable row level security;
create policy remanentes_ocultos_select_modulo on public.remanentes_archivos_ocultos
  for select to authenticated using (exists (select 1 from public.marcas_del_modulo('remanentes')));
revoke all on public.remanentes_archivos_ocultos from anon, authenticated;
grant select on public.remanentes_archivos_ocultos to authenticated;

create table public.remanentes_plan (
  id smallint primary key default 1 check (id = 1),
  fecha_inicio date not null,
  fecha_fin date not null check (fecha_fin >= fecha_inicio),
  proceso_inicial numeric not null default 0 check (proceso_inicial >= 0),
  target numeric not null default 100 check (target >= 0),
  actualizado_por uuid references auth.users (id) on delete set null,
  actualizado_en timestamptz not null default now()
);
alter table public.remanentes_plan enable row level security;
create policy remanentes_plan_select_modulo on public.remanentes_plan
  for select to authenticated using (exists (select 1 from public.marcas_del_modulo('remanentes')));
revoke all on public.remanentes_plan from anon, authenticated;
grant select on public.remanentes_plan to authenticated;

/* ---------------- Marca por tokens del nombre ---------------- */

-- "CI- CQ REMA INV PRENDAS 28-10 - 1316" → CQQTQ. Tokens CQ/CHK/AW; gana el último (como el Panel).
create or replace function public.remanentes_marca_wms(p_numero text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case x.t when 'CQ' then 'CQQTQ' when 'CHK' then 'CHEEKY' when 'AW' then 'AWADA' end
  from regexp_split_to_table(upper(coalesce(p_numero, '')), '[^A-Z0-9]+') with ordinality as x(t, o)
  where x.t in ('CQ', 'CHK', 'AW')
  order by x.o desc
  limit 1;
$function$;

/* ---------------- Ingesta ---------------- */

create or replace function public.ingesta_iniciar_remanentes()
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare v_uid uuid := (select auth.uid()); v_email text; v_en_curso uuid; v_id uuid;
begin
  if not public.tiene_permiso_alguna('remanentes.actualizar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.actualizar en alguna marca.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:remanentes'));
  update public.ingesta_ejecuciones e
  set estado = 'error', error = 'La lectura anterior no terminó (tiempo agotado).', paso = null, finalizada_en = clock_timestamp()
  where e.modulo = 'remanentes' and e.estado = 'en_curso' and e.iniciada_en < clock_timestamp() - interval '10 minutes';
  delete from public.ingesta_staging_remanentes s
  where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  select e.id into v_en_curso from public.ingesta_ejecuciones e where e.modulo = 'remanentes' and e.estado = 'en_curso' limit 1;
  if v_en_curso is not null then
    raise exception 'EN_CURSO' using errcode = 'P0001', detail = v_en_curso::text;
  end if;
  select coalesce(u.email, p.email) into v_email from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = v_uid;
  insert into public.ingesta_ejecuciones (modulo, estado, paso, iniciado_por, iniciado_por_email)
  values ('remanentes', 'en_curso', 'Iniciando…', v_uid, v_email)
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.ingesta_iniciar_remanentes() from public, anon;
grant execute on function public.ingesta_iniciar_remanentes() to authenticated;

-- p_tabla se acepta por compatibilidad con cargarTabla (siempre 'remanentes').
create or replace function public.remanentes_cargar_lote(p_id uuid, p_tabla text, p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_modulo text; v_n integer := 0;
begin
  select e.modulo into v_modulo from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = (select auth.uid()) and e.estado = 'en_curso';
  if v_modulo is distinct from 'remanentes' then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya, no es de remanentes o ya no está en curso.';
  end if;
  if p_tabla is distinct from 'remanentes' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Tabla inválida: %s.', coalesce(p_tabla, 'null'));
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_filas debe ser un array JSON.';
  end if;
  if jsonb_array_length(p_filas) > 5000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Máximo 5000 filas por lote (llegaron %s).', jsonb_array_length(p_filas));
  end if;
  if jsonb_array_length(p_filas) = 0 then return 0; end if;
  if exists (select 1 from jsonb_array_elements(p_filas) f
             where jsonb_typeof(f) <> 'object' or coalesce(btrim(f ->> 'numero'), '') = '') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Cada fila debe ser un objeto con "numero" no vacío.';
  end if;
  begin
    insert into public.ingesta_staging_remanentes (ingesta_id, numero, curva, fecha_creacion, sku, master, descripcion, grupo,
      origen, cod_color, color, cod_talle, talle, pedidas, distribuidas, pendientes, stock_sp, stock, reservado, stock_total)
    select p_id, btrim(r.numero), r.curva, r.fecha_creacion, r.sku, r.master, r.descripcion, r.grupo,
      r.origen, r.cod_color, r.color, r.cod_talle, r.talle, coalesce(r.pedidas, 0), coalesce(r.distribuidas, 0),
      coalesce(r.pendientes, 0), coalesce(r.stock_sp, 0), coalesce(r.stock, 0), coalesce(r.reservado, 0), coalesce(r.stock_total, 0)
    from jsonb_populate_recordset(null::public.ingesta_staging_remanentes, p_filas) r;
    get diagnostics v_n = row_count;
  exception
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
      or numeric_value_out_of_range or not_null_violation or check_violation then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Fila con tipo inválido: ' || sqlerrm;
  end;
  return v_n;
end;
$function$;
revoke all on function public.remanentes_cargar_lote(uuid, text, jsonb) from public, anon;
grant execute on function public.remanentes_cargar_lote(uuid, text, jsonb) to authenticated;

create or replace function public.remanentes_confirmar(p_id uuid, p_esperadas jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid()); v_modulo text; v_sin_marca uuid; v_sin_seller uuid;
  v_real bigint; v_esp text; v_desconocidas text[];
begin
  select e.modulo into v_modulo from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = v_uid and e.estado = 'en_curso';
  if v_modulo is distinct from 'remanentes' then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya, no es de remanentes o ya no está en curso.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:remanentes'));
  perform 1 from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = v_uid and e.estado = 'en_curso' for update;
  if not found then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución ya no está en curso.';
  end if;
  if p_esperadas is null or jsonb_typeof(p_esperadas) <> 'object' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_esperadas debe ser un objeto JSON {tabla: filas}.';
  end if;
  select m.id into v_sin_marca from public.marcas m where m.tipo = 'sin_marca' limit 1;
  select m.id into v_sin_seller from public.marcas m where m.tipo = 'sin_seller' limit 1;
  if v_sin_marca is null or v_sin_seller is null then
    raise exception 'ERROR_INTERNO' using errcode = 'P0001', detail = 'Faltan las marcas de tipo sin_marca / sin_seller.';
  end if;

  select count(*) into v_real from public.ingesta_staging_remanentes s where s.ingesta_id = p_id;
  if v_real = 0 then
    raise exception 'SIN_DATOS' using errcode = 'P0001', detail = 'remanentes: 0 filas en staging.';
  end if;
  v_esp := p_esperadas ->> 'remanentes';
  if v_esp is null or v_esp !~ '^[0-9]{1,18}$' or v_esp::bigint <> v_real then
    raise exception 'CONTEO_DISTINTO' using errcode = 'P0001',
      detail = format('remanentes: esperadas %s, en staging %s.', coalesce(v_esp, 'null'), v_real);
  end if;

  select coalesce(array_agg(x.marca order by x.marca), '{}'::text[]) into v_desconocidas
  from (select distinct public.remanentes_marca_wms(s.numero) as marca
        from public.ingesta_staging_remanentes s where s.ingesta_id = p_id) x
  where x.marca is not null and not exists (select 1 from public.marcas m where m.nombre_wms = x.marca);

  -- Reemplazo por pedido: solo los números presentes en esta lectura.
  delete from public.remanentes c
  where c.numero in (select distinct s.numero from public.ingesta_staging_remanentes s where s.ingesta_id = p_id);

  insert into public.remanentes (marca_id, ingesta_id, numero, curva, fecha_creacion, sku, master, descripcion, grupo, origen,
    cod_color, color, cod_talle, talle, pedidas, distribuidas, pendientes, stock_sp, stock, reservado, stock_total)
  select case when x.marca_wms is null then v_sin_marca else coalesce(m.id, v_sin_seller) end, p_id,
    s.numero, s.curva, s.fecha_creacion, s.sku, s.master, s.descripcion, s.grupo, s.origen,
    s.cod_color, s.color, s.cod_talle, s.talle, s.pedidas, s.distribuidas, s.pendientes, s.stock_sp, s.stock, s.reservado, s.stock_total
  from public.ingesta_staging_remanentes s
  cross join lateral (select public.remanentes_marca_wms(s.numero) as marca_wms) x
  left join public.marcas m on m.nombre_wms = x.marca_wms
  where s.ingesta_id = p_id;

  delete from public.ingesta_staging_remanentes where ingesta_id = p_id;

  update public.ingesta_ejecuciones e
  set estado = 'ok', paso = null, finalizada_en = clock_timestamp(),
      filas = jsonb_build_object('remanentes', v_real), sellers_desconocidos = v_desconocidas
  where e.id = p_id;
end;
$function$;
revoke all on function public.remanentes_confirmar(uuid, jsonb) from public, anon;
grant execute on function public.remanentes_confirmar(uuid, jsonb) to authenticated;

/* ---------------- Lectura ---------------- */

-- Líneas compactas en orden de inserción (para "primera aparición" del SKU):
-- { numeros[], grupos[], filas: [[iNumero, iGrupo, sku, pedidas, distribuidas, pendientes, stock_total]],
--   manuales[], ocultos[] }
create or replace function public.remanentes_lineas(p_marcas uuid[] default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v jsonb;
begin
  if not exists (select 1 from public.marcas_del_modulo('remanentes')) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere algún permiso de remanentes.';
  end if;
  with f as (
    select r.id, r.numero, coalesce(r.grupo, '') as grupo, r.sku, r.pedidas, r.distribuidas, r.pendientes, r.stock_total
    from public.remanentes r
    where r.marca_id in (select public.marcas_del_modulo('remanentes'))
      and (p_marcas is null or r.marca_id = any (p_marcas))
  ),
  n as (select numero, (row_number() over (order by numero) - 1)::int as i from (select distinct numero from f) x),
  g as (select grupo, (row_number() over (order by grupo) - 1)::int as i from (select distinct grupo from f) x)
  select jsonb_build_object(
    'numeros', coalesce((select jsonb_agg(numero order by i) from n), '[]'::jsonb),
    'grupos', coalesce((select jsonb_agg(grupo order by i) from g), '[]'::jsonb),
    'filas', coalesce((select jsonb_agg(jsonb_build_array(n.i, g.i, f.sku, f.pedidas, f.distribuidas, f.pendientes, f.stock_total) order by f.id)
                       from f join n using (numero) join g using (grupo)), '[]'::jsonb),
    'manuales', coalesce((select jsonb_agg(m.archivo order by m.id) from public.remanentes_archivos_manuales m), '[]'::jsonb),
    'ocultos', coalesce((select jsonb_agg(o.archivo order by o.archivo) from public.remanentes_archivos_ocultos o), '[]'::jsonb))
  into v;
  return v;
end;
$function$;
revoke all on function public.remanentes_lineas(uuid[]) from public, anon;
grant execute on function public.remanentes_lineas(uuid[]) to authenticated;

-- Archivos manuales con indicador de si ya hay líneas leídas (comparando normalizado).
create or replace function public.remanentes_manuales()
returns table (id bigint, archivo text, nota text, created_at timestamptz, con_datos boolean)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if not exists (select 1 from public.marcas_del_modulo('remanentes')) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere algún permiso de remanentes.';
  end if;
  return query
  select m.id, m.archivo, m.nota, m.created_at,
    exists (select 1 from public.remanentes r
            where lower(regexp_replace(btrim(r.numero), '\s+', ' ', 'g')) = lower(m.archivo))
  from public.remanentes_archivos_manuales m
  order by m.created_at desc, m.id desc;
end;
$function$;
revoke all on function public.remanentes_manuales() from public, anon;
grant execute on function public.remanentes_manuales() to authenticated;

/* ---------------- Acciones ---------------- */

create or replace function public.remanentes_eliminar_pedido(p_numero text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('remanentes.eliminar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.eliminar.';
  end if;
  if coalesce(btrim(p_numero), '') = '' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta el número de pedido.';
  end if;
  delete from public.remanentes r where r.numero = p_numero;
  get diagnostics v_n = row_count;
  -- Si se vuelve a leer con el mismo nombre, que no aparezca oculto de arranque.
  delete from public.remanentes_archivos_ocultos o where o.archivo = p_numero;
  return v_n;
end;
$function$;
revoke all on function public.remanentes_eliminar_pedido(text) from public, anon;
grant execute on function public.remanentes_eliminar_pedido(text) to authenticated;

create or replace function public.remanentes_ocultar(p_archivo text, p_ocultar boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.tiene_permiso_alguna('remanentes.ocultar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.ocultar.';
  end if;
  if coalesce(btrim(p_archivo), '') = '' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta el archivo.';
  end if;
  if p_ocultar then
    insert into public.remanentes_archivos_ocultos (archivo, creado_por) values (p_archivo, (select auth.uid()))
    on conflict (archivo) do nothing;
  else
    delete from public.remanentes_archivos_ocultos o where o.archivo = p_archivo;
  end if;
end;
$function$;
revoke all on function public.remanentes_ocultar(text, boolean) from public, anon;
grant execute on function public.remanentes_ocultar(text, boolean) to authenticated;

-- Agrega nombres (espacios colapsados); devuelve cuántos agregó realmente.
create or replace function public.remanentes_agregar_manuales(p_archivos text[], p_nota text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('remanentes.datos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.datos.';
  end if;
  if p_archivos is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Faltan los archivos.';
  end if;
  insert into public.remanentes_archivos_manuales (archivo, nota, creado_por)
  select distinct regexp_replace(btrim(a), '\s+', ' ', 'g'), nullif(btrim(coalesce(p_nota, '')), ''), (select auth.uid())
  from unnest(p_archivos) a where btrim(a) <> ''
  on conflict (archivo) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.remanentes_agregar_manuales(text[], text) from public, anon;
grant execute on function public.remanentes_agregar_manuales(text[], text) to authenticated;

create or replace function public.remanentes_quitar_manual(p_id bigint)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('remanentes.datos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.datos.';
  end if;
  delete from public.remanentes_archivos_manuales m where m.id = p_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.remanentes_quitar_manual(bigint) from public, anon;
grant execute on function public.remanentes_quitar_manual(bigint) to authenticated;

create or replace function public.remanentes_guardar_plan(p_inicio date, p_fin date, p_proceso numeric, p_target numeric)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.tiene_permiso_alguna('remanentes.datos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.datos.';
  end if;
  if p_inicio is null or p_fin is null or p_fin < p_inicio or coalesce(p_proceso, -1) < 0 or coalesce(p_target, -1) < 0 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Plan inválido: revisá fechas, proceso inicial y target.';
  end if;
  insert into public.remanentes_plan (id, fecha_inicio, fecha_fin, proceso_inicial, target, actualizado_por, actualizado_en)
  values (1, p_inicio, p_fin, p_proceso, p_target, (select auth.uid()), now())
  on conflict (id) do update set fecha_inicio = excluded.fecha_inicio, fecha_fin = excluded.fecha_fin,
    proceso_inicial = excluded.proceso_inicial, target = excluded.target,
    actualizado_por = excluded.actualizado_por, actualizado_en = excluded.actualizado_en;
end;
$function$;
revoke all on function public.remanentes_guardar_plan(date, date, numeric, numeric) from public, anon;
grant execute on function public.remanentes_guardar_plan(date, date, numeric, numeric) to authenticated;
