-- =============================================================================
-- BORRADOR: Ingesta a demanda desde el WMS (Fase F2) — Status Prep No Ecom / Ecom
--
-- Modelo:
--   * Tablas VIGENTES (lo que lee el dashboard), una por endpoint del WMS:
--       noecom -> grupo_pedidos, tiendas_destino, grupo_tienda_pedidos
--       ecom   -> pedidos_ecom
--     Cada fila tiene marca_id (resuelto por marcas.nombre_wms = btrim(seller);
--     desconocidos -> marca tipo 'sin_seller') e ingesta_id (ejecución que la cargó).
--     RLS: solo lectura, filtrada por public.marcas_del_modulo(<modulo>).
--   * Tablas STAGING public.ingesta_staging_<tabla>: reciben los lotes crudos de
--     una ejecución. RLS activa SIN políticas y sin grants para la app: solo las
--     RPC SECURITY DEFINER las tocan.
--   * public.ingesta_ejecuciones: bitácora/estado de cada lectura. Como máximo
--     una 'en_curso' por módulo (índice único parcial + advisory lock).
--   * Flujo de RPCs (contrato src/schemas/ingesta/ingesta.ts):
--       1. ingesta_iniciar(modulo)              -> uuid de ejecución
--       2. ingesta_progreso(id, paso)           (opcional, texto de avance)
--       3. ingesta_cargar_lote(id, tabla, filas) en lotes (máx 5.000 filas)
--       4. ingesta_confirmar(id, esperadas)     -> swap atómico staging -> vigente
--       Ante error: ingesta_fallar(id, mensaje); la tabla vigente no se toca.
--   * Errores: raise exception '<CODIGO>' (el servidor busca el código en message):
--       DATOS_INVALIDOS (22023), SIN_PERMISO (42501), EN_CURSO (P0001, detail = id),
--       MUY_PRONTO (P0001, detail = segundos), EJECUCION_INVALIDA (P0001),
--       SIN_DATOS (P0001), CONTEO_DISTINTO (P0001), ERROR_INTERNO (P0001).
--
-- Contrato de origen: src/schemas/ingesta/ingesta.ts
-- Requisito: migraciones 20261209122019_tenancy.sql, 20261209123135_grants_tenancy.sql,
--            20261209124854_admin.sql (perfiles.email).
-- Recordatorio del proyecto: las tablas nuevas de `public` NO reciben grants útiles
-- para authenticated (y sí TRUNCATE/REFERENCES/TRIGGER): todo grant es explícito.
--
-- Nota sobre la regla "id uuid + created_at": se aplica a TODAS las tablas,
-- incluidas las staging (id uuid default gen_random_uuid(), created_at default now()).
--
-- Estado: aplicada (20261209134721_ingesta).
-- Script re-ejecutable (idempotente donde es razonable).
-- =============================================================================


-- =============================================================================
-- 1. Tablas VIGENTES
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1.1 public.grupo_pedidos (pedido/find_resumen_grupo_by)
-- -----------------------------------------------------------------------------
create table if not exists public.grupo_pedidos (
  id              uuid primary key default gen_random_uuid(),
  marca_id        uuid not null references public.marcas (id) on delete restrict,
  ingesta_id      uuid not null,
  tipo            text,
  pedido          text not null,
  nombre_pedido   text,
  grupo           text,
  sector          text,
  uni             integer not null default 0,
  uni_plan        integer not null default 0,
  uni_pick        integer not null default 0,
  uni_sep         integer not null default 0,
  uni_pend        integer not null default 0,
  seller          text,
  estado_pedido   text,
  fecha_creacion  date,
  ooll_asignado   text,
  es_retira       text,
  created_at      timestamptz not null default now()
);

create index if not exists grupo_pedidos_marca_fecha_idx
  on public.grupo_pedidos (marca_id, fecha_creacion);
create index if not exists grupo_pedidos_pedido_idx
  on public.grupo_pedidos (pedido);

comment on table public.grupo_pedidos is
  'Vigente No Ecom: 1 fila = pedido + grupo de mercadería. Se reemplaza completa en cada ingesta OK.';
comment on column public.grupo_pedidos.marca_id is 'Marca resuelta por marcas.nombre_wms = btrim(seller); desconocidos -> SIN SELLER.';
comment on column public.grupo_pedidos.ingesta_id is 'ingesta_ejecuciones.id que cargó la fila.';
comment on column public.grupo_pedidos.seller is 'razon_social cruda del WMS.';

-- -----------------------------------------------------------------------------
-- 1.2 public.tiendas_destino (pedido/find_resumen_tienda_by)
-- -----------------------------------------------------------------------------
create table if not exists public.tiendas_destino (
  id               uuid primary key default gen_random_uuid(),
  marca_id         uuid not null references public.marcas (id) on delete restrict,
  ingesta_id       uuid not null,
  tipo             text,
  tracking_pedido  text,
  pedido           text not null,
  nombre_pedido    text,
  tiendas_destino  text,
  sector           text,
  uni              integer not null default 0,
  uni_plan         integer not null default 0,
  uni_pick         integer not null default 0,
  uni_sep          integer not null default 0,
  uni_pend         integer not null default 0,
  seller           text,
  estado_pedido    text,
  fecha_creacion   date,
  ooll_asignado    text,
  created_at       timestamptz not null default now()
);

create index if not exists tiendas_destino_marca_fecha_idx
  on public.tiendas_destino (marca_id, fecha_creacion);
create index if not exists tiendas_destino_pedido_idx
  on public.tiendas_destino (pedido);
create index if not exists tiendas_destino_tiendas_destino_idx
  on public.tiendas_destino (tiendas_destino);

comment on table public.tiendas_destino is
  'Vigente No Ecom: 1 fila = pedido + tienda destino. Se reemplaza completa en cada ingesta OK.';
comment on column public.tiendas_destino.marca_id is 'Marca resuelta por marcas.nombre_wms = btrim(seller); desconocidos -> SIN SELLER.';
comment on column public.tiendas_destino.ingesta_id is 'ingesta_ejecuciones.id que cargó la fila.';
comment on column public.tiendas_destino.seller is 'razon_social cruda del WMS.';

-- -----------------------------------------------------------------------------
-- 1.3 public.grupo_tienda_pedidos (pedido/find_resumen_grupo_tienda_by)
-- -----------------------------------------------------------------------------
create table if not exists public.grupo_tienda_pedidos (
  id              uuid primary key default gen_random_uuid(),
  marca_id        uuid not null references public.marcas (id) on delete restrict,
  ingesta_id      uuid not null,
  tipo            text,
  pedido          text not null,
  nombre_pedido   text,
  grupo           text,
  sector          text,
  uni             integer not null default 0,
  uni_plan        integer not null default 0,
  uni_pick        integer not null default 0,
  uni_sep         integer not null default 0,
  uni_pend        integer not null default 0,
  seller          text,
  estado_pedido   text,
  fecha_creacion  date,
  ooll_asignado   text,
  es_retira       text,
  tienda          text,
  created_at      timestamptz not null default now()
);

create index if not exists grupo_tienda_pedidos_marca_fecha_idx
  on public.grupo_tienda_pedidos (marca_id, fecha_creacion);
create index if not exists grupo_tienda_pedidos_pedido_idx
  on public.grupo_tienda_pedidos (pedido);
create index if not exists grupo_tienda_pedidos_tienda_idx
  on public.grupo_tienda_pedidos (tienda);

comment on table public.grupo_tienda_pedidos is
  'Vigente No Ecom: 1 fila = pedido + grupo + tienda. Se reemplaza completa en cada ingesta OK.';
comment on column public.grupo_tienda_pedidos.marca_id is 'Marca resuelta por marcas.nombre_wms = btrim(seller); desconocidos -> SIN SELLER.';
comment on column public.grupo_tienda_pedidos.ingesta_id is 'ingesta_ejecuciones.id que cargó la fila.';
comment on column public.grupo_tienda_pedidos.seller is 'razon_social cruda del WMS.';

-- -----------------------------------------------------------------------------
-- 1.4 public.pedidos_ecom (pedido/find_by tipo_orden=ECOM)
-- -----------------------------------------------------------------------------
create table if not exists public.pedidos_ecom (
  id                uuid primary key default gen_random_uuid(),
  marca_id          uuid not null references public.marcas (id) on delete restrict,
  ingesta_id        uuid not null,
  tipo              text,
  canal             text,
  tracking_pedido   text,
  pedido            text not null,
  nombre_pedido     text,
  piso              text,
  sector            text,
  sectores          text,
  uni               integer not null default 0,
  uni_plan          integer not null default 0,
  uni_pick          integer not null default 0,
  uni_sep           integer not null default 0,
  uni_pend          integer not null default 0,
  uni_nc            integer not null default 0,
  seller            text,
  estado_pedido     text,
  cancelado         text,
  sd                text,
  tienda_destino    text,
  fecha_creacion    date,
  tracking_paquete  text,
  estado_paquete    text,
  ooll_asignado     text,
  patente_dist      text,
  sucursal          text,
  created_at        timestamptz not null default now()
);

create index if not exists pedidos_ecom_marca_fecha_idx
  on public.pedidos_ecom (marca_id, fecha_creacion);
create index if not exists pedidos_ecom_pedido_idx
  on public.pedidos_ecom (pedido);

comment on table public.pedidos_ecom is
  'Vigente Ecom: 1 fila = pedido. Se reemplaza completa en cada ingesta OK.';
comment on column public.pedidos_ecom.marca_id is 'Marca resuelta por marcas.nombre_wms = btrim(seller); desconocidos -> SIN SELLER.';
comment on column public.pedidos_ecom.ingesta_id is 'ingesta_ejecuciones.id que cargó la fila.';
comment on column public.pedidos_ecom.seller is 'razon_social cruda del WMS.';
comment on column public.pedidos_ecom.cancelado is '''true'' / ''false'' como texto, tal cual el WMS.';

-- -----------------------------------------------------------------------------
-- 1.5 RLS + grants de las vigentes (solo lectura por marca del módulo)
-- -----------------------------------------------------------------------------
alter table public.grupo_pedidos        enable row level security;
alter table public.tiendas_destino      enable row level security;
alter table public.grupo_tienda_pedidos enable row level security;
alter table public.pedidos_ecom         enable row level security;

drop policy if exists "grupo_pedidos_select_marca" on public.grupo_pedidos;
create policy "grupo_pedidos_select_marca"
  on public.grupo_pedidos
  for select
  to authenticated
  using (marca_id in (select public.marcas_del_modulo('noecom')));

drop policy if exists "tiendas_destino_select_marca" on public.tiendas_destino;
create policy "tiendas_destino_select_marca"
  on public.tiendas_destino
  for select
  to authenticated
  using (marca_id in (select public.marcas_del_modulo('noecom')));

drop policy if exists "grupo_tienda_pedidos_select_marca" on public.grupo_tienda_pedidos;
create policy "grupo_tienda_pedidos_select_marca"
  on public.grupo_tienda_pedidos
  for select
  to authenticated
  using (marca_id in (select public.marcas_del_modulo('noecom')));

drop policy if exists "pedidos_ecom_select_marca" on public.pedidos_ecom;
create policy "pedidos_ecom_select_marca"
  on public.pedidos_ecom
  for select
  to authenticated
  using (marca_id in (select public.marcas_del_modulo('ecom')));
-- Sin políticas de escritura: solo ingesta_confirmar (security definer) escribe.

revoke all on public.grupo_pedidos, public.tiendas_destino,
              public.grupo_tienda_pedidos, public.pedidos_ecom
  from anon, authenticated;
grant select on public.grupo_pedidos, public.tiendas_destino,
                public.grupo_tienda_pedidos, public.pedidos_ecom
  to authenticated;
grant all on public.grupo_pedidos, public.tiendas_destino,
             public.grupo_tienda_pedidos, public.pedidos_ecom
  to service_role;


-- =============================================================================
-- 2. Tablas STAGING (solo accesibles vía RPC security definer)
-- =============================================================================
-- Mismas columnas del contrato que la vigente (sin marca_id). id/created_at
-- tienen default: las RPC insertan con lista de columnas explícita.

create table if not exists public.ingesta_staging_grupo_pedidos (
  id              uuid primary key default gen_random_uuid(),
  ingesta_id      uuid not null,
  tipo            text,
  pedido          text not null,
  nombre_pedido   text,
  grupo           text,
  sector          text,
  uni             integer not null default 0,
  uni_plan        integer not null default 0,
  uni_pick        integer not null default 0,
  uni_sep         integer not null default 0,
  uni_pend        integer not null default 0,
  seller          text,
  estado_pedido   text,
  fecha_creacion  date,
  ooll_asignado   text,
  es_retira       text,
  created_at      timestamptz not null default now()
);

create table if not exists public.ingesta_staging_tiendas_destino (
  id               uuid primary key default gen_random_uuid(),
  ingesta_id       uuid not null,
  tipo             text,
  tracking_pedido  text,
  pedido           text not null,
  nombre_pedido    text,
  tiendas_destino  text,
  sector           text,
  uni              integer not null default 0,
  uni_plan         integer not null default 0,
  uni_pick         integer not null default 0,
  uni_sep          integer not null default 0,
  uni_pend         integer not null default 0,
  seller           text,
  estado_pedido    text,
  fecha_creacion   date,
  ooll_asignado    text,
  created_at       timestamptz not null default now()
);

create table if not exists public.ingesta_staging_grupo_tienda_pedidos (
  id              uuid primary key default gen_random_uuid(),
  ingesta_id      uuid not null,
  tipo            text,
  pedido          text not null,
  nombre_pedido   text,
  grupo           text,
  sector          text,
  uni             integer not null default 0,
  uni_plan        integer not null default 0,
  uni_pick        integer not null default 0,
  uni_sep         integer not null default 0,
  uni_pend        integer not null default 0,
  seller          text,
  estado_pedido   text,
  fecha_creacion  date,
  ooll_asignado   text,
  es_retira       text,
  tienda          text,
  created_at      timestamptz not null default now()
);

create table if not exists public.ingesta_staging_pedidos_ecom (
  id                uuid primary key default gen_random_uuid(),
  ingesta_id        uuid not null,
  tipo              text,
  canal             text,
  tracking_pedido   text,
  pedido            text not null,
  nombre_pedido     text,
  piso              text,
  sector            text,
  sectores          text,
  uni               integer not null default 0,
  uni_plan          integer not null default 0,
  uni_pick          integer not null default 0,
  uni_sep           integer not null default 0,
  uni_pend          integer not null default 0,
  uni_nc            integer not null default 0,
  seller            text,
  estado_pedido     text,
  cancelado         text,
  sd                text,
  tienda_destino    text,
  fecha_creacion    date,
  tracking_paquete  text,
  estado_paquete    text,
  ooll_asignado     text,
  patente_dist      text,
  sucursal          text,
  created_at        timestamptz not null default now()
);

create index if not exists ingesta_staging_grupo_pedidos_ingesta_idx
  on public.ingesta_staging_grupo_pedidos (ingesta_id);
create index if not exists ingesta_staging_tiendas_destino_ingesta_idx
  on public.ingesta_staging_tiendas_destino (ingesta_id);
create index if not exists ingesta_staging_grupo_tienda_pedidos_ingesta_idx
  on public.ingesta_staging_grupo_tienda_pedidos (ingesta_id);
create index if not exists ingesta_staging_pedidos_ecom_ingesta_idx
  on public.ingesta_staging_pedidos_ecom (ingesta_id);

comment on table public.ingesta_staging_grupo_pedidos is
  'Staging de grupo_pedidos por ejecución. Sin acceso directo de la app (solo RPC ingesta_*).';
comment on table public.ingesta_staging_tiendas_destino is
  'Staging de tiendas_destino por ejecución. Sin acceso directo de la app (solo RPC ingesta_*).';
comment on table public.ingesta_staging_grupo_tienda_pedidos is
  'Staging de grupo_tienda_pedidos por ejecución. Sin acceso directo de la app (solo RPC ingesta_*).';
comment on table public.ingesta_staging_pedidos_ecom is
  'Staging de pedidos_ecom por ejecución. Sin acceso directo de la app (solo RPC ingesta_*).';

alter table public.ingesta_staging_grupo_pedidos        enable row level security;
alter table public.ingesta_staging_tiendas_destino      enable row level security;
alter table public.ingesta_staging_grupo_tienda_pedidos enable row level security;
alter table public.ingesta_staging_pedidos_ecom         enable row level security;
-- Sin políticas a propósito.

revoke all on public.ingesta_staging_grupo_pedidos, public.ingesta_staging_tiendas_destino,
              public.ingesta_staging_grupo_tienda_pedidos, public.ingesta_staging_pedidos_ecom
  from anon, authenticated;
grant all on public.ingesta_staging_grupo_pedidos, public.ingesta_staging_tiendas_destino,
             public.ingesta_staging_grupo_tienda_pedidos, public.ingesta_staging_pedidos_ecom
  to service_role;


-- =============================================================================
-- 3. public.ingesta_ejecuciones
-- =============================================================================
create table if not exists public.ingesta_ejecuciones (
  id                   uuid primary key default gen_random_uuid(),
  modulo               text not null check (modulo in ('noecom', 'ecom')),
  estado               text not null check (estado in ('en_curso', 'ok', 'error')),
  paso                 text,
  iniciado_por         uuid,
  iniciado_por_email   text,
  iniciada_en          timestamptz not null default clock_timestamp(),
  finalizada_en        timestamptz,
  filas                jsonb not null default '{}'::jsonb,
  sellers_desconocidos text[] not null default '{}'::text[],
  error                text,
  created_at           timestamptz not null default now()
);
-- iniciado_por sin FK a propósito: la bitácora sobrevive al borrado del usuario.

create unique index if not exists ingesta_ejecuciones_en_curso_uidx
  on public.ingesta_ejecuciones (modulo)
  where estado = 'en_curso';
create index if not exists ingesta_ejecuciones_modulo_iniciada_idx
  on public.ingesta_ejecuciones (modulo, iniciada_en desc);

comment on table public.ingesta_ejecuciones is
  'Bitácora de lecturas del WMS por módulo. Máximo una en_curso por módulo. Escritura solo vía RPC ingesta_*.';
comment on column public.ingesta_ejecuciones.modulo is 'noecom | ecom.';
comment on column public.ingesta_ejecuciones.estado is 'en_curso | ok | error.';
comment on column public.ingesta_ejecuciones.paso is 'Texto de avance mientras está en curso; null al finalizar.';
comment on column public.ingesta_ejecuciones.iniciado_por is 'auth.uid() de quien lanzó la lectura (sin FK).';
comment on column public.ingesta_ejecuciones.iniciado_por_email is 'Email del usuario al momento de iniciar.';
comment on column public.ingesta_ejecuciones.filas is 'Filas confirmadas por tabla: {"<tabla>": n}. Vacío hasta terminar OK.';
comment on column public.ingesta_ejecuciones.sellers_desconocidos is 'razon_social sin marca dada de alta (sus filas quedaron en SIN SELLER).';
comment on column public.ingesta_ejecuciones.error is 'Mensaje de error (máx 1.000 caracteres) si estado = error.';

alter table public.ingesta_ejecuciones enable row level security;

drop policy if exists "ingesta_ejecuciones_select_modulo" on public.ingesta_ejecuciones;
create policy "ingesta_ejecuciones_select_modulo"
  on public.ingesta_ejecuciones
  for select
  to authenticated
  using (exists (select 1 from public.marcas_del_modulo(modulo)));
-- Sin políticas de escritura.

revoke all on public.ingesta_ejecuciones from anon, authenticated;
grant select on public.ingesta_ejecuciones to authenticated;
grant all on public.ingesta_ejecuciones to service_role;


-- =============================================================================
-- 4. RPCs (security definer, search_path vacío, SQL estático)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 4.1 ingesta_iniciar(p_modulo) -> uuid
-- -----------------------------------------------------------------------------
create or replace function public.ingesta_iniciar(p_modulo text)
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
  v_ultima_ok timestamptz;
  v_id        uuid;
begin
  if p_modulo is null or p_modulo not in ('noecom', 'ecom') then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Módulo inválido: ' || coalesce(p_modulo, 'null');
  end if;

  if v_uid is null or not (
    public.es_admin()
    or exists (
      select 1
      from public.usuario_marca_permiso ump
      join public.marcas m on m.id = ump.marca_id and m.activa
      where ump.user_id = v_uid
        and ump.permiso = p_modulo || '.actualizar'
    )
  ) then
    raise exception 'SIN_PERMISO'
      using errcode = '42501', detail = 'Requiere ' || p_modulo || '.actualizar en alguna marca.';
  end if;

  perform pg_advisory_xact_lock(hashtext('ingesta:' || p_modulo));

  -- Ejecuciones colgadas (> 10 min) -> error, y se limpia su staging.
  with vencidas as (
    update public.ingesta_ejecuciones e
    set estado        = 'error',
        error         = 'La lectura anterior no terminó (tiempo agotado).',
        paso          = null,
        finalizada_en = clock_timestamp()
    where e.modulo = p_modulo
      and e.estado = 'en_curso'
      and e.iniciada_en < clock_timestamp() - interval '10 minutes'
    returning e.id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_vencidas from vencidas;

  if cardinality(v_vencidas) > 0 then
    delete from public.ingesta_staging_grupo_pedidos        where ingesta_id = any (v_vencidas);
    delete from public.ingesta_staging_tiendas_destino      where ingesta_id = any (v_vencidas);
    delete from public.ingesta_staging_grupo_tienda_pedidos where ingesta_id = any (v_vencidas);
    delete from public.ingesta_staging_pedidos_ecom         where ingesta_id = any (v_vencidas);
  end if;

  select e.id into v_en_curso
  from public.ingesta_ejecuciones e
  where e.modulo = p_modulo
    and e.estado = 'en_curso'
  limit 1;

  if v_en_curso is not null then
    raise exception 'EN_CURSO'
      using errcode = 'P0001', detail = v_en_curso::text;
  end if;

  select max(e.finalizada_en) into v_ultima_ok
  from public.ingesta_ejecuciones e
  where e.modulo = p_modulo
    and e.estado = 'ok';

  if v_ultima_ok is not null and v_ultima_ok > clock_timestamp() - interval '2 minutes' then
    raise exception 'MUY_PRONTO'
      using errcode = 'P0001',
            detail  = greatest(
                        1,
                        ceil(extract(epoch from (v_ultima_ok + interval '2 minutes' - clock_timestamp())))
                      )::integer::text;
  end if;

  select coalesce(u.email, p.email) into v_email
  from auth.users u
  left join public.perfiles p on p.user_id = u.id
  where u.id = v_uid;

  insert into public.ingesta_ejecuciones (modulo, estado, paso, iniciado_por, iniciado_por_email)
  values (p_modulo, 'en_curso', 'Iniciando…', v_uid, v_email)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.ingesta_iniciar(text) is
  'Inicia una lectura del WMS para el módulo (noecom|ecom). Requiere <modulo>.actualizar o admin. '
  'Errores: DATOS_INVALIDOS, SIN_PERMISO, EN_CURSO (detail=id), MUY_PRONTO (detail=segundos).';

-- -----------------------------------------------------------------------------
-- 4.2 ingesta_progreso(p_id, p_paso)
-- -----------------------------------------------------------------------------
create or replace function public.ingesta_progreso(p_id uuid, p_paso text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ingesta_ejecuciones e
  set paso = left(p_paso, 200)
  where e.id = p_id
    and e.iniciado_por = (select auth.uid())
    and e.estado = 'en_curso';

  if not found then
    raise exception 'EJECUCION_INVALIDA'
      using errcode = 'P0001', detail = 'La ejecución no existe, no es tuya o ya no está en curso.';
  end if;
end;
$$;

comment on function public.ingesta_progreso(uuid, text) is
  'Actualiza el texto de avance de una ejecución en curso del usuario actual. Error: EJECUCION_INVALIDA.';

-- -----------------------------------------------------------------------------
-- 4.3 ingesta_cargar_lote(p_id, p_tabla, p_filas) -> filas insertadas
-- -----------------------------------------------------------------------------
create or replace function public.ingesta_cargar_lote(p_id uuid, p_tabla text, p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modulo text;
  v_n      integer := 0;
begin
  select e.modulo into v_modulo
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

  if exists (
    select 1
    from jsonb_array_elements(p_filas) f
    where jsonb_typeof(f) <> 'object'
       or coalesce(f ->> 'pedido', '') = ''
  ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Cada fila debe ser un objeto con "pedido" no vacío.';
  end if;

  begin
    if p_tabla = 'grupo_pedidos' then
      insert into public.ingesta_staging_grupo_pedidos (
        ingesta_id, tipo, pedido, nombre_pedido, grupo, sector,
        uni, uni_plan, uni_pick, uni_sep, uni_pend,
        seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira
      )
      select
        p_id, r.tipo, r.pedido, r.nombre_pedido, r.grupo, r.sector,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0),
        coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0),
        r.seller, r.estado_pedido, r.fecha_creacion, r.ooll_asignado, r.es_retira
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
        seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira, tienda
      )
      select
        p_id, r.tipo, r.pedido, r.nombre_pedido, r.grupo, r.sector,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0),
        coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0),
        r.seller, r.estado_pedido, r.fecha_creacion, r.ooll_asignado, r.es_retira, r.tienda
      from jsonb_populate_recordset(null::public.ingesta_staging_grupo_tienda_pedidos, p_filas) r;

    else -- pedidos_ecom
      insert into public.ingesta_staging_pedidos_ecom (
        ingesta_id, tipo, canal, tracking_pedido, pedido, nombre_pedido, piso, sector, sectores,
        uni, uni_plan, uni_pick, uni_sep, uni_pend, uni_nc,
        seller, estado_pedido, cancelado, sd, tienda_destino, fecha_creacion,
        tracking_paquete, estado_paquete, ooll_asignado, patente_dist, sucursal
      )
      select
        p_id, r.tipo, r.canal, r.tracking_pedido, r.pedido, r.nombre_pedido, r.piso, r.sector, r.sectores,
        coalesce(r.uni, 0), coalesce(r.uni_plan, 0), coalesce(r.uni_pick, 0),
        coalesce(r.uni_sep, 0), coalesce(r.uni_pend, 0), coalesce(r.uni_nc, 0),
        r.seller, r.estado_pedido, r.cancelado, r.sd, r.tienda_destino, r.fecha_creacion,
        r.tracking_paquete, r.estado_paquete, r.ooll_asignado, r.patente_dist, r.sucursal
      from jsonb_populate_recordset(null::public.ingesta_staging_pedidos_ecom, p_filas) r;
    end if;

    get diagnostics v_n = row_count;
  exception
    when invalid_text_representation
      or invalid_datetime_format
      or datetime_field_overflow
      or numeric_value_out_of_range
      or not_null_violation then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023', detail = 'Fila con tipo inválido: ' || sqlerrm;
  end;

  return v_n;
end;
$$;

comment on function public.ingesta_cargar_lote(uuid, text, jsonb) is
  'Inserta un lote (array JSON, máx 5000) en la staging de la tabla indicada; ingesta_id se fuerza a p_id. '
  'Devuelve filas insertadas. Errores: EJECUCION_INVALIDA, DATOS_INVALIDOS.';

-- -----------------------------------------------------------------------------
-- 4.4 ingesta_confirmar(p_id, p_esperadas) — swap atómico staging -> vigente
-- -----------------------------------------------------------------------------
-- p_esperadas: {"<tabla>": <filas leídas del WMS>} para cada tabla del módulo.
create or replace function public.ingesta_confirmar(p_id uuid, p_esperadas jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_modulo     text;
  v_sin_seller uuid;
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
  perform 1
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
  else
    v_filas := jsonb_build_object(
      'pedidos_ecom',
        (select count(*) from public.ingesta_staging_pedidos_ecom s where s.ingesta_id = p_id)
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
      seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira
    )
    select
      coalesce(m.id, v_sin_seller), p_id, s.tipo, s.pedido, s.nombre_pedido, s.grupo, s.sector,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend,
      s.seller, s.estado_pedido, s.fecha_creacion, s.ooll_asignado, s.es_retira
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
      seller, estado_pedido, fecha_creacion, ooll_asignado, es_retira, tienda
    )
    select
      coalesce(m.id, v_sin_seller), p_id, s.tipo, s.pedido, s.nombre_pedido, s.grupo, s.sector,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend,
      s.seller, s.estado_pedido, s.fecha_creacion, s.ooll_asignado, s.es_retira, s.tienda
    from public.ingesta_staging_grupo_tienda_pedidos s
    left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.ingesta_staging_grupo_pedidos        where ingesta_id = p_id;
    delete from public.ingesta_staging_tiendas_destino      where ingesta_id = p_id;
    delete from public.ingesta_staging_grupo_tienda_pedidos where ingesta_id = p_id;

  else -- ecom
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
      tracking_paquete, estado_paquete, ooll_asignado, patente_dist, sucursal
    )
    select
      coalesce(m.id, v_sin_seller), p_id, s.tipo, s.canal, s.tracking_pedido, s.pedido, s.nombre_pedido,
      s.piso, s.sector, s.sectores,
      s.uni, s.uni_plan, s.uni_pick, s.uni_sep, s.uni_pend, s.uni_nc,
      s.seller, s.estado_pedido, s.cancelado, s.sd, s.tienda_destino, s.fecha_creacion,
      s.tracking_paquete, s.estado_paquete, s.ooll_asignado, s.patente_dist, s.sucursal
    from public.ingesta_staging_pedidos_ecom s
    left join public.marcas m on m.nombre_wms = nullif(btrim(s.seller), '')
    where s.ingesta_id = p_id;

    delete from public.ingesta_staging_pedidos_ecom where ingesta_id = p_id;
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
  'Valida conteos (staging vs esperadas) y reemplaza atómicamente las tablas vigentes del módulo, '
  'resolviendo marca_id por nombre_wms (desconocidos -> SIN SELLER). '
  'Errores: EJECUCION_INVALIDA, DATOS_INVALIDOS, SIN_DATOS, CONTEO_DISTINTO, ERROR_INTERNO.';

-- -----------------------------------------------------------------------------
-- 4.5 ingesta_fallar(p_id, p_error)
-- -----------------------------------------------------------------------------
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
  end if;
end;
$$;

comment on function public.ingesta_fallar(uuid, text) is
  'Marca como error una ejecución en curso del usuario actual y borra su staging. Si no aplica, no hace nada.';

-- -----------------------------------------------------------------------------
-- 4.6 Grants de ejecución
-- -----------------------------------------------------------------------------
revoke execute on function public.ingesta_iniciar(text)                  from public, anon;
revoke execute on function public.ingesta_progreso(uuid, text)           from public, anon;
revoke execute on function public.ingesta_cargar_lote(uuid, text, jsonb) from public, anon;
revoke execute on function public.ingesta_confirmar(uuid, jsonb)         from public, anon;
revoke execute on function public.ingesta_fallar(uuid, text)             from public, anon;

grant execute on function public.ingesta_iniciar(text)                  to authenticated;
grant execute on function public.ingesta_progreso(uuid, text)           to authenticated;
grant execute on function public.ingesta_cargar_lote(uuid, text, jsonb) to authenticated;
grant execute on function public.ingesta_confirmar(uuid, jsonb)         to authenticated;
grant execute on function public.ingesta_fallar(uuid, text)             to authenticated;
