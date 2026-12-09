"use client";

import { LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useFormStatus } from "react-dom";
import { cerrarSesion } from "@/app/login/actions";
import { useSesion } from "@/hooks/queries/useSesion";
import { cn } from "@/lib/utils";

function BotonCerrarSesion() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label="Cerrar sesión"
      title="Cerrar sesión"
      className="inline-flex h-9 items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 text-sm font-semibold text-rose-700 transition-colors duration-150 ease-out hover:bg-rose-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-60 dark:text-rose-400"
    >
      <LogOut className={cn("h-4 w-4", pending && "animate-pulse")} strokeWidth={1.75} />
      <span className="hidden lg:inline">{pending ? "Saliendo…" : "Cerrar sesión"}</span>
    </button>
  );
}

export function UserMenu() {
  const { data: sesion, isPending } = useSesion();

  if (isPending) {
    return (
      <div className="flex items-center gap-2" aria-hidden>
        <div className="h-9 w-9 animate-pulse rounded-full bg-violet-500/15" />
        <div className="hidden h-4 w-32 animate-pulse rounded bg-muted md:block" />
      </div>
    );
  }

  if (!sesion) return null;

  const nombreVisible = sesion.nombre ?? sesion.email;

  return (
    <div className="flex items-center gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-blue-500 to-violet-500 text-white"
        >
          <UserRound className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <div className="hidden min-w-0 flex-col leading-tight md:flex">
          <span className="flex items-center gap-1.5">
            <span className="max-w-[160px] truncate text-sm font-semibold text-foreground">
              {nombreVisible}
            </span>
            {sesion.esAdmin && (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700 dark:text-violet-300">
                <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
                Admin
              </span>
            )}
          </span>
          {sesion.nombre && (
            <span className="max-w-[200px] truncate text-[11px] text-muted-foreground">
              {sesion.email}
            </span>
          )}
        </div>
        {sesion.esAdmin && (
          <span className="sr-only md:hidden">Administrador</span>
        )}
      </div>
      <form action={cerrarSesion}>
        <BotonCerrarSesion />
      </form>
    </div>
  );
}
