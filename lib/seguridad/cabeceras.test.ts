import { describe, expect, it } from "vitest";

import nextConfig from "@/next.config";

import { CABECERAS_DE_SEGURIDAD } from "./cabeceras";

/** Las cabeceras que `next.config.ts` pone en una ruta, por su `source`. */
async function deLaRuta(source: string): Promise<Record<string, string>> {
  const reglas = (await nextConfig.headers?.()) ?? [];
  const regla = reglas.find((r) => r.source === source);
  return Object.fromEntries((regla?.headers ?? []).map((h) => [h.key.toLowerCase(), h.value]));
}

// Batería de ataques del 28-nov: la app del entrenador no servía ninguna cabecera
// propia (producción: solo HSTS). «Aprobar y entregar» se podía meter en un iframe ajeno.
describe("las cabeceras de seguridad de la app del entrenador", () => {
  it("nadie la mete en un iframe (clickjacking de aprobar y entregar)", async () => {
    const h = await deLaRuta("/:path*");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
  });

  it("sin adivinar tipos, referer corto, sin <base> ni plugins, y solo los permisos que usa (micrófono)", async () => {
    const h = await deLaRuta("/:path*");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    for (const d of ["base-uri 'self'", "object-src 'none'"]) expect(h["content-security-policy"]).toContain(d);
    expect(h["permissions-policy"]).toContain("camera=()");
    expect(h["permissions-policy"]).toContain("microphone=(self)");
  });

  it("la lista de lib/seguridad/cabeceras.ts es la que se sirve", async () => {
    expect(Object.keys(await deLaRuta("/:path*"))).toEqual(CABECERAS_DE_SEGURIDAD.map((c) => c.key.toLowerCase()));
  });
});
