/**
 * El fallo (30-dic-2026): al borrar la pantalla del plan, unas 50 llamadas
 * siguieron refrescando `/periodization/…`, que ya no existe, y nadie se
 * enteró. Aquí se vigila que lo que se refresca exista de verdad.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));

import { PANTALLAS_DE_LA_TEMPORADA, refrescarTemporada } from "./refrescar";

const RAIZ = process.cwd();

function ficheros(dir: string): string[] {
  return readdirSync(join(RAIZ, dir), { withFileTypes: true }).flatMap((e) => {
    const ruta = `${dir}/${e.name}`;
    if (e.isDirectory()) return ficheros(ruta);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [ruta] : [];
  });
}

beforeEach(() => revalidatePath.mockClear());

describe("refrescarTemporada", () => {
  it("refresca cada pantalla donde se ve un plan, una vez", () => {
    refrescarTemporada();
    expect(revalidatePath.mock.calls).toEqual(PANTALLAS_DE_LA_TEMPORADA.map((r) => [r, "page"]));
    expect(new Set(PANTALLAS_DE_LA_TEMPORADA).size).toBe(PANTALLAS_DE_LA_TEMPORADA.length);
  });

  it.each([...PANTALLAS_DE_LA_TEMPORADA])("%s existe", (ruta) => {
    expect(existsSync(join(RAIZ, "app/(app)", ruta, "page.tsx"))).toBe(true);
  });

  it("nadie refresca ya las rutas borradas de /periodization", () => {
    const muertas = ["app", "lib"].flatMap(ficheros).flatMap((f) =>
      [...readFileSync(join(RAIZ, f), "utf8").matchAll(/revalidatePath\(\s*["'`](\/periodization[^"'`]*)/g)]
        .filter((m) => !m[1].startsWith("/periodization/comparar"))
        .map((m) => `${f}: ${m[1]}`),
    );
    expect(muertas).toEqual([]);
  });
});
