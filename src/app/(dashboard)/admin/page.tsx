import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { ModuloEnConstruccion } from "@/components/modulos/ModuloEnConstruccion";
import { ModuloSkeleton } from "@/components/modulos/ModuloSkeleton";

export const metadata: Metadata = {
  title: "Usuarios y permisos | WMS Pulse",
};

export default function AdminPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Usuarios y permisos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Administración de usuarios, marcas y permisos por submódulo.
        </p>
      </div>
      <Suspense fallback={<ModuloSkeleton />}>
        <RequierePermiso soloAdmin titulo="Usuarios y permisos">
          <ModuloEnConstruccion
            titulo="Usuarios y permisos"
            fase="F1"
            descripcion="Alta de usuarios, asignación de marcas y otorgamiento de permisos por submódulo."
          />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
