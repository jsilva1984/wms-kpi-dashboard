-- =============================================================================
-- Planificar No Ecom: el modo "Pickeados" (20261222132015_awada_pickeados) también para las otras marcas.
-- Un plan normal (sin olas de a N unidades) ahora también puede ser de líneas pickeadas: se saca la restricción que
-- lo limitaba a AWADA. Las RPC ya guardan `pickeado` / `pickeados` sin mirar la marca.
-- =============================================================================

alter table public.planificar_grt_planes drop constraint if exists planificar_grt_planes_pickeados_awada;
