import { describe, expect, it } from "vitest";

import { ResultadoAsignacionSchema, type OlaPickers } from "@/schemas/planificacion/pickers";

import { asignarOla, type DepsPickers, type EntradaPickers, type RegistroPickers } from "./pickersEjecucion";
import type { CuerpoAgrupacion, FilaPickingWms } from "./pickersReglas";

const RESUMEN = [
  { piso: 1, unidades: 45, posiciones: 40, contenedores: 40 },
  { piso: 3, unidades: 755, posiciones: 600, contenedores: 700 },
];
const REPARTO = [
  { piso: 1, pasillo: 2, unidades: 45, pickerNumero: 1 },
  { piso: 3, pasillo: 1, unidades: 400, pickerNumero: 2 },
  { piso: 3, pasillo: 2, unidades: 355, pickerNumero: 3 },
];

const ola: OlaPickers = {
  pickingId: 128265,
  nombre: "128265-RETIRA C/P CQ",
  nombreAgrupacion: "RETIRA C/P CQ",
  tipoOrden: "B2B",
  fecha: "2026-12-18T13:00:00.000Z",
  pedidos: 2,
  unidades: 800,
  regla: "cal_perf",
  pisos: [],
  pickersPorPiso: [],
  pickersSinTope: 5,
  pickers: 5,
};
const entrada: EntradaPickers = { pickingId: 128265, nombreAgrupacion: "RETIRA C/P CQ", pickers: 4 };

const fila = (agrupacion: string | null): FilaPickingWms => ({
  pickingId: 128265,
  nombre: "128265-RETIRA C/P CQ",
  estado: "PI_PENDIENTE",
  tipo: "OLA",
  tipo_orden: "B2B",
  mod_ecom: "SM",
  fecha: "2026-12-18 10:00:00",
  pedidos: 2,
  unidades_requeridas: 800,
  agrupacion_nombre: agrupacion,
});

type Opciones = {
  resumen?: unknown;
  asignar?: unknown;
  guardar?: unknown;
  guardarFalla?: boolean;
  agrupacion?: string | null;
  registroFalla?: boolean;
};

function crearWms(o: Opciones = {}) {
  const llamadas: string[] = [];
  const cuerpos: CuerpoAgrupacion[] = [];
  const registros: RegistroPickers[] = [];
  const deps: DepsPickers = {
    resumen: async () => {
      llamadas.push("resumen");
      return o.resumen ?? RESUMEN;
    },
    asignar: async (c) => {
      llamadas.push("asignar");
      cuerpos.push(c);
      return o.asignar ?? { resultado: "EXITO", mensajes: [], asignaciones: REPARTO };
    },
    guardar: async (c) => {
      llamadas.push("guardar");
      cuerpos.push(c);
      if (o.guardarFalla) throw new Error("timeout");
      return o.guardar ?? { resultado: "EXITO", mensajes: [] };
    },
    releer: async () => {
      llamadas.push("releer");
      return fila(o.agrupacion === undefined ? "1605 - RETIRA C/P CQ" : o.agrupacion);
    },
    registrar: async (r) => {
      llamadas.push("registrar");
      registros.push(r);
      if (o.registroFalla) throw new Error("SIN_PERMISO");
    },
  };
  return { deps, llamadas, cuerpos, registros };
}

describe("asignarOla", () => {
  it("camino feliz: resumen → asignar → guardar → verificar → registrar", async () => {
    const w = crearWms();
    const r = await asignarOla(w.deps, entrada, ola);
    expect(ResultadoAsignacionSchema.safeParse(r).success).toBe(true);
    expect(r).toEqual({
      pickingId: 128265,
      nombre: "128265-RETIRA C/P CQ",
      estado: "ok",
      pickers: 4,
      agrupacionNombre: "1605 - RETIRA C/P CQ",
      mensaje: null,
      registrada: true,
    });
    expect(w.llamadas).toEqual(["resumen", "asignar", "guardar", "releer", "registrar"]);
    const cuerpo = { pickingIds: [128265], nombre: "RETIRA C/P CQ", cantidadPickers: 4, estaciones: null, posiciones: null };
    expect(w.cuerpos).toEqual([cuerpo, cuerpo]);
    expect(w.registros).toEqual([
      {
        pickingId: 128265,
        olaNombre: "128265-RETIRA C/P CQ",
        agrupacionNombre: "1605 - RETIRA C/P CQ",
        regla: "cal_perf",
        tipoOrden: "B2B",
        unidades: 800,
        pickersRegla: 5,
        pickers: 4,
        repartoWms: REPARTO,
        pisos: [
          { piso: 1, unidades: 45, posiciones: 40, contenedores: 40, pickersRegla: 1, pickersWms: 1 },
          { piso: 3, unidades: 755, posiciones: 600, contenedores: 700, pickersRegla: 4, pickersWms: 2 },
        ],
      },
    ]);
  });

  it("si cambiaron las unidades sigue con el resumen nuevo y avisa", async () => {
    const w = crearWms({ resumen: [{ piso: 1, unidades: 45, posiciones: 1, contenedores: 1 }, { piso: 3, unidades: 1000, posiciones: 1, contenedores: 1 }] });
    const r = await asignarOla(w.deps, entrada, ola);
    expect(r.estado).toBe("ok");
    expect(r.mensaje).toContain("800 → 1045");
    expect(w.registros[0]?.unidades).toBe(1045);
    expect(w.registros[0]?.pickersRegla).toBe(5);
  });

  it("asignar sin EXITO: no llama a guardar y devuelve los mensajes del WMS", async () => {
    const w = crearWms({ asignar: { resultado: "ERROR", mensajes: ["<b>La ola ya tiene agrupación</b>"] } });
    const r = await asignarOla(w.deps, entrada, ola);
    expect(r.estado).toBe("error");
    expect(r.registrada).toBe(false);
    expect(r.mensaje).toContain("La ola ya tiene agrupación");
    expect(w.llamadas).toEqual(["resumen", "asignar"]);
  });

  it("guardar sin EXITO: error con mensajes, sin verificar ni registrar", async () => {
    const w = crearWms({ guardar: { resultado: "ERROR", mensajes: ["No se pudo guardar"] } });
    const r = await asignarOla(w.deps, entrada, ola);
    expect(r.estado).toBe("error");
    expect(r.mensaje).toContain("No se pudo guardar");
    expect(w.llamadas).toEqual(["resumen", "asignar", "guardar"]);
  });

  it("guardar lanza: error, sin reintentar", async () => {
    const w = crearWms({ guardarFalla: true });
    const r = await asignarOla(w.deps, entrada, ola);
    expect(r.estado).toBe("error");
    expect(r.mensaje).toContain("revisá la ola en el WMS");
    expect(w.llamadas.filter((l) => l === "guardar")).toHaveLength(1);
    expect(w.llamadas).not.toContain("registrar");
  });

  it("la verificación no encuentra la agrupación: error claro, sin registrar", async () => {
    const w = crearWms({ agrupacion: null });
    const r = await asignarOla(w.deps, entrada, ola);
    expect(r.estado).toBe("error");
    expect(r.agrupacionNombre).toBeNull();
    expect(r.mensaje).toContain("puede haberse guardado igual");
    expect(w.llamadas).toEqual(["resumen", "asignar", "guardar", "releer"]);
  });

  it("el registro falla: ok con registrada = false", async () => {
    const w = crearWms({ registroFalla: true });
    const r = await asignarOla(w.deps, entrada, ola);
    expect(r.estado).toBe("ok");
    expect(r.registrada).toBe(false);
    expect(r.agrupacionNombre).toBe("1605 - RETIRA C/P CQ");
    expect(r.mensaje).toContain("no se pudo registrar");
    expect(w.llamadas.filter((l) => l === "asignar" || l === "guardar")).toEqual(["asignar", "guardar"]);
  });

  it("sin reparto del WMS: pickersWms = null", async () => {
    const w = crearWms({ asignar: { resultado: "EXITO", mensajes: [], asignaciones: [] } });
    await asignarOla(w.deps, entrada, ola);
    expect(w.registros[0]?.pisos.every((p) => p.pickersWms === null)).toBe(true);
  });
});
