import { ActualizarWmsBarra } from "@/components/ingesta/ActualizarWmsBarra";

export default function StatusEcomLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <ActualizarWmsBarra modulo="ecom" />
      {children}
    </div>
  );
}
