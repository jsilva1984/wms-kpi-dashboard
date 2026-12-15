-- Pendiente de Despacho (módulo "despacho"): Clientes (Bandeja comercial) y Propios (Pre despacho).
-- Contrato: src/schemas/despacho/despacho.ts
--
-- Foto completa: cada actualización reemplaza las dos tablas en una sola transacción
-- (staging → despacho_confirmar). Si algo falla antes, la foto vigente no se toca.

/* ---------------- Módulo y permisos ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho']));

insert into public.permisos (clave, modulo, descripcion) values
  ('despacho.clientes', 'despacho', 'Pendiente de Despacho · Clientes'),
  ('despacho.propios', 'despacho', 'Pendiente de Despacho · Propios'),
  ('despacho.actualizar', 'despacho', 'Pendiente de Despacho · Actualizar desde el WMS')
on conflict (clave) do nothing;

alter table public.ingesta_ejecuciones drop constraint ingesta_ejecuciones_modulo_check;
alter table public.ingesta_ejecuciones add constraint ingesta_ejecuciones_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho']));

/* ---------------- Foto vigente ---------------- */

create table public.despacho_clientes (
  id bigint generated always as identity primary key,
  marca_id uuid not null references public.marcas (id),
  ingesta_id uuid references public.ingesta_ejecuciones (id) on delete set null,
  numero text not null check (btrim(numero) <> ''),
  pedido_gaci text,
  cant_cajas integer,
  unidades integer not null default 0,
  nro_master text,
  tipo text,
  fecha timestamptz,
  estado text,
  cliente_wms text,
  codigo_cliente text,
  curva text,
  temporada text,
  fecha_envio_gaci timestamptz,
  f_remito timestamptz,
  remito text,
  ubicacion text,
  ped_repo text,
  est_repo text,
  marca_wms text,
  created_at timestamptz not null default now()
);
create index despacho_clientes_marca_idx on public.despacho_clientes (marca_id);

create table public.despacho_propios (
  id bigint generated always as identity primary key,
  marca_id uuid not null references public.marcas (id),
  ingesta_id uuid references public.ingesta_ejecuciones (id) on delete set null,
  numero text not null check (btrim(numero) <> ''),
  curva text,
  unidades integer not null default 0,
  tipo text,
  fecha timestamptz,
  estado text,
  cliente_wms text,
  codigo_cliente text,
  ubicacion text,
  remito text,
  marca_wms text,
  created_at timestamptz not null default now()
);
create index despacho_propios_marca_idx on public.despacho_propios (marca_id);

alter table public.despacho_clientes enable row level security;
alter table public.despacho_propios enable row level security;
create policy despacho_clientes_select_marca on public.despacho_clientes
  for select to authenticated using (marca_id in (select public.marcas_del_modulo('despacho')));
create policy despacho_propios_select_marca on public.despacho_propios
  for select to authenticated using (marca_id in (select public.marcas_del_modulo('despacho')));
revoke all on public.despacho_clientes, public.despacho_propios from anon, authenticated;
grant select on public.despacho_clientes, public.despacho_propios to authenticated;

/* ---------------- Staging (solo funciones security definer) ---------------- */

create table public.ingesta_staging_despacho_clientes (
  id bigint generated always as identity primary key,
  ingesta_id uuid not null,
  numero text not null,
  pedido_gaci text,
  cant_cajas integer,
  unidades integer not null default 0,
  nro_master text,
  tipo text,
  fecha timestamptz,
  estado text,
  cliente_wms text,
  codigo_cliente text,
  curva text,
  temporada text,
  fecha_envio_gaci timestamptz,
  f_remito timestamptz,
  remito text,
  ubicacion text,
  ped_repo text,
  est_repo text,
  marca_wms text
);
create index ingesta_staging_despacho_clientes_ingesta_idx on public.ingesta_staging_despacho_clientes (ingesta_id);

create table public.ingesta_staging_despacho_propios (
  id bigint generated always as identity primary key,
  ingesta_id uuid not null,
  numero text not null,
  curva text,
  unidades integer not null default 0,
  tipo text,
  fecha timestamptz,
  estado text,
  cliente_wms text,
  codigo_cliente text,
  ubicacion text,
  remito text,
  marca_wms text
);
create index ingesta_staging_despacho_propios_ingesta_idx on public.ingesta_staging_despacho_propios (ingesta_id);

alter table public.ingesta_staging_despacho_clientes enable row level security;
alter table public.ingesta_staging_despacho_propios enable row level security;
revoke all on public.ingesta_staging_despacho_clientes, public.ingesta_staging_despacho_propios from anon, authenticated;

/* ---------------- Iniciar ---------------- */

create or replace function public.ingesta_iniciar_despacho()
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare v_uid uuid := (select auth.uid()); v_email text; v_en_curso uuid; v_id uuid;
begin
  if v_uid is null or not (
    public.es_admin()
    or exists (select 1 from public.usuario_marca_permiso ump join public.marcas m on m.id = ump.marca_id and m.activa
               where ump.user_id = v_uid and ump.permiso = 'despacho.actualizar')
  ) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere despacho.actualizar en alguna marca.';
  end if;

  perform pg_advisory_xact_lock(hashtext('ingesta:despacho'));
  update public.ingesta_ejecuciones e
  set estado = 'error', error = 'La lectura anterior no terminó (tiempo agotado).', paso = null, finalizada_en = clock_timestamp()
  where e.modulo = 'despacho' and e.estado = 'en_curso' and e.iniciada_en < clock_timestamp() - interval '10 minutes';

  -- Staging de ejecuciones que ya no están en curso.
  delete from public.ingesta_staging_despacho_clientes s
  where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  delete from public.ingesta_staging_despacho_propios s
  where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');

  select e.id into v_en_curso from public.ingesta_ejecuciones e where e.modulo = 'despacho' and e.estado = 'en_curso' limit 1;
  if v_en_curso is not null then
    raise exception 'EN_CURSO' using errcode = 'P0001', detail = v_en_curso::text;
  end if;

  select coalesce(u.email, p.email) into v_email from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = v_uid;
  insert into public.ingesta_ejecuciones (modulo, estado, paso, iniciado_por, iniciado_por_email)
  values ('despacho', 'en_curso', 'Iniciando…', v_uid, v_email)
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.ingesta_iniciar_despacho() from public, anon;
grant execute on function public.ingesta_iniciar_despacho() to authenticated;

/* ---------------- Cargar lote ---------------- */

create or replace function public.despacho_cargar_lote(p_id uuid, p_tabla text, p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_modulo text; v_n integer := 0;
begin
  select e.modulo into v_modulo from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = (select auth.uid()) and e.estado = 'en_curso';
  if v_modulo is distinct from 'despacho' then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya, no es de despacho o ya no está en curso.';
  end if;
  if p_tabla is null or p_tabla not in ('despacho_clientes', 'despacho_propios') then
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
    if p_tabla = 'despacho_clientes' then
      insert into public.ingesta_staging_despacho_clientes (ingesta_id, numero, pedido_gaci, cant_cajas, unidades, nro_master,
        tipo, fecha, estado, cliente_wms, codigo_cliente, curva, temporada, fecha_envio_gaci, f_remito, remito, ubicacion,
        ped_repo, est_repo, marca_wms)
      select p_id, btrim(r.numero), r.pedido_gaci, r.cant_cajas, coalesce(r.unidades, 0), r.nro_master,
        r.tipo, r.fecha, r.estado, r.cliente_wms, r.codigo_cliente, r.curva, r.temporada, r.fecha_envio_gaci, r.f_remito, r.remito, r.ubicacion,
        r.ped_repo, r.est_repo, nullif(btrim(r.marca_wms), '')
      from jsonb_populate_recordset(null::public.ingesta_staging_despacho_clientes, p_filas) r;
    else
      insert into public.ingesta_staging_despacho_propios (ingesta_id, numero, curva, unidades, tipo, fecha, estado,
        cliente_wms, codigo_cliente, ubicacion, remito, marca_wms)
      select p_id, btrim(r.numero), r.curva, coalesce(r.unidades, 0), r.tipo, r.fecha, r.estado,
        r.cliente_wms, r.codigo_cliente, r.ubicacion, r.remito, nullif(btrim(r.marca_wms), '')
      from jsonb_populate_recordset(null::public.ingesta_staging_despacho_propios, p_filas) r;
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
revoke all on function public.despacho_cargar_lote(uuid, text, jsonb) from public, anon;
grant execute on function public.despacho_cargar_lote(uuid, text, jsonb) to authenticated;

/* ---------------- Confirmar: reemplazo atómico de las dos tablas ---------------- */

create or replace function public.despacho_confirmar(p_id uuid, p_esperadas jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid()); v_modulo text; v_sin_marca uuid; v_sin_seller uuid;
  v_filas jsonb; v_tabla text; v_real bigint; v_esp text; v_desconocidas text[];
begin
  select e.modulo into v_modulo from public.ingesta_ejecuciones e
  where e.id = p_id and e.iniciado_por = v_uid and e.estado = 'en_curso';
  if v_modulo is distinct from 'despacho' then
    raise exception 'EJECUCION_INVALIDA' using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya, no es de despacho o ya no está en curso.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:despacho'));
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

  v_filas := jsonb_build_object(
    'despacho_clientes', (select count(*) from public.ingesta_staging_despacho_clientes s where s.ingesta_id = p_id),
    'despacho_propios', (select count(*) from public.ingesta_staging_despacho_propios s where s.ingesta_id = p_id));
  for v_tabla, v_real in select k.key, k.value::bigint from jsonb_each_text(v_filas) k loop
    -- Una foto vacía casi seguro es una falla del WMS: no se pisa la vigente.
    if v_real = 0 then
      raise exception 'SIN_DATOS' using errcode = 'P0001', detail = format('%s: 0 filas en staging.', v_tabla);
    end if;
    v_esp := p_esperadas ->> v_tabla;
    if v_esp is null or v_esp !~ '^[0-9]{1,18}$' or v_esp::bigint <> v_real then
      raise exception 'CONTEO_DISTINTO' using errcode = 'P0001',
        detail = format('%s: esperadas %s, en staging %s.', v_tabla, coalesce(v_esp, 'null'), v_real);
    end if;
  end loop;

  select coalesce(array_agg(x.marca order by x.marca), '{}'::text[]) into v_desconocidas
  from (
    select s.marca_wms as marca from public.ingesta_staging_despacho_clientes s where s.ingesta_id = p_id and s.marca_wms is not null
    union
    select s.marca_wms from public.ingesta_staging_despacho_propios s where s.ingesta_id = p_id and s.marca_wms is not null
  ) x
  where not exists (select 1 from public.marcas m where m.nombre_wms = x.marca);

  delete from public.despacho_clientes where true;
  insert into public.despacho_clientes (marca_id, ingesta_id, numero, pedido_gaci, cant_cajas, unidades, nro_master, tipo, fecha,
    estado, cliente_wms, codigo_cliente, curva, temporada, fecha_envio_gaci, f_remito, remito, ubicacion, ped_repo, est_repo, marca_wms)
  select case when s.marca_wms is null then v_sin_marca else coalesce(m.id, v_sin_seller) end, p_id,
    s.numero, s.pedido_gaci, s.cant_cajas, s.unidades, s.nro_master, s.tipo, s.fecha,
    s.estado, s.cliente_wms, s.codigo_cliente, s.curva, s.temporada, s.fecha_envio_gaci, s.f_remito, s.remito, s.ubicacion,
    s.ped_repo, s.est_repo, s.marca_wms
  from public.ingesta_staging_despacho_clientes s left join public.marcas m on m.nombre_wms = s.marca_wms
  where s.ingesta_id = p_id;

  delete from public.despacho_propios where true;
  insert into public.despacho_propios (marca_id, ingesta_id, numero, curva, unidades, tipo, fecha, estado, cliente_wms,
    codigo_cliente, ubicacion, remito, marca_wms)
  select case when s.marca_wms is null then v_sin_marca else coalesce(m.id, v_sin_seller) end, p_id,
    s.numero, s.curva, s.unidades, s.tipo, s.fecha, s.estado, s.cliente_wms,
    s.codigo_cliente, s.ubicacion, s.remito, s.marca_wms
  from public.ingesta_staging_despacho_propios s left join public.marcas m on m.nombre_wms = s.marca_wms
  where s.ingesta_id = p_id;

  delete from public.ingesta_staging_despacho_clientes where ingesta_id = p_id;
  delete from public.ingesta_staging_despacho_propios where ingesta_id = p_id;

  update public.ingesta_ejecuciones e
  set estado = 'ok', paso = null, finalizada_en = clock_timestamp(), filas = v_filas, sellers_desconocidos = v_desconocidas
  where e.id = p_id;
end;
$function$;
revoke all on function public.despacho_confirmar(uuid, jsonb) from public, anon;
grant execute on function public.despacho_confirmar(uuid, jsonb) to authenticated;

/* ---------------- Lectura: cajas pendientes con cliente, canal y grupos ---------------- */

-- { total_foto, filas: [{numero, marca, codigoCliente, cliente, canal, tipo, curva, temporada, unidades, grupos[]}] }
-- Marcas: las del módulo del usuario ∩ p_marcas (null = todas las permitidas).
create or replace function public.despacho_pendientes(p_origen text, p_marcas uuid[] default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v_total bigint; v_filas jsonb;
begin
  if not exists (select 1 from public.marcas_del_modulo('despacho')) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere algún permiso de despacho.';
  end if;
  if p_origen is null or p_origen not in ('clientes', 'propios') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_origen debe ser clientes o propios.';
  end if;

  if p_origen = 'clientes' then
    select count(*) into v_total from public.despacho_clientes d
    where d.marca_id in (select public.marcas_del_modulo('despacho')) and (p_marcas is null or d.marca_id = any (p_marcas));

    select coalesce(jsonb_agg(jsonb_build_object(
        'numero', d.numero,
        'marca', mk.nombre,
        'codigoCliente', coalesce(d.codigo_cliente, 'SIN CODIGO'),
        'cliente', coalesce(nullif(btrim(c.nombre), ''), nullif(btrim(d.cliente_wms), ''), 'SIN CLIENTE'),
        'canal', coalesce(nullif(btrim(c.canal), ''), 'SIN CANAL'),
        'tipo', coalesce(nullif(btrim(d.tipo), ''), 'SIN TIPO'),
        'curva', coalesce(nullif(btrim(d.curva), ''), 'SIN CURVA'),
        'temporada', coalesce(nullif(btrim(d.temporada), ''), 'SIN TEMPORADA'),
        'unidades', d.unidades,
        'grupos', '[]'::jsonb) order by d.numero), '[]'::jsonb)
    into v_filas
    from public.despacho_clientes d
    join public.marcas mk on mk.id = d.marca_id
    left join public.clientes c on c.codigo = d.codigo_cliente
    where d.marca_id in (select public.marcas_del_modulo('despacho'))
      and (p_marcas is null or d.marca_id = any (p_marcas))
      and nullif(btrim(d.pedido_gaci), '') is not null
      and nullif(btrim(d.remito), '') is null;
  else
    select count(*) into v_total from public.despacho_propios d
    where d.marca_id in (select public.marcas_del_modulo('despacho')) and (p_marcas is null or d.marca_id = any (p_marcas));

    with grupos as (
      select gm.codigo_cliente, jsonb_agg(g.nombre order by g.nombre) as nombres
      from public.grupos_clientes_miembros gm join public.grupos_clientes g on g.id = gm.grupo_id
      group by gm.codigo_cliente
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'numero', d.numero,
        'marca', mk.nombre,
        'codigoCliente', coalesce(d.codigo_cliente, 'SIN CODIGO'),
        'cliente', coalesce(nullif(btrim(c.nombre), ''), nullif(btrim(d.cliente_wms), ''), 'SIN CLIENTE'),
        'canal', coalesce(nullif(btrim(c.canal), ''), 'SIN CANAL'),
        'tipo', coalesce(nullif(btrim(d.tipo), ''), 'SIN TIPO'),
        'curva', coalesce(nullif(btrim(d.curva), ''), 'SIN CURVA'),
        'temporada', null,
        'unidades', d.unidades,
        'grupos', coalesce(gr.nombres, '[]'::jsonb)) order by d.numero), '[]'::jsonb)
    into v_filas
    from public.despacho_propios d
    join public.marcas mk on mk.id = d.marca_id
    left join public.clientes c on c.codigo = d.codigo_cliente
    left join grupos gr on gr.codigo_cliente = d.codigo_cliente
    where d.marca_id in (select public.marcas_del_modulo('despacho'))
      and (p_marcas is null or d.marca_id = any (p_marcas))
      and nullif(btrim(d.remito), '') is null;
  end if;
  return jsonb_build_object('total_foto', v_total, 'filas', v_filas);
end;
$function$;
revoke all on function public.despacho_pendientes(text, uuid[]) from public, anon;
grant execute on function public.despacho_pendientes(text, uuid[]) to authenticated;
