import { PaginaNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { PickersSkeleton } from "@/components/planificar/pickers/PickersSkeleton";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <PickersSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
