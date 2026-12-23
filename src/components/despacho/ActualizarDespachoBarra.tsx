"use client";

import { ActualizarSimpleBarra } from "@/components/ingesta/ActualizarSimpleBarra";
import { useRefrescoAutomatico } from "@/hooks/queries/useIngesta";
import { DESPACHO_API } from "@/schemas/despacho/despacho";

const DESCRIPCION =
  "Lee Bandeja comercial, Pre despacho y la marca de los contenedores (≈ 1 a 1,5 min).";

/**
 * Estado de la foto de Pendiente de Despacho + "Actualizar desde WMS" (un solo POST que
 * reemplaza Clientes y Propios juntos). Wrapper fino de `ActualizarSimpleBarra`; además refresca
 * la pantalla cuando actualiza otra persona.
 */
export function ActualizarDespachoBarra() {
  useRefrescoAutomatico("despacho");
  return (
    <ActualizarSimpleBarra
      modulo="despacho"
      endpoint={DESPACHO_API.actualizar}
      descripcion={DESCRIPCION}
    />
  );
}
