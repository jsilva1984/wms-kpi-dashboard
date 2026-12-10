-- =============================================================================
-- Actualizar desde WMS por rango (Última semana / 14 días / Último mes).
--   * ingesta_iniciar_dias(p_modulo, p_dias): igual que ingesta_iniciar (permiso, bloqueo,
--     mínimo entre lecturas) y, si p_dias < 30, guarda rango_desde = hoy AR − (p_dias − 1)
--     y rango_hasta = hoy AR.
--   * ingesta_confirmar: en noecom/ecom, con rango, reemplaza solo los pedidos con
--     fecha_creacion >= rango_desde o sin fecha; sin rango (30 días), reemplazo total como antes.
--     Producción no cambia.
-- =============================================================================

create or replace function public.ingesta_iniciar_dias(p_modulo text, p_dias integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid;
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  if p_dias is null or p_dias not in (7, 14, 30) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'p_dias debe ser 7, 14 o 30.';
  end if;
  v_id := public.ingesta_iniciar(p_modulo);
  if p_dias < 30 then
    update public.ingesta_ejecuciones e
    set rango_desde = v_hoy - (p_dias - 1), rango_hasta = v_hoy
    where e.id = v_id;
  end if;
  return v_id;
end;
$$;

comment on function public.ingesta_iniciar_dias(text, integer) is
  'Inicia una lectura de noecom/ecom de los últimos p_dias (7, 14 o 30). Con 7/14 el reemplazo es parcial (desde rango_desde).';

revoke execute on function public.ingesta_iniciar_dias(text, integer) from public, anon;
grant execute on function public.ingesta_iniciar_dias(text, integer) to authenticated;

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

    delete from public.grupo_pedidos
    where v_desde is null or fecha_creacion >= v_desde or fecha_creacion is null;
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

    delete from public.tiendas_destino
    where v_desde is null or fecha_creacion >= v_desde or fecha_creacion is null;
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

    delete from public.grupo_tienda_pedidos
    where v_desde is null or fecha_creacion >= v_desde or fecha_creacion is null;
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

    delete from public.pedidos_ecom
    where v_desde is null or fecha_creacion >= v_desde or fecha_creacion is null;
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

revoke execute on function public.ingesta_confirmar(uuid, jsonb) from public, anon;
grant execute on function public.ingesta_confirmar(uuid, jsonb) to authenticated;
