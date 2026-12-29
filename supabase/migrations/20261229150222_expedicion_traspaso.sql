-- =============================================================================
-- Expedición › Traspaso del Panel (una sola vez). Contrato: src/schemas/expedicion/traspaso.ts
-- Solo administradores. Se puede repetir hasta cerrarlo: 'iniciar' borra lo importado antes. No toca el WMS.
-- =============================================================================

create table public.expedicion_traspaso (
  id           smallint primary key default 1 check (id = 1),
  iniciado_en  timestamptz,
  cerrado_en   timestamptz,                                    -- desde acá no se importa más
  cerrado_por  text
);
insert into public.expedicion_traspaso (id) values (1);
ALTER TABLE public.expedicion_traspaso ENABLE ROW LEVEL SECURITY;
create policy expedicion_traspaso_select on public.expedicion_traspaso
  for select to authenticated using ((select public.es_admin()));
revoke all on public.expedicion_traspaso from anon, authenticated;
grant select on public.expedicion_traspaso to authenticated;

-- Interna: administrador, traspaso abierto y nada cargado a mano en el tablero (una carga nueva se perdería al repetir).
create or replace function public.expedicion_traspaso_tomar()
returns void language plpgsql security definer set search_path to '' as $function$
declare v_traspaso public.expedicion_traspaso%rowtype;
begin
  if not public.es_admin() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Solo un administrador puede hacer el traspaso.';
  end if;
  select * into v_traspaso from public.expedicion_traspaso t where t.id = 1 for update;
  if v_traspaso.cerrado_en is not null then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'El traspaso ya se cerró.';
  end if;
  if exists (select 1 from public.expedicion_interlocales i where i.panel_id is null)
    or exists (select 1 from public.expedicion_hojas_ruta h where h.id > 100000)
    or exists (select 1 from public.expedicion_controles c where c.panel_id is null) then
    raise exception 'CONFLICTO' using errcode = 'P0001',
      detail = 'Ya hay interlocales, hojas de ruta o controles cargados en el tablero.';
  end if;
end;
$function$;
revoke all on function public.expedicion_traspaso_tomar() from public, anon, authenticated;

create or replace function public.expedicion_traspaso_iniciar()
returns void language plpgsql security definer set search_path to '' as $function$
begin
  perform public.expedicion_traspaso_tomar();
  delete from public.expedicion_controles c where c.panel_id is not null;
  update public.expedicion_guias g set hoja_id = null where g.hoja_id is not null;
  update public.expedicion_interlocales i set hoja_id = null where i.hoja_id is not null;
  delete from public.expedicion_hojas_ruta h where h.id <= 100000;
  delete from public.expedicion_interlocales i where i.panel_id is not null;
  update public.expedicion_traspaso t set iniciado_en = now() where t.id = 1;
end;
$function$;
revoke all on function public.expedicion_traspaso_iniciar() from public, anon;
grant execute on function public.expedicion_traspaso_iniciar() to authenticated;

-- Importa una tanda. Orden: hojas, interlocales, guias, items, controles.
create or replace function public.expedicion_traspaso_importar(p_tipo text, p_filas jsonb)
returns integer language plpgsql security definer set search_path to '' as $function$
begin
  perform public.expedicion_traspaso_tomar();
  if jsonb_typeof(p_filas) is distinct from 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Las filas tienen que venir en una lista.';
  end if;

  if p_tipo = 'hojas' then
    insert into public.expedicion_hojas_ruta (id, fecha, local_codigo, local_nombre, transporte, patente, chofer, estado,
      creado_por_nombre, creado_en, impresa_en, impresa_por_nombre, veces_impresa, anulada_en, anulada_por_nombre, actualizado_en)
    select r.id, r.fecha, r.local_codigo, r.local_nombre, r.transporte, r.patente, r.chofer, r.estado, r.creado_por, r.creado_en,
      r.impresa_en, r.impresa_por, case when r.impresa_en is null then 0 else 1 end, r.anulada_en, r.anulada_por,
      greatest(r.creado_en, r.impresa_en, r.anulada_en)
    from jsonb_to_recordset(p_filas) as r(id bigint, fecha date, local_codigo text, local_nombre text, transporte text,
      patente text, chofer text, estado text, creado_por text, creado_en timestamptz, impresa_en timestamptz, impresa_por text,
      anulada_en timestamptz, anulada_por text);

  elsif p_tipo = 'interlocales' then
    insert into public.expedicion_interlocales (panel_id, movimiento, remito, automatico, tipo, fecha, marca, origen_codigo,
      origen_nombre, destino_codigo, destino_nombre, observaciones, bultos, estado, creado_por_nombre, creado_en, actualizado_en, datos_panel)
    select r.panel_id, r.movimiento, r.remito, r.automatico, r.tipo, r.fecha, r.marca, r.origen_codigo, r.origen_nombre,
      r.destino_codigo, r.destino_nombre, r.observaciones, r.bultos, r.estado, r.creado_por, r.creado_en, r.actualizado_en,
      nullif(r.datos_panel, 'null'::jsonb)
    from jsonb_to_recordset(p_filas) as r(panel_id bigint, movimiento text, remito text, automatico boolean, tipo text, fecha date,
      marca text, origen_codigo text, origen_nombre text, destino_codigo text, destino_nombre text, observaciones text,
      bultos integer, estado text, creado_por text, creado_en timestamptz, actualizado_en timestamptz, datos_panel jsonb);
    insert into public.expedicion_interlocales_etiquetas (codigo, interlocal_id, orden)
    select e.codigo, i.id, e.orden::integer
    from jsonb_to_recordset(p_filas) as r(panel_id bigint, etiquetas jsonb)
    join public.expedicion_interlocales i on i.panel_id = r.panel_id
    cross join lateral jsonb_array_elements_text(r.etiquetas) with ordinality as e(codigo, orden);

  elsif p_tipo = 'guias' then
    -- Una guía que el tablero ya leyó del WMS conserva esos datos y solo recibe la impresión que le falte.
    insert into public.expedicion_guias as g (cab_id, numero, tipo, cliente, cliente_codigo, transporte, estado, cajas, unidades,
      creada_en, activa, bultos_insumos, bultos_producto, packing_cajas, impresa_en, impresa_por, a_mano, veces)
    select r.cab_id, r.numero, r.tipo, r.cliente, r.cliente_codigo, r.transporte, r.estado, r.cajas, r.unidades, r.creada_en,
      r.activa, r.bultos_insumos, r.bultos_producto, r.packing_cajas, r.impresa_en, r.impresa_por, r.a_mano, r.veces
    from jsonb_to_recordset(p_filas) as r(cab_id bigint, numero integer, tipo text, cliente text, cliente_codigo text,
      transporte text, estado text, cajas integer, unidades integer, creada_en timestamptz, activa boolean, bultos_insumos integer,
      bultos_producto integer, packing_cajas integer, impresa_en timestamptz, impresa_por text, a_mano boolean, veces integer)
    on conflict (cab_id) do update set impresa_en = excluded.impresa_en, impresa_por = excluded.impresa_por,
      a_mano = excluded.a_mano, veces = excluded.veces
    where g.impresa_en is null;
    insert into public.expedicion_guias_eventos (cab_id, tipo, resultado, mensaje, usuario_email, en)
    select r.cab_id, e.tipo, e.resultado, e.mensaje, e.usuario, e.en
    from jsonb_to_recordset(p_filas) as r(cab_id bigint, eventos jsonb)
    cross join lateral jsonb_to_recordset(r.eventos) as e(tipo text, resultado text, mensaje text, usuario text, en timestamptz)
    where not exists (select 1 from public.expedicion_guias_eventos x
      where x.cab_id = r.cab_id and x.en = e.en and x.resultado = e.resultado);

  elsif p_tipo = 'items' then
    insert into public.expedicion_hojas_ruta_items (hoja_id, orden, interlocal_id, cab_id)
    select r.hoja_id, r.orden, i.id, r.cab_id
    from jsonb_to_recordset(p_filas) as r(hoja_id bigint, orden integer, interlocal bigint, cab_id bigint)
    left join public.expedicion_interlocales i on i.panel_id = r.interlocal;
    update public.expedicion_interlocales i set hoja_id = r.hoja_id
    from jsonb_to_recordset(p_filas) as r(hoja_id bigint, interlocal bigint)
    join public.expedicion_hojas_ruta h on h.id = r.hoja_id and h.estado <> 'anulada'
    where i.panel_id = r.interlocal;
    update public.expedicion_guias g set hoja_id = r.hoja_id
    from jsonb_to_recordset(p_filas) as r(hoja_id bigint, cab_id bigint)
    join public.expedicion_hojas_ruta h on h.id = r.hoja_id and h.estado <> 'anulada'
    where g.cab_id = r.cab_id;

  elsif p_tipo = 'controles' then
    -- Cerrados: con la versión de su hoja, para que no se controlen dos veces. Sin terminar: null.
    insert into public.expedicion_controles (panel_id, hoja_id, hoja_version, hoja_fecha, local_codigo, local_nombre,
      iniciado_por_nombre, iniciado_en, finalizado_en, finalizado_por_nombre, resultado)
    select r.panel_id, h.id, case when r.finalizado_en is null then null else h.version end, h.fecha, h.local_codigo, h.local_nombre,
      r.iniciado_por, r.iniciado_en, r.finalizado_en, case when r.finalizado_en is null then null else r.iniciado_por end, r.resultado
    from jsonb_to_recordset(p_filas) as r(panel_id bigint, hoja_id bigint, iniciado_por text, iniciado_en timestamptz,
      finalizado_en timestamptz, resultado text)
    left join public.expedicion_hojas_ruta h on h.id = r.hoja_id;
    insert into public.expedicion_controles_bultos (control_id, codigo, orden, tipo, referencia, leido_en, leido_por_nombre)
    select c.id, b.codigo, b.orden, b.tipo, b.referencia, b.leido_en, case when b.leido_en is null then null else c.iniciado_por_nombre end
    from jsonb_to_recordset(p_filas) as r(panel_id bigint, bultos jsonb)
    join public.expedicion_controles c on c.panel_id = r.panel_id
    cross join lateral jsonb_to_recordset(r.bultos) as b(codigo text, orden integer, tipo text, referencia text, leido_en timestamptz);
    insert into public.expedicion_controles_lecturas (control_id, lectura_id, codigo, resultado, leido_en, leido_por_nombre)
    select c.id, l.id, l.codigo, l.resultado, l.leido_en, c.iniciado_por_nombre
    from jsonb_to_recordset(p_filas) as r(panel_id bigint, lecturas jsonb)
    join public.expedicion_controles c on c.panel_id = r.panel_id
    cross join lateral jsonb_to_recordset(r.lecturas) as l(id uuid, codigo text, resultado text, leido_en timestamptz);

  else
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Tipo de datos desconocido.';
  end if;
  return jsonb_array_length(p_filas);
end;
$function$;
revoke all on function public.expedicion_traspaso_importar(text, jsonb) from public, anon;
grant execute on function public.expedicion_traspaso_importar(text, jsonb) to authenticated;

-- Cuánto hay importado, para comparar con el Panel.
create or replace function public.expedicion_traspaso_estado()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if not public.es_admin() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Solo un administrador puede ver el traspaso.';
  end if;
  return (select jsonb_build_object('iniciadoEn', t.iniciado_en, 'cerradoEn', t.cerrado_en, 'cerradoPor', t.cerrado_por, 'cantidades', jsonb_build_object(
    'interlocales', (select count(*) from public.expedicion_interlocales i where i.panel_id is not null),
    'pendientes', (select count(*) from public.expedicion_interlocales i where i.panel_id is not null and i.estado = 'pendiente'),
    'etiquetas', (select count(*) from public.expedicion_interlocales_etiquetas e join public.expedicion_interlocales i on i.id = e.interlocal_id where i.panel_id is not null),
    'hojas', (select count(*) from public.expedicion_hojas_ruta h),
    'envios', (select count(*) from public.expedicion_hojas_ruta_items x),
    'guiasEnHoja', (select count(*) from public.expedicion_guias g where g.hoja_id is not null),
    'controles', (select count(*) from public.expedicion_controles c where c.panel_id is not null),
    'bultos', (select count(*) from public.expedicion_controles_bultos b join public.expedicion_controles c on c.id = b.control_id where c.panel_id is not null),
    'lecturas', (select count(*) from public.expedicion_controles_lecturas l join public.expedicion_controles c on c.id = l.control_id where c.panel_id is not null)
  )) from public.expedicion_traspaso t where t.id = 1);
end;
$function$;
revoke all on function public.expedicion_traspaso_estado() from public, anon;
grant execute on function public.expedicion_traspaso_estado() to authenticated;

-- Deja la numeración donde terminó el Panel y cierra el traspaso.
create or replace function public.expedicion_traspaso_cerrar(p_movimiento bigint)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_hoja bigint;
begin
  perform public.expedicion_traspaso_tomar();
  select max(h.id) into v_hoja from public.expedicion_hojas_ruta h;
  if v_hoja is null then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'Todavía no se importó nada.';
  end if;
  if p_movimiento is null or p_movimiento < 1 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta el último número de movimiento del Panel.';
  end if;
  perform setval(pg_get_serial_sequence('public.expedicion_hojas_ruta', 'id'), v_hoja, true);
  update public.expedicion_interlocales_contador c set ultimo_numero = greatest(c.ultimo_numero, p_movimiento) where c.id = 1;
  update public.expedicion_traspaso t set cerrado_en = now(), cerrado_por = public.planificar_email((select auth.uid())) where t.id = 1;
end;
$function$;
revoke all on function public.expedicion_traspaso_cerrar(bigint) from public, anon;
grant execute on function public.expedicion_traspaso_cerrar(bigint) to authenticated;
