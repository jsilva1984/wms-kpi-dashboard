-- =============================================================================
-- Pack and Hold (doc del Panel §7). Contrato: src/schemas/pack-hold/packHold.ts
-- Posición de rack de cada guía de franquicia en DP_INICIADO y planes para retirarla. Se escribe solo por RPC. No toca el WMS.
-- Bloqueos, siempre en este orden: config → planes por id → guías por cab_id → posiciones.
-- =============================================================================

/* ---------------- Módulo y permisos ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial', 'remanentes', 'exportaciones', 'expedicion', 'precios', 'ciclo', 'pack_hold']));

insert into public.permisos (clave, modulo, descripcion) values
  ('pack_hold.posiciones', 'pack_hold', 'Pack and Hold · Posiciones y guías: ver y exportar'),
  ('pack_hold.actualizar', 'pack_hold', 'Pack and Hold · Actualizar guías desde el WMS'),
  ('pack_hold.corregir',   'pack_hold', 'Pack and Hold · Registrar o liberar posiciones desde escritorio'),
  ('pack_hold.planes',     'pack_hold', 'Pack and Hold · Planes de recogida: crear y cancelar'),
  ('pack_hold.handheld',   'pack_hold', 'Pack and Hold · Handheld: ubicar y despachar'),
  ('pack_hold.zonas',      'pack_hold', 'Pack and Hold · Zonas habilitadas e importar layout'),
  ('pack_hold.eventos',    'pack_hold', 'Pack and Hold · Eventos: ver y exportar')
on conflict (clave) do nothing;

/* ---------------- Tablas ---------------- */

-- Una sola fila.
create table public.pack_hold_config (
  id          smallint primary key default 1 check (id = 1),
  leido_en    timestamptz,                                     -- última lectura completa del WMS
  layout_en   timestamptz,
  layout_por  text
);
insert into public.pack_hold_config (id) values (1);

create table public.pack_hold_layout (
  posicion    text primary key,                                -- sin espacios y en mayúsculas
  zona        text not null,
  nave        text
);
create index pack_hold_layout_zona_idx on public.pack_hold_layout (zona);

-- Zona sin fila = apagada.
create table public.pack_hold_zonas (
  zona             text primary key,
  habilitada       boolean not null default false,
  actualizado_por  text,
  actualizado_en   timestamptz not null default now()
);
insert into public.pack_hold_zonas (zona, habilitada) values ('RACK NAVE 2', true);

create table public.pack_hold_guias (
  cab_id          bigint primary key,
  numero          bigint not null,
  cliente         text not null,
  cliente_codigo  text,
  creada_en       timestamptz not null,
  cajas           integer not null check (cajas >= 0),
  unidades        integer not null check (unidades >= 0),
  detalle_cajas   integer check (detalle_cajas >= 0),          -- cajas que tenía al leer sus contenedores; null = sin leer
  estado          text not null default 'pendiente' check (estado in ('pendiente', 'retirada', 'despachada')),
  importada_en    timestamptz not null default now(),
  actualizada_en  timestamptz not null default now()
);
create index pack_hold_guias_pendientes_idx on public.pack_hold_guias (creada_en) where estado = 'pendiente';

create table public.pack_hold_contenedores (
  contenedor  text primary key,
  cab_id      bigint not null references public.pack_hold_guias (cab_id) on delete cascade,
  unidades    integer not null check (unidades >= 0),
  remito      text
);
create index pack_hold_contenedores_cab_idx on public.pack_hold_contenedores (cab_id);

-- Solo las ocupadas: posicion única = una guía por posición.
create table public.pack_hold_posiciones (
  posicion               text primary key,
  cab_id                 bigint not null references public.pack_hold_guias (cab_id),
  contenedor             text,
  registrada_en          timestamptz not null default now(),
  registrada_por         uuid references auth.users (id) on delete set null,
  registrada_por_nombre  text
);
create index pack_hold_posiciones_cab_idx on public.pack_hold_posiciones (cab_id);

create table public.pack_hold_planes (
  id                 bigint generated always as identity primary key,
  panel_id           bigint unique,                            -- id en el Panel: importar sin duplicar
  codigo             text not null unique,
  cliente_codigo     text,
  cliente            text not null,
  estado             text not null default 'pendiente' check (estado in ('pendiente', 'en_curso', 'completo', 'cancelado')),
  creado_por_nombre  text,
  creado_en          timestamptz not null default now(),
  cerrado_en         timestamptz
);
create index pack_hold_planes_activos_idx on public.pack_hold_planes (id) where estado in ('pendiente', 'en_curso');

create table public.pack_hold_plan_guias (
  plan_id     bigint not null references public.pack_hold_planes (id) on delete cascade,
  cab_id      bigint not null references public.pack_hold_guias (cab_id),
  primary key (plan_id, cab_id)
);
create index pack_hold_plan_guias_cab_idx on public.pack_hold_plan_guias (cab_id);

create table public.pack_hold_plan_posiciones (
  plan_id        bigint not null references public.pack_hold_planes (id) on delete cascade,
  posicion       text not null,
  cab_id         bigint not null references public.pack_hold_guias (cab_id),
  orden          integer not null,
  ok             boolean not null default false,
  ok_en          timestamptz,
  ok_por_nombre  text,                                         -- null con ok = la guía salió del WMS
  contenedor     text,
  primary key (plan_id, posicion)
);
create index pack_hold_plan_posiciones_cab_idx on public.pack_hold_plan_posiciones (cab_id);

create table public.pack_hold_eventos (
  id              bigint generated always as identity primary key,
  panel_id        bigint unique,
  tipo            text not null check (tipo in ('registrar_posicion', 'liberar_posicion', 'guia_despachada', 'crear_plan', 'cancelar_plan',
                    'plan_completo', 'recoger_posicion', 'zona_habilitada', 'zona_deshabilitada', 'layout_importado')),
  ok              boolean not null,
  mensaje         text,
  contenedor      text,
  guia            bigint,                                      -- número de guía
  posicion        text,
  plan            text,                                        -- código del plan
  usuario_id      uuid references auth.users (id) on delete set null,
  usuario_nombre  text,                                        -- null = lectura del WMS
  en              timestamptz not null default now()
);
create index pack_hold_eventos_en_idx on public.pack_hold_eventos (en desc);
create index pack_hold_eventos_usuario_idx on public.pack_hold_eventos (usuario_id, en);

/* ---------------- RLS: lectura con permiso; escritura solo por RPC ---------------- */

ALTER TABLE public.pack_hold_config          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_layout          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_zonas           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_guias           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_contenedores    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_posiciones      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_planes          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_plan_guias      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_plan_posiciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pack_hold_eventos         ENABLE ROW LEVEL SECURITY;

-- La misma política en las nueve tablas: cualquier permiso del módulo, menos eventos.
do $do$
declare t text;
begin
  foreach t in array array['config', 'layout', 'zonas', 'guias', 'contenedores', 'posiciones', 'planes', 'plan_guias', 'plan_posiciones'] loop
    execute format($sql$
      create policy pack_hold_%1$s_select on public.pack_hold_%1$s for select to authenticated using (
        (select public.tiene_permiso_alguna('pack_hold.posiciones')) or (select public.tiene_permiso_alguna('pack_hold.planes'))
        or (select public.tiene_permiso_alguna('pack_hold.handheld')) or (select public.tiene_permiso_alguna('pack_hold.corregir'))
        or (select public.tiene_permiso_alguna('pack_hold.actualizar')) or (select public.tiene_permiso_alguna('pack_hold.zonas')))
    $sql$, t);
  end loop;
end;
$do$;
create policy pack_hold_eventos_select on public.pack_hold_eventos
  for select to authenticated using ((select public.tiene_permiso_alguna('pack_hold.eventos')));

revoke all on public.pack_hold_config, public.pack_hold_layout, public.pack_hold_zonas, public.pack_hold_guias, public.pack_hold_contenedores,
  public.pack_hold_posiciones, public.pack_hold_planes, public.pack_hold_plan_guias, public.pack_hold_plan_posiciones, public.pack_hold_eventos
  from anon, authenticated;
grant select on public.pack_hold_config, public.pack_hold_layout, public.pack_hold_zonas, public.pack_hold_guias, public.pack_hold_contenedores,
  public.pack_hold_posiciones, public.pack_hold_planes, public.pack_hold_plan_guias, public.pack_hold_plan_posiciones, public.pack_hold_eventos
  to authenticated;

/* ---------------- Internas (no se otorgan a nadie) ---------------- */

-- Corta si el usuario no tiene ninguno de los permisos (sin el prefijo del módulo).
create or replace function public.pack_hold_exigir(variadic p_claves text[])
returns void language plpgsql stable security definer set search_path to '' as $function$
begin
  if not exists (select 1 from unnest(p_claves) as k(clave) where public.tiene_permiso_alguna('pack_hold.' || k.clave)) then
    raise exception 'SIN_PERMISO' using errcode = '42501',
      detail = format('Requiere pack_hold.%s.', array_to_string(p_claves, ' o pack_hold.'));
  end if;
end;
$function$;
revoke all on function public.pack_hold_exigir(text[]) from public, anon, authenticated;

-- Contenedor o posición: sin espacios y en mayúsculas.
create or replace function public.pack_hold_normalizar(p_codigo text)
returns text language sql immutable security definer set search_path to '' as $function$
  select upper(regexp_replace(coalesce(p_codigo, ''), '\s+', '', 'g'));
$function$;
revoke all on function public.pack_hold_normalizar(text) from public, anon, authenticated;

-- Igual, y corta si está vacío o es demasiado largo.
create or replace function public.pack_hold_codigo(p_codigo text, p_que text)
returns text language plpgsql immutable security definer set search_path to '' as $function$
declare v text := public.pack_hold_normalizar(p_codigo);
begin
  if length(v) not between 1 and 60 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023',
      detail = case when v = '' then format('Falta %s.', p_que) else format('Es demasiado largo: %s.', p_que) end;
  end if;
  return v;
end;
$function$;
revoke all on function public.pack_hold_codigo(text, text) from public, anon, authenticated;

create or replace function public.pack_hold_zona_nombre(p_zona text)
returns text language sql immutable security definer set search_path to '' as $function$
  select upper(btrim(regexp_replace(coalesce(p_zona, ''), '\s+', ' ', 'g')));
$function$;
revoke all on function public.pack_hold_zona_nombre(text) from public, anon, authenticated;

-- p_del_wms = lo hizo una lectura, no el usuario.
create or replace function public.pack_hold_evento(p_tipo text, p_ok boolean, p_mensaje text default null, p_contenedor text default null,
  p_guia bigint default null, p_posicion text default null, p_plan text default null, p_del_wms boolean default false)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := case when p_del_wms then null else (select auth.uid()) end;
begin
  insert into public.pack_hold_eventos (tipo, ok, mensaje, contenedor, guia, posicion, plan, usuario_id, usuario_nombre)
  values (p_tipo, p_ok, p_mensaje, p_contenedor, p_guia, p_posicion, p_plan, v_uid,
    case when not p_del_wms then coalesce(public.planificar_email(v_uid), 'Sin nombre') end);
end;
$function$;
revoke all on function public.pack_hold_evento(text, boolean, text, text, bigint, text, text, boolean) from public, anon, authenticated;

-- Arma el Resultado del contrato. p_cab null = no se sabe de qué guía es.
create or replace function public.pack_hold_resultado(p_ok boolean, p_codigo text, p_mensaje text, p_cab bigint, p_posicion text, p_hoy integer default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_guia public.pack_hold_guias%rowtype;
begin
  select * into v_guia from public.pack_hold_guias g where g.cab_id = p_cab;
  return jsonb_build_object('ok', p_ok, 'codigo', p_codigo, 'mensaje', p_mensaje, 'guia', v_guia.numero, 'cliente', v_guia.cliente,
    'posicion', p_posicion, 'posiciones', (select count(*) from public.pack_hold_posiciones p where p.cab_id = p_cab), 'hoy', p_hoy);
end;
$function$;
revoke all on function public.pack_hold_resultado(boolean, text, text, bigint, text, integer) from public, anon, authenticated;

-- Código del plan activo de la guía, o null.
create or replace function public.pack_hold_plan_de(p_cab bigint)
returns text language plpgsql security definer set search_path to '' as $function$
begin
  return (
    select pl.codigo from public.pack_hold_plan_guias pg join public.pack_hold_planes pl on pl.id = pg.plan_id
    where pg.cab_id = p_cab and pl.estado in ('pendiente', 'en_curso') limit 1
  );
end;
$function$;
revoke all on function public.pack_hold_plan_de(bigint) from public, anon, authenticated;

-- Si no le quedan posiciones, completa el plan (ya bloqueado): sus guías pasan a retirada y liberan sus posiciones.
create or replace function public.pack_hold_cerrar_plan(p_plan bigint, p_del_wms boolean)
returns boolean language plpgsql security definer set search_path to '' as $function$
declare v_codigo text;
begin
  if exists (select 1 from public.pack_hold_plan_posiciones pp where pp.plan_id = p_plan and not pp.ok) then
    return false;
  end if;
  update public.pack_hold_planes pl set estado = 'completo', cerrado_en = now()
  where pl.id = p_plan and pl.estado in ('pendiente', 'en_curso') returning pl.codigo into v_codigo;
  if not found then
    return false;
  end if;

  perform 1 from public.pack_hold_guias g
  where g.cab_id in (select pg.cab_id from public.pack_hold_plan_guias pg where pg.plan_id = p_plan)
  order by g.cab_id for update;
  delete from public.pack_hold_posiciones p
  where p.cab_id in (select pg.cab_id from public.pack_hold_plan_guias pg where pg.plan_id = p_plan);
  update public.pack_hold_guias g set estado = 'retirada', actualizada_en = now()
  where g.estado = 'pendiente' and g.cab_id in (select pg.cab_id from public.pack_hold_plan_guias pg where pg.plan_id = p_plan);

  perform public.pack_hold_evento('plan_completo', true, p_plan => v_codigo, p_del_wms => p_del_wms);
  return true;
end;
$function$;
revoke all on function public.pack_hold_cerrar_plan(bigint, boolean) from public, anon, authenticated;

/* ---------------- 1. Guardar una lectura del WMS ---------------- */

-- p_guias = franquicias en DP_INICIADO; p_detalles = contenedores de algunas guías.
-- Con p_desde es una lectura completa desde esa fecha: lo pendiente que no vino se da por despachado. Sin p_desde solo suma.
create or replace function public.pack_hold_guardar(p_leido_en timestamptz, p_desde timestamptz, p_guias jsonb, p_detalles jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_leido_en    timestamptz := least(p_leido_en, now());
  v_anterior    timestamptz;
  v_vinieron    bigint[];
  v_ids         bigint[];
  v_nuevas      integer := 0;
  v_despachadas bigint[] := '{}';
  v_liberadas   text;
  r             record;
begin
  perform public.pack_hold_exigir('actualizar', 'posiciones', 'planes', 'corregir', 'handheld');
  if p_leido_en is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta la hora de la lectura.';
  end if;
  if jsonb_typeof(p_guias) is distinct from 'array' or jsonb_typeof(p_detalles) is distinct from 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Las guías y los detalles tienen que venir en listas.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_guias) as e(v)
    where coalesce(e.v ->> 'cab_id', '') !~ '^[1-9][0-9]{0,17}$'
      or coalesce(e.v ->> 'numero', '') !~ '^[1-9][0-9]{0,17}$'
      or coalesce(btrim(e.v ->> 'cliente'), '') = ''
      or not coalesce(pg_input_is_valid(e.v ->> 'creada_en', 'timestamptz'), false)
      or coalesce(e.v ->> 'cajas', '') !~ '^[0-9]{1,9}$'
      or coalesce(e.v ->> 'unidades', '') !~ '^[0-9]{1,9}$'
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay guías incompletas.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_detalles) as e(v)
    where coalesce(e.v ->> 'cab_id', '') !~ '^[1-9][0-9]{0,17}$'
      or coalesce(e.v ->> 'cajas', '') !~ '^[0-9]{1,9}$'
      or jsonb_typeof(e.v -> 'contenedores') is distinct from 'array'
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay detalles de guía incompletos.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_detalles) as e(v) cross join lateral jsonb_array_elements(e.v -> 'contenedores') as k(v)
    where length(public.pack_hold_normalizar(k.v ->> 'contenedor')) not between 1 and 60
      or coalesce(k.v ->> 'unidades', '') !~ '^[0-9]{1,9}$'
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay contenedores incompletos.';
  end if;

  select coalesce(array_agg((e.v ->> 'cab_id')::bigint), '{}') into v_vinieron from jsonb_array_elements(p_guias) as e(v);
  select v_vinieron || coalesce(array_agg((e.v ->> 'cab_id')::bigint), '{}') into v_ids from jsonb_array_elements(p_detalles) as e(v);

  if p_desde is not null then
    select c.leido_en into v_anterior from public.pack_hold_config c where c.id = 1 for update;
    if v_anterior >= v_leido_en then
      return jsonb_build_object('nuevas', 0, 'despachadas', 0);        -- otra lectura más nueva ya se guardó
    end if;
    perform 1 from public.pack_hold_planes pl where pl.estado in ('pendiente', 'en_curso') order by pl.id for update;
    perform 1 from public.pack_hold_guias g where g.estado = 'pendiente' or g.cab_id = any (v_ids) order by g.cab_id for update;
  else
    perform 1 from public.pack_hold_guias g where g.cab_id = any (v_ids) order by g.cab_id for update;
  end if;

  with guardadas as (
    insert into public.pack_hold_guias as g (cab_id, numero, cliente, cliente_codigo, creada_en, cajas, unidades)
    select distinct on (f.cab_id) f.cab_id, f.numero, btrim(f.cliente), nullif(btrim(f.cliente_codigo), ''), f.creada_en, f.cajas, f.unidades
    from jsonb_to_recordset(p_guias) as f(cab_id bigint, numero bigint, cliente text, cliente_codigo text, creada_en timestamptz,
      cajas integer, unidades integer)
    order by f.cab_id
    on conflict (cab_id) do update set
      numero = excluded.numero, cliente = excluded.cliente, cliente_codigo = excluded.cliente_codigo, creada_en = excluded.creada_en,
      cajas = excluded.cajas, unidades = excluded.unidades, actualizada_en = now(),
      -- Volvió a DP_INICIADO: cuenta como recién importada, para que una lectura en curso no la cierre.
      estado = case when g.estado = 'despachada' then 'pendiente' else g.estado end,
      importada_en = case when g.estado = 'despachada' then now() else g.importada_en end
    returning (g.xmax = 0) as nueva                                    -- 0 = insertada, no actualizada
  )
  select count(*) filter (where x.nueva) into v_nuevas from guardadas x;

  if exists (
    select 1 from jsonb_array_elements(p_detalles) as e(v)
    where not exists (select 1 from public.pack_hold_guias g where g.cab_id = (e.v ->> 'cab_id')::bigint)
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay detalles de una guía que no está guardada.';
  end if;
  delete from public.pack_hold_contenedores c
  using jsonb_array_elements(p_detalles) as e(v) where c.cab_id = (e.v ->> 'cab_id')::bigint;
  insert into public.pack_hold_contenedores (contenedor, cab_id, unidades, remito)
  select distinct on (t.contenedor) t.contenedor, t.cab_id, t.unidades, t.remito
  from (
    select public.pack_hold_normalizar(k.v ->> 'contenedor') as contenedor, (e.v ->> 'cab_id')::bigint as cab_id,
      (k.v ->> 'unidades')::integer as unidades, nullif(btrim(k.v ->> 'remito'), '') as remito
    from jsonb_array_elements(p_detalles) as e(v) cross join lateral jsonb_array_elements(e.v -> 'contenedores') as k(v)
  ) t
  order by t.contenedor, t.cab_id desc
  on conflict (contenedor) do update set cab_id = excluded.cab_id, unidades = excluded.unidades, remito = excluded.remito;
  update public.pack_hold_guias g set detalle_cajas = (e.v ->> 'cajas')::integer
  from jsonb_array_elements(p_detalles) as e(v) where g.cab_id = (e.v ->> 'cab_id')::bigint;

  if p_desde is null then
    return jsonb_build_object('nuevas', v_nuevas, 'despachadas', 0);
  end if;

  -- Una lista vacía es más probable que sea una falla del WMS que un depósito sin guías: no cierra nada.
  if cardinality(v_vinieron) > 0 then
    for r in
      select g.cab_id, g.numero from public.pack_hold_guias g
      where g.estado = 'pendiente' and g.creada_en >= p_desde and g.importada_en < v_leido_en and g.cab_id <> all (v_vinieron)
      order by g.cab_id
    loop
      with borradas as (delete from public.pack_hold_posiciones p where p.cab_id = r.cab_id returning p.posicion)
      select string_agg(b.posicion, ', ' order by b.posicion) into v_liberadas from borradas b;
      update public.pack_hold_guias g set estado = 'despachada', actualizada_en = now() where g.cab_id = r.cab_id;
      update public.pack_hold_plan_posiciones pp set ok = true, ok_en = now()
      from public.pack_hold_planes pl
      where pl.id = pp.plan_id and pl.estado in ('pendiente', 'en_curso') and pp.cab_id = r.cab_id and not pp.ok;
      perform public.pack_hold_evento('guia_despachada', true,
        case when v_liberadas is null then 'No tenía posiciones.' else format('Liberó %s.', v_liberadas) end,
        p_guia => r.numero, p_del_wms => true);
      v_despachadas := v_despachadas || r.cab_id;
    end loop;

    for r in
      select pl.id from public.pack_hold_planes pl
      where pl.estado in ('pendiente', 'en_curso')
        and exists (select 1 from public.pack_hold_plan_guias pg where pg.plan_id = pl.id and pg.cab_id = any (v_despachadas))
      order by pl.id
    loop
      perform public.pack_hold_cerrar_plan(r.id, true);
    end loop;
  end if;

  update public.pack_hold_config c set leido_en = v_leido_en where c.id = 1;
  return jsonb_build_object('nuevas', v_nuevas, 'despachadas', cardinality(v_despachadas));
end;
$function$;
revoke all on function public.pack_hold_guardar(timestamptz, timestamptz, jsonb, jsonb) from public, anon;
grant execute on function public.pack_hold_guardar(timestamptz, timestamptz, jsonb, jsonb) to authenticated;

/* ---------------- 2 a 4. Contenedor, ubicar y liberar ---------------- */

-- De qué guía es un contenedor. No registra nada.
create or replace function public.pack_hold_contenedor(p_contenedor text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_contenedor text;
  v_guia       public.pack_hold_guias%rowtype;
  v_plan       text;
begin
  perform public.pack_hold_exigir('handheld', 'corregir');
  v_contenedor := public.pack_hold_codigo(p_contenedor, 'el contenedor');
  select g.* into v_guia from public.pack_hold_contenedores c join public.pack_hold_guias g on g.cab_id = c.cab_id
  where c.contenedor = v_contenedor;
  if not found then
    return public.pack_hold_resultado(false, 'contenedor_desconocido', format('No se encontró el contenedor %s.', v_contenedor), null, null);
  end if;
  if v_guia.estado <> 'pendiente' then
    return public.pack_hold_resultado(false, 'guia_no_pendiente', format('La guía %s ya fue %s.', v_guia.numero, v_guia.estado), v_guia.cab_id, null);
  end if;
  v_plan := public.pack_hold_plan_de(v_guia.cab_id);
  if v_plan is not null then
    return public.pack_hold_resultado(false, 'guia_en_plan', format('La guía %s está en el plan %s.', v_guia.numero, v_plan), v_guia.cab_id, null);
  end if;
  return public.pack_hold_resultado(true, 'contenedor', format('Guía %s.', v_guia.numero), v_guia.cab_id, null);
end;
$function$;
revoke all on function public.pack_hold_contenedor(text) from public, anon;
grant execute on function public.pack_hold_contenedor(text) to authenticated;

-- Registra la posición de la guía del contenedor.
create or replace function public.pack_hold_ubicar(p_contenedor text, p_posicion text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_uid        uuid := (select auth.uid());
  v_contenedor text;
  v_posicion   text;
  v_guia       public.pack_hold_guias%rowtype;
  v_zona       text;
  v_habilitada boolean;
  v_plan       text;
  v_ocupa      bigint;
  v_ocupa_num  bigint;
  v_codigo     text;
  v_mensaje    text;
  v_ok         boolean;
  v_hoy        integer;
begin
  perform public.pack_hold_exigir('handheld', 'corregir');
  v_contenedor := public.pack_hold_codigo(p_contenedor, 'el contenedor');
  v_posicion := public.pack_hold_codigo(p_posicion, 'la posición');

  -- Con la guía bloqueada no puede entrar a un plan ni despacharse mientras tanto.
  select g.* into v_guia from public.pack_hold_guias g
  where g.cab_id = (select c.cab_id from public.pack_hold_contenedores c where c.contenedor = v_contenedor) for update;
  select l.zona, coalesce(z.habilitada, false) into v_zona, v_habilitada
  from public.pack_hold_layout l left join public.pack_hold_zonas z on z.zona = l.zona where l.posicion = v_posicion;
  v_plan := public.pack_hold_plan_de(v_guia.cab_id);

  if v_guia.cab_id is null then
    v_codigo := 'contenedor_desconocido';
    v_mensaje := format('No se encontró el contenedor %s.', v_contenedor);
  elsif v_guia.estado <> 'pendiente' then
    v_codigo := 'guia_no_pendiente';
    v_mensaje := format('La guía %s ya fue %s.', v_guia.numero, v_guia.estado);
  elsif v_zona is null then
    v_codigo := 'posicion_invalida';
    v_mensaje := format('%s no existe en el layout.', v_posicion);
  elsif not v_habilitada then
    v_codigo := 'zona_no_habilitada';
    v_mensaje := format('%s es de la zona %s, que no está habilitada.', v_posicion, v_zona);
  elsif v_plan is not null then
    v_codigo := 'guia_en_plan';
    v_mensaje := format('La guía %s está en el plan %s. No se puede ubicar.', v_guia.numero, v_plan);
  else
    insert into public.pack_hold_posiciones (posicion, cab_id, contenedor, registrada_por, registrada_por_nombre)
    values (v_posicion, v_guia.cab_id, v_contenedor, v_uid, public.planificar_email(v_uid))
    on conflict (posicion) do nothing;
    if found then
      v_codigo := 'registrada';
      v_mensaje := format('Guía %s en %s.', v_guia.numero, v_posicion);
    else
      select p.cab_id, g.numero into v_ocupa, v_ocupa_num
      from public.pack_hold_posiciones p join public.pack_hold_guias g on g.cab_id = p.cab_id where p.posicion = v_posicion;
      if v_ocupa = v_guia.cab_id then
        v_codigo := 'ya_registrada';
        v_mensaje := format('La guía %s ya estaba en %s.', v_guia.numero, v_posicion);
      else
        v_codigo := 'posicion_ocupada';
        -- Sin guía: la liberaron justo en este momento.
        v_mensaje := case when v_ocupa is null then format('%s se acaba de liberar. Escaneala de nuevo.', v_posicion)
          else format('%s está ocupada por la guía %s.', v_posicion, v_ocupa_num) end;
      end if;
    end if;
  end if;

  v_ok := v_codigo in ('registrada', 'ya_registrada');
  -- Repetir una lectura no cambia nada: sin evento, así tampoco suma en "hoy".
  if v_codigo <> 'ya_registrada' then
    perform public.pack_hold_evento('registrar_posicion', v_ok, case when not v_ok then v_mensaje end, v_contenedor, v_guia.numero, v_posicion);
  end if;
  select count(*) into v_hoy from public.pack_hold_eventos e
  where e.usuario_id = v_uid and e.tipo = 'registrar_posicion' and e.ok
    and e.en >= date_trunc('day', now() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires';
  return public.pack_hold_resultado(v_ok, v_codigo, v_mensaje, v_guia.cab_id, v_posicion, v_hoy);
end;
$function$;
revoke all on function public.pack_hold_ubicar(text, text) from public, anon;
grant execute on function public.pack_hold_ubicar(text, text) to authenticated;

create or replace function public.pack_hold_liberar(p_posicion text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_posicion text;
  v_guia     public.pack_hold_guias%rowtype;
  v_plan     text;
  v_codigo   text;
  v_mensaje  text;
  v_ok       boolean;
begin
  perform public.pack_hold_exigir('corregir');
  v_posicion := public.pack_hold_codigo(p_posicion, 'la posición');
  select g.* into v_guia from public.pack_hold_guias g
  where g.cab_id = (select p.cab_id from public.pack_hold_posiciones p where p.posicion = v_posicion) for update;
  v_plan := public.pack_hold_plan_de(v_guia.cab_id);

  if v_plan is not null then
    v_codigo := 'guia_en_plan';
    v_mensaje := format('La guía %s está en el plan %s. No se puede liberar.', v_guia.numero, v_plan);
  else
    delete from public.pack_hold_posiciones p where p.posicion = v_posicion and p.cab_id = v_guia.cab_id;
    if found then
      v_codigo := 'liberada';
      v_mensaje := format('%s quedó libre.', v_posicion);
    else
      v_guia := null;                                                  -- estaba libre, o se liberó mientras esperaba
      v_codigo := 'posicion_libre';
      v_mensaje := format('%s ya está libre.', v_posicion);
    end if;
  end if;

  v_ok := v_codigo = 'liberada';
  perform public.pack_hold_evento('liberar_posicion', v_ok, case when not v_ok then v_mensaje end, p_guia => v_guia.numero,
    p_posicion => v_posicion, p_plan => v_plan);
  return public.pack_hold_resultado(v_ok, v_codigo, v_mensaje, v_guia.cab_id, v_posicion);
end;
$function$;
revoke all on function public.pack_hold_liberar(text) from public, anon;
grant execute on function public.pack_hold_liberar(text) to authenticated;

/* ---------------- 5 a 7. Planes ---------------- */

create or replace function public.pack_hold_plan_crear(p_cabs bigint[])
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_cabs       bigint[];
  v_cliente    text;
  v_cliente_c  text;
  v_base       text;
  v_codigo     text;
  v_n          integer := 1;
  v_id         bigint;
  v_posiciones integer;
  r            record;
begin
  perform public.pack_hold_exigir('planes');
  select array_agg(distinct x.cab) into v_cabs from unnest(p_cabs) as x(cab) where x.cab is not null;
  if v_cabs is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Elegí al menos una guía.';
  end if;
  if cardinality(v_cabs) > 100 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hasta 100 guías por plan.';
  end if;

  -- La config serializa: dos planes a la vez no repiten código, y una lectura del WMS no se cruza con un plan nuevo.
  perform 1 from public.pack_hold_config c where c.id = 1 for update;
  perform 1 from public.pack_hold_guias g where g.cab_id = any (v_cabs) order by g.cab_id for update;

  if (select count(*) from public.pack_hold_guias g where g.cab_id = any (v_cabs)) < cardinality(v_cabs) then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'Alguna de las guías no existe. Actualizá la lista.';
  end if;
  for r in
    select g.numero, g.estado, public.pack_hold_plan_de(g.cab_id) as plan,
      exists (select 1 from public.pack_hold_posiciones p where p.cab_id = g.cab_id) as ubicada
    from public.pack_hold_guias g where g.cab_id = any (v_cabs) order by g.numero
  loop
    if r.estado <> 'pendiente' then
      raise exception 'CONFLICTO' using errcode = 'P0001', detail = format('La guía %s ya fue %s.', r.numero, r.estado);
    elsif r.plan is not null then
      raise exception 'CONFLICTO' using errcode = 'P0001', detail = format('La guía %s ya está en el plan %s.', r.numero, r.plan);
    elsif not r.ubicada then
      raise exception 'CONFLICTO' using errcode = 'P0001', detail = format('La guía %s no tiene posiciones.', r.numero);
    end if;
  end loop;
  if (select count(distinct coalesce(g.cliente_codigo, g.cliente)) from public.pack_hold_guias g where g.cab_id = any (v_cabs)) > 1 then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'Las guías del plan tienen que ser de un solo cliente.';
  end if;

  select g.cliente, g.cliente_codigo into v_cliente, v_cliente_c
  from public.pack_hold_guias g where g.cab_id = any (v_cabs) order by g.cab_id limit 1;
  v_base := upper(translate(regexp_replace(v_cliente, '^\s*[0-9]+\s*', ''),
    'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ', 'aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC'));
  v_base := btrim(left(btrim(regexp_replace(v_base, '[^A-Z0-9]+', '-', 'g'), '-'), 30), '-');
  v_base := 'PH-' || coalesce(nullif(v_base, ''), v_cliente_c, 'CLIENTE');
  v_codigo := v_base;
  while exists (select 1 from public.pack_hold_planes pl where pl.codigo = v_codigo) loop
    v_n := v_n + 1;
    v_codigo := v_base || '-' || v_n;
  end loop;

  insert into public.pack_hold_planes as pl (codigo, cliente_codigo, cliente, creado_por_nombre)
  values (v_codigo, v_cliente_c, v_cliente, public.planificar_email((select auth.uid())))
  returning pl.id into v_id;
  insert into public.pack_hold_plan_guias (plan_id, cab_id) select v_id, x.cab from unnest(v_cabs) as x(cab);
  insert into public.pack_hold_plan_posiciones (plan_id, posicion, cab_id, orden)
  select v_id, p.posicion, p.cab_id, row_number() over (order by p.posicion collate "C")
  from public.pack_hold_posiciones p where p.cab_id = any (v_cabs);
  get diagnostics v_posiciones = row_count;

  perform public.pack_hold_evento('crear_plan', true, format('Guías: %s. Posiciones: %s.', cardinality(v_cabs), v_posiciones), p_plan => v_codigo);
  return jsonb_build_object('id', v_id, 'codigo', v_codigo);
end;
$function$;
revoke all on function public.pack_hold_plan_crear(bigint[]) from public, anon;
grant execute on function public.pack_hold_plan_crear(bigint[]) to authenticated;

-- Las posiciones siguen ocupadas, también las que ya se habían recogido.
create or replace function public.pack_hold_plan_cancelar(p_id bigint)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_plan public.pack_hold_planes%rowtype;
begin
  perform public.pack_hold_exigir('planes');
  select * into v_plan from public.pack_hold_planes pl where pl.id = p_id for update;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe el plan.';
  end if;
  if v_plan.estado not in ('pendiente', 'en_curso') then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = format('El plan %s ya está %s.', v_plan.codigo, v_plan.estado);
  end if;
  update public.pack_hold_planes pl set estado = 'cancelado', cerrado_en = now() where pl.id = p_id;
  perform public.pack_hold_evento('cancelar_plan', true, p_plan => v_plan.codigo);
end;
$function$;
revoke all on function public.pack_hold_plan_cancelar(bigint) from public, anon;
grant execute on function public.pack_hold_plan_cancelar(bigint) to authenticated;

-- Retira una posición del plan: vale cualquier contenedor de su guía.
create or replace function public.pack_hold_recoger(p_plan bigint, p_posicion text, p_contenedor text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_contenedor text;
  v_posicion   text;
  v_plan       public.pack_hold_planes%rowtype;
  v_pp         public.pack_hold_plan_posiciones%rowtype;
  v_cab        bigint;
  v_numero     bigint;
  v_codigo     text;
  v_mensaje    text;
  v_ok         boolean := false;
begin
  perform public.pack_hold_exigir('handheld');
  v_posicion := public.pack_hold_codigo(p_posicion, 'la posición');
  v_contenedor := public.pack_hold_codigo(p_contenedor, 'el contenedor');
  select * into v_plan from public.pack_hold_planes pl where pl.id = p_plan for update;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe el plan.';
  end if;
  select * into v_pp from public.pack_hold_plan_posiciones pp where pp.plan_id = p_plan and pp.posicion = v_posicion;
  select g.numero into v_numero from public.pack_hold_guias g where g.cab_id = v_pp.cab_id;
  select c.cab_id into v_cab from public.pack_hold_contenedores c where c.contenedor = v_contenedor;

  if v_plan.estado not in ('pendiente', 'en_curso') then
    v_codigo := 'plan_no_activo';
    v_mensaje := format('El plan %s ya está %s.', v_plan.codigo, v_plan.estado);
  elsif v_pp.posicion is null then
    v_codigo := 'posicion_no_en_plan';
    v_mensaje := format('%s no es de este plan.', v_posicion);
  elsif v_pp.ok then
    v_codigo := 'posicion_ya_recogida';
    v_mensaje := format('%s ya se recogió.', v_posicion);
  elsif v_cab is null then
    v_codigo := 'contenedor_desconocido';
    v_mensaje := format('No se encontró el contenedor %s. No lo retires.', v_contenedor);
  elsif v_cab <> v_pp.cab_id then
    v_codigo := 'contenedor_otra_guia';
    v_mensaje := 'Ese contenedor es de otra guía. No lo retires.';
  else
    v_ok := true;
    update public.pack_hold_plan_posiciones pp
    set ok = true, ok_en = now(), ok_por_nombre = public.planificar_email((select auth.uid())), contenedor = v_contenedor
    where pp.plan_id = p_plan and pp.posicion = v_posicion;
    update public.pack_hold_planes pl set estado = 'en_curso' where pl.id = p_plan and pl.estado = 'pendiente';
  end if;

  perform public.pack_hold_evento('recoger_posicion', v_ok, v_mensaje, v_contenedor, v_numero, v_posicion, v_plan.codigo);
  if v_ok then
    if public.pack_hold_cerrar_plan(p_plan, false) then
      v_codigo := 'plan_completo';
      v_mensaje := format('Plan %s completo.', v_plan.codigo);
    else
      v_codigo := 'recogida';
      v_mensaje := format('%s recogida. Faltan: %s.', v_posicion,
        (select count(*) from public.pack_hold_plan_posiciones pp where pp.plan_id = p_plan and not pp.ok));
    end if;
  end if;
  return public.pack_hold_resultado(v_ok, v_codigo, v_mensaje, v_pp.cab_id, v_posicion);
end;
$function$;
revoke all on function public.pack_hold_recoger(bigint, text, text) from public, anon;
grant execute on function public.pack_hold_recoger(bigint, text, text) to authenticated;

/* ---------------- 8 a 10. Zonas y layout ---------------- */

create or replace function public.pack_hold_zona(p_zona text, p_habilitada boolean)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_zona text := public.pack_hold_zona_nombre(p_zona);
begin
  perform public.pack_hold_exigir('zonas');
  if v_zona = '' or p_habilitada is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta la zona o si queda habilitada.';
  end if;
  if not exists (select 1 from public.pack_hold_layout l where l.zona = v_zona) then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = format('La zona %s no está en el layout.', v_zona);
  end if;
  insert into public.pack_hold_zonas (zona, habilitada, actualizado_por)
  values (v_zona, p_habilitada, public.planificar_email((select auth.uid())))
  on conflict (zona) do update set habilitada = excluded.habilitada, actualizado_por = excluded.actualizado_por, actualizado_en = now();
  perform public.pack_hold_evento(case when p_habilitada then 'zona_habilitada' else 'zona_deshabilitada' end, true, v_zona);
end;
$function$;
revoke all on function public.pack_hold_zona(text, boolean) from public, anon;
grant execute on function public.pack_hold_zona(text, boolean) to authenticated;

-- Reemplaza el layout completo. p_filas = [[posicion, zona, nave], …]. Las posiciones ocupadas no se tocan.
create or replace function public.pack_hold_layout_importar(p_filas jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_posiciones integer;
  v_zonas      integer;
begin
  perform public.pack_hold_exigir('zonas');
  if jsonb_typeof(p_filas) is distinct from 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El layout tiene que venir en una lista.';
  end if;
  if jsonb_array_length(p_filas) > 60000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El archivo tiene demasiadas posiciones (máximo 60000).';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_filas) as e(v)
    where jsonb_typeof(e.v) <> 'array'
      or coalesce(length(btrim(e.v ->> 0)), 0) not between 1 and 60
      or coalesce(length(btrim(e.v ->> 1)), 0) not between 1 and 80
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay filas sin posición o sin zona.';
  end if;

  -- Mismas reglas que pack_hold_normalizar y pack_hold_zona_nombre, escritas acá: llamarlas por fila tarda varios segundos.
  perform 1 from public.pack_hold_config c where c.id = 1 for update;
  -- El where es a propósito: la API de Supabase rechaza un delete sin where.
  delete from public.pack_hold_layout l where l.posicion is not null;
  insert into public.pack_hold_layout (posicion, zona, nave)
  select distinct on (t.posicion) t.posicion, t.zona, t.nave
  from (
    select upper(regexp_replace(e.v ->> 0, '\s+', '', 'g')) as posicion,
      upper(btrim(regexp_replace(e.v ->> 1, '\s+', ' ', 'g'))) as zona,
      nullif(btrim(e.v ->> 2), '') as nave, e.orden
    from jsonb_array_elements(p_filas) with ordinality as e(v, orden)
  ) t
  where t.zona <> 'LOLEA'                                              -- es de otro módulo del Panel
  order by t.posicion, t.orden desc;
  get diagnostics v_posiciones = row_count;
  if v_posiciones = 0 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El archivo no tiene posiciones.';
  end if;
  select count(distinct l.zona) into v_zonas from public.pack_hold_layout l;

  update public.pack_hold_config c set layout_en = now(), layout_por = public.planificar_email((select auth.uid())) where c.id = 1;
  perform public.pack_hold_evento('layout_importado', true, format('Posiciones: %s. Zonas: %s.', v_posiciones, v_zonas));
  return jsonb_build_object('posiciones', v_posiciones, 'zonas', v_zonas, 'ocupadasSinLayout', (
    select coalesce(jsonb_agg(p.posicion order by p.posicion), '[]'::jsonb) from public.pack_hold_posiciones p
    where not exists (select 1 from public.pack_hold_layout l where l.posicion = p.posicion)
  ));
end;
$function$;
revoke all on function public.pack_hold_layout_importar(jsonb) from public, anon;
grant execute on function public.pack_hold_layout_importar(jsonb) to authenticated;

create or replace function public.pack_hold_zonas_resumen()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  perform public.pack_hold_exigir('zonas');
  return (
    select coalesce(jsonb_agg(jsonb_build_object('zona', t.zona, 'habilitada', t.habilitada, 'posiciones', t.posiciones, 'ocupadas', t.ocupadas)
      order by t.habilitada desc, t.zona), '[]'::jsonb)
    from (
      select l.zona, coalesce(z.habilitada, false) as habilitada, count(*) as posiciones, count(p.posicion) as ocupadas
      from public.pack_hold_layout l
      left join public.pack_hold_zonas z on z.zona = l.zona
      left join public.pack_hold_posiciones p on p.posicion = l.posicion
      group by l.zona, z.habilitada
    ) t
  );
end;
$function$;
revoke all on function public.pack_hold_zonas_resumen() from public, anon;
grant execute on function public.pack_hold_zonas_resumen() to authenticated;
