-- =============================================================================
-- BORRADOR: Administración (Fase F1) — usuarios, marcas, permisos, auditoría
--
-- Modelo:
--   * public.perfiles.email: copia de auth.users.email, mantenida por triggers
--     (alta: crear_perfil; cambio de email: sincronizar_email_perfil). La app
--     NO edita el email: authenticated solo tiene UPDATE (nombre, es_admin).
--   * Guarda anti-bloqueo (proteger_admin): un admin no puede quitarse el rol a
--     sí mismo (AUTO_DEGRADACION) y nunca puede quedar el sistema sin admins
--     (ULTIMO_ADMIN).
--   * public.auditoria: historial append-only, SIN foreign keys (sobrevive a
--     borrados de usuarios/marcas). Se llena SOLO desde triggers SECURITY
--     DEFINER sobre usuario_marca_permiso, perfiles y marcas. authenticated
--     solo puede leer (y la RLS lo limita a admins).
--   * public.auditoria_detalle: vista security_invoker que resuelve emails y
--     nombre de marca (con fallback a detalle si la marca ya no existe).
--   * public.aplicar_permisos(p_user, p_otorgar, p_revocar): RPC SECURITY
--     INVOKER que aplica el diff de permisos en una sola transacción (respeta
--     la RLS de usuario_marca_permiso: solo admin).
--
-- Contrato de origen: src/schemas/admin/admin.ts
-- Requisito: migración 20261209122019_tenancy.sql + 20261209123135_grants_tenancy.sql.
-- Recordatorio del proyecto: las tablas/vistas nuevas de `public` NO reciben
-- grants por defecto para authenticated; todo grant aquí es explícito.
-- Estado: DRAFT. Pendiente de revisión del Senior antes de mover a migrations/.
-- Script re-ejecutable (idempotente).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. perfiles.email
-- -----------------------------------------------------------------------------
alter table public.perfiles add column if not exists email text;

comment on column public.perfiles.email is
  'Copia de auth.users.email (sincronizada por trigger). No editable desde la app.';

-- Backfill desde auth.users (antes del índice único).
update public.perfiles p
set email = u.email
from auth.users u
where u.id = p.user_id
  and p.email is distinct from u.email;

create unique index if not exists perfiles_email_lower_uidx
  on public.perfiles (lower(email))
  where email is not null;

-- Alta: ahora también copia el email.
create or replace function public.crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (user_id, nombre, email)
  values (new.id, new.raw_user_meta_data ->> 'nombre', new.email)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

comment on function public.crear_perfil() is
  'Trigger: crea el perfil (nombre y email) al insertarse un usuario en auth.users.';

revoke execute on function public.crear_perfil() from public, anon, authenticated;
-- (El trigger on_auth_user_created ya existe desde la migración de tenancy.)

-- Cambio de email en auth.users -> perfiles.email.
create or replace function public.sincronizar_email_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.perfiles
  set email = new.email
  where user_id = new.id;
  return new;
end;
$$;

comment on function public.sincronizar_email_perfil() is
  'Trigger: replica en perfiles.email los cambios de auth.users.email.';

revoke execute on function public.sincronizar_email_perfil() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.sincronizar_email_perfil();

-- Column grants: la app solo puede editar nombre y es_admin (la RLS exige admin).
-- Revocar UPDATE a nivel tabla revoca también los privilegios de columna,
-- por eso el grant por columnas va después (idempotente).
revoke update on public.perfiles from authenticated;
grant update (nombre, es_admin) on public.perfiles to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Guarda anti-bloqueo de administradores
-- -----------------------------------------------------------------------------
create or replace function public.proteger_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.es_admin and not new.es_admin then
    if old.user_id = (select auth.uid()) then
      raise exception 'AUTO_DEGRADACION'
        using errcode = 'P0001',
              detail  = 'Un administrador no puede quitarse a sí mismo el rol.';
    end if;

    -- Serializa degradaciones concurrentes (dos admins degradándose entre sí):
    -- la segunda transacción espera y luego ve el commit de la primera.
    perform pg_advisory_xact_lock(hashtext('public.proteger_admin'));

    if not exists (
      select 1
      from public.perfiles p
      where p.es_admin
        and p.user_id <> old.user_id
    ) then
      raise exception 'ULTIMO_ADMIN'
        using errcode = 'P0001',
              detail  = 'Debe quedar al menos un administrador.';
    end if;
  end if;
  return new;
end;
$$;

comment on function public.proteger_admin() is
  'Trigger: impide auto-degradarse de admin y dejar el sistema sin administradores.';

revoke execute on function public.proteger_admin() from public, anon, authenticated;

drop trigger if exists perfiles_proteger_admin on public.perfiles;
create trigger perfiles_proteger_admin
  before update of es_admin on public.perfiles
  for each row execute function public.proteger_admin();

-- -----------------------------------------------------------------------------
-- 3. Tabla public.auditoria
-- -----------------------------------------------------------------------------
create table if not exists public.auditoria (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default clock_timestamp(),
  actor_id    uuid,
  entidad     text not null check (entidad in ('permiso', 'perfil', 'marca')),
  accion      text not null check (accion in ('otorgar', 'revocar', 'crear', 'actualizar', 'eliminar')),
  user_id     uuid,
  marca_id    uuid,
  permiso     text,
  detalle     jsonb not null default '{}'::jsonb
);
-- Sin foreign keys a propósito: el historial sobrevive a borrados.

create index if not exists auditoria_created_at_idx
  on public.auditoria (created_at desc);

comment on table public.auditoria is
  'Historial append-only de cambios de administración. Se escribe solo desde triggers SECURITY DEFINER.';
comment on column public.auditoria.actor_id is 'auth.uid() de quien hizo el cambio; null = sistema / service role.';
comment on column public.auditoria.entidad is 'Entidad afectada: permiso | perfil | marca.';
comment on column public.auditoria.accion is 'otorgar | revocar | crear | actualizar | eliminar.';
comment on column public.auditoria.user_id is 'Usuario afectado (permiso/perfil). Sin FK.';
comment on column public.auditoria.marca_id is 'Marca afectada (permiso/marca). Sin FK.';
comment on column public.auditoria.permiso is 'Clave del permiso (entidad = permiso).';
comment on column public.auditoria.detalle is 'Datos extra: antes/después de campos cambiados, nombre de marca, etc.';

alter table public.auditoria enable row level security;

drop policy if exists "auditoria_select_admin" on public.auditoria;
create policy "auditoria_select_admin"
  on public.auditoria
  for select
  to authenticated
  using (public.es_admin());
-- Sin políticas de escritura.

revoke all on public.auditoria from anon;
revoke all on public.auditoria from authenticated;
grant select on public.auditoria to authenticated;
grant select on public.auditoria to service_role;

-- -----------------------------------------------------------------------------
-- 4. Triggers de auditoría
-- -----------------------------------------------------------------------------

-- ---- usuario_marca_permiso: otorgar / revocar -------------------------------
create or replace function public.auditar_usuario_marca_permiso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user     uuid;
  v_marca    uuid;
  v_permiso  text;
  v_accion   text;
  v_nombre   text;
begin
  if tg_op = 'INSERT' then
    v_user := new.user_id; v_marca := new.marca_id; v_permiso := new.permiso;
    v_accion := 'otorgar';
  else
    v_user := old.user_id; v_marca := old.marca_id; v_permiso := old.permiso;
    v_accion := 'revocar';
  end if;

  -- Nombre de la marca como respaldo para la vista (null si ya no existe,
  -- p. ej. revocación en cascada por borrado de la marca).
  select m.nombre into v_nombre from public.marcas m where m.id = v_marca;

  insert into public.auditoria (actor_id, entidad, accion, user_id, marca_id, permiso, detalle)
  values (
    (select auth.uid()),
    'permiso',
    v_accion,
    v_user,
    v_marca,
    v_permiso,
    jsonb_strip_nulls(jsonb_build_object('marca_nombre', v_nombre))
  );
  return null;
end;
$$;

comment on function public.auditar_usuario_marca_permiso() is
  'Trigger: audita otorgamiento (INSERT) y revocación (DELETE) de permisos.';

revoke execute on function public.auditar_usuario_marca_permiso() from public, anon, authenticated;

drop trigger if exists usuario_marca_permiso_auditar on public.usuario_marca_permiso;
create trigger usuario_marca_permiso_auditar
  after insert or delete on public.usuario_marca_permiso
  for each row execute function public.auditar_usuario_marca_permiso();

-- ---- perfiles: actualizar (es_admin / nombre) -------------------------------
create or replace function public.auditar_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_detalle jsonb := '{}'::jsonb;
begin
  if old.es_admin is distinct from new.es_admin then
    v_detalle := v_detalle || jsonb_build_object(
      'es_admin', jsonb_build_object('antes', old.es_admin, 'despues', new.es_admin));
  end if;
  if old.nombre is distinct from new.nombre then
    v_detalle := v_detalle || jsonb_build_object(
      'nombre', jsonb_build_object('antes', old.nombre, 'despues', new.nombre));
  end if;

  if v_detalle <> '{}'::jsonb then
    insert into public.auditoria (actor_id, entidad, accion, user_id, detalle)
    values ((select auth.uid()), 'perfil', 'actualizar', new.user_id, v_detalle);
  end if;
  return null;
end;
$$;

comment on function public.auditar_perfil() is
  'Trigger: audita cambios de es_admin y nombre en perfiles (detalle con antes/después).';

revoke execute on function public.auditar_perfil() from public, anon, authenticated;

drop trigger if exists perfiles_auditar on public.perfiles;
create trigger perfiles_auditar
  after update on public.perfiles
  for each row
  when (old.es_admin is distinct from new.es_admin
        or old.nombre is distinct from new.nombre)
  execute function public.auditar_perfil();

-- ---- marcas: crear / actualizar / eliminar ----------------------------------
-- detalle:
--   crear/eliminar: {"nombre": ..., "nombre_wms": ..., "wms_seller_id": ..., "color": ..., "activa": ...}
--   actualizar:     {"nombre": <nombre actual>, "cambios": {"<campo>": {"antes": ..., "despues": ...}}}
-- ("nombre" siempre es texto plano para que la vista lo use como respaldo.)
create or replace function public.auditar_marca()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cambios jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.auditoria (actor_id, entidad, accion, marca_id, detalle)
    values (
      (select auth.uid()), 'marca', 'crear', new.id,
      jsonb_build_object(
        'nombre', new.nombre, 'nombre_wms', new.nombre_wms,
        'wms_seller_id', new.wms_seller_id, 'color', new.color, 'activa', new.activa)
    );
    return null;

  elsif tg_op = 'DELETE' then
    insert into public.auditoria (actor_id, entidad, accion, marca_id, detalle)
    values (
      (select auth.uid()), 'marca', 'eliminar', old.id,
      jsonb_build_object(
        'nombre', old.nombre, 'nombre_wms', old.nombre_wms,
        'wms_seller_id', old.wms_seller_id, 'color', old.color, 'activa', old.activa)
    );
    return null;
  end if;

  -- UPDATE
  if old.nombre is distinct from new.nombre then
    v_cambios := v_cambios || jsonb_build_object(
      'nombre', jsonb_build_object('antes', old.nombre, 'despues', new.nombre));
  end if;
  if old.nombre_wms is distinct from new.nombre_wms then
    v_cambios := v_cambios || jsonb_build_object(
      'nombre_wms', jsonb_build_object('antes', old.nombre_wms, 'despues', new.nombre_wms));
  end if;
  if old.wms_seller_id is distinct from new.wms_seller_id then
    v_cambios := v_cambios || jsonb_build_object(
      'wms_seller_id', jsonb_build_object('antes', old.wms_seller_id, 'despues', new.wms_seller_id));
  end if;
  if old.color is distinct from new.color then
    v_cambios := v_cambios || jsonb_build_object(
      'color', jsonb_build_object('antes', old.color, 'despues', new.color));
  end if;
  if old.activa is distinct from new.activa then
    v_cambios := v_cambios || jsonb_build_object(
      'activa', jsonb_build_object('antes', old.activa, 'despues', new.activa));
  end if;

  if v_cambios <> '{}'::jsonb then
    insert into public.auditoria (actor_id, entidad, accion, marca_id, detalle)
    values (
      (select auth.uid()), 'marca', 'actualizar', new.id,
      jsonb_build_object('nombre', new.nombre, 'cambios', v_cambios)
    );
  end if;
  return null;
end;
$$;

comment on function public.auditar_marca() is
  'Trigger: audita alta, cambios (nombre, nombre_wms, wms_seller_id, color, activa) y baja de marcas.';

revoke execute on function public.auditar_marca() from public, anon, authenticated;

drop trigger if exists marcas_auditar_insert_delete on public.marcas;
create trigger marcas_auditar_insert_delete
  after insert or delete on public.marcas
  for each row execute function public.auditar_marca();

drop trigger if exists marcas_auditar_update on public.marcas;
create trigger marcas_auditar_update
  after update on public.marcas
  for each row
  when (old.nombre        is distinct from new.nombre
     or old.nombre_wms    is distinct from new.nombre_wms
     or old.wms_seller_id is distinct from new.wms_seller_id
     or old.color         is distinct from new.color
     or old.activa        is distinct from new.activa)
  execute function public.auditar_marca();

-- -----------------------------------------------------------------------------
-- 5. Vista public.auditoria_detalle (security_invoker)
-- -----------------------------------------------------------------------------
-- Con security_invoker, la RLS de auditoria/perfiles/marcas se evalúa con el
-- usuario que consulta: solo un admin ve filas (y puede resolver los joins).
create or replace view public.auditoria_detalle
with (security_invoker = true)
as
select
  a.id,
  a.created_at,
  a.entidad,
  a.accion,
  a.permiso,
  a.detalle,
  pa.email as actor_email,
  pu.email as usuario_email,
  coalesce(
    m.nombre,
    a.detalle ->> 'marca_nombre',
    case when a.entidad = 'marca' then a.detalle ->> 'nombre' end
  ) as marca_nombre
from public.auditoria a
left join public.perfiles pa on pa.user_id = a.actor_id
left join public.perfiles pu on pu.user_id = a.user_id
left join public.marcas   m  on m.id       = a.marca_id;

comment on view public.auditoria_detalle is
  'Auditoría con emails de actor/usuario y nombre de marca resueltos. security_invoker: solo admins ven filas.';

revoke all on public.auditoria_detalle from anon;
revoke all on public.auditoria_detalle from authenticated;
grant select on public.auditoria_detalle to authenticated;
grant select on public.auditoria_detalle to service_role;

-- -----------------------------------------------------------------------------
-- 6. RPC public.aplicar_permisos (diff atómico)
-- -----------------------------------------------------------------------------
-- p_otorgar / p_revocar: arrays JSON de {"marcaId": uuid, "permiso": text}
-- (camelCase, tal cual PermisoOtorgadoSchema). null se trata como [].
-- Si un mismo par aparece en ambos arrays, gana "otorgar" (se borra y se reinserta).
create or replace function public.aplicar_permisos(
  p_user     uuid,
  p_otorgar  jsonb,
  p_revocar  jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN' using errcode = '42501';
  end if;

  if p_user is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_user es obligatorio.';
  end if;

  if jsonb_typeof(coalesce(p_otorgar, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_revocar, '[]'::jsonb)) <> 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023',
      detail = 'p_otorgar y p_revocar deben ser arrays JSON.';
  end if;

  -- 1) Revocar
  delete from public.usuario_marca_permiso ump
  where ump.user_id = p_user
    and (ump.marca_id, ump.permiso) in (
      select x."marcaId", x.permiso
      from jsonb_to_recordset(coalesce(p_revocar, '[]'::jsonb)) as x("marcaId" uuid, permiso text)
    );

  -- 2) Otorgar
  insert into public.usuario_marca_permiso (user_id, marca_id, permiso, otorgado_por)
  select distinct p_user, x."marcaId", x.permiso, (select auth.uid())
  from jsonb_to_recordset(coalesce(p_otorgar, '[]'::jsonb)) as x("marcaId" uuid, permiso text)
  on conflict do nothing;
end;
$$;

comment on function public.aplicar_permisos(uuid, jsonb, jsonb) is
  'Aplica en una transacción el diff de permisos de un usuario (revocar y luego otorgar). Solo admin.';

revoke execute on function public.aplicar_permisos(uuid, jsonb, jsonb) from public, anon;
grant  execute on function public.aplicar_permisos(uuid, jsonb, jsonb) to authenticated;
