-- Grupos de clientes: quitar y mover clientes entre grupos del maestro base.
--
-- maestros_grupos_fijar_clientes(p_filas jsonb)
--   p_filas = [{ "codigo_cliente": "1234", "grupos": ["Martes Propios"] }, ...]
--   Para cada cliente del array, sus grupos pasan a ser EXACTAMENTE los de "grupos":
--   se borran las membresías que no están en la lista y se agregan las que faltan.
--   "grupos": [] lo saca de todos los grupos. Los grupos que no existen se crean.
--   Los clientes que no vienen en el array no se tocan. Solo admin.

create or replace function public.maestros_grupos_fijar_clientes(p_filas jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_clientes integer := 0;
  v_grupos_nuevos integer := 0;
  v_quitadas integer := 0;
  v_agregadas integer := 0;
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN' using errcode = '42501', detail = 'Solo un administrador puede editar los grupos de clientes.';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_filas debe ser un array JSON no vacío.';
  end if;
  if jsonb_array_length(p_filas) > 5000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Máximo 5000 clientes (llegaron %s).', jsonb_array_length(p_filas));
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_filas) f
    where jsonb_typeof(f) <> 'object'
       or coalesce(btrim(f ->> 'codigo_cliente'), '') = ''
       or jsonb_typeof(f -> 'grupos') is distinct from 'array'
       or exists (select 1 from jsonb_array_elements(f -> 'grupos') g
                  where jsonb_typeof(g) <> 'string' or btrim(g #>> '{}') = '')
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023',
      detail = 'Cada fila debe tener "codigo_cliente" y "grupos" (array de nombres no vacíos).';
  end if;
  if (select count(distinct btrim(f ->> 'codigo_cliente')) from jsonb_array_elements(p_filas) f)
     <> jsonb_array_length(p_filas) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay códigos de cliente repetidos.';
  end if;

  create temporary table tmp_fijar (codigo_cliente text not null, grupo text) on commit drop;
  -- Una fila por (cliente, grupo); los clientes sin grupos quedan con grupo null.
  insert into tmp_fijar (codigo_cliente, grupo)
  select distinct btrim(f ->> 'codigo_cliente'), btrim(g #>> '{}')
  from jsonb_array_elements(p_filas) f
  left join lateral jsonb_array_elements(f -> 'grupos') g on true;

  select count(distinct codigo_cliente) into v_clientes from tmp_fijar;

  insert into public.grupos_clientes (nombre)
  select distinct grupo from tmp_fijar where grupo is not null
  on conflict (nombre) do nothing;
  get diagnostics v_grupos_nuevos = row_count;

  delete from public.grupos_clientes_miembros m
  where m.codigo_cliente in (select codigo_cliente from tmp_fijar)
    and not exists (
      select 1 from tmp_fijar t join public.grupos_clientes g on g.nombre = t.grupo
      where t.codigo_cliente = m.codigo_cliente and g.id = m.grupo_id
    );
  get diagnostics v_quitadas = row_count;

  insert into public.grupos_clientes_miembros (codigo_cliente, grupo_id)
  select t.codigo_cliente, g.id
  from tmp_fijar t join public.grupos_clientes g on g.nombre = t.grupo
  on conflict (codigo_cliente, grupo_id) do nothing;
  get diagnostics v_agregadas = row_count;

  return jsonb_build_object(
    'clientes', v_clientes,
    'grupos_nuevos', v_grupos_nuevos,
    'quitadas', v_quitadas,
    'agregadas', v_agregadas
  );
end;
$function$;

revoke all on function public.maestros_grupos_fijar_clientes(jsonb) from public, anon;
grant execute on function public.maestros_grupos_fijar_clientes(jsonb) to authenticated;
