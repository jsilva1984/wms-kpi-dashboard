// @vitest-environment node
import { createServerClient } from "@supabase/ssr";
import { beforeAll, describe, expect, it } from "vitest";

import { usuarioVerificado } from "@/lib/supabase/usuario";

const b64 = (v: string | ArrayBuffer) =>
  Buffer.from(typeof v === "string" ? v : new Uint8Array(v)).toString("base64url");
const ahora = () => Math.floor(Date.now() / 1000);
const USUARIO = "11111111-1111-4111-8111-111111111111";

let claves: CryptoKeyPair;
let ajenas: CryptoKeyPair;
let jwk: JsonWebKey;

beforeAll(async () => {
  const nueva = () =>
    crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  claves = await nueva();
  ajenas = await nueva();
  jwk = await crypto.subtle.exportKey("jwk", claves.publicKey);
});

async function token(exp: number, par = claves, extra: object = {}): Promise<string> {
  const cabeza = b64(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "k1" }));
  const cuerpo = b64(
    JSON.stringify({ sub: USUARIO, email: "a@b.c", role: "authenticated", iat: exp - 3600, exp, ...extra }),
  );
  const firma = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    par.privateKey,
    new TextEncoder().encode(`${cabeza}.${cuerpo}`),
  );
  return `${cabeza}.${cuerpo}.${b64(firma)}`;
}

/** Cliente como el de producción, con la sesión en la cookie y las llamadas a Supabase anotadas. */
function cliente(ref: string, access: string | null, exp = 0, renovado?: string) {
  const pedidos: string[] = [];
  const escritas: string[] = [];
  const sesion = {
    access_token: access,
    refresh_token: "r1",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    user: { id: USUARIO },
  };
  const supabase = createServerClient(`https://${ref}.supabase.co`, "clave", {
    cookies: {
      getAll: () =>
        access
          ? [{ name: `sb-${ref}-auth-token`, value: `base64-${b64(JSON.stringify(sesion))}` }]
          : [],
      setAll: (nuevas) => void escritas.push(...nuevas.map((c) => c.name)),
    },
    global: {
      fetch: async (entrada) => {
        const url = new URL(String(entrada));
        pedidos.push(url.pathname);
        if (url.pathname.endsWith("/jwks.json")) {
          return Response.json({ keys: [{ ...jwk, kid: "k1", alg: "ES256", use: "sig", key_ops: ["verify"] }] });
        }
        if (url.pathname.endsWith("/token") && renovado) {
          return Response.json({ ...sesion, access_token: renovado, expires_at: ahora() + 3600 });
        }
        return Response.json({ code: 400, error_code: "refresh_token_not_found", msg: "no" }, { status: 400 });
      },
    },
  });
  return { supabase, pedidos, escritas };
}

describe("usuarioVerificado", () => {
  it("valida sin consultar a Supabase una vez que tiene la clave", async () => {
    const exp = ahora() + 3600;
    const t = await token(exp);
    const uno = cliente("rapida", t, exp);
    expect(await usuarioVerificado(uno.supabase)).toEqual({ id: USUARIO, email: "a@b.c" });
    expect(uno.pedidos).toEqual(["/auth/v1/.well-known/jwks.json"]);
    const dos = cliente("rapida", t, exp);
    expect(await usuarioVerificado(dos.supabase)).toEqual({ id: USUARIO, email: "a@b.c" });
    expect(dos.pedidos).toEqual([]);
  });

  it("sin cookie no hay usuario", async () => {
    expect(await usuarioVerificado(cliente("vacia", null).supabase)).toBeNull();
  });

  it("rechaza un token firmado con otra clave o con los datos cambiados", async () => {
    const exp = ahora() + 3600;
    expect(await usuarioVerificado(cliente("ajena", await token(exp, ajenas), exp).supabase)).toBeNull();
    const [cabeza, , firma] = (await token(exp)).split(".");
    const [, otro] = (await token(exp, claves, { sub: "22222222-2222-4222-8222-222222222222" })).split(".");
    expect(
      await usuarioVerificado(cliente("cambiada", `${cabeza}.${otro}.${firma}`, exp).supabase),
    ).toBeNull();
  });

  it("rechaza un token vencido aunque la cookie diga que sigue vigente", async () => {
    const vencido = await token(ahora() - 60);
    expect(await usuarioVerificado(cliente("mentira", vencido, ahora() + 3600).supabase)).toBeNull();
  });

  it("renueva la sesión vencida y guarda la cookie nueva", async () => {
    const exp = ahora() - 60;
    const c = cliente("renueva", await token(exp), exp, await token(ahora() + 3600));
    expect(await usuarioVerificado(c.supabase)).toEqual({ id: USUARIO, email: "a@b.c" });
    expect(c.pedidos).toContain("/auth/v1/token");
    expect(c.escritas).toContain("sb-renueva-auth-token");
  });

  it("si no se puede renovar no hay usuario", async () => {
    const exp = ahora() - 60;
    expect(await usuarioVerificado(cliente("norenueva", await token(exp), exp).supabase)).toBeNull();
  });
});
