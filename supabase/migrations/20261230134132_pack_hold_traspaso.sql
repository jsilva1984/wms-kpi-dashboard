-- =============================================================================
-- Pack and Hold › Traspaso del Panel. Contrato: src/schemas/pack-hold/traspaso.ts
-- Solo administradores y en una sola transacción. Se puede repetir hasta que alguien cargue algo en el tablero. No toca el WMS.
-- =============================================================================

-- p = {layout, guias, posiciones, planes, eventos}. Devuelve cuánto quedó de cada cosa, para comparar con el archivo.
create or replace function public.pack_hold_traspaso(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_clave text;
begin
  if not public.es_admin() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Solo un administrador puede hacer el traspaso.';
  end if;
  foreach v_clave in array array['layout', 'guias', 'posiciones', 'planes', 'eventos'] loop
    if jsonb_typeof(p -> v_clave) is distinct from 'array' then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Falta la lista de %s.', v_clave);
    end if;
  end loop;

  -- La config serializa con las lecturas del WMS y con otro traspaso; el resto frena un escaneo a mitad de camino.
  perform 1 from public.pack_hold_config c where c.id = 1 for update;
  lock table public.pack_hold_planes, public.pack_hold_guias, public.pack_hold_posiciones, public.pack_hold_eventos
    in share row exclusive mode;
  if exists (select 1 from public.pack_hold_planes pl where pl.panel_id is null)
    or exists (select 1 from public.pack_hold_posiciones x where x.registrada_por is not null)
    or exists (select 1 from public.pack_hold_eventos e where e.panel_id is null
      and e.tipo in ('registrar_posicion', 'liberar_posicion', 'crear_plan', 'cancelar_plan', 'recoger_posicion') and e.ok) then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'Ya hay posiciones o planes cargados en el tablero.';
  end if;

  delete from public.pack_hold_planes pl where pl.panel_id is not null;
  delete from public.pack_hold_posiciones x where x.registrada_por is null;
  delete from public.pack_hold_eventos e where e.panel_id is not null;

  perform public.pack_hold_layout_importar(p -> 'layout');

  -- Una guía que el tablero ya leyó conserva los datos del WMS y toma el estado del Panel: retirada sigue en DP_INICIADO.
  -- Pendiente en el Panel y ya despachada acá: vuelve a pendiente con su posición, y la próxima lectura la cierra y la libera.
  insert into public.pack_hold_guias as g (cab_id, numero, cliente, cliente_codigo, creada_en, cajas, unidades, detalle_cajas, estado,
    importada_en, actualizada_en)
  select r.cab_id, r.numero, r.cliente, r.cliente_codigo, r.creada_en, r.cajas, r.unidades, r.cajas, r.estado, r.importada_en, r.actualizada_en
  from jsonb_to_recordset(p -> 'guias') as r(cab_id bigint, numero bigint, cliente text, cliente_codigo text, creada_en timestamptz,
    cajas integer, unidades integer, estado text, importada_en timestamptz, actualizada_en timestamptz)
  on conflict (cab_id) do update set estado = excluded.estado, actualizada_en = now()
  where g.estado <> excluded.estado and excluded.estado <> 'despachada';

  insert into public.pack_hold_contenedores (contenedor, cab_id, unidades, remito)
  select public.pack_hold_normalizar(k.v ->> 0), r.cab_id, (k.v ->> 1)::integer, k.v ->> 2
  from jsonb_to_recordset(p -> 'guias') as r(cab_id bigint, contenedores jsonb)
  cross join lateral jsonb_array_elements(r.contenedores) as k(v)
  on conflict (contenedor) do nothing;                                 -- el que ya leyó el tablero es más nuevo

  insert into public.pack_hold_posiciones (posicion, cab_id, contenedor, registrada_en, registrada_por_nombre)
  select public.pack_hold_normalizar(r.posicion), r.cab_id, r.contenedor, r.registrada_en, r.registrada_por
  from jsonb_to_recordset(p -> 'posiciones') as r(posicion text, cab_id bigint, contenedor text, registrada_en timestamptz, registrada_por text);

  insert into public.pack_hold_planes (panel_id, codigo, cliente_codigo, cliente, estado, creado_por_nombre, creado_en, cerrado_en)
  select r.panel_id, r.codigo, r.cliente_codigo, r.cliente, r.estado, r.creado_por, r.creado_en, r.cerrado_en
  from jsonb_to_recordset(p -> 'planes') as r(panel_id bigint, codigo text, cliente_codigo text, cliente text, estado text,
    creado_por text, creado_en timestamptz, cerrado_en timestamptz)
  order by r.panel_id;
  insert into public.pack_hold_plan_guias (plan_id, cab_id)
  select pl.id, k.cab::bigint
  from jsonb_to_recordset(p -> 'planes') as r(panel_id bigint, guias jsonb)
  join public.pack_hold_planes pl on pl.panel_id = r.panel_id
  cross join lateral jsonb_array_elements_text(r.guias) as k(cab);
  insert into public.pack_hold_plan_posiciones (plan_id, posicion, cab_id, orden, ok, ok_en, ok_por_nombre, contenedor)
  select pl.id, public.pack_hold_normalizar(x.posicion), x.cab_id, x.orden, x.ok, x.ok_en, x.ok_por, x.contenedor
  from jsonb_to_recordset(p -> 'planes') as r(panel_id bigint, posiciones jsonb)
  join public.pack_hold_planes pl on pl.panel_id = r.panel_id
  cross join lateral jsonb_to_recordset(r.posiciones) as x(posicion text, cab_id bigint, orden integer, ok boolean, ok_en timestamptz,
    ok_por text, contenedor text);

  insert into public.pack_hold_eventos (panel_id, tipo, ok, mensaje, contenedor, guia, posicion, plan, usuario_nombre, en)
  select r.panel_id, r.tipo, r.ok, r.mensaje, r.contenedor, r.guia, r.posicion, r.plan, r.usuario, r.en
  from jsonb_to_recordset(p -> 'eventos') as r(panel_id bigint, tipo text, ok boolean, mensaje text, contenedor text, guia bigint,
    posicion text, plan text, usuario text, en timestamptz)
  order by r.panel_id;

  return jsonb_build_object(
    'layout', (select count(*) from public.pack_hold_layout l),
    'guias', (select count(*) from public.pack_hold_guias g
      where g.cab_id in (select (e.v ->> 'cab_id')::bigint from jsonb_array_elements(p -> 'guias') as e(v))),
    'contenedores', (select count(*) from jsonb_array_elements(p -> 'guias') as e(v)
      cross join lateral jsonb_array_elements(e.v -> 'contenedores') as k(v)
      join public.pack_hold_contenedores c on c.contenedor = public.pack_hold_normalizar(k.v ->> 0)),
    'posiciones', (select count(*) from public.pack_hold_posiciones x),
    'planes', (select count(*) from public.pack_hold_planes pl),
    'posicionesDePlanes', (select count(*) from public.pack_hold_plan_posiciones pp),
    'eventos', (select count(*) from public.pack_hold_eventos e where e.panel_id is not null)
  );
end;
$function$;
revoke all on function public.pack_hold_traspaso(jsonb) from public, anon;
grant execute on function public.pack_hold_traspaso(jsonb) to authenticated;
