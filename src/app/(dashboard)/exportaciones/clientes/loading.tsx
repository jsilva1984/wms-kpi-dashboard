import { ClientesSkeleton, PaginaExportacionesSkeleton } from "@/components/exportaciones/ExportacionesSkeletons";

export default function Loading() {
  return (
    <PaginaExportacionesSkeleton>
      <ClientesSkeleton />
    </PaginaExportacionesSkeleton>
  );
}
