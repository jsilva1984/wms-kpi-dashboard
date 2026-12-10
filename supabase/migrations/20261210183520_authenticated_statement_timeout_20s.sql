-- El confirmar de una actualización completa (26k filas) tarda ~3 s en reposo y superó los 8 s
-- con autovacuum en paralelo. Un SET statement_timeout por función no sirve (el timer ya corre).
alter role authenticated set statement_timeout = '20s';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
