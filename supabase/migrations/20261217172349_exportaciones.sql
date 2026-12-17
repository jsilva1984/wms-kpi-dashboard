-- Exportaciones (Crear PL, Crear rótulos, Clientes). Contrato: src/schemas/exportaciones/exportaciones.ts
--
-- El PL y los rótulos se arman en el navegador; lo único que se guarda es el cliente (destinatario / importador) de
-- cada país. Los rótulos usan un solo formato para todos los países (el de Uruguay), así que el importador y su ID
-- fiscal se cargan por país en `id_fiscal` en vez de estar fijos en código.
--
-- Exportaciones no depende de la marca: los permisos se resuelven "en alguna marca" (tiene_permiso_alguna).

/* ---------------- Módulo y permisos ---------------- */

alter table public.permisos drop constraint permisos_modulo_check;
alter table public.permisos add constraint permisos_modulo_check
  check (modulo = any (array['noecom', 'ecom', 'produccion', 'productividad', 'despacho', 'carga_inicial', 'remanentes', 'exportaciones']));

insert into public.permisos (clave, modulo, descripcion) values
  ('exportaciones.pl', 'exportaciones', 'Exportaciones · Crear PL'),
  ('exportaciones.rotulos', 'exportaciones', 'Exportaciones · Crear rótulos'),
  ('exportaciones.clientes', 'exportaciones', 'Exportaciones · Clientes: editar')
on conflict (clave) do nothing;

/* ---------------- Clientes por país ---------------- */

create table public.exportaciones_clientes (
  pais text primary key check (pais in ('ES', 'UY')),
  codigo text not null default '' check (length(codigo) <= 120),
  razon_social text not null default '' check (length(razon_social) <= 120),
  id_fiscal text not null default '' check (length(id_fiscal) <= 120),
  direccion text not null default '' check (length(direccion) <= 120),
  ciudad text not null default '' check (length(ciudad) <= 120),
  pais_nombre text not null default '' check (length(pais_nombre) <= 120),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users (id) on delete set null
);

alter table public.exportaciones_clientes enable row level security;

-- Lectura: cualquiera que use el módulo (los tres permisos necesitan el bloque Cliente). Sin políticas de escritura:
-- se escribe solo con exportaciones_guardar_cliente.
create policy exportaciones_clientes_select on public.exportaciones_clientes
  for select to authenticated
  using (
    public.tiene_permiso_alguna('exportaciones.pl')
    or public.tiene_permiso_alguna('exportaciones.rotulos')
    or public.tiene_permiso_alguna('exportaciones.clientes')
  );

revoke all on table public.exportaciones_clientes from anon;
revoke insert, update, delete, truncate on table public.exportaciones_clientes from authenticated;
grant select on table public.exportaciones_clientes to authenticated;

-- Datos que tenía el Panel. Uruguay suma el importador que estaba fijo en el código de los rótulos (ALTAMI S.A.S.,
-- CUIT 55-00000001-8). España queda sin ID fiscal: no se generan rótulos de España hasta cargarlo en Clientes.
insert into public.exportaciones_clientes (pais, codigo, razon_social, id_fiscal, direccion, ciudad, pais_nombre) values
  ('ES', '418084', 'QUATRO & DOMENICO SL.', '', 'PASEO TAULAT, 283, 4° 1°', 'BARCELONA', 'ESPAÑA'),
  ('UY', '', 'ALTAMI S.A.S.', '55-00000001-8', '', 'MONTEVIDEO', 'URUGUAY')
on conflict (pais) do nothing;

/* ---------------- Guardar cliente ---------------- */

create function public.exportaciones_guardar_cliente(
  p_pais text, p_codigo text, p_razon_social text, p_id_fiscal text, p_direccion text, p_ciudad text, p_pais_nombre text
)
returns public.exportaciones_clientes
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_fila public.exportaciones_clientes;
  v_codigo text := btrim(regexp_replace(coalesce(p_codigo, ''), '\s+', ' ', 'g'));
  v_razon text := btrim(regexp_replace(coalesce(p_razon_social, ''), '\s+', ' ', 'g'));
  v_fiscal text := btrim(regexp_replace(coalesce(p_id_fiscal, ''), '\s+', ' ', 'g'));
  v_direccion text := btrim(regexp_replace(coalesce(p_direccion, ''), '\s+', ' ', 'g'));
  v_ciudad text := btrim(regexp_replace(coalesce(p_ciudad, ''), '\s+', ' ', 'g'));
  v_pais_nombre text := btrim(regexp_replace(coalesce(p_pais_nombre, ''), '\s+', ' ', 'g'));
begin
  if not public.tiene_permiso_alguna('exportaciones.clientes') then
    raise exception 'SIN_PERMISO' using errcode = '42501', detail = 'Requiere exportaciones.clientes.';
  end if;
  if p_pais is null or p_pais not in ('ES', 'UY') then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'País inválido: tiene que ser ES o UY.';
  end if;
  if '' in (v_codigo, v_razon, v_fiscal, v_direccion, v_ciudad, v_pais_nombre) then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Los 6 campos del cliente son obligatorios.';
  end if;
  if greatest(length(v_codigo), length(v_razon), length(v_fiscal), length(v_direccion), length(v_ciudad), length(v_pais_nombre)) > 120 then
    raise exception 'DATOS_INVALIDOS' using errcode = '22023', detail = 'Cada campo admite hasta 120 caracteres.';
  end if;

  insert into public.exportaciones_clientes as c
    (pais, codigo, razon_social, id_fiscal, direccion, ciudad, pais_nombre, actualizado_en, actualizado_por)
  values (p_pais, v_codigo, v_razon, v_fiscal, v_direccion, v_ciudad, v_pais_nombre, now(), (select auth.uid()))
  on conflict (pais) do update set
    codigo = excluded.codigo, razon_social = excluded.razon_social, id_fiscal = excluded.id_fiscal,
    direccion = excluded.direccion, ciudad = excluded.ciudad, pais_nombre = excluded.pais_nombre,
    actualizado_en = excluded.actualizado_en, actualizado_por = excluded.actualizado_por
  returning * into v_fila;
  return v_fila;
end;
$function$;

revoke all on function public.exportaciones_guardar_cliente(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.exportaciones_guardar_cliente(text, text, text, text, text, text, text) to authenticated;
