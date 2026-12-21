import { ActualizarWmsBarra } from "@/components/ingesta/ActualizarWmsBarra";
import { BannerTemporal } from "@/components/maestros/BannerTemporal";
import { MercaderiaProvider } from "@/components/noecom/MercaderiaContext";
import { SelectorMercaderia } from "@/components/noecom/SelectorMercaderia";

export default function StatusNoEcomLayout({ children }: { children: React.ReactNode }) {
  return (
    <MercaderiaProvider>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          <SelectorMercaderia className="shrink-0" />
          <div className="min-w-0 flex-1">
            <ActualizarWmsBarra modulo="noecom" />
          </div>
        </div>
        <BannerTemporal />
        {children}
      </div>
    </MercaderiaProvider>
  );
}
