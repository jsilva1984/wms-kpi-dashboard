-- =============================================================================
-- Expedición › Interlocales (doc §4.3). Contrato: src/schemas/expedicion/interlocales.ts
-- Envíos entre locales con una etiqueta interlocal-NNNNN por bulto. Se escribe solo por RPC.
-- Las tablas son tolerantes porque reciben el historial del Panel; las reglas estrictas están en la RPC.
-- =============================================================================

/* ---------------- Permisos (el módulo 'expedicion' ya existe) ---------------- */

insert into public.permisos (clave, modulo, descripcion) values
  ('expedicion.interlocales',           'expedicion', 'Expedición · Interlocales: ver, cargar y modificar'),
  ('expedicion.interlocales_eliminar',  'expedicion', 'Expedición · Interlocales: eliminar')
on conflict (clave) do nothing;

/* ---------------- Tablas ---------------- */

create table public.expedicion_interlocales (
  id                      bigint generated always as identity primary key,
  panel_id                bigint unique,                               -- id en el Panel: importar sin duplicar
  version                 integer not null default 1,
  movimiento              text not null,                               -- NO es único
  remito                  text,
  automatico              boolean not null default false,
  tipo                    text not null default 'productos' check (tipo in ('productos', 'varios', 'control_calidad')),
  fecha                   date not null,
  marca                   text check (marca in ('CHEEKY', 'COMO QUIERES', 'AWADA', 'ESTUDIO 5')),
  origen_codigo           text not null,                               -- foto del local, sin FK: puede ya no existir
  origen_nombre           text,
  destino_codigo          text not null,
  destino_nombre          text,
  observaciones           text,
  bultos                  integer not null default 1 check (bultos >= 1),
  estado                  text not null default 'pendiente'
                            check (estado in ('pendiente', 'en_hoja_de_ruta', 'despachado', 'anulado')),
  creado_por              uuid references auth.users (id) on delete set null,
  creado_por_nombre       text,                                        -- email en los nuevos
  creado_en               timestamptz not null default now(),          -- en los migrados, la fecha original del Panel
  actualizado_por_nombre  text,
  actualizado_en          timestamptz not null default now(),
  anulado_en              timestamptz,
  anulado_por_nombre      text,
  datos_panel             jsonb                                        -- otros campos del Panel (domicilio, encargada, temporada…)
);
create index expedicion_interlocales_pendientes_idx on public.expedicion_interlocales (destino_codigo, fecha)
  where estado = 'pendiente';
create index expedicion_interlocales_estado_idx on public.expedicion_interlocales (estado, fecha desc);

-- Una fila por bulto. El código es único global y se guarda tal cual.
create table public.expedicion_interlocales_etiquetas (
  codigo         text primary key,
  interlocal_id  bigint not null references public.expedicion_interlocales (id) on delete cascade,
  orden          integer not null check (orden >= 1),
  unique (interlocal_id, orden)
);

-- Una sola fila: último número de movimiento usado. null = falta cargar el último del Panel.
create table public.expedicion_interlocales_contador (
  id             smallint primary key default 1 check (id = 1),
  ultimo_numero  bigint check (ultimo_numero >= 0)
);
insert into public.expedicion_interlocales_contador (id, ultimo_numero) values (1, null);

/* ---------------- RLS: lectura con el permiso; escritura solo por RPC ---------------- */

ALTER TABLE public.expedicion_interlocales           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expedicion_interlocales_etiquetas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expedicion_interlocales_contador  ENABLE ROW LEVEL SECURITY;

create policy expedicion_interlocales_select on public.expedicion_interlocales
  for select to authenticated using (public.tiene_permiso_alguna('expedicion.interlocales'));
create policy expedicion_interlocales_etiquetas_select on public.expedicion_interlocales_etiquetas
  for select to authenticated using (public.tiene_permiso_alguna('expedicion.interlocales'));
create policy expedicion_interlocales_contador_select on public.expedicion_interlocales_contador
  for select to authenticated using (public.tiene_permiso_alguna('expedicion.interlocales'));

revoke all on public.expedicion_interlocales, public.expedicion_interlocales_etiquetas, public.expedicion_interlocales_contador
  from anon, authenticated;
grant select on public.expedicion_interlocales, public.expedicion_interlocales_etiquetas, public.expedicion_interlocales_contador
  to authenticated;

-- El formulario lista los locales y necesita saber cuál fue la última etiqueta impresa.
create policy clientes_select_interlocales on public.clientes
  for select to authenticated using (public.tiene_permiso_alguna('expedicion.interlocales'));
create policy expedicion_etiquetas_contador_select_interlocales on public.expedicion_etiquetas_contador
  for select to authenticated using (public.tiene_permiso_alguna('expedicion.interlocales'));

/* ---------------- RPC ---------------- */

-- Alta (p_id null) o edición de un interlocal pendiente. p_datos = GuardarInterlocalBody.
-- Devuelve {"id", "movimiento"}.
create or replace function public.expedicion_interlocal_guardar(p_id bigint, p_version integer, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_uid             uuid := (select auth.uid());
  v_email           text;
  v_error           text;
  v_tipo            text := p_datos ->> 'tipo';
  v_fecha           text := p_datos ->> 'fecha';
  v_marca           text := nullif(btrim(p_datos ->> 'marca'), '');
  v_origen          text := nullif(btrim(p_datos ->> 'origen'), '');
  v_destino         text := nullif(btrim(p_datos ->> 'destino'), '');
  v_movimiento      text := nullif(btrim(p_datos ->> 'movimiento'), '');
  v_remito          text := nullif(btrim(p_datos ->> 'remito'), '');
  v_observaciones   text := nullif(btrim(p_datos ->> 'observaciones'), '');
  v_bultos          integer;
  v_etiquetas       text[];
  v_previas         text[] := '{}';
  v_actual          public.expedicion_interlocales%rowtype;
  v_automatico      boolean;
  v_origen_nombre   text;
  v_destino_nombre  text;
  v_ultima          integer;
  v_codigo          text;
  v_ocupado         text;
  v_numero          bigint;
  v_id              bigint := p_id;
begin
  if not public.tiene_permiso_alguna('expedicion.interlocales') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.interlocales.';
  end if;

  -- 1) Forma de los datos. Cada rama se evalúa solo si las anteriores pasaron: los casts son seguros.
  v_automatico := coalesce(v_origen = '33000' and v_tipo <> 'control_calidad', false);
  if jsonb_typeof(p_datos) is distinct from 'object' then
    v_error := 'Faltan los datos del interlocal.';
  elsif exists (
    select 1
    from unnest(array['tipo', 'fecha', 'marca', 'origen', 'destino', 'movimiento', 'remito', 'observaciones']) as k(clave)
    where coalesce(jsonb_typeof(p_datos -> k.clave), 'null') not in ('string', 'null')
  ) then
    v_error := 'Hay datos con un formato inválido.';
  elsif v_tipo is null or v_tipo not in ('productos', 'varios', 'control_calidad') then
    v_error := 'Tipo de envío inválido.';
  elsif v_fecha is null then
    v_error := 'Falta la fecha.';
  elsif v_fecha !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or not pg_input_is_valid(v_fecha, 'date') then
    v_error := 'La fecha es inválida.';
  elsif v_marca is not null and v_marca not in ('CHEEKY', 'COMO QUIERES', 'AWADA', 'ESTUDIO 5') then
    v_error := 'Marca inválida.';
  elsif v_origen is null then
    v_error := 'Elegí el origen.';
  elsif v_destino is null then
    v_error := 'Elegí el destino.';
  elsif v_origen = v_destino then
    v_error := 'El origen y el destino son el mismo local.';
  elsif not v_automatico and v_movimiento is null then
    v_error := 'Falta el número de movimiento.';
  elsif length(v_movimiento) > 40 then
    v_error := 'N° de movimiento: hasta 40 caracteres.';
  elsif length(v_remito) > 40 then
    v_error := 'N° de remito: hasta 40 caracteres.';
  elsif length(v_observaciones) > 300 then
    v_error := 'Observaciones: hasta 300 caracteres.';
  elsif jsonb_typeof(p_datos -> 'bultos') is distinct from 'number' then
    v_error := 'Ingresá cuántos bultos son.';
  elsif (p_datos ->> 'bultos')::numeric <> trunc((p_datos ->> 'bultos')::numeric) then
    v_error := 'Los bultos tienen que ser un número entero.';
  elsif (p_datos ->> 'bultos')::numeric not between 1 and 200 then
    v_error := 'Los bultos tienen que ser de 1 a 200.';
  elsif jsonb_typeof(p_datos -> 'etiquetas') is distinct from 'array' then
    v_error := 'Las etiquetas tienen que venir en una lista.';
  elsif exists (
    select 1 from jsonb_array_elements(p_datos -> 'etiquetas') as e(valor)
    where jsonb_typeof(e.valor) <> 'string' or length(btrim(e.valor #>> '{}')) not between 1 and 60
  ) then
    v_error := 'Hay una etiqueta vacía o inválida.';
  end if;
  if v_error is not null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = v_error;
  end if;

  v_bultos := (p_datos ->> 'bultos')::numeric::integer;
  select coalesce(array_agg(btrim(e.codigo) order by e.orden), '{}') into v_etiquetas
  from jsonb_array_elements_text(p_datos -> 'etiquetas') with ordinality as e(codigo, orden);

  if (select count(distinct c) from unnest(v_etiquetas) c) <> cardinality(v_etiquetas) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay una etiqueta repetida.';
  end if;
  if cardinality(v_etiquetas) <> v_bultos then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023',
      detail = format('Falta una etiqueta por bulto: van %s de %s.', cardinality(v_etiquetas), v_bultos);
  end if;

  -- 2) Edición: tiene que seguir pendiente y sin cambios de otro usuario.
  if p_id is not null then
    select * into v_actual from public.expedicion_interlocales i where i.id = p_id for update;
    if not found then
      raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe el interlocal.';
    end if;
    if v_actual.estado <> 'pendiente' then
      raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'El interlocal ya no está pendiente: no se puede modificar.';
    end if;
    if v_actual.version is distinct from p_version then
      raise exception 'CONFLICTO' using errcode = 'P0001',
        detail = 'Otro usuario modificó este interlocal. Volvé a abrirlo desde la lista para ver los cambios.';
    end if;
    select coalesce(array_agg(e.codigo), '{}') into v_previas
    from public.expedicion_interlocales_etiquetas e where e.interlocal_id = p_id;
  end if;

  -- 3) Locales. En edición, un código que no cambió se acepta aunque ya no exista y conserva su nombre.
  select c.nombre into v_origen_nombre from public.clientes c
  where c.codigo = v_origen and coalesce(c.canal, '') <> 'CLIENTE' and coalesce(c.borrado, '') <> 'Si';
  if not found then
    if v_origen is distinct from v_actual.origen_codigo then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('El origen %s no es un local válido.', v_origen);
    end if;
    v_origen_nombre := v_actual.origen_nombre;
  end if;
  select c.nombre into v_destino_nombre from public.clientes c
  where c.codigo = v_destino and coalesce(c.canal, '') <> 'CLIENTE' and coalesce(c.borrado, '') <> 'Si';
  if not found then
    if v_destino is distinct from v_actual.destino_codigo then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('El destino %s no es un local válido.', v_destino);
    end if;
    v_destino_nombre := v_actual.destino_nombre;
  end if;

  -- 4) Etiquetas nuevas: formato, ya impresas y libres. Las que ya tenía se aceptan como estén (migradas).
  select c.ultimo_numero into v_ultima from public.expedicion_etiquetas_contador c where c.id = 1;
  foreach v_codigo in array v_etiquetas loop
    continue when v_codigo = any (v_previas);
    if v_codigo !~ '^interlocal-[0-9]{5}$' then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = format('"%s" no es una etiqueta de interlocal.', v_codigo);
    end if;
    if right(v_codigo, 5)::integer not between 1 and coalesce(v_ultima, 0) then
      raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = v_codigo || ' todavía no se imprimió.';
    end if;
  end loop;

  select e.codigo, i.movimiento into v_codigo, v_ocupado
  from public.expedicion_interlocales_etiquetas e
  join public.expedicion_interlocales i on i.id = e.interlocal_id
  where e.codigo = any (v_etiquetas) and e.interlocal_id is distinct from p_id
  order by e.codigo limit 1;
  if found then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = format('%s ya está en el movimiento %s.', v_codigo, v_ocupado);
  end if;

  -- 5) Número: el automático se conserva al editar; si no tenía, se toma recién acá para no dejar huecos.
  if v_automatico then
    if p_id is not null and v_actual.automatico then
      v_movimiento := v_actual.movimiento;
      v_remito := v_actual.remito;
    else
      update public.expedicion_interlocales_contador c set ultimo_numero = c.ultimo_numero + 1
      where c.id = 1 and c.ultimo_numero is not null
      returning c.ultimo_numero into v_numero;
      if not found then
        raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'Falta cargar el último número de movimiento del panel.';
      end if;
      v_movimiento := v_numero::text;
      v_remito := v_numero::text;
    end if;
  end if;

  -- 6) Guardar.
  v_email := public.planificar_email(v_uid);
  if p_id is null then
    insert into public.expedicion_interlocales as i
      (movimiento, remito, automatico, tipo, fecha, marca, origen_codigo, origen_nombre, destino_codigo, destino_nombre,
       observaciones, bultos, creado_por, creado_por_nombre, actualizado_por_nombre)
    values
      (v_movimiento, v_remito, v_automatico, v_tipo, v_fecha::date, v_marca, v_origen, v_origen_nombre, v_destino,
       v_destino_nombre, v_observaciones, v_bultos, v_uid, v_email, v_email)
    returning i.id into v_id;
  else
    update public.expedicion_interlocales i
    set version = i.version + 1, movimiento = v_movimiento, remito = v_remito, automatico = v_automatico, tipo = v_tipo,
        fecha = v_fecha::date, marca = v_marca, origen_codigo = v_origen, origen_nombre = v_origen_nombre,
        destino_codigo = v_destino, destino_nombre = v_destino_nombre, observaciones = v_observaciones,
        bultos = v_bultos, actualizado_por_nombre = v_email, actualizado_en = now()
    where i.id = p_id;
  end if;

  -- Si otro usuario guardó la misma etiqueta a la vez, el índice único lo frena acá.
  begin
    delete from public.expedicion_interlocales_etiquetas e where e.interlocal_id = v_id;
    insert into public.expedicion_interlocales_etiquetas (codigo, interlocal_id, orden)
    select t.codigo, v_id, t.orden::integer from unnest(v_etiquetas) with ordinality as t(codigo, orden)
    order by t.codigo; -- mismo orden para todos: evita bloqueos cruzados
  exception when unique_violation then
    select e.codigo, i.movimiento into v_codigo, v_ocupado
    from public.expedicion_interlocales_etiquetas e
    join public.expedicion_interlocales i on i.id = e.interlocal_id
    where e.codigo = any (v_etiquetas) and e.interlocal_id <> v_id
    order by e.codigo limit 1;
    raise exception 'CONFLICTO' using errcode = 'P0001',
      detail = case when v_codigo is null then 'Una de las etiquetas se acaba de usar en otro interlocal.'
                    else format('%s ya está en el movimiento %s.', v_codigo, v_ocupado) end;
  end;

  return jsonb_build_object('id', v_id, 'movimiento', v_movimiento);
end;
$function$;
revoke all on function public.expedicion_interlocal_guardar(bigint, integer, jsonb) from public, anon;
grant execute on function public.expedicion_interlocal_guardar(bigint, integer, jsonb) to authenticated;

-- Anula un interlocal pendiente (queda quién y cuándo) y libera sus etiquetas.
create or replace function public.expedicion_interlocal_eliminar(p_id bigint, p_version integer)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_email   text;
  v_actual  public.expedicion_interlocales%rowtype;
begin
  if not public.tiene_permiso_alguna('expedicion.interlocales_eliminar') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.interlocales_eliminar.';
  end if;

  select * into v_actual from public.expedicion_interlocales i where i.id = p_id for update;
  if not found then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'No existe el interlocal.';
  end if;
  if v_actual.estado <> 'pendiente' then
    raise exception 'CONFLICTO' using errcode = 'P0001', detail = 'El interlocal ya no está pendiente: no se puede eliminar.';
  end if;
  if v_actual.version is distinct from p_version then
    raise exception 'CONFLICTO' using errcode = 'P0001',
      detail = 'Otro usuario modificó este interlocal. Volvé a abrirlo desde la lista para ver los cambios.';
  end if;

  v_email := public.planificar_email((select auth.uid()));
  delete from public.expedicion_interlocales_etiquetas e where e.interlocal_id = p_id;
  update public.expedicion_interlocales i
  set estado = 'anulado', anulado_en = now(), anulado_por_nombre = v_email, version = i.version + 1,
      actualizado_por_nombre = v_email, actualizado_en = now()
  where i.id = p_id;
end;
$function$;
revoke all on function public.expedicion_interlocal_eliminar(bigint, integer) from public, anon;
grant execute on function public.expedicion_interlocal_eliminar(bigint, integer) to authenticated;

/* ---------------- Insumos: bolsas que faltaban en la carga inicial (ya están en producción) ---------------- */

insert into public.insumos_skus (sku, descripcion) values
  ('AZZ00129%99U', 'Bolsa JULIANA'),
  ('ZZ311961%17U', 'BOLSA CHEEKY MARKET CHICA'),
  ('ZZ311961%40U', 'BOLSA CHEEKY MARKET CHICA'),
  ('ZZ311971%20U', 'BOLSA CHEEKY MARKET GRANDE'),
  ('ZZ311971%60U', 'BOLSA CHEEKY MARKET GRANDE')
on conflict (sku) do nothing;
