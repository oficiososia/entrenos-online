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
/**
 * Una base mínima: «Últimos cambios» (apuntar y el reclamo atómico por id, como
 * `update … where deshecho_at is null returning id`) y los borrados de piezas.
 * Lo demás contesta vacío.
 */
const CAMBIO = "c0000000-0000-4000-8000-000000000001";
const base = { reclamados: new Set<string>(), borradas: [] as string[], apuntados: [] as Record<string, unknown>[], orden: [] as string[] };
function consulta(tabla: string) {
  const f: Record<string, unknown> = {};
  let op = "select";
  let valor: Record<string, unknown> = {};
  const resolver = () => {
    if (tabla === "ultimos_cambios" && op === "insert") {
      base.apuntados.push(valor);
      return { data: { id: CAMBIO }, error: null };
    }
    if (tabla === "ultimos_cambios" && op === "update") {
      const id = f.id as string;
      if (valor.deshecho_at == null) {
        base.reclamados.delete(id);
        return { data: null, error: null };
      }
      if (base.reclamados.has(id)) return { data: [], error: null };
      base.reclamados.add(id);
      return { data: [{ id }], error: null };
    }
    if (tabla === "workout_sessions" && op === "delete") {
      base.borradas.push(f.id as string);
      base.orden.push(`borrar ${String(f.id)}`);
    }
    if (tabla === "workout_blocks" && op === "select") return { data: { id: f.id }, error: null };
    return { data: null, error: null };
  };
  const api: Record<string, unknown> = {
    select: () => api,
    insert: (v: Record<string, unknown>) => ((op = "insert"), (valor = v), api),
    update: (v: Record<string, unknown>) => ((op = "update"), (valor = v), api),
    delete: () => ((op = "delete"), api),
    eq: (c: string, v: unknown) => ((f[c] = v), api),
    is: () => api,
    single: () => api,
    maybeSingle: () => api,
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko),
  };
  return api;
}
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ from: (t: string) => consulta(t) })) }));
vi.mock("@/lib/ai/voice-workout-split", () => ({ splitDictatedWorkout: vi.fn() }));
const saveWarmupsToLibrary = vi.fn();
vi.mock("@/app/(app)/library/warmup-save-actions", () => ({
  saveWarmupsToLibrary: (...a: unknown[]) => saveWarmupsToLibrary(...a),
}));
const leerEnlacesDeSuaves = vi.fn();
const colgarSuaves = vi.fn();
vi.mock("@/lib/library/piezas/suaves-del-peldano", async (original) => ({
  ...(await original<typeof import("@/lib/library/piezas/suaves-del-peldano")>()),
  leerEnlacesDeSuaves: (...a: unknown[]) => leerEnlacesDeSuaves(...a),
  colgarSuaves: (...a: unknown[]) => colgarSuaves(...a),
}));
const updateBlockWarmupCooldown = vi.fn();
vi.mock("@/app/(app)/library/blocks/[blockId]/actions", () => ({
  updateBlockWarmupCooldown: (...a: unknown[]) => updateBlockWarmupCooldown(...a),
}));
const usosDeLaPieza = vi.fn();
vi.mock("@/lib/library/peldanos-en-uso", async (original) => ({
  ...(await original<typeof import("@/lib/library/peldanos-en-uso")>()),
  usosDeLaPieza: (...a: unknown[]) => usosDeLaPieza(...a),
}));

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
const peldanoNuevoEnUso = vi.fn();
vi.mock("@/lib/library/catalog-cell-core", () => ({
  escribirPeldanoCore: (...a: unknown[]) => escribirPeldanoCore(...a),
  deshacerPeldanoCore: (...a: unknown[]) => deshacerPeldanoCore(...a),
  peldanoNuevoEnUso: (...a: unknown[]) => peldanoNuevoEnUso(...a),
}));
const deshacerSustituciones = vi.fn();
vi.mock("@/lib/library/sustituir-peldano", async (original) => ({
  ...(await original<typeof import("@/lib/library/sustituir-peldano")>()),
  deshacerSustituciones: (...a: unknown[]) => deshacerSustituciones(...a),
}));

import { celdaFija } from "@/lib/library/derivar/oraculo-fixture";
import {
  deshacerEscribirEntreno,
  escribirEntreno,
  escribirVariosEntrenos,
  type TokenDeshacer,
} from "./escribir-entreno-actions";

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
  peldanoNuevoEnUso.mockResolvedValue({ ok: true });
  updateBlockWarmupCooldown.mockResolvedValue({ ok: true });
  usosDeLaPieza.mockResolvedValue({ ok: true, asignaciones: 0, bloques: 0, peldanos: 0, total: 0 });
  leerEnlacesDeSuaves.mockResolvedValue({ ok: true, disponible: false });
  colgarSuaves.mockImplementation(async (_s: unknown, id: number) => {
    base.orden.push(`colgar ${id}`);
    return { ok: true };
  });
  deshacerPeldanoCore.mockImplementation(async () => {
    base.orden.push("peldaño");
    return { ok: true };
  });
  base.reclamados.clear();
  base.borradas.length = 0;
  base.apuntados.length = 0;
  base.orden.length = 0;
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

/* ── Arreglos del 21-dic (revisión de código) ─────────────────────────────── */

const PIEZA = "50000000-0000-4000-8000-000000000001";
const ANTES = "50000000-0000-4000-8000-000000000002";
const conPieza = (extra: Partial<TokenDeshacer["piezas"][number]> = {}): TokenDeshacer => ({
  zone_code: "Z3",
  escrito: ESCRITO,
  piezas: [{ session_id: PIEZA, kind: "warmup", puntero_antes: ANTES, ...extra }],
  entero_antes: false,
});

describe("deshacer «Meter un entreno» — la pieza creada puede ser ya compartida", () => {
  it("si otro nivel o una sesión ya la usa, solo se descuelga: NO se borra", async () => {
    usosDeLaPieza.mockResolvedValue({ ok: true, asignaciones: 1, bloques: 1, peldanos: 0, total: 2 });
    const d = await deshacerEscribirEntreno(conPieza());
    expect(d.ok).toBe(true);
    expect(usosDeLaPieza).toHaveBeenCalledWith(expect.anything(), PIEZA, { exceptoBloque: 7 });
    expect(base.borradas).toEqual([]);
    expect(updateBlockWarmupCooldown).toHaveBeenCalledWith({ blockId: 7, default_warmup_session_id: ANTES });
  });

  it("si no se puede comprobar, tampoco se borra (lo prudente)", async () => {
    usosDeLaPieza.mockResolvedValue({ ok: false, error: "falló" });
    expect((await deshacerEscribirEntreno(conPieza())).ok).toBe(true);
    expect(base.borradas).toEqual([]);
  });

  it("si nadie más la usa, se borra como siempre", async () => {
    expect((await deshacerEscribirEntreno(conPieza())).ok).toBe(true);
    expect(base.borradas).toEqual([PIEZA]);
  });
});

describe("deshacer «Meter un entreno» — lo nuevo ya puesto en el plan", () => {
  it("se niega ANTES de tocar las piezas: nada a medias", async () => {
    peldanoNuevoEnUso.mockResolvedValue({ ok: false, error: "Está en el plan de tus atletas (2 sesiones): no lo deshago." });
    const d = await deshacerEscribirEntreno(conPieza());
    expect(d).toEqual({ ok: false, error: "Está en el plan de tus atletas (2 sesiones): no lo deshago." });
    expect(base.borradas).toEqual([]);
    expect(updateBlockWarmupCooldown).not.toHaveBeenCalled();
    expect(deshacerPeldanoCore).not.toHaveBeenCalled();
  });
});

describe("deshacer una sola vez (el id de «Últimos cambios»)", () => {
  it("guardar devuelve el id del cambio; el segundo «Deshacer» con ese id no vuelve a aplicar la foto", async () => {
    const r = await escribirEntreno({ ...N2, destino: "nuevo", texto: "10x500Z3", origen: "escrito" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.cambio_id).toBe(CAMBIO);
    expect((await deshacerEscribirEntreno(r.data.deshacer, r.data.cambio_id)).ok).toBe(true);
    expect(await deshacerEscribirEntreno(r.data.deshacer, r.data.cambio_id)).toEqual({ ok: false, error: "Ya estaba deshecho." });
    expect(deshacerPeldanoCore).toHaveBeenCalledTimes(1);
  });

  it("si el deshacer falla, la fila se suelta y se puede volver a intentar", async () => {
    deshacerPeldanoCore.mockResolvedValueOnce({ ok: false, error: "no se pudo" });
    const t = conPieza();
    expect(await deshacerEscribirEntreno(t, CAMBIO)).toEqual({ ok: false, error: "no se pudo" });
    expect(base.reclamados.has(CAMBIO)).toBe(false);
    expect((await deshacerEscribirEntreno(t, CAMBIO)).ok).toBe(true);
  });
});

describe("el lote: si uno falla y el rollback no puede con alguno, se DICE", () => {
  it("no dice «no ha quedado nada» cuando algo se ha quedado", async () => {
    escribirSemillaDelPlan
      .mockResolvedValueOnce({ ok: true, data: ESCRITO })
      .mockResolvedValueOnce({ ok: false, error: "Se rompió." });
    deshacerPeldanoCore.mockResolvedValueOnce({ ok: false, error: "no se pudo" });
    const r = await escribirVariosEntrenos([
      { ...N2, destino: "nuevo", texto: "10x500Z3", origen: "escrito" },
      { ...N2, destino: "nuevo", texto: "8x500Z3", origen: "escrito" },
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe("El 2.º no se ha guardado: Se rompió. No he podido quitar el 1.º (no se pudo): sigue guardado.");
  });

  it("si el rollback va bien, sigue diciendo que no ha quedado nada", async () => {
    escribirSemillaDelPlan
      .mockResolvedValueOnce({ ok: true, data: ESCRITO })
      .mockResolvedValueOnce({ ok: false, error: "Se rompió." });
    const r = await escribirVariosEntrenos([
      { ...N2, destino: "nuevo", texto: "10x500Z3", origen: "escrito" },
      { ...N2, destino: "nuevo", texto: "8x500Z3", origen: "escrito" },
    ]);
    expect(!r.ok && r.error).toBe("El 2.º no se ha guardado: Se rompió. No ha quedado nada del lote.");
  });
});

/* ── 21-dic, encargo (d): M14, M15, M16 y el orden del deshacer ───────────── */

describe("M14: el sitio de «Últimos cambios» es la celda sin el nivel", () => {
  it("guardar en N2 apunta la misma clave que «Bajar a otros niveles», y enseña el nivel", async () => {
    const { dondeEnLaBiblioteca } = await import("@/lib/library/ultimos-cambios");
    const r = await escribirEntreno({ ...N2, destino: "nuevo", texto: "10x500Z3", origen: "escrito" });
    expect(r.ok).toBe(true);
    const apuntado = base.apuntados[0]!;
    // La de «Bajar» (`generar-diez-niveles-actions.ts`) es `dondeEnLaBiblioteca(coord)` sin nivel.
    const deBajar = dondeEnLaBiblioteca({ discipline_code: "carrera", zone_code: "Z3", objective_code: "desarrollo_activar" });
    expect(apuntado.donde).toBe(deBajar);
    expect(apuntado.que).toMatch(/· N2 como #4$/);
  });
});

describe("Mj: deshacer va primero al peldaño y luego a las piezas", () => {
  it("el peldaño se devuelve ANTES de quitar la pieza", async () => {
    expect((await deshacerEscribirEntreno(conPieza())).ok).toBe(true);
    expect(base.orden).toEqual(["peldaño", `borrar ${PIEZA}`]);
  });

  it("si el peldaño no se deja (p. ej. otro guardado encima, M15), no se toca ninguna pieza", async () => {
    deshacerPeldanoCore.mockResolvedValueOnce({ ok: false, error: "Después de este guardado hay otro" });
    const d = await deshacerEscribirEntreno(conPieza(), CAMBIO);
    expect(d.ok).toBe(false);
    expect(base.borradas).toEqual([]);
    expect(updateBlockWarmupCooldown).not.toHaveBeenCalled();
    // y la fila se suelta: se puede reintentar.
    expect(base.reclamados.has(CAMBIO)).toBe(false);
  });

  it("si una pieza falla DESPUÉS, la casilla queda deshecha y se dice (no se calla ni se reintenta)", async () => {
    updateBlockWarmupCooldown.mockResolvedValue({ ok: false, error: "sin permiso" });
    const d = await deshacerEscribirEntreno(conPieza(), CAMBIO);
    expect(d.ok).toBe(true);
    expect(d.ok && d.data.aviso).toMatch(/La casilla ha vuelto a como estaba, pero: No he podido devolver calentamiento/);
    expect(base.reclamados.has(CAMBIO)).toBe(true);
  });
});

const SUAVE_1 = "60000000-0000-4000-8000-000000000001";
const SUAVE_2 = "60000000-0000-4000-8000-000000000002";
const SUAVE_VIEJO = "60000000-0000-4000-8000-000000000009";
const TRES = `3x100z6 C/1'45 R=200Z1 + 6x50Z6 C/1' R=150Z1 + 12X25Z6 C/30"`;
const NADO = { discipline_code: "natacion" as const, zone_code: "Z6", objective_code: "desarrollo_activar", level_n: 10 };

describe("M16: el suave entre bloques se guarda como PIEZA del peldaño", () => {
  beforeEach(() => {
    leerEnlacesDeSuaves.mockResolvedValue({ ok: true, disponible: true, enlaces: [] });
    let n = 0;
    saveWarmupsToLibrary.mockImplementation(async () => {
      n += 1;
      return { ok: true, data: { saved: [{ session_id: n === 1 ? SUAVE_1 : SUAVE_2, name: "x" }] } };
    });
    escribirSemillaDelPlan.mockResolvedValue({ ok: true, data: ESCRITO });
  });

  it("guardar: cada suave es una pieza `suave` reusada por firma, y se cuelga en su hueco", async () => {
    const r = await escribirEntreno({
      ...NADO,
      destino: "nuevo",
      texto: TRES,
      origen: "escrito",
      piezas: { suaves: [{ posicion: 1, texto: "200Z1" }, { posicion: 2, texto: "150Z1" }] },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(saveWarmupsToLibrary).toHaveBeenCalledTimes(2);
    expect(saveWarmupsToLibrary.mock.calls[0]![0]).toMatchObject({
      discipline_code: "natacion",
      kind: "suave",
      reusar_por_firma: true,
      proposals: [{ text: "200Z1", series: [{ text: "200Z1" }] }],
    });
    expect(saveWarmupsToLibrary.mock.calls[0]![0]).not.toHaveProperty("attach_to_block_id");
    expect(colgarSuaves).toHaveBeenCalledWith(expect.anything(), 70, [
      { posicion: 1, session_id: SUAVE_1 },
      { posicion: 2, session_id: SUAVE_2 },
    ]);
    expect(r.data.deshacer.suaves).toEqual({ antes: [], creadas: [{ session_id: SUAVE_1 }, { session_id: SUAVE_2 }] });
  });

  it("sin suaves en la petición (otras puertas) se sacan del texto con la misma regla", async () => {
    const r = await escribirEntreno({ ...NADO, destino: "nuevo", texto: TRES, origen: "escrito" });
    expect(r.ok).toBe(true);
    expect(saveWarmupsToLibrary.mock.calls.map((c) => (c[0] as { proposals: Array<{ text: string }> }).proposals[0]!.text)).toEqual([
      "200Z1",
      "150Z1",
    ]);
  });

  it("un suave que no está en el texto no se guarda", async () => {
    await escribirEntreno({ ...NADO, destino: "nuevo", texto: TRES, origen: "escrito", piezas: { suaves: [{ posicion: 1, texto: "999Z1" }] } });
    expect(saveWarmupsToLibrary).not.toHaveBeenCalled();
    expect(colgarSuaves).not.toHaveBeenCalled();
  });

  it("sin la tabla no se toca nada (ni piezas ni huecos)", async () => {
    leerEnlacesDeSuaves.mockResolvedValue({ ok: true, disponible: false });
    const r = await escribirEntreno({ ...NADO, destino: "nuevo", texto: TRES, origen: "escrito" });
    expect(r.ok && r.data.deshacer.suaves).toBeUndefined();
    expect(saveWarmupsToLibrary).not.toHaveBeenCalled();
  });

  it("si un suave no se guarda, el entreno sí y se dice", async () => {
    saveWarmupsToLibrary.mockResolvedValueOnce({ ok: false, error: "choca" });
    const r = await escribirEntreno({ ...NADO, destino: "nuevo", texto: TRES, origen: "escrito" });
    expect(r.ok).toBe(true);
    expect(r.ok && r.data.aviso).toMatch(/el suave «200Z1» no se ha guardado como pieza: choca/);
    expect(colgarSuaves).toHaveBeenCalledWith(expect.anything(), 70, [{ posicion: 2, session_id: SUAVE_1 }]);
  });
});

describe("M16: deshacer descuelga los suaves y borra la pieza solo si nadie más la usa", () => {
  const conSuaves = (antes: TokenDeshacer["escrito"]["antes"], extra: Partial<NonNullable<TokenDeshacer["suaves"]>> = {}): TokenDeshacer => ({
    zone_code: "Z6",
    escrito: { ...ESCRITO, antes },
    piezas: [],
    entero_antes: false,
    suaves: {
      antes: [{ posicion: 1, session_id: SUAVE_VIEJO }],
      creadas: [{ session_id: SUAVE_1 }, { session_id: SUAVE_2, reusada: true }],
      ...extra,
    },
  });
  const FOTO = { workout_id: 70, description: "8x100Z6", structure: null, structure_status: "unparsed", source: "coach_authored", execution_notes: null };

  it("el peldaño vuelve a sus huecos de antes; la creada que nadie usa se borra; la reusada, nunca", async () => {
    const d = await deshacerEscribirEntreno(conSuaves(FOTO));
    expect(d).toEqual({ ok: true, data: {} });
    expect(colgarSuaves).toHaveBeenCalledWith(expect.anything(), 70, [{ posicion: 1, session_id: SUAVE_VIEJO }]);
    expect(usosDeLaPieza).toHaveBeenCalledWith(expect.anything(), SUAVE_1);
    expect(base.borradas).toEqual([SUAVE_1]);
    expect(base.orden).toEqual(["peldaño", "colgar 70", `borrar ${SUAVE_1}`]);
  });

  it("si otro peldaño ya lleva la creada, solo se descuelga", async () => {
    usosDeLaPieza.mockResolvedValue({ ok: true, asignaciones: 0, bloques: 0, peldanos: 1, total: 1 });
    expect((await deshacerEscribirEntreno(conSuaves(FOTO))).ok).toBe(true);
    expect(base.borradas).toEqual([]);
  });

  it("un peldaño nuevo se borra con sus huecos (cascade): no se cuelga nada, y la pieza libre se borra", async () => {
    expect((await deshacerEscribirEntreno(conSuaves(null))).ok).toBe(true);
    expect(colgarSuaves).not.toHaveBeenCalled();
    expect(base.borradas).toEqual([SUAVE_1]);
  });

  it("si los huecos no se pueden devolver, no se borra ninguna pieza (sigue colgada) y se dice", async () => {
    colgarSuaves.mockResolvedValueOnce({ ok: false, error: "No se han podido colgar los suaves del peldaño." });
    const d = await deshacerEscribirEntreno(conSuaves(FOTO));
    expect(d.ok && d.data.aviso).toMatch(/No se han podido colgar los suaves del peldaño/);
    expect(base.borradas).toEqual([]);
  });
});
