import { CrearRotulosSkeleton, PaginaExportacionesSkeleton } from "@/components/exportaciones/ExportacionesSkeletons";

export default function Loading() {
  return (
    <PaginaExportacionesSkeleton>
      <CrearRotulosSkeleton />
    </PaginaExportacionesSkeleton>
  );
}
