-- =============================================================================
-- Planeamiento F5: Olas Ecom (reemplaza "ECOM Olas" del Panel, sin Agente).
-- Contrato: src/schemas/planificacion/olasEcom.ts · Doc: replicar-resto-de-modulos.md §12.7 / §12.9-C.
--
-- Tablas: olas_ecom_corridas (una corrida = un filtro courier/sameday/tipo + sector/picker/modalidad) y
--         olas_ecom_olas (las olas elegidas, en orden, con sus paquetes). Lectura con RLS; escritura SOLO por RPC.
-- Permisos (módulo ecom, NO por marca: se chequean con tiene_permiso_alguna):
--   ecom.planificar (ver y armar olas) y ecom.planificar_ejecutar (corridas que escriben en el WMS).
-- Reusa public.planificar_email(uuid) de la migración de GR&T.
--
-- Nota de convención: los id son bigint identity (no uuid) porque el contrato TS los expone como enteros
-- (OlaEcomSchema.id / CorridaEcomSchema.id y la ruta /corridas/[id]/siguiente), igual que planificar_grt_*.
-- =============================================================================

insert into public.permisos (clave, modulo, descripcion) values
  ('ecom.planificar', 'ecom', 'Status Ecom · Olas Ecom: ver y armar olas'),
  ('ecom.planificar_ejecutar', 'ecom', 'Status Ecom · Olas Ecom: planificar en el WMS')
on conflict (clave) do nothing;

-- ¿El usuario actual puede ver Olas Ecom? (cualquiera de los dos permisos, en alguna marca activa, o admin).
create or replace function public.olas_ecom_puede_ver()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.tiene_permiso_alguna('ecom.planificar') or public.tiene_permiso_alguna('ecom.planificar_ejecutar');
$function$;
revoke all on function public.olas_ecom_puede_ver() from public, anon;
grant execute on function public.olas_ecom_puede_ver() to authenticated;

/* ---------------- Tablas ---------------- */

-- Una corrida: el filtro con que se armó la propuesta y el destino (sector / picker / modalidad) de todas sus olas.
-- parametros = {unidades, incluirSu, incompleta}. SU: modalidad 'SU' y sin picker; Multi y AWADA: 'SM' con picker.
create table public.olas_ecom_corridas (
  id                  bigint generated always as identity primary key,
  estado              text not null default 'en_curso'
                      check (estado in ('en_curso', 'completa', 'cortada', 'cancelada', 'error')),
  courier             text not null check (courier in ('intralog', 'meli')),
  sameday             boolean not null,
  tipo                text not null check (tipo in ('multi', 'su', 'awada')),
  parametros          jsonb not null default '{}'::jsonb check (jsonb_typeof(parametros) = 'object'),
  sector_id           integer not null check (sector_id > 0),
  sector_nombre       text not null,
  picker_id           integer check (picker_id is null or picker_id > 0),
  picker_sso          text,
  modalidad           text not null check (modalidad in ('SM', 'SU')),
  pausa_seg           integer not null default 5 check (pausa_seg between 0 and 300),
  olas_pedidas        integer not null default 0 check (olas_pedidas >= 0),
  fallas_seguidas     integer not null default 0,
  cortada_por_fallas  boolean not null default false,
  mensaje             text,
  creada_por          uuid references auth.users (id) on delete set null,
  creada_por_email    text,
  creada_en           timestamptz not null default now(),
  actualizada_en      timestamptz not null default now(),
  finalizada_en       timestamptz,
  constraint olas_ecom_corridas_modalidad check ((modalidad = 'SU') = (tipo = 'su')),
  constraint olas_ecom_corridas_picker check ((picker_id is null) = (tipo = 'su'))
);
create unique index olas_ecom_corridas_una_en_curso on public.olas_ecom_corridas ((true)) where estado = 'en_curso';
create index olas_ecom_corridas_creada_idx on public.olas_ecom_corridas (creada_en desc);

-- Las olas de una corrida, en el orden en que se envían al WMS. paquete_ids = ids de paquete (pedido) del WMS.
-- `cancelada` = no se envió porque la corrida se canceló, se cortó o se abandonó.
create table public.olas_ecom_olas (
  id            bigint generated always as identity primary key,
  corrida_id    bigint not null references public.olas_ecom_corridas (id) on delete cascade,
  orden         integer not null check (orden >= 1),
  nombre        text not null check (length(nombre) between 1 and 60),
  dia           date not null,
  motivo        text,
  pedidos       integer not null check (pedidos >= 1),
  unidades      integer not null check (unidades >= 1),
  paquete_ids   bigint[] not null check (cardinality(paquete_ids) between 1 and 1000
                                         and array_position(paquete_ids, null) is null
                                         and 0 < all (paquete_ids)),
  desde         text,
  hasta         text,
  estado        text not null default 'pendiente'
                check (estado in ('pendiente', 'ok', 'error', 'omitida', 'cancelada')),
  mensaje       text,
  tomado_en     timestamptz,
  ejecutada_en  timestamptz,
  created_at    timestamptz not null default now(),
  unique (corrida_id, orden)
);
create index olas_ecom_olas_corrida_idx on public.olas_ecom_olas (corrida_id, orden);

alter table public.olas_ecom_corridas enable row level security;
alter table public.olas_ecom_olas     enable row level security;

create policy olas_ecom_corridas_select on public.olas_ecom_corridas
  for select to authenticated using (public.olas_ecom_puede_ver());
create policy olas_ecom_olas_select on public.olas_ecom_olas
  for select to authenticated using (public.olas_ecom_puede_ver());

revoke all on public.olas_ecom_corridas, public.olas_ecom_olas from anon, authenticated;
grant select on public.olas_ecom_corridas, public.olas_ecom_olas to authenticated;

/* ---------------- RPC: corridas ---------------- */

-- Cierra una corrida en curso: sus olas sin enviar quedan canceladas (con el motivo). Solo la usan las otras funciones.
create or replace function public.olas_ecom_liberar(p_corrida bigint, p_estado text, p_mensaje text)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  update public.olas_ecom_olas o
  set estado = 'cancelada', mensaje = 'No se envió: ' || coalesce(p_mensaje, 'la corrida terminó.'), tomado_en = null
  where o.corrida_id = p_corrida and o.estado = 'pendiente';
  update public.olas_ecom_corridas c
  set estado = p_estado, mensaje = coalesce(p_mensaje, c.mensaje), finalizada_en = now(), actualizada_en = now()
  where c.id = p_corrida and c.estado = 'en_curso';
end;
$function$;
revoke all on function public.olas_ecom_liberar(bigint, text, text) from public, anon, authenticated;

-- Crea una corrida con sus olas (orden = posición en p_olas, 1..n). El servidor ya rearmó la propuesta y validó que
-- cada ola sea una de ella; acá se valida la forma y que ningún paquete se repita. Una sola corrida en curso a la vez;
-- una sin actividad hace más de 30 minutos se da por abandonada.
-- p_corrida: {courier, sameday, tipo, parametros, sector_id, sector_nombre, picker_id, picker_sso, modalidad, pausa_seg}
-- p_olas:    [{nombre, dia, motivo, pedidos, unidades, paquete_ids, desde, hasta}]
create or replace function public.olas_ecom_crear_corrida(p_corrida jsonb, p_olas jsonb)
returns bigint language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_id bigint; v_vieja record; v_total integer; v_distintos integer;
begin
  if not public.tiene_permiso_alguna('ecom.planificar_ejecutar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ecom.planificar_ejecutar.';
  end if;
  if p_corrida is null or jsonb_typeof(p_corrida) <> 'object' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Corrida inválida.';
  end if;
  if p_olas is null or jsonb_typeof(p_olas) <> 'array' or jsonb_array_length(p_olas) not between 1 and 500 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Una corrida lleva de 1 a 500 olas.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_olas) x
             where jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'paquete_ids') is distinct from 'array') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Cada ola necesita su lista de paquetes.';
  end if;
  select count(*), count(distinct p.v) into v_total, v_distintos
  from jsonb_array_elements(p_olas) x, jsonb_array_elements_text(x -> 'paquete_ids') as p(v);
  if v_total <> v_distintos then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Un pedido figura en dos olas.';
  end if;

  perform pg_advisory_xact_lock(hashtext('olas_ecom'));
  select * into v_vieja from public.olas_ecom_corridas c where c.estado = 'en_curso';
  if found then
    if v_vieja.actualizada_en > now() - interval '30 minutes' then
      raise exception 'CONFLICTO' using errcode = '23505',
        detail = 'Ya hay una corrida de Olas Ecom en curso: continuala o cancelala.';
    end if;
    perform public.olas_ecom_liberar(v_vieja.id, 'error', 'Se abandonó sin terminar (sin actividad por más de 30 minutos).');
  end if;

  insert into public.olas_ecom_corridas (courier, sameday, tipo, parametros, sector_id, sector_nombre, picker_id,
    picker_sso, modalidad, pausa_seg, olas_pedidas, creada_por, creada_por_email)
  values (p_corrida ->> 'courier', (p_corrida ->> 'sameday')::boolean, p_corrida ->> 'tipo',
    coalesce(p_corrida -> 'parametros', '{}'::jsonb), (p_corrida ->> 'sector_id')::integer,
    btrim(p_corrida ->> 'sector_nombre'), (p_corrida ->> 'picker_id')::integer,
    nullif(btrim(p_corrida ->> 'picker_sso'), ''), p_corrida ->> 'modalidad',
    coalesce((p_corrida ->> 'pausa_seg')::integer, 5), jsonb_array_length(p_olas), v_uid, public.planificar_email(v_uid))
  returning id into v_id;

  insert into public.olas_ecom_olas (corrida_id, orden, nombre, dia, motivo, pedidos, unidades, paquete_ids, desde, hasta)
  select v_id, o.n::integer, btrim(o.x ->> 'nombre'), (o.x ->> 'dia')::date, o.x ->> 'motivo',
         (o.x ->> 'pedidos')::integer, (o.x ->> 'unidades')::integer,
         array(select p.v::bigint from jsonb_array_elements_text(o.x -> 'paquete_ids') as p(v)),
         o.x ->> 'desde', o.x ->> 'hasta'
  from jsonb_array_elements(p_olas) with ordinality as o(x, n);
  return v_id;
end;
$function$;
revoke all on function public.olas_ecom_crear_corrida(jsonb, jsonb) from public, anon;
grant execute on function public.olas_ecom_crear_corrida(jsonb, jsonb) to authenticated;

-- Toma la siguiente ola pendiente de la corrida. Devuelve su id, o null si no queda ninguna libre
-- (`ocupado` = hay una tomada hace menos de 6 minutos por otro pedido: esperar y volver a pedir).
create or replace function public.olas_ecom_tomar(p_corrida bigint)
returns table (ola_id bigint, ocupado boolean, fallas_seguidas integer)
language plpgsql security definer set search_path to '' as $function$
declare v_c record; v_ola bigint;
begin
  perform pg_advisory_xact_lock(hashtext('olas_ecom'));
  select * into v_c from public.olas_ecom_corridas c where c.id = p_corrida;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe la corrida.';
  end if;
  if v_c.creada_por is distinct from (select auth.uid()) and not public.es_admin() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'La corrida es de otro usuario.';
  end if;
  if not public.tiene_permiso_alguna('ecom.planificar_ejecutar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ecom.planificar_ejecutar.';
  end if;
  if v_c.estado <> 'en_curso' then
    return query select null::bigint, false, v_c.fallas_seguidas;
    return;
  end if;
  select o.id into v_ola from public.olas_ecom_olas o
  where o.corrida_id = p_corrida and o.estado = 'pendiente'
    and (o.tomado_en is null or o.tomado_en < now() - interval '6 minutes')
  order by o.orden limit 1;
  update public.olas_ecom_corridas c set actualizada_en = now() where c.id = p_corrida;
  if v_ola is null then
    return query select null::bigint,
      exists (select 1 from public.olas_ecom_olas o where o.corrida_id = p_corrida and o.estado = 'pendiente'),
      v_c.fallas_seguidas;
    return;
  end if;
  update public.olas_ecom_olas o set tomado_en = now() where o.id = v_ola;
  return query select v_ola, false, v_c.fallas_seguidas;
end;
$function$;
revoke all on function public.olas_ecom_tomar(bigint) from public, anon;
grant execute on function public.olas_ecom_tomar(bigint) to authenticated;

-- Guarda el resultado de una ola. p_envio = cómo salió el envío al WMS ('ok' / 'error'), o null si no se envió nada
-- (p. ej. omitida): con null no se tocan las fallas seguidas. 3 envíos fallidos seguidos cortan la corrida.
-- Devuelve el estado de la corrida.
create or replace function public.olas_ecom_resultado(p_ola bigint, p_resultado text, p_mensaje text, p_envio text)
returns text language plpgsql security definer set search_path to '' as $function$
declare v_o record; v_fallas integer; v_estado text;
begin
  if p_resultado is null or p_resultado not in ('ok', 'error', 'omitida') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Resultado inválido.';
  end if;
  if p_envio is not null and p_envio not in ('ok', 'error') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Envío inválido.';
  end if;
  if not public.tiene_permiso_alguna('ecom.planificar_ejecutar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ecom.planificar_ejecutar.';
  end if;
  perform pg_advisory_xact_lock(hashtext('olas_ecom'));
  select * into v_o from public.olas_ecom_olas o where o.id = p_ola;
  -- Una ola que se estaba enviando cuando la corrida se canceló o se abandonó quedó 'cancelada': si de verdad se
  -- envió (p_envio no null), su resultado se guarda igual para no perder el registro de lo que se escribió en el WMS.
  if not found or not (v_o.estado = 'pendiente' or (v_o.estado = 'cancelada' and v_o.ejecutada_en is null and p_envio is not null)) then
    raise exception 'CONFLICTO' using errcode = '23505', detail = 'La ola ya tenía resultado o no existe.';
  end if;
  update public.olas_ecom_olas o
  set estado = p_resultado, mensaje = left(nullif(btrim(p_mensaje), ''), 2000), ejecutada_en = now(), tomado_en = null
  where o.id = p_ola;

  select c.fallas_seguidas into v_fallas from public.olas_ecom_corridas c where c.id = v_o.corrida_id;
  v_fallas := case p_envio when 'ok' then 0 when 'error' then v_fallas + 1 else v_fallas end;
  update public.olas_ecom_corridas c set fallas_seguidas = v_fallas, actualizada_en = now() where c.id = v_o.corrida_id;

  if v_fallas >= 3 then
    update public.olas_ecom_corridas c set cortada_por_fallas = true where c.id = v_o.corrida_id;
    perform public.olas_ecom_liberar(v_o.corrida_id, 'cortada', 'Se cortó la corrida: fallaron 3 envíos seguidos al WMS.');
  elsif not exists (select 1 from public.olas_ecom_olas o where o.corrida_id = v_o.corrida_id and o.estado = 'pendiente') then
    update public.olas_ecom_corridas c set estado = 'completa', finalizada_en = now()
    where c.id = v_o.corrida_id and c.estado = 'en_curso';
  end if;
  select c.estado into v_estado from public.olas_ecom_corridas c where c.id = v_o.corrida_id;
  return v_estado;
end;
$function$;
revoke all on function public.olas_ecom_resultado(bigint, text, text, text) from public, anon;
grant execute on function public.olas_ecom_resultado(bigint, text, text, text) to authenticated;

-- Cancela una corrida en curso: las olas sin enviar quedan canceladas (una que se está enviando termina igual y,
-- cuando guarda su resultado, la corrida queda completa; si no queda ninguna pendiente se cancela ya).
create or replace function public.olas_ecom_cancelar(p_corrida bigint)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_c record;
begin
  perform pg_advisory_xact_lock(hashtext('olas_ecom'));
  select * into v_c from public.olas_ecom_corridas c where c.id = p_corrida;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe la corrida.';
  end if;
  if v_c.creada_por is distinct from (select auth.uid()) and not public.es_admin() then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'La corrida es de otro usuario.';
  end if;
  update public.olas_ecom_olas o
  set estado = 'cancelada', mensaje = 'No se envió: la corrida se canceló.', tomado_en = null
  where o.corrida_id = p_corrida and o.estado = 'pendiente'
    and (o.tomado_en is null or o.tomado_en < now() - interval '6 minutes');
  if not exists (select 1 from public.olas_ecom_olas o where o.corrida_id = p_corrida and o.estado = 'pendiente') then
    update public.olas_ecom_corridas c
    set estado = 'cancelada', mensaje = 'Cancelada por el usuario.', finalizada_en = now(), actualizada_en = now()
    where c.id = p_corrida and c.estado = 'en_curso';
  end if;
end;
$function$;
revoke all on function public.olas_ecom_cancelar(bigint) from public, anon;
grant execute on function public.olas_ecom_cancelar(bigint) to authenticated;
