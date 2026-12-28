import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { Interlocales } from "@/components/expedicion/Interlocales";
import { InterlocalesSkeleton } from "@/components/expedicion/InterlocalesSkeleton";

export const metadata: Metadata = {
  title: "Interlocales · Expedición | WMS Pulse",
};

export default function InterlocalesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Interlocales</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Envíos entre locales, con una etiqueta por bulto. Acá se cargan y se ven los que todavía no salieron.
        </p>
      </div>
      <Suspense fallback={<InterlocalesSkeleton />}>
        <RequierePermiso permiso="expedicion.interlocales" titulo="Interlocales">
          <Interlocales />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
