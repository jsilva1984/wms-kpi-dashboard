-- Lecturas del Panel para armar.mjs. Se corren de a una, en solo lectura, y cada respuesta se guarda en un .txt.

-- 1
set transaction read only; select jsonb_agg(jsonb_build_array(id,numero_movimiento,numero_remito,tipo_envio,fecha,marca,local_origen_codigo,local_origen_nombre,local_destino_codigo,local_destino_nombre,observaciones,cantidad_bultos,estado,hoja_de_ruta_id,registrado_por_nombre,registrado_en,updated_at,numero_etiqueta,nullif(jsonb_strip_nulls(jsonb_build_object('domicilio_entrega',domicilio_entrega,'temporada',temporada,'tipo',tipo,'grupo',grupo,'subgrupo',subgrupo,'talle',talle,'confecciono',confecciono,'encargada',encargada)),'{}'::jsonb)) order by id) as interlocales from interlocales;

-- 2
set transaction read only; select (select jsonb_agg(jsonb_build_array(id,fecha,local_codigo,local_nombre,transporte,patente,chofer,estado,creado_por_nombre,creado_en,impresa_en,impresa_por_nombre,anulada_en,anulada_por_nombre) order by id) from hojas_de_ruta) as hojas, (select jsonb_agg(jsonb_build_array(hoja_de_ruta_id,tipo,referencia_id,orden) order by hoja_de_ruta_id,orden) from hoja_de_ruta_items) as items, (select jsonb_agg(jsonb_build_array(codigo,interlocal_id,orden) order by interlocal_id,orden) from interlocales_bultos_etiquetas) as etiquetas, (select ultimo_numero from interlocales_contador_varios) as contador;

-- 3
set transaction read only; select (select jsonb_agg(jsonb_build_array(despacho_cab_id,guia,tipo,cliente,transporte,estado_wms,cajas,unidades,fecha_creacion,bultos_insumos,bultos_producto,guia_impresa_en,guia_impresa_por_nombre,hoja_de_ruta_id) order by despacho_cab_id) from despacho_guias where guia_impresa or hoja_de_ruta_id is not null) as guias, (select jsonb_agg(jsonb_build_array(e.despacho_cab_id,e.tipo,e.paso,e.resultado,e.mensaje,to_jsonb(u)->>'nombre',e.ocurrido_en) order by e.id) from despacho_impresion_eventos e left join usuarios u on u.id=e.usuario_id where e.paso='guia' or e.resultado='error') as eventos;

-- 4
set transaction read only; select (select jsonb_agg(jsonb_build_array(id,hoja_de_ruta_id,usuario_nombre,iniciado_en,finalizado_en,bultos_esperados,bultos_escaneados,resultado) order by id) from hoja_de_ruta_escaneos) as escaneos, (select jsonb_agg(jsonb_build_array(escaneo_id,codigo,tipo) order by id) from hoja_de_ruta_bultos_faltantes) as faltantes, (select jsonb_agg(jsonb_build_array(id,escaneo_id,codigo,resultado,extract(epoch from escaneado_en)) order by id) from hoja_de_ruta_escaneo_eventos where resultado<>'ok_nuevo') as otras;

-- 5
set transaction read only; select jsonb_agg(jsonb_build_array(id,escaneo_id,codigo,tipo,extract(epoch from escaneado_en)) order by id) as leidos from hoja_de_ruta_escaneo_eventos where resultado='ok_nuevo';

-- 6
set transaction read only; select jsonb_object_agg(cab,cajas) as cajas from (select b.despacho_cab_id as cab, jsonb_agg(distinct btrim(b.caja)) as cajas from despacho_guias_bultos b join despacho_guias g using (despacho_cab_id) where g.hoja_de_ruta_id is not null group by 1) x;
