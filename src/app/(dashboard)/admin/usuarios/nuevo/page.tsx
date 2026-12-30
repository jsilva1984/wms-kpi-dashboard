import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin, TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { AltaUsuarios } from "@/components/admin/AltaUsuarios";

export const metadata: Metadata = {
  title: "Crear usuarios | WMS Pulse",
};

export default function CrearUsuariosPage() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Crear usuarios"
        descripcion="Cargá los usuarios con su contraseña y, si querés, dales permisos en el mismo paso."
      >
        <Link
          href="/admin"
          className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-blue-700 transition-colors duration-150 ease-out hover:text-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300"
        >
          <ArrowLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Volver a usuarios
        </Link>
      </EncabezadoAdmin>
      <Suspense fallback={<TablaSkeleton etiqueta="Cargando el alta de usuarios" />}>
        <RequierePermiso soloAdmin titulo="Usuarios y permisos">
          <AltaUsuarios />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
