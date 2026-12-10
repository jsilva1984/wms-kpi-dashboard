-- Importar maestros = AGREGAR, nunca borrar.
-- Clientes: inserta solo los códigos que no existen (los existentes quedan sin cambios).
-- Grupos: crea los grupos nuevos e inserta solo las membresías (código, grupo) que no existen.
-- Se mantienen nombres y tipos de retorno para no romper la app ya desplegada.

create or replace function public.maestros_reemplazar_clientes(p_filas jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare v_dups text; v_n integer := 0;
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN' using errcode = '42501', detail = 'Solo un administrador puede importar clientes.';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_filas debe ser un array JSON no vacío.';
  end if;
  if jsonb_array_length(p_filas) > 20000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Máximo 20000 clientes (llegaron %s).', jsonb_array_length(p_filas));
  end if;
  if exists (select 1 from jsonb_array_elements(p_filas) f
             where jsonb_typeof(f) <> 'object' or coalesce(btrim(f ->> 'codigo'), '') = '' or coalesce(btrim(f ->> 'nombre'), '') = '') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Cada fila debe ser un objeto con "codigo" y "nombre" no vacíos.';
  end if;
  select string_agg(d.codigo, ', ' order by d.codigo) into v_dups
  from (select btrim(f ->> 'codigo') as codigo from jsonb_array_elements(p_filas) f group by 1 having count(*) > 1 order by 1 limit 5) d;
  if v_dups is not null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Códigos de cliente duplicados en el archivo: ' || v_dups;
  end if;
  begin
    insert into public.clientes (codigo, nombre, canal, cp, tipo_doc, num_doc, provincia, localidad, barrio, calle, num, piso, depto, mail, tel, tipo, borrado)
    select btrim(r.codigo), btrim(r.nombre),
      nullif(btrim(r.canal), ''), nullif(btrim(r.cp), ''), nullif(btrim(r.tipo_doc), ''), nullif(btrim(r.num_doc), ''),
      nullif(btrim(r.provincia), ''), nullif(btrim(r.localidad), ''), nullif(btrim(r.barrio), ''), nullif(btrim(r.calle), ''),
      nullif(btrim(r.num), ''), nullif(btrim(r.piso), ''), nullif(btrim(r.depto), ''), nullif(btrim(r.mail), ''),
      nullif(btrim(r.tel), ''), nullif(btrim(r.tipo), ''), nullif(btrim(r.borrado), '')
    from jsonb_populate_recordset(null::public.clientes, p_filas) r
    on conflict (codigo) do nothing;
    get diagnostics v_n = row_count;
  exception
    when invalid_text_representation or invalid_parameter_value or not_null_violation then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Fila inválida: ' || sqlerrm;
  end;
  return v_n;
end;
$function$;

create or replace function public.maestros_reemplazar_grupos(p_filas jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare v_nombres text[]; v_grupos_nuevos integer := 0; v_miembros integer := 0; v_distintas integer := 0;
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN' using errcode = '42501', detail = 'Solo un administrador puede importar grupos de clientes.';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_filas debe ser un array JSON no vacío.';
  end if;
  if jsonb_array_length(p_filas) > 50000 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Máximo 50000 filas (llegaron %s).', jsonb_array_length(p_filas));
  end if;
  if exists (select 1 from jsonb_array_elements(p_filas) f
             where jsonb_typeof(f) <> 'object' or coalesce(btrim(f ->> 'grupo'), '') = '' or coalesce(btrim(f ->> 'codigo_cliente'), '') = '') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Cada fila debe ser un objeto con "grupo" y "codigo_cliente" no vacíos.';
  end if;
  select array_agg(distinct btrim(f ->> 'grupo')) into v_nombres from jsonb_array_elements(p_filas) f;
  insert into public.grupos_clientes (nombre) select unnest(v_nombres) on conflict (nombre) do nothing;
  get diagnostics v_grupos_nuevos = row_count;
  select count(*) into v_distintas
  from (select distinct btrim(f ->> 'codigo_cliente'), btrim(f ->> 'grupo') from jsonb_array_elements(p_filas) f) d;
  insert into public.grupos_clientes_miembros (codigo_cliente, grupo_id)
  select distinct btrim(f ->> 'codigo_cliente'), g.id
  from jsonb_array_elements(p_filas) f join public.grupos_clientes g on g.nombre = btrim(f ->> 'grupo')
  on conflict (codigo_cliente, grupo_id) do nothing;
  get diagnostics v_miembros = row_count;
  return jsonb_build_object(
    'grupos', cardinality(v_nombres),
    'grupos_nuevos', v_grupos_nuevos,
    'miembros', v_miembros,
    'existentes', v_distintas - v_miembros,
    'asignaciones_borradas', 0
  );
end;
$function$;
