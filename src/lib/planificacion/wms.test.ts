import { describe, expect, it } from "vitest";

import type { SesionWms } from "@/lib/wms/cliente";

import { leerIdsDeUsuarios, leerSectores, leerSectoresSugeridos } from "./wms";

/** Sesión falsa: responde por endpoint y falla ante cualquier escritura. */
function sesionCon(respuestas: Record<string, unknown>): SesionWms {
  const nunca = () => Promise.reject(new Error("no debería escribir"));
  return {
    getJson: async (endpoint) => respuestas[endpoint],
    postCsv: nunca,
    escribirJson: nunca,
    escribirForm: nunca,
    escribirFormArchivo: nunca,
    escribirFormTexto: nunca,
  };
}

describe("lecturas de planificación", () => {
  it("lee sectores de un array o de un objeto con array", async () => {
    const directo = sesionCon({ "almacen/sectores_disponibles": [{ sector_id: 7, nombre: " N2_ALMACEN " }, { nombre: "SIN ID" }] });
    expect(await leerSectores(directo)).toEqual([{ id: 7, nombre: "N2_ALMACEN" }]);
    const envuelto = sesionCon({ "almacen/sectores_disponibles": { data: [{ sector_id: "9", nombre: "N3_ALMACEN" }] } });
    expect(await leerSectores(envuelto)).toEqual([{ id: 9, nombre: "N3_ALMACEN" }]);
  });

  it("sectores sugeridos: uno, varios o ninguno", async () => {
    expect(await leerSectoresSugeridos(sesionCon({ "almacen/sectores_prioridad_picking": { sector_id: 4 } }))).toEqual([4]);
    expect(await leerSectoresSugeridos(sesionCon({ "almacen/sectores_prioridad_picking": { sector_id: [4, "5", null] } }))).toEqual([4, 5]);
    expect(await leerSectoresSugeridos(sesionCon({ "almacen/sectores_prioridad_picking": {} }))).toEqual([]);
  });

  it("busca pickers por ssoId sin importar mayúsculas", async () => {
    const sesion = sesionCon({ "usuario/find_all": [{ id: 1, ssoId: "aguerrero" }, { id: 2, ssoId: "OTRO" }] });
    expect(await leerIdsDeUsuarios(sesion, ["AGUERRERO", "APANARO"])).toEqual({ total: 2, ids: { AGUERRERO: 1, APANARO: null } });
  });
});
