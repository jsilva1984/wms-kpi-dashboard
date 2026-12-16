import { PredespachoSkeleton } from "@/components/predespacho/PredespachoSkeleton";
import { PaginaRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";

export default function Loading() {
  return (
    <PaginaRemSkeleton>
      <PredespachoSkeleton />
    </PaginaRemSkeleton>
  );
}
