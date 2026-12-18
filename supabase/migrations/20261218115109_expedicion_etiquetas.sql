-- =============================================================================
-- Expedición › Etiquetas (doc §4.4). Contrato: src/schemas/expedicion/etiquetas.ts
-- Códigos correlativos interlocal-NNNNN que nunca se repiten. El servidor reserva los números; el navegador imprime
-- en la Zebra con Browser Print. La primera etiqueta del tablero es la 03724 (la última del Panel fue la 03723).
-- =============================================================================

/* ---------------- Módulo y permiso ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial', 'remanentes', 'exportaciones', 'expedicion']));

insert into public.permisos (clave, modulo, descripcion) values
  ('expedicion.etiquetas', 'expedicion', 'Expedición · Etiquetas: imprimir etiquetas interlocal')
on conflict (clave) do nothing;

/* ---------------- Tablas ---------------- */

-- Una sola fila: último número reservado. Arranca en 3723 → la próxima es la 03724.
create table public.expedicion_etiquetas_contador (
  id             smallint primary key default 1 check (id = 1),
  ultimo_numero  integer not null check (ultimo_numero >= 0)
);
insert into public.expedicion_etiquetas_contador (id, ultimo_numero) values (1, 3723);

-- Un lote = una impresión pedida (números desde..hasta). Se puede reimprimir con los mismos números.
create table public.expedicion_etiquetas_lotes (
  id                bigint generated always as identity primary key,
  desde             integer not null check (desde >= 1),
  hasta             integer not null,
  cantidad          integer not null check (cantidad between 1 and 500),
  estado            text not null default 'pendiente' check (estado in ('pendiente', 'impreso', 'fallo')),
  impresora         text,
  mensaje           text,
  reimpresiones     integer not null default 0,
  creado_por        uuid references auth.users (id) on delete set null,
  creado_por_email  text,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  constraint expedicion_etiquetas_lotes_rango check (hasta = desde + cantidad - 1)
);
create index expedicion_etiquetas_lotes_creado_idx on public.expedicion_etiquetas_lotes (creado_en desc);

-- Una fila por código reservado (auditoría y unicidad global).
create table public.expedicion_etiquetas (
  numero   integer primary key check (numero >= 1),
  texto    text not null unique,
  lote_id  bigint not null references public.expedicion_etiquetas_lotes (id) on delete restrict
);
create index expedicion_etiquetas_lote_idx on public.expedicion_etiquetas (lote_id);

alter table public.expedicion_etiquetas_contador enable row level security;
alter table public.expedicion_etiquetas_lotes    enable row level security;
alter table public.expedicion_etiquetas          enable row level security;

create policy expedicion_etiquetas_contador_select on public.expedicion_etiquetas_contador
  for select to authenticated using (public.tiene_permiso_alguna('expedicion.etiquetas'));
create policy expedicion_etiquetas_lotes_select on public.expedicion_etiquetas_lotes
  for select to authenticated using (public.tiene_permiso_alguna('expedicion.etiquetas'));
create policy expedicion_etiquetas_select on public.expedicion_etiquetas
  for select to authenticated using (public.tiene_permiso_alguna('expedicion.etiquetas'));

revoke all on public.expedicion_etiquetas_contador, public.expedicion_etiquetas_lotes, public.expedicion_etiquetas
  from anon, authenticated;
grant select on public.expedicion_etiquetas_contador, public.expedicion_etiquetas_lotes, public.expedicion_etiquetas
  to authenticated;

/* ---------------- RPC ---------------- */

-- Reserva p_cantidad números correlativos (atómico: el update de la fila del contador serializa a quienes imprimen a
-- la vez), crea el lote 'pendiente' y una fila por código. Devuelve el id del lote.
create or replace function public.expedicion_reservar_etiquetas(p_cantidad integer)
returns bigint language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_hasta integer; v_desde integer; v_lote bigint;
begin
  if not public.tiene_permiso_alguna('expedicion.etiquetas') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.etiquetas.';
  end if;
  if p_cantidad is null or p_cantidad < 1 or p_cantidad > 500 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Se imprimen de 1 a 500 etiquetas por vez.';
  end if;
  update public.expedicion_etiquetas_contador c set ultimo_numero = c.ultimo_numero + p_cantidad
  where c.id = 1 returning c.ultimo_numero into v_hasta;
  v_desde := v_hasta - p_cantidad + 1;
  insert into public.expedicion_etiquetas_lotes (desde, hasta, cantidad, creado_por, creado_por_email)
  values (v_desde, v_hasta, p_cantidad, v_uid, public.planificar_email(v_uid))
  returning id into v_lote;
  insert into public.expedicion_etiquetas (numero, texto, lote_id)
  select n, 'interlocal-' || lpad(n::text, 5, '0'), v_lote from generate_series(v_desde, v_hasta) n;
  return v_lote;
end;
$function$;
revoke all on function public.expedicion_reservar_etiquetas(integer) from public, anon;
grant execute on function public.expedicion_reservar_etiquetas(integer) to authenticated;

-- Guarda cómo salió una impresión del lote. Si el lote ya tenía resultado, cuenta como reimpresión.
create or replace function public.expedicion_resultado_etiquetas(p_lote bigint, p_estado text, p_impresora text, p_mensaje text)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_l record;
begin
  if not public.tiene_permiso_alguna('expedicion.etiquetas') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.etiquetas.';
  end if;
  if p_estado not in ('impreso', 'fallo') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Estado inválido.';
  end if;
  select * into v_l from public.expedicion_etiquetas_lotes l where l.id = p_lote for update;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe el lote.';
  end if;
  update public.expedicion_etiquetas_lotes l
  set estado = p_estado,
      impresora = coalesce(left(nullif(btrim(p_impresora), ''), 120), l.impresora),
      mensaje = left(nullif(btrim(p_mensaje), ''), 1000),
      reimpresiones = l.reimpresiones + case when v_l.estado = 'pendiente' then 0 else 1 end,
      actualizado_en = now()
  where l.id = p_lote;
end;
$function$;
revoke all on function public.expedicion_resultado_etiquetas(bigint, text, text, text) from public, anon;
grant execute on function public.expedicion_resultado_etiquetas(bigint, text, text, text) to authenticated;
