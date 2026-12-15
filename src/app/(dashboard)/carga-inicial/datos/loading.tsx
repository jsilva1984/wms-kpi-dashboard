import { CargaDatosCISkeleton, PaginaCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";

export default function Loading() {
  return (
    <PaginaCISkeleton>
      <CargaDatosCISkeleton />
    </PaginaCISkeleton>
  );
}
