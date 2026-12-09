-- =============================================================================
-- BORRADOR: tenancy por marca + permisos por submódulo (Fase F0)
--
-- Modelo:
--   * Cada MARCA es un tenant aislado y corresponde a un seller del WMS
--     (public.marcas.nombre_wms = razon_social exacta del WMS).
--     Además existen dos tenants especiales (máximo uno de cada tipo):
--       - sin_marca:  productividad sin SKU (Guardado, traslados, cerrar caja).
--       - sin_seller: cuarentena de filas con razon_social desconocida (solo admin).
--   * El catálogo de PERMISOS (public.permisos) es fijo y espeja 1:1 el array
--     PERMISOS de src/schemas/auth/permisos.ts. Clave = '<modulo>.<submodulo>'.
--   * Un permiso se otorga SIEMPRE sobre una marca concreta:
--     public.usuario_marca_permiso (user_id, marca_id, permiso).
--   * `admin` NO es un permiso de catálogo: es public.perfiles.es_admin y da
--     acceso total a todas las marcas activas.
--   * Helpers SECURITY DEFINER (es_admin, marcas_del_modulo, tiene_permiso)
--     para usar en políticas RLS de tablas futuras y desde el servidor.
--
-- Contrato de origen: src/schemas/auth/permisos.ts
-- Estado: DRAFT. Pendiente de revisión del Senior antes de mover a migrations/.
-- Script re-ejecutable (idempotente donde es razonable).
--
-- Excepción autorizada por el Senior a la regla "id uuid":
--   perfiles usa user_id como PK; permisos usa clave text como PK;
--   usuario_marca_permiso usa PK compuesta (user_id, marca_id, permiso).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tipo enum public.tipo_marca (espejo de TipoMarcaSchema)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'tipo_marca'
      and n.nspname = 'public'
  ) then
    create type public.tipo_marca as enum ('seller', 'sin_marca', 'sin_seller');
  end if;
end
$$;

comment on type public.tipo_marca is
  'Tipo de tenant: seller (seller del WMS), sin_marca (productividad sin SKU), '
  'sin_seller (cuarentena de razon_social desconocida, solo admin).';

-- -----------------------------------------------------------------------------
-- 2. Tabla public.marcas
-- -----------------------------------------------------------------------------
create table if not exists public.marcas (
  id             uuid primary key default gen_random_uuid(),
  nombre         text not null,
  nombre_wms     text not null unique,
  wms_seller_id  integer unique,
  color          text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  tipo           public.tipo_marca not null default 'seller',
  activa         boolean not null default true,
  created_at     timestamptz not null default now()
);

-- Solo puede existir una fila 'sin_marca' y una 'sin_seller'.
create unique index if not exists marcas_tipo_especial_uidx
  on public.marcas (tipo)
  where tipo in ('sin_marca', 'sin_seller');

comment on table public.marcas is
  'Tenants del dashboard. Cada marca = un seller del WMS (más los tenants especiales sin_marca/sin_seller).';
comment on column public.marcas.id is 'Identificador único de la marca (Marca.id en el contrato).';
comment on column public.marcas.nombre is 'Nombre visible en la UI.';
comment on column public.marcas.nombre_wms is 'razon_social EXACTA del WMS (sin trim ni cambio de mayúsculas).';
comment on column public.marcas.wms_seller_id is 'ID del seller en el WMS, si existe.';
comment on column public.marcas.color is 'Color hex #RRGGBB o null (la UI asigna uno de la paleta).';
comment on column public.marcas.tipo is 'Tipo de tenant (public.tipo_marca).';
comment on column public.marcas.activa is 'Marcas inactivas no se ofrecen a nadie (ni a admin) en los helpers.';
comment on column public.marcas.created_at is 'Momento de alta de la marca.';

-- -----------------------------------------------------------------------------
-- 3. Tabla public.permisos (catálogo fijo)
-- -----------------------------------------------------------------------------
create table if not exists public.permisos (
  clave        text primary key,
  modulo       text not null check (modulo in ('noecom', 'ecom', 'produccion')),
  descripcion  text not null,
  created_at   timestamptz not null default now(),
  constraint permisos_clave_modulo_chk check (split_part(clave, '.', 1) = modulo)
);

comment on table public.permisos is
  'Catálogo de permisos por submódulo. Debe coincidir 1:1 con PERMISOS de src/schemas/auth/permisos.ts.';
comment on column public.permisos.clave is 'Clave del permiso: <modulo>.<submodulo>.';
comment on column public.permisos.modulo is 'Módulo al que pertenece (prefijo de la clave).';
comment on column public.permisos.descripcion is 'Descripción legible en español para la UI de administración.';

insert into public.permisos (clave, modulo, descripcion) values
  ('noecom.resumen',        'noecom',     'Status No Ecom · Resumen'),
  ('noecom.por_fecha',      'noecom',     'Status No Ecom · Por fecha'),
  ('noecom.por_pedidos',    'noecom',     'Status No Ecom · Por pedidos'),
  ('noecom.por_clientes',   'noecom',     'Status No Ecom · Por clientes'),
  ('noecom.actualizar',     'noecom',     'Status No Ecom · Actualizar desde WMS'),
  ('noecom.exportar',       'noecom',     'Status No Ecom · Exportar y copiar pedidos'),
  ('ecom.resumen',          'ecom',       'Status Ecom · Resumen'),
  ('ecom.por_fecha',        'ecom',       'Status Ecom · Por fecha'),
  ('ecom.por_pedidos',      'ecom',       'Status Ecom · Por pedidos'),
  ('ecom.actualizar',       'ecom',       'Status Ecom · Actualizar desde WMS'),
  ('ecom.exportar',         'ecom',       'Status Ecom · Exportar y copiar pedidos'),
  ('produccion.resumen',    'produccion', 'Producción · Resumen'),
  ('produccion.importar',   'produccion', 'Producción · Importar Excel'),
  ('produccion.actualizar', 'produccion', 'Producción · Actualizar desde WMS')
on conflict (clave) do update
  set modulo      = excluded.modulo,
      descripcion = excluded.descripcion;

-- -----------------------------------------------------------------------------
-- 4. Tabla public.perfiles + trigger de alta automática
-- -----------------------------------------------------------------------------
create table if not exists public.perfiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  nombre      text,
  es_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);

comment on table public.perfiles is
  'Perfil 1:1 con auth.users. es_admin = acceso total a todas las marcas activas.';
comment on column public.perfiles.user_id is 'auth.users.id del usuario.';
comment on column public.perfiles.nombre is 'Nombre visible (raw_user_meta_data->>''nombre'' al registrarse).';
comment on column public.perfiles.es_admin is 'Administrador global (no es un permiso de catálogo).';

create or replace function public.crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (user_id, nombre)
  values (new.id, new.raw_user_meta_data ->> 'nombre')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

comment on function public.crear_perfil() is
  'Trigger: crea el perfil al insertarse un usuario en auth.users.';

revoke execute on function public.crear_perfil() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.crear_perfil();

-- -----------------------------------------------------------------------------
-- 5. Tabla public.usuario_marca_permiso
-- -----------------------------------------------------------------------------
create table if not exists public.usuario_marca_permiso (
  user_id       uuid not null references auth.users (id) on delete cascade,
  marca_id      uuid not null references public.marcas (id) on delete cascade,
  permiso       text not null references public.permisos (clave),
  otorgado_por  uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (user_id, marca_id, permiso)
);

create index if not exists usuario_marca_permiso_user_permiso_idx
  on public.usuario_marca_permiso (user_id, permiso);

comment on table public.usuario_marca_permiso is
  'Permisos otorgados: un usuario tiene un permiso de catálogo sobre una marca concreta.';
comment on column public.usuario_marca_permiso.otorgado_por is 'Admin que otorgó el permiso (auditoría).';

-- -----------------------------------------------------------------------------
-- 6. Funciones helper (SECURITY DEFINER, search_path vacío)
-- -----------------------------------------------------------------------------
create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.es_admin from public.perfiles p where p.user_id = (select auth.uid())),
    false
  );
$$;

comment on function public.es_admin() is
  'true si el usuario actual tiene perfiles.es_admin = true; false si no hay perfil.';

create or replace function public.marcas_del_modulo(p_modulo text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  -- Admin: todas las marcas activas.
  select m.id
  from public.marcas m
  where m.activa
    and public.es_admin()
  union
  -- Resto: marcas activas donde tenga al menos un permiso del módulo.
  select ump.marca_id
  from public.usuario_marca_permiso ump
  join public.permisos p on p.clave = ump.permiso and p.modulo = p_modulo
  join public.marcas m   on m.id = ump.marca_id and m.activa
  where ump.user_id = (select auth.uid())
    and not public.es_admin();
$$;

comment on function public.marcas_del_modulo(text) is
  'IDs de marcas activas accesibles por el usuario actual en un módulo (admin: todas las activas).';

create or replace function public.tiene_permiso(p_permiso text, p_marca uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (
      public.es_admin()
      and exists (select 1 from public.marcas m where m.id = p_marca and m.activa)
    )
    or exists (
      select 1
      from public.usuario_marca_permiso ump
      join public.marcas m on m.id = ump.marca_id and m.activa
      where ump.user_id  = (select auth.uid())
        and ump.marca_id = p_marca
        and ump.permiso  = p_permiso
    );
$$;

comment on function public.tiene_permiso(text, uuid) is
  'true si el usuario actual tiene el permiso sobre la marca (activa). Admin: true para toda marca activa.';

revoke execute on function public.es_admin()                   from public, anon;
revoke execute on function public.marcas_del_modulo(text)      from public, anon;
revoke execute on function public.tiene_permiso(text, uuid)    from public, anon;
grant  execute on function public.es_admin()                   to authenticated;
grant  execute on function public.marcas_del_modulo(text)      to authenticated;
grant  execute on function public.tiene_permiso(text, uuid)    to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Seguridad: RLS
-- -----------------------------------------------------------------------------
alter table public.marcas                enable row level security;
alter table public.permisos              enable row level security;
alter table public.perfiles              enable row level security;
alter table public.usuario_marca_permiso enable row level security;

-- anon no accede a nada de tenancy.
revoke all on public.marcas                from anon;
revoke all on public.permisos              from anon;
revoke all on public.perfiles              from anon;
revoke all on public.usuario_marca_permiso from anon;

-- ---- marcas -----------------------------------------------------------------
drop policy if exists "marcas_select_authenticated" on public.marcas;
create policy "marcas_select_authenticated"
  on public.marcas
  for select
  to authenticated
  using (
    public.es_admin()
    or id in (
      select ump.marca_id
      from public.usuario_marca_permiso ump
      where ump.user_id = (select auth.uid())
    )
  );

drop policy if exists "marcas_insert_admin" on public.marcas;
create policy "marcas_insert_admin"
  on public.marcas
  for insert
  to authenticated
  with check (public.es_admin());

drop policy if exists "marcas_update_admin" on public.marcas;
create policy "marcas_update_admin"
  on public.marcas
  for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

drop policy if exists "marcas_delete_admin" on public.marcas;
create policy "marcas_delete_admin"
  on public.marcas
  for delete
  to authenticated
  using (public.es_admin());

-- ---- permisos (catálogo de solo lectura) ------------------------------------
drop policy if exists "permisos_select_authenticated" on public.permisos;
create policy "permisos_select_authenticated"
  on public.permisos
  for select
  to authenticated
  using (true);

-- Sin políticas de escritura; además se revocan privilegios (defensa en profundidad).
revoke insert, update, delete on public.permisos from anon, authenticated;

-- ---- perfiles ---------------------------------------------------------------
drop policy if exists "perfiles_select_propio_o_admin" on public.perfiles;
create policy "perfiles_select_propio_o_admin"
  on public.perfiles
  for select
  to authenticated
  using (user_id = (select auth.uid()) or public.es_admin());

drop policy if exists "perfiles_update_admin" on public.perfiles;
create policy "perfiles_update_admin"
  on public.perfiles
  for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

-- Insert lo hace el trigger crear_perfil (security definer); delete vía cascade de auth.users.
revoke insert, delete on public.perfiles from authenticated;

-- ---- usuario_marca_permiso --------------------------------------------------
drop policy if exists "ump_select_propio_o_admin" on public.usuario_marca_permiso;
create policy "ump_select_propio_o_admin"
  on public.usuario_marca_permiso
  for select
  to authenticated
  using (user_id = (select auth.uid()) or public.es_admin());

drop policy if exists "ump_insert_admin" on public.usuario_marca_permiso;
create policy "ump_insert_admin"
  on public.usuario_marca_permiso
  for insert
  to authenticated
  with check (public.es_admin());

drop policy if exists "ump_delete_admin" on public.usuario_marca_permiso;
create policy "ump_delete_admin"
  on public.usuario_marca_permiso
  for delete
  to authenticated
  using (public.es_admin());

-- Sin update: un permiso se revoca (delete) y se vuelve a otorgar (insert).
revoke update on public.usuario_marca_permiso from authenticated;

-- -----------------------------------------------------------------------------
-- 8. Seed de marcas
-- -----------------------------------------------------------------------------
-- TODO: verificar nombre_wms contra razon_social real en F2.
insert into public.marcas (nombre, nombre_wms, wms_seller_id, color, tipo) values
  ('CHEEKY',     'CHEEKY',        1,    '#3B82F6', 'seller'),
  ('CQQTQ',      'CQQTQ',         2,    '#8B5CF6', 'seller'),
  ('FLY',        'FLY',           3,    '#10B981', 'seller'),
  ('Sin marca',  '__SIN_MARCA__', null, '#F59E0B', 'sin_marca'),
  ('Sin seller', 'SIN SELLER',    null, '#94A3B8', 'sin_seller')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 9. Bootstrap
-- -----------------------------------------------------------------------------
-- Perfiles para usuarios que ya existían antes de crear el trigger.
insert into public.perfiles (user_id)
select id from auth.users
on conflict do nothing;

-- Primer admin (ejecutar MANUALMENTE reemplazando el email):
-- update public.perfiles set es_admin = true where user_id = (select id from auth.users where email = '<EMAIL_ADMIN>');
