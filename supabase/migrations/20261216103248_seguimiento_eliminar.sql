-- Seguimiento de Remanentes: eliminar una importación (con sus contenedores) con permiso propio.
insert into public.permisos (clave, modulo, descripcion) values
  ('remanentes.seguimiento_eliminar', 'remanentes', 'Status Remanentes · Seguimiento: eliminar importaciones')
on conflict (clave) do nothing;

-- Quien solo puede eliminar también tiene que ver la pantalla.
create or replace function public.seguimiento_puede_ver()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.tiene_permiso_alguna('remanentes.seguimiento') or public.tiene_permiso_alguna('remanentes.seguimiento_importar')
      or public.tiene_permiso_alguna('remanentes.seguimiento_eliminar');
$function$;

-- Devuelve 1 si la borró, 0 si no existía. Las equivalencias de locales no se tocan.
create or replace function public.seguimiento_eliminar(p_id uuid)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_n integer;
begin
  if not public.tiene_permiso_alguna('remanentes.seguimiento_eliminar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere remanentes.seguimiento_eliminar.';
  end if;
  delete from public.seguimiento_importaciones i where i.id = p_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.seguimiento_eliminar(uuid) from public, anon;
grant execute on function public.seguimiento_eliminar(uuid) to authenticated;
