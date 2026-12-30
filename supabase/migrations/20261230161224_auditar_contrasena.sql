-- Deja en la auditoría que un administrador le cambió la contraseña a un usuario.
-- La contraseña la cambia Supabase Auth desde el servidor del tablero; acá solo se anota
-- quién y a quién, nunca la contraseña. public.auditoria no admite escrituras directas,
-- por eso SECURITY DEFINER.
create or replace function public.auditar_contrasena(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.es_admin() then
    raise exception 'SOLO_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.perfiles p where p.user_id = p_user) then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002';
  end if;
  insert into public.auditoria (actor_id, entidad, accion, user_id, detalle)
  values ((select auth.uid()), 'perfil', 'actualizar', p_user, jsonb_build_object('contraseña', 'cambiada'));
end;
$$;

comment on function public.auditar_contrasena(uuid) is
  'Anota en la auditoría que el admin de la sesión le cambió la contraseña a p_user.';

revoke execute on function public.auditar_contrasena(uuid) from public, anon;
grant execute on function public.auditar_contrasena(uuid) to authenticated;
