"use client";

import { LogOut } from "lucide-react";
import { useFormStatus } from "react-dom";

import { cerrarSesion } from "@/app/login/actions";

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-sm font-semibold text-rose-700 transition-colors duration-150 ease-out hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-60 dark:text-rose-300"
    >
      <LogOut aria-hidden className="h-4 w-4" strokeWidth={1.75} />
      {pending ? "Saliendo…" : "Cerrar sesión"}
    </button>
  );
}

export function CerrarSesion() {
  return (
    <form action={cerrarSesion}>
      <Boton />
    </form>
  );
}
