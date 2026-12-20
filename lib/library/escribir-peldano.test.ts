/**
 * ESCRIBIR UN PELDAÑO EXACTO — `escribirPeldanoCore` y su deshacer.
 *
 * Es el arreglo del fallo que encontró el mapa de puertas del 2026-10-14:
 * tocar una casilla de la rejilla y guardar escribía SIEMPRE el peldaño 1 del
 * nivel (y además bajaba en silencio a los demás). Aquí se prueba contra una
 * base en memoria que:
 *   · escribe el índice pedido y ningún otro;
 *   · «nuevo» va al final de la espina, sin pisar nada;
 *   · la cabecera del bloque solo cambia si se escribe el peldaño 1;
 *   · deshacer deja las filas EXACTAMENTE como estaban (y borra el bloque si
 *     lo creó la escritura).
 */

import { describe, expect, it } from "vitest";

import {
  HAY_OTRO_GUARDADO_ENCIMA,
  SIN_PERMISO_NIVEL_COMPARTIDO,
  deshacerPeldanoCore,
  escribirPeldanoCore,
  setLadderCore,
  upsertCellCore,
  upsertCellsBatchCore,
} from "@/lib/library/catalog-cell-core";

type Fila = Record<string, unknown>;

/** Una base mínima en memoria con la parte de PostgREST que usa el núcleo. */
/**
 * La RLS de `workout_blocks` en UPDATE, como la de producción (pg_policies del
 * 16-oct): solo el dueño; y, con la migración 20261016120000, también los sin
 * dueño. Un UPDATE que la RLS no deja pasar cambia CERO filas y PostgREST
 * contesta 200: es justo lo que el doble de antes no hacía.
 */
interface RlsDeBloques {
  usuario: string;
  sinDuenoEditable: boolean;
}

function baseEnMemoria(
  inicial: { workout_blocks: Fila[]; workouts: Fila[]; workout_assignments?: Fila[]; group_plan_slots?: Fila[] },
  rls?: RlsDeBloques,
) {
  const tablas: Record<string, Fila[]> = {
    workout_blocks: inicial.workout_blocks.map((f) => ({ ...f })),
    workouts: inicial.workouts.map((f) => ({ ...f })),
    // Lo que mira «¿está en uso?» antes de que deshacer borre (`peldanosEnUso`).
    workout_assignments: (inicial.workout_assignments ?? []).map((f) => ({ ...f })),
    group_plan_slots: (inicial.group_plan_slots ?? []).map((f) => ({ ...f })),
  };
  let siguienteId = 1000;

  function from(tabla: string) {
    if (["disciplines", "zones", "objectives", "athlete_levels"].includes(tabla)) {
      // Las listas que lee el lote (`resolveIdMaps`): una sola coordenada, id 1.
      const lista: Record<string, Fila[]> = {
        disciplines: [{ id: 1, code: "natacion" }],
        zones: [{ id: 1, code: "Z4" }],
        objectives: [{ id: 1, code: "desarrollo_habilidad" }],
        athlete_levels: [{ id: 1, n: 5 }],
      };
      const c = {
        select: () => c,
        eq: () => c,
        single: () => Promise.resolve({ data: { id: 1 }, error: null }),
        maybeSingle: () => Promise.resolve({ data: { id: 1 }, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: lista[tabla], error: null }).then(ok),
      };
      return c;
    }
    const filas = tablas[tabla]!;
    type Filtro = (f: Fila) => boolean;
    function consulta(op: { tipo: "select" | "update" | "delete"; payload?: Fila; head?: boolean }) {
      const filtros: Filtro[] = [];
      let orden: { col: string; asc: boolean } | null = null;
      let limite: number | null = null;
      const aplicar = () => {
        let r = filas.filter((f) => filtros.every((fn) => fn(f)));
        if (orden) {
          const { col, asc } = orden;
          r = [...r].sort((a, b) => ((a[col] as number) - (b[col] as number)) * (asc ? 1 : -1));
        }
        if (limite !== null) r = r.slice(0, limite);
        return r;
      };
      const ejecutar = () => {
        let r = aplicar();
        if (op.tipo === "update" && tabla === "workout_blocks" && rls) {
          r = r.filter(
            (f) => f.owner_user_id === rls.usuario || (f.owner_user_id === null && rls.sinDuenoEditable),
          );
        }
        if (op.tipo === "update") for (const f of r) Object.assign(f, op.payload);
        if (op.tipo === "delete") for (const f of r) filas.splice(filas.indexOf(f), 1);
        return r;
      };
      const c = {
        select: () => c,
        eq: (col: string, v: unknown) => (filtros.push((f) => f[col] === v), c),
        in: (col: string, vs: unknown[]) => (filtros.push((f) => vs.includes(f[col])), c),
        is: (col: string, v: unknown) => (filtros.push((f) => (f[col] ?? null) === v), c),
        not: (col: string) => (filtros.push((f) => f[col] !== null && f[col] !== undefined), c),
        order: (col: string, o?: { ascending?: boolean }) => ((orden = { col, asc: o?.ascending !== false }), c),
        limit: (n: number) => ((limite = n), c),
        maybeSingle: () => Promise.resolve({ data: ejecutar()[0] ?? null, error: null }),
        single: () => Promise.resolve({ data: ejecutar()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => {
          const r = ejecutar();
          return Promise.resolve(op.head ? { count: r.length, error: null } : { data: r, error: null }).then(ok);
        },
      };
      return c;
    }
    return {
      select: (_cols?: string, o?: { head?: boolean }) => consulta({ tipo: "select", head: o?.head }),
      update: (payload: Fila) => consulta({ tipo: "update", payload }),
      delete: () => consulta({ tipo: "delete" }),
      insert: (payload: Fila) => {
        const fila = { id: siguienteId++, ...payload };
        filas.push(fila);
        const r = { data: [fila], error: null };
        return { select: () => Promise.resolve(r), then: (ok: (v: unknown) => unknown) => Promise.resolve(r).then(ok) };
      },
      upsert: (payload: Fila) => {
        let fila = filas.find((f) => f.level_id === payload.level_id && f.zone_id === payload.zone_id);
        if (fila) Object.assign(fila, payload);
        else {
          fila = { id: siguienteId++, ...payload };
          filas.push(fila);
        }
        const f = fila;
        return { select: () => ({ single: () => Promise.resolve({ data: f, error: null }) }) };
      },
    };
  }
  return { client: { from } as unknown as Parameters<typeof escribirPeldanoCore>[0], tablas };
}

const COORD = { discipline_code: "natacion" as const, zone_code: "Z4", objective_code: "desarrollo_habilidad", level_n: 5 };

const CABECERA = { structure: { version: 1, steps: [] }, target_duration_seconds: null, target_volume_meters: 800 };

function conTresPeldanos(rls?: RlsDeBloques) {
  return baseEnMemoria({
    workout_blocks: [
      { id: 50, discipline_id: 1, zone_id: 1, objective_id: 1, level_id: 1, ...CABECERA, zones: { code: "Z4" } },
    ],
    workouts: [1, 2, 3].map((i) => ({
      id: 600 + i,
      block_id: 50,
      variation_index: i,
      description: `${i * 4}x100Z4`,
      structure: null,
      structure_status: "unparsed",
      source: "coach_imported",
      execution_notes: null,
    })),
  }, rls);
}

describe("escribirPeldanoCore", () => {
  it("escribe EL peldaño pedido (el 3) y deja el 1 y la cabecera como estaban", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await escribirPeldanoCore(client, "u", COORD, 3, '9x100Z4 r=15"', "coach_authored");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.variation_index).toBe(3);
    expect(r.data.antes?.description).toBe("12x100Z4");
    expect(r.data.cabecera_antes).toBeNull();
    const porIndice = new Map(tablas.workouts!.map((w) => [w.variation_index, w]));
    expect(porIndice.get(3)!.description).toBe('9x100Z4 r=15"');
    expect(porIndice.get(3)!.source).toBe("coach_authored");
    expect(porIndice.get(1)!.description).toBe("4x100Z4");
    expect(tablas.workout_blocks![0]!.target_volume_meters).toBe(800);
  });

  it("«nuevo» va al final de la espina sin pisar nada", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await escribirPeldanoCore(client, "u", COORD, "nuevo", "10x100Z4", "coach_authored");
    expect(r.ok && r.data.variation_index).toBe(4);
    expect(tablas.workouts).toHaveLength(4);
    expect(tablas.workouts!.filter((w) => w.variation_index !== 4).map((w) => w.description)).toEqual([
      "4x100Z4",
      "8x100Z4",
      "12x100Z4",
    ]);
  });

  it("deshacer devuelve el peldaño a como estaba", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await escribirPeldanoCore(client, "u", COORD, 3, "9x100Z4", "coach_authored");
    if (!r.ok) throw new Error(r.error);
    const d = await deshacerPeldanoCore(client, r.data, "Z4");
    expect(d.ok).toBe(true);
    const tres = tablas.workouts!.find((w) => w.variation_index === 3)!;
    expect(tres.description).toBe("12x100Z4");
    expect(tres.source).toBe("coach_imported");
  });

  it("M15: deshacer en desorden se niega y no resucita nada; en orden, deshace los dos", async () => {
    const { client, tablas } = conTresPeldanos();
    const espera = () => new Promise((r) => setTimeout(r, 5));
    const tres = () => tablas.workouts!.find((w) => w.variation_index === 3)!;
    const a = await escribirPeldanoCore(client, "u", COORD, 3, "9x100Z4", "coach_authored");
    if (!a.ok) throw new Error(a.error);
    await espera();
    const b = await escribirPeldanoCore(client, "u", COORD, 3, "11x100Z4", "coach_authored");
    if (!b.ok) throw new Error(b.error);
    expect(a.data.escrito_en).toBeTruthy();
    expect(b.data.escrito_en).not.toBe(a.data.escrito_en);

    // A tiene a B encima: se niega SIN tocar la casilla.
    expect(await deshacerPeldanoCore(client, a.data, "Z4")).toEqual({ ok: false, error: HAY_OTRO_GUARDADO_ENCIMA });
    expect(tres().description).toBe("11x100Z4");

    // B primero: vuelve A, con su marca; y entonces A sí se deshace.
    expect((await deshacerPeldanoCore(client, b.data, "Z4")).ok).toBe(true);
    expect(tres().description).toBe("9x100Z4");
    expect((await deshacerPeldanoCore(client, a.data, "Z4")).ok).toBe(true);
    expect(tres().description).toBe("12x100Z4");
    // Y deshacer B otra vez ya no resucita nada: B no es lo que hay.
    expect(await deshacerPeldanoCore(client, b.data, "Z4")).toEqual({ ok: false, error: HAY_OTRO_GUARDADO_ENCIMA });
    expect(tres().description).toBe("12x100Z4");
  });

  it("M15: un peldaño NUEVO con otro guardado encima no se borra al deshacerlo", async () => {
    const { client, tablas } = conTresPeldanos();
    const a = await escribirPeldanoCore(client, "u", COORD, "nuevo", "10x100Z4", "coach_authored");
    if (!a.ok) throw new Error(a.error);
    await new Promise((r) => setTimeout(r, 5));
    const b = await escribirPeldanoCore(client, "u", COORD, 4, "11x100Z4", "coach_authored");
    if (!b.ok) throw new Error(b.error);
    expect(await deshacerPeldanoCore(client, a.data, "Z4")).toEqual({ ok: false, error: HAY_OTRO_GUARDADO_ENCIMA });
    expect(tablas.workouts!.find((w) => w.variation_index === 4)!.description).toBe("11x100Z4");
  });

  it("un aviso de antes del 21-dic (sin marca) se deshace como siempre", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await escribirPeldanoCore(client, "u", COORD, 3, "9x100Z4", "coach_authored");
    if (!r.ok) throw new Error(r.error);
    const { escrito_en: _sinMarca, ...viejo } = r.data;
    expect((await deshacerPeldanoCore(client, viejo, "Z4")).ok).toBe(true);
    expect(tablas.workouts!.find((w) => w.variation_index === 3)!.description).toBe("12x100Z4");
  });

  it("deshacer un peldaño nuevo lo borra; si el bloque lo creó la escritura, también el bloque", async () => {
    const { client, tablas } = baseEnMemoria({ workout_blocks: [], workouts: [] });
    const r = await escribirPeldanoCore(client, "u", COORD, "nuevo", "10x100Z4", "coach_authored");
    if (!r.ok) throw new Error(r.error);
    expect(r.data.bloque_creado).toBe(true);
    expect(r.data.variation_index).toBe(1);
    expect(tablas.workout_blocks).toHaveLength(1);
    const d = await deshacerPeldanoCore(client, r.data, "Z4");
    expect(d.ok).toBe(true);
    expect(tablas.workouts).toHaveLength(0);
    expect(tablas.workout_blocks).toHaveLength(0);
  });

  it("deshacer un peldaño nuevo que YA está en el plan de un atleta o de un grupo se niega y no borra nada", async () => {
    const { client, tablas } = baseEnMemoria({ workout_blocks: [], workouts: [] });
    const r = await escribirPeldanoCore(client, "u", COORD, "nuevo", "10x100Z4", "coach_authored");
    if (!r.ok) throw new Error(r.error);
    // Días después: lo han puesto a dos atletas y en un hueco de grupo (ON DELETE SET NULL los vaciaría).
    tablas.workout_assignments!.push({ id: "a1", workout_id: r.data.workout_id }, { id: "a2", workout_id: r.data.workout_id });
    tablas.group_plan_slots!.push({ id: "g1", workout_id: r.data.workout_id, borrado_en: null });
    const d = await deshacerPeldanoCore(client, r.data, "Z4");
    expect(d).toEqual({ ok: false, error: "Está en el plan de tus atletas (3 sesiones): no lo deshago." });
    expect(tablas.workouts).toHaveLength(1);
    expect(tablas.workout_blocks).toHaveLength(1);
  });

  it("un hueco de grupo BORRADO no cuenta como uso: deshacer borra", async () => {
    const { client, tablas } = baseEnMemoria({ workout_blocks: [], workouts: [] });
    const r = await escribirPeldanoCore(client, "u", COORD, "nuevo", "10x100Z4", "coach_authored");
    if (!r.ok) throw new Error(r.error);
    tablas.group_plan_slots!.push({ id: "g1", workout_id: r.data.workout_id, borrado_en: "2026-12-19T10:00:00Z" });
    expect((await deshacerPeldanoCore(client, r.data, "Z4")).ok).toBe(true);
    expect(tablas.workouts).toHaveLength(0);
  });

  it("escribir el peldaño 1 de SU bloque no le cambia el dueño ni el nombre", async () => {
    const { client, tablas } = conTresPeldanos({ usuario: "u", sinDuenoEditable: false });
    Object.assign(tablas.workout_blocks![0]!, { owner_user_id: "u", name: "Su nombre" });
    const r = await escribirPeldanoCore(client, "u", COORD, 1, "20x100Z4", "coach_authored");
    expect(r.ok).toBe(true);
    expect(tablas.workout_blocks![0]).toMatchObject({ owner_user_id: "u", name: "Su nombre", target_volume_meters: 2000 });
  });

  it("un nivel SIN dueño sin su migración: la RLS cambia 0 filas y se DICE, sin escribir el peldaño", async () => {
    const { client, tablas } = conTresPeldanos({ usuario: "u", sinDuenoEditable: false });
    Object.assign(tablas.workout_blocks![0]!, { owner_user_id: null });
    const r = await escribirPeldanoCore(client, "u", COORD, 1, "20x100Z4", "coach_authored");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toBe(SIN_PERMISO_NIVEL_COMPARTIDO);
    expect(tablas.workouts!.find((w) => w.variation_index === 1)!.description).toBe("4x100Z4");
    expect(tablas.workout_blocks![0]!.target_volume_meters).toBe(800);
  });

  it("con la migración aplicada, escribe su cabecera y el nivel SIGUE sin dueño", async () => {
    const { client, tablas } = conTresPeldanos({ usuario: "u", sinDuenoEditable: true });
    Object.assign(tablas.workout_blocks![0]!, { owner_user_id: null });
    const r = await escribirPeldanoCore(client, "u", COORD, 1, "20x100Z4", "coach_authored");
    expect(r.ok).toBe(true);
    expect(tablas.workout_blocks![0]).toMatchObject({ owner_user_id: null, target_volume_meters: 2000 });
  });

  it("el nivel de OTRO entrenador: se niega y lo dice (antes daba por bueno un UPDATE de 0 filas)", async () => {
    const { client, tablas } = conTresPeldanos({ usuario: "u", sinDuenoEditable: true });
    Object.assign(tablas.workout_blocks![0]!, { owner_user_id: "otro" });
    const r = await escribirPeldanoCore(client, "u", COORD, 1, "20x100Z4", "coach_authored");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/otro entrenador/);
    expect(tablas.workouts!.find((w) => w.variation_index === 1)!.description).toBe("4x100Z4");
  });

  it("deshacer la cabecera de un nivel sin dueño sin la migración no se da por hecho", async () => {
    const { client, tablas } = conTresPeldanos({ usuario: "u", sinDuenoEditable: true });
    Object.assign(tablas.workout_blocks![0]!, { owner_user_id: null });
    const r = await escribirPeldanoCore(client, "u", COORD, 1, "20x100Z4", "coach_authored");
    if (!r.ok) throw new Error(r.error);
    // La migración «desaparece» antes de deshacer: la cabecera ya no se puede devolver.
    const sinPolitica = baseEnMemoria({ workout_blocks: tablas.workout_blocks!, workouts: tablas.workouts! }, { usuario: "u", sinDuenoEditable: false });
    const d = await deshacerPeldanoCore(sinPolitica.client, r.data, "Z4");
    expect(d.ok).toBe(false);
    expect(!d.ok && d.error).toBe(SIN_PERMISO_NIVEL_COMPARTIDO);
  });

  it("un bloque que NACE con la escritura es de quien escribe", async () => {
    const { client, tablas } = baseEnMemoria({ workout_blocks: [], workouts: [] });
    const r = await escribirPeldanoCore(client, "u", COORD, "nuevo", "10x100Z4", "coach_authored");
    expect(r.ok && r.data.bloque_creado).toBe(true);
    expect(tablas.workout_blocks![0]).toMatchObject({ owner_user_id: "u", name: "Z4 · desarrollo_habilidad · N5" });
  });

  it("escribir el peldaño 1 sí toca la cabecera, y deshacer la restaura", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await escribirPeldanoCore(client, "u", COORD, 1, "20x100Z4", "coach_authored");
    if (!r.ok) throw new Error(r.error);
    expect(r.data.cabecera_antes?.target_volume_meters).toBe(800);
    expect(tablas.workout_blocks![0]!.target_volume_meters).toBe(2000);
    await deshacerPeldanoCore(client, r.data, "Z4");
    expect(tablas.workout_blocks![0]!.target_volume_meters).toBe(800);
  });

  it("sin duplicados: un texto que ya es otro peldaño del nivel no entra otra vez (su decisión del 15-oct)", async () => {
    const { client, tablas } = conTresPeldanos();
    // «8 x100Z4» es el #2 normalizado (espacios y mayúsculas no hacen otro entreno).
    const r = await escribirPeldanoCore(client, "u", COORD, "nuevo", "8 x100z4", "coach_approved");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.duplicado).toEqual({ workout_id: 602, variation_index: 2 });
    expect(r.error).toContain("#2");
    expect(tablas.workouts).toHaveLength(3);
  });

  it("sustituir el #3 con el texto del #2 tampoco: serían dos iguales", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await escribirPeldanoCore(client, "u", COORD, 3, "8x100Z4", "coach_approved");
    expect(r.ok).toBe(false);
    expect(tablas.workouts!.find((w) => w.variation_index === 3)!.description).toBe("12x100Z4");
  });

  it("reescribir el MISMO peldaño con su texto sí vale (aprobarlo en su sitio)", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await escribirPeldanoCore(client, "u", COORD, 2, "8x100Z4", "coach_approved");
    expect(r.ok).toBe(true);
    expect(tablas.workouts!.find((w) => w.variation_index === 2)!.source).toBe("coach_approved");
  });

  it("la firma es EXACTA: otra salida u otro descanso no es duplicado", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await escribirPeldanoCore(client, "u", COORD, "nuevo", '8x100Z4 r=20"', "coach_authored");
    expect(r.ok).toBe(true);
    expect(tablas.workouts).toHaveLength(4);
  });

  it("no cabe un undécimo peldaño: lo dice y no escribe", async () => {
    const { client, tablas } = baseEnMemoria({
      workout_blocks: [{ id: 50, discipline_id: 1, zone_id: 1, objective_id: 1, level_id: 1, ...CABECERA }],
      workouts: Array.from({ length: 10 }, (_, i) => ({ id: 700 + i, block_id: 50, variation_index: i + 1, description: "1x100Z4" })),
    });
    const r = await escribirPeldanoCore(client, "u", COORD, "nuevo", "2x100Z4", "coach_authored");
    expect(r.ok).toBe(false);
    expect(tablas.workouts).toHaveLength(10);
  });
});

/* -------------------------------------------------------------------------- */
/* La MISMA comprobación de duplicado en todas las puertas                     */
/* -------------------------------------------------------------------------- */

describe("sin duplicados — todas las puertas, la misma firma (firmaExacta)", () => {
  it("setLadderCore (las importaciones) salta el duplicado, escribe el resto y dice cuál; nunca falla entero", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await setLadderCore(
      client,
      "u",
      COORD,
      [
        { peldano: 4, text: "8 x100Z4" }, // = el #2
        { peldano: 5, text: "16x100Z4" },
        { peldano: 6, text: "16x100 Z4" }, // = el #5 de esta misma escalera
      ],
      "coach_imported",
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.count).toBe(1);
    expect(r.data.duplicados).toEqual([4, 6]);
    expect(tablas.workouts!.map((w) => w.variation_index).sort()).toEqual([1, 2, 3, 5]);
  });

  it("setLadderCore: si TODO es duplicado, sale bien con 0 escritas (no es un fallo de la importación)", async () => {
    const { client } = conTresPeldanos();
    const r = await setLadderCore(client, "u", COORD, [{ peldano: 4, text: "8x100Z4" }], "coach_imported");
    expect(r).toMatchObject({ ok: true, data: { count: 0, duplicados: [4] } });
  });

  it("setLadderCore: cada peldaño puede llevar su origen (TP: lo suyo y lo de máquina)", async () => {
    const { client, tablas } = conTresPeldanos();
    await setLadderCore(
      client,
      "u",
      COORD,
      [
        { peldano: 4, text: "16x100Z4", source: "coach_imported" },
        { peldano: 5, text: "20x100Z4", source: "machine_generated" },
      ],
      "machine_generated",
    );
    expect(tablas.workouts!.find((w) => w.variation_index === 4)!.source).toBe("coach_imported");
    expect(tablas.workouts!.find((w) => w.variation_index === 5)!.source).toBe("machine_generated");
  });

  it("upsertCellCore (el peldaño 1) se niega si ese entreno ya es otro peldaño del nivel", async () => {
    const { client, tablas } = conTresPeldanos();
    const r = await upsertCellCore(client, "u", COORD, "12x100Z4", "coach_authored");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.duplicado).toEqual({ workout_id: 603, variation_index: 3 });
    expect(tablas.workouts!.find((w) => w.variation_index === 1)!.description).toBe("4x100Z4");
  });

  it("upsertCellsBatchCore (el pegado en lote) salta la celda duplicada y la cuenta", async () => {
    const { client } = conTresPeldanos();
    const r = await upsertCellsBatchCore(
      client,
      "u",
      "natacion",
      [{ zone_code: "Z4", objective_code: "desarrollo_habilidad", level_n: 5, text: "12x100Z4" }],
      "coach_authored",
    );
    expect(r).toMatchObject({ ok: true, data: { count: 0, duplicadas: [{ level_n: 5, variation_index: 3 }] } });
  });
});
