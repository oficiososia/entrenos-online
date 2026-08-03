/**
 * Tests de la lógica PURA de edición estructural de mesociclos
 * (mesocycle-structure.ts): añadir al final / insertado, eliminar
 * (primero/medio/último, con y sin cierre de hueco), reordenar adyacentes con
 * duraciones distintas, bordes de 1 meso y saneo de order_index.
 *
 * Fixture base — plan contiguo canónico (como los genera
 * buildAnchoredDefaultMacro): M1 4 semanas, M2 4 semanas, M3 2 semanas, todo
 * alineado a lunes y con el fin del plan clavado al fin de la estructura.
 */

import { describe, expect, it } from "vitest";

import {
  MAX_INSERT_WEEKS,
  deleteGapCloseEligibility,
  insertMesocycleInputSchema,
  planDeleteMesocycle,
  planInsertMesocycle,
  planSwapMesocycles,
  shiftIso,
  swapMesocycleInputSchema,
  tailMesoIds,
  type MesoStructureRow,
} from "./mesocycle-structure";

const M1: MesoStructureRow = {
  id: "m1",
  start_date: "2026-01-05", // lunes
  end_date: "2026-02-01", // domingo — 28 días
  order_index: 0,
};
const M2: MesoStructureRow = {
  id: "m2",
  start_date: "2026-02-02",
  end_date: "2026-03-01", // 28 días
  order_index: 1,
};
const M3: MesoStructureRow = {
  id: "m3",
  start_date: "2026-03-02",
  end_date: "2026-03-15", // 14 días
  order_index: 2,
};

const PLAN_START = "2026-01-05";
const PLAN_END = "2026-03-15"; // == fin de estructura

function mesos(): MesoStructureRow[] {
  return [M1, M2, M3].map((m) => ({ ...m }));
}

/* -------------------------------------------------------------------------- */
/* shiftIso                                                                   */
/* -------------------------------------------------------------------------- */

describe("shiftIso", () => {
  it("desplaza hacia delante y hacia atrás cruzando meses", () => {
    expect(shiftIso("2026-02-01", 1)).toBe("2026-02-02");
    expect(shiftIso("2026-03-02", -28)).toBe("2026-02-02");
    expect(shiftIso("2026-01-05", 0)).toBe("2026-01-05");
  });
});

/* -------------------------------------------------------------------------- */
/* planInsertMesocycle                                                        */
/* -------------------------------------------------------------------------- */

describe("planInsertMesocycle", () => {
  it("al FINAL: ancla en el último meso, no desplaza nada y extiende el fin del plan", () => {
    const plan = planInsertMesocycle({
      mesos: mesos(),
      afterMesocycleId: null,
      weeks: 3,
      planStart: PLAN_START,
      planEnd: PLAN_END,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.newMeso).toEqual({
      start_date: "2026-03-16",
      end_date: "2026-04-05", // 21 días inclusive
      order_index: 3,
    });
    expect(plan.updates).toEqual([]); // nada que desplazar ni re-indexar
    expect(plan.planEndUpdate).toBe("2026-04-05");
  });

  it("al FINAL con cola de plan sin estructurar: no toca el end_date si ya alcanza", () => {
    const plan = planInsertMesocycle({
      mesos: mesos(),
      afterMesocycleId: null,
      weeks: 1,
      planStart: PLAN_START,
      planEnd: "2026-05-31", // el plan ya llega mucho más lejos que la estructura
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.newMeso.start_date).toBe("2026-03-16");
    expect(plan.newMeso.end_date).toBe("2026-03-22");
    expect(plan.planEndUpdate).toBeNull();
  });

  it("INSERTADO tras el primero: la cola se desplaza semanas·7 conservando duraciones y sube de índice", () => {
    const plan = planInsertMesocycle({
      mesos: mesos(),
      afterMesocycleId: "m1",
      weeks: 2,
      planStart: PLAN_START,
      planEnd: PLAN_END,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.newMeso).toEqual({
      start_date: "2026-02-02",
      end_date: "2026-02-15",
      order_index: 1,
    });
    expect(plan.updates).toEqual([
      {
        id: "m2",
        deltaDays: 14,
        newStart: "2026-02-16",
        newEnd: "2026-03-15",
        newOrderIndex: 2,
      },
      {
        id: "m3",
        deltaDays: 14,
        newStart: "2026-03-16",
        newEnd: "2026-03-29",
        newOrderIndex: 3,
      },
    ]);
    // La cola creció 14 días más allá del fin del plan → se extiende.
    expect(plan.planEndUpdate).toBe("2026-03-29");
  });

  it("INSERTADO en mitad de semana: ancla en fin+1 aunque el anterior no acabe en domingo", () => {
    // Meso que termina martes (frontera a mitad de semana, caso taper→transición).
    const wed: MesoStructureRow = {
      id: "w1",
      start_date: "2026-01-07", // miércoles
      end_date: "2026-02-03", // martes — 28 días
      order_index: 0,
    };
    const plan = planInsertMesocycle({
      mesos: [wed],
      afterMesocycleId: "w1",
      weeks: 1,
      planStart: "2026-01-07",
      planEnd: "2026-02-03",
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.newMeso.start_date).toBe("2026-02-04"); // miércoles
    expect(plan.newMeso.end_date).toBe("2026-02-10"); // martes, 7 días
    expect(plan.planEndUpdate).toBe("2026-02-10");
  });

  it("plan VACÍO + al final: ancla en el inicio del plan", () => {
    const plan = planInsertMesocycle({
      mesos: [],
      afterMesocycleId: null,
      weeks: 4,
      planStart: "2026-06-01",
      planEnd: "2026-06-30",
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.newMeso).toEqual({
      start_date: "2026-06-01",
      end_date: "2026-06-28",
      order_index: 0,
    });
    expect(plan.updates).toEqual([]);
    expect(plan.planEndUpdate).toBeNull(); // 2026-06-28 <= 2026-06-30
  });

  it("ancla inexistente → after_not_found", () => {
    const plan = planInsertMesocycle({
      mesos: mesos(),
      afterMesocycleId: "nope",
      weeks: 2,
      planStart: PLAN_START,
      planEnd: PLAN_END,
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) throw new Error("unreachable");
    expect(plan.reason).toBe("after_not_found");
  });

  it("semanas fuera de rango o no enteras → invalid_weeks", () => {
    for (const weeks of [0, -1, MAX_INSERT_WEEKS + 1, 2.5]) {
      const plan = planInsertMesocycle({
        mesos: mesos(),
        afterMesocycleId: null,
        weeks,
        planStart: PLAN_START,
        planEnd: PLAN_END,
      });
      expect(plan.ok).toBe(false);
      if (plan.ok) throw new Error("unreachable");
      expect(plan.reason).toBe("invalid_weeks");
    }
  });

  it("sanea order_index no canónicos: la cola se re-indexa a su posición real", () => {
    // order_index con huecos (0, 5, 9) — BD no lo impide y la UI ordena por fecha.
    const weird = [
      { ...M1, order_index: 0 },
      { ...M2, order_index: 5 },
      { ...M3, order_index: 9 },
    ];
    const plan = planInsertMesocycle({
      mesos: weird,
      afterMesocycleId: "m1",
      weeks: 1,
      planStart: PLAN_START,
      planEnd: PLAN_END,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.newMeso.order_index).toBe(1);
    expect(plan.updates.map((u) => [u.id, u.newOrderIndex])).toEqual([
      ["m2", 2],
      ["m3", 3],
    ]);
  });

  it("el orden canónico es el de FECHAS aunque order_index diga lo contrario", () => {
    // order_index invertido respecto a las fechas: manda la fecha (lo que ve el coach).
    const inverted = [
      { ...M1, order_index: 2 },
      { ...M2, order_index: 1 },
      { ...M3, order_index: 0 },
    ];
    const plan = planInsertMesocycle({
      mesos: inverted,
      afterMesocycleId: null,
      weeks: 1,
      planStart: PLAN_START,
      planEnd: PLAN_END,
    });
    if (!plan.ok) throw new Error(plan.message);
    // Ancla = M3 (el último POR FECHA), no M1 (order_index máximo).
    expect(plan.newMeso.start_date).toBe("2026-03-16");
    // Y de paso se sanean los índices desalineados (m2 ya coincidía con su
    // posición canónica → no se emite fila para él).
    expect(plan.updates).toEqual([
      { id: "m1", deltaDays: 0, newStart: M1.start_date, newEnd: M1.end_date, newOrderIndex: 0 },
      { id: "m3", deltaDays: 0, newStart: M3.start_date, newEnd: M3.end_date, newOrderIndex: 2 },
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* deleteGapCloseEligibility                                                  */
/* -------------------------------------------------------------------------- */

describe("deleteGapCloseEligibility", () => {
  it("meso de semanas completas con cola → elegible, con las semanas del hueco", () => {
    const e = deleteGapCloseEligibility(mesos(), "m2");
    expect(e).toEqual({
      found: true,
      hasTail: true,
      durationDays: 28,
      wholeWeeks: true,
      gapWeeks: 4,
      eligible: true,
    });
  });

  it("el último meso no tiene hueco que cerrar", () => {
    const e = deleteGapCloseEligibility(mesos(), "m3");
    expect(e.hasTail).toBe(false);
    expect(e.eligible).toBe(false);
  });

  it("duración no múltiplo de 7 → no elegible (protege la rejilla de lunes)", () => {
    const odd = [
      { ...M1, end_date: "2026-01-29" }, // 25 días
      { ...M2, start_date: "2026-01-30" },
      { ...M3 },
    ];
    const e = deleteGapCloseEligibility(odd, "m1");
    expect(e.wholeWeeks).toBe(false);
    expect(e.eligible).toBe(false);
    expect(e.gapWeeks).toBe(0);
  });

  it("id inexistente → found=false", () => {
    expect(deleteGapCloseEligibility(mesos(), "nope").found).toBe(false);
  });
});

describe("tailMesoIds", () => {
  it("devuelve los posteriores POR FECHA (no por order_index)", () => {
    const inverted = [
      { ...M1, order_index: 2 },
      { ...M2, order_index: 1 },
      { ...M3, order_index: 0 },
    ];
    expect(tailMesoIds(inverted, "m1")).toEqual(["m2", "m3"]);
    expect(tailMesoIds(inverted, "m3")).toEqual([]);
    expect(tailMesoIds(inverted, "nope")).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* planDeleteMesocycle                                                        */
/* -------------------------------------------------------------------------- */

describe("planDeleteMesocycle", () => {
  it("borrar el de EN MEDIO cerrando hueco: la cola retrocede su duración y compacta índices", () => {
    const plan = planDeleteMesocycle({
      mesos: mesos(),
      mesocycleId: "m2",
      planStart: PLAN_START,
      planEnd: PLAN_END,
      closeGap: true,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.deletedId).toBe("m2");
    expect(plan.durationDays).toBe(28);
    expect(plan.updates).toEqual([
      {
        id: "m3",
        deltaDays: -28,
        newStart: "2026-02-02",
        newEnd: "2026-02-15",
        newOrderIndex: 1,
      },
    ]);
    // El fin del plan estaba clavado al fin de la estructura → encoge con ella.
    expect(plan.planEndUpdate).toBe("2026-02-15");
  });

  it("borrar el PRIMERO cerrando hueco: la cola arranca donde arrancaba el borrado", () => {
    const plan = planDeleteMesocycle({
      mesos: mesos(),
      mesocycleId: "m1",
      planStart: PLAN_START,
      planEnd: PLAN_END,
      closeGap: true,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.updates).toEqual([
      {
        id: "m2",
        deltaDays: -28,
        newStart: "2026-01-05",
        newEnd: "2026-02-01",
        newOrderIndex: 0,
      },
      {
        id: "m3",
        deltaDays: -28,
        newStart: "2026-02-02",
        newEnd: "2026-02-15",
        newOrderIndex: 1,
      },
    ]);
    expect(plan.planEndUpdate).toBe("2026-02-15");
  });

  it("borrar el ÚLTIMO: sin cola no hay desplazamientos, y el fin del plan encoge si coincidía", () => {
    const plan = planDeleteMesocycle({
      mesos: mesos(),
      mesocycleId: "m3",
      planStart: PLAN_START,
      planEnd: PLAN_END,
      closeGap: false,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.updates).toEqual([]); // m1/m2 conservan fechas e índices canónicos
    expect(plan.planEndUpdate).toBe("2026-03-01"); // nuevo fin de estructura (fin de m2)
  });

  it("closeGap=false en el de en medio: la cola conserva fechas (queda hueco) pero compacta índices", () => {
    const plan = planDeleteMesocycle({
      mesos: mesos(),
      mesocycleId: "m2",
      planStart: PLAN_START,
      planEnd: PLAN_END,
      closeGap: false,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.updates).toEqual([
      {
        id: "m3",
        deltaDays: 0,
        newStart: M3.start_date,
        newEnd: M3.end_date,
        newOrderIndex: 1,
      },
    ]);
    // El fin de la estructura no cambió (m3 sigue donde estaba) → plan intacto.
    expect(plan.planEndUpdate).toBeNull();
  });

  it("closeGap=true con duración NO semanal se ignora en defensa de la rejilla (no emite deltas)", () => {
    const odd = [
      { ...M1, end_date: "2026-01-29" }, // 25 días
      { ...M2, start_date: "2026-01-30" },
      { ...M3 },
    ];
    const plan = planDeleteMesocycle({
      mesos: odd,
      mesocycleId: "m1",
      planStart: PLAN_START,
      planEnd: PLAN_END,
      closeGap: true, // la action no debería pedirlo, pero el módulo se defiende igual
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.updates.every((u) => u.deltaDays === 0)).toBe(true);
    // Solo compactación de índices.
    expect(plan.updates.map((u) => [u.id, u.newOrderIndex])).toEqual([
      ["m2", 0],
      ["m3", 1],
    ]);
  });

  it("si el plan tenía cola sin estructurar, borrar no encoge su end_date", () => {
    const plan = planDeleteMesocycle({
      mesos: mesos(),
      mesocycleId: "m3",
      planStart: PLAN_START,
      planEnd: "2026-05-31", // más allá del fin de estructura
      closeGap: false,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.planEndUpdate).toBeNull();
  });

  it("borrar el ÚNICO meso: sin updates y sin tocar el end_date (quedaría un plan sin fin válido)", () => {
    const plan = planDeleteMesocycle({
      mesos: [{ ...M1 }],
      mesocycleId: "m1",
      planStart: PLAN_START,
      planEnd: "2026-02-01",
      closeGap: false,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.updates).toEqual([]);
    expect(plan.planEndUpdate).toBeNull();
  });

  it("id inexistente → not_found", () => {
    const plan = planDeleteMesocycle({
      mesos: mesos(),
      mesocycleId: "nope",
      planStart: PLAN_START,
      planEnd: PLAN_END,
      closeGap: true,
    });
    expect(plan.ok).toBe(false);
    if (plan.ok) throw new Error("unreachable");
    expect(plan.reason).toBe("not_found");
  });
});

/* -------------------------------------------------------------------------- */
/* planSwapMesocycles                                                         */
/* -------------------------------------------------------------------------- */

describe("planSwapMesocycles", () => {
  it("BAJAR un meso: intercambia con el siguiente conservando duraciones y la ventana conjunta", () => {
    const plan = planSwapMesocycles({
      mesos: mesos(),
      mesocycleId: "m2", // 28 días
      direction: "down", // con m3 (14 días)
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.updates).toEqual([
      {
        id: "m2",
        deltaDays: 14, // avanza la duración de m3
        newStart: "2026-02-16",
        newEnd: "2026-03-15", // == fin original de m3 → ventana conjunta intacta
        newOrderIndex: 2,
      },
      {
        id: "m3",
        deltaDays: -28, // retrocede la duración de m2
        newStart: "2026-02-02", // == inicio original de m2
        newEnd: "2026-02-15",
        newOrderIndex: 1,
      },
    ]);
    expect(plan.movedIds).toEqual(["m3", "m2"]);
  });

  it("SUBIR es simétrico a bajar el otro: mismo resultado", () => {
    const down = planSwapMesocycles({ mesos: mesos(), mesocycleId: "m2", direction: "down" });
    const up = planSwapMesocycles({ mesos: mesos(), mesocycleId: "m3", direction: "up" });
    expect(up).toEqual(down);
  });

  it("las duraciones distintas se conservan tras el intercambio", () => {
    const plan = planSwapMesocycles({ mesos: mesos(), mesocycleId: "m1", direction: "down" });
    if (!plan.ok) throw new Error(plan.message);
    const m1u = plan.updates.find((u) => u.id === "m1")!;
    const m2u = plan.updates.find((u) => u.id === "m2")!;
    // m1 sigue durando 28 días y m2 también (inclusive).
    expect(shiftIso(m1u.newStart, 27)).toBe(m1u.newEnd);
    expect(shiftIso(m2u.newStart, 27)).toBe(m2u.newEnd);
    // Contigüidad interna del par: m2' termina justo antes de m1'.
    expect(shiftIso(m2u.newEnd, 1)).toBe(m1u.newStart);
    // m1' termina donde terminaba m2 → la frontera con m3 no se mueve.
    expect(m1u.newEnd).toBe(M2.end_date);
  });

  it("subir el primero → boundary_first; bajar el último → boundary_last", () => {
    const first = planSwapMesocycles({ mesos: mesos(), mesocycleId: "m1", direction: "up" });
    expect(first.ok).toBe(false);
    if (first.ok) throw new Error("unreachable");
    expect(first.reason).toBe("boundary_first");

    const last = planSwapMesocycles({ mesos: mesos(), mesocycleId: "m3", direction: "down" });
    expect(last.ok).toBe(false);
    if (last.ok) throw new Error("unreachable");
    expect(last.reason).toBe("boundary_last");
  });

  it("bloques no contiguos (hueco) → not_contiguous", () => {
    const gapped = [
      { ...M1 },
      { ...M2, start_date: "2026-02-03" }, // hueco de 1 día tras M1 — 27 días de duración
      { ...M3 },
    ];
    // OJO: M2 con hueco dura 27 días → dispararía antes not_whole_weeks; se
    // ajusta el fin para que dure 28 y aísle la comprobación de contigüidad.
    gapped[1].end_date = "2026-03-02";
    gapped[2] = { ...M3, start_date: "2026-03-03", end_date: "2026-03-16" };
    const plan = planSwapMesocycles({ mesos: gapped, mesocycleId: "m1", direction: "down" });
    expect(plan.ok).toBe(false);
    if (plan.ok) throw new Error("unreachable");
    expect(plan.reason).toBe("not_contiguous");
  });

  it("frontera COMPARTIDA (next.start = prev.end, rejilla manual antigua) → rechazo honesto", () => {
    const shared = [
      { id: "a", start_date: "2026-01-05", end_date: "2026-02-02", order_index: 0 }, // 29 días (lunes→lunes)
      { id: "b", start_date: "2026-02-02", end_date: "2026-03-02", order_index: 1 },
    ];
    const plan = planSwapMesocycles({ mesos: shared, mesocycleId: "a", direction: "down" });
    expect(plan.ok).toBe(false);
    if (plan.ok) throw new Error("unreachable");
    // 29 días no son semanas completas — cae primero esa guarda.
    expect(plan.reason).toBe("not_whole_weeks");
  });

  it("duración no semanal en cualquiera de los dos → not_whole_weeks", () => {
    const odd = [
      { ...M1 },
      { ...M2, end_date: "2026-02-27" }, // 26 días
      { ...M3, start_date: "2026-02-28", end_date: "2026-03-13" },
    ];
    const plan = planSwapMesocycles({ mesos: odd, mesocycleId: "m2", direction: "down" });
    expect(plan.ok).toBe(false);
    if (plan.ok) throw new Error("unreachable");
    expect(plan.reason).toBe("not_whole_weeks");
  });

  it("intercambio a mitad de semana (par contiguo miércoles→martes) es válido", () => {
    const midweek = [
      { id: "a", start_date: "2026-01-07", end_date: "2026-02-03", order_index: 0 }, // 28d, mié→mar
      { id: "b", start_date: "2026-02-04", end_date: "2026-02-17", order_index: 1 }, // 14d
    ];
    const plan = planSwapMesocycles({ mesos: midweek, mesocycleId: "b", direction: "up" });
    if (!plan.ok) throw new Error(plan.message);
    const bu = plan.updates.find((u) => u.id === "b")!;
    expect(bu.newStart).toBe("2026-01-07");
    expect(bu.newEnd).toBe("2026-01-20");
    const au = plan.updates.find((u) => u.id === "a")!;
    expect(au.newStart).toBe("2026-01-21");
    expect(au.newEnd).toBe("2026-02-17"); // fin del par intacto
  });

  it("en un plan de 4, intercambiar el par central no toca a los extremos canónicos", () => {
    const M4: MesoStructureRow = {
      id: "m4",
      start_date: "2026-03-16",
      end_date: "2026-03-29",
      order_index: 3,
    };
    const plan = planSwapMesocycles({
      mesos: [...mesos(), M4],
      mesocycleId: "m2",
      direction: "down",
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.updates.map((u) => u.id).sort()).toEqual(["m2", "m3"]);
  });

  it("id inexistente → not_found", () => {
    const plan = planSwapMesocycles({ mesos: mesos(), mesocycleId: "nope", direction: "up" });
    expect(plan.ok).toBe(false);
    if (plan.ok) throw new Error("unreachable");
    expect(plan.reason).toBe("not_found");
  });
});

/* -------------------------------------------------------------------------- */
/* Schemas zod                                                                */
/* -------------------------------------------------------------------------- */

describe("insertMesocycleInputSchema", () => {
  const valid = {
    periodization_id: "6f9619ff-8b86-4d01-b42d-00cf4fc964ff",
    after_mesocycle_id: null,
    phase_id: 2,
    weeks: 4,
  };

  it("acepta el payload mínimo y normaliza coach_block_mode ausente a null", () => {
    const parsed = insertMesocycleInputSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
    if (!parsed.success) throw new Error("unreachable");
    expect(parsed.data.coach_block_mode).toBeNull();
  });

  it("acepta un modo de bloque válido y rechaza uno inventado", () => {
    expect(
      insertMesocycleInputSchema.safeParse({ ...valid, coach_block_mode: "calidad" }).success,
    ).toBe(true);
    expect(
      insertMesocycleInputSchema.safeParse({ ...valid, coach_block_mode: "turbo" }).success,
    ).toBe(false);
  });

  it("rechaza semanas fuera de rango y uuids no válidos", () => {
    expect(insertMesocycleInputSchema.safeParse({ ...valid, weeks: 0 }).success).toBe(false);
    expect(
      insertMesocycleInputSchema.safeParse({ ...valid, weeks: MAX_INSERT_WEEKS + 1 }).success,
    ).toBe(false);
    expect(
      insertMesocycleInputSchema.safeParse({ ...valid, periodization_id: "nope" }).success,
    ).toBe(false);
  });
});

describe("swapMesocycleInputSchema", () => {
  it("acepta up/down y rechaza otras direcciones", () => {
    const id = "6f9619ff-8b86-4d01-b42d-00cf4fc964ff";
    expect(swapMesocycleInputSchema.safeParse({ mesocycle_id: id, direction: "up" }).success).toBe(
      true,
    );
    expect(
      swapMesocycleInputSchema.safeParse({ mesocycle_id: id, direction: "sideways" }).success,
    ).toBe(false);
  });
});
