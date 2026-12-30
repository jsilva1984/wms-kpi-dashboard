"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { z } from "zod";
import {
  ADMIN_API,
  AdminErrorSchema,
  AuditoriaResponseSchema,
  ContrasenaCambiadaSchema,
  MarcaAdminSchema,
  MarcasAdminResponseSchema,
  PlantillaEliminadaSchema,
  PlantillaPermisosSchema,
  PlantillasPermisosResponseSchema,
  UsuarioCreadoSchema,
  UsuarioDetalleResponseSchema,
  UsuariosAdminResponseSchema,
  adminKeys,
  type ActualizarMarcaInput,
  type ActualizarUsuarioInput,
  type AdminError,
  type AplicarPermisosInput,
  type AuditoriaResponse,
  type CrearMarcaInput,
  type CrearUsuarioInput,
  type GuardarPlantillaInput,
} from "@/schemas/admin/admin";
import { sesionQueryKey, type Sesion } from "@/schemas/auth/permisos";

const STALE_TIME = 30_000;
const LIMITE_AUDITORIA = 100;

/** Error de /api/admin/*: `message` es el `mensaje` del servidor y `codigo` el `error`. */
export class AdminApiError extends Error {
  readonly codigo: AdminError["error"] | null;
  readonly status: number;

  constructor(mensaje: string, codigo: AdminError["error"] | null, status: number) {
    super(mensaje);
    this.name = "AdminApiError";
    this.codigo = codigo;
    this.status = status;
  }
}

/** Código del error si vino de la API admin (para estilos según tipo). */
export function codigoDeError(error: unknown): AdminError["error"] | null {
  return error instanceof AdminApiError ? error.codigo : null;
}

async function adminFetch<S extends z.ZodType>(
  url: string,
  schema: S,
  init?: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown; signal?: AbortSignal }
): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? "GET",
      signal: init?.signal,
      cache: "no-store",
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new AdminApiError("No se pudo conectar con el servidor.", null, 0);
  }

  const json: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const parsed = AdminErrorSchema.safeParse(json);
    if (parsed.success) {
      throw new AdminApiError(parsed.data.mensaje, parsed.data.error, res.status);
    }
    throw new AdminApiError(`El servidor respondió ${res.status}.`, null, res.status);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new AdminApiError("La respuesta del servidor no tiene el formato esperado.", null, res.status);
  }
  return parsed.data;
}

/** ¿`userId` es el usuario de la sesión actual? (según la caché de useSesion). */
function esUsuarioSesion(qc: QueryClient, userId: string): boolean {
  return qc.getQueryData<Sesion>(sesionQueryKey)?.userId === userId;
}

/* ---------------- Queries ---------------- */

export function useUsuariosAdmin() {
  return useQuery({
    queryKey: adminKeys.usuarios,
    queryFn: ({ signal }) => adminFetch(ADMIN_API.usuarios, UsuariosAdminResponseSchema, { signal }),
    staleTime: STALE_TIME,
  });
}

export function useUsuarioDetalle(id: string) {
  return useQuery({
    queryKey: adminKeys.usuario(id),
    queryFn: ({ signal }) =>
      adminFetch(ADMIN_API.usuario(id), UsuarioDetalleResponseSchema, { signal }),
    staleTime: STALE_TIME,
  });
}

export function useMarcasAdmin() {
  return useQuery({
    queryKey: adminKeys.marcas,
    queryFn: ({ signal }) => adminFetch(ADMIN_API.marcas, MarcasAdminResponseSchema, { signal }),
    staleTime: STALE_TIME,
  });
}

/** Auditoría paginada hacia atrás (`antes` = `siguienteAntes` de la página previa). */
export function useAuditoria() {
  return useInfiniteQuery({
    queryKey: adminKeys.auditoria,
    queryFn: ({ signal, pageParam }): Promise<AuditoriaResponse> => {
      const params = new URLSearchParams({ limite: String(LIMITE_AUDITORIA) });
      if (pageParam) params.set("antes", pageParam);
      return adminFetch(`${ADMIN_API.auditoria}?${params.toString()}`, AuditoriaResponseSchema, {
        signal,
      });
    },
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.siguienteAntes ?? undefined,
    staleTime: STALE_TIME,
  });
}

export function usePlantillasPermisos() {
  return useQuery({
    queryKey: adminKeys.plantillas,
    queryFn: ({ signal }) =>
      adminFetch(ADMIN_API.plantillas, PlantillasPermisosResponseSchema, { signal }),
    staleTime: STALE_TIME,
  });
}

/* ---------------- Mutaciones ---------------- */

/** Crea la plantilla (`id` null) o reemplaza la existente. */
export function useGuardarPlantilla() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: GuardarPlantillaInput & { id: string | null }) =>
      adminFetch(id ? ADMIN_API.plantilla(id) : ADMIN_API.plantillas, PlantillaPermisosSchema, {
        method: id ? "PUT" : "POST",
        body: input,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.plantillas }),
  });
}

export function useEliminarPlantilla() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      adminFetch(ADMIN_API.plantilla(id), PlantillaEliminadaSchema, { method: "DELETE" }),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.plantillas }),
  });
}

/**
 * Crea un usuario. No es una mutación de TanStack a propósito: guardaría la contraseña en su caché.
 * Al terminar la lista, llamar a `useRefrescarUsuarios`.
 */
export function crearUsuario(input: CrearUsuarioInput) {
  return adminFetch(ADMIN_API.usuarios, UsuarioCreadoSchema, { method: "POST", body: input });
}

/** Tampoco es una mutación, por lo mismo. */
export function cambiarContrasena(userId: string, password: string) {
  return adminFetch(ADMIN_API.contrasena(userId), ContrasenaCambiadaSchema, { method: "PUT", body: { password } });
}

export function useRefrescarUsuarios() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: adminKeys.usuarios });
    void qc.invalidateQueries({ queryKey: adminKeys.auditoria });
  };
}

export function useActualizarUsuario(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ActualizarUsuarioInput) =>
      adminFetch(ADMIN_API.usuario(id), UsuarioDetalleResponseSchema, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: (detalle) => {
      qc.setQueryData(adminKeys.usuario(id), detalle);
      // `adminKeys.usuarios` es prefijo de `adminKeys.usuario(id)`: invalida lista y detalle.
      void qc.invalidateQueries({ queryKey: adminKeys.usuarios });
      void qc.invalidateQueries({ queryKey: adminKeys.auditoria });
      if (esUsuarioSesion(qc, id)) void qc.invalidateQueries({ queryKey: sesionQueryKey });
    },
  });
}

export function useAplicarPermisos(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AplicarPermisosInput) =>
      adminFetch(ADMIN_API.permisos(id), UsuarioDetalleResponseSchema, {
        method: "PUT",
        body: input,
      }),
    onSuccess: (detalle) => {
      qc.setQueryData(adminKeys.usuario(id), detalle);
      void qc.invalidateQueries({ queryKey: adminKeys.usuarios, exact: true });
      void qc.invalidateQueries({ queryKey: adminKeys.auditoria });
      if (esUsuarioSesion(qc, id)) void qc.invalidateQueries({ queryKey: sesionQueryKey });
    },
  });
}

export function useCrearMarca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CrearMarcaInput) =>
      adminFetch(ADMIN_API.marcas, MarcaAdminSchema, { method: "POST", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.marcas });
      void qc.invalidateQueries({ queryKey: adminKeys.auditoria });
      void qc.invalidateQueries({ queryKey: sesionQueryKey });
    },
  });
}

export function useActualizarMarca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: ActualizarMarcaInput & { id: string }) =>
      adminFetch(ADMIN_API.marca(id), MarcaAdminSchema, { method: "PATCH", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.marcas });
      void qc.invalidateQueries({ queryKey: adminKeys.usuarios });
      void qc.invalidateQueries({ queryKey: adminKeys.auditoria });
      void qc.invalidateQueries({ queryKey: sesionQueryKey });
    },
  });
}
