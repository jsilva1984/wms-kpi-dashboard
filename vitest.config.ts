import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests unitarios de funciones puras (src/**/*.test.ts). Sin DOM ni red.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // Las reglas dependen del día de la semana: fijar la zona como el negocio.
    env: { TZ: "America/Argentina/Buenos_Aires" },
  },
});
