-- =============================================================================
-- Grants explícitos de mínimo privilegio.
--
-- Este proyecto Supabase NO otorga privilegios por defecto a anon/authenticated
-- sobre tablas nuevas de `public` (solo TRUNCATE/REFERENCES/TRIGGER). Sin estos
-- grants la RLS nunca llega a evaluarse ("permission denied for table ...").
-- Además se revoca TRUNCATE, que se saltea la RLS.
-- =============================================================================

revoke truncate, references, trigger on
  public.marcas, public.permisos, public.perfiles,
  public.usuario_marca_permiso, public.kpi_overview_snapshots
  from anon, authenticated;

-- Lectura/escritura que la RLS después restringe (escrituras: solo admin).
grant select, insert, update, delete on public.marcas                to authenticated;
grant select                         on public.permisos              to authenticated;
grant select, update                 on public.perfiles              to authenticated;
grant select, insert, delete         on public.usuario_marca_permiso to authenticated;
grant select                         on public.kpi_overview_snapshots to authenticated;

-- service_role (ingesta y administración desde el servidor).
grant all on
  public.marcas, public.permisos, public.perfiles,
  public.usuario_marca_permiso, public.kpi_overview_snapshots
  to service_role;
