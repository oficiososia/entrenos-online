import { describe, expect, it, vi } from "vitest";

import {
  antesDeTocarFila,
  cambioDeReemplazar,
  desvincularDelPlanDelGrupo,
  filaDeCrear,
  ponerHueco,
  registrarCambioIndividual,
  type FilaDelGrupoAntes,
} from "./plan-del-grupo-escritura";
import { planificarAtleta, type AtletaParaAplicar } from "./aplicar-plan";
import { esCambioIndividual } from "./cambios-del-atleta";
import type { HuecoDelGrupo } from "./hueco";

/**
 * Las escrituras que tocan al ATLETA desde fuera del plan del grupo: el gancho
 * de «tocado a mano» (D3) en los caminos de edición, y salir del grupo (D9).
 * Cliente falso que registra cada consulta y responde por guion.
 */

interface Consulta {
  tabla: string;
  op: "select" | "insert" | "update" | "delete" | "upsert";
  filtros: Array<[string, string, unknown]>;
  valor?: unknown;
  opciones?: unknown;
}

function falso(responder: (c: Consulta) => { data?: unknown; error?: unknown; count?: number }) {
  const log: Consulta[] = [];
  const client = {
    from(tabla: string) {
      const c: Consulta = { tabla, op: "select", filtros: [] };
      const b: Record<string, unknown> = {};
      const f = (op: string) => (col: string, v: unknown) => {
        c.filtros.push([op, col, v]);
        return b;
      };
      Object.assign(b, {
        select: () => b,
        insert: (v: unknown) => ((c.op = "insert"), (c.valor = v), b),
        update: (v: unknown) => ((c.op = "update"), (c.valor = v), b),
        delete: () => ((c.op = "delete"), b),
        upsert: (v: unknown, o: unknown) => ((c.op = "upsert"), (c.valor = v), (c.opciones = o), b),
        eq: f("eq"),
        in: f("in"),
        is: f("is"),
        gte: f("gte"),
        not: (col: string, _op: string, v: unknown) => (c.filtros.push(["not", col, v]), b),
        order: () => b,
        limit: () => b,
        maybeSingle: () => b,
        single: () => b,
        then(ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
          log.push(c);
          return Promise.resolve({ data: null, error: null, ...responder(c) }).then(ok, ko);
        },
      });
      return b;
    },
  };
  return { client, log };
}

const SIN_COLUMNA = { code: "42703", message: 'column workout_assignments.group_slot_id does not exist' };

describe("antesDeTocarFila — ¿esta fila es del grupo?", () => {
  it("sin la migración (42703): null, en silencio, y el camino sigue como siempre", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = falso(() => ({ error: SIN_COLUMNA }));
    expect(await antesDeTocarFila(client, "a1")).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("una fila suya (sin hueco): null, sin más consultas", async () => {
    const { client, log } = falso(() => ({
      data: { id: "a1", scheduled_date: "2026-10-20", workout_id: 7, custom_description: null, group_slot_id: null },
    }));
    expect(await antesDeTocarFila(client, "a1")).toBeNull();
    expect(log).toHaveLength(1);
  });

  it("una fila del grupo: su foto (lo que tenía el grupo) y la revisión del hueco", async () => {
    const { client } = falso((c) => {
      if (c.tabla === "group_plan_slots") return { data: { revision: 3, discipline: "carrera", zone: "Z5" } };
      if (c.tabla === "workouts") return { data: { description: "Series 6×1000" } };
      if (c.filtros.length === 1 && c.tabla === "workout_assignments" && log0.n++ === 0) {
        return { data: { id: "a1", scheduled_date: "2026-10-20", workout_id: 702, custom_description: null, group_slot_id: "h1" } };
      }
      return { data: { microcycles: { mesocycles: { periodizations: { athlete_id: "luis" } } } } };
    });
    const log0 = { n: 0 };
    const r = await antesDeTocarFila(client, "a1");
    expect(r).toEqual({
      assignmentId: "a1",
      athleteId: "luis",
      slotId: "h1",
      revision: 3,
      foto: {
        fecha: "2026-10-20",
        titulo: "Series 6×1000",
        workoutId: 702,
        disciplina: "carrera",
        zona: "Z5",
        calentamiento: null,
        vueltaACalma: null,
        duracionS: null,
        distanciaM: null,
        hora: null,
      },
    });
  });
});

const ANTES: FilaDelGrupoAntes = {
  assignmentId: "a1",
  athleteId: "luis",
  slotId: "h1",
  revision: 3,
  foto: { fecha: "2026-10-20", titulo: "Series 6×1000", workoutId: 702, disciplina: "carrera", zona: "Z5" },
};

describe("registrarCambioIndividual — que se vea y no se pise (D3)", () => {
  it("cambiar el entreno: override «cambiado» con lo que tenía el grupo y lo que tiene ahora", async () => {
    const { client, log } = falso((c) => {
      if (c.tabla === "workout_assignments") {
        return { data: { scheduled_date: "2026-10-20", workout_id: 261, custom_description: null, workouts: { description: "Rodaje 50' Z2" } } };
      }
      return { data: null };
    });
    await registrarCambioIndividual(client, ANTES, "editar");
    const up = log.find((c) => c.op === "upsert")!;
    expect(up.tabla).toBe("group_slot_overrides");
    expect(up.opciones).toEqual({ onConflict: "athlete_id,slot_id" });
    expect(up.valor).toMatchObject({
      athlete_id: "luis",
      slot_id: "h1",
      tipo: "cambiado",
      assignment_id: "a1",
      revision_vista: 3,
      antes: ANTES.foto,
      despues: { fecha: "2026-10-20", titulo: "Rodaje 50' Z2", workoutId: 261 },
    });
  });

  it("quitar: lápida, sin fila", async () => {
    const { client, log } = falso(() => ({ data: null }));
    await registrarCambioIndividual(client, ANTES, "quitar");
    expect(log.find((c) => c.op === "upsert")!.valor).toMatchObject({ tipo: "quitado", assignment_id: null, despues: null });
  });

  it("mover al MISMO día no es un cambio", async () => {
    const { client, log } = falso((c) =>
      c.tabla === "workout_assignments"
        ? { data: { scheduled_date: "2026-10-20", workout_id: 702, custom_description: null, workouts: null } }
        : { data: null },
    );
    await registrarCambioIndividual(client, ANTES, "mover");
    expect(log.some((c) => c.op === "upsert")).toBe(false);
  });

  it("guardar sin cambiar nada (mismo día, mismo entreno, mismo calentamiento) no es un cambio", async () => {
    const { client, log } = falso((c) =>
      c.tabla === "workout_assignments"
        ? {
            data: {
              scheduled_date: "2026-10-20",
              workout_id: 702,
              custom_description: null,
              override_warmup_session_id: null,
              override_cooldown_session_id: null,
              workouts: { description: "Series 6×1000" },
            },
          }
        : { data: null },
    );
    await registrarCambioIndividual(client, { ...ANTES, foto: { ...ANTES.foto, calentamiento: null, vueltaACalma: null } }, "editar");
    expect(log.some((c) => c.op === "upsert")).toBe(false);
  });

  it("cambiar solo el calentamiento sí lo es", async () => {
    const { client, log } = falso((c) =>
      c.tabla === "workout_assignments"
        ? {
            data: {
              scheduled_date: "2026-10-20",
              workout_id: 702,
              custom_description: null,
              override_warmup_session_id: "cal-9",
              override_cooldown_session_id: null,
              workouts: { description: "Series 6×1000" },
            },
          }
        : { data: null },
    );
    await registrarCambioIndividual(client, { ...ANTES, foto: { ...ANTES.foto, calentamiento: null, vueltaACalma: null } }, "editar");
    expect(log.find((c) => c.op === "upsert")!.valor).toMatchObject({ tipo: "cambiado", despues: { calentamiento: "cal-9" } });
  });

  it("una fila que no es del grupo: no hace nada", async () => {
    const { client, log } = falso(() => ({ data: null }));
    await registrarCambioIndividual(client, null, "editar");
    expect(log).toHaveLength(0);
  });
});

describe("desvincularDelPlanDelGrupo — al salir del grupo, lo futuro se queda como suyo (D9)", () => {
  it("su plan deja de recibir el del grupo, sus filas FUTURAS planificadas pierden el vínculo y sus cambios frente al grupo se van", async () => {
    const { client, log } = falso((c) => {
      if (c.tabla === "periodizations" && c.op === "select" && c.filtros[0]?.[1] === "group_id") return { data: [{ id: "gp" }] };
      if (c.tabla === "periodizations" && c.op === "select") return { data: [{ id: "plan-luis" }] };
      if (c.tabla === "mesocycles") return { data: [{ id: "m1" }] };
      if (c.tabla === "microcycles") return { data: [{ id: "s1" }, { id: "s2" }] };
      if (c.tabla === "workout_assignments" && c.op === "update") return { data: [{ id: "a1" }, { id: "a2" }] };
      if (c.tabla === "group_plan_slots") return { data: [{ id: "h1" }] };
      return { data: null };
    });
    const r = await desvincularDelPlanDelGrupo(client, ["luis"], "grupo-1", "2026-10-14");
    expect(r.entrenos).toBe(2);
    const filas = log.find((c) => c.tabla === "workout_assignments" && c.op === "update")!;
    expect(filas.valor).toMatchObject({ group_slot_id: null, is_manual_override: true });
    // Solo lo futuro y sin hacer: lo pasado guarda su vínculo como historia.
    expect(filas.filtros).toEqual(
      expect.arrayContaining([
        ["eq", "status", "planned"],
        ["gte", "scheduled_date", "2026-10-14"],
      ]),
    );
    expect(log.find((c) => c.tabla === "periodizations" && c.op === "update")!.valor).toEqual({ group_plan_id: null });
    expect(log.some((c) => c.tabla === "group_slot_overrides" && c.op === "delete")).toBe(true);
  });

  it("sin la migración: no hace nada y no lanza", async () => {
    const { client } = falso(() => ({ error: SIN_COLUMNA }));
    expect(await desvincularDelPlanDelGrupo(client, ["luis"], "grupo-1")).toEqual({ entrenos: 0 });
  });
});

describe("ponerHueco — con el catálogo ya leído no lo relee", () => {
  const index = [
    { workoutId: 501, disciplineId: 2, zoneId: 24, zoneCode: "Z4", objectiveId: 1, levelId: 7, estimatedTss: 50, variationIndex: 1, familyId: "c4", blockId: 5, source: "coach_authored" },
  ];
  const traducciones = {
    discCodigoPorId: new Map([[2, "ciclismo"]]),
    discIdPorCodigo: new Map([["ciclismo", 2]]),
    levelIdByN: new Map([[6, 7]]),
    nByLevelId: new Map([[7, 6]]),
  };

  it("con `catalogo` guarda la coordenada del entreno sin tocar el catálogo ni las traducciones; sin él, lo lee", async () => {
    const respuesta = (c: Consulta) => {
      if (c.tabla === "microcycles") return { data: { id: "mc", mesocycles: { periodization_id: "plan" } } };
      if (c.tabla === "group_plan_slots" && c.op === "insert") return { data: { id: "h1" } };
      return { data: [], count: 0 };
    };
    const con = falso(respuesta);
    const r = await ponerHueco(con.client as never, { planId: "plan", microcycleId: "mc", dia: 2, workoutId: 501, catalogo: { index: index as never, traducciones } });
    expect(r.ok).toBe(true);
    const insert = con.log.find((c) => c.tabla === "group_plan_slots" && c.op === "insert");
    expect(insert?.valor).toMatchObject({ workout_id: 501, discipline: "ciclismo", zone: "Z4", family_id: "c4" });
    expect(con.log.some((c) => ["disciplines", "athlete_levels", "zones", "workouts"].includes(c.tabla))).toBe(false);

    const sin = falso(respuesta);
    // (el cliente falso no sabe paginar el catálogo: basta con ver que lo pide)
    await ponerHueco(sin.client as never, { planId: "plan", microcycleId: "mc", dia: 2, workoutId: 501 }).catch(() => null);
    expect(sin.log.some((c) => c.tabla === "zones")).toBe(true);
  });
});

/**
 * La duración o la distancia cambiadas A MANO en un atleta (el modal del
 * entreno, `updateAssignment`) son un cambio individual como los demás: se
 * registran y «Aplicar» las respeta. Antes no se registraban y el siguiente
 * «Aplicar» las pisaba con la pedida del hueco.
 */
describe("la duración y la distancia a mano: un cambio individual que «Aplicar» no pisa", () => {
  const SEMANA = "2026-10-19";
  const HUECO: HuecoDelGrupo = {
    id: "h1",
    microcycleId: "g-s2",
    weekStart: SEMANA,
    dia: 2,
    orden: 0,
    hora: null,
    disciplina: "carrera",
    zona: "Z5",
    familyId: null,
    peldano: null,
    workoutId: 702,
    nivelRef: 5,
    titulo: null,
    fijado: true,
    notas: null,
    revision: 3,
    borrado: false,
    duracionPedidaS: 3600,
    distanciaPedidaM: 10000,
  };
  // Lo que le llegó del grupo: la pedida del hueco.
  const DEL_GRUPO: FilaDelGrupoAntes = {
    ...ANTES,
    foto: { ...ANTES.foto, calentamiento: null, vueltaACalma: null, duracionS: 3600, distanciaM: 10000 },
  };

  function filaAhora(duracion: number, distancia: number) {
    return {
      scheduled_date: "2026-10-20",
      workout_id: 702,
      custom_description: null,
      override_warmup_session_id: null,
      override_cooldown_session_id: null,
      planned_duration_s: duracion,
      planned_distance_m: distancia,
      workouts: { description: "Series 6×1000" },
    };
  }

  /** «Aplicar» para Luis con su fila (la duración y la distancia que tiene) y sus overrides. */
  function aplicar(duracion: number, distancia: number, overrides: AtletaParaAplicar["overrides"]) {
    return planificarAtleta(
      {
        huecos: [HUECO],
        semanasDelGrupo: [{ id: "g-s2", weekStart: SEMANA, descarga: false }],
        atletas: [],
        index: [],
        niveles: { levelIdByN: new Map(), nByLevelId: new Map() },
        hoy: "2026-10-14",
      },
      {
        athleteId: "luis",
        nombre: "Luis",
        semanas: [{ id: "l-s2", weekStart: SEMANA, descarga: false }],
        niveles: { carrera: 5 },
        nivelPorDefecto: 5,
        diasDisponibles: null,
        filas: [
          {
            id: "a1",
            fecha: "2026-10-20",
            microcycleId: "l-s2",
            disciplina: "carrera",
            zona: "Z5",
            workoutId: 702,
            titulo: null,
            status: "planned",
            groupSlotId: "h1",
            groupSlotRevision: 3,
            duracionS: duracion,
            distanciaM: distancia,
          },
        ],
        overrides,
        carreras: [],
      },
    ).acciones;
  }

  it("sin registrar el cambio, «Aplicar» le devuelve la duración del hueco (el pisado)", () => {
    const [a] = aplicar(4500, 10000, []);
    expect(a).toMatchObject({ tipo: "reemplazar", duracionS: 3600 });
  });

  it("cambiar solo la duración registra el cambio y «Aplicar» lo respeta", async () => {
    const { client, log } = falso((c) => (c.tabla === "workout_assignments" ? { data: filaAhora(4500, 10000) } : { data: null }));
    await registrarCambioIndividual(client, DEL_GRUPO, "editar");
    const up = log.find((c) => c.op === "upsert");
    expect(up?.valor).toMatchObject({ tipo: "cambiado", antes: { duracionS: 3600 }, despues: { duracionS: 4500 } });
    const v = up!.valor as { slot_id: string; tipo: "cambiado"; assignment_id: string; revision_vista: number };
    const [a] = aplicar(4500, 10000, [{ slotId: v.slot_id, tipo: v.tipo, assignmentId: v.assignment_id, revisionVista: v.revision_vista }]);
    expect(a?.tipo).toBe("respetado");
  });

  it("cambiar solo la distancia, igual", async () => {
    const { client, log } = falso((c) => (c.tabla === "workout_assignments" ? { data: filaAhora(3600, 12000) } : { data: null }));
    await registrarCambioIndividual(client, DEL_GRUPO, "editar");
    expect(log.find((c) => c.op === "upsert")?.valor).toMatchObject({ tipo: "cambiado", despues: { distanciaM: 12000 } });
  });

  it("guardar la misma duración y distancia no es un cambio", async () => {
    const { client, log } = falso((c) => (c.tabla === "workout_assignments" ? { data: filaAhora(3600, 10000) } : { data: null }));
    await registrarCambioIndividual(client, DEL_GRUPO, "editar");
    expect(log.some((c) => c.op === "upsert")).toBe(false);
  });

  it("«Aplicar» escribe la HORA del hueco en la fila del atleta (crear y reemplazar)", () => {
    const conHora = { ...HUECO, fijado: true, hora: "07:30:00" };
    const crear = planificarAtleta(
      {
        huecos: [conHora],
        semanasDelGrupo: [{ id: "g-s2", weekStart: SEMANA, descarga: false }],
        atletas: [],
        index: [],
        niveles: { levelIdByN: new Map(), nByLevelId: new Map() },
        hoy: "2026-10-14",
      },
      {
        athleteId: "luis",
        nombre: "Luis",
        semanas: [{ id: "l-s2", weekStart: SEMANA, descarga: false }],
        niveles: {},
        nivelPorDefecto: 5,
        diasDisponibles: null,
        filas: [],
        overrides: [],
        carreras: [],
      },
    ).acciones[0]!;
    expect(crear.tipo).toBe("crear");
    expect(filaDeCrear(crear as never, "l-s2", "app-1", true)).toMatchObject({ scheduled_time: "07:30", group_slot_id: "h1" });
    const [reemplazo] = aplicar(4500, 10000, []);
    // Sin hora en el hueco, el reemplazo no toca la que tenga.
    expect(cambioDeReemplazar(reemplazo as never, "l-s2", "app-1", true)).not.toHaveProperty("scheduled_time");
    expect(cambioDeReemplazar({ ...(reemplazo as object), hora: "18:00" } as never, "l-s2", "app-1", true)).toMatchObject({
      scheduled_time: "18:00",
    });
  });

  it("updateAssignment registra la duración, la distancia y la hora; el estado y el feedback no", () => {
    expect(esCambioIndividual({ planned_duration_s: 4500 })).toBe(true);
    expect(esCambioIndividual({ planned_distance_m: 12000 })).toBe(true);
    expect(esCambioIndividual({ override_warmup_session_id: "cal-1" })).toBe(true);
    // La hora puesta a mano es suya: un «Aplicar» posterior no le pone la del grupo.
    expect(esCambioIndividual({ scheduled_time: "07:00" })).toBe(true);
    expect(esCambioIndividual({ status: "completed", athlete_feedback: "bien" })).toBe(false);
  });
});
