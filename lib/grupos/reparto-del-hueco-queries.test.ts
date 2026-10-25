/**
 * El índice ACOTADO del modal del hueco (`cargarIndiceDeLaCelda`) frente al
 * COMPLETO (`cargarIndiceDelCatalogo`, el de «Aplicar» y «Ver como»): sobre el
 * mismo catálogo de prueba, el recorte que lee `resolverHueco`
 * (`indiceDelHueco`) sale idéntico, y lo que le toca a cada atleta
 * (`repartoDelHueco`) también, en todos los niveles y peldaños. Incluye un
 * segundo bloque en un nivel (su numeración #11… depende de sus hermanos de
 * nivel), una alternativa colgada y una celda sin familia.
 */
import { describe, expect, it } from "vitest";

import { cargarIndiceDeLaCelda, cargarIndiceDelCatalogo } from "@/lib/periodization/duplicar-semanas";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";

import { indiceDelHueco, repartoDelHueco, type BorradorDelHueco, type DatosDeNiveles } from "./reparto-del-hueco";

type Fila = Record<string, unknown>;

interface Bloque {
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  family_id: string | null;
  bloque_n: number;
}

const FAM_A = "aaaaaaaa-0000-4000-8000-00000000000a";
const FAM_B = "bbbbbbbb-0000-4000-8000-00000000000b";

// Celda A (carrera·Z5·obj 1): familia A en N1..N3 (4 peldaños) y, en N2, un
// SEGUNDO bloque sin familia (2 peldaños). Celda B (carrera·Z2·obj 1): familia
// B en N1..N3. Celda C (bici·Z3·obj 2): sin familia.
const BLOQUES: Bloque[] = [
  ...[1, 2, 3].map((n) => ({ id: 10 + n, discipline_id: 3, zone_id: 5, objective_id: 1, level_id: 100 + n, family_id: FAM_A, bloque_n: 1 })),
  { id: 22, discipline_id: 3, zone_id: 5, objective_id: 1, level_id: 102, family_id: null, bloque_n: 2 },
  ...[1, 2, 3].map((n) => ({ id: 30 + n, discipline_id: 3, zone_id: 2, objective_id: 1, level_id: 100 + n, family_id: FAM_B, bloque_n: 1 })),
  { id: 41, discipline_id: 2, zone_id: 3, objective_id: 2, level_id: 102, family_id: null, bloque_n: 1 },
];

function workoutsDe(b: Bloque, primerId: number, peldanos: number): Fila[] {
  return Array.from({ length: peldanos }, (_, i) => ({ id: primerId + i, block_id: b.id, variation_index: i + 1 }));
}

const WORKOUTS: Fila[] = [
  ...BLOQUES.filter((b) => b.family_id === FAM_A).flatMap((b) => workoutsDe(b, b.id * 10, 4)),
  ...workoutsDe(BLOQUES.find((b) => b.id === 22)!, 220, 2),
  ...BLOQUES.filter((b) => b.family_id === FAM_B).flatMap((b) => workoutsDe(b, b.id * 10, 3)),
  ...workoutsDe(BLOQUES.find((b) => b.id === 41)!, 410, 2),
  // Alternativa colgada (sin índice): nunca entra.
  { id: 999, block_id: 12, variation_index: null },
].map((w) => {
  const b = BLOQUES.find((x) => x.id === w.block_id)!;
  return {
    ...w,
    source: "coach",
    hardness: 0.5,
    zone_amount: 600,
    measure_unit: "s",
    workout_blocks: {
      discipline_id: b.discipline_id,
      zone_id: b.zone_id,
      objective_id: b.objective_id,
      level_id: b.level_id,
      estimated_tss: 40,
      target_duration_seconds: 1800,
      family_id: b.family_id,
      hardness_span: 0.2,
      progression_semantics: null,
    },
  };
});

const ZONES: Fila[] = [
  { id: 2, code: "Z2" },
  { id: 3, code: "Z3" },
  { id: 5, code: "Z5" },
];

function valor(fila: Fila, columna: string): unknown {
  return columna.split(".").reduce<unknown>((v, k) => (v as Fila | null | undefined)?.[k], fila);
}

/** Un cliente de Supabase de mentira, con lo justo de PostgREST que usan los dos índices. */
function clienteFalso() {
  const tablas: Record<string, Fila[]> = {
    zones: ZONES,
    workouts: WORKOUTS,
    workout_blocks: BLOQUES as unknown as Fila[],
  };
  const consultas: string[] = [];
  return {
    consultas,
    from(tabla: string) {
      let filas = [...(tablas[tabla] ?? [])];
      let desde = 0;
      let hasta = Infinity;
      const q = {
        select(sel: string) {
          consultas.push(`${tabla}: ${sel}`);
          return q;
        },
        eq(c: string, v: unknown) {
          filas = filas.filter((f) => valor(f, c) === v);
          return q;
        },
        in(c: string, vs: unknown[]) {
          filas = filas.filter((f) => vs.includes(valor(f, c)));
          return q;
        },
        not(c: string, op: string, v: unknown) {
          if (op === "is" && v === null) filas = filas.filter((f) => valor(f, c) != null);
          return q;
        },
        order(c: string) {
          filas.sort((a, b) => Number(valor(a, c)) - Number(valor(b, c)));
          return q;
        },
        range(a: number, b: number) {
          desde = a;
          hasta = b;
          return q;
        },
        maybeSingle() {
          return Promise.resolve({ data: filas[0] ?? null, error: null });
        },
        then(ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
          return Promise.resolve({ data: filas.slice(desde, hasta + 1), error: null }).then(ok, ko);
        },
      };
      return q;
    },
  };
}

const NIVELES: Array<[number, number]> = [
  [1, 101],
  [2, 102],
  [3, 103],
];

function datos(indice: CatalogBlockRow[]): DatosDeNiveles {
  return {
    indice,
    niveles: NIVELES,
    fichas: Object.fromEntries(indice.map((r) => [r.workoutId, { titulo: `entreno ${r.workoutId}`, duracionS: null, metros: null }])),
    miembros: [
      { athleteId: "a1", nombre: "Ana", niveles: { carrera: 1, ciclismo: 2 } },
      { athleteId: "a2", nombre: "Bea", niveles: { carrera: 2 } },
      { athleteId: "a3", nombre: "Carla", niveles: { carrera: 3, ciclismo: 3 } },
      { athleteId: "a4", nombre: "Dani", niveles: {} },
    ],
  };
}

function borrador(w: CatalogBlockRow, peldano: number | null, fijado: boolean): BorradorDelHueco {
  return {
    fecha: "2026-11-02",
    hora: null,
    titulo: null,
    disciplina: w.disciplineId === 3 ? "carrera" : "ciclismo",
    zona: w.zoneCode,
    workoutId: w.workoutId,
    familyId: w.familyId ?? null,
    peldano,
    nivelRef: w.levelId - 100,
    fijado,
    duracionPedidaS: null,
    distanciaPedidaM: null,
    notas: null,
    carreraId: null,
  };
}

describe("el índice acotado del modal del hueco = el completo", () => {
  it("cada celda acotada son exactamente sus filas del completo (con el segundo bloque numerado igual)", async () => {
    const sb = clienteFalso();
    const completo = await cargarIndiceDelCatalogo(sb);
    expect(completo.some((r) => r.workoutId === 999)).toBe(false);
    // El segundo bloque de N2 sigue la numeración del nivel: #11, #12.
    expect(completo.filter((r) => r.blockId === 22).map((r) => r.variationIndex)).toEqual([11, 12]);
    for (const w of completo) {
      const celda = await cargarIndiceDeLaCelda(sb, w.workoutId);
      const suCelda = completo.filter(
        (r) => r.disciplineId === w.disciplineId && r.zoneId === w.zoneId && r.objectiveId === w.objectiveId,
      );
      expect(celda).toEqual(suCelda);
      expect(indiceDelHueco(celda, w.workoutId)).toEqual(indiceDelHueco(completo, w.workoutId));
    }
  });

  it("lo que le toca a cada atleta sale igual con el acotado y con el completo, en todos los peldaños", async () => {
    const sb = clienteFalso();
    const completo = await cargarIndiceDelCatalogo(sb);
    let comparados = 0;
    for (const w of completo) {
      const acotado = indiceDelHueco(await cargarIndiceDeLaCelda(sb, w.workoutId), w.workoutId);
      const deTodo = indiceDelHueco(completo, w.workoutId);
      for (const peldano of [null, 1, 2, 3, 4, 7]) {
        for (const fijado of [false, true]) {
          const b = borrador(w, peldano, fijado);
          expect(repartoDelHueco(b, datos(acotado))).toEqual(repartoDelHueco(b, datos(deTodo)));
          comparados += 1;
        }
      }
    }
    expect(comparados).toBeGreaterThan(100);
    // Y se reparte de verdad: Carla (N3) recibe el peldaño 2 de su nivel.
    const ref = completo.find((r) => r.workoutId === 111)!;
    const filas = repartoDelHueco(borrador(ref, 2, false), datos(indiceDelHueco(completo, 111)));
    expect(filas.find((f) => f.athleteId === "a3")?.workoutId).toBe(131);
  });

  it("no lee el catálogo entero: filtra los workouts por la celda del entreno", async () => {
    const sb = clienteFalso();
    const celda = await cargarIndiceDeLaCelda(sb, 121);
    expect(celda.every((r) => r.disciplineId === 3 && r.zoneId === 5 && r.objectiveId === 1)).toBe(true);
    expect(sb.consultas.some((c) => c.includes("workout_blocks!inner("))).toBe(true);
    expect(await cargarIndiceDeLaCelda(sb, 123456)).toEqual([]);
  });
});
