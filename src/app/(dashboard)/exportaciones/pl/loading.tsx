import { CrearPlSkeleton, PaginaExportacionesSkeleton } from "@/components/exportaciones/ExportacionesSkeletons";

export default function Loading() {
  return (
    <PaginaExportacionesSkeleton>
      <CrearPlSkeleton />
    </PaginaExportacionesSkeleton>
  );
}
