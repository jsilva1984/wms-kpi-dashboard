-- Productividad del CD, Fases 2 y 3: datos compactos para el motor del cliente y configuración común.

-- Datos de las marcas permitidas (o de p_marcas ∩ permitidas) en formato compacto:
-- { d0, nombres[], marcas[{id,nombre}], procesos[], filas[[iNombre, díasDesdeD0, iMarca, iProceso, iArticulo, unidades]] }.
create or replace function public.productividad_datos(p_marcas uuid[] default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v jsonb;
begin
  if not exists (select 1 from public.marcas_del_modulo('productividad')) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere algún permiso de productividad.';
  end if;
  with f as (
    select p.usuario, p.fecha, p.marca_id, p.tipo_proceso, p.articulo, sum(p.unidades)::bigint as u
    from public.productividad_cd p
    where p.marca_id in (select public.marcas_del_modulo('productividad'))
      and (p_marcas is null or p.marca_id = any (p_marcas))
    group by 1, 2, 3, 4, 5
  ),
  n as (select usuario, (row_number() over (order by usuario) - 1)::int as i from (select distinct usuario from f) x),
  m as (select marca_id, (row_number() over (order by marca_id) - 1)::int as i from (select distinct marca_id from f) x),
  pr as (select tipo_proceso, (row_number() over (order by tipo_proceso) - 1)::int as i from (select distinct tipo_proceso from f) x),
  d as (select min(fecha) as d0 from f)
  select jsonb_build_object(
    'd0', (select d0 from d),
    'nombres', coalesce((select jsonb_agg(usuario order by i) from n), '[]'::jsonb),
    'marcas', coalesce((select jsonb_agg(jsonb_build_object('id', m.marca_id, 'nombre', mk.nombre) order by m.i)
                        from m join public.marcas mk on mk.id = m.marca_id), '[]'::jsonb),
    'procesos', coalesce((select jsonb_agg(tipo_proceso order by i) from pr), '[]'::jsonb),
    'filas', coalesce((select jsonb_agg(jsonb_build_array(n.i, f.fecha - d.d0, m.i, pr.i,
                         case f.articulo when 'ROPA' then 0 when 'SHOES' then 1 else 2 end, f.u))
                       from f join n using (usuario) join m using (marca_id) join pr using (tipo_proceso) cross join d),
                      '[]'::jsonb))
  into v;
  return v;
end;
$function$;
revoke all on function public.productividad_datos(uuid[]) from public, anon;
grant execute on function public.productividad_datos(uuid[]) to authenticated;

-- Guarda horario y agrupaciones comunes (permiso productividad.configurar en alguna marca o admin).
create or replace function public.productividad_guardar_config(p_horario jsonb, p_agrupaciones jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not (
    public.es_admin()
    or exists (select 1 from public.usuario_marca_permiso ump join public.marcas m on m.id = ump.marca_id and m.activa
               where ump.user_id = v_uid and ump.permiso = 'productividad.configurar')
  ) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere productividad.configurar.';
  end if;
  if p_horario is null or jsonb_typeof(p_horario) <> 'object' or jsonb_typeof(p_horario -> 'days') <> 'array'
     or jsonb_array_length(p_horario -> 'days') <> 7 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'El horario debe tener 7 días.';
  end if;
  if p_agrupaciones is null or jsonb_typeof(p_agrupaciones) <> 'array' or jsonb_array_length(p_agrupaciones) > 20 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Agrupaciones inválidas.';
  end if;
  update public.productividad_config
  set horario = p_horario, agrupaciones = p_agrupaciones, actualizado_por = v_uid, actualizado_en = now()
  where id = 1;
end;
$function$;
revoke all on function public.productividad_guardar_config(jsonb, jsonb) from public, anon;
grant execute on function public.productividad_guardar_config(jsonb, jsonb) to authenticated;

-- Valores iniciales = los del reporte original.
update public.productividad_config
set horario = '{"pausa":0,"days":[{"in":"08:00","out":"13:00","lIn":"","lOut":""},{"in":"08:00","out":"17:00","lIn":"12:00","lOut":"13:00"},{"in":"08:00","out":"17:00","lIn":"12:00","lOut":"13:00"},{"in":"08:00","out":"17:00","lIn":"12:00","lOut":"13:00"},{"in":"08:00","out":"17:00","lIn":"12:00","lOut":"13:00"},{"in":"08:00","out":"17:00","lIn":"12:00","lOut":"13:00"},{"in":"08:00","out":"13:00","lIn":"","lOut":""}]}'::jsonb,
    agrupaciones = '[{"id":"g1","name":"REMANENTE","procs":["SEPARACION","DEVOLUCIONES"],"on":true,"comb":"sum"},{"id":"g2","name":"ECOM","procs":["PICKING ECOM","FINISHING ECOM"],"on":false,"comb":"max"}]'::jsonb
where id = 1 and horario = '{}'::jsonb;
