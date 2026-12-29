-- =============================================================================
-- Expedición › Control de Bultos e Histórico de Escaneos (doc §4.7). Contrato: src/schemas/expedicion/controlBultos.ts
-- Un control por versión de la hoja de ruta, con sus bultos esperados copiados. Se escribe solo por RPC. No toca el WMS.
-- =============================================================================

/* ---------------- Permisos (el módulo 'expedicion' ya existe) ---------------- */

insert into public.permisos (clave, modulo, descripcion) values
  ('expedicion.control_bultos',      'expedicion', 'Expedición · Control de bultos: escanear desde el celular'),
  ('expedicion.historico_escaneos',  'expedicion', 'Expedición · Histórico de escaneos: ver y exportar')
on conflict (clave) do nothing;

/* ---------------- Códigos de las cajas de cada guía ---------------- */

-- Del packing list. Valen mientras cajas_codigos_de = cajas; si no, hay que volver a leerlo.
alter table public.expedicion_guias
  add column cajas_codigos    text[],
  add column cajas_codigos_de integer check (cajas_codigos_de >= 0);

/* ---------------- Tablas ---------------- */

create table public.expedicion_controles (
  id                     bigint generated always as identity primary key,
  panel_id               bigint unique,                        -- id en el Panel: importar sin duplicar
  hoja_id                bigint not null references public.expedicion_hojas_ruta (id) on delete restrict,
  hoja_version           integer,                              -- null = importado del Panel
  hoja_fecha             date not null,                        -- foto de la hoja: el histórico no depende de sus cambios
  local_codigo           text not null,
  local_nombre           text,
  avisos                 text[] not null default '{}',
  iniciado_por           uuid references auth.users (id) on delete set null,
  iniciado_por_nombre    text,
  iniciado_en            timestamptz not null default now(),
  finalizado_en          timestamptz,
  finalizado_por_nombre  text,
  resultado              text check (resultado in ('completo', 'incompleto')),
  check ((finalizado_en is null) = (resultado is null)),
  unique (hoja_id, hoja_version)
);
create index expedicion_controles_iniciado_idx on public.expedicion_controles (iniciado_en desc);
create index expedicion_controles_abiertos_idx on public.expedicion_controles (iniciado_por) where finalizado_en is null;

create table public.expedicion_controles_bultos (
  control_id        bigint not null references public.expedicion_controles (id) on delete cascade,
  codigo            text not null,
  orden             integer not null,
  tipo              text not null check (tipo in ('interlocal', 'guia')),
  referencia        text not null,
  leido_en          timestamptz,                               -- null = sin escanear
  leido_por_nombre  text,
  lectura_id        uuid,
  primary key (control_id, codigo)
);
create unique index expedicion_controles_bultos_codigo_idx on public.expedicion_controles_bultos (control_id, upper(codigo));

-- Lecturas que no sumaron un bulto. Las que sí, están en expedicion_controles_bultos.
create table public.expedicion_controles_lecturas (
  control_id        bigint not null references public.expedicion_controles (id) on delete cascade,
  lectura_id        uuid not null,
  codigo            text not null,
  resultado         text not null check (resultado in ('repetido', 'ajeno')),
  leido_en          timestamptz not null,
  leido_por_nombre  text,
  primary key (control_id, lectura_id)
);

/* ---------------- RLS: lectura con el permiso; escritura solo por RPC ---------------- */

ALTER TABLE public.expedicion_controles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expedicion_controles_bultos   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expedicion_controles_lecturas ENABLE ROW LEVEL SECURITY;

create policy expedicion_controles_select on public.expedicion_controles
  for select to authenticated using (
    (select public.tiene_permiso_alguna('expedicion.control_bultos')) or (select public.tiene_permiso_alguna('expedicion.historico_escaneos')));
create policy expedicion_controles_bultos_select on public.expedicion_controles_bultos
  for select to authenticated using (
    (select public.tiene_permiso_alguna('expedicion.control_bultos')) or (select public.tiene_permiso_alguna('expedicion.historico_escaneos')));
create policy expedicion_controles_lecturas_select on public.expedicion_controles_lecturas
  for select to authenticated using ((select public.tiene_permiso_alguna('expedicion.historico_escaneos')));

revoke all on public.expedicion_controles, public.expedicion_controles_bultos, public.expedicion_controles_lecturas
  from anon, authenticated;
grant select on public.expedicion_controles, public.expedicion_controles_bultos, public.expedicion_controles_lecturas
  to authenticated;

/* ---------------- RPC ---------------- */

-- Empieza o retoma el control de una hoja impresa. Devuelve {"id", "retomado"}, o {"faltan": [{cab_id, numero, cajas}]}
-- (sin crear nada) si hay guías sin los códigos de sus cajas: se leen, se guardan con expedicion_guias_packing y se reintenta.
create or replace function public.expedicion_control_iniciar(p_hoja bigint)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_uid     uuid := (select auth.uid());
  v_hoja    public.expedicion_hojas_ruta%rowtype;
  v_control public.expedicion_controles%rowtype;
  v_faltan  jsonb;
  v_id      bigint;
begin
  if not public.tiene_permiso_alguna('expedicion.control_bultos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.control_bultos.';
  end if;

  -- Bloquear la hoja evita dos controles a la vez y que la modifiquen mientras se copian los bultos.
  select * into v_hoja from public.expedicion_hojas_ruta h where h.id = p_hoja for update;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = format('No existe la hoja HDR-%s.', p_hoja);
  end if;
  if v_hoja.estado <> 'impresa' then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = format('La hoja HDR-%s está %s.', p_hoja,
      case v_hoja.estado when 'anulada' then 'anulada' else 'sin imprimir: hay que imprimirla antes de controlarla' end);
  end if;

  select * into v_control from public.expedicion_controles c
  where c.hoja_id = p_hoja and c.hoja_version = v_hoja.version for update;
  if found then
    if v_control.resultado = 'completo' then
      raise exception 'CONFLICTO' using errcode = 'P0001', detail = format('La hoja HDR-%s ya se controló completa.', p_hoja);
    end if;
    update public.expedicion_controles c set finalizado_en = null, finalizado_por_nombre = null, resultado = null
    where c.id = v_control.id and c.finalizado_en is not null;
    return jsonb_build_object('id', v_control.id, 'retomado', true);
  end if;

  select jsonb_agg(jsonb_build_object('cab_id', g.cab_id, 'numero', g.numero, 'cajas', g.cajas) order by i.orden) into v_faltan
  from public.expedicion_hojas_ruta_items i join public.expedicion_guias g on g.cab_id = i.cab_id
  where i.hoja_id = p_hoja and g.cajas > 0 and (g.cajas_codigos is null or g.cajas_codigos_de is distinct from g.cajas);
  if v_faltan is not null then
    return jsonb_build_object('faltan', v_faltan);
  end if;

  insert into public.expedicion_controles as c
    (hoja_id, hoja_version, hoja_fecha, local_codigo, local_nombre, iniciado_por, iniciado_por_nombre)
  values (p_hoja, v_hoja.version, v_hoja.fecha, v_hoja.local_codigo, v_hoja.local_nombre, v_uid, public.planificar_email(v_uid))
  returning c.id into v_id;

  -- Un código repetido en dos envíos de la hoja se espera una sola vez.
  insert into public.expedicion_controles_bultos (control_id, codigo, orden, tipo, referencia)
  select v_id, t.codigo, row_number() over (order by t.envio, t.bulto, t.codigo), t.tipo, t.referencia
  from (
    select distinct on (upper(x.codigo)) x.*
    from (
      select btrim(e.codigo) as codigo, i.orden as envio, e.orden as bulto, 'interlocal' as tipo, l.movimiento as referencia
      from public.expedicion_hojas_ruta_items i
      join public.expedicion_interlocales l on l.id = i.interlocal_id
      join public.expedicion_interlocales_etiquetas e on e.interlocal_id = l.id
      where i.hoja_id = p_hoja
      union all
      select btrim(k.codigo), i.orden, k.orden::integer, 'guia', g.numero::text
      from public.expedicion_hojas_ruta_items i
      join public.expedicion_guias g on g.cab_id = i.cab_id
      cross join lateral unnest(g.cajas_codigos) with ordinality as k(codigo, orden)
      where i.hoja_id = p_hoja and g.cajas > 0
    ) x
    where x.codigo <> ''
    order by upper(x.codigo), x.envio, x.bulto
  ) t;
  if not found then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = format('La hoja HDR-%s no tiene bultos con código para controlar.', p_hoja);
  end if;

  update public.expedicion_controles c
  set avisos = coalesce((
    select array_agg(a.texto order by a.orden)
    from (
      select i.orden, format('Mov. %s: bultos %s, etiquetas %s.', l.movimiento, l.bultos, n.cuantas) as texto
      from public.expedicion_hojas_ruta_items i
      join public.expedicion_interlocales l on l.id = i.interlocal_id
      cross join lateral (select count(*) as cuantas from public.expedicion_interlocales_etiquetas e where e.interlocal_id = l.id) n
      where i.hoja_id = p_hoja and n.cuantas <> l.bultos
      union all
      select i.orden, format('Guía %s: cajas en el WMS %s, en su packing list %s.', g.numero, g.cajas, cardinality(g.cajas_codigos))
      from public.expedicion_hojas_ruta_items i
      join public.expedicion_guias g on g.cab_id = i.cab_id
      where i.hoja_id = p_hoja and g.cajas > 0 and cardinality(g.cajas_codigos) <> g.cajas
    ) a
  ), '{}')
  where c.id = v_id;

  return jsonb_build_object('id', v_id, 'retomado', false);
end;
$function$;
revoke all on function public.expedicion_control_iniciar(bigint) from public, anon;
grant execute on function public.expedicion_control_iniciar(bigint) to authenticated;

-- Interna: valida y guarda lecturas [{id, codigo, leidoEn}] y devuelve el control (bloqueado). Las ya guardadas se ignoran.
-- Un control cerrado, o cuya hoja cambió, no acepta lecturas nuevas.
create or replace function public.expedicion_control_registrar(p_id bigint, p_lecturas jsonb)
returns public.expedicion_controles language plpgsql security definer set search_path to '' as $function$
declare
  v_control public.expedicion_controles%rowtype;
  v_email   text;
  v_nuevas  jsonb;
  r         record;
begin
  if not public.tiene_permiso_alguna('expedicion.control_bultos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.control_bultos.';
  end if;
  if jsonb_typeof(p_lecturas) is distinct from 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Las lecturas tienen que venir en una lista.';
  end if;
  if jsonb_array_length(p_lecturas) > 500 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hasta 500 lecturas por envío.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lecturas) as e(v)
    where not coalesce(pg_input_is_valid(e.v ->> 'id', 'uuid'), false)
      or not coalesce(pg_input_is_valid(e.v ->> 'leidoEn', 'timestamptz'), false)
      or length(coalesce(btrim(e.v ->> 'codigo'), '')) not between 1 and 100
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay una lectura inválida.';
  end if;

  select * into v_control from public.expedicion_controles c where c.id = p_id for update;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe el control.';
  end if;

  select jsonb_agg(e.v order by e.orden) into v_nuevas
  from jsonb_array_elements(p_lecturas) with ordinality as e(v, orden)
  where not exists (select 1 from public.expedicion_controles_bultos b where b.control_id = p_id and b.lectura_id = (e.v ->> 'id')::uuid)
    and not exists (select 1 from public.expedicion_controles_lecturas l where l.control_id = p_id and l.lectura_id = (e.v ->> 'id')::uuid);
  if v_nuevas is null then
    return v_control;
  end if;

  if v_control.finalizado_en is not null then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'Este control ya se cerró. Escaneá de nuevo la hoja para seguir.';
  end if;
  if not exists (
    select 1 from public.expedicion_hojas_ruta h
    where h.id = v_control.hoja_id and h.version = v_control.hoja_version and h.estado = 'impresa'
  ) then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'La hoja cambió mientras la controlabas. Escaneá la hoja nueva.';
  end if;

  v_email := public.planificar_email((select auth.uid()));
  for r in
    select distinct on (e.v ->> 'id') (e.v ->> 'id')::uuid as id, btrim(e.v ->> 'codigo') as codigo, e.orden,
      -- La hora la pone el celular: no puede ser anterior al control ni futura.
      least(greatest((e.v ->> 'leidoEn')::timestamptz, v_control.iniciado_en), now()) as leido_en
    from jsonb_array_elements(v_nuevas) with ordinality as e(v, orden)
    order by e.v ->> 'id', e.orden
  loop
    update public.expedicion_controles_bultos b
    set leido_en = r.leido_en, leido_por_nombre = v_email, lectura_id = r.id
    where b.control_id = p_id and upper(b.codigo) = upper(r.codigo) and b.leido_en is null;
    if not found then
      insert into public.expedicion_controles_lecturas (control_id, lectura_id, codigo, resultado, leido_en, leido_por_nombre)
      values (p_id, r.id, r.codigo,
        case when exists (select 1 from public.expedicion_controles_bultos b where b.control_id = p_id and upper(b.codigo) = upper(r.codigo))
          then 'repetido' else 'ajeno' end,
        r.leido_en, v_email);
    end if;
  end loop;
  return v_control;
end;
$function$;
revoke all on function public.expedicion_control_registrar(bigint, jsonb) from public, anon, authenticated;

-- Guarda lecturas. Devuelve los códigos escaneados del control.
create or replace function public.expedicion_control_lecturas(p_id bigint, p_lecturas jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  perform public.expedicion_control_registrar(p_id, p_lecturas);
  return (
    select coalesce(jsonb_agg(b.codigo order by b.orden), '[]'::jsonb)
    from public.expedicion_controles_bultos b where b.control_id = p_id and b.leido_en is not null
  );
end;
$function$;
revoke all on function public.expedicion_control_lecturas(bigint, jsonb) from public, anon;
grant execute on function public.expedicion_control_lecturas(bigint, jsonb) to authenticated;

-- Guarda las últimas lecturas y cierra. Si faltan bultos y no se acepta, sigue abierto (resultado null).
-- Repetir el pedido devuelve el mismo resultado.
create or replace function public.expedicion_control_finalizar(p_id bigint, p_lecturas jsonb, p_aceptar boolean)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_control   public.expedicion_controles%rowtype;
  v_resultado text;
begin
  v_control := public.expedicion_control_registrar(p_id, p_lecturas);
  v_resultado := v_control.resultado;
  if v_control.finalizado_en is null then
    if not exists (select 1 from public.expedicion_controles_bultos b where b.control_id = p_id and b.leido_en is null) then
      v_resultado := 'completo';
    elsif coalesce(p_aceptar, false) then
      v_resultado := 'incompleto';
    end if;
    if v_resultado is not null then
      update public.expedicion_controles c
      set resultado = v_resultado, finalizado_en = now(), finalizado_por_nombre = public.planificar_email((select auth.uid()))
      where c.id = p_id;
    end if;
  end if;
  return jsonb_build_object('resultado', v_resultado, 'escaneados', (
    select coalesce(jsonb_agg(b.codigo order by b.orden), '[]'::jsonb)
    from public.expedicion_controles_bultos b where b.control_id = p_id and b.leido_en is not null
  ));
end;
$function$;
revoke all on function public.expedicion_control_finalizar(bigint, jsonb, boolean) from public, anon;
grant execute on function public.expedicion_control_finalizar(bigint, jsonb, boolean) to authenticated;

-- Controles que empezó el usuario, sin terminar y con la hoja vigente.
create or replace function public.expedicion_control_abiertos()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if not public.tiene_permiso_alguna('expedicion.control_bultos') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.control_bultos.';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'hojaId', c.hoja_id, 'local', jsonb_build_object('codigo', c.local_codigo, 'nombre', coalesce(c.local_nombre, '')),
      'iniciadoEn', c.iniciado_en, 'escaneados', n.escaneados, 'esperados', n.esperados) order by c.iniciado_en desc), '[]'::jsonb)
    from public.expedicion_controles c
    join public.expedicion_hojas_ruta h on h.id = c.hoja_id and h.version = c.hoja_version and h.estado = 'impresa'
    cross join lateral (
      select count(b.leido_en) as escaneados, count(*) as esperados
      from public.expedicion_controles_bultos b where b.control_id = c.id
    ) n
    where c.iniciado_por = (select auth.uid()) and c.finalizado_en is null
  );
end;
$function$;
revoke all on function public.expedicion_control_abiertos() from public, anon;
grant execute on function public.expedicion_control_abiertos() to authenticated;

/* ---------------- Packing list: también guarda los códigos, de cualquier tipo de guía ---------------- */

create or replace function public.expedicion_guias_packing(p_filas jsonb)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if not (public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.hoja_ruta')
    or public.tiene_permiso_alguna('expedicion.control_bultos')) then
    raise exception 'SIN_PERMISO' using errcode = '42501',
      detail = 'Requiere expedicion.para_imprimir, expedicion.hoja_ruta o expedicion.control_bultos.';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Los packing lists tienen que venir en una lista.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_filas) as r(cab_id bigint, cajas integer, cajas_sku jsonb)
    where r.cab_id is null or r.cajas is null or r.cajas < 0 or jsonb_typeof(r.cajas_sku) is distinct from 'array'
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay packing lists incompletos.';
  end if;

  perform 1 from public.expedicion_guias g
  where g.cab_id in (select r.cab_id from jsonb_to_recordset(p_filas) as r(cab_id bigint))
  order by g.cab_id for update;

  with filas as (
    select distinct on (r.cab_id) r.cab_id, r.cajas, r.cajas_sku
    from jsonb_to_recordset(p_filas) as r(cab_id bigint, cajas integer, cajas_sku jsonb)
    order by r.cab_id
  ), por_caja as (
    -- Insumo solo si TODOS los SKU de la caja están en insumos_skus.
    select f.cab_id, x.caja, bool_and(s.sku is not null) as es_insumo
    from filas f
    cross join lateral jsonb_to_recordset(f.cajas_sku) as x(caja text, sku text)
    left join public.insumos_skus s on s.sku = btrim(x.sku)
    group by f.cab_id, x.caja
  ), totales as (
    select f.cab_id, f.cajas,
      count(*) filter (where c.es_insumo) as insumos,
      count(*) filter (where not c.es_insumo) as producto,
      coalesce(array_agg(c.caja order by c.caja) filter (where c.caja is not null), '{}') as codigos
    from filas f left join por_caja c on c.cab_id = f.cab_id
    group by f.cab_id, f.cajas
  )
  update public.expedicion_guias g
  set cajas_codigos = t.codigos, cajas_codigos_de = t.cajas,
      -- Producto e insumos se separan solo en PROPIO.
      bultos_insumos = case when upper(btrim(g.tipo)) = 'PROPIO' then t.insumos else g.bultos_insumos end,
      bultos_producto = case when upper(btrim(g.tipo)) = 'PROPIO' then t.producto else g.bultos_producto end,
      packing_cajas = case when upper(btrim(g.tipo)) = 'PROPIO' then t.cajas else g.packing_cajas end,
      actualizado_en = now()
  from totales t
  where g.cab_id = t.cab_id;
end;
$function$;
