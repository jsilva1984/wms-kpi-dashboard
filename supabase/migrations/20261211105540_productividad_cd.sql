-- Productividad del CD (módulo "productividad"), Fase 1: datos y actualización.
-- Contrato: src/schemas/productividad/productividad.ts
--
-- Foto del día siguiente: cada día cerrado se lee una vez desde el WMS y queda fijo
-- (productividad_dias). Solo el Excel histórico puede reemplazar datos, por
-- marca + fecha + artículo presentes en el archivo.

/* ---------------- Módulo y permisos ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad']));

insert into public.permisos (clave, modulo, descripcion) values
  ('productividad.ver', 'productividad', 'Productividad del CD · Ver tablero'),
  ('productividad.actualizar', 'productividad', 'Productividad del CD · Actualizar e importar Excel'),
  ('productividad.configurar', 'productividad', 'Productividad del CD · Configurar horario y agrupaciones')
on conflict (clave) do nothing;

alter table public.ingesta_ejecuciones drop constraint ingesta_ejecuciones_modulo_check;
alter table public.ingesta_ejecuciones add constraint ingesta_ejecuciones_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad']));

-- Solo productividad: 'wms' (tramo de días pendientes) o 'excel' (historial).
alter table public.ingesta_ejecuciones add column if not exists variante text
  check (variante is null or variante in ('wms', 'excel'));

/* ---------------- Tablas ---------------- */

create table public.productividad_cd (
  id bigint generated always as identity primary key,
  fecha date not null,
  usuario text not null check (btrim(usuario) <> ''),
  marca_id uuid not null references public.marcas (id),
  marca_wms text not null,
  tipo_proceso text not null check (btrim(tipo_proceso) <> ''),
  articulo text not null check (articulo in ('ROPA', 'SHOES', 'MATERIALES')),
  unidades integer not null check (unidades >= 0),
  origen text not null check (origen in ('wms', 'excel')),
  ingesta_id uuid references public.ingesta_ejecuciones (id) on delete set null,
  created_at timestamptz not null default now()
);
create index productividad_cd_fecha_idx on public.productividad_cd (fecha);
create index productividad_cd_marca_fecha_idx on public.productividad_cd (marca_id, fecha);

alter table public.productividad_cd enable row level security;
create policy productividad_cd_select_marca on public.productividad_cd
  for select to authenticated
  using (marca_id in (select public.marcas_del_modulo('productividad')));
revoke all on public.productividad_cd from anon, authenticated;
grant select on public.productividad_cd to authenticated;

-- Días ya "fotografiados" (un día cargado no se vuelve a leer del WMS).
create table public.productividad_dias (
  fecha date primary key,
  origen text not null check (origen in ('wms', 'excel', 'mixto')),
  ingesta_id uuid references public.ingesta_ejecuciones (id) on delete set null,
  cargado_en timestamptz not null default now()
);
alter table public.productividad_dias enable row level security;
create policy productividad_dias_select_modulo on public.productividad_dias
  for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('productividad')));
revoke all on public.productividad_dias from anon, authenticated;
grant select on public.productividad_dias to authenticated;

-- Staging de una ejecución (solo lo tocan las funciones security definer).
create table public.ingesta_staging_productividad_cd (
  id bigint generated always as identity primary key,
  ingesta_id uuid not null,
  fecha date not null,
  usuario text not null,
  marca_wms text not null,
  tipo_proceso text not null,
  articulo text not null,
  unidades integer not null
);
create index ingesta_staging_productividad_cd_ingesta_idx on public.ingesta_staging_productividad_cd (ingesta_id);
alter table public.ingesta_staging_productividad_cd enable row level security;
revoke all on public.ingesta_staging_productividad_cd from anon, authenticated;

-- Configuración común (horario y agrupaciones). Se edita en la Fase 3.
create table public.productividad_config (
  id smallint primary key default 1 check (id = 1),
  horario jsonb not null default '{}'::jsonb,
  agrupaciones jsonb not null default '[]'::jsonb,
  actualizado_por uuid references auth.users (id) on delete set null,
  actualizado_en timestamptz not null default now()
);
insert into public.productividad_config (id) values (1) on conflict do nothing;
alter table public.productividad_config enable row level security;
create policy productividad_config_select_modulo on public.productividad_config
  for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('productividad')));
revoke all on public.productividad_config from anon, authenticated;
grant select on public.productividad_config to authenticated;

/* ---------------- Limpieza de staging ---------------- */

create or replace function public.ingesta_limpiar_staging(p_modulo text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if p_modulo = 'noecom' then
    delete from public.ingesta_staging_grupo_pedidos s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
    delete from public.ingesta_staging_tiendas_destino s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
    delete from public.ingesta_staging_grupo_tienda_pedidos s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  elsif p_modulo = 'ecom' then
    delete from public.ingesta_staging_pedidos_ecom s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  elsif p_modulo = 'produccion' then
    delete from public.ingesta_staging_productividad s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  elsif p_modulo = 'productividad' then
    delete from public.ingesta_staging_productividad_cd s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  end if;
end;
$function$;
revoke all on function public.ingesta_limpiar_staging(text) from public, anon, authenticated;

/* ---------------- Iniciar ---------------- */

create or replace function public.ingesta_iniciar_productividad(p_desde date, p_hasta date, p_origen text)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid()); v_email text; v_en_curso uuid; v_id uuid;
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_cargados text;
begin
  if v_uid is null or not (
    public.es_admin()
    or exists (select 1 from public.usuario_marca_permiso ump join public.marcas m on m.id = ump.marca_id and m.activa
               where ump.user_id = v_uid and ump.permiso = 'productividad.actualizar')
  ) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere productividad.actualizar en alguna marca.';
  end if;
  if p_origen is null or p_origen not in ('wms', 'excel') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_origen debe ser wms o excel.';
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Rango de fechas inválido.';
  end if;
  if p_hasta >= v_hoy then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Solo se cargan días cerrados (hasta ayer).';
  end if;
  if p_origen = 'wms' and (p_hasta - p_desde) + 1 > 7 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Máximo 7 días por tramo (llegaron %s).', (p_hasta - p_desde) + 1);
  end if;
  if p_origen = 'excel' and (p_hasta - p_desde) + 1 > 400 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El Excel abarca más de 400 días.';
  end if;

  perform pg_advisory_xact_lock(hashtext('ingesta:productividad'));
  update public.ingesta_ejecuciones e
  set estado = 'error', error = 'La lectura anterior no terminó (tiempo agotado).', paso = null, finalizada_en = clock_timestamp()
  where e.modulo = 'productividad' and e.estado = 'en_curso' and e.iniciada_en < clock_timestamp() - interval '10 minutes';
  perform public.ingesta_limpiar_staging('productividad');
  select e.id into v_en_curso from public.ingesta_ejecuciones e where e.modulo = 'productividad' and e.estado = 'en_curso' limit 1;
  if v_en_curso is not null then
    raise exception 'EN_CURSO' using errcode = 'P0001', detail = v_en_curso::text;
  end if;

  if p_origen = 'wms' then
    select string_agg(to_char(d.fecha, 'DD/MM/YYYY'), ', ' order by d.fecha) into v_cargados
    from public.productividad_dias d where d.fecha between p_desde and p_hasta;
    if v_cargados is not null then
      raise exception 'YA_CARGADO' using errcode = 'P0001', detail = 'Estos días ya están cargados y no se vuelven a leer: ' || v_cargados;
    end if;
  end if;

  select coalesce(u.email, p.email) into v_email from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = v_uid;
  insert into public.ingesta_ejecuciones (modulo, estado, paso, iniciado_por, iniciado_por_email, rango_desde, rango_hasta, variante)
  values ('productividad', 'en_curso', 'Iniciando…', v_uid, v_email, p_desde, p_hasta, p_origen)
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.ingesta_iniciar_productividad(date, date, text) from public, anon;
grant execute on function public.ingesta_iniciar_productividad(date, date, text) to authenticated;

/* ---------------- Cargar lote (agrega productividad_cd) ---------------- */

create or replace function public.ingesta_cargar_lote(p_id uuid, p_tabla text, p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_modulo text; v_desde date; v_hasta date; v_n integer := 0;
begin
  select e.modulo, e.rango_desde, e.rango_hasta into v_modulo, v_desde, v_hasta
  from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = (select auth.uid()) and e.estado = 'en_curso';
  if v_modulo is null then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya o ya no está en curso.';
  end if;
  if p_tabla is null or not (
       (v_modulo = 'noecom' and p_tabla in ('grupo_pedidos', 'tiendas_destino', 'grupo_tienda_pedidos'))
       or (v_modulo = 'ecom' and p_tabla = 'pedidos_ecom')
       or (v_modulo = 'produccion' and p_tabla = 'productividad')
       or (v_modulo = 'productividad' and p_tabla = 'productividad_cd')) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023',
      detail = format('La tabla %s no pertenece al módulo %s.', coalesce(p_tabla, 'null'), v_modulo);
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_filas debe ser un array JSON.';
  end if;
  if jsonb_array_length(p_filas) > 5000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Máximo 5000 filas por lote (llegaron %s).', jsonb_array_length(p_filas));
  end if;
  if jsonb_array_length(p_filas) = 0 then return 0; end if;
  if p_tabla = 'productividad' then
    if v_desde is null or v_hasta is null then
      raise exception 'ERROR_INTERNO' using errcode = 'P0001', detail = 'La ejecución de produccion no tiene rango.';
    end if;
    if exists (select 1 from jsonb_array_elements(p_filas) f
               where jsonb_typeof(f) <> 'object' or coalesce(btrim(f ->> 'fecha'), '') = '' or coalesce(btrim(f ->> 'usuario'), '') = ''
                  or coalesce(btrim(f ->> 'tipo_proceso'), '') = '' or coalesce(btrim(f ->> 'marca_wms'), '') = '') then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023',
        detail = 'Cada fila debe ser un objeto con "fecha", "usuario", "tipo_proceso" y "marca_wms" no vacíos.';
    end if;
  elsif p_tabla = 'productividad_cd' then
    if v_desde is null or v_hasta is null then
      raise exception 'ERROR_INTERNO' using errcode = 'P0001', detail = 'La ejecución de productividad no tiene rango.';
    end if;
    if exists (select 1 from jsonb_array_elements(p_filas) f
               where jsonb_typeof(f) <> 'object' or coalesce(btrim(f ->> 'fecha'), '') = '' or coalesce(btrim(f ->> 'usuario'), '') = ''
                  or coalesce(btrim(f ->> 'tipo_proceso'), '') = '' or coalesce(btrim(f ->> 'marca_wms'), '') = ''
                  or coalesce(f ->> 'articulo', '') not in ('ROPA', 'SHOES', 'MATERIALES')) then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023',
        detail = 'Cada fila debe tener "fecha", "usuario", "tipo_proceso", "marca_wms" no vacíos y "articulo" ROPA, SHOES o MATERIALES.';
    end if;
  else
    if exists (select 1 from jsonb_array_elements(p_filas) f where jsonb_typeof(f) <> 'object' or coalesce(f ->> 'pedido', '') = '') then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Cada fila debe ser un objeto con "pedido" no vacío.';
    end if;
  end if;
  begin
    if p_tabla = 'grupo_pedidos' then
      insert into public.ingesta_staging_grupo_pedidos (ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
        uni, uni_plan, uni_pick, uni_sep, uni_pend, seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira,
        tipo_pedido, codigo_tienda, cliente, canal, grupo_cliente)
      select p_id, r.tipo, r.pedido, r.nombre_pedido, r.grupo, r.sector,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0), coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0),
        r.seller, r.estado_pedido, r.fecha_creacion, r.ooll_asignado, r.es_retira,
        coalesce(r.tipo_pedido, 'STD'), coalesce(r.codigo_tienda, 'SIN TIENDA'), coalesce(r.cliente, 'SIN CLIENTE'), coalesce(r.canal, 'SIN CANAL'), r.grupo_cliente
      from jsonb_populate_recordset(null::public.ingesta_staging_grupo_pedidos, p_filas) r;
    elsif p_tabla = 'tiendas_destino' then
      insert into public.ingesta_staging_tiendas_destino (ingesta_id, tipo, tracking_pedido, pedido, nombre_pedido, tiendas_destino, sector,
        uni, uni_plan, uni_pick, uni_sep, uni_pend, seller, estado_pedido, fecha_creacion, ooll_asignado)
      select p_id, r.tipo, r.tracking_pedido, r.pedido, r.nombre_pedido, r.tiendas_destino, r.sector,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0), coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0),
        r.seller, r.estado_pedido, r.fecha_creacion, r.ooll_asignado
      from jsonb_populate_recordset(null::public.ingesta_staging_tiendas_destino, p_filas) r;
    elsif p_tabla = 'grupo_tienda_pedidos' then
      insert into public.ingesta_staging_grupo_tienda_pedidos (ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
        uni, uni_plan, uni_pick, uni_sep, uni_pend, seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira, tienda,
        tipo_pedido, cliente, canal, grupo_cliente, tiendas_pedido)
      select p_id, r.tipo, r.pedido, r.nombre_pedido, r.grupo, r.sector,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0), coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0),
        r.seller, r.estado_pedido, r.fecha_creacion, r.ooll_asignado, r.es_retira, r.tienda,
        coalesce(r.tipo_pedido, 'STD'), coalesce(r.cliente, 'SIN CLIENTE'), coalesce(r.canal, 'SIN CANAL'), r.grupo_cliente, coalesce(r.tiendas_pedido, 0)
      from jsonb_populate_recordset(null::public.ingesta_staging_grupo_tienda_pedidos, p_filas) r;
    elsif p_tabla = 'pedidos_ecom' then
      insert into public.ingesta_staging_pedidos_ecom (ingesta_id, tipo, canal, tracking_pedido, pedido, nombre_pedido, piso, sector, sectores,
        uni, uni_plan, uni_pick, uni_sep, uni_pend, uni_nc, seller, estado_pedido, cancelado, sd, tienda_destino, fecha_creacion,
        tracking_paquete, estado_paquete, ooll_asignado, patente_dist, sucursal, canal_ooll)
      select p_id, r.tipo, r.canal, r.tracking_pedido, r.pedido, r.nombre_pedido, r.piso, r.sector, r.sectores,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0), coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0), coalesce(r.uni_nc, 0),
        r.seller, r.estado_pedido, r.cancelado, r.sd, r.tienda_destino, r.fecha_creacion,
        r.tracking_paquete, r.estado_paquete, r.ooll_asignado, r.patente_dist, r.sucursal, coalesce(r.canal_ooll, 'INTRALOG')
      from jsonb_populate_recordset(null::public.ingesta_staging_pedidos_ecom, p_filas) r;
    elsif p_tabla = 'productividad_cd' then
      if exists (select 1 from jsonb_populate_recordset(null::public.ingesta_staging_productividad_cd, p_filas) r
                 where r.fecha < v_desde or r.fecha > v_hasta) then
        raise exception 'DATOS_INVALIDOS' using errcode = '22023',
          detail = format('Hay filas con fecha fuera del rango %s..%s.', v_desde, v_hasta);
      end if;
      insert into public.ingesta_staging_productividad_cd (ingesta_id, fecha, usuario, marca_wms, tipo_proceso, articulo, unidades)
      select p_id, r.fecha, btrim(r.usuario), btrim(r.marca_wms), btrim(r.tipo_proceso), r.articulo, coalesce(r.unidades, 0)
      from jsonb_populate_recordset(null::public.ingesta_staging_productividad_cd, p_filas) r;
    else
      if exists (select 1 from jsonb_populate_recordset(null::public.ingesta_staging_productividad, p_filas) r
                 where r.fecha < v_desde or r.fecha > v_hasta) then
        raise exception 'DATOS_INVALIDOS' using errcode = '22023',
          detail = format('Hay filas con fecha fuera del rango %s..%s.', v_desde, v_hasta);
      end if;
      insert into public.ingesta_staging_productividad (ingesta_id, fecha, usuario, tipo_proceso, cantidad, marca_wms)
      select p_id, r.fecha, r.usuario, r.tipo_proceso, coalesce(r.cantidad, 0), r.marca_wms
      from jsonb_populate_recordset(null::public.ingesta_staging_productividad, p_filas) r;
    end if;
    get diagnostics v_n = row_count;
  exception
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
      or numeric_value_out_of_range or not_null_violation or check_violation then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Fila con tipo inválido: ' || sqlerrm;
  end;
  return v_n;
end;
$function$;

/* ---------------- Confirmar (agrega productividad) ---------------- */

create or replace function public.ingesta_confirmar(p_id uuid, p_esperadas jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid()); v_modulo text; v_desde date; v_hasta date; v_variante text; v_sin_seller uuid; v_sin_marca uuid;
  v_filas jsonb; v_sellers text[]; v_tabla text; v_real bigint; v_esp text; v_cargados text;
begin
  select e.modulo into v_modulo from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = v_uid and e.estado = 'en_curso';
  if v_modulo is null then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya o ya no está en curso.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:' || v_modulo));
  select e.rango_desde, e.rango_hasta, e.variante into v_desde, v_hasta, v_variante from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = v_uid and e.estado = 'en_curso' for update;
  if not found then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución ya no está en curso.';
  end if;
  if p_esperadas is null or jsonb_typeof(p_esperadas) <> 'object' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_esperadas debe ser un objeto JSON {tabla: filas}.';
  end if;
  select m.id into v_sin_seller from public.marcas m where m.tipo = 'sin_seller' limit 1;
  if v_sin_seller is null then
    raise exception 'ERROR_INTERNO' using errcode = 'P0001', detail = 'No existe la marca de tipo sin_seller.';
  end if;
  if v_modulo in ('produccion', 'productividad') then
    select m.id into v_sin_marca from public.marcas m where m.tipo = 'sin_marca' limit 1;
    if v_sin_marca is null then
      raise exception 'ERROR_INTERNO' using errcode = 'P0001', detail = 'No existe la marca de tipo sin_marca.';
    end if;
    if v_desde is null or v_hasta is null then
      raise exception 'ERROR_INTERNO' using errcode = 'P0001', detail = format('La ejecución de %s no tiene rango.', v_modulo);
    end if;
  end if;
  if v_modulo = 'noecom' then
    v_filas := jsonb_build_object(
      'grupo_pedidos', (select count(*) from public.ingesta_staging_grupo_pedidos s where s.ingesta_id = p_id),
      'tiendas_destino', (select count(*) from public.ingesta_staging_tiendas_destino s where s.ingesta_id = p_id),
      'grupo_tienda_pedidos', (select count(*) from public.ingesta_staging_grupo_tienda_pedidos s where s.ingesta_id = p_id));
  elsif v_modulo = 'ecom' then
    v_filas := jsonb_build_object('pedidos_ecom', (select count(*) from public.ingesta_staging_pedidos_ecom s where s.ingesta_id = p_id));
  elsif v_modulo = 'produccion' then
    v_filas := jsonb_build_object('productividad', (select count(*) from public.ingesta_staging_productividad s where s.ingesta_id = p_id));
  else
    v_filas := jsonb_build_object('productividad_cd', (select count(*) from public.ingesta_staging_productividad_cd s where s.ingesta_id = p_id));
  end if;
  for v_tabla, v_real in select k.key, k.value::bigint from jsonb_each_text(v_filas) k loop
    -- Productividad del CD admite 0 filas (días sin actividad, p. ej. domingos): igual quedan "fotografiados".
    if v_real = 0 and v_modulo <> 'productividad' then
      raise exception 'SIN_DATOS' using errcode = 'P0001', detail = format('%s: 0 filas en staging.', v_tabla);
    end if;
    v_esp := p_esperadas ->> v_tabla;
    if v_esp is null or v_esp !~ '^[0-9]{1,18}$' or v_esp::bigint <> v_real then
      raise exception 'CONTEO_DISTINTO' using errcode = 'P0001',
        detail = format('%s: esperadas %s, en staging %s.', v_tabla, coalesce(v_esp, 'null'), v_real);
    end if;
  end loop;
  if v_modulo = 'noecom' then
    select coalesce(array_agg(x.seller order by x.seller), '{}'::text[]) into v_sellers
    from (
      select btrim(s.seller) as seller from public.ingesta_staging_grupo_pedidos s where s.ingesta_id = p_id and nullif(btrim(s.seller), '') is not null
      union
      select btrim(s.seller) from public.ingesta_staging_tiendas_destino s where s.ingesta_id = p_id and nullif(btrim(s.seller), '') is not null
      union
      select btrim(s.seller) from public.ingesta_staging_grupo_tienda_pedidos s where s.ingesta_id = p_id and nullif(btrim(s.seller), '') is not null
    ) x
    where not exists (select 1 from public.marcas m where m.nombre_wms = x.seller);

    delete from public.grupo_pedidos where v_desde is null or fecha_creacion >= v_desde or fecha_creacion is null;
    insert into public.grupo_pedidos (marca_id, ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
      uni, uni_plan, uni_pick, uni_sep, uni_pend, seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira,
      tipo_pedido, codigo_tienda, cliente, canal, grupo_cliente)
    select coalesce(m.id, v_sin_seller), p_id, s.tipo, s.pedido, s.nombre_pedido, s.grupo, s.sector,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend, s.seller, s.estado_pedido, s.fecha_creacion, s.ooll_asignado, s.es_retira,
      s.tipo_pedido, s.codigo_tienda, s.cliente, s.canal, s.grupo_cliente
    from public.ingesta_staging_grupo_pedidos s left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.tiendas_destino where v_desde is null or fecha_creacion >= v_desde or fecha_creacion is null;
    insert into public.tiendas_destino (marca_id, ingesta_id, tipo, tracking_pedido, pedido, nombre_pedido, tiendas_destino, sector,
      uni, uni_plan, uni_pick, uni_sep, uni_pend, seller, estado_pedido, fecha_creacion, ooll_asignado)
    select coalesce(m.id, v_sin_seller), p_id, s.tipo, s.tracking_pedido, s.pedido, s.nombre_pedido, s.tiendas_destino, s.sector,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend, s.seller, s.estado_pedido, s.fecha_creacion, s.ooll_asignado
    from public.ingesta_staging_tiendas_destino s left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.grupo_tienda_pedidos where v_desde is null or fecha_creacion >= v_desde or fecha_creacion is null;
    insert into public.grupo_tienda_pedidos (marca_id, ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
      uni, uni_plan, uni_pick, uni_sep, uni_pend, seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira, tienda,
      tipo_pedido, cliente, canal, grupo_cliente, tiendas_pedido)
    select coalesce(m.id, v_sin_seller), p_id, s.tipo, s.pedido, s.nombre_pedido, s.grupo, s.sector,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend, s.seller, s.estado_pedido, s.fecha_creacion, s.ooll_asignado, s.es_retira, s.tienda,
      s.tipo_pedido, s.cliente, s.canal, s.grupo_cliente, s.tiendas_pedido
    from public.ingesta_staging_grupo_tienda_pedidos s left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.ingesta_staging_grupo_pedidos where ingesta_id = p_id;
    delete from public.ingesta_staging_tiendas_destino where ingesta_id = p_id;
    delete from public.ingesta_staging_grupo_tienda_pedidos where ingesta_id = p_id;
  elsif v_modulo = 'ecom' then
    select coalesce(array_agg(x.seller order by x.seller), '{}'::text[]) into v_sellers
    from (select distinct btrim(s.seller) as seller from public.ingesta_staging_pedidos_ecom s
          where s.ingesta_id = p_id and nullif(btrim(s.seller), '') is not null) x
    where not exists (select 1 from public.marcas m where m.nombre_wms = x.seller);

    delete from public.pedidos_ecom where v_desde is null or fecha_creacion >= v_desde or fecha_creacion is null;
    insert into public.pedidos_ecom (marca_id, ingesta_id, tipo, canal, tracking_pedido, pedido, nombre_pedido, piso, sector, sectores,
      uni, uni_plan, uni_pick, uni_sep, uni_pend, uni_nc, seller, estado_pedido, cancelado, sd, tienda_destino, fecha_creacion,
      tracking_paquete, estado_paquete, ooll_asignado, patente_dist, sucursal, canal_ooll)
    select coalesce(m.id, v_sin_seller), p_id, s.tipo, s.canal, s.tracking_pedido, s.pedido, s.nombre_pedido, s.piso, s.sector, s.sectores,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend, s.uni_nc, s.seller, s.estado_pedido, s.cancelado, s.sd, s.tienda_destino, s.fecha_creacion,
      s.tracking_paquete, s.estado_paquete, s.ooll_asignado, s.patente_dist, s.sucursal, s.canal_ooll
    from public.ingesta_staging_pedidos_ecom s left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.ingesta_staging_pedidos_ecom where ingesta_id = p_id;
  elsif v_modulo = 'produccion' then
    select coalesce(array_agg(x.marca order by x.marca), '{}'::text[]) into v_sellers
    from (select distinct btrim(s.marca_wms) as marca from public.ingesta_staging_productividad s
          where s.ingesta_id = p_id and nullif(btrim(s.marca_wms), '') is not null and btrim(s.marca_wms) <> '__SIN_MARCA__') x
    where not exists (select 1 from public.marcas m where m.nombre_wms = x.marca);

    delete from public.productividad p where p.fecha between v_desde and v_hasta;
    insert into public.productividad (marca_id, ingesta_id, fecha, usuario, tipo_proceso, cantidad, marca_wms)
    select case when btrim(s.marca_wms) = '__SIN_MARCA__' then v_sin_marca else coalesce(m.id, v_sin_seller) end,
      p_id, s.fecha, s.usuario, s.tipo_proceso, s.cantidad, s.marca_wms
    from public.ingesta_staging_productividad s left join public.marcas m on m.nombre_wms = nullif(btrim(s.marca_wms), '')
    where s.ingesta_id = p_id;

    delete from public.ingesta_staging_productividad where ingesta_id = p_id;
  else
    -- Productividad del CD.
    select coalesce(array_agg(x.marca order by x.marca), '{}'::text[]) into v_sellers
    from (select distinct s.marca_wms as marca from public.ingesta_staging_productividad_cd s
          where s.ingesta_id = p_id and s.marca_wms <> '__SIN_MARCA__') x
    where not exists (select 1 from public.marcas m where m.nombre_wms = x.marca);

    if v_variante = 'excel' then
      -- El Excel reemplaza solo lo que trae: marca + fecha + artículo.
      delete from public.productividad_cd p
      using (select distinct s.fecha, s.marca_wms, s.articulo from public.ingesta_staging_productividad_cd s where s.ingesta_id = p_id) k
      where p.fecha = k.fecha and p.marca_wms = k.marca_wms and p.articulo = k.articulo;
    else
      -- Foto del día siguiente: un día ya cargado no se pisa desde el WMS.
      select string_agg(to_char(d.fecha, 'DD/MM/YYYY'), ', ' order by d.fecha) into v_cargados
      from public.productividad_dias d where d.fecha between v_desde and v_hasta;
      if v_cargados is not null then
        raise exception 'YA_CARGADO' using errcode = 'P0001', detail = 'Estos días ya están cargados y no se vuelven a leer: ' || v_cargados;
      end if;
    end if;

    insert into public.productividad_cd (fecha, usuario, marca_id, marca_wms, tipo_proceso, articulo, unidades, origen, ingesta_id)
    select s.fecha, s.usuario,
      case when s.marca_wms = '__SIN_MARCA__' then v_sin_marca else coalesce(m.id, v_sin_seller) end,
      s.marca_wms, s.tipo_proceso, s.articulo, s.unidades, coalesce(v_variante, 'wms'), p_id
    from public.ingesta_staging_productividad_cd s left join public.marcas m on m.nombre_wms = s.marca_wms
    where s.ingesta_id = p_id;

    -- Días fotografiados: todo el rango (también los días sin actividad).
    insert into public.productividad_dias (fecha, origen, ingesta_id)
    select g::date, coalesce(v_variante, 'wms'), p_id from generate_series(v_desde, v_hasta, interval '1 day') g
    on conflict (fecha) do update
      set origen = case when public.productividad_dias.origen = excluded.origen then excluded.origen else 'mixto' end,
          ingesta_id = excluded.ingesta_id, cargado_en = now();

    delete from public.ingesta_staging_productividad_cd where ingesta_id = p_id;
  end if;
  update public.ingesta_ejecuciones e
  set estado = 'ok', paso = null, finalizada_en = clock_timestamp(), filas = v_filas, sellers_desconocidos = v_sellers
  where e.id = p_id;
end;
$function$;

/* ---------------- Lectura ---------------- */

-- Estado de días para "Actualizar": pendientes = huecos desde el primer día cargado (o los
-- últimos 7 días cerrados si no hay ninguno) hasta ayer AR; segundos por día medidos.
create or replace function public.productividad_estado_dias()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_ayer date := (now() at time zone 'America/Argentina/Buenos_Aires')::date - 1;
  v_primer date; v_ultimo date; v_n integer; v_pend date[]; v_seg numeric;
begin
  if not exists (select 1 from public.marcas_del_modulo('productividad')) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere algún permiso de productividad.';
  end if;
  select min(d.fecha), max(d.fecha), count(*) into v_primer, v_ultimo, v_n from public.productividad_dias d;
  select coalesce(array_agg(g::date order by g), '{}'::date[]) into v_pend
  from generate_series(coalesce(v_primer, v_ayer - 6), v_ayer, interval '1 day') g
  where not exists (select 1 from public.productividad_dias d where d.fecha = g::date);
  select sum(extract(epoch from (e.finalizada_en - e.iniciada_en))) / nullif(sum((e.rango_hasta - e.rango_desde) + 1), 0)
  into v_seg
  from (select * from public.ingesta_ejecuciones e
        where e.modulo = 'productividad' and e.variante = 'wms' and e.estado = 'ok' and e.finalizada_en is not null
        order by e.iniciada_en desc limit 10) e;
  return jsonb_build_object(
    'primer_dia', v_primer, 'ultimo_dia', v_ultimo, 'dias_cargados', coalesce(v_n, 0),
    'pendientes', to_jsonb(v_pend), 'segundos_por_dia', round(coalesce(v_seg, 45), 1));
end;
$function$;
revoke all on function public.productividad_estado_dias() from public, anon;
grant execute on function public.productividad_estado_dias() to authenticated;

-- Cobertura por marca × mes (RLS de productividad_cd: solo marcas del usuario).
create or replace function public.productividad_cobertura(p_marcas uuid[] default null)
returns table (marca_id uuid, mes text, jornadas integer, procesos integer, dias integer, unidades bigint, origen text)
language sql
stable
security invoker
set search_path to ''
as $function$
  select p.marca_id, to_char(p.fecha, 'YYYY-MM') as mes,
    count(distinct (p.usuario, p.fecha))::integer as jornadas,
    count(distinct p.tipo_proceso)::integer as procesos,
    count(distinct p.fecha)::integer as dias,
    sum(p.unidades)::bigint as unidades,
    case when count(distinct p.origen) > 1 then 'mixto' else min(p.origen) end as origen
  from public.productividad_cd p
  where p_marcas is null or p.marca_id = any (p_marcas)
  group by p.marca_id, to_char(p.fecha, 'YYYY-MM')
  order by 2, 1;
$function$;
revoke all on function public.productividad_cobertura(uuid[]) from public, anon;
grant execute on function public.productividad_cobertura(uuid[]) to authenticated;
