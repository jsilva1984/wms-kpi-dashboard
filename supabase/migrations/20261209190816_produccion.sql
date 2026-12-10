-- =============================================================================
-- Aplicada: 20261209190816_produccion.
--
-- Contratos: src/schemas/produccion/produccion.ts, src/schemas/ingesta/ingesta.ts
--            (módulo "produccion", tabla "productividad").
--
-- Modelo:
--   * public.productividad (VIGENTE): 1 fila = (fecha, usuario, tipo_proceso, marca).
--     NO se reemplaza completa: cada ingesta OK borra e inserta SOLO las fechas de su
--     rango (ingesta_ejecuciones.rango_desde .. rango_hasta).
--     marca_id: marca_wms = '__SIN_MARCA__' -> marca tipo sin_marca;
--               si no, marcas.nombre_wms = btrim(marca_wms); desconocidas -> sin_seller.
--     RLS: solo lectura, filtrada por public.marcas_del_modulo('produccion').
--   * public.ingesta_staging_productividad: RLS sin políticas, sin grants a la app.
--   * public.ingesta_ejecuciones: modulo admite 'produccion'; nuevas columnas
--     rango_desde / rango_hasta (null para noecom/ecom).
--
-- RPCs (security definer, search_path '', execute solo authenticated):
--   ingesta_iniciar_produccion(p_desde date, p_hasta date) returns uuid      [NUEVA]
--       SIN_PERMISO (42501), DATOS_INVALIDOS (22023), EN_CURSO (P0001, detail = id).
--       Sin MUY_PRONTO (se importan varios rangos seguidos).
--   ingesta_cargar_lote(uuid, text, jsonb) returns integer                  [REDEFINIDA]
--       + tabla 'productividad' (solo módulo produccion). EJECUCION_INVALIDA, DATOS_INVALIDOS.
--   ingesta_confirmar(uuid, jsonb) returns void                             [REDEFINIDA]
--       + módulo produccion. EJECUCION_INVALIDA, DATOS_INVALIDOS, SIN_DATOS,
--       CONTEO_DISTINTO, ERROR_INTERNO.
--   ingesta_fallar(uuid, text) returns void                                 [REDEFINIDA]
--       + borra ingesta_staging_productividad.
--   ingesta_iniciar(text): SIN CAMBIOS (sigue aceptando solo noecom|ecom). Su
--       vencimiento solo afecta ejecuciones noecom/ecom, que nunca tienen filas en
--       ingesta_staging_productividad (cargar_lote lo impide), así que no hace falta
--       redefinirla para limpiar esa staging.
--
-- Lectura (language sql, stable, SECURITY INVOKER -> RLS del llamador):
--   produccion_resumen(p_marcas uuid[], p_desde date, p_hasta date)
--       -> (fecha date, tipo_proceso text, cantidad bigint, usuarios_unicos bigint)
--          order: fecha desc, tipo_proceso
--   produccion_fechas(p_marcas uuid[]) -> jsonb ["YYYY-MM-DD", ...] asc ('[]' si no hay)
--
-- Requisitos: 20261209122019_tenancy.sql, 20261209134721_ingesta.sql,
--             20261209160810_maestros_derivados.sql (versión base de cargar_lote/confirmar).
-- Script re-ejecutable (idempotente donde es razonable).
-- =============================================================================


-- =============================================================================
-- 1. public.productividad (VIGENTE)
-- =============================================================================
create table if not exists public.productividad (
  id            uuid primary key default gen_random_uuid(),
  marca_id      uuid not null references public.marcas (id) on delete restrict,
  ingesta_id    uuid not null,
  fecha         date not null,
  usuario       text not null,
  tipo_proceso  text not null,
  cantidad      integer not null default 0,
  marca_wms     text,
  created_at    timestamptz not null default now()
);

create index if not exists productividad_marca_fecha_idx
  on public.productividad (marca_id, fecha);
create index if not exists productividad_fecha_idx
  on public.productividad (fecha);

comment on table public.productividad is
  'Vigente Producción: 1 fila = (fecha, usuario, tipo_proceso, marca). Cada ingesta OK reemplaza '
  'solo las fechas de su rango (ingesta_ejecuciones.rango_desde..rango_hasta).';
comment on column public.productividad.marca_id is
  '__SIN_MARCA__ -> marca sin_marca; si no, marcas.nombre_wms = btrim(marca_wms); desconocidas -> SIN SELLER.';
comment on column public.productividad.ingesta_id is 'ingesta_ejecuciones.id que cargó la fila.';
comment on column public.productividad.usuario is 'Nombre + apellido del WMS en mayúsculas ("SIN USUARIO" si vacío).';
comment on column public.productividad.tipo_proceso is 'Tipo crudo del WMS (el mapeo a REMANENTES etc. se hace al leer).';
comment on column public.productividad.marca_wms is 'Marca del WMS tal cual; __SIN_MARCA__ = remanente calculado (total - suma de marcas).';

alter table public.productividad enable row level security;

drop policy if exists "productividad_select_marca" on public.productividad;
create policy "productividad_select_marca"
  on public.productividad
  for select
  to authenticated
  using (marca_id in (select public.marcas_del_modulo('produccion')));
-- Sin políticas de escritura: solo ingesta_confirmar (security definer) escribe.

revoke all on public.productividad from anon, authenticated;
grant select on public.productividad to authenticated;
grant all on public.productividad to service_role;


-- =============================================================================
-- 2. public.ingesta_staging_productividad (solo accesible vía RPC)
-- =============================================================================
create table if not exists public.ingesta_staging_productividad (
  id            uuid primary key default gen_random_uuid(),
  ingesta_id    uuid not null,
  fecha         date not null,
  usuario       text not null,
  tipo_proceso  text not null,
  cantidad      integer not null default 0,
  marca_wms     text,
  created_at    timestamptz not null default now()
);

create index if not exists ingesta_staging_productividad_ingesta_idx
  on public.ingesta_staging_productividad (ingesta_id);

comment on table public.ingesta_staging_productividad is
  'Staging de productividad por ejecución. Sin acceso directo de la app (solo RPC ingesta_*).';

alter table public.ingesta_staging_productividad enable row level security;
-- Sin políticas a propósito.

revoke all on public.ingesta_staging_productividad from anon, authenticated;
grant all on public.ingesta_staging_productividad to service_role;


-- =============================================================================
-- 3. public.ingesta_ejecuciones: módulo 'produccion' + rango
-- =============================================================================
-- El CHECK inline original (modulo in ('noecom','ecom')) recibe el nombre por
-- defecto de PostgreSQL: ingesta_ejecuciones_modulo_check.
alter table public.ingesta_ejecuciones
  drop constraint if exists ingesta_ejecuciones_modulo_check;
alter table public.ingesta_ejecuciones
  add constraint ingesta_ejecuciones_modulo_check
  check (modulo in ('noecom', 'ecom', 'produccion'));

alter table public.ingesta_ejecuciones
  add column if not exists rango_desde date,
  add column if not exists rango_hasta date;

-- Ambas o ninguna, y desde <= hasta.
alter table public.ingesta_ejecuciones
  drop constraint if exists ingesta_ejecuciones_rango_chk;
alter table public.ingesta_ejecuciones
  add constraint ingesta_ejecuciones_rango_chk
  check (
    (rango_desde is null) = (rango_hasta is null)
    and (rango_desde is null or rango_desde <= rango_hasta)
  );

comment on column public.ingesta_ejecuciones.modulo is 'noecom | ecom | produccion.';
comment on column public.ingesta_ejecuciones.rango_desde is 'Solo produccion: primera fecha del rango reemplazado (null en noecom/ecom).';
comment on column public.ingesta_ejecuciones.rango_hasta is 'Solo produccion: última fecha del rango reemplazado (null en noecom/ecom).';


-- =============================================================================
-- 4. RPC ingesta_iniciar_produccion(p_desde, p_hasta) -> uuid   [NUEVA]
-- =============================================================================
create or replace function public.ingesta_iniciar_produccion(p_desde date, p_hasta date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_email     text;
  v_vencidas  uuid[];
  v_en_curso  uuid;
  v_id        uuid;
begin
  if v_uid is null or not (
    public.es_admin()
    or exists (
      select 1
      from public.usuario_marca_permiso ump
      join public.marcas m on m.id = ump.marca_id and m.activa
      where ump.user_id = v_uid
        and ump.permiso in ('produccion.actualizar', 'produccion.importar')
    )
  ) then
    raise exception 'SIN_PERMISO'
      using errcode = '42501',
            detail  = 'Requiere produccion.actualizar o produccion.importar en alguna marca.';
  end if;

  if p_desde is null or p_hasta is null then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'p_desde y p_hasta son obligatorios.';
  end if;

  if p_desde > p_hasta then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'La fecha desde no puede ser posterior a la fecha hasta.';
  end if;

  -- Máximo 7 días inclusive (DIAS_MAX_POR_IMPORTACION).
  if (p_hasta - p_desde) + 1 > 7 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023',
            detail  = format('Máximo 7 días por importación (llegaron %s).', (p_hasta - p_desde) + 1);
  end if;

  -- current_date es UTC en Supabase: +1 da margen para "hoy" en AR.
  if p_hasta > current_date + 1 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'La fecha hasta no puede ser futura.';
  end if;

  perform pg_advisory_xact_lock(hashtext('ingesta:produccion'));

  -- Ejecuciones colgadas (> 10 min) -> error, y se limpia su staging.
  with vencidas as (
    update public.ingesta_ejecuciones e
    set estado        = 'error',
        error         = 'La lectura anterior no terminó (tiempo agotado).',
        paso          = null,
        finalizada_en = clock_timestamp()
    where e.modulo = 'produccion'
      and e.estado = 'en_curso'
      and e.iniciada_en < clock_timestamp() - interval '10 minutes'
    returning e.id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_vencidas from vencidas;

  if cardinality(v_vencidas) > 0 then
    delete from public.ingesta_staging_productividad where ingesta_id = any (v_vencidas);
  end if;

  select e.id into v_en_curso
  from public.ingesta_ejecuciones e
  where e.modulo = 'produccion'
    and e.estado = 'en_curso'
  limit 1;

  if v_en_curso is not null then
    raise exception 'EN_CURSO'
      using errcode = 'P0001', detail = v_en_curso::text;
  end if;

  select coalesce(u.email, p.email) into v_email
  from auth.users u
  left join public.perfiles p on p.user_id = u.id
  where u.id = v_uid;

  insert into public.ingesta_ejecuciones (
    modulo, estado, paso, iniciado_por, iniciado_por_email, rango_desde, rango_hasta
  )
  values ('produccion', 'en_curso', 'Iniciando…', v_uid, v_email, p_desde, p_hasta)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.ingesta_iniciar_produccion(date, date) is
  'Inicia una ingesta de Producción para el rango [p_desde, p_hasta] (máx 7 días, hasta <= hoy+1). '
  'Requiere produccion.actualizar o produccion.importar en alguna marca activa, o admin. Sin MUY_PRONTO. '
  'Errores: SIN_PERMISO, DATOS_INVALIDOS, EN_CURSO (detail=id).';


-- =============================================================================
-- 5. ingesta_cargar_lote (redefinida: + productividad)
-- =============================================================================
-- Base: 20261209160810_maestros_derivados.sql. Cambios:
--   * tabla 'productividad' válida solo para el módulo produccion;
--   * la validación de "pedido" no vacío aplica solo a las tablas de pedidos;
--   * productividad: fecha/usuario/tipo_proceso/marca_wms no vacíos y fecha dentro
--     del rango de la ejecución (si no, el reemplazo por rango dejaría duplicados).
create or replace function public.ingesta_cargar_lote(p_id uuid, p_tabla text, p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modulo text;
  v_desde  date;
  v_hasta  date;
  v_n      integer := 0;
begin
  select e.modulo, e.rango_desde, e.rango_hasta into v_modulo, v_desde, v_hasta
  from public.ingesta_ejecuciones e
  where e.id = p_id
    and e.iniciado_por = (select auth.uid())
    and e.estado = 'en_curso';

  if v_modulo is null then
    raise exception 'EJECUCION_INVALIDA'
      using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya o ya no está en curso.';
  end if;

  if p_tabla is null
     or not (
       (v_modulo = 'noecom' and p_tabla in ('grupo_pedidos', 'tiendas_destino', 'grupo_tienda_pedidos'))
       or (v_modulo = 'ecom' and p_tabla = 'pedidos_ecom')
       or (v_modulo = 'produccion' and p_tabla = 'productividad')
     ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023',
            detail  = format('La tabla %s no pertenece al módulo %s.', coalesce(p_tabla, 'null'), v_modulo);
  end if;

  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'p_filas debe ser un array JSON.';
  end if;

  if jsonb_array_length(p_filas) > 5000 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023',
            detail  = format('Máximo 5000 filas por lote (llegaron %s).', jsonb_array_length(p_filas));
  end if;

  if jsonb_array_length(p_filas) = 0 then
    return 0;
  end if;

  if p_tabla = 'productividad' then
    if v_desde is null or v_hasta is null then
      raise exception 'ERROR_INTERNO'
        using errcode = 'P0001', detail = 'La ejecución de produccion no tiene rango.';
    end if;

    if exists (
      select 1
      from jsonb_array_elements(p_filas) f
      where jsonb_typeof(f) <> 'object'
         or coalesce(btrim(f ->> 'fecha'), '') = ''
         or coalesce(btrim(f ->> 'usuario'), '') = ''
         or coalesce(btrim(f ->> 'tipo_proceso'), '') = ''
         or coalesce(btrim(f ->> 'marca_wms'), '') = ''
    ) then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023',
              detail  = 'Cada fila debe ser un objeto con "fecha", "usuario", "tipo_proceso" y "marca_wms" no vacíos.';
    end if;
  else
    if exists (
      select 1
      from jsonb_array_elements(p_filas) f
      where jsonb_typeof(f) <> 'object'
         or coalesce(f ->> 'pedido', '') = ''
    ) then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023', detail = 'Cada fila debe ser un objeto con "pedido" no vacío.';
    end if;
  end if;

  begin
    if p_tabla = 'grupo_pedidos' then
      insert into public.ingesta_staging_grupo_pedidos (
        ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
        uni, uni_plan, uni_pick, uni_sep, uni_pend,
        seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira,
        tipo_pedido, codigo_tienda, cliente, canal, grupo_cliente
      )
      select
        p_id, r.tipo, r.pedido, r.nombre_pedido, r.grupo, r.sector,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0),
        coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0),
        r.seller, r.estado_pedido, r.fecha_creacion, r.ooll_asignado, r.es_retira,
        coalesce(r.tipo_pedido, 'STD'), coalesce(r.codigo_tienda, 'SIN TIENDA'),
        coalesce(r.cliente, 'SIN CLIENTE'), coalesce(r.canal, 'SIN CANAL'), r.grupo_cliente
      from jsonb_populate_recordset(null::public.ingesta_staging_grupo_pedidos, p_filas) r;

    elsif p_tabla = 'tiendas_destino' then
      insert into public.ingesta_staging_tiendas_destino (
        ingesta_id, tipo, tracking_pedido, pedido, nombre_pedido, tiendas_destino, sector,
        uni, uni_plan, uni_pick, uni_sep, uni_pend,
        seller, estado_pedido, fecha_creacion, ooll_asignado
      )
      select
        p_id, r.tipo, r.tracking_pedido, r.pedido, r.nombre_pedido, r.tiendas_destino, r.sector,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0),
        coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0),
        r.seller, r.estado_pedido, r.fecha_creacion, r.ooll_asignado
      from jsonb_populate_recordset(null::public.ingesta_staging_tiendas_destino, p_filas) r;

    elsif p_tabla = 'grupo_tienda_pedidos' then
      insert into public.ingesta_staging_grupo_tienda_pedidos (
        ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
        uni, uni_plan, uni_pick, uni_sep, uni_pend,
        seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira, tienda,
        tipo_pedido, cliente, canal, grupo_cliente, tiendas_pedido
      )
      select
        p_id, r.tipo, r.pedido, r.nombre_pedido, r.grupo, r.sector,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0),
        coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0),
        r.seller, r.estado_pedido, r.fecha_creacion, r.ooll_asignado, r.es_retira, r.tienda,
        coalesce(r.tipo_pedido, 'STD'), coalesce(r.cliente, 'SIN CLIENTE'),
        coalesce(r.canal, 'SIN CANAL'), r.grupo_cliente, coalesce(r.tiendas_pedido, 0)
      from jsonb_populate_recordset(null::public.ingesta_staging_grupo_tienda_pedidos, p_filas) r;

    elsif p_tabla = 'pedidos_ecom' then
      insert into public.ingesta_staging_pedidos_ecom (
        ingesta_id, tipo, canal, tracking_pedido, pedido, nombre_pedido, piso, sector, sectores,
        uni, uni_plan, uni_pick, uni_sep, uni_pend, uni_nc,
        seller, estado_pedido, cancelado, sd, tienda_destino, fecha_creacion,
        tracking_paquete, estado_paquete, ooll_asignado, patente_dist, sucursal,
        canal_ooll
      )
      select
        p_id, r.tipo, r.canal, r.tracking_pedido, r.pedido, r.nombre_pedido, r.piso, r.sector, r.sectores,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0),
        coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0), coalesce(r.uni_nc, 0),
        r.seller, r.estado_pedido, r.cancelado, r.sd, r.tienda_destino, r.fecha_creacion,
        r.tracking_paquete, r.estado_paquete, r.ooll_asignado, r.patente_dist, r.sucursal,
        coalesce(r.canal_ooll, 'INTRALOG')
      from jsonb_populate_recordset(null::public.ingesta_staging_pedidos_ecom, p_filas) r;

    else -- productividad
      -- DATOS_INVALIDOS (22023 = invalid_parameter_value) no está en el handler: se propaga tal cual.
      if exists (
        select 1
        from jsonb_populate_recordset(null::public.ingesta_staging_productividad, p_filas) r
        where r.fecha < v_desde or r.fecha > v_hasta
      ) then
        raise exception 'DATOS_INVALIDOS'
          using errcode = '22023',
                detail  = format('Hay filas con fecha fuera del rango %s..%s.', v_desde, v_hasta);
      end if;

      insert into public.ingesta_staging_productividad (
        ingesta_id, fecha, usuario, tipo_proceso, cantidad, marca_wms
      )
      select
        p_id, r.fecha, r.usuario, r.tipo_proceso, coalesce(r.cantidad, 0), r.marca_wms
      from jsonb_populate_recordset(null::public.ingesta_staging_productividad, p_filas) r;
    end if;

    get diagnostics v_n = row_count;
  exception
    when invalid_text_representation
      or invalid_datetime_format
      or datetime_field_overflow
      or numeric_value_out_of_range
      or not_null_violation
      or check_violation then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023', detail = 'Fila con tipo inválido: ' || sqlerrm;
  end;

  return v_n;
end;
$$;

comment on function public.ingesta_cargar_lote(uuid, text, jsonb) is
  'Inserta un lote (array JSON, máx 5000) en la staging de la tabla indicada (incluye derivados F3 y '
  'productividad F6, con fecha dentro del rango de la ejecución); ingesta_id se fuerza a p_id. '
  'Devuelve filas insertadas. Errores: EJECUCION_INVALIDA, DATOS_INVALIDOS, ERROR_INTERNO.';


-- =============================================================================
-- 6. ingesta_confirmar (redefinida: + produccion)
-- =============================================================================
-- Base: 20261209160810_maestros_derivados.sql. noecom/ecom: sin cambios.
-- produccion: reemplaza SOLO las fechas del rango de la ejecución.
create or replace function public.ingesta_confirmar(p_id uuid, p_esperadas jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_modulo     text;
  v_desde      date;
  v_hasta      date;
  v_sin_seller uuid;
  v_sin_marca  uuid;
  v_filas      jsonb;
  v_sellers    text[];
  v_tabla      text;
  v_real       bigint;
  v_esp        text;
begin
  -- 1) Validación inicial (sin lock) para conocer el módulo.
  select e.modulo into v_modulo
  from public.ingesta_ejecuciones e
  where e.id = p_id
    and e.iniciado_por = v_uid
    and e.estado = 'en_curso';

  if v_modulo is null then
    raise exception 'EJECUCION_INVALIDA'
      using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya o ya no está en curso.';
  end if;

  perform pg_advisory_xact_lock(hashtext('ingesta:' || v_modulo));

  -- 2) Revalidación bajo lock (pudo vencer o confirmarse en paralelo).
  select e.rango_desde, e.rango_hasta into v_desde, v_hasta
  from public.ingesta_ejecuciones e
  where e.id = p_id
    and e.iniciado_por = v_uid
    and e.estado = 'en_curso'
  for update;

  if not found then
    raise exception 'EJECUCION_INVALIDA'
      using errcode = 'P0001', detail = 'La ejecución ya no está en curso.';
  end if;

  if p_esperadas is null or jsonb_typeof(p_esperadas) <> 'object' then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'p_esperadas debe ser un objeto JSON {tabla: filas}.';
  end if;

  select m.id into v_sin_seller
  from public.marcas m
  where m.tipo = 'sin_seller'
  limit 1;

  if v_sin_seller is null then
    raise exception 'ERROR_INTERNO'
      using errcode = 'P0001', detail = 'No existe la marca de tipo sin_seller.';
  end if;

  if v_modulo = 'produccion' then
    select m.id into v_sin_marca
    from public.marcas m
    where m.tipo = 'sin_marca'
    limit 1;

    if v_sin_marca is null then
      raise exception 'ERROR_INTERNO'
        using errcode = 'P0001', detail = 'No existe la marca de tipo sin_marca.';
    end if;

    if v_desde is null or v_hasta is null then
      raise exception 'ERROR_INTERNO'
        using errcode = 'P0001', detail = 'La ejecución de produccion no tiene rango.';
    end if;
  end if;

  -- 3) Conteos de staging por tabla del módulo.
  if v_modulo = 'noecom' then
    v_filas := jsonb_build_object(
      'grupo_pedidos',
        (select count(*) from public.ingesta_staging_grupo_pedidos s where s.ingesta_id = p_id),
      'tiendas_destino',
        (select count(*) from public.ingesta_staging_tiendas_destino s where s.ingesta_id = p_id),
      'grupo_tienda_pedidos',
        (select count(*) from public.ingesta_staging_grupo_tienda_pedidos s where s.ingesta_id = p_id)
    );
  elsif v_modulo = 'ecom' then
    v_filas := jsonb_build_object(
      'pedidos_ecom',
        (select count(*) from public.ingesta_staging_pedidos_ecom s where s.ingesta_id = p_id)
    );
  else -- produccion
    v_filas := jsonb_build_object(
      'productividad',
        (select count(*) from public.ingesta_staging_productividad s where s.ingesta_id = p_id)
    );
  end if;

  for v_tabla, v_real in
    select k.key, k.value::bigint from jsonb_each_text(v_filas) k
  loop
    if v_real = 0 then
      raise exception 'SIN_DATOS'
        using errcode = 'P0001', detail = format('%s: 0 filas en staging.', v_tabla);
    end if;

    v_esp := p_esperadas ->> v_tabla;
    if v_esp is null or v_esp !~ '^[0-9]{1,18}$' or v_esp::bigint <> v_real then
      raise exception 'CONTEO_DISTINTO'
        using errcode = 'P0001',
              detail  = format('%s: esperadas %s, en staging %s.', v_tabla, coalesce(v_esp, 'null'), v_real);
    end if;
  end loop;

  -- 4) Swap staging -> vigente (misma transacción).
  -- "where true": compatible con pg-safeupdate si estuviera activo.
  if v_modulo = 'noecom' then
    select coalesce(array_agg(x.seller order by x.seller), '{}'::text[]) into v_sellers
    from (
      select btrim(s.seller) as seller from public.ingesta_staging_grupo_pedidos s
      where s.ingesta_id = p_id and nullif(btrim(s.seller), '') is not null
      union
      select btrim(s.seller) from public.ingesta_staging_tiendas_destino s
      where s.ingesta_id = p_id and nullif(btrim(s.seller), '') is not null
      union
      select btrim(s.seller) from public.ingesta_staging_grupo_tienda_pedidos s
      where s.ingesta_id = p_id and nullif(btrim(s.seller), '') is not null
    ) x
    where not exists (select 1 from public.marcas m where m.nombre_wms = x.seller);

    delete from public.grupo_pedidos where true;
    insert into public.grupo_pedidos (
      marca_id, ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
      uni, uni_plan, uni_pick, uni_sep, uni_pend,
      seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira,
      tipo_pedido, codigo_tienda, cliente, canal, grupo_cliente
    )
    select
      coalesce(m.id, v_sin_seller), p_id, s.tipo, s.pedido, s.nombre_pedido, s.grupo, s.sector,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend,
      s.seller, s.estado_pedido, s.fecha_creacion, s.ooll_asignado, s.es_retira,
      s.tipo_pedido, s.codigo_tienda, s.cliente, s.canal, s.grupo_cliente
    from public.ingesta_staging_grupo_pedidos s
    left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.tiendas_destino where true;
    insert into public.tiendas_destino (
      marca_id, ingesta_id, tipo, tracking_pedido, pedido, nombre_pedido, tiendas_destino, sector,
      uni, uni_plan, uni_pick, uni_sep, uni_pend,
      seller, estado_pedido, fecha_creacion, ooll_asignado
    )
    select
      coalesce(m.id, v_sin_seller), p_id, s.tipo, s.tracking_pedido, s.pedido, s.nombre_pedido,
      s.tiendas_destino, s.sector,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend,
      s.seller, s.estado_pedido, s.fecha_creacion, s.ooll_asignado
    from public.ingesta_staging_tiendas_destino s
    left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.grupo_tienda_pedidos where true;
    insert into public.grupo_tienda_pedidos (
      marca_id, ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
      uni, uni_plan, uni_pick, uni_sep, uni_pend,
      seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira, tienda,
      tipo_pedido, cliente, canal, grupo_cliente, tiendas_pedido
    )
    select
      coalesce(m.id, v_sin_seller), p_id, s.tipo, s.pedido, s.nombre_pedido, s.grupo, s.sector,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend,
      s.seller, s.estado_pedido, s.fecha_creacion, s.ooll_asignado, s.es_retira, s.tienda,
      s.tipo_pedido, s.cliente, s.canal, s.grupo_cliente, s.tiendas_pedido
    from public.ingesta_staging_grupo_tienda_pedidos s
    left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.ingesta_staging_grupo_pedidos        where ingesta_id = p_id;
    delete from public.ingesta_staging_tiendas_destino      where ingesta_id = p_id;
    delete from public.ingesta_staging_grupo_tienda_pedidos where ingesta_id = p_id;

  elsif v_modulo = 'ecom' then
    select coalesce(array_agg(x.seller order by x.seller), '{}'::text[]) into v_sellers
    from (
      select distinct btrim(s.seller) as seller from public.ingesta_staging_pedidos_ecom s
      where s.ingesta_id = p_id and nullif(btrim(s.seller), '') is not null
    ) x
    where not exists (select 1 from public.marcas m where m.nombre_wms = x.seller);

    delete from public.pedidos_ecom where true;
    insert into public.pedidos_ecom (
      marca_id, ingesta_id, tipo, canal, tracking_pedido, pedido, nombre_pedido, piso, sector, sectores,
      uni, uni_plan, uni_pick, uni_sep, uni_pend, uni_nc,
      seller, estado_pedido, cancelado, sd, tienda_destino, fecha_creacion,
      tracking_paquete, estado_paquete, ooll_asignado, patente_dist, sucursal,
      canal_ooll
    )
    select
      coalesce(m.id, v_sin_seller), p_id, s.tipo, s.canal, s.tracking_pedido, s.pedido, s.nombre_pedido,
      s.piso, s.sector, s.sectores,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend, s.uni_nc,
      s.seller, s.estado_pedido, s.cancelado, s.sd, s.tienda_destino, s.fecha_creacion,
      s.tracking_paquete, s.estado_paquete, s.ooll_asignado, s.patente_dist, s.sucursal,
      s.canal_ooll
    from public.ingesta_staging_pedidos_ecom s
    left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.ingesta_staging_pedidos_ecom where ingesta_id = p_id;

  else -- produccion: reemplazo SOLO del rango de fechas de la ejecución
    select coalesce(array_agg(x.marca order by x.marca), '{}'::text[]) into v_sellers
    from (
      select distinct btrim(s.marca_wms) as marca from public.ingesta_staging_productividad s
      where s.ingesta_id = p_id
        and nullif(btrim(s.marca_wms), '') is not null
        and btrim(s.marca_wms) <> '__SIN_MARCA__'
    ) x
    where not exists (select 1 from public.marcas m where m.nombre_wms = x.marca);

    delete from public.productividad p
    where p.fecha between v_desde and v_hasta;

    insert into public.productividad (
      marca_id, ingesta_id, fecha, usuario, tipo_proceso, cantidad, marca_wms
    )
    select
      case
        when btrim(s.marca_wms) = '__SIN_MARCA__' then v_sin_marca
        else coalesce(m.id, v_sin_seller)
      end,
      p_id, s.fecha, s.usuario, s.tipo_proceso, s.cantidad, s.marca_wms
    from public.ingesta_staging_productividad s
    left join public.marcas m on m.nombre_wms = nullif(btrim(s.marca_wms), '')
    where s.ingesta_id = p_id;

    delete from public.ingesta_staging_productividad where ingesta_id = p_id;
  end if;

  -- 5) Cierre OK.
  update public.ingesta_ejecuciones e
  set estado               = 'ok',
      paso                 = null,
      finalizada_en        = clock_timestamp(),
      filas                = v_filas,
      sellers_desconocidos = v_sellers
  where e.id = p_id;
end;
$$;

comment on function public.ingesta_confirmar(uuid, jsonb) is
  'Valida conteos (staging vs esperadas) y reemplaza atómicamente las tablas vigentes del módulo '
  '(noecom/ecom: completas; produccion: solo las fechas del rango de la ejecución), resolviendo '
  'marca_id por nombre_wms (desconocidos -> SIN SELLER; __SIN_MARCA__ -> Sin marca). '
  'Errores: EJECUCION_INVALIDA, DATOS_INVALIDOS, SIN_DATOS, CONTEO_DISTINTO, ERROR_INTERNO.';


-- =============================================================================
-- 7. ingesta_fallar (redefinida: + staging productividad)
-- =============================================================================
create or replace function public.ingesta_fallar(p_id uuid, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ingesta_ejecuciones e
  set estado        = 'error',
      error         = left(coalesce(p_error, 'Error desconocido.'), 1000),
      paso          = null,
      finalizada_en = clock_timestamp()
  where e.id = p_id
    and e.iniciado_por = (select auth.uid())
    and e.estado = 'en_curso';

  if found then
    delete from public.ingesta_staging_grupo_pedidos        where ingesta_id = p_id;
    delete from public.ingesta_staging_tiendas_destino      where ingesta_id = p_id;
    delete from public.ingesta_staging_grupo_tienda_pedidos where ingesta_id = p_id;
    delete from public.ingesta_staging_pedidos_ecom         where ingesta_id = p_id;
    delete from public.ingesta_staging_productividad        where ingesta_id = p_id;
  end if;
end;
$$;

comment on function public.ingesta_fallar(uuid, text) is
  'Marca como error una ejecución en curso del usuario actual y borra su staging. Si no aplica, no hace nada.';


-- =============================================================================
-- 8. Lectura: produccion_resumen
-- =============================================================================
-- Mapeo de tipo: INGRESO -> excluido; DEVOLUCIONES y SEPARACION -> REMANENTES;
-- resto upper(btrim(tipo_proceso)). usuarios_unicos = distintos upper(btrim(usuario)),
-- sin vacíos, dentro de (fecha, tipo mapeado). Orden total (clave de agrupación).
create or replace function public.produccion_resumen(
  p_marcas  uuid[],
  p_desde   date,
  p_hasta   date
)
returns table (
  fecha            date,
  tipo_proceso     text,
  cantidad         bigint,
  usuarios_unicos  bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    x.fecha,
    x.tipo,
    coalesce(sum(x.cantidad), 0)::bigint,
    count(distinct x.usuario)::bigint
  from (
    select
      p.fecha,
      case upper(btrim(p.tipo_proceso))
        when 'INGRESO'      then null
        when 'DEVOLUCIONES' then 'REMANENTES'
        when 'SEPARACION'   then 'REMANENTES'
        else upper(btrim(p.tipo_proceso))
      end as tipo,
      p.cantidad,
      nullif(upper(btrim(p.usuario)), '') as usuario
    from public.productividad p
    where p.marca_id = any (p_marcas)
      and (p_desde is null or p.fecha >= p_desde)
      and (p_hasta is null or p.fecha <= p_hasta)
  ) x
  where x.tipo is not null
  group by x.fecha, x.tipo
  order by 1 desc, 2;
$$;

comment on function public.produccion_resumen(uuid[], date, date) is
  'F6 Resumen de Producción por (fecha, tipo mapeado) de las marcas: INGRESO excluido, '
  'DEVOLUCIONES/SEPARACION -> REMANENTES. Fechas opcionales. Security invoker (RLS del llamador). '
  'Orden: fecha desc, tipo_proceso.';


-- =============================================================================
-- 9. Lectura: produccion_fechas
-- =============================================================================
create or replace function public.produccion_fechas(p_marcas uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((
    select jsonb_agg(f.fecha order by f.fecha asc)
    from (
      select distinct p.fecha
      from public.productividad p
      where p.marca_id = any (p_marcas)
    ) f
  ), '[]'::jsonb);
$$;

comment on function public.produccion_fechas(uuid[]) is
  'F6 Fechas con datos de Producción de las marcas (todas, incluido INGRESO): jsonb array asc; '
  '''[]'' si no hay. Security invoker.';


-- =============================================================================
-- 10. Grants de ejecución
-- =============================================================================
revoke execute on function public.ingesta_iniciar_produccion(date, date)    from public, anon;
revoke execute on function public.ingesta_cargar_lote(uuid, text, jsonb)    from public, anon;
revoke execute on function public.ingesta_confirmar(uuid, jsonb)            from public, anon;
revoke execute on function public.ingesta_fallar(uuid, text)                from public, anon;
revoke execute on function public.produccion_resumen(uuid[], date, date)    from public, anon;
revoke execute on function public.produccion_fechas(uuid[])                 from public, anon;

grant execute on function public.ingesta_iniciar_produccion(date, date)    to authenticated;
grant execute on function public.ingesta_cargar_lote(uuid, text, jsonb)    to authenticated;
grant execute on function public.ingesta_confirmar(uuid, jsonb)            to authenticated;
grant execute on function public.ingesta_fallar(uuid, text)                to authenticated;
grant execute on function public.produccion_resumen(uuid[], date, date)    to authenticated;
grant execute on function public.produccion_fechas(uuid[])                 to authenticated;
