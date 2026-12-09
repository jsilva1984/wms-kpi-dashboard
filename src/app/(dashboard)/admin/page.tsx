import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin, TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { UsuariosLista } from "@/components/admin/UsuariosLista";

export const metadata: Metadata = {
  title: "Usuarios y permisos | WMS Pulse",
};

export default function AdminPage() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Usuarios y permisos"
        descripcion="Invitá usuarios y asigná permisos por submódulo y marca."
      />
      <Suspense fallback={<TablaSkeleton tono="rose" etiqueta="Cargando usuarios" />}>
        <RequierePermiso soloAdmin titulo="Usuarios y permisos">
          <UsuariosLista />
        </RequierePermiso>
      </Suspense>
    </div>
  );
}
