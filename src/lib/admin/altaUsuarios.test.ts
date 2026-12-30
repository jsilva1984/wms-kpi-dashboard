import { describe, expect, it } from "vitest";
import { permisosDePlantillas } from "./altaServidor";
import { EmailUsuarioSchema } from "@/schemas/auth/permisos";
import { filasDeTabla, nombreDeEmail, revisarFilas, sinDominio } from "./altaUsuarios";

describe("filasDeTabla", () => {
  it("reconoce las columnas por título, en cualquier orden y con filas de más arriba", () => {
    expect(
      filasDeTabla([
        ["Listado de usuarios"],
        ["Contraseña ", "Apellido", "Nombre", "E-mail"],
        [" Clave.123 ", "Pérez", "Ana", " Ana.Perez@X.com "],
        ["", "", "", ""],
      ])
    ).toEqual([{ email: "ana.perez@x.com", nombre: "Ana Pérez", password: "Clave.123" }]);
  });
  it("sin nombre lo arma con el email, y prefiere Email antes que Usuario", () => {
    expect(filasDeTabla([["Usuario", "Email", "Clave"], ["jp", "juan_perez@x.com", "abcdef"]])).toEqual([
      { email: "juan_perez@x.com", nombre: "Juan Perez", password: "abcdef" },
    ]);
  });
  it("avisa si faltan columnas o no hay usuarios", () => {
    expect(() => filasDeTabla([["Nombre", "Email"], ["a", "b@x.com"]])).toThrow(/Contraseña/);
    expect(() => filasDeTabla([["Email", "Clave"]])).toThrow(/no tiene usuarios/);
  });
});

it("nombreDeEmail", () => expect(nombreDeEmail("maria-jose.lopez@x.com")).toBe("Maria Jose Lopez"));

it("revisarFilas distingue válidas, existentes, repetidas y con errores", () => {
  const f = (id: string, email: string, password = "abcdef") => ({ id, email, nombre: "N", password });
  const r = revisarFilas(
    [f("1", "a@x.com"), f("2", "YA@x.com"), f("3", "b@x.com"), f("4", "B@x.com"), f("5", "c@x.com", "123"), f("6", "sin-arroba"), f("7", "")],
    new Set(["ya@x.com"])
  );
  expect([...r.values()].map((e) => e.tipo)).toEqual(["ok", "existe", "error", "error", "error", "error", "error"]);
  expect(r.get("5")).toMatchObject({ mensaje: expect.stringContaining("6 caracteres") });
});

it("permisosDePlantillas suma sin repetir, en cada marca", () => {
  expect(permisosDePlantillas([{ permisos: ["a", "b"] }, { permisos: ["b"] }], ["m1", "m2", "m1"])).toHaveLength(4);
});

it("acepta usuarios sin .com y rechaza los mal escritos", () => {
  const vale = (email: string) => EmailUsuarioSchema.safeParse(email).success;
  for (const e of ["mariano@cantero", " Mariano@Cantero ", "ana.perez@x.com.ar", "a+b@x-y.com"]) expect(vale(e), e).toBe(true);
  for (const e of ["mariano", "mariano@", "@cantero", "ma riano@cantero", "a@b@c", "a@x..com", "a@x.", "josé@x.com", ""]) expect(vale(e), e).toBe(false);
  expect(EmailUsuarioSchema.parse(" Mariano@Cantero ")).toBe("mariano@cantero");
  expect([sinDominio("mariano@cantero"), sinDominio("ana@x.com")]).toEqual([true, false]);
  expect(revisarFilas([{ id: "1", email: "mariano@cantero", nombre: "Mariano", password: "abcdef" }], new Set()).get("1")).toEqual({ tipo: "ok" });
});
