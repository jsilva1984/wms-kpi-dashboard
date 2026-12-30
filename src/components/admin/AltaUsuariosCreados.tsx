"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, KeyRound } from "lucide-react";
import { NUM_CLASS } from "@/components/admin/primitivas";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { UsuarioCreado } from "@/schemas/admin/admin";

/** Sin contraseña: al crearse la cuenta, se descarta. */
export type CreadoVista = UsuarioCreado & { nombre: string };

export function AltaUsuariosCreados({ creados }: { creados: readonly CreadoVista[] }) {
  if (creados.length === 0) return null;
  return (
    <section
      aria-labelledby="alta-creados-titulo"
      className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-emerald-500 bg-card shadow-xs"
    >
      <h2
        id="alta-creados-titulo"
        className="flex items-center gap-2 border-b border-border px-4 py-3 text-sm font-semibold text-foreground"
      >
        <CheckCircle2 aria-hidden className="h-4 w-4 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
        Creados
        <span className={cn(NUM_CLASS, "text-emerald-600 dark:text-emerald-400")}>
          ({fmtEntero.format(creados.length)})
        </span>
      </h2>
      <ul className="max-h-96 overflow-y-auto">
        {creados.map((u) => (
          <li
            key={u.userId}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-b-0"
          >
            <div className="min-w-0 flex-1 basis-60">
              <p className="truncate font-semibold text-foreground">{u.nombre}</p>
              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
              {u.aviso && (
                <p className="mt-1 flex items-start gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                  <AlertTriangle aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  {u.aviso}
                </p>
              )}
            </div>
            <span className="text-xs text-muted-foreground">
              {u.permisos === 0 ? (
                "Sin permisos"
              ) : (
                <>
                  <span className={cn(NUM_CLASS, "text-sm font-semibold text-emerald-600 dark:text-emerald-400")}>
                    {fmtEntero.format(u.permisos)}
                  </span>{" "}
                  {u.permisos === 1 ? "permiso" : "permisos"}
                </>
              )}
            </span>
            <Link
              href={`/admin/usuarios/${u.userId}`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-500/30 bg-blue-500/5 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors duration-150 ease-out hover:bg-blue-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300"
            >
              <KeyRound aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Editar permisos
              <span className="sr-only"> de {u.nombre}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
