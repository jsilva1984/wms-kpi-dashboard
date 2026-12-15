-- Status Carga Inicial (módulo "carga_inicial"): líneas por pedido, plan y artículos master.
-- Contrato: src/schemas/carga-inicial/carga-inicial.ts
--
-- Reemplazo por pedido: cada actualización reemplaza (en una transacción) solo los pedidos que
-- leyó del WMS; los demás quedan hasta que alguien con carga_inicial.eliminar los borre.

/* ---------------- Módulo y permisos ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial']));

insert into public.permisos (clave, modulo, descripcion) values
  ('carga_inicial.resumen', 'carga_inicial', 'Status Carga Inicial · Resumen'),
  ('carga_inicial.colecciones', 'carga_inicial', 'Status Carga Inicial · Colecciones'),
  ('carga_inicial.datos', 'carga_inicial', 'Status Carga Inicial · Carga de datos (plan y artículos)'),
  ('carga_inicial.actualizar', 'carga_inicial', 'Status Carga Inicial · Actualizar desde el WMS'),
  ('carga_inicial.eliminar', 'carga_inicial', 'Status Carga Inicial · Borrar pedidos')
on conflict (clave) do nothing;

alter table public.ingesta_ejecuciones drop constraint ingesta_ejecuciones_modulo_check;
alter table public.ingesta_ejecuciones add constraint ingesta_ejecuciones_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial']));

-- ¿El usuario actual tiene `p_permiso` en alguna marca activa (o es admin)?
create or replace function public.tiene_permiso_alguna(p_permiso text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select (select auth.uid()) is not null and (
    public.es_admin()
    or exists (select 1 from public.usuario_marca_permiso ump join public.marcas m on m.id = ump.marca_id and m.activa
               where ump.user_id = (select auth.uid()) and ump.permiso = p_permiso));
$function$;
revoke all on function public.tiene_permiso_alguna(text) from public, anon;
grant execute on function public.tiene_permiso_alguna(text) to authenticated;

/* ---------------- Líneas vigentes ---------------- */

create table public.carga_inicial (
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
create index carga_inicial_marca_idx on public.carga_inicial (marca_id);
create index carga_inicial_numero_idx on public.carga_inicial (numero);

alter table public.carga_inicial enable row level security;
create policy carga_inicial_select_marca on public.carga_inicial
  for select to authenticated using (marca_id in (select public.marcas_del_modulo('carga_inicial')));
revoke all on public.carga_inicial from anon, authenticated;
grant select on public.carga_inicial to authenticated;

create table public.ingesta_staging_carga_inicial (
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
create index ingesta_staging_carga_inicial_ingesta_idx on public.ingesta_staging_carga_inicial (ingesta_id);
alter table public.ingesta_staging_carga_inicial enable row level security;
revoke all on public.ingesta_staging_carga_inicial from anon, authenticated;

/* ---------------- Plan y artículos master (comunes a todas las marcas) ---------------- */

create table public.carga_inicial_plan (
  id smallint primary key default 1 check (id = 1),
  fecha_inicio date not null,
  fecha_fin date not null check (fecha_fin >= fecha_inicio),
  total_a_procesar numeric not null default 0 check (total_a_procesar >= 0),
  proceso_inicial numeric not null default 0 check (proceso_inicial >= 0),
  temporada text not null default 'VERANO' check (temporada in ('VERANO', 'INVIERNO')),
  actualizado_por uuid references auth.users (id) on delete set null,
  actualizado_en timestamptz not null default now()
);
alter table public.carga_inicial_plan enable row level security;
create policy carga_inicial_plan_select_modulo on public.carga_inicial_plan
  for select to authenticated using (exists (select 1 from public.marcas_del_modulo('carga_inicial')));
revoke all on public.carga_inicial_plan from anon, authenticated;
grant select on public.carga_inicial_plan to authenticated;

create table public.carga_inicial_articulos_master (
  id bigint generated always as identity primary key,
  articulo text not null check (btrim(articulo) <> ''),
  observacion text not null check (btrim(observacion) <> ''),
  fecha date not null,
  creado_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (observacion, articulo)
);
create index carga_inicial_articulos_master_observacion_idx on public.carga_inicial_articulos_master (observacion);
alter table public.carga_inicial_articulos_master enable row level security;
create policy carga_inicial_articulos_select_modulo on public.carga_inicial_articulos_master
  for select to authenticated using (exists (select 1 from public.marcas_del_modulo('carga_inicial')));
revoke all on public.carga_inicial_articulos_master from anon, authenticated;
grant select on public.carga_inicial_articulos_master to authenticated;

/* ---------------- Ingesta ---------------- */

create or replace function public.ingesta_iniciar_carga_inicial()
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare v_uid uuid := (select auth.uid()); v_email text; v_en_curso uuid; v_id uuid;
begin
  if not public.tiene_permiso_alguna('carga_inicial.actualizar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere carga_inicial.actualizar en alguna marca.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:carga_inicial'));
  update public.ingesta_ejecuciones e
  set estado = 'error', error = 'La lectura anterior no terminó (tiempo agotado).', paso = null, finalizada_en = clock_timestamp()
  where e.modulo = 'carga_inicial' and e.estado = 'en_curso' and e.iniciada_en < clock_timestamp() - interval '10 minutes';
  delete from public.ingesta_staging_carga_inicial s
  where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  select e.id into v_en_curso from public.ingesta_ejecuciones e where e.modulo = 'carga_inicial' and e.estado = 'en_curso' limit 1;
  if v_en_curso is not null then
    raise exception 'EN_CURSO' using errcode = 'P0001', detail = v_en_curso::text;
  end if;
  select coalesce(u.email, p.email) into v_email from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = v_uid;
  insert into public.ingesta_ejecuciones (modulo, estado, paso, iniciado_por, iniciado_por_email)
  values ('carga_inicial', 'en_curso', 'Iniciando…', v_uid, v_email)
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.ingesta_iniciar_carga_inicial() from public, anon;
grant execute on function public.ingesta_iniciar_carga_inicial() to authenticated;

-- p_tabla se acepta por compatibilidad con cargarTabla (siempre 'carga_inicial').
create or replace function public.carga_inicial_cargar_lote(p_id uuid, p_tabla text, p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_modulo text; v_n integer := 0;
begin
  select e.modulo into v_modulo from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = (select auth.uid()) and e.estado = 'en_curso';
  if v_modulo is distinct from 'carga_inicial' then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya, no es de carga inicial o ya no está en curso.';
  end if;
  if p_tabla is distinct from 'carga_inicial' then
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
    insert into public.ingesta_staging_carga_inicial (ingesta_id, numero, curva, fecha_creacion, sku, master, descripcion, grupo,
      origen, cod_color, color, cod_talle, talle, pedidas, distribuidas, pendientes, stock_sp, stock, reservado, stock_total)
    select p_id, btrim(r.numero), r.curva, r.fecha_creacion, r.sku, r.master, r.descripcion, r.grupo,
      r.origen, r.cod_color, r.color, r.cod_talle, r.talle, coalesce(r.pedidas, 0), coalesce(r.distribuidas, 0),
      coalesce(r.pendientes, 0), coalesce(r.stock_sp, 0), coalesce(r.stock, 0), coalesce(r.reservado, 0), coalesce(r.stock_total, 0)
    from jsonb_populate_recordset(null::public.ingesta_staging_carga_inicial, p_filas) r;
    get diagnostics v_n = row_count;
  exception
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
      or numeric_value_out_of_range or not_null_violation or check_violation then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Fila con tipo inválido: ' || sqlerrm;
  end;
  return v_n;
end;
$function$;
revoke all on function public.carga_inicial_cargar_lote(uuid, text, jsonb) from public, anon;
grant execute on function public.carga_inicial_cargar_lote(uuid, text, jsonb) to authenticated;

-- Marca del pedido: CI_<COD>_… → CQQ=CQQTQ, CHK=CHEEKY, AWA=AWADA, otro código tal cual.
create or replace function public.carga_inicial_marca_wms(p_numero text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case upper(btrim(split_part(p_numero, '_', 2)))
    when 'CQQ' then 'CQQTQ' when 'CHK' then 'CHEEKY' when 'AWA' then 'AWADA'
    when '' then null else upper(btrim(split_part(p_numero, '_', 2))) end;
$function$;

create or replace function public.carga_inicial_confirmar(p_id uuid, p_esperadas jsonb)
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
  if v_modulo is distinct from 'carga_inicial' then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya, no es de carga inicial o ya no está en curso.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:carga_inicial'));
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

  select count(*) into v_real from public.ingesta_staging_carga_inicial s where s.ingesta_id = p_id;
  if v_real = 0 then
    raise exception 'SIN_DATOS' using errcode = 'P0001', detail = 'carga_inicial: 0 filas en staging.';
  end if;
  v_esp := p_esperadas ->> 'carga_inicial';
  if v_esp is null or v_esp !~ '^[0-9]{1,18}$' or v_esp::bigint <> v_real then
    raise exception 'CONTEO_DISTINTO' using errcode = 'P0001',
      detail = format('carga_inicial: esperadas %s, en staging %s.', coalesce(v_esp, 'null'), v_real);
  end if;

  select coalesce(array_agg(x.marca order by x.marca), '{}'::text[]) into v_desconocidas
  from (select distinct public.carga_inicial_marca_wms(s.numero) as marca
        from public.ingesta_staging_carga_inicial s where s.ingesta_id = p_id) x
  where x.marca is not null and not exists (select 1 from public.marcas m where m.nombre_wms = x.marca);

  -- Reemplazo por pedido: solo los números presentes en esta lectura.
  delete from public.carga_inicial c
  where c.numero in (select distinct s.numero from public.ingesta_staging_carga_inicial s where s.ingesta_id = p_id);

  insert into public.carga_inicial (marca_id, ingesta_id, numero, curva, fecha_creacion, sku, master, descripcion, grupo, origen,
    cod_color, color, cod_talle, talle, pedidas, distribuidas, pendientes, stock_sp, stock, reservado, stock_total)
  select case when x.marca_wms is null then v_sin_marca else coalesce(m.id, v_sin_seller) end, p_id,
    s.numero, s.curva, s.fecha_creacion, s.sku, s.master, s.descripcion, s.grupo, s.origen,
    s.cod_color, s.color, s.cod_talle, s.talle, s.pedidas, s.distribuidas, s.pendientes, s.stock_sp, s.stock, s.reservado, s.stock_total
  from public.ingesta_staging_carga_inicial s
  cross join lateral (select public.carga_inicial_marca_wms(s.numero) as marca_wms) x
  left join public.marcas m on m.nombre_wms = x.marca_wms
  where s.ingesta_id = p_id;

  delete from public.ingesta_staging_carga_inicial where ingesta_id = p_id;

  update public.ingesta_ejecuciones e
  set estado = 'ok', paso = null, finalizada_en = clock_timestamp(),
      filas = jsonb_build_object('carga_inicial', v_real), sellers_desconocidos = v_desconocidas
  where e.id = p_id;
end;
$function$;
revoke all on function public.carga_inicial_confirmar(uuid, jsonb) from public, anon;
grant execute on function public.carga_inicial_confirmar(uuid, jsonb) to authenticated;

/* ---------------- Lectura ---------------- */

-- Líneas compactas de las marcas permitidas (∩ p_marcas):
-- { numeros[], curvas[], grupos[], filas: [[iNumero, iCurva, iGrupo, sku, pedidas, distribuidas, pendientes, stock_total]] }
create or replace function public.carga_inicial_lineas(p_marcas uuid[] default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v jsonb;
begin
  if not exists (select 1 from public.marcas_del_modulo('carga_inicial')) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere algún permiso de carga inicial.';
  end if;
  with f as (
    select c.numero, coalesce(c.curva, '') as curva, coalesce(c.grupo, '') as grupo, c.sku,
      c.pedidas, c.distribuidas, c.pendientes, c.stock_total
    from public.carga_inicial c
    where c.marca_id in (select public.marcas_del_modulo('carga_inicial'))
      and (p_marcas is null or c.marca_id = any (p_marcas))
  ),
  n as (select numero, (row_number() over (order by numero) - 1)::int as i from (select distinct numero from f) x),
  cu as (select curva, (row_number() over (order by curva) - 1)::int as i from (select distinct curva from f) x),
  g as (select grupo, (row_number() over (order by grupo) - 1)::int as i from (select distinct grupo from f) x)
  select jsonb_build_object(
    'numeros', coalesce((select jsonb_agg(numero order by i) from n), '[]'::jsonb),
    'curvas', coalesce((select jsonb_agg(curva order by i) from cu), '[]'::jsonb),
    'grupos', coalesce((select jsonb_agg(grupo order by i) from g), '[]'::jsonb),
    'filas', coalesce((select jsonb_agg(jsonb_build_array(n.i, cu.i, g.i, f.sku, f.pedidas, f.distribuidas, f.pendientes, f.stock_total))
                       from f join n using (numero) join cu using (curva) join g using (grupo)), '[]'::jsonb))
  into v;
  return v;
end;
$function$;
revoke all on function public.carga_inicial_lineas(uuid[]) from public, anon;
grant execute on function public.carga_inicial_lineas(uuid[]) to authenticated;

/* ---------------- Acciones ---------------- */

create or replace function public.carga_inicial_eliminar_pedido(p_numero text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('carga_inicial.eliminar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere carga_inicial.eliminar.';
  end if;
  if coalesce(btrim(p_numero), '') = '' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta el número de pedido.';
  end if;
  delete from public.carga_inicial c where c.numero = p_numero;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.carga_inicial_eliminar_pedido(text) from public, anon;
grant execute on function public.carga_inicial_eliminar_pedido(text) to authenticated;

create or replace function public.carga_inicial_guardar_plan(p_inicio date, p_fin date, p_total numeric, p_proceso numeric)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.tiene_permiso_alguna('carga_inicial.datos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere carga_inicial.datos.';
  end if;
  if p_inicio is null or p_fin is null or p_fin < p_inicio or coalesce(p_total, -1) < 0 or coalesce(p_proceso, -1) < 0 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Plan inválido: revisá fechas y cantidades.';
  end if;
  insert into public.carga_inicial_plan (id, fecha_inicio, fecha_fin, total_a_procesar, proceso_inicial, actualizado_por, actualizado_en)
  values (1, p_inicio, p_fin, p_total, p_proceso, (select auth.uid()), now())
  on conflict (id) do update set fecha_inicio = excluded.fecha_inicio, fecha_fin = excluded.fecha_fin,
    total_a_procesar = excluded.total_a_procesar, proceso_inicial = excluded.proceso_inicial,
    actualizado_por = excluded.actualizado_por, actualizado_en = excluded.actualizado_en;
end;
$function$;
revoke all on function public.carga_inicial_guardar_plan(date, date, numeric, numeric) from public, anon;
grant execute on function public.carga_inicial_guardar_plan(date, date, numeric, numeric) to authenticated;

create or replace function public.carga_inicial_guardar_temporada(p_temporada text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.tiene_permiso_alguna('carga_inicial.datos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere carga_inicial.datos.';
  end if;
  if p_temporada is null or upper(p_temporada) not in ('VERANO', 'INVIERNO') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'La temporada debe ser VERANO o INVIERNO.';
  end if;
  update public.carga_inicial_plan set temporada = upper(p_temporada), actualizado_por = (select auth.uid()), actualizado_en = now()
  where id = 1;
  if not found then
    raise exception 'SIN_PLAN' using errcode = 'P0001', detail = 'Cargá primero el plan.';
  end if;
end;
$function$;
revoke all on function public.carga_inicial_guardar_temporada(text) from public, anon;
grant execute on function public.carga_inicial_guardar_temporada(text) to authenticated;

-- Agrega artículos a una colección (reusa la escritura de una observación existente sin
-- distinguir mayúsculas). Devuelve cuántos agregó realmente.
create or replace function public.carga_inicial_agregar_articulos(p_observacion text, p_fecha date, p_articulos text[])
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_obs text; v_existente text; v_n integer;
begin
  if not public.tiene_permiso_alguna('carga_inicial.datos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere carga_inicial.datos.';
  end if;
  v_obs := regexp_replace(btrim(coalesce(p_observacion, '')), '\s+', ' ', 'g');
  if v_obs = '' or p_fecha is null or p_articulos is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Faltan la colección, la fecha o los artículos.';
  end if;
  select a.observacion into v_existente from public.carga_inicial_articulos_master a
  where lower(a.observacion) = lower(v_obs) limit 1;
  v_obs := coalesce(v_existente, v_obs);
  insert into public.carga_inicial_articulos_master (articulo, observacion, fecha, creado_por)
  select distinct upper(btrim(a)), v_obs, p_fecha, (select auth.uid())
  from unnest(p_articulos) a where btrim(a) <> ''
  on conflict (observacion, articulo) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.carga_inicial_agregar_articulos(text, date, text[]) from public, anon;
grant execute on function public.carga_inicial_agregar_articulos(text, date, text[]) to authenticated;

create or replace function public.carga_inicial_borrar_coleccion(p_observacion text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('carga_inicial.datos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere carga_inicial.datos.';
  end if;
  delete from public.carga_inicial_articulos_master a where a.observacion = p_observacion;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.carga_inicial_borrar_coleccion(text) from public, anon;
grant execute on function public.carga_inicial_borrar_coleccion(text) to authenticated;
