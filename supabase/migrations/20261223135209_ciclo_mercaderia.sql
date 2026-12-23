-- =============================================================================
-- Ciclo del pedido: separa producto de insumos (vidriera, materiales de empaque, packaging y promoción).
-- Insumos = más de la mitad de las unidades del pedido × tienda son de esos grupos (GRUPOS_EXCLUIDOS de
-- src/lib/reglas/noecom.ts). La calcula la app al actualizar; null = todavía no se leyó.
-- =============================================================================

alter table public.ciclo_pedidos add column mercaderia text check (mercaderia in ('producto', 'insumos'));

-- Los pedidos ya cargados se completan con la foto de Status No Ecom.
update public.ciclo_pedidos p set mercaderia = case when g.insumos * 2 > g.unidades then 'insumos' else 'producto' end
from (
  select t.tipo, t.seller, t.pedido, t.tienda, sum(t.uni) as unidades,
         coalesce(sum(t.uni) filter (where upper(btrim(t.grupo)) in ('VIDRIERA', 'MATERIALES EMPAQUE', 'PACKAGING', 'PROMOCION')), 0) as insumos
  from public.grupo_tienda_pedidos t group by t.tipo, t.seller, t.pedido, t.tienda
) g
where g.tipo = p.tipo and g.seller is not distinct from p.seller and g.pedido = p.pedido and g.tienda = p.tienda;

-- Igual que antes + mercaderia (si una lectura no la trae, se conserva la guardada).
create or replace function public.ciclo_guardar(p_id uuid, p_tabla text, p_filas jsonb)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_sin_seller uuid;
begin
  perform public.ciclo_ejecucion(p_id);
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 10000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_filas debe ser un array JSON de hasta 10000 filas.';
  end if;

  if p_tabla = 'pedidos' then
    select m.id into v_sin_seller from public.marcas m where m.tipo = 'sin_seller' limit 1;
    insert into public.ciclo_pedidos as t (tracking, pedido_id, marca_id, seller, pedido, nombre, tipo, tienda, cliente, grupo_cliente, mercaderia,
      estado, unidades, planificadas, pickeadas, separadas, creado_en, ingesta_id)
    select distinct on (r.tracking) r.tracking, r.pedido_id, coalesce(m.id, v_sin_seller), r.seller, r.pedido, r.nombre, r.tipo, r.tienda, r.cliente, r.grupo_cliente, r.mercaderia,
      r.estado, r.unidades, r.planificadas, r.pickeadas, r.separadas, r.creado_en, p_id
    from jsonb_to_recordset(p_filas) as r(tracking text, pedido_id bigint, seller text, pedido text, nombre text, tipo text, tienda text,
      cliente text, grupo_cliente text, mercaderia text, estado text, unidades integer, planificadas integer, pickeadas integer, separadas integer, creado_en timestamptz)
    left join public.marcas m on m.nombre_wms = r.seller
    order by r.tracking, r.pedido_id desc
    on conflict (tracking) do update set
      pedido_id = excluded.pedido_id, marca_id = excluded.marca_id, seller = excluded.seller, nombre = excluded.nombre,
      tienda = excluded.tienda, cliente = excluded.cliente, grupo_cliente = excluded.grupo_cliente,
      mercaderia = coalesce(excluded.mercaderia, t.mercaderia), estado = excluded.estado,
      unidades = excluded.unidades, planificadas = excluded.planificadas, pickeadas = excluded.pickeadas, separadas = excluded.separadas,
      ingesta_id = excluded.ingesta_id;

  elsif p_tabla = 'estados' then
    update public.ciclo_pedidos t set
      creado_por = r.creado_por,
      planificado_en = r.planificado_en, planificado_por = r.planificado_por,
      primer_pick_en = r.primer_pick_en, primer_pick_por = r.primer_pick_por,
      ultima_sep_en = r.ultima_sep_en, ultima_sep_por = r.ultima_sep_por,
      terminado_en = r.terminado_en, terminado_por = r.terminado_por,
      firma_leida = t.firma
    from jsonb_to_recordset(p_filas) as r(tracking text, creado_por text, planificado_en timestamptz, planificado_por text,
      primer_pick_en timestamptz, primer_pick_por text, ultima_sep_en timestamptz, ultima_sep_por text, terminado_en timestamptz, terminado_por text)
    where t.tracking = r.tracking;

  elsif p_tabla = 'olas' then
    insert into public.ciclo_olas (tracking, nombre, fecha, usuario, requeridas, pickeadas, pendientes, ingesta_id)
    select r.tracking, r.nombre, r.fecha, r.usuario, r.requeridas, r.pickeadas, r.pendientes, p_id
    from jsonb_to_recordset(p_filas) as r(tracking text, nombre text, fecha date, usuario text,
      requeridas integer, pickeadas integer, pendientes integer)
    on conflict (tracking, nombre) do update set
      fecha = excluded.fecha, usuario = excluded.usuario, requeridas = excluded.requeridas,
      pickeadas = excluded.pickeadas, pendientes = excluded.pendientes, ingesta_id = excluded.ingesta_id;

  elsif p_tabla = 'guias' then
    insert into public.ciclo_guias as t (cab_id, numero, tipo, estado, creada_en, usuario, transporte, cajas, unidades,
      carga_camion_vista_en, cot_ok_vista_en, ingesta_id)
    select distinct on (r.cab_id) r.cab_id, r.numero, r.tipo, r.estado, r.creada_en, r.usuario, r.transporte, r.cajas, r.unidades,
      case when r.estado = 'DP_CARGA_CAMION' then now() end, case when r.estado = 'DP_COT_OK' then now() end, p_id
    from jsonb_to_recordset(p_filas) as r(cab_id bigint, numero bigint, tipo text, estado text, creada_en timestamptz, usuario text,
      transporte text, cajas integer, unidades integer)
    order by r.cab_id
    on conflict (cab_id) do update set
      numero = excluded.numero, tipo = excluded.tipo, estado = excluded.estado, creada_en = excluded.creada_en, usuario = excluded.usuario,
      transporte = excluded.transporte, cajas = excluded.cajas, unidades = excluded.unidades,
      carga_camion_vista_en = coalesce(t.carga_camion_vista_en, excluded.carga_camion_vista_en),
      cot_ok_vista_en = coalesce(t.cot_ok_vista_en, excluded.cot_ok_vista_en), ingesta_id = excluded.ingesta_id;

  elsif p_tabla = 'guia_cajas' then
    -- p_filas = [{ cab_id, cajas: [{ numero, remito }] }]: la lista completa de cada guía.
    update public.ciclo_cajas c set cab_id = null
    from jsonb_array_elements(p_filas) g
    where c.cab_id = (g ->> 'cab_id')::bigint
      and not exists (select 1 from jsonb_array_elements(g -> 'cajas') x where x ->> 'numero' = c.numero);
    insert into public.ciclo_cajas as c (numero, cab_id, remito)
    select distinct on (x ->> 'numero') x ->> 'numero', (g ->> 'cab_id')::bigint, x ->> 'remito'
    from jsonb_array_elements(p_filas) g cross join lateral jsonb_array_elements(g -> 'cajas') x
    order by x ->> 'numero', (g ->> 'cab_id')::bigint desc
    -- Otro remito = contenedor reutilizado: su contenido se vuelve a leer.
    on conflict (numero) do update set cab_id = excluded.cab_id, remito = coalesce(excluded.remito, c.remito), vista_en = now(),
      leida = c.leida and coalesce(excluded.remito, c.remito) is not distinct from c.remito;
    update public.ciclo_guias t set firma_leida = t.firma
    from jsonb_array_elements(p_filas) g where t.cab_id = (g ->> 'cab_id')::bigint;

  elsif p_tabla = 'pre_despacho' then
    -- p_filas = foto completa del Pre despacho (cajas con remito y sin guía). Las que salieron se apagan solo si no
    -- quedan guías por leer: si no, una caja que pasó a una guía todavía no leída desaparecería de las dos etapas.
    update public.ciclo_cajas c set en_pre = false
    where c.en_pre and not exists (select 1 from public.ciclo_guias g where g.firma_leida is distinct from g.firma) and not exists (select 1 from jsonb_array_elements(p_filas) x where x ->> 'numero' = c.numero);
    insert into public.ciclo_cajas as c (numero, remito, creada_en, en_pre)
    select distinct on (r.numero) r.numero, r.remito, r.creada_en, true
    from jsonb_to_recordset(p_filas) as r(numero text, remito text, creada_en timestamptz)
    order by r.numero
    on conflict (numero) do update set remito = excluded.remito, creada_en = excluded.creada_en, en_pre = true, vista_en = now(),
      cab_id = case when c.remito is not distinct from excluded.remito then c.cab_id end,
      leida = c.leida and c.remito is not distinct from excluded.remito;

  elsif p_tabla = 'contenido' then
    -- p_filas = [{ caja, pedidos: [{ tracking, unidades }] }]
    delete from public.ciclo_caja_pedidos cp using jsonb_array_elements(p_filas) b where cp.caja = b ->> 'caja';
    insert into public.ciclo_caja_pedidos (caja, tracking, unidades)
    select b ->> 'caja', x ->> 'tracking', sum((x ->> 'unidades')::integer)::integer
    from jsonb_array_elements(p_filas) b cross join lateral jsonb_array_elements(b -> 'pedidos') x
    group by 1, 2;
    update public.ciclo_cajas c set leida = true from jsonb_array_elements(p_filas) b where c.numero = b ->> 'caja';

  else
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Tabla inválida: %s.', coalesce(p_tabla, 'null'));
  end if;
end;
$function$;

-- Igual que antes + 'mercaderia'.
create or replace function public.ciclo_lista(p_dias integer, p_marcas uuid[] default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_marcas uuid[]; v_pedidos jsonb; v_desde timestamptz;
begin
  if not public.tiene_permiso_alguna('ciclo.ver') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ciclo.ver.';
  end if;
  if p_dias is null or p_dias not between 1 and 120 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_dias debe estar entre 1 y 120.';
  end if;
  select coalesce(array_agg(m.id), '{}') into v_marcas from public.marcas m
  where public.tiene_permiso('ciclo.ver', m.id) and (p_marcas is null or m.id = any (p_marcas));
  v_desde := ((now() at time zone 'America/Argentina/Buenos_Aires')::date - (p_dias - 1))::timestamp at time zone 'America/Argentina/Buenos_Aires';

  with ped as (
    select * from public.ciclo_pedidos p where p.creado_en >= v_desde and p.marca_id = any (v_marcas)
  ), caj as (
    select cp.tracking,
           coalesce(sum(cp.unidades) filter (where c.cab_id is not null), 0) as en_guia,
           coalesce(sum(cp.unidades) filter (where c.cab_id is null and c.en_pre), 0) as en_pre,
           jsonb_agg(c.numero order by c.numero) filter (where c.cab_id is not null or c.en_pre) as cajas,
           jsonb_agg(distinct g.numero) filter (where g.numero is not null) as guias,
           max(g.creada_en) as despachado_en,
           (array_agg(g.estado order by g.creada_en desc) filter (where g.cab_id is not null))[1] as estado_guia
    from ped join public.ciclo_caja_pedidos cp on cp.tracking = ped.tracking
    join public.ciclo_cajas c on c.numero = cp.caja
    left join public.ciclo_guias g on g.cab_id = c.cab_id
    group by cp.tracking
  ), ola as (
    -- Las olas de más de 14 días ya no se releen: su pendiente quedó viejo y no cuenta.
    select o.tracking, coalesce(sum(o.pendientes) filter (where o.fecha >= current_date - 14), 0) as pendientes, jsonb_agg(o.nombre order by o.fecha, o.nombre) as olas
    from ped join public.ciclo_olas o on o.tracking = ped.tracking
    group by o.tracking
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'tracking', p.tracking, 'pedido', p.pedido, 'nombre', p.nombre, 'tipo', p.tipo, 'marca', m.nombre, 'tienda', p.tienda,
      'cliente', p.cliente, 'grupoCliente', p.grupo_cliente, 'mercaderia', p.mercaderia, 'estadoWms', p.estado, 'unidades', p.unidades, 'planificadas', p.planificadas,
      'pickeadas', p.pickeadas, 'separadas', p.separadas, 'pendientesOla', coalesce(o.pendientes, 0),
      'enPreDespacho', coalesce(x.en_pre, 0), 'enGuia', coalesce(x.en_guia, 0), 'ingresoEn', p.creado_en, 'planificadoEn', p.planificado_en,
      'primerPickEn', p.primer_pick_en, 'ultimaSeparacionEn', p.ultima_sep_en, 'despachadoEn', x.despachado_en, 'estadoGuia', x.estado_guia,
      'guias', coalesce(x.guias, '[]'::jsonb), 'olas', coalesce(o.olas, '[]'::jsonb), 'cajas', coalesce(x.cajas, '[]'::jsonb)
    ) order by p.creado_en desc, p.tracking), '[]'::jsonb)
  into v_pedidos
  from ped p join public.marcas m on m.id = p.marca_id left join caj x on x.tracking = p.tracking left join ola o on o.tracking = p.tracking;

  return jsonb_build_object(
    'cajasPendientes', (select count(*) from public.ciclo_cajas c where not c.leida and (c.en_pre or c.cab_id is not null))
                     + (select coalesce(sum(g.cajas), 0) from public.ciclo_guias g where g.firma_leida is null),
    'pedidosPendientes', (select count(*) from public.ciclo_pedidos p where p.marca_id = any (v_marcas) and p.firma_leida is distinct from p.firma),
    'pedidos', v_pedidos);
end;
$function$;
