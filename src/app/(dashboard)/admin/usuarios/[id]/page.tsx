import type { Metadata } from "next";
import { Suspense } from "react";
import { RequierePermiso } from "@/components/auth/RequierePermiso";
import { EncabezadoAdmin } from "@/components/admin/AdminSkeletons";
import { MatrizPermisos } from "@/components/admin/MatrizPermisos";
import { MatrizPermisosSkeleton } from "@/components/admin/MatrizPermisosSkeleton";

export const metadata: Metadata = {
  title: "Permisos de usuario | WMS Pulse",
};

/** Lee `params` (dinámico): con cacheComponents debe ir dentro de `<Suspense>`. */
async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequierePermiso soloAdmin titulo="Usuarios y permisos">
      <MatrizPermisos userId={id} />
    </RequierePermiso>
  );
}

export default function UsuarioPermisosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoAdmin
        titulo="Permisos del usuario"
        descripcion="Otorgá o revocá permisos por submódulo y marca. Los cambios se guardan juntos."
      />
      <Suspense fallback={<MatrizPermisosSkeleton />}>
        <Contenido params={params} />
      </Suspense>
    </div>
  );
}
