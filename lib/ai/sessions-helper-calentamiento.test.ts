/**
 * sessions-helper-calentamiento.test.ts — QUÉ CALENTAMIENTO ENTRA EN LA SESIÓN.
 *
 * El bug que cierra: `pickTemplateForSegment` filtraba
 * `piece_kind = 'preparation'` a secas, así que las 51 piezas marcadas
 * `warmup` —sus calentamientos del histórico recompuestos ENTEROS, con mediana
 * 3 series y 1.600 m— NUNCA entraban en el sorteo. Lo que sí entraba eran las
 * 34 piezas planas, TODAS de una sola serie. De ahí su "no es nada complejo".
 *
 * Fichero aparte del `sessions-helper.test.ts` que ya existe porque aquel fake
 * solo cubre la ruta brick (nunca llega a consultar plantillas) y ampliarlo
 * mezclaría dos escenarios sin relación.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Fake Supabase — el mínimo para la consulta de plantillas                     */
/* -------------------------------------------------------------------------- */

interface PiezaFake {
  id: string;
  piece_kind: string;
  discipline_id: number;
  size_band: string | null;
  historical_uses: number | null;
  total_duration_estimate_s: number | null;
  level_min: number | null;
  level_max: number | null;
  /** Sus series, en orden. */
  series: string[];
}

interface Fixture {
  piezas: PiezaFake[];
  segmentInserts: Array<Record<string, unknown>>;
}

let fx: Fixture;

/** Su catálogo real, en miniatura: piezas PLANAS + piezas COMPUESTAS suyas. */
function catalogo(): PiezaFake[] {
  return [
    {
      id: "plana-prep",
      piece_kind: "preparation",
      discipline_id: 1,
      size_band: "medio",
      historical_uses: 9,
      total_duration_estimate_s: null,
      level_min: 1,
      level_max: 10,
      series: ['8x100/15" Z1'],
    },
    {
      id: "plana-act",
      piece_kind: "activation",
      discipline_id: 1,
      size_band: null,
      historical_uses: 5,
      total_duration_estimate_s: null,
      level_min: null,
      level_max: null,
      series: ['6x25/5" prog 1-3'],
    },
    {
      id: "plana-cool",
      piece_kind: "cooldown",
      discipline_id: 1,
      size_band: null,
      historical_uses: 4,
      total_duration_estimate_s: null,
      level_min: null,
      level_max: null,
      series: ["200 Z1"],
    },
    {
      // La suya ENTERA: tres series encadenadas, 1.800 m.
      id: "compuesta-1800",
      piece_kind: "warmup",
      discipline_id: 1,
      size_band: "medio",
      historical_uses: 3,
      total_duration_estimate_s: null,
      level_min: null,
      level_max: null,
      series: ['8x150/10" Z1', '3X 6x25/10" PN tabla', '6x25/5" prog 1-3'],
    },
    {
      // Misma clase de pieza pero de OTRA banda: no debe ganar en "medio".
      id: "compuesta-otra-banda",
      piece_kind: "warmup",
      discipline_id: 1,
      size_band: "corto",
      historical_uses: 99,
      total_duration_estimate_s: null,
      level_min: null,
      level_max: null,
      series: ['4x100/15" Z1', '400/20"AL 25PN ESP - 75 Z1'],
    },
  ];
}

function makeSupabase() {
  return {
    from(table: string) {
      if (table === "disciplines") {
        let code = "";
        const q = {
          select: () => q,
          eq: (_c: string, v: string) => {
            code = v;
            return q;
          },
          maybeSingle: async () => ({
            data: code === "natacion" ? { id: 1 } : null,
            error: null,
          }),
        };
        return q;
      }
      if (table === "workouts") {
        const q = {
          select: () => q,
          eq: () => q,
          maybeSingle: async () => ({
            data: {
              id: 500,
              description: "10x100 Z4",
              hardness: 6,
              workout_blocks: {
                target_duration_seconds: 3600,
                target_volume_meters: 3000,
              },
            },
            error: null,
          }),
        };
        return q;
      }
      if (table === "workout_sessions") {
        let kinds: string[] = [];
        let insertando = false;
        const q = {
          select: () => q,
          is: () => q,
          eq: (col: string, val: unknown) => {
            // `.eq("piece_kind", x)` sería el filtro VIEJO de un solo cubo.
            if (col === "piece_kind") kinds = [String(val)];
            return q;
          },
          in: (col: string, vals: string[]) => {
            if (col === "piece_kind") kinds = vals;
            return q;
          },
          insert: (values: Record<string, unknown>) => {
            insertando = true;
            void values;
            return q;
          },
          single: async () => ({ data: { id: "sess-1" }, error: null }),
          then: undefined,
        } as unknown as Record<string, unknown> & {
          then: (r: (v: unknown) => void) => void;
        };
        // La consulta se resuelve al await-earla (PostgREST es un thenable).
        q.then = (resolve: (v: unknown) => void) => {
          if (insertando) return resolve({ data: { id: "sess-1" }, error: null });
          resolve({
            data: fx.piezas.filter((p) => kinds.includes(p.piece_kind)),
            error: null,
          });
        };
        return q;
      }
      if (table === "session_segments") {
        const q = {
          select: () => q,
          in: (_c: string, ids: string[]) => {
            void ids;
            return q;
          },
          insert: async (values: Record<string, unknown>[]) => {
            fx.segmentInserts.push(...values);
            return { error: null };
          },
          then: (resolve: (v: unknown) => void) => {
            const filas = fx.piezas.flatMap((p) =>
              p.series.map((texto, i) => ({
                session_id: p.id,
                position: i + 1,
                segment_kind: "warmup",
                custom_description: texto,
                duration_seconds: null,
                volume_meters: null,
                swim_role: null,
              })),
            );
            resolve({ data: filas, error: null });
          },
        };
        return q;
      }
      throw new Error(`tabla no fake: ${table}`);
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase()),
}));

import { createSessionFromMain } from "./sessions-helper";

beforeEach(() => {
  fx = { piezas: catalogo(), segmentInserts: [] };
});

/** Los textos de calentamiento que acabaron EN LA SESIÓN, en orden. */
async function calentamientoDeLaSesion(): Promise<string[]> {
  await createSessionFromMain({
    userId: "u1",
    disciplineCode: "natacion",
    mainWorkoutId: 500,
    durationTargetMinutes: 60,
    levelN: 5,
  });
  return fx.segmentInserts
    .filter((s) => s.segment_kind === "warmup")
    .map((s) => String(s.custom_description ?? ""));
}

describe("el calentamiento que entra en la sesión sale de SUS piezas enteras", () => {
  it("elige la pieza COMPUESTA, no la plana de una serie", async () => {
    const textos = await calentamientoDeLaSesion();
    // Las tres series de su pieza de 1.800 m, en orden.
    expect(textos).toEqual([
      '8x150/10" Z1',
      '3X 6x25/10" PN tabla',
      '6x25/5" prog 1-3',
    ]);
    // Y NO la plana: ese era exactamente el bug.
    expect(textos).not.toContain('8x100/15" Z1');
  });

  it("el calentamiento llega con VARIAS series, no con una", async () => {
    expect((await calentamientoDeLaSesion()).length).toBeGreaterThanOrEqual(2);
  });

  it("respeta la banda de tamaño: no se cuela la compuesta de otra banda", async () => {
    // La de banda "corto" tiene 99 usos (33x más). Si ganase, la banda no
    // estaría filtrando y el desempate por frecuencia se habría comido el eje
    // que SÍ sostienen los datos.
    const textos = await calentamientoDeLaSesion();
    expect(textos).not.toContain('400/20"AL 25PN ESP - 75 Z1');
  });

  it("NO le pega una activación encima: la suya ya la trae dentro", async () => {
    const textos = await calentamientoDeLaSesion();
    // "6x25/5\" prog 1-3" aparece UNA sola vez: es la última serie de su pieza
    // compuesta, no una activación suelta añadida por fuera (que la duplicaría).
    expect(textos.filter((t) => t === '6x25/5" prog 1-3')).toHaveLength(1);
  });

  it("si no hay ninguna compuesta, sigue funcionando con la plana (respaldo)", async () => {
    fx.piezas = fx.piezas.filter((p) => p.piece_kind !== "warmup");
    const textos = await calentamientoDeLaSesion();
    // Vuelve la plana Y su activación suelta: sin pieza entera, los dos actos
    // se montan por separado, que es el comportamiento de siempre.
    expect(textos).toContain('8x100/15" Z1');
    expect(textos).toContain('6x25/5" prog 1-3');
  });
});
