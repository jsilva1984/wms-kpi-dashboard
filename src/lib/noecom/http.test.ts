import { describe, expect, it, vi } from "vitest";

// `@/lib/auth/sesion` arrastra el cliente Supabase de servidor (cookies); no se usa acá.
vi.mock("@/lib/auth/sesion", () => ({ conPermiso: vi.fn() }));

import { leerMercaderia } from "@/lib/noecom/http";

const sp = (query: string): URLSearchParams => new URLSearchParams(query);

describe("leerMercaderia", () => {
  it("ausente → producto", () => {
    expect(leerMercaderia(sp(""))).toEqual({ ok: true, mercaderia: "producto" });
    expect(leerMercaderia(sp("marca=abc"))).toEqual({ ok: true, mercaderia: "producto" });
  });

  it("vacío → producto", () => {
    expect(leerMercaderia(sp("mercaderia="))).toEqual({ ok: true, mercaderia: "producto" });
  });

  it("producto", () => {
    expect(leerMercaderia(sp("mercaderia=producto"))).toEqual({ ok: true, mercaderia: "producto" });
  });

  it("insumos", () => {
    expect(leerMercaderia(sp("mercaderia=insumos"))).toEqual({ ok: true, mercaderia: "insumos" });
  });

  it("inválido → 400 DATOS_INVALIDOS", async () => {
    for (const valor of ["otro", "INSUMOS", " insumos"]) {
      const r = leerMercaderia(sp(`mercaderia=${encodeURIComponent(valor)}`));
      expect(r.ok).toBe(false);
      if (r.ok) continue;
      expect(r.respuesta.status).toBe(400);
      const cuerpo = (await r.respuesta.json()) as { error: string; mensaje: string };
      expect(cuerpo.error).toBe("DATOS_INVALIDOS");
    }
  });
});
