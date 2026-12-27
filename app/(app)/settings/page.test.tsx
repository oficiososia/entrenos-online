// @vitest-environment node
/**
 * Ajustes › Integraciones: el registro de Nexo en intervals.icu y sus datos son
 * solo de quien la administra, y se decide en el SERVIDOR. La página se invoca
 * como función y se mira qué componentes devuelve (como `layout.test.ts`): lo
 * que no está en el árbol no se le manda al navegador.
 */
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sb = vi.hoisted(() => ({ superAdmin: { data: true as unknown, error: null as { message: string } | null }, registro: false }));

vi.mock("next/navigation", () => ({ redirect: (r: string) => { throw new Error(`REDIRECT:${r}`); } }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "coach-1", email: "a@ejemplo.test", aud: "authenticated" } }, error: null }) },
    rpc: async (fn: string) => (fn === "fn_es_super_admin" ? sb.superAdmin : { data: null, error: { message: "otra" } }),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "coach-1", role: "coach" }, error: null }) }) }) }),
  }),
}));
vi.mock("@/lib/ajustes/funciones-en-reserva-queries", () => ({ leerFuncionesEnReserva: async () => ({ estado: "ok", visibles: [] }) }));
vi.mock("@/lib/consentimientos/encargo-queries", () => ({ leerEstadoDelEncargo: async () => null }));
vi.mock("@/lib/intervals/estado-de-la-traida-queries", () => ({
  leerImportacionDeMisAtletas: async () => ({ estados: [], sinEnlazar: [], registroHecho: sb.registro }),
}));

import { ConexionDeTusAtletas } from "@/components/intervals/conexion-de-tus-atletas";
import { IntegracionesCard } from "@/components/intervals/integraciones-card";
import SettingsPage from "./page";

function buscar(nodo: React.ReactNode, tipo: unknown): React.ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(nodo)) {
    for (const n of nodo) {
      const r = buscar(n, tipo);
      if (r) return r;
    }
    return null;
  }
  if (!React.isValidElement<Record<string, unknown>>(nodo)) return null;
  return nodo.type === tipo ? nodo : buscar(nodo.props.children as React.ReactNode, tipo);
}
const pintar = () => SettingsPage({ searchParams: Promise.resolve({ tab: "integraciones" }) });

beforeEach(() => {
  sb.superAdmin = { data: true, error: null };
  sb.registro = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Ajustes › Integraciones", () => {
  it("quien administra Nexo ve el registro, con la web que existe", async () => {
    const arbol = await pintar();
    expect(buscar(arbol, IntegracionesCard)!.props).toMatchObject({ altaHecha: false, websiteUrl: "https://nexo-atleta.vercel.app" });
    expect(buscar(arbol, ConexionDeTusAtletas)).toBeNull();
  });

  it("otro entrenador, no: solo la línea de sus atletas", async () => {
    sb.superAdmin = { data: false, error: null };
    const arbol = await pintar();
    expect(buscar(arbol, IntegracionesCard)).toBeNull();
    expect(buscar(arbol, ConexionDeTusAtletas)!.props).toEqual({ disponible: false });
    sb.registro = true;
    expect(buscar(await pintar(), ConexionDeTusAtletas)!.props).toEqual({ disponible: true });
  });

  it("si no se puede saber, se esconde", async () => {
    sb.superAdmin = { data: null, error: { message: "timeout" } };
    expect(buscar(await pintar(), IntegracionesCard)).toBeNull();
  });
});
