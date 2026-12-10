-- Ingesta: marcar una ejecución como fallida debe ser instantáneo.
--
-- Antes, `ingesta_fallar` borraba en la misma llamada las filas de staging de la ejecución.
-- Con una carga grande (26k filas) y la base cargada, ese borrado superó el statement_timeout
-- de 8 s del rol authenticated: la ejecución quedó en 'en_curso' y bloqueó el módulo.
--
-- Ahora:
--   * `ingesta_fallar` solo cambia el estado (un UPDATE por PK).
--   * `ingesta_limpiar_staging(modulo)` borra las filas de staging del módulo cuya ejecución
--     ya no está en curso (fallidas o vencidas). No toca filas de una ejecución en curso.
--   * `ingesta_iniciar` e `ingesta_iniciar_produccion` la llaman bajo el advisory lock del
--     módulo, después de vencer las ejecuciones de más de 10 minutos.
-- `ingesta_confirmar` no cambia: sigue borrando el staging de la ejecución que confirma.

create or replace function public.ingesta_limpiar_staging(p_modulo text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if p_modulo = 'noecom' then
    delete from public.ingesta_staging_grupo_pedidos s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
    delete from public.ingesta_staging_tiendas_destino s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
    delete from public.ingesta_staging_grupo_tienda_pedidos s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  elsif p_modulo = 'ecom' then
    delete from public.ingesta_staging_pedidos_ecom s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  elsif p_modulo = 'produccion' then
    delete from public.ingesta_staging_productividad s
    where not exists (select 1 from public.ingesta_ejecuciones e where e.id = s.ingesta_id and e.estado = 'en_curso');
  end if;
end;
$function$;

-- Uso interno (la llaman las funciones security definer de inicio): nadie la ejecuta directo.
revoke all on function public.ingesta_limpiar_staging(text) from public, anon, authenticated;

create or replace function public.ingesta_fallar(p_id uuid, p_error text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  -- Solo el estado: el staging lo limpia el próximo inicio del módulo (ingesta_limpiar_staging).
  update public.ingesta_ejecuciones e
  set estado = 'error', error = left(coalesce(p_error, 'Error desconocido.'), 1000), paso = null, finalizada_en = clock_timestamp()
  where e.id = p_id and e.iniciado_por = (select auth.uid()) and e.estado = 'en_curso';
end;
$function$;

create or replace function public.ingesta_iniciar(p_modulo text)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid()); v_email text; v_en_curso uuid; v_ultima_ok timestamptz; v_id uuid;
begin
  if p_modulo is null or p_modulo not in ('noecom', 'ecom') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Módulo inválido: ' || coalesce(p_modulo, 'null');
  end if;
  if v_uid is null or not (
    public.es_admin()
    or exists (select 1 from public.usuario_marca_permiso ump join public.marcas m on m.id = ump.marca_id and m.activa
               where ump.user_id = v_uid and ump.permiso = p_modulo || '.actualizar')
  ) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ' || p_modulo || '.actualizar en alguna marca.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:' || p_modulo));
  update public.ingesta_ejecuciones e
  set estado = 'error', error = 'La lectura anterior no terminó (tiempo agotado).', paso = null, finalizada_en = clock_timestamp()
  where e.modulo = p_modulo and e.estado = 'en_curso' and e.iniciada_en < clock_timestamp() - interval '10 minutes';
  perform public.ingesta_limpiar_staging(p_modulo);
  select e.id into v_en_curso from public.ingesta_ejecuciones e where e.modulo = p_modulo and e.estado = 'en_curso' limit 1;
  if v_en_curso is not null then
    raise exception 'EN_CURSO' using errcode = 'P0001', detail = v_en_curso::text;
  end if;
  select max(e.finalizada_en) into v_ultima_ok from public.ingesta_ejecuciones e where e.modulo = p_modulo and e.estado = 'ok';
  if v_ultima_ok is not null and v_ultima_ok > clock_timestamp() - interval '2 minutes' then
    raise exception 'MUY_PRONTO' using errcode = 'P0001',
      detail = greatest(1, ceil(extract(epoch from (v_ultima_ok + interval '2 minutes' - clock_timestamp()))))::integer::text;
  end if;
  select coalesce(u.email, p.email) into v_email from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = v_uid;
  insert into public.ingesta_ejecuciones (modulo, estado, paso, iniciado_por, iniciado_por_email)
  values (p_modulo, 'en_curso', 'Iniciando…', v_uid, v_email) returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.ingesta_iniciar_produccion(p_desde date, p_hasta date)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare v_uid uuid := (select auth.uid()); v_email text; v_en_curso uuid; v_id uuid;
begin
  if v_uid is null or not (
    public.es_admin()
    or exists (select 1 from public.usuario_marca_permiso ump join public.marcas m on m.id = ump.marca_id and m.activa
               where ump.user_id = v_uid and ump.permiso in ('produccion.actualizar', 'produccion.importar'))
  ) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere produccion.actualizar o produccion.importar en alguna marca.';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'p_desde y p_hasta son obligatorios.';
  end if;
  if p_desde > p_hasta then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'La fecha desde no puede ser posterior a la fecha hasta.';
  end if;
  if (p_hasta - p_desde) + 1 > 7 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('Máximo 7 días por importación (llegaron %s).', (p_hasta - p_desde) + 1);
  end if;
  if p_hasta > current_date + 1 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'La fecha hasta no puede ser futura.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ingesta:produccion'));
  update public.ingesta_ejecuciones e
  set estado = 'error', error = 'La lectura anterior no terminó (tiempo agotado).', paso = null, finalizada_en = clock_timestamp()
  where e.modulo = 'produccion' and e.estado = 'en_curso' and e.iniciada_en < clock_timestamp() - interval '10 minutes';
  perform public.ingesta_limpiar_staging('produccion');
  select e.id into v_en_curso from public.ingesta_ejecuciones e where e.modulo = 'produccion' and e.estado = 'en_curso' limit 1;
  if v_en_curso is not null then
    raise exception 'EN_CURSO' using errcode = 'P0001', detail = v_en_curso::text;
  end if;
  select coalesce(u.email, p.email) into v_email from auth.users u left join public.perfiles p on p.user_id = u.id where u.id = v_uid;
  insert into public.ingesta_ejecuciones (modulo, estado, paso, iniciado_por, iniciado_por_email, rango_desde, rango_hasta)
  values ('produccion', 'en_curso', 'Iniciando…', v_uid, v_email, p_desde, p_hasta)
  returning id into v_id;
  return v_id;
end;
$function$;
