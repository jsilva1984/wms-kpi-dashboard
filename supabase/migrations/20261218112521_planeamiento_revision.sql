-- =============================================================================
-- Planeamiento F2.1: Pedidos en revisión (doc §12.3). Contrato: src/schemas/planificacion/revision.ts
-- Pedidos No Ecom frenados (faltante de stock): no aparecen en el árbol de Planificar pedidos, no se pueden cerrar en
-- un plan y salen de "Pendientes de planificar" (noecom_pendientes). Escritura solo por RPC con noecom.planificar.
-- =============================================================================

create table public.planificar_grt_revision (
  pedido            text primary key check (pedido ~ '^[A-Za-z0-9._-]{1,40}$'),
  motivo            text check (motivo is null or length(motivo) <= 200),
  creado_por        uuid references auth.users (id) on delete set null,
  creado_por_email  text,
  creado_en         timestamptz not null default now()
);
comment on table public.planificar_grt_revision is
  'Pedidos No Ecom en revisión: fuera del árbol de Planificar pedidos y de Pendientes de planificar. Escritura por RPC.';

alter table public.planificar_grt_revision enable row level security;
create policy planificar_grt_revision_select on public.planificar_grt_revision
  for select to authenticated
  using (public.planificar_puede_ver() or public.tiene_permiso_alguna('noecom.pendientes'));
revoke all on public.planificar_grt_revision from anon, authenticated;
grant select on public.planificar_grt_revision to authenticated;

-- Pedidos en revisión, para filtros dentro de funciones invoker (sin depender de la RLS de quien llama).
create or replace function public.pedidos_en_revision()
returns setof text language sql stable security definer set search_path to '' as $function$
  select r.pedido from public.planificar_grt_revision r where (select auth.uid()) is not null;
$function$;
revoke all on function public.pedidos_en_revision() from public, anon;
grant execute on function public.pedidos_en_revision() to authenticated;

-- Agrega pedidos a revisión (upsert: si ya estaba, actualiza el motivo). Devuelve cuántos se escribieron.
create or replace function public.planificar_revision_agregar(p_pedidos text[], p_motivo text)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_n integer;
begin
  if not public.tiene_permiso_alguna('noecom.planificar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar.';
  end if;
  if p_pedidos is null or cardinality(p_pedidos) = 0 or cardinality(p_pedidos) > 200 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Mandá de 1 a 200 pedidos.';
  end if;
  if exists (select 1 from unnest(p_pedidos) p where p is null or p !~ '^[A-Za-z0-9._-]{1,40}$') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay un pedido inválido.';
  end if;
  insert into public.planificar_grt_revision (pedido, motivo, creado_por, creado_por_email)
  select distinct p, left(nullif(btrim(p_motivo), ''), 200), v_uid, public.planificar_email(v_uid)
  from unnest(p_pedidos) p
  on conflict (pedido) do update set motivo = excluded.motivo;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.planificar_revision_agregar(text[], text) from public, anon;
grant execute on function public.planificar_revision_agregar(text[], text) to authenticated;

-- Saca pedidos de revisión. Devuelve cuántos se borraron.
create or replace function public.planificar_revision_quitar(p_pedidos text[])
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('noecom.planificar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere noecom.planificar.';
  end if;
  if p_pedidos is null or cardinality(p_pedidos) = 0 or cardinality(p_pedidos) > 200 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Mandá de 1 a 200 pedidos.';
  end if;
  delete from public.planificar_grt_revision r where r.pedido = any (p_pedidos);
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.planificar_revision_quitar(text[]) from public, anon;
grant execute on function public.planificar_revision_quitar(text[]) to authenticated;

-- Pendientes de planificar: igual que antes, pero sin los pedidos en revisión (§12.1).
create or replace function public.noecom_pendientes(p_marcas uuid[], p_mercaderia text default 'producto'::text)
returns table(pedido text, grupo text, nombre_pedido text, codigo_tienda text, cliente text, grupo_cliente text,
              canal text, tipo_pedido text, marca_id uuid, fecha date, dias integer, uni bigint, plan bigint, pend bigint)
language sql stable set search_path to '' as $function$
  select
    x.pedido,
    x.grupo_n,
    max(x.nombre_pedido),
    max(x.codigo_tienda),
    max(x.cliente),
    max(x.grupo_cliente),
    max(x.canal),
    max(x.tipo_pedido),
    min(x.marca_id::text)::uuid,
    max(x.fecha_creacion),
    ((now() at time zone 'America/Argentina/Buenos_Aires')::date - max(x.fecha_creacion))::integer,
    coalesce(sum(x.uni), 0)::bigint,
    coalesce(sum(x.uni_plan), 0)::bigint,
    coalesce(sum(greatest(x.uni - x.uni_plan, 0)), 0)::bigint
  from (
    select
      gp.pedido, gp.nombre_pedido, gp.codigo_tienda, gp.cliente, gp.grupo_cliente, gp.canal,
      gp.tipo_pedido, gp.marca_id, gp.fecha_creacion, gp.uni, gp.uni_plan,
      coalesce(nullif(btrim(gp.grupo), ''), 'SIN GRUPO') as grupo_n
    from public.grupo_pedidos gp
    where gp.marca_id = any (p_marcas)
      and public.noecom_es_insumo(gp.grupo) = (coalesce(p_mercaderia, 'producto') = 'insumos')
      and upper(btrim(coalesce(gp.estado_pedido, ''))) = 'OD_PENDIENTE'
      and gp.uni - gp.uni_plan > 0
      and gp.pedido not in (select public.pedidos_en_revision())
  ) x
  group by x.pedido, x.grupo_n
  order by 10 asc nulls last, 1, 2;
$function$;
