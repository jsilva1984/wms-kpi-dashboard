-- Feriados pasa a Administración › Maestros: lo edita solo un admin (antes: carga_inicial.datos o remanentes.datos).
create or replace function public.feriados_guardar(p_fecha date, p_descripcion text, p_agregar boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.es_admin() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Solo un administrador puede editar los feriados.';
  end if;
  if p_fecha is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta la fecha.';
  end if;
  if p_agregar then
    insert into public.feriados (fecha, descripcion, creado_por)
    values (p_fecha, nullif(btrim(coalesce(p_descripcion, '')), ''), (select auth.uid()))
    on conflict (fecha) do update set descripcion = excluded.descripcion;
  else
    delete from public.feriados f where f.fecha = p_fecha;
  end if;
end;
$function$;
revoke all on function public.feriados_guardar(date, text, boolean) from public, anon;
grant execute on function public.feriados_guardar(date, text, boolean) to authenticated;
