/**
 * fetch-escaleras-incompleta.test.ts — el peor grado de la avería: cuando el
 * fallo de lectura no deja un hueco, sino que se convierte en una AFIRMACIÓN.
 *
 * `fetchEscalerasDeCeldas` lee los peldaños por lotes. Si un lote falla, sus
 * celdas desaparecen del mapa; la página del plan contaba esas celdas como
 * «sin escalera» y REESCRIBÍA con esa cuenta el aviso del motor «N sesiones de
 * carga usan bloques SIN escalera». Una lista vacía le deja la duda; un aviso
 * que afirma se la quita — y encima firmado por el motor.
 *
 * Se prueba el CONTRATO (`incompleta`), que es lo que el consumidor mira para
 * no recalcular nada. Ver `EscalerasResult` en fetch-escaleras.ts.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type FakeResult = {
  data?: unknown[] | null;
  error?: { code?: string; message?: string } | null;
};

/** Una respuesta por LOTE, en orden. */
const ref = vi.hoisted(() => ({ porLote: [] as FakeResult[], lote: 0 }));

function makeBuilder() {
  const builder: Record<string, unknown> = {
    select: () => builder,
    in: () => builder,
    order: () => builder,
    then(
      onFulfilled?: (v: FakeResult) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) {
      const r = ref.porLote[ref.lote] ?? { data: [], error: null };
      ref.lote += 1;
      return Promise.resolve(r).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: () => makeBuilder() })),
}));

const { fetchEscalerasDeCeldas } = await import("./fetch-escaleras");

function peldano(blockId: number, idx: number) {
  return {
    id: blockId * 100 + idx,
    block_id: blockId,
    variation_index: idx,
    hardness: 0.3,
    description: `peldaño ${idx}`,
    source: null,
    parent_workout_id: null,
  };
}

beforeEach(() => {
  ref.porLote = [];
  ref.lote = 0;
});

describe("fetchEscalerasDeCeldas — incompleta", () => {
  it("lectura limpia: incompleta:false y las escaleras están", async () => {
    ref.porLote = [{ data: [peldano(10, 1), peldano(10, 2)], error: null }];
    const r = await fetchEscalerasDeCeldas([10]);
    expect(r.incompleta).toBe(false);
    expect(r.escaleras.get(10)!.peldanos).toHaveLength(2);
  });

  it("sin celdas que pedir: incompleta:false (un vacío CONFIRMADO, no un fallo)", async () => {
    const r = await fetchEscalerasDeCeldas([]);
    expect(r.incompleta).toBe(false);
    expect(r.escaleras.size).toBe(0);
  });

  it("un lote caído: incompleta:true — sus celdas faltan y NO se puede afirmar que no tengan escalera", async () => {
    ref.porLote = [
      { data: null, error: { code: "57014", message: "statement timeout" } },
    ];
    const r = await fetchEscalerasDeCeldas([10, 20]);
    expect(r.incompleta).toBe(true);
    expect(r.escaleras.size).toBe(0);
  });

  it("UN lote de varios cae: incompleta:true aunque el mapa venga con datos — lo peligroso es justo este caso", async () => {
    // 41 celdas = 2 lotes (CELDAS_POR_LOTE = 40). El primero responde, el
    // segundo falla: el mapa NO está vacío, así que sin la marca el fallo
    // pasaría por «estas celdas no tienen escalera».
    const celdas = Array.from({ length: 41 }, (_, i) => i + 1);
    ref.porLote = [
      { data: [peldano(1, 1), peldano(1, 2)], error: null },
      { data: null, error: { code: "08006", message: "connection failure" } },
    ];
    const r = await fetchEscalerasDeCeldas(celdas);
    expect(r.incompleta).toBe(true);
    expect(r.escaleras.get(1)!.peldanos).toHaveLength(2);
  });

  it("el tope de PostgREST (1.000 filas) NO da error y cuenta igual de incompleto", async () => {
    // El primo silencioso: PostgREST devuelve mil filas tan contento. Sin
    // esto, una escalera cortada por la mitad se leería como la escalera
    // entera — «3 peldaños» donde hay 10.
    const mil = Array.from({ length: 1000 }, (_, i) => peldano(10, i + 1));
    ref.porLote = [{ data: mil, error: null }];
    const r = await fetchEscalerasDeCeldas([10]);
    expect(r.incompleta).toBe(true);
  });
});
