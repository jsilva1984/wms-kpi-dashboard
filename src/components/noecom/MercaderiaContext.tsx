"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { MERCADERIA_DEFAULT, type Mercaderia } from "@/schemas/noecom/noecom";

type MercaderiaContexto = {
  mercaderia: Mercaderia;
  setMercaderia: (m: Mercaderia) => void;
};

/** Fuera del provider se comporta como "producto" (comportamiento histórico). */
const Contexto = createContext<MercaderiaContexto>({
  mercaderia: MERCADERIA_DEFAULT,
  setMercaderia: () => {},
});

/**
 * Selección Producto / Insumos de Status No Ecom. Vive en el layout del módulo:
 * persiste al navegar entre Resumen, Por Fecha, Por Pedidos y Por Clientes y
 * vuelve a "producto" con una recarga completa.
 */
export function MercaderiaProvider({ children }: { children: React.ReactNode }) {
  const [mercaderia, setMercaderia] = useState<Mercaderia>(MERCADERIA_DEFAULT);
  const valor = useMemo(() => ({ mercaderia, setMercaderia }), [mercaderia]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useMercaderia(): MercaderiaContexto {
  return useContext(Contexto);
}
