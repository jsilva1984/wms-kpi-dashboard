import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";

import { CerrarSesion } from "@/components/expedicion/control/CerrarSesion";
import { unicaPantallaCelular } from "@/lib/auth/permisos";
import { getSesion } from "@/lib/auth/sesion";

/** Quien solo tiene una pantalla de celular no tiene otra a la que volver. */
async function Salida() {
  const sesion = await getSesion();
  if (!sesion) return null;
  if (unicaPantallaCelular(sesion)) return <CerrarSesion />;
  return (
    <Link
      href="/"
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-teal-700 transition-colors duration-150 ease-out hover:bg-teal-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-teal-300"
    >
      <ArrowLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
      Volver al tablero
    </Link>
  );
}

export function EncabezadoCelular({ titulo }: { titulo: string }) {
  return (
    <header className="flex min-h-11 items-center justify-between gap-3">
      <h1 className="text-lg font-bold tracking-tight text-foreground">{titulo}</h1>
      <Suspense fallback={null}>
        <Salida />
      </Suspense>
    </header>
  );
}
