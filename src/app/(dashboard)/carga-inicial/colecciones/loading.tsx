import { ColeccionesCISkeleton, PaginaCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";

export default function Loading() {
  return (
    <PaginaCISkeleton>
      <ColeccionesCISkeleton />
    </PaginaCISkeleton>
  );
}
