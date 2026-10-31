/**
 * `escribirEntreno` — lo que decide la acción antes de escribir (sus decisiones
 * del 15-oct): una derivada tal cual se guarda en ESTE nivel solo si cabe en
 * él; uno nuevo entra con la regla del tope de diez (`escribirSemillaDelPlan`)
 * y «nivel lleno» vuelve con la lista; el «Deshacer» de una sustitución la
 * devuelve de su archivo. La celda es real (fixture del SELECT del 15-oct);
 * las escrituras, dobles.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({})) }));
vi.mock("@/lib/ai/voice-workout-split", () => ({ splitDictatedWorkout: vi.fn() }));
vi.mock("@/app/(app)/library/warmup-save-actions", () => ({ saveWarmupsToLibrary: vi.fn() }));
vi.mock("@/app/(app)/library/blocks/[blockId]/actions", () => ({ updateBlockWarmupCooldown: vi.fn() }));

const leerCeldaDerivable = vi.fn();
vi.mock("@/lib/library/derivar/celda-queries", () => ({
  leerCeldaDerivable: (...a: unknown[]) => leerCeldaDerivable(...a),
}));
const escribirSemillaDelPlan = vi.fn();
vi.mock("@/lib/library/generar-diez-niveles", () => ({
  escribirSemillaDelPlan: (...a: unknown[]) => escribirSemillaDelPlan(...a),
}));
const escribirPeldanoCore = vi.fn();
const deshacerPeldanoCore = vi.fn();
vi.mock("@/lib/library/catalog-cell-core", () => ({
  escribirPeldanoCore: (...a: unknown[]) => escribirPeldanoCore(...a),
  deshacerPeldanoCore: (...a: unknown[]) => deshacerPeldanoCore(...a),
}));
const deshacerSustituciones = vi.fn();
vi.mock("@/lib/library/sustituir-peldano", async (original) => ({
  ...(await original<typeof import("@/lib/library/sustituir-peldano")>()),
  deshacerSustituciones: (...a: unknown[]) => deshacerSustituciones(...a),
}));

import { celdaFija } from "@/lib/library/derivar/oraculo-fixture";
import { deshacerEscribirEntreno, escribirEntreno } from "./escribir-entreno-actions";

// carrera·Z3·desarrollo_activar: en N2 cabe de 7000 (su N1 más corto) a 9000 (su N3 más largo).
const N2 = {
  discipline_code: "carrera" as const,
  zone_code: "Z3",
  objective_code: "desarrollo_activar",
  level_n: 2,
};
const ESCRITO = { block_id: 7, workout_id: 70, variation_index: 4, bloque_creado: false, antes: null, cabecera_antes: null };

beforeEach(() => {
  vi.clearAllMocks();
  leerCeldaDerivable.mockResolvedValue({ ok: true, data: celdaFija("carrera", "Z3", "desarrollo_activar") });
  escribirSemillaDelPlan.mockResolvedValue({ ok: true, data: ESCRITO });
});

describe("escribirEntreno — una derivada tal cual va a ESTE nivel si cabe", () => {
  it("una +vol que pasa del más largo de N3 se niega y NO escribe", async () => {
    const r = await escribirEntreno({ ...N2, destino: "nuevo", texto: '23x400Z3 r=15"Z1', origen: "propuesta", derivada: true });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/No cabe en N2/);
    expect(escribirSemillaDelPlan).not.toHaveBeenCalled();
    expect(escribirPeldanoCore).not.toHaveBeenCalled();
  });

  it("una que cabe entra como nueva, firmada coach_approved (suya), con la regla del tope", async () => {
    const r = await escribirEntreno({ ...N2, destino: "nuevo", texto: '24x300Z3 r=10"Z1', origen: "propuesta", derivada: true });
    expect(r.ok).toBe(true);
    expect(escribirSemillaDelPlan).toHaveBeenCalledWith(
      expect.anything(),
      "coach-1",
      { discipline_code: "carrera", zone_code: "Z3", objective_code: "desarrollo_activar" },
      2,
      '24x300Z3 r=10"Z1',
      "coach_approved",
      undefined,
    );
  });

  it("lo que él escribe no se para por el rango: la comprobación es solo para la derivada tal cual", async () => {
    const r = await escribirEntreno({ ...N2, destino: "nuevo", texto: '23x400Z3 r=15"Z1', origen: "escrito" });
    expect(r.ok).toBe(true);
    expect(leerCeldaDerivable).not.toHaveBeenCalled();
  });
});

describe("escribirEntreno — el tope de diez", () => {
  it("«nivel lleno» vuelve con su lista para que él elija", async () => {
    const lleno = { nivel: 2, candidatos_maquina: [], suyos: [{ workout_id: 1, variation_index: 1, texto: "x" }], motivo: "m" };
    escribirSemillaDelPlan.mockResolvedValueOnce({ ok: false, error: "lleno", nivel_lleno: lleno });
    const r = await escribirEntreno({ ...N2, destino: "nuevo", texto: "10x500Z3", origen: "escrito" });
    expect(r).toMatchObject({ ok: false, nivel_lleno: lleno });
  });

  it("lo que él elige sustituir viaja a la regla; y su «Deshacer» lo devuelve del archivo", async () => {
    const sustitucion = { escrito: ESCRITO, sustituido_id: 33 };
    escribirSemillaDelPlan.mockResolvedValueOnce({ ok: true, data: ESCRITO, sustitucion });
    deshacerSustituciones.mockResolvedValue({ ok: true });
    const r = await escribirEntreno({ ...N2, destino: "nuevo", texto: "10x500Z3", origen: "escrito", sustituir: 70 });
    expect(escribirSemillaDelPlan.mock.calls[0]![6]).toBe(70);
    expect(r.ok && r.data.sustituyo).toBe(true);
    if (!r.ok) return;
    const d = await deshacerEscribirEntreno(JSON.parse(JSON.stringify(r.data.deshacer)));
    expect(d.ok).toBe(true);
    expect(deshacerSustituciones).toHaveBeenCalledWith(expect.anything(), [sustitucion], "Z3");
    expect(deshacerPeldanoCore).not.toHaveBeenCalled();
  });

  it("sustituir un peldaño concreto (#n) sigue yendo por la puerta exacta", async () => {
    escribirPeldanoCore.mockResolvedValue({ ok: true, data: ESCRITO });
    const r = await escribirEntreno({ ...N2, destino: 4, texto: "10x500Z3", origen: "escrito" });
    expect(r.ok).toBe(true);
    expect(escribirPeldanoCore).toHaveBeenCalledTimes(1);
    expect(escribirSemillaDelPlan).not.toHaveBeenCalled();
  });
});

describe("escribirEntreno — de quién es lo que se guarda (su regla del 15-oct)", () => {
  const casos: Array<[string, string]> = [
    ["propuesta", "coach_approved"], // una derivada de la rejilla tal cual: SUYA
    ["copiloto", "machine_generated"], // lo que prepara el copiloto, tal cual
    ["maquina", "machine_generated"], // un peldaño de máquina, tal cual
    ["ia", "coach_dictated"], // SU texto pasado a notación por la IA
    ["escrito", "coach_authored"],
  ];
  for (const [origen, source] of casos) {
    it(`${origen} → ${source}`, async () => {
      await escribirEntreno({ ...N2, destino: "nuevo", texto: '24x300Z3 r=10"Z1', origen: origen as "escrito" });
      expect(escribirSemillaDelPlan.mock.calls[0]![5]).toBe(source);
    });
  }
});
