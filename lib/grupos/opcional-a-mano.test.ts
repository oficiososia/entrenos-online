/**
 * M6 · «MANDA LA MARCA DEL ATLETA» (decisión del dueño, 20-dic-2026): una
 * sesión que viene del grupo y se marca «Opcional» a mano en el atleta es un
 * cambio individual; el siguiente «Aplicar» no se la pisa.
 *
 * El recorrido entero, con la escritura de verdad (`marcarSesionOpcional`) y
 * el planificador de verdad (`planificarAtleta`) sobre un cliente falso que
 * responde por guion:
 *   1. el atleta tiene la fila del grupo (revisión 3, no opcional);
 *   2. se marca opcional a mano → queda registrado en `group_slot_overrides`;
 *   3. el grupo cambia ese hueco (revisión 4) y se vuelve a aplicar → la fila
 *      NO se reemplaza (conflicto: lo decide el entrenador), así que la marca
 *      sigue. Sin el registro, se reemplazaba con la marca del grupo.
 * El apunte en «Últimos cambios» se simula (aquí no importa).
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/temporada/ultimos-cambios-queries", () => ({ apuntarCambioAMano: vi.fn(async () => null) }));

import { marcarSesionOpcional } from "@/lib/periodization/sesion-opcional-escritura";
import { fraseDeCambio, hayDiferencia } from "./cambios-del-atleta";
import { planificarAtleta, type FilaDelAtleta, type OverrideDelAtleta } from "./aplicar-plan";
import type { HuecoDelGrupo } from "./hueco";

const SEMANA = "2026-10-19";

interface Consulta {
  tabla: string;
  op: "select" | "update" | "upsert" | "insert" | "delete";
  columnas: string;
  valor?: unknown;
}

/** La fila del atleta en la base falsa: lo que van leyendo y escribiendo. */
function base() {
  const fila = {
    id: "a1",
    scheduled_date: "2026-10-20",
    scheduled_time: null,
    workout_id: 702,
    custom_description: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_duration_s: 3600,
    planned_distance_m: 10000,
    group_slot_id: "h1",
    opcional: false,
  };
  const log: Consulta[] = [];
  const responder = (c: Consulta): { data: unknown; error: null } => {
    if (c.tabla === "workout_assignments" && c.op === "update") {
      Object.assign(fila, c.valor as object);
      return { data: [{ id: fila.id }], error: null };
    }
    if (c.tabla === "workout_assignments" && c.columnas.includes("microcycles")) {
      return { data: { microcycles: { mesocycles: { periodizations: { athlete_id: "luis" } } } }, error: null };
    }
    if (c.tabla === "workout_assignments") return { data: { ...fila, workouts: { description: "Series 6×1000" } }, error: null };
    if (c.tabla === "group_plan_slots") return { data: { revision: 3, discipline: "carrera", zone: "Z5" }, error: null };
    if (c.tabla === "workouts") return { data: { description: "Series 6×1000" }, error: null };
    return { data: null, error: null };
  };
  const client = {
    from(tabla: string) {
      const c: Consulta = { tabla, op: "select", columnas: "" };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b: any = {};
      for (const m of ["eq", "in", "is", "order", "limit"]) b[m] = () => b;
      b.select = (cols?: string) => ((c.columnas ||= cols ?? ""), b);
      b.update = (v: unknown) => ((c.op = "update"), (c.valor = v), b);
      b.upsert = (v: unknown) => ((c.op = "upsert"), (c.valor = v), b);
      b.maybeSingle = () => b;
      b.single = () => b;
      b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => {
        log.push(c);
        return Promise.resolve(responder(c)).then(ok, ko);
      };
      return b;
    },
  };
  return { client, log, fila };
}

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
  opcional: false,
};

function aplicar(hueco: HuecoDelGrupo, fila: FilaDelAtleta, overrides: OverrideDelAtleta[]) {
  return planificarAtleta(
    {
      huecos: [hueco],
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
      filas: [fila],
      overrides,
      carreras: [],
    },
  ).acciones;
}

const FILA: FilaDelAtleta = {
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
  duracionS: 3600,
  distanciaM: 10000,
  opcional: true,
};

describe("M6 · la marca «Opcional» puesta a mano en el atleta manda", () => {
  it("el atleta la marca, el grupo cambia ese hueco y vuelve a aplicar: la marca sigue", async () => {
    const { client, log, fila } = base();
    expect(await marcarSesionOpcional(client, "a1", true)).toEqual({ ok: true });
    expect(fila.opcional).toBe(true);

    const up = log.find((c) => c.op === "upsert");
    expect(up?.tabla).toBe("group_slot_overrides");
    expect(up?.valor).toMatchObject({
      athlete_id: "luis",
      slot_id: "h1",
      tipo: "cambiado",
      assignment_id: "a1",
      revision_vista: 3,
      antes: { opcional: false },
      despues: { opcional: true },
    });
    const v = up!.valor as { slot_id: string; tipo: "cambiado"; assignment_id: string; revision_vista: number };
    const override: OverrideDelAtleta = { slotId: v.slot_id, tipo: v.tipo, assignmentId: v.assignment_id, revisionVista: v.revision_vista };

    // El grupo cambia el hueco (otra duración: revisión 4) y vuelve a aplicar.
    const cambiado = { ...HUECO, revision: 4, duracionPedidaS: 4200 };
    const acciones = aplicar(cambiado, FILA, [override]);
    expect(acciones.some((a) => a.tipo === "reemplazar")).toBe(false);
    expect(acciones[0]).toMatchObject({ tipo: "conflicto" });

    // Sin el grupo tocarlo, se respeta en silencio.
    expect(aplicar(HUECO, FILA, [override])[0]).toMatchObject({ tipo: "respetado" });
  });

  it("sin el registro, «Aplicar» le pisaba la marca con la del grupo (el error de antes)", () => {
    const cambiado = { ...HUECO, revision: 4, duracionPedidaS: 4200 };
    expect(aplicar(cambiado, FILA, [])[0]).toMatchObject({ tipo: "reemplazar", opcional: false });
  });

  it("marcarla como ya estaba no registra nada", async () => {
    const { client, log } = base();
    expect(await marcarSesionOpcional(client, "a1", false)).toEqual({ ok: true });
    expect(log.some((c) => c.op === "upsert")).toBe(false);
  });

  it("la marca cuenta como diferencia y se dice en la frase del cambio", () => {
    const antes = { fecha: "2026-10-20", titulo: null, workoutId: 702, disciplina: "carrera", zona: "Z5", opcional: false };
    expect(hayDiferencia({ tipo: "cambiado", antes, despues: { ...antes, opcional: true } })).toBe(true);
    expect(fraseDeCambio("Luis", { tipo: "cambiado", antes, despues: { ...antes, opcional: true } })).toBe("Luis · mar · opcional");
    expect(fraseDeCambio("Luis", { tipo: "cambiado", antes: { ...antes, opcional: true }, despues: antes })).toBe("Luis · mar · no opcional");
    // Una foto que no la trae (antigua) no cuenta como cambio.
    expect(hayDiferencia({ tipo: "cambiado", antes: { ...antes, opcional: undefined }, despues: { ...antes, opcional: true } })).toBe(false);
  });
});
