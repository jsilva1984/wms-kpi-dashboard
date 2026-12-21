-- =============================================================================
-- Maestro de grupos de clientes TEMPORAL.
-- Contrato: src/schemas/maestros/temporales.ts
--
-- Un temporal = lista de excepciones al maestro base (codigo_cliente -> grupo).
-- Solo uno activo a la vez (índice único parcial). VIGENTE (activo y hasta >= hoy AR)
-- se resuelve en TS (cargarMaestros), no acá.
--
-- Lectura: lectores de No Ecom (misma condición que grupos_clientes).
-- Escritura: solo admin, SOLO vía RPC (sin policies de escritura):
--   grupos_temporales_guardar(p jsonb) returns uuid          SOLO_ADMIN (42501), DATOS_INVALIDOS (22023)
--   grupos_temporales_activar(p_id uuid, p_activo boolean)   SOLO_ADMIN (42501), DATOS_INVALIDOS (22023)
--   grupos_temporales_eliminar(p_id uuid)                    SOLO_ADMIN (42501), DATOS_INVALIDOS (22023)
--
-- Requisitos: 20261209122019_tenancy.sql (es_admin, marcas_del_modulo),
--             20261217124457_planeamiento_grt.sql (planificar_email).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------
create table if not exists public.grupos_temporales (
  id                  uuid primary key default gen_random_uuid(),
  nombre              text not null unique
                        constraint grupos_temporales_nombre_chk check (length(btrim(nombre)) between 1 and 80),
  hasta               date,
  activo              boolean not null default false,
  activado_en         timestamptz,
  activado_por_email  text,
  creado_por          uuid references auth.users (id) on delete set null,
  creado_por_email    text,
  creado_en           timestamptz not null default now(),
  actualizado_en      timestamptz not null default now()
);

-- Solo uno activo a la vez.
create unique index if not exists grupos_temporales_un_activo_uidx
  on public.grupos_temporales ((true)) where activo;

comment on table public.grupos_temporales is
  'Maestros de grupos de clientes temporales (excepciones al maestro base). Solo uno activo. Escritura solo por RPC.';
comment on column public.grupos_temporales.hasta is
  'Último día (inclusive, hora AR) en que se aplica. null = hasta que lo desactiven.';

create table if not exists public.grupos_temporales_miembros (
  id              uuid primary key default gen_random_uuid(),
  temporal_id     uuid not null references public.grupos_temporales (id) on delete cascade,
  codigo_cliente  text not null
                    constraint grupos_temporales_miembros_codigo_chk check (length(codigo_cliente) between 1 and 50),
  grupo           text not null
                    constraint grupos_temporales_miembros_grupo_chk check (length(grupo) between 1 and 120),
  created_at      timestamptz not null default now(),
  constraint grupos_temporales_miembros_temporal_codigo_key unique (temporal_id, codigo_cliente)
);

comment on table public.grupos_temporales_miembros is
  'Excepciones del temporal: código de cliente -> grupo (texto libre). Uno por código. Sin FK a clientes.';


-- -----------------------------------------------------------------------------
-- 2. RLS + grants (solo lectura directa)
-- -----------------------------------------------------------------------------
alter table public.grupos_temporales          enable row level security;
alter table public.grupos_temporales_miembros enable row level security;

drop policy if exists "grupos_temporales_select_noecom" on public.grupos_temporales;
create policy "grupos_temporales_select_noecom"
  on public.grupos_temporales for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('noecom')));

drop policy if exists "grupos_temporales_miembros_select_noecom" on public.grupos_temporales_miembros;
create policy "grupos_temporales_miembros_select_noecom"
  on public.grupos_temporales_miembros for select to authenticated
  using (exists (select 1 from public.marcas_del_modulo('noecom')));

revoke all on public.grupos_temporales, public.grupos_temporales_miembros from anon, authenticated;
grant select on public.grupos_temporales, public.grupos_temporales_miembros to authenticated;
grant all on public.grupos_temporales, public.grupos_temporales_miembros to service_role;


-- -----------------------------------------------------------------------------
-- 3. RPC grupos_temporales_guardar(p) -> id
--    p = {id?: uuid, nombre, hasta: 'YYYY-MM-DD' | null, miembros: [{codigoCliente, grupo}]}
--    Crea (sin id) o actualiza nombre/hasta y reemplaza TODOS los miembros (con id).
-- -----------------------------------------------------------------------------
create or replace function public.grupos_temporales_guardar(p jsonb)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid       uuid := (select auth.uid());
  v_id        uuid;
  v_nombre    text;
  v_hasta     date;
  v_miembros  jsonb;
  v_dups      text;
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN'
      using errcode = '42501', detail = 'Solo un administrador puede guardar grupos temporales.';
  end if;

  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'El cuerpo debe ser un objeto JSON.';
  end if;

  -- id (opcional)
  if nullif(p ->> 'id', '') is not null then
    if (p ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023', detail = 'El id del temporal no es válido.';
    end if;
    v_id := (p ->> 'id')::uuid;
  end if;

  -- nombre
  v_nombre := btrim(coalesce(p ->> 'nombre', ''));
  if length(v_nombre) not between 1 and 80 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'El nombre debe tener entre 1 y 80 caracteres.';
  end if;

  -- hasta
  if p -> 'hasta' is not null and jsonb_typeof(p -> 'hasta') <> 'null' then
    if jsonb_typeof(p -> 'hasta') <> 'string' or (p ->> 'hasta') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023', detail = 'La fecha "hasta" debe tener formato AAAA-MM-DD.';
    end if;
    begin
      v_hasta := (p ->> 'hasta')::date;
    exception
      when invalid_datetime_format or datetime_field_overflow then
        raise exception 'DATOS_INVALIDOS'
          using errcode = '22023', detail = 'La fecha "hasta" no es válida.';
    end;
  end if;

  -- miembros
  v_miembros := p -> 'miembros';
  if v_miembros is null or jsonb_typeof(v_miembros) <> 'array' or jsonb_array_length(v_miembros) = 0 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Cargá al menos un cliente.';
  end if;

  if jsonb_array_length(v_miembros) > 2000 then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023',
            detail  = format('Máximo 2000 clientes (llegaron %s).', jsonb_array_length(v_miembros));
  end if;

  if exists (
    select 1
    from jsonb_array_elements(v_miembros) m
    where jsonb_typeof(m) <> 'object'
       or coalesce(btrim(m ->> 'codigoCliente'), '') = ''
       or coalesce(btrim(m ->> 'grupo'), '') = ''
  ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Cada cliente debe tener código y grupo no vacíos.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(v_miembros) m
    where length(btrim(m ->> 'codigoCliente')) > 50
       or length(btrim(m ->> 'grupo')) > 120
  ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Código de cliente (máx 50) o grupo (máx 120) demasiado largo.';
  end if;

  select string_agg(d.codigo, ', ' order by d.codigo) into v_dups
  from (
    select btrim(m ->> 'codigoCliente') as codigo
    from jsonb_array_elements(v_miembros) m
    group by 1
    having count(*) > 1
    order by 1
    limit 5
  ) d;

  if v_dups is not null then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Hay clientes repetidos: ' || v_dups;
  end if;

  -- nombre repetido con otro temporal (chequeo legible; el unique_violation de abajo cubre la carrera)
  if exists (
    select 1 from public.grupos_temporales t
    where t.nombre = v_nombre and t.id is distinct from v_id
  ) then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Ya existe un temporal con ese nombre.';
  end if;

  -- cabecera
  begin
    if v_id is not null then
      update public.grupos_temporales t
      set nombre = v_nombre,
          hasta = v_hasta,
          actualizado_en = now()
      where t.id = v_id;

      if not found then
        raise exception 'DATOS_INVALIDOS'
          using errcode = '22023', detail = 'El temporal no existe.';
      end if;
    else
      insert into public.grupos_temporales (nombre, hasta, creado_por, creado_por_email)
      values (v_nombre, v_hasta, v_uid, public.planificar_email(v_uid))
      returning id into v_id;
    end if;
  exception
    when unique_violation then
      raise exception 'DATOS_INVALIDOS'
        using errcode = '22023', detail = 'Ya existe un temporal con ese nombre.';
  end;

  -- reemplazo total de miembros
  delete from public.grupos_temporales_miembros m where m.temporal_id = v_id;

  insert into public.grupos_temporales_miembros (temporal_id, codigo_cliente, grupo)
  select v_id, btrim(m ->> 'codigoCliente'), btrim(m ->> 'grupo')
  from jsonb_array_elements(v_miembros) m;

  return v_id;
end;
$function$;

comment on function public.grupos_temporales_guardar(jsonb) is
  'Crea o actualiza un grupo temporal y reemplaza todos sus miembros (solo admin, máx 2000). Devuelve el id. '
  'Errores: SOLO_ADMIN, DATOS_INVALIDOS.';


-- -----------------------------------------------------------------------------
-- 4. RPC grupos_temporales_activar(p_id, p_activo)
--    Activar desactiva el que estuviera activo (solo uno a la vez).
-- -----------------------------------------------------------------------------
create or replace function public.grupos_temporales_activar(p_id uuid, p_activo boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN'
      using errcode = '42501', detail = 'Solo un administrador puede activar o desactivar grupos temporales.';
  end if;

  if p_id is null or p_activo is null then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Faltan el id o el estado.';
  end if;

  -- Serializa activaciones concurrentes (evita 23505 del índice único parcial).
  perform pg_advisory_xact_lock(hashtext('grupos_temporales:activo'));

  perform 1 from public.grupos_temporales t where t.id = p_id for update;
  if not found then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'El temporal no existe.';
  end if;

  if p_activo then
    update public.grupos_temporales t
    set activo = false,
        actualizado_en = now()
    where t.activo and t.id <> p_id;

    update public.grupos_temporales t
    set activo = true,
        activado_en = now(),
        activado_por_email = public.planificar_email(v_uid),
        actualizado_en = now()
    where t.id = p_id;
  else
    update public.grupos_temporales t
    set activo = false,
        actualizado_en = now()
    where t.id = p_id;
  end if;
end;
$function$;

comment on function public.grupos_temporales_activar(uuid, boolean) is
  'Activa (desactivando el activo anterior) o desactiva un grupo temporal (solo admin). '
  'Errores: SOLO_ADMIN, DATOS_INVALIDOS.';


-- -----------------------------------------------------------------------------
-- 5. RPC grupos_temporales_eliminar(p_id) — solo inactivos
-- -----------------------------------------------------------------------------
create or replace function public.grupos_temporales_eliminar(p_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_activo boolean;
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN'
      using errcode = '42501', detail = 'Solo un administrador puede borrar grupos temporales.';
  end if;

  select t.activo into v_activo
  from public.grupos_temporales t
  where t.id = p_id
  for update;

  if not found then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'El temporal no existe.';
  end if;

  if v_activo then
    raise exception 'DATOS_INVALIDOS'
      using errcode = '22023', detail = 'Desactivalo antes de borrarlo.';
  end if;

  delete from public.grupos_temporales t where t.id = p_id;  -- miembros por cascade
end;
$function$;

comment on function public.grupos_temporales_eliminar(uuid) is
  'Borra un grupo temporal inactivo y sus miembros (solo admin). Errores: SOLO_ADMIN, DATOS_INVALIDOS.';


-- -----------------------------------------------------------------------------
-- 6. Grants de ejecución
-- -----------------------------------------------------------------------------
revoke all on function public.grupos_temporales_guardar(jsonb)            from public, anon;
revoke all on function public.grupos_temporales_activar(uuid, boolean)    from public, anon;
revoke all on function public.grupos_temporales_eliminar(uuid)            from public, anon;

grant execute on function public.grupos_temporales_guardar(jsonb)         to authenticated;
grant execute on function public.grupos_temporales_activar(uuid, boolean) to authenticated;
grant execute on function public.grupos_temporales_eliminar(uuid)         to authenticated;
