-- =============================================================================
-- Ciclo del pedido (módulo "ciclo"). Contrato: src/schemas/ciclo/ciclo.ts
--
-- Foto incremental: cada actualización hace upsert de lo que leyó. No hay staging: cada lote es válido por
-- sí mismo y, si la lectura se corta, lo guardado queda y la próxima sigue desde ahí.
-- Las tablas ciclo_* tienen RLS activado y ninguna política: solo se leen y escriben por las funciones de abajo.
-- =============================================================================

/* ---------------- Módulo y permisos ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial', 'remanentes', 'exportaciones', 'expedicion', 'precios', 'ciclo']));

insert into public.permisos (clave, modulo, descripcion) values
  ('ciclo.ver', 'ciclo', 'Ciclo del pedido · Ver'),
  ('ciclo.actualizar', 'ciclo', 'Ciclo del pedido · Actualizar desde el WMS')
on conflict (clave) do nothing;

alter table public.ingesta_ejecuciones drop constraint ingesta_ejecuciones_modulo_check;
alter table public.ingesta_ejecuciones add constraint ingesta_ejecuciones_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial', 'remanentes', 'ciclo']));

-- La actualización resuelve cliente y grupo con los maestros de No Ecom: quien actualiza los tiene que poder leer.
create policy "clientes_select_ciclo" on public.clientes
  for select to authenticated using (public.tiene_permiso_alguna('ciclo.actualizar'));
create policy "grupos_clientes_select_ciclo" on public.grupos_clientes
  for select to authenticated using (public.tiene_permiso_alguna('ciclo.actualizar'));
create policy "grupos_clientes_miembros_select_ciclo" on public.grupos_clientes_miembros
  for select to authenticated using (public.tiene_permiso_alguna('ciclo.actualizar'));
create policy "pedidos_rema_manual_select_ciclo" on public.pedidos_rema_manual
  for select to authenticated using (public.tiene_permiso_alguna('ciclo.actualizar'));
create policy "pedidos_grupo_cliente_select_ciclo" on public.pedidos_grupo_cliente
  for select to authenticated using (public.tiene_permiso_alguna('ciclo.actualizar'));
create policy "grupos_temporales_select_ciclo" on public.grupos_temporales
  for select to authenticated using (public.tiene_permiso_alguna('ciclo.actualizar'));
create policy "grupos_temporales_miembros_select_ciclo" on public.grupos_temporales_miembros
  for select to authenticated using (public.tiene_permiso_alguna('ciclo.actualizar'));

/* ---------------- Tablas ---------------- */

create table public.ciclo_pedidos (
  tracking text primary key check (length(tracking) between 5 and 80),
  pedido_id bigint not null,
  marca_id uuid not null references public.marcas (id),
  seller text,
  pedido text not null,
  nombre text,
  tipo text not null check (tipo in ('REP', 'B2B')),
  tienda text not null,
  cliente text not null,
  grupo_cliente text,
  estado text not null,
  unidades integer not null,
  planificadas integer not null,
  pickeadas integer not null,
  separadas integer not null,
  creado_en timestamptz not null,
  creado_por text,
  planificado_en timestamptz, planificado_por text,
  primer_pick_en timestamptz, primer_pick_por text,
  ultima_sep_en timestamptz, ultima_sep_por text,
  terminado_en timestamptz, terminado_por text,
  -- Si la firma cambia respecto de la leída, hay movimientos nuevos y se vuelve a leer el historial.
  firma text generated always as (estado || '|' || planificadas::text || '|' || pickeadas::text || '|' || separadas::text) stored,
  firma_leida text,
  ingesta_id uuid
);
create index ciclo_pedidos_creado_idx on public.ciclo_pedidos (creado_en desc);
create index ciclo_pedidos_marca_idx on public.ciclo_pedidos (marca_id);

create table public.ciclo_olas (
  tracking text not null,
  nombre text not null,
  fecha date not null,
  usuario text,
  requeridas integer not null,
  pickeadas integer not null,
  pendientes integer not null,
  ingesta_id uuid,
  primary key (tracking, nombre)
);
create index ciclo_olas_fecha_idx on public.ciclo_olas (fecha);

create table public.ciclo_guias (
  cab_id bigint primary key,
  numero bigint not null,
  tipo text not null,
  estado text not null,
  creada_en timestamptz not null,
  usuario text,
  transporte text,
  cajas integer not null default 0,
  unidades integer not null default 0,
  carga_camion_vista_en timestamptz,
  cot_ok_vista_en timestamptz,
  firma text generated always as (cajas::text || '|' || unidades::text) stored,
  firma_leida text,
  ingesta_id uuid
);
create index ciclo_guias_creada_idx on public.ciclo_guias (creada_en desc);

create table public.ciclo_cajas (
  numero text primary key check (length(numero) between 3 and 20),
  cab_id bigint references public.ciclo_guias (cab_id) on delete set null,
  remito text,
  creada_en timestamptz,
  en_pre boolean not null default false,
  leida boolean not null default false,
  vista_en timestamptz not null default now()
);
create index ciclo_cajas_cab_idx on public.ciclo_cajas (cab_id);
create index ciclo_cajas_pendientes_idx on public.ciclo_cajas (numero) where not leida;

create table public.ciclo_caja_pedidos (
  caja text not null references public.ciclo_cajas (numero) on delete cascade,
  tracking text not null,
  unidades integer not null,
  primary key (caja, tracking)
);
create index ciclo_caja_pedidos_tracking_idx on public.ciclo_caja_pedidos (tracking);

alter table public.ciclo_pedidos enable row level security;
alter table public.ciclo_olas enable row level security;
alter table public.ciclo_guias enable row level security;
alter table public.ciclo_cajas enable row level security;
alter table public.ciclo_caja_pedidos enable row level security;
revoke all on public.ciclo_pedidos, public.ciclo_olas, public.ciclo_guias, public.ciclo_cajas, public.ciclo_caja_pedidos from anon, authenticated;

/* ---------------- Iniciar ---------------- */

create or replace function public.ingesta_iniciar_ciclo()
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
  v_uid uuid := (select auth.uid()); v_email text; v_en_curso uuid; v_id uuid;
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date; v_abierto date;
begin
  if v_uid is null or not public.tiene_permiso_alguna('ciclo.actualizar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ciclo.actualizar en alguna marca.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:ciclo'));
  update public.ingesta_ejecuciones e
  set estado = 'error', error = 'La lectura anterior no terminó (tiempo agotado).', paso = null, finalizada_en = clock_timestamp()
  where e.modulo = 'ciclo' and e.estado = 'en_curso' and e.iniciada_en < clock_timestamp() - interval '10 minutes';
  select e.id into v_en_curso from public.ingesta_ejecuciones e where e.modulo = 'ciclo' and e.estado = 'en_curso' limit 1;
  if v_en_curso is not null then
    raise exception 'EN_CURSO' using errcode = 'P0001', detail = v_en_curso::text;
  end if;

  -- Desde: 10 días, o el pedido abierto (o con cajas en Pre despacho) más viejo que ya se seguía (hasta 45 días).
  with en_guia as (
    select cp.tracking, sum(cp.unidades) as unidades
    from public.ciclo_caja_pedidos cp join public.ciclo_cajas c on c.numero = cp.caja and c.cab_id is not null
    group by cp.tracking
  )
  select min((p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) into v_abierto
  from public.ciclo_pedidos p left join en_guia x on x.tracking = p.tracking
  where (p.estado <> 'OD_TERMINADO' and (p.separadas < p.pickeadas or p.separadas = 0 or coalesce(x.unidades, 0) < p.separadas))
     or exists (select 1 from public.ciclo_caja_pedidos cp join public.ciclo_cajas c on c.numero = cp.caja
                where cp.tracking = p.tracking and c.en_pre and c.cab_id is null);

  select coalesce(u.email, p.email) into v_email from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = v_uid;
  insert into public.ingesta_ejecuciones (modulo, estado, paso, iniciado_por, iniciado_por_email, rango_desde, rango_hasta)
  values ('ciclo', 'en_curso', 'Iniciando…', v_uid, v_email, greatest(least(v_hoy - 9, v_abierto), v_hoy - 45), v_hoy)
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.ingesta_iniciar_ciclo() from public, anon;
grant execute on function public.ingesta_iniciar_ciclo() to authenticated;

-- Valida que la ejecución sea del usuario y siga en curso; devuelve desde qué día lee. Uso interno.
create or replace function public.ciclo_ejecucion(p_id uuid)
returns date language plpgsql stable security definer set search_path to '' as $function$
declare v_desde date;
begin
  select e.rango_desde into v_desde from public.ingesta_ejecuciones e
  where e.id = p_id and e.modulo = 'ciclo' and e.iniciado_por = (select auth.uid()) and e.estado = 'en_curso';
  if v_desde is null then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya, no es de ciclo o ya no está en curso.';
  end if;
  return v_desde;
end;
$function$;
revoke all on function public.ciclo_ejecucion(uuid) from public, anon, authenticated;

/* ---------------- Guardar un lote ---------------- */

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
    insert into public.ciclo_pedidos (tracking, pedido_id, marca_id, seller, pedido, nombre, tipo, tienda, cliente, grupo_cliente,
      estado, unidades, planificadas, pickeadas, separadas, creado_en, ingesta_id)
    select distinct on (r.tracking) r.tracking, r.pedido_id, coalesce(m.id, v_sin_seller), r.seller, r.pedido, r.nombre, r.tipo, r.tienda, r.cliente, r.grupo_cliente,
      r.estado, r.unidades, r.planificadas, r.pickeadas, r.separadas, r.creado_en, p_id
    from jsonb_to_recordset(p_filas) as r(tracking text, pedido_id bigint, seller text, pedido text, nombre text, tipo text, tienda text,
      cliente text, grupo_cliente text, estado text, unidades integer, planificadas integer, pickeadas integer, separadas integer, creado_en timestamptz)
    left join public.marcas m on m.nombre_wms = r.seller
    order by r.tracking, r.pedido_id desc
    on conflict (tracking) do update set
      pedido_id = excluded.pedido_id, marca_id = excluded.marca_id, seller = excluded.seller, nombre = excluded.nombre,
      tienda = excluded.tienda, cliente = excluded.cliente, grupo_cliente = excluded.grupo_cliente, estado = excluded.estado,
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
revoke all on function public.ciclo_guardar(uuid, text, jsonb) from public, anon;
grant execute on function public.ciclo_guardar(uuid, text, jsonb) to authenticated;

/* ---------------- Qué falta leer ---------------- */

-- { desde, guias: [cab_id], pedidos: [{tracking, pedido_id}], cajas: [numero] }, lo más nuevo primero.
create or replace function public.ciclo_por_leer(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_desde date := public.ciclo_ejecucion(p_id);
begin
  return jsonb_build_object(
    'desde', v_desde,
    'guias', (select coalesce(jsonb_agg(g.cab_id order by g.creada_en desc), '[]'::jsonb)
              from public.ciclo_guias g where g.firma_leida is distinct from g.firma),
    'pedidos', (select coalesce(jsonb_agg(jsonb_build_object('tracking', p.tracking, 'pedido_id', p.pedido_id) order by p.creado_en desc), '[]'::jsonb)
                from public.ciclo_pedidos p where p.firma_leida is distinct from p.firma),
    'cajas', (select coalesce(jsonb_agg(c.numero order by coalesce(g.creada_en, c.creada_en) desc nulls last), '[]'::jsonb)
              from public.ciclo_cajas c left join public.ciclo_guias g on g.cab_id = c.cab_id
              where not c.leida and (c.en_pre or c.cab_id is not null)));
end;
$function$;
revoke all on function public.ciclo_por_leer(uuid) from public, anon;
grant execute on function public.ciclo_por_leer(uuid) to authenticated;

/* ---------------- Confirmar ---------------- */

-- p_esperadas = { nombre: cantidad } (resultado de la corrida). Limpia lo que el WMS ya no devuelve y lo viejo.
create or replace function public.ciclo_confirmar(p_id uuid, p_esperadas jsonb)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_desde date := public.ciclo_ejecucion(p_id); v_desconocidas text[];
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  if p_esperadas is null or jsonb_typeof(p_esperadas) <> 'object' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_esperadas debe ser un objeto JSON.';
  end if;
  -- Lo que se borra es "lo que no vino en esta lectura": sin una lectura guardada no se borra nada.
  if not exists (select 1 from public.ciclo_pedidos p where p.ingesta_id = p_id)
     or not exists (select 1 from public.ciclo_guias g where g.ingesta_id = p_id)
     or not exists (select 1 from public.ciclo_olas o where o.ingesta_id = p_id) then
    raise exception 'LECTURA_INCOMPLETA' using errcode = 'P0001', detail = 'La ejecución no guardó pedidos, guías y olas.';
  end if;
  -- Dos días de margen: los bordes del rango del WMS no son exactos. Las olas se leen de los últimos 15 días.
  delete from public.ciclo_olas o where o.ingesta_id is distinct from p_id and o.fecha >= greatest(v_desde, v_hoy - 14) + 2;
  delete from public.ciclo_guias g where g.ingesta_id is distinct from p_id and g.creada_en >= (v_desde + 2)::timestamptz;
  delete from public.ciclo_pedidos p where p.ingesta_id is distinct from p_id and p.creado_en >= (v_desde + 2)::timestamptz;
  -- Historia: 120 días.
  delete from public.ciclo_cajas c where c.vista_en < now() - interval '120 days' and not c.en_pre;
  delete from public.ciclo_guias g where g.creada_en < now() - interval '120 days';
  delete from public.ciclo_olas o where o.fecha < v_hoy - 120;
  delete from public.ciclo_pedidos p where p.creado_en < now() - interval '120 days';

  select coalesce(array_agg(distinct p.seller) filter (where p.seller is not null), '{}') into v_desconocidas
  from public.ciclo_pedidos p where p.ingesta_id = p_id and not exists (select 1 from public.marcas m where m.nombre_wms = p.seller);

  update public.ingesta_ejecuciones e
  set estado = 'ok', paso = null, finalizada_en = clock_timestamp(), filas = p_esperadas, sellers_desconocidos = v_desconocidas
  where e.id = p_id;
end;
$function$;
revoke all on function public.ciclo_confirmar(uuid, jsonb) from public, anon;
grant execute on function public.ciclo_confirmar(uuid, jsonb) to authenticated;

/* ---------------- Lectura: lista ---------------- */

-- { cajasPendientes, pedidosPendientes, pedidos: [HechosCiclo] } de las marcas con ciclo.ver (∩ p_marcas).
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
      'cliente', p.cliente, 'grupoCliente', p.grupo_cliente, 'estadoWms', p.estado, 'unidades', p.unidades, 'planificadas', p.planificadas,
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
revoke all on function public.ciclo_lista(integer, uuid[]) from public, anon;
grant execute on function public.ciclo_lista(integer, uuid[]) to authenticated;

/* ---------------- Lectura: detalle ---------------- */

-- DetalleCiclo, o null si no existe o el usuario no tiene ciclo.ver en su marca.
create or replace function public.ciclo_detalle(p_tracking text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare p public.ciclo_pedidos;
begin
  select * into p from public.ciclo_pedidos t where t.tracking = p_tracking and public.tiene_permiso('ciclo.ver', t.marca_id);
  if not found then return null; end if;
  return jsonb_build_object(
    'tracking', p.tracking,
    'ingreso', jsonb_build_object('en', p.creado_en, 'por', p.creado_por),
    'planificado', case when p.planificado_en is not null then jsonb_build_object('en', p.planificado_en, 'por', p.planificado_por) end,
    'primerPick', case when p.primer_pick_en is not null then jsonb_build_object('en', p.primer_pick_en, 'por', p.primer_pick_por) end,
    'ultimaSeparacion', case when p.ultima_sep_en is not null then jsonb_build_object('en', p.ultima_sep_en, 'por', p.ultima_sep_por) end,
    'terminado', case when p.terminado_en is not null then jsonb_build_object('en', p.terminado_en, 'por', p.terminado_por) end,
    'olas', (select coalesce(jsonb_agg(jsonb_build_object('nombre', o.nombre, 'por', o.usuario, 'requeridas', o.requeridas,
               'pickeadas', o.pickeadas, 'pendientes', o.pendientes) order by o.fecha, o.nombre), '[]'::jsonb)
             from public.ciclo_olas o where o.tracking = p.tracking),
    'preDespacho', (select coalesce(jsonb_agg(jsonb_build_object('caja', c.numero, 'remito', c.remito, 'creadaEn', c.creada_en, 'unidades', cp.unidades)
                      order by c.numero), '[]'::jsonb)
                    from public.ciclo_caja_pedidos cp join public.ciclo_cajas c on c.numero = cp.caja
                    where cp.tracking = p.tracking and c.cab_id is null and c.en_pre),
    'guias', (select coalesce(jsonb_agg(jsonb_build_object('numero', g.numero, 'tipo', g.tipo, 'estado', g.estado, 'creadaEn', g.creada_en,
                'por', g.usuario, 'transporte', g.transporte, 'cargaCamionVistaEn', g.carga_camion_vista_en, 'cotOkVistaEn', g.cot_ok_vista_en,
                'cajas', q.cajas) order by g.creada_en), '[]'::jsonb)
              from public.ciclo_guias g join (
                select c.cab_id, jsonb_agg(jsonb_build_object('caja', c.numero, 'remito', c.remito, 'unidades', cp.unidades) order by c.numero) as cajas
                from public.ciclo_caja_pedidos cp join public.ciclo_cajas c on c.numero = cp.caja
                where cp.tracking = p.tracking and c.cab_id is not null group by c.cab_id
              ) q on q.cab_id = g.cab_id));
end;
$function$;
revoke all on function public.ciclo_detalle(text) from public, anon;
grant execute on function public.ciclo_detalle(text) to authenticated;
