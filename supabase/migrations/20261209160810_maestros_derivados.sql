-- =============================================================================
-- BORRADOR (DRAFT) — Fase F3: Maestros compartidos + columnas derivadas + marcas de sistema
-- Estado: aplicada (20261209160810_maestros_derivados).
--
-- Modelo:
--   * MAESTROS (compartidos, NO son por marca; contrato src/schemas/maestros/maestros.ts):
--       public.clientes                  código de tienda -> nombre, canal (+ datos opcionales).
--       public.grupos_clientes           grupos de despacho (Lunes Propios, Franquicias 1…).
--       public.grupos_clientes_miembros  (codigo_cliente, grupo_id). Un código puede estar en
--                                        varios grupos. Sin FK a clientes a propósito.
--       public.pedidos_rema_manual       pedidos forzados a tipo REMA.
--       public.pedidos_grupo_cliente     asignación manual pedido -> grupo (gana siempre).
--     Lectura: cualquier usuario con alguna marca en No Ecom (o admin).
--     Escritura: solo admin. rema/asignaciones por CRUD directo (RLS es_admin());
--     clientes/grupos/miembros SOLO vía RPC (reemplazo total, sin policies de escritura).
--   * DERIVADOS: columnas calculadas en TS (src/lib/reglas/*); la DB solo las guarda.
--       grupo_pedidos (+staging):        tipo_pedido, codigo_tienda, cliente, canal, grupo_cliente
--       grupo_tienda_pedidos (+staging): tipo_pedido, cliente, canal, grupo_cliente, tiendas_pedido
--       pedidos_ecom (+staging):         canal_ooll
--     ingesta_cargar_lote / ingesta_confirmar se redefinen COMPLETAS solo para incluir
--     esas columnas (misma lógica, firmas y códigos de error).
--   * MARCAS DE SISTEMA (tipo <> 'seller'): solo admiten cambio de color; no se borran.
--
-- RPCs nuevas (security definer, search_path '', execute solo authenticated):
--   maestros_reemplazar_clientes(p_filas jsonb) returns integer
--       SOLO_ADMIN (42501), DATOS_INVALIDOS (22023; códigos duplicados -> detail con hasta 5).
--   maestros_reemplazar_grupos(p_filas jsonb) returns jsonb
--       {"grupos": n, "miembros": n, "asignaciones_borradas": n}
--       SOLO_ADMIN (42501), DATOS_INVALIDOS (22023).
--   derivados_aplicar(p_tabla text, p_filas jsonb) returns integer
--       SOLO_ADMIN (42501), DATOS_INVALIDOS (22023).
-- RPCs redefinidas (sin cambios de contrato):
--   ingesta_cargar_lote(uuid, text, jsonb) -> EJECUCION_INVALIDA, DATOS_INVALIDOS
--   ingesta_confirmar(uuid, jsonb)         -> EJECUCION_INVALIDA, DATOS_INVALIDOS, SIN_DATOS,
--                                             CONTEO_DISTINTO, ERROR_INTERNO
-- Trigger nuevo en marcas: MARCA_SISTEMA (P0001).
--
-- Requisitos: 20261209122019_tenancy.sql, 20261209124854_admin.sql (perfiles.email),
--             20261209134721_ingesta.sql.
-- Nota rendimiento: los ADD COLUMN ... NOT NULL DEFAULT <constante> son solo metadata
-- (PG >= 11); los CHECK inline obligan a un scan de validación (~26.000 filas: barato).
-- Script re-ejecutable (idempotente donde es razonable).
-- =============================================================================


-- =============================================================================
-- 1. MAESTROS
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1.1 public.clientes (PK natural = código de tienda; id uuid adicional por regla)
-- -----------------------------------------------------------------------------
create table if not exists public.clientes (
  codigo      text primary key,
  nombre      text not null,
  canal       text,
  cp          text,
  tipo_doc    text,
  num_doc     text,
  provincia   text,
  localidad   text,
  barrio      text,
  calle       text,
  num         text,
  piso        text,
  depto       text,
  mail        text,
  tel         text,
  tipo        text,
  borrado     text,
  id          uuid not null unique default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists clientes_canal_idx on public.clientes (canal);

comment on table public.clientes is
  'Maestro compartido de clientes/tiendas del WMS. Se reemplaza completo vía maestros_reemplazar_clientes.';
comment on column public.clientes.codigo is 'Código de tienda (texto: respeta ceros a la izquierda).';
comment on column public.clientes.canal is 'Canal comercial; null = sin canal (derivados: "SIN CANAL").';

-- -----------------------------------------------------------------------------
-- 1.2 public.grupos_clientes
-- -----------------------------------------------------------------------------
create table if not exists public.grupos_clientes (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null unique,
  created_at  timestamptz not null default now()
);

comment on table public.grupos_clientes is
  'Grupos de clientes de despacho. Se conservan por nombre entre importaciones (id estable).';

-- -----------------------------------------------------------------------------
-- 1.3 public.grupos_clientes_miembros
-- -----------------------------------------------------------------------------
create table if not exists public.grupos_clientes_miembros (
  codigo_cliente  text not null,
  grupo_id        uuid not null references public.grupos_clientes (id) on delete cascade,
  id              uuid not null unique default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  primary key (codigo_cliente, grupo_id)
);

create index if not exists grupos_clientes_miembros_grupo_idx
  on public.grupos_clientes_miembros (grupo_id);

comment on table public.grupos_clientes_miembros is
  'Membresías (código de cliente, grupo). Sin FK a clientes: el código puede existir antes que el cliente.';

-- -----------------------------------------------------------------------------
-- 1.4 public.pedidos_rema_manual
-- -----------------------------------------------------------------------------
create table if not exists public.pedidos_rema_manual (
  pedido            text primary key,
  nota              text,
  creado_por        uuid default auth.uid(),
  creado_por_email  text,
  id                uuid not null unique default gen_random_uuid(),
  created_at        timestamptz not null default now()
);

comment on table public.pedidos_rema_manual is
  'Pedidos forzados a tipo REMA aunque el nombre no diga "rema". CRUD solo admin.';
comment on column public.pedidos_rema_manual.creado_por is 'auth.uid() del admin (sin FK: sobrevive al borrado).';

-- -----------------------------------------------------------------------------
-- 1.5 public.pedidos_grupo_cliente
-- -----------------------------------------------------------------------------
create table if not exists public.pedidos_grupo_cliente (
  pedido            text primary key,
  grupo_id          uuid not null references public.grupos_clientes (id) on delete cascade,
  creado_por        uuid default auth.uid(),
  creado_por_email  text,
  id                uuid not null unique default gen_random_uuid(),
  created_at        timestamptz not null default now()
);

create index if not exists pedidos_grupo_cliente_grupo_idx
  on public.pedidos_grupo_cliente (grupo_id);

comment on table public.pedidos_grupo_cliente is
  'Asignación manual pedido -> grupo de clientes (gana sobre la resolución por tienda). CRUD solo admin.';

-- -----------------------------------------------------------------------------
-- 1.6 Trigger: creado_por / creado_por_email
-- -----------------------------------------------------------------------------
create or replace function public.maestros_completar_creador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  new.creado_por := coalesce(new.creado_por, (select auth.uid()));

  if new.creado_por is not null then
    select coalesce(p.email, u.email) into v_email
    from auth.users u
    left join public.perfiles p on p.user_id = u.id
    where u.id = new.creado_por;

    new.creado_por_email := coalesce(v_email, new.creado_por_email);
  end if;

  return new;
end;
$$;

comment on function public.maestros_completar_creador() is
  'Trigger: completa creado_por (auth.uid()) y creado_por_email (perfiles.email o auth.users.email).';

revoke execute on function public.maestros_completar_creador() from public, anon, authenticated;

drop trigger if exists pedidos_rema_manual_creador on public.pedidos_rema_manual;
create trigger pedidos_rema_manual_creador
  before insert or update on public.pedidos_rema_manual
  for each row execute function public.maestros_completar_creador();

drop trigger if exists pedidos_grupo_cliente_creador on public.pedidos_grupo_cliente;
create trigger pedidos_grupo_cliente_creador
  before insert or update on public.pedidos_grupo_cliente
  for each row execute function public.maestros_completar_creador();

-- -----------------------------------------------------------------------------
-- 1.7 RLS + grants
-- -----------------------------------------------------------------------------
alter table public.clientes                 enable row level security;
alter table public.grupos_clientes          enable row level security;
alter table public.grupos_clientes_miembros enable row level security;
alter table public.pedidos_rema_manual      enable row level security;
alter table public.pedidos_grupo_cliente    enable row level security;

-- Lectura: cualquiera con alguna marca en No Ecom (admin incluido).
drop policy if exists "clientes_select_noecom" on public.clientes;
create policy "clientes_select_noecom"
  on public.clientes for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('noecom')));

drop policy if exists "grupos_clientes_select_noecom" on public.grupos_clientes;
create policy "grupos_clientes_select_noecom"
  on public.grupos_clientes for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('noecom')));

drop policy if exists "grupos_clientes_miembros_select_noecom" on public.grupos_clientes_miembros;
create policy "grupos_clientes_miembros_select_noecom"
  on public.grupos_clientes_miembros for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('noecom')));

drop policy if exists "pedidos_rema_manual_select_noecom" on public.pedidos_rema_manual;
create policy "pedidos_rema_manual_select_noecom"
  on public.pedidos_rema_manual for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('noecom')));

drop policy if exists "pedidos_grupo_cliente_select_noecom" on public.pedidos_grupo_cliente;
create policy "pedidos_grupo_cliente_select_noecom"
  on public.pedidos_grupo_cliente for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('noecom')));

-- Escritura directa SOLO admin y SOLO en rema/asignaciones.
drop policy if exists "pedidos_rema_manual_insert_admin" on public.pedidos_rema_manual;
create policy "pedidos_rema_manual_insert_admin"
  on public.pedidos_rema_manual for insert to authenticated
  with check (public.es_admin());

drop policy if exists "pedidos_rema_manual_update_admin" on public.pedidos_rema_manual;
create policy "pedidos_rema_manual_update_admin"
  on public.pedidos_rema_manual for update to authenticated
  using (public.es_admin())
  with check (public.es_admin());

drop policy if exists "pedidos_rema_manual_delete_admin" on public.pedidos_rema_manual;
create policy "pedidos_rema_manual_delete_admin"
  on public.pedidos_rema_manual for delete to authenticated
  using (public.es_admin());

drop policy if exists "pedidos_grupo_cliente_insert_admin" on public.pedidos_grupo_cliente;
create policy "pedidos_grupo_cliente_insert_admin"
  on public.pedidos_grupo_cliente for insert to authenticated
  with check (public.es_admin());

drop policy if exists "pedidos_grupo_cliente_update_admin" on public.pedidos_grupo_cliente;
create policy "pedidos_grupo_cliente_update_admin"
  on public.pedidos_grupo_cliente for update to authenticated
  using (public.es_admin())
  with check (public.es_admin());

drop policy if exists "pedidos_grupo_cliente_delete_admin" on public.pedidos_grupo_cliente;
create policy "pedidos_grupo_cliente_delete_admin"
  on public.pedidos_grupo_cliente for delete to authenticated
  using (public.es_admin());

revoke all on public.clientes, public.grupos_clientes, public.grupos_clientes_miembros,
              public.pedidos_rema_manual, public.pedidos_grupo_cliente
  from anon, authenticated;
grant select on public.clientes, public.grupos_clientes, public.grupos_clientes_miembros,
                public.pedidos_rema_manual, public.pedidos_grupo_cliente
  to authenticated;
grant insert, update, delete on public.pedidos_rema_manual, public.pedidos_grupo_cliente
  to authenticated;
grant all on public.clientes, public.grupos_clientes, public.grupos_clientes_miembros,
             public.pedidos_rema_manual, public.pedidos_grupo_cliente
  to service_role;

-- -----------------------------------------------------------------------------
-- 1.8 RPC maestros_reemplazar_clientes(p_filas) -> filas insertadas
-- -----------------------------------------------------------------------------
create or replace function public.maestros_reemplazar_clientes(p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dups text;
  v_n    integer := 0;
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN'
      using errcode = '42501', detail = 'Solo un administrador puede reemplazar el maestro de clientes.';
  end if;

  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'p_filas debe ser un array JSON no vacío.';
  end if;

  if jsonb_array_length(p_filas) > 20000 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023',
            detail  = format('Máximo 20000 clientes (llegaron %s).', jsonb_array_length(p_filas));
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_filas) f
    where jsonb_typeof(f) <> 'object'
       or coalesce(btrim(f ->> 'codigo'), '') = ''
       or coalesce(btrim(f ->> 'nombre'), '') = ''
  ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Cada fila debe ser un objeto con "codigo" y "nombre" no vacíos.';
  end if;

  select string_agg(d.codigo, ', ' order by d.codigo) into v_dups
  from (
    select btrim(f ->> 'codigo') as codigo
    from jsonb_array_elements(p_filas) f
    group by 1
    having count(*) > 1
    order by 1
    limit 5
  ) d;

  if v_dups is not null then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Códigos de cliente duplicados en el archivo: ' || v_dups;
  end if;

  begin
    -- "where true": compatible con pg-safeupdate si estuviera activo.
    delete from public.clientes where true;

    insert into public.clientes (
      codigo, nombre, canal, cp, tipo_doc, num_doc, provincia, localidad, barrio,
      calle, num, piso, depto, mail, tel, tipo, borrado
    )
    select
      btrim(r.codigo), btrim(r.nombre),
      nullif(btrim(r.canal), ''),     nullif(btrim(r.cp), ''),
      nullif(btrim(r.tipo_doc), ''),  nullif(btrim(r.num_doc), ''),
      nullif(btrim(r.provincia), ''), nullif(btrim(r.localidad), ''),
      nullif(btrim(r.barrio), ''),    nullif(btrim(r.calle), ''),
      nullif(btrim(r.num), ''),       nullif(btrim(r.piso), ''),
      nullif(btrim(r.depto), ''),     nullif(btrim(r.mail), ''),
      nullif(btrim(r.tel), ''),       nullif(btrim(r.tipo), ''),
      nullif(btrim(r.borrado), '')
    from jsonb_populate_recordset(null::public.clientes, p_filas) r;

    get diagnostics v_n = row_count;
  exception
    when invalid_text_representation
      or invalid_parameter_value
      or not_null_violation
      or unique_violation then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023', detail = 'Fila inválida: ' || sqlerrm;
  end;

  return v_n;
end;
$$;

comment on function public.maestros_reemplazar_clientes(jsonb) is
  'Reemplazo total del maestro de clientes (solo admin, máx 20000). Devuelve filas insertadas. '
  'Errores: SOLO_ADMIN, DATOS_INVALIDOS.';

-- -----------------------------------------------------------------------------
-- 1.9 RPC maestros_reemplazar_grupos(p_filas) -> {grupos, miembros, asignaciones_borradas}
-- -----------------------------------------------------------------------------
create or replace function public.maestros_reemplazar_grupos(p_filas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombres   text[];
  v_borradas  integer := 0;
  v_miembros  integer := 0;
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN'
      using errcode = '42501', detail = 'Solo un administrador puede reemplazar los grupos de clientes.';
  end if;

  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'p_filas debe ser un array JSON no vacío.';
  end if;

  if jsonb_array_length(p_filas) > 50000 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023',
            detail  = format('Máximo 50000 filas (llegaron %s).', jsonb_array_length(p_filas));
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_filas) f
    where jsonb_typeof(f) <> 'object'
       or coalesce(btrim(f ->> 'grupo'), '') = ''
       or coalesce(btrim(f ->> 'codigo_cliente'), '') = ''
  ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Cada fila debe ser un objeto con "grupo" y "codigo_cliente" no vacíos.';
  end if;

  select array_agg(distinct btrim(f ->> 'grupo')) into v_nombres
  from jsonb_array_elements(p_filas) f;

  -- 1) Upsert de grupos por nombre (los existentes conservan su id).
  insert into public.grupos_clientes (nombre)
  select unnest(v_nombres)
  on conflict (nombre) do nothing;

  -- 2) Asignaciones manuales que se pierden + borrado de grupos ausentes (cascade).
  select count(*) into v_borradas
  from public.pedidos_grupo_cliente pgc
  join public.grupos_clientes g on g.id = pgc.grupo_id
  where not (g.nombre = any (v_nombres));

  delete from public.grupos_clientes g
  where not (g.nombre = any (v_nombres));

  -- 3) Reemplazo total de membresías.
  delete from public.grupos_clientes_miembros where true;

  insert into public.grupos_clientes_miembros (codigo_cliente, grupo_id)
  select distinct btrim(f ->> 'codigo_cliente'), g.id
  from jsonb_array_elements(p_filas) f
  join public.grupos_clientes g on g.nombre = btrim(f ->> 'grupo');

  get diagnostics v_miembros = row_count;

  return jsonb_build_object(
    'grupos', cardinality(v_nombres),
    'miembros', v_miembros,
    'asignaciones_borradas', v_borradas
  );
end;
$$;

comment on function public.maestros_reemplazar_grupos(jsonb) is
  'Reemplazo total de membresías de grupos (solo admin, máx 50000). Upsert de grupos por nombre; '
  'los grupos ausentes se borran con sus asignaciones manuales. Errores: SOLO_ADMIN, DATOS_INVALIDOS.';


-- =============================================================================
-- 2. COLUMNAS DERIVADAS
-- =============================================================================
-- ADD COLUMN con default constante = solo metadata (sin reescritura). Los CHECK
-- inline validan con un scan (barato). Si la columna ya existe, se omite completo.

-- 2.1 grupo_pedidos (+ staging)
alter table public.grupo_pedidos
  add column if not exists tipo_pedido   text not null default 'STD'
    constraint grupo_pedidos_tipo_pedido_chk check (tipo_pedido in ('REMA', 'STD')),
  add column if not exists codigo_tienda text not null default 'SIN TIENDA',
  add column if not exists cliente       text not null default 'SIN CLIENTE',
  add column if not exists canal         text not null default 'SIN CANAL',
  add column if not exists grupo_cliente text;

alter table public.ingesta_staging_grupo_pedidos
  add column if not exists tipo_pedido   text not null default 'STD'
    constraint ingesta_staging_grupo_pedidos_tipo_pedido_chk check (tipo_pedido in ('REMA', 'STD')),
  add column if not exists codigo_tienda text not null default 'SIN TIENDA',
  add column if not exists cliente       text not null default 'SIN CLIENTE',
  add column if not exists canal         text not null default 'SIN CANAL',
  add column if not exists grupo_cliente text;

-- 2.2 grupo_tienda_pedidos (+ staging)
alter table public.grupo_tienda_pedidos
  add column if not exists tipo_pedido    text not null default 'STD'
    constraint grupo_tienda_pedidos_tipo_pedido_chk check (tipo_pedido in ('REMA', 'STD')),
  add column if not exists cliente        text not null default 'SIN CLIENTE',
  add column if not exists canal          text not null default 'SIN CANAL',
  add column if not exists grupo_cliente  text,
  add column if not exists tiendas_pedido integer not null default 0;

alter table public.ingesta_staging_grupo_tienda_pedidos
  add column if not exists tipo_pedido    text not null default 'STD'
    constraint ingesta_staging_grupo_tienda_pedidos_tipo_pedido_chk check (tipo_pedido in ('REMA', 'STD')),
  add column if not exists cliente        text not null default 'SIN CLIENTE',
  add column if not exists canal          text not null default 'SIN CANAL',
  add column if not exists grupo_cliente  text,
  add column if not exists tiendas_pedido integer not null default 0;

-- 2.3 pedidos_ecom (+ staging)
alter table public.pedidos_ecom
  add column if not exists canal_ooll text not null default 'INTRALOG'
    constraint pedidos_ecom_canal_ooll_chk check (canal_ooll in ('MELI', 'INTRALOG'));

alter table public.ingesta_staging_pedidos_ecom
  add column if not exists canal_ooll text not null default 'INTRALOG'
    constraint ingesta_staging_pedidos_ecom_canal_ooll_chk check (canal_ooll in ('MELI', 'INTRALOG'));

comment on column public.grupo_pedidos.tipo_pedido is 'Derivado (TS): REMA | STD.';
comment on column public.grupo_pedidos.codigo_tienda is 'Derivado (TS): tienda del pedido o SIN TIENDA.';
comment on column public.grupo_pedidos.cliente is 'Derivado (TS): clientes.nombre o SIN CLIENTE.';
comment on column public.grupo_pedidos.canal is 'Derivado (TS): clientes.canal o SIN CANAL.';
comment on column public.grupo_pedidos.grupo_cliente is 'Derivado (TS): nombre del grupo de clientes; null = sin grupo.';
comment on column public.grupo_tienda_pedidos.tiendas_pedido is 'Derivado (TS): tiendas distintas del pedido.';
comment on column public.pedidos_ecom.canal_ooll is 'Derivado (TS): MELI | INTRALOG.';

-- 2.4 Índices para F4/F5
create index if not exists grupo_pedidos_marca_canal_idx
  on public.grupo_pedidos (marca_id, canal);
create index if not exists grupo_tienda_pedidos_marca_grupo_cliente_idx
  on public.grupo_tienda_pedidos (marca_id, grupo_cliente);
create index if not exists pedidos_ecom_marca_canal_ooll_idx
  on public.pedidos_ecom (marca_id, canal_ooll);

-- -----------------------------------------------------------------------------
-- 2.5 ingesta_cargar_lote (redefinida: + columnas derivadas)
-- -----------------------------------------------------------------------------
-- Único cambio adicional: check_violation (p. ej. tipo_pedido fuera de REMA|STD)
-- se mapea al código existente DATOS_INVALIDOS.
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

    else -- pedidos_ecom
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
  'Inserta un lote (array JSON, máx 5000) en la staging de la tabla indicada (incluye derivados F3); '
  'ingesta_id se fuerza a p_id. Devuelve filas insertadas. Errores: EJECUCION_INVALIDA, DATOS_INVALIDOS.';

-- -----------------------------------------------------------------------------
-- 2.6 ingesta_confirmar (redefinida: + columnas derivadas en el swap)
-- -----------------------------------------------------------------------------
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
  '(incluye derivados F3), resolviendo marca_id por nombre_wms (desconocidos -> SIN SELLER). '
  'Errores: EJECUCION_INVALIDA, DATOS_INVALIDOS, SIN_DATOS, CONTEO_DISTINTO, ERROR_INTERNO.';

-- -----------------------------------------------------------------------------
-- 2.7 RPC derivados_aplicar(p_tabla, p_filas) -> filas actualizadas
-- -----------------------------------------------------------------------------
-- p_filas: [{id, ...derivados de la tabla}] (máx 5000). Campos derivados ausentes/null
-- toman el default de la columna (igual que en ingesta_cargar_lote).
create or replace function public.derivados_aplicar(p_tabla text, p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer := 0;
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN'
      using errcode = '42501', detail = 'Solo un administrador puede recalcular derivados.';
  end if;

  if p_tabla is null or p_tabla not in ('grupo_pedidos', 'grupo_tienda_pedidos') then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Tabla inválida: ' || coalesce(p_tabla, 'null');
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
       or coalesce(f ->> 'id', '') = ''
  ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Cada fila debe ser un objeto con "id" no vacío.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_filas) f
    group by f ->> 'id'
    having count(*) > 1
  ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Hay ids repetidos en el lote.';
  end if;

  begin
    if p_tabla = 'grupo_pedidos' then
      update public.grupo_pedidos t
      set tipo_pedido   = coalesce(r.tipo_pedido, 'STD'),
          codigo_tienda = coalesce(r.codigo_tienda, 'SIN TIENDA'),
          cliente       = coalesce(r.cliente, 'SIN CLIENTE'),
          canal         = coalesce(r.canal, 'SIN CANAL'),
          grupo_cliente = r.grupo_cliente
      from jsonb_populate_recordset(null::public.grupo_pedidos, p_filas) r
      where t.id = r.id;

    else -- grupo_tienda_pedidos
      update public.grupo_tienda_pedidos t
      set tipo_pedido    = coalesce(r.tipo_pedido, 'STD'),
          cliente        = coalesce(r.cliente, 'SIN CLIENTE'),
          canal          = coalesce(r.canal, 'SIN CANAL'),
          grupo_cliente  = r.grupo_cliente,
          tiendas_pedido = coalesce(r.tiendas_pedido, 0)
      from jsonb_populate_recordset(null::public.grupo_tienda_pedidos, p_filas) r
      where t.id = r.id;
    end if;

    get diagnostics v_n = row_count;
  exception
    when invalid_text_representation
      or invalid_parameter_value
      or numeric_value_out_of_range
      or not_null_violation
      or check_violation then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023', detail = 'Fila con tipo inválido: ' || sqlerrm;
  end;

  return v_n;
end;
$$;

comment on function public.derivados_aplicar(text, jsonb) is
  'Actualiza columnas derivadas por id en grupo_pedidos | grupo_tienda_pedidos (solo admin, máx 5000). '
  'Devuelve filas actualizadas. Errores: SOLO_ADMIN, DATOS_INVALIDOS.';


-- =============================================================================
-- 3. MARCAS DE SISTEMA PROTEGIDAS
-- =============================================================================
-- No modifica datos: la marca "Sin marca" queda como está.
create or replace function public.marcas_proteger_sistema()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.tipo <> 'seller' then
      raise exception 'MARCA_SISTEMA'
        using errcode = 'P0001', detail = 'Las marcas de sistema solo admiten cambio de color.';
    end if;
    return old;
  end if;

  -- UPDATE
  if old.tipo <> 'seller' and (
       new.nombre        is distinct from old.nombre
    or new.nombre_wms    is distinct from old.nombre_wms
    or new.tipo          is distinct from old.tipo
    or new.wms_seller_id is distinct from old.wms_seller_id
    or new.activa        is distinct from old.activa
  ) then
    raise exception 'MARCA_SISTEMA'
      using errcode = 'P0001', detail = 'Las marcas de sistema solo admiten cambio de color.';
  end if;

  if old.tipo = 'seller' and new.tipo <> 'seller' then
    raise exception 'MARCA_SISTEMA'
      using errcode = 'P0001', detail = 'Las marcas de sistema solo admiten cambio de color.';
  end if;

  return new;
end;
$$;

comment on function public.marcas_proteger_sistema() is
  'Trigger: las marcas tipo sin_marca/sin_seller solo admiten cambio de color y no se pueden borrar; '
  'una marca seller no puede pasar a tipo de sistema. Error: MARCA_SISTEMA.';

revoke execute on function public.marcas_proteger_sistema() from public, anon, authenticated;

drop trigger if exists marcas_proteger_sistema_update on public.marcas;
create trigger marcas_proteger_sistema_update
  before update on public.marcas
  for each row execute function public.marcas_proteger_sistema();

drop trigger if exists marcas_proteger_sistema_delete on public.marcas;
create trigger marcas_proteger_sistema_delete
  before delete on public.marcas
  for each row execute function public.marcas_proteger_sistema();


-- =============================================================================
-- 4. Grants de ejecución
-- =============================================================================
revoke execute on function public.maestros_reemplazar_clientes(jsonb)     from public, anon;
revoke execute on function public.maestros_reemplazar_grupos(jsonb)       from public, anon;
revoke execute on function public.derivados_aplicar(text, jsonb)          from public, anon;
revoke execute on function public.ingesta_cargar_lote(uuid, text, jsonb)  from public, anon;
revoke execute on function public.ingesta_confirmar(uuid, jsonb)          from public, anon;

grant execute on function public.maestros_reemplazar_clientes(jsonb)     to authenticated;
grant execute on function public.maestros_reemplazar_grupos(jsonb)       to authenticated;
grant execute on function public.derivados_aplicar(text, jsonb)          to authenticated;
grant execute on function public.ingesta_cargar_lote(uuid, text, jsonb)  to authenticated;
grant execute on function public.ingesta_confirmar(uuid, jsonb)          to authenticated;
