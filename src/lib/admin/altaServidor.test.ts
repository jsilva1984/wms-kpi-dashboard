import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cambiarContrasena, crearUsuario } from "./altaServidor";

const ID = "11111111-1111-4111-8111-111111111111";
const MARCA = "22222222-2222-4222-8222-222222222222";
const PLANTILLA = "33333333-3333-4333-8333-333333333333";
const BASE = { email: "ana@x.com", nombre: "Ana", password: "clave.123", plantillaIds: [] as string[], marcaIds: [] as string[] };

/** Cliente del admin simulado: anota lo que se escribe. */
function admin({ plantillas = [{ permisos: ["a", "b"] }], errorRpc = null as { message: string } | null } = {}) {
  const escrito: unknown[] = [];
  const cliente = {
    from: (tabla: string) =>
      tabla === "perfiles"
        ? {
            update: (c: unknown) => {
              escrito.push(c);
              return { eq: () => ({ select: async () => ({ data: [{ user_id: ID }], error: null }) }) };
            },
          }
        : { select: () => ({ in: () => ({ overrideTypes: async () => ({ data: plantillas, error: null }) }) }) },
    rpc: async (_: string, args: unknown) => {
      escrito.push(args);
      return { error: errorRpc };
    },
  };
  return { escrito, cliente: cliente as unknown as SupabaseClient };
}

const responder = (status: number, cuerpo: unknown) =>
  vi.fn(async (...pedido: [RequestInfo | URL, RequestInit?]) => pedido && new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } }));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://prueba.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publica");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secreta");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("sin la clave no llama a nadie", async () => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  const f = responder(200, {});
  vi.stubGlobal("fetch", f);
  expect(await crearUsuario(admin().cliente, ID, BASE)).toMatchObject({ ok: false, error: "SIN_CONFIGURAR" });
  expect(f).not.toHaveBeenCalled();
});

it("crea la cuenta confirmada y da los permisos con la sesión del admin", async () => {
  const f = responder(200, { id: ID, email: BASE.email });
  vi.stubGlobal("fetch", f);
  const a = admin();
  const r = await crearUsuario(a.cliente, ID, { ...BASE, plantillaIds: [PLANTILLA], marcaIds: [MARCA] });
  expect(r).toEqual({ ok: true, usuario: { userId: ID, email: BASE.email, permisos: 2, aviso: null } });
  expect(String(f.mock.calls[0][0])).toBe("https://prueba.supabase.co/auth/v1/admin/users");
  expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({
    email: BASE.email,
    password: BASE.password,
    email_confirm: true,
    app_metadata: { creado_por: ID },
  });
  expect(a.escrito[0]).toEqual({ nombre: "Ana" });
});

it("no crea la cuenta si falta una plantilla o la marca", async () => {
  const f = responder(200, {});
  vi.stubGlobal("fetch", f);
  expect(await crearUsuario(admin().cliente, ID, { ...BASE, plantillaIds: [PLANTILLA] })).toMatchObject({ error: "DATOS_INVALIDOS" });
  expect(
    await crearUsuario(admin({ plantillas: [] }).cliente, ID, { ...BASE, plantillaIds: [PLANTILLA], marcaIds: [MARCA] })
  ).toMatchObject({ error: "NO_ENCONTRADO" });
  expect(f).not.toHaveBeenCalled();
});

it("si fallan los permisos, la cuenta queda y avisa", async () => {
  vi.stubGlobal("fetch", responder(200, { id: ID, email: BASE.email }));
  const r = await crearUsuario(admin({ errorRpc: { message: "x" } }).cliente, ID, { ...BASE, plantillaIds: [PLANTILLA], marcaIds: [MARCA] });
  expect(r).toMatchObject({ ok: true, usuario: { permisos: 0, aviso: expect.stringContaining("no se dieron los permisos") } });
});

it("traduce los errores de Supabase y nunca muestra la contraseña", async () => {
  vi.stubGlobal("fetch", responder(422, { code: 422, error_code: "email_exists", msg: "ya" }));
  expect(await crearUsuario(admin().cliente, ID, BASE)).toMatchObject({ error: "YA_EXISTE" });
  vi.stubGlobal("fetch", responder(401, { message: "Invalid API key" }));
  expect(await crearUsuario(admin().cliente, ID, BASE)).toMatchObject({ error: "SIN_CONFIGURAR" });
  vi.stubGlobal("fetch", responder(400, { code: 400, error_code: "otro", msg: BASE.password }));
  await expect(crearUsuario(admin().cliente, ID, BASE)).rejects.toThrow(/^createUser falló: otro$/);
});

it("cambia la contraseña, la anota y avisa si no se pudo anotar", async () => {
  const f = responder(200, { id: ID });
  vi.stubGlobal("fetch", f);
  const a = admin();
  expect(await cambiarContrasena(a.cliente, ID, "nueva.123")).toEqual({ ok: true, aviso: null });
  expect(String(f.mock.calls[0][0])).toBe(`https://prueba.supabase.co/auth/v1/admin/users/${ID}`);
  expect(f.mock.calls[0][1]?.method).toBe("PUT");
  expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ password: "nueva.123" });
  expect(a.escrito).toEqual([{ p_user: ID }]);
  expect(await cambiarContrasena(admin({ errorRpc: { message: "x" } }).cliente, ID, "nueva.123")).toMatchObject({
    ok: true,
    aviso: expect.stringContaining("no quedó anotada"),
  });
});

it("si Supabase no la cambia, no se anota nada", async () => {
  vi.stubGlobal("fetch", responder(404, { code: 404, error_code: "user_not_found", msg: "no" }));
  const a = admin();
  expect(await cambiarContrasena(a.cliente, ID, "nueva.123")).toMatchObject({ ok: false, error: "NO_ENCONTRADO" });
  expect(a.escrito).toEqual([]);
});
