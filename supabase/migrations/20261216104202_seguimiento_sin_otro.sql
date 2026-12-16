-- Seguimiento de Remanentes: se elimina el estado 'OTRO' ("A otro local").
-- El destino que vale es el del archivo; un predespacho a cualquier cliente cuenta como 'OK' (Predespacho).
update public.seguimiento_contenedores set estado = 'OK' where estado = 'OTRO';

alter table public.seguimiento_contenedores drop constraint seguimiento_contenedores_estado_check;
alter table public.seguimiento_contenedores
  add constraint seguimiento_contenedores_estado_check check (estado in ('DESP', 'ENV', 'OK', 'SIN'));
