-- =============================================================================
-- Expedición › Para imprimir y Guías impresas (doc §3). Contrato: src/schemas/expedicion/guias.ts
-- Foto de las guías del WMS + registro de qué se imprimió (el WMS no lo guarda). Se escribe solo por RPC.
-- =============================================================================

/* ---------------- Permisos (el módulo 'expedicion' ya existe) ---------------- */

insert into public.permisos (clave, modulo, descripcion) values
  ('expedicion.para_imprimir',    'expedicion', 'Expedición · Para imprimir: guías y remitos'),
  ('expedicion.guias_impresas',   'expedicion', 'Expedición · Guías impresas: ver y reimprimir'),
  ('expedicion.marcar_impresas',  'expedicion', 'Expedición · Para imprimir: marcar como impresas a mano')
on conflict (clave) do nothing;

/* ---------------- Tablas ---------------- */

-- SKU de insumos: una caja es de insumos si TODOS sus SKU están acá.
create table public.insumos_skus (
  sku          text primary key,
  descripcion  text,
  creado_en    timestamptz not null default now()
);

-- Una sola fila: desde qué día se listan guías, copias por tipo y última lectura completa del WMS.
create table public.expedicion_guias_config (
  id              smallint primary key default 1 check (id = 1),
  desde           date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  copias          jsonb not null default '{}'::jsonb check (jsonb_typeof(copias) = 'object'),
  actualizado_en  timestamptz
);
insert into public.expedicion_guias_config (id) values (1);

create table public.expedicion_guias (
  cab_id           bigint primary key,
  numero           integer not null check (numero >= 0),
  tipo             text not null,
  cliente          text not null,
  cliente_codigo   text,
  transporte       text,
  estado           text not null,
  cajas            integer not null check (cajas >= 0),
  unidades         integer not null check (unidades >= 0),
  creada_en        timestamptz not null,
  activa           boolean not null default true,           -- false = ya no viene del WMS
  bultos_insumos   integer check (bultos_insumos >= 0),     -- null = no es PROPIO o falta leer el packing list
  bultos_producto  integer check (bultos_producto >= 0),
  packing_cajas    integer check (packing_cajas >= 0),      -- cajas que tenía la guía al leer su packing list
  impresa_en       timestamptz,
  impresa_por      text,
  a_mano           boolean not null default false,
  veces            integer not null default 0 check (veces >= 0),
  ultimo_error     text,
  actualizado_en   timestamptz not null default now()
);
create index expedicion_guias_pendientes_idx on public.expedicion_guias (creada_en desc)
  where impresa_en is null and activa;
create index expedicion_guias_impresas_idx on public.expedicion_guias (impresa_en desc)
  where impresa_en is not null;

-- Un evento por guía y por intento (auditoría).
create table public.expedicion_guias_eventos (
  id             bigint generated always as identity primary key,
  cab_id         bigint not null references public.expedicion_guias (cab_id) on delete restrict,
  tipo           text not null check (tipo in ('impresion', 'reimpresion', 'manual')),
  resultado      text not null check (resultado in ('ok', 'error')),
  mensaje        text,
  usuario_id     uuid references auth.users (id) on delete set null,
  usuario_email  text,
  en             timestamptz not null default now()
);
create index expedicion_guias_eventos_cab_idx on public.expedicion_guias_eventos (cab_id, en desc);

/* ---------------- Carga de insumos (112 SKU) ---------------- */

insert into public.insumos_skus (sku, descripcion) values
  ('AZZ00031%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00001%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00011%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00021%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00281%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00231%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00251%02U', 'MATERIALES EMPAQUE'),
  ('Q2702421%02U', 'MATERIALES EMPAQUE'),
  ('Q2702311%70U', 'MATERIALES EMPAQUE'),
  ('AZZ00321%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00241%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00261%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00211%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00111%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00282%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00032%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00002%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00262%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00232%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00091%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00301%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00042%02U', 'MATERIALES EMPAQUE'),
  ('AZZ00101%02U', 'MATERIALES EMPAQUE'),
  ('I1113792%99TT', 'MATERIALES EMPAQUE'),
  ('I1113791%99TT', 'MATERIALES EMPAQUE'),
  ('ZZ411503%99U', 'PACKAGING'),
  ('ZZ411514%99U', 'PACKAGING'),
  ('ZZ411516%99U', 'PACKAGING'),
  ('ZZ411320%99U', 'PACKAGING'),
  ('ZZ411508%99U', 'PACKAGING'),
  ('ZZ411512%99U', 'PACKAGING'),
  ('ZZ411506%9CU', 'PACKAGING'),
  ('ZZ411505%15U', 'PACKAGING'),
  ('ZZ411522%99U', 'PACKAGING'),
  ('TZZ411033%60U', 'PACKAGING'),
  ('ZZ411543%99U', 'PACKAGING'),
  ('ZZ411521%99U', 'PACKAGING'),
  ('ZZ411542%99U', 'PACKAGING'),
  ('ZZ411541%99U', 'PACKAGING'),
  ('TZZ411051%99U', 'PACKAGING'),
  ('TZZ411053%99U', 'PACKAGING'),
  ('ZZ411519%99U', 'PACKAGING'),
  ('TZZ411670%99U', 'PACKAGING'),
  ('TZZ411672%99U', 'PACKAGING'),
  ('TZZ410959%99U', 'PACKAGING'),
  ('ZZ411610%99U', 'PACKAGING'),
  ('ZZ411620%99U', 'PACKAGING'),
  ('ZZ411515%99U', 'PACKAGING'),
  ('TZZ411680%99U', 'PACKAGING'),
  ('TZZ411681%99U', 'PACKAGING'),
  ('ZZ311015%99U', 'PACKAGING'),
  ('ZZ411538%99U', 'PACKAGING'),
  ('TZZ411058%99U', 'PACKAGING'),
  ('TZZ411774%99U', 'PACKAGING'),
  ('TZZ411771%07U', 'PACKAGING'),
  ('TZZ411772%15U', 'PACKAGING'),
  ('TZZ411773%35U', 'PACKAGING'),
  ('TZZ411770%40U', 'PACKAGING'),
  ('ZZ411382%99U', 'PACKAGING'),
  ('ZZ411406%99U', 'PACKAGING'),
  ('ZZ411307%99U', 'PACKAGING'),
  ('ZZ310045%99U', 'PACKAGING'),
  ('ZZ411523%99U', 'PACKAGING'),
  ('AZZ90008%99U', 'PACKAGING'),
  ('EZZ000002%46U', 'PACKAGING'),
  ('ZZ311942%99U', 'PACKAGING'),
  ('ZZ411531%99U', 'PACKAGING'),
  ('ZZ411530%99U', 'PACKAGING'),
  ('ZZ411528%99U', 'PACKAGING'),
  ('ZZ411529%99U', 'PACKAGING'),
  ('AZZ00126%99U', 'PACKAGING'),
  ('AZZ00125%99U', 'PACKAGING'),
  ('ZZ411540%99U', 'PACKAGING'),
  ('TZZ311003%99U', 'PACKAGING'),
  ('ZZ411500%99U', 'PACKAGING'),
  ('AZZ911003%99U', 'PACKAGING'),
  ('AZZ911004%99U', 'PACKAGING'),
  ('AZZ911000%99U', 'PACKAGING'),
  ('AZZ911001%99U', 'PACKAGING'),
  ('AZZ911002%99U', 'PACKAGING'),
  ('AZZ00127%99U', 'PACKAGING'),
  ('AZZ910002%99U', 'PACKAGING'),
  ('AZZ911005%99U', 'PACKAGING'),
  ('EZZ000001%46U', 'PACKAGING'),
  ('AZZ910000%99U', 'PACKAGING'),
  ('AZZ90009%99U', 'PACKAGING'),
  ('AZZ90006%99U', 'PACKAGING'),
  ('AZZ910001%99U', 'PACKAGING'),
  ('TZZ411054%99U', 'PACKAGING'),
  ('GCCQQ%99U', 'PROMOCION'),
  ('GCCHK%99U', 'PROMOCION'),
  ('GCAWA%99U', 'PROMOCION'),
  ('ZZ410943%99U', 'VIDRIERA'),
  ('TZZ512002%99U', 'VIDRIERA'),
  ('ZZ411902%99U', 'VIDRIERA'),
  ('ZZ411901%99U', 'VIDRIERA'),
  ('TZZ411901%99U', 'VIDRIERA'),
  ('ZZ411900%99U', 'VIDRIERA'),
  ('TZZ411900%99U', 'VIDRIERA'),
  ('ZZ411903%99U', 'VIDRIERA'),
  ('ZZ411463%99U', 'VIDRIERA'),
  ('ZZ411464%99U', 'VIDRIERA'),
  ('ZZ411466%99U', 'VIDRIERA'),
  ('TZZ411047%99U', 'VIDRIERA'),
  ('ZZ411465%99U', 'VIDRIERA'),
  ('TZZ411046%99U', 'VIDRIERA'),
  ('ZZ411533%99U', 'VIDRIERA'),
  ('ZZ411534%99U', 'VIDRIERA'),
  ('ZZ411535%99U', 'VIDRIERA'),
  ('ZZ411536%99U', 'VIDRIERA'),
  ('TZZ411069%99U', 'VIDRIERA'),
  ('TZZ411070%99U', 'VIDRIERA');

/* ---------------- RLS: lectura con cualquiera de los dos permisos; escritura solo por RPC ---------------- */

ALTER TABLE public.insumos_skus             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expedicion_guias_config  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expedicion_guias         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expedicion_guias_eventos ENABLE ROW LEVEL SECURITY;

create policy insumos_skus_select on public.insumos_skus
  for select to authenticated using (
    public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.guias_impresas'));
create policy expedicion_guias_config_select on public.expedicion_guias_config
  for select to authenticated using (
    public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.guias_impresas'));
create policy expedicion_guias_select on public.expedicion_guias
  for select to authenticated using (
    public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.guias_impresas'));
create policy expedicion_guias_eventos_select on public.expedicion_guias_eventos
  for select to authenticated using (
    public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.guias_impresas'));

revoke all on public.insumos_skus, public.expedicion_guias_config, public.expedicion_guias, public.expedicion_guias_eventos
  from anon, authenticated;
grant select on public.insumos_skus, public.expedicion_guias_config, public.expedicion_guias, public.expedicion_guias_eventos
  to authenticated;

-- Grupos de clientes (y el temporal activo): Expedición los lee para mostrar el grupo de cada guía.
create policy grupos_clientes_select_expedicion on public.grupos_clientes
  for select to authenticated using (
    public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.guias_impresas'));
create policy grupos_clientes_miembros_select_expedicion on public.grupos_clientes_miembros
  for select to authenticated using (
    public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.guias_impresas'));
create policy grupos_temporales_select_expedicion on public.grupos_temporales
  for select to authenticated using (
    public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.guias_impresas'));
create policy grupos_temporales_miembros_select_expedicion on public.grupos_temporales_miembros
  for select to authenticated using (
    public.tiene_permiso_alguna('expedicion.para_imprimir') or public.tiene_permiso_alguna('expedicion.guias_impresas'));

/* ---------------- RPC ---------------- */

-- Guarda una lectura completa del WMS desde p_desde. No pisa impresión ni bultos. Las guías sin imprimir que ya no
-- vienen quedan activa=false. ECOM se ignora. Devuelve cuántas guías son nuevas.
create or replace function public.expedicion_guias_guardar(p_desde date, p_filas jsonb, p_copias jsonb)
returns integer language plpgsql security definer set search_path to '' as $function$
declare v_ids bigint[]; v_desde timestamptz; v_nuevas integer;
begin
  if not public.tiene_permiso_alguna('expedicion.para_imprimir') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.para_imprimir.';
  end if;
  if p_desde is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Falta la fecha desde.';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Las guías tienen que venir en una lista.';
  end if;
  -- Una lectura vacía es sospechosa: no se puede desactivar todo por ella.
  if jsonb_array_length(p_filas) = 0 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'La lectura del WMS vino sin guías.';
  end if;
  if p_copias is not null and jsonb_typeof(p_copias) <> 'object' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Copias por tipo inválidas.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_filas) as r(cab_id bigint) where r.cab_id is null) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay guías sin cab_id.';
  end if;

  -- Una corrida por vez.
  perform pg_advisory_xact_lock(hashtextextended('public.expedicion_guias_guardar', 0));

  v_desde := p_desde::timestamp at time zone 'America/Argentina/Buenos_Aires';
  select coalesce(array_agg(distinct r.cab_id), '{}') into v_ids
  from jsonb_to_recordset(p_filas) as r(cab_id bigint, tipo text)
  where upper(btrim(r.tipo)) is distinct from 'ECOM';

  -- Bloqueo en orden de cab_id, igual que expedicion_guias_resultado, para no cruzarse con una impresión.
  perform 1 from public.expedicion_guias g
  where g.cab_id = any (v_ids) or (g.impresa_en is null and g.activa and g.creada_en >= v_desde)
  order by g.cab_id for update;

  with guardadas as (
    insert into public.expedicion_guias as g
      (cab_id, numero, tipo, cliente, cliente_codigo, transporte, estado, cajas, unidades, creada_en)
    select distinct on (r.cab_id) r.cab_id, r.numero, r.tipo, r.cliente, r.cliente_codigo, r.transporte, r.estado,
      r.cajas, r.unidades, r.creada_en
    from jsonb_to_recordset(p_filas) as r(cab_id bigint, numero integer, tipo text, cliente text, cliente_codigo text,
      transporte text, estado text, cajas integer, unidades integer, creada_en timestamptz)
    where upper(btrim(r.tipo)) is distinct from 'ECOM'
    order by r.cab_id
    on conflict (cab_id) do update set
      numero = excluded.numero,
      tipo = excluded.tipo,
      cliente = excluded.cliente,
      cliente_codigo = excluded.cliente_codigo,
      transporte = excluded.transporte,
      estado = excluded.estado,
      cajas = excluded.cajas,
      unidades = excluded.unidades,
      creada_en = excluded.creada_en,
      activa = true,
      actualizado_en = now()
    returning (g.xmax = 0) as nueva -- xmax = 0: insertada, no actualizada
  )
  select count(*) filter (where nueva) into v_nuevas from guardadas;

  update public.expedicion_guias g set activa = false, actualizado_en = now()
  where g.impresa_en is null and g.activa and g.creada_en >= v_desde and g.cab_id <> all (v_ids);

  update public.expedicion_guias_config c
  set copias = c.copias || coalesce(p_copias, '{}'::jsonb), actualizado_en = now()
  where c.id = 1;

  return v_nuevas;
end;
$function$;
revoke all on function public.expedicion_guias_guardar(date, jsonb, jsonb) from public, anon;
grant execute on function public.expedicion_guias_guardar(date, jsonb, jsonb) to authenticated;

-- Guarda los bultos de insumos y de producto según el packing list. Solo guías PROPIO.
create or replace function public.expedicion_guias_packing(p_filas jsonb)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if not public.tiene_permiso_alguna('expedicion.para_imprimir') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere expedicion.para_imprimir.';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Los packing lists tienen que venir en una lista.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_filas) as r(cab_id bigint, cajas integer, cajas_sku jsonb)
    where r.cab_id is null or r.cajas is null or r.cajas < 0 or jsonb_typeof(r.cajas_sku) is distinct from 'array'
  ) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay packing lists incompletos.';
  end if;

  perform 1 from public.expedicion_guias g
  where g.cab_id in (select r.cab_id from jsonb_to_recordset(p_filas) as r(cab_id bigint))
  order by g.cab_id for update;

  with filas as (
    select distinct on (r.cab_id) r.cab_id, r.cajas, r.cajas_sku
    from jsonb_to_recordset(p_filas) as r(cab_id bigint, cajas integer, cajas_sku jsonb)
    order by r.cab_id
  ), por_caja as (
    -- Insumo solo si TODOS los SKU de la caja están en insumos_skus.
    select f.cab_id, x.caja, bool_and(s.sku is not null) as es_insumo
    from filas f
    cross join lateral jsonb_to_recordset(f.cajas_sku) as x(caja text, sku text)
    left join public.insumos_skus s on s.sku = btrim(x.sku)
    group by f.cab_id, x.caja
  ), totales as (
    select f.cab_id, f.cajas,
      count(*) filter (where c.es_insumo) as insumos,
      count(*) filter (where not c.es_insumo) as producto
    from filas f left join por_caja c on c.cab_id = f.cab_id
    group by f.cab_id, f.cajas
  )
  update public.expedicion_guias g
  set bultos_insumos = t.insumos, bultos_producto = t.producto, packing_cajas = t.cajas, actualizado_en = now()
  from totales t
  where g.cab_id = t.cab_id and upper(btrim(g.tipo)) = 'PROPIO';
end;
$function$;
revoke all on function public.expedicion_guias_packing(jsonb) from public, anon;
grant execute on function public.expedicion_guias_packing(jsonb) to authenticated;

-- Registra cómo salió una impresión, reimpresión o marca manual. Solo "ok" pasa la guía a Guías impresas.
-- Devuelve cuántas guías se registraron (en 'manual' se saltean las ya impresas).
create or replace function public.expedicion_guias_resultado(p_cab_ids bigint[], p_tipo text, p_resultado text, p_mensaje text)
returns integer language plpgsql security definer set search_path to '' as $function$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_permiso text;
  v_mensaje text := left(nullif(btrim(p_mensaje), ''), 1000);
  v_ids bigint[];
  v_n integer;
begin
  v_permiso := case p_tipo
    when 'impresion' then 'expedicion.para_imprimir'
    when 'reimpresion' then 'expedicion.guias_impresas'
    when 'manual' then 'expedicion.marcar_impresas'
  end;
  if v_permiso is null then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Tipo inválido.';
  end if;
  if not public.tiene_permiso_alguna(v_permiso) then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere ' || v_permiso || '.';
  end if;
  if p_resultado is null or p_resultado not in ('ok', 'error') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Resultado inválido.';
  end if;
  if p_tipo = 'manual' and p_resultado <> 'ok' then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Una marca manual siempre es correcta.';
  end if;
  if p_cab_ids is null or cardinality(p_cab_ids) not between 1 and 500 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Se registran de 1 a 500 guías por vez.';
  end if;
  if (select count(distinct i) from unnest(p_cab_ids) i) <> cardinality(p_cab_ids) then -- count ignora los nulos
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Hay guías repetidas o vacías.';
  end if;

  perform 1 from public.expedicion_guias g where g.cab_id = any (p_cab_ids) order by g.cab_id for update;
  get diagnostics v_n = row_count;
  if v_n <> cardinality(p_cab_ids) then
    raise exception 'NO_ENCONTRADO' using errcode = 'P0002', detail = 'Alguna de las guías no existe.';
  end if;

  select coalesce(array_agg(g.cab_id), '{}') into v_ids from public.expedicion_guias g
  where g.cab_id = any (p_cab_ids) and (p_tipo <> 'manual' or g.impresa_en is null);

  v_email := public.planificar_email(v_uid);
  if p_resultado = 'error' then
    v_mensaje := coalesce(v_mensaje, 'Falló la impresión, sin detalle.');
  end if;

  insert into public.expedicion_guias_eventos (cab_id, tipo, resultado, mensaje, usuario_id, usuario_email)
  select i, p_tipo, p_resultado, v_mensaje, v_uid, v_email from unnest(v_ids) i;

  if p_resultado = 'ok' then
    update public.expedicion_guias g
    set impresa_en = now(), impresa_por = v_email, a_mano = (p_tipo = 'manual'), veces = g.veces + 1,
        ultimo_error = null, actualizado_en = now()
    where g.cab_id = any (v_ids);
  else
    update public.expedicion_guias g set ultimo_error = v_mensaje, actualizado_en = now()
    where g.cab_id = any (v_ids);
  end if;

  return cardinality(v_ids);
end;
$function$;
revoke all on function public.expedicion_guias_resultado(bigint[], text, text, text) from public, anon;
grant execute on function public.expedicion_guias_resultado(bigint[], text, text, text) to authenticated;
