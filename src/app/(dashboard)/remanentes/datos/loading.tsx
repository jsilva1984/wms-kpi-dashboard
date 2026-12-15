import { CargaDatosRemSkeleton, PaginaRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";

export default function Loading() {
  return (
    <PaginaRemSkeleton>
      <CargaDatosRemSkeleton />
    </PaginaRemSkeleton>
  );
}
