"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { KeyRound, LockKeyhole, RotateCw, Search, ShieldCheck, UserPlus, UserRound, Users } from "lucide-react";
import { colorDeMarca } from "@/components/auth/marca-color";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, INPUT_CLASS, NUM_CLASS } from "@/components/admin/primitivas";
import { CambiarContrasenaDialog } from "@/components/admin/CambiarContrasenaDialog";
import { TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { useMarcasAdmin, useUsuariosAdmin } from "@/hooks/queries/useAdmin";
import { useSesion } from "@/hooks/queries/useSesion";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MarcaAdmin, UsuarioAdmin } from "@/schemas/admin/admin";

const MAX_MARCAS_VISIBLES = 4;

function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function MarcasDeUsuario({
  usuario,
  marcasPorId,
}: {
  usuario: UsuarioAdmin;
  marcasPorId: Map<string, MarcaAdmin>;
}) {
  if (usuario.esAdmin) {
    return <span className="text-xs font-medium text-violet-700 dark:text-violet-300">Todas (admin)</span>;
  }
  const marcas = usuario.marcaIds
    .map((id) => marcasPorId.get(id))
    .filter((m): m is MarcaAdmin => m !== undefined);
  if (marcas.length === 0) {
    return <span className="text-xs text-muted-foreground">Sin marcas</span>;
  }
  const visibles = marcas.slice(0, MAX_MARCAS_VISIBLES);
  const resto = marcas.slice(MAX_MARCAS_VISIBLES);
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Marcas con permisos">
      {visibles.map((m) => {
        const color = colorDeMarca(m);
        return (
          <li
            key={m.id}
            className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium text-foreground"
            style={{ borderColor: `${color}55`, backgroundColor: `${color}14` }}
          >
            <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
            {m.nombre}
          </li>
        );
      })}
      {resto.length > 0 && (
        <li
          className={cn(
            "rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300",
            NUM_CLASS
          )}
          title={resto.map((m) => m.nombre).join(", ")}
        >
          +{resto.length}
        </li>
      )}
    </ul>
  );
}

export function UsuariosLista() {
  const usuarios = useUsuariosAdmin();
  const marcas = useMarcasAdmin();
  const miId = useSesion().data?.userId;
  const [busqueda, setBusqueda] = useState("");
  const [cambiando, setCambiando] = useState<UsuarioAdmin | null>(null);
  const [cambiada, setCambiada] = useState<{ quien: string; aviso: string | null } | null>(null);
  const marcasPorId = useMemo(
    () => new Map((marcas.data ?? []).map((m) => [m.id, m])),
    [marcas.data]
  );

  const filtrados = useMemo(() => {
    const lista = usuarios.data ?? [];
    const q = normalizar(busqueda.trim());
    const res = q
      ? lista.filter(
          (u) => normalizar(u.email).includes(q) || normalizar(u.nombre ?? "").includes(q)
        )
      : lista;
    return [...res].sort((a, b) =>
      (a.nombre ?? a.email).localeCompare(b.nombre ?? b.email, "es")
    );
  }, [usuarios.data, busqueda]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400"
            strokeWidth={1.75}
          />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por email o nombre"
            aria-label="Buscar usuarios por email o nombre"
            className={`${INPUT_CLASS} pl-9`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-muted-foreground">
            Se registran desde la pantalla de ingreso o los creás vos. Acá les otorgás permisos.
          </p>
          <Link href="/admin/usuarios/nuevo" className={BOTON_PRIMARIO}>
            <UserPlus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Crear usuarios
          </Link>
        </div>
      </div>

      {cambiando && (
        <CambiarContrasenaDialog
          key={cambiando.userId}
          usuario={cambiando}
          onCerrar={() => setCambiando(null)}
          onCambiada={(aviso) => {
            setCambiada({ quien: cambiando.nombre ?? cambiando.email, aviso });
            setCambiando(null);
          }}
        />
      )}
      {cambiada && (
        <Aviso tono={cambiada.aviso ? "amber" : "emerald"} role="status" onCerrar={() => setCambiada(null)}>
          {cambiada.aviso ?? "Contraseña cambiada."} Usuario: {cambiada.quien}.
        </Aviso>
      )}

      {marcas.isError && (
        <Aviso tono="amber" role="alert">
          No se pudieron cargar las marcas: {marcas.error.message}
        </Aviso>
      )}

      {usuarios.isPending ? (
        <TablaSkeleton tono="rose" etiqueta="Cargando usuarios" />
      ) : usuarios.isError ? (
        <Aviso tono="rose" role="alert">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>No se pudieron cargar los usuarios: {usuarios.error.message}</span>
            <button
              type="button"
              onClick={() => void usuarios.refetch()}
              className={cn(BOTON_SECUNDARIO, "h-8")}
            >
              <RotateCw className="h-4 w-4" strokeWidth={1.75} />
              Reintentar
            </button>
          </div>
        </Aviso>
      ) : (
        <section className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-rose-500 bg-card shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Users className="h-4 w-4 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
              Usuarios
            </h2>
            <span className="text-xs text-muted-foreground">
              <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
                {fmtEntero.format(filtrados.length)}
              </span>{" "}
              de{" "}
              <span className={NUM_CLASS}>{fmtEntero.format(usuarios.data.length)}</span>
            </span>
          </div>

          {filtrados.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <span className="rounded-xl bg-blue-500/10 p-3 text-blue-600 dark:text-blue-400">
                <Search className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <p className="text-sm font-medium text-foreground">
                {usuarios.data.length === 0
                  ? "Todavía no hay usuarios."
                  : "Ningún usuario coincide con la búsqueda."}
              </p>
              <p className="text-xs text-muted-foreground">
                {usuarios.data.length === 0
                  ? "Van a aparecer acá cuando se registren o los crees vos."
                  : "Probá con otro email o nombre."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="px-4 py-2.5">Usuario</th>
                    <th scope="col" className="px-4 py-2.5">Rol</th>
                    <th scope="col" className="px-4 py-2.5">Marcas</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Permisos</th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((u) => (
                    <tr
                      key={u.userId}
                      className="border-b border-border/60 transition-colors duration-150 ease-out last:border-b-0 hover:bg-blue-500/5"
                    >
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                              u.esAdmin
                                ? "bg-violet-500/15 text-violet-600 dark:text-violet-400"
                                : "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                            )}
                          >
                            <UserRound className="h-4 w-4" strokeWidth={1.75} />
                          </span>
                          <div className="flex min-w-0 flex-col leading-tight">
                            <span className="truncate font-semibold text-foreground">
                              {u.nombre ?? "Sin nombre"}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">{u.email}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {u.esAdmin ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300">
                            <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
                            Admin
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                            Usuario
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {marcas.isPending ? (
                          <span className="block h-5 w-32 animate-pulse rounded-full bg-muted" aria-hidden />
                        ) : (
                          <MarcasDeUsuario usuario={u} marcasPorId={marcasPorId} />
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {u.cantidadPermisos === 0 && !u.esAdmin ? (
                          <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Pendiente
                          </span>
                        ) : (
                        <span
                          className={cn(
                            NUM_CLASS,
                            "text-sm font-semibold",
                            u.cantidadPermisos > 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-muted-foreground"
                          )}
                        >
                          {fmtEntero.format(u.cantidadPermisos)}
                        </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {miId !== undefined && u.userId !== miId && (
                          <button
                            type="button"
                            onClick={() => {
                              setCambiada(null);
                              setCambiando(u);
                            }}
                            className="mr-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/5 px-2.5 py-1.5 text-xs font-semibold text-amber-700 transition-colors duration-150 ease-out hover:bg-amber-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-300"
                          >
                            <LockKeyhole aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Contraseña
                            <span className="sr-only"> de {u.nombre ?? u.email}</span>
                          </button>
                        )}
                        <Link
                          href={`/admin/usuarios/${u.userId}`}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-500/30 bg-blue-500/5 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors duration-150 ease-out hover:bg-blue-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300"
                        >
                          <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Editar permisos
                          <span className="sr-only"> de {u.nombre ?? u.email}</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

    </div>
  );
}
