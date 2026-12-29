-- =============================================================================
-- Plantillas de permisos: qué permisos y en qué marcas. Contrato: src/schemas/admin/admin.ts
-- Aplicarlas es un cambio normal de permisos (aplicar_permisos): editar una plantilla no cambia a quien ya la recibió.
-- =============================================================================

create table public.plantillas_permisos (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null check (btrim(nombre) <> '' and length(nombre) <= 60),
  descripcion     text not null default '' check (length(descripcion) <= 200),
  permisos        text[] not null check (cardinality(permisos) > 0),
  marca_ids       uuid[] not null default '{}',               -- vacío = las marcas se eligen al aplicarla
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);
create unique index plantillas_permisos_nombre_uidx on public.plantillas_permisos (lower(btrim(nombre)));

ALTER TABLE public.plantillas_permisos ENABLE ROW LEVEL SECURITY;
create policy plantillas_permisos_admin on public.plantillas_permisos
  for all to authenticated using ((select public.es_admin())) with check ((select public.es_admin()));
revoke all on public.plantillas_permisos from anon, authenticated;
grant select, insert, update, delete on public.plantillas_permisos to authenticated;

-- Las que estaban fijas en el código, ahora editables.
insert into public.plantillas_permisos (nombre, descripcion, permisos) values
  ('Lectura Status', 'Las 9 pantallas de Status de Preparación, sin acciones.',
   array['noecom.resumen', 'noecom.por_fecha', 'noecom.por_pedidos', 'noecom.por_clientes', 'noecom.pendientes', 'ecom.resumen', 'ecom.por_fecha', 'ecom.por_pedidos', 'ecom.pendientes']),
  ('Supervisor', 'Todo: pantallas, actualizar desde WMS, exportar e importar.',
   array['noecom.resumen', 'noecom.por_fecha', 'noecom.por_pedidos', 'noecom.por_clientes', 'noecom.pendientes', 'noecom.planificar', 'noecom.actualizar', 'noecom.exportar', 'ecom.resumen', 'ecom.por_fecha', 'ecom.por_pedidos', 'ecom.pendientes', 'ecom.planificar', 'ecom.actualizar', 'ecom.exportar', 'produccion.resumen', 'produccion.importar', 'produccion.actualizar', 'productividad.ver', 'productividad.actualizar', 'productividad.configurar', 'despacho.clientes', 'despacho.propios', 'despacho.actualizar', 'despacho.predespacho', 'despacho.predespacho_ejecutar', 'carga_inicial.resumen', 'carga_inicial.colecciones', 'carga_inicial.datos', 'carga_inicial.actualizar', 'carga_inicial.eliminar', 'carga_inicial.avance', 'remanentes.resumen', 'remanentes.datos', 'remanentes.actualizar', 'remanentes.eliminar', 'remanentes.ocultar', 'remanentes.avance', 'remanentes.seguimiento', 'remanentes.seguimiento_importar', 'remanentes.seguimiento_eliminar', 'remanentes.predespacho', 'remanentes.predespacho_ejecutar', 'exportaciones.pl', 'exportaciones.rotulos', 'exportaciones.clientes', 'expedicion.etiquetas', 'expedicion.para_imprimir', 'expedicion.guias_impresas', 'expedicion.marcar_impresas', 'expedicion.interlocales', 'expedicion.hoja_ruta', 'expedicion.historico_despachados', 'expedicion.control_bultos', 'expedicion.historico_escaneos', 'precios.transferir', 'ciclo.ver', 'ciclo.actualizar']),
  ('Producción', 'Resumen de Producción e importación de Excel.',
   array['produccion.resumen', 'produccion.importar']),
  ('Productividad del CD', 'Tablero de productividad del CD: ver y actualizar.',
   array['productividad.ver', 'productividad.actualizar']),
  ('Pendiente de Despacho', 'Clientes y Propios pendientes de despacho: ver, actualizar desde el WMS y predespachar.',
   array['despacho.clientes', 'despacho.propios', 'despacho.actualizar', 'despacho.predespacho', 'despacho.predespacho_ejecutar']),
  ('Status Carga Inicial', 'Resumen y Colecciones de Carga Inicial y actualizar desde el WMS.',
   array['carga_inicial.resumen', 'carga_inicial.colecciones', 'carga_inicial.avance', 'carga_inicial.actualizar']),
  ('Status Remanentes', 'Resumen de Remanentes y actualizar desde el WMS.',
   array['remanentes.resumen', 'remanentes.avance', 'remanentes.seguimiento', 'remanentes.actualizar']),
  ('Exportaciones', 'Crear PL y rótulos de exportación (los clientes por país los edita un supervisor).',
   array['exportaciones.pl', 'exportaciones.rotulos']),
  ('Expedición', 'Etiquetas interlocal en la Zebra, impresión de guías y remitos, interlocales, hojas de ruta y control de bultos.',
   array['expedicion.etiquetas', 'expedicion.para_imprimir', 'expedicion.guias_impresas', 'expedicion.interlocales', 'expedicion.hoja_ruta', 'expedicion.historico_despachados', 'expedicion.control_bultos', 'expedicion.historico_escaneos']),
  ('Precios', 'Validar SKU (PT más nueva con stock) y transferirlos a una PA del sector de precios.',
   array['precios.transferir']),
  ('Ciclo del pedido', 'Seguir cada pedido desde que ingresa hasta que se despacha y actualizar desde el WMS.',
   array['ciclo.ver', 'ciclo.actualizar']);
