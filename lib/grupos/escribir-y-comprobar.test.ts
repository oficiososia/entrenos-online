// @vitest-environment node
/**
 * El ciclo de swim-pro de las Alternativas (`escribirYComprobar`) con el
 * escritor SIMULADO: cuántas llamadas al modelo cuesta cada caso. Vuelta 5 del
 * bucle de swim-pro (30-oct-2026): lo que tiene arreglo en código
 * (`repararEnSuNotacion`) ya no gasta otra llamada. El texto es uno REAL que
 * swim-pro escribió y se rechazó en la pasada de medida (Z4 N6, 3500 m):
 * «tiene 8 bloques y los suyos tienen 1-7» y «un trozo suelto que no es de su
 * gramática: «650 Z1»».
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { escribirYComprobar, INTENTOS_DE_SWIM_PRO } from "./alternativas-del-hueco-queries";
import { comprobarEnSuNotacion, repararEnSuNotacion } from "./nado-en-su-notacion";
import { funcionDelNado } from "./alternativas-del-hueco";
import { mainVolumeForLevel } from "@/lib/ai/swim/main-patterns";

const ORIGINAL = '4x150/10" 50Z1-25 DESC-50Z1-25ESP 800/20" AL PA Z1 2x 200 5CLPROG-5CLZ1 4x50 PROG 1-4 3x 4x100/15" Z4 2x25/30" Z8 200/20" 75Z1-25ESP';
const RECHAZADO = [
  '3x150/10" 50Z1-25DESC-50Z1-25ESP',
  '4x100/15" AL 25 RECOBRO BRAZO ESTIRADO-75 CR Z1 RESP C3',
  '4x50/15" AL 25 VML-25 Z1',
  '6x50/10" PROG 1-3',
  '4x25/10" CR RESP C3-C5 Z1',
  "2x",
  '6x100/15" Z4 1º BR PA 2º CR 3º CR 4º BR PA 5º CR 6º CR',
  '100/20" Z1',
  "-----",
  "650 Z1",
].join("\n");

const funcion = funcionDelNado(ORIGINAL, "Z4", 3500)!;
const ctx = {
  funcion: { zona: funcion.zona, metros: funcion.metros ?? 3500 },
  original: ORIGINAL,
  rango: { bloques: [1, 7] as [number, number], trozoMaximo: 800 },
  nivel: 6,
  dosisEnZonaM: mainVolumeForLevel(6, "Z4"),
};
// Los ejemplos fijan el rango de bloques: tres nados suyos de 1 a 6 bloques (P10-P90 ± 1 → 1-7), con un trozo de 800.
const EJEMPLOS = ['800/20" AL PA Z1\n8x100/15" Z4\n200 Z1', '6x100/15" Z4', '400 Z1\n4x50/10" PROG 1-4\n2x\n4x100/15" Z4\n-----\n300 Z1\n200/20" Z1\n200 Z1'];

describe("repararEnSuNotacion: lo que tiene arreglo, sin tocar su principal", () => {
  it("el nado real rechazado sale limpio: el suelto a su centena y fuera un bloque de antes de la principal", () => {
    expect(comprobarEnSuNotacion(RECHAZADO, ctx).length).toBeGreaterThan(0);
    const r = repararEnSuNotacion(RECHAZADO, ctx);
    expect(r.arreglos).toEqual(["650 → 700 m", 'fuera «4x25/10" CR RESP C3-C5 Z1» (bloques de más)']);
    expect(comprobarEnSuNotacion(r.texto, ctx)).toEqual([]);
    // La principal, igual.
    expect(r.texto).toContain('6x100/15" Z4 1º BR PA 2º CR 3º CR 4º BR PA 5º CR 6º CR');
  });

  it("sin nada que arreglar, el texto no cambia", () => {
    const r = repararEnSuNotacion(RECHAZADO, { ...ctx, rango: { bloques: [1, 20], trozoMaximo: 800 } });
    expect(r.arreglos).toEqual(["650 → 700 m"]);
    const otra = repararEnSuNotacion(r.texto, { ...ctx, rango: { bloques: [1, 20], trozoMaximo: 800 } });
    expect(otra).toEqual({ texto: r.texto, arreglos: [] });
  });
});

describe("escribirYComprobar: llamadas al modelo por propuesta (escritor simulado)", () => {
  const base = { funcion: ctx.funcion, nivel: 6, original: ORIGINAL, ejemplos: EJEMPLOS, evitar: [] };

  it("lo reparable se repara: UNA llamada, no dos", async () => {
    const escribir = vi.fn(async () => ({ texto: RECHAZADO, costeUsd: 0.06, objetivo: "x" }));
    const r = await escribirYComprobar({} as never, { ...base, escribir });
    expect(escribir).toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.arreglos.length).toBeGreaterThan(0);
  });

  it("lo que no tiene arreglo (sin su zona) se reintenta con SU motivo, hasta la cota", async () => {
    const escribir = vi.fn(async () => ({ texto: '400 Z1\n8x100/15" Z1\n300 Z1', costeUsd: 0.06, objetivo: null }));
    const r = await escribirYComprobar({} as never, { ...base, escribir });
    expect(escribir).toHaveBeenCalledTimes(INTENTOS_DE_SWIM_PRO);
    expect(r.ok).toBe(false);
    const segundo = (escribir.mock.calls as unknown as Array<[unknown, { fallo: string | null }]>)[1]![1];
    expect(segundo.fallo).toMatch(/en Z4/);
  });
});
