/**
 * Crear un plan del grupo desde el mapa de temporada, cambiar sus bloques con
 * vista previa y deshacer — sobre una BD EN MEMORIA (nada de producción).
 *
 * Lo que se comprueba es lo que el entrenador pidió el 14-oct-2026:
 *   · crear escribe EXACTAMENTE los bloques del borrador (sus límites, su
 *     nombre, sus horas y sus casillas), nada elegido por el motor;
 *   · la vista previa no escribe nada;
 *   · mover límites conserva las semanas (y sus huecos); quitar una semana con
 *     huecos se bloquea; deshacer deja todo como estaba;
 *   · deshacer la creación borra el plan, salvo que ya haya llegado a alguien;
 *   · sin la migración de las casillas (columnas o política), los bloques se
 *     guardan y se dice «falta aplicar un cambio».
 */
import { describe, expect, it } from "vitest";

import { shiftIso } from "@/lib/periodization/utils";
import {
  borradorEnBlanco,
  cambiarFin,
  dividirBloque,
  moverLimite,
  ponerCasilla,
  ponerObjetivo,
  type BorradorDelMapa,
} from "@/lib/periodization/mapa-temporada/borrador";
import { MENSAJE_CASILLAS_PENDIENTE } from "@/lib/periodization/mapa-temporada/casillas-queries";
import { antesDeDeshacerCreacion, deshacerCreacionDelPlan, guardarBloquesDelPlan, vistaPreviaDeBloques } from "./bloques-del-plan-escritura";
import { leerPlanDelMapa } from "./bloques-del-plan-queries";
import { crearPlanDelGrupo } from "./plan-del-grupo-escritura";

/* -------------------------------------------------------------------------- */
/* Una BD en memoria con lo justo de PostgREST                                 */
/* -------------------------------------------------------------------------- */

type Fila = Record<string, unknown>;
type Op = "select" | "insert" | "update" | "delete" | "upsert";

class Bd {
  t: Record<string, Fila[]> = {
    training_phases: [
      { id: 1, code: "base" },
      { id: 2, code: "especifico" },
      { id: 3, code: "pico" },
      { id: 4, code: "descarga" },
      { id: 5, code: "transicion" },
      { id: 6, code: "mantenimiento" },
    ],
    athlete_groups: [{ id: "g1", name: "Adarraga", recovery_cycle_weeks: 3 }],
    periodizations: [],
    mesocycles: [],
    microcycles: [],
    mesocycle_discipline_intent: [],
    group_plan_slots: [],
    group_plan_applications: [],
  };
  escrituras = 0;
  n = 0;
  fallos: Array<{ tabla: string; op: Op; error: { code?: string; message: string } }> = [];
  private cascadas: Record<string, Array<[string, string]>> = {
    periodizations: [
      ["mesocycles", "periodization_id"],
      ["group_plan_slots", "periodization_id"],
    ],
    mesocycles: [
      ["microcycles", "mesocycle_id"],
      ["mesocycle_discipline_intent", "mesocycle_id"],
    ],
    microcycles: [["group_plan_slots", "microcycle_id"]],
  };

  borrar(tabla: string, f: Fila) {
    this.t[tabla] = (this.t[tabla] ?? []).filter((x) => x !== f);
    for (const [hija, col] of this.cascadas[tabla] ?? []) {
      for (const h of (this.t[hija] ?? []).filter((x) => x[col] === f.id)) this.borrar(hija, h);
    }
  }

  cliente() {
    return { from: (tabla: string) => this.q(tabla) };
  }

  private q(tabla: string) {
    let op: Op = "select";
    let valor: unknown;
    let cols = "";
    let conRetorno = false;
    let modo: "single" | "maybe" | null = null;
    let cuenta = false;
    let limite: number | null = null;
    let onConflict: string[] = [];
    const filtros: Array<(f: Fila) => boolean> = [];
    const b: Record<string, unknown> = {
      select: (c?: string, o?: { count?: string; head?: boolean }) => {
        if (op === "select") cols = c ?? "";
        else conRetorno = true;
        if (o?.count) cuenta = true;
        return b;
      },
      insert: (v: unknown) => ((op = "insert"), (valor = v), b),
      update: (v: unknown) => ((op = "update"), (valor = v), b),
      delete: () => ((op = "delete"), b),
      upsert: (v: unknown, o?: { onConflict?: string }) => (
        (op = "upsert"), (valor = v), (onConflict = (o?.onConflict ?? "id").split(",")), b
      ),
      eq: (c: string, v: unknown) => (filtros.push((f) => f[c] === v), b),
      in: (c: string, v: unknown[]) => (filtros.push((f) => v.includes(f[c])), b),
      is: (c: string, v: unknown) => (filtros.push((f) => (v === null ? f[c] == null : f[c] === v)), b),
      gte: (c: string, v: unknown) => (filtros.push((f) => String(f[c]) >= String(v)), b),
      lte: (c: string, v: unknown) => (filtros.push((f) => String(f[c]) <= String(v)), b),
      not: (c: string, _o: string, v: string) => {
        const lista = v.replace(/[()]/g, "").split(",");
        filtros.push((f) => !lista.includes(String(f[c])));
        return b;
      },
      order: () => b,
      limit: (n: number) => ((limite = n), b),
      single: () => ((modo = "single"), b),
      maybeSingle: () => ((modo = "maybe"), b),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(ejecutar()).then(ok, ko),
    };
    const ejecutar = () => {
      const fallo = this.fallos.find((x) => x.tabla === tabla && x.op === op);
      if (fallo) return { data: null, error: fallo.error, count: null };
      const filas = (this.t[tabla] ??= []);
      const coincide = (f: Fila) => filtros.every((p) => p(f));
      let out: Fila[] = [];
      if (op === "select") {
        out = filas.filter(coincide).map((f) => this.embebido(tabla, f, cols));
        if (limite != null) out = out.slice(0, limite);
        if (cuenta) return { data: null, error: null, count: out.length };
      } else {
        this.escrituras++;
        if (op === "insert" || op === "upsert") {
          for (const v of (Array.isArray(valor) ? valor : [valor]) as Fila[]) {
            const nueva = { ...v };
            if (op === "upsert") {
              const ya = filas.find((f) => onConflict.every((c) => f[c] === nueva[c]));
              if (ya) {
                Object.assign(ya, nueva);
                out.push({ ...ya });
                continue;
              }
            }
            if (tabla !== "mesocycle_discipline_intent" && nueva.id == null) nueva.id = `${tabla}-${++this.n}`;
            filas.push(nueva);
            out.push({ ...nueva });
          }
        } else if (op === "update") {
          for (const f of filas.filter(coincide)) {
            Object.assign(f, valor as Fila);
            out.push({ ...f });
          }
        } else {
          for (const f of filas.filter(coincide)) this.borrar(tabla, f);
        }
        if (!conRetorno) return { data: null, error: null };
      }
      if (modo === "single") return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { code: "PGRST116", message: "no rows" } };
      if (modo === "maybe") return { data: out[0] ?? null, error: null };
      return { data: out, error: null };
    };
    return b;
  }

  private embebido(tabla: string, f: Fila, cols: string): Fila {
    const r = { ...f };
    if (tabla === "mesocycles" && cols.includes("training_phases")) {
      r.training_phases = { code: this.t.training_phases!.find((p) => p.id === f.phase_id)?.code };
    }
    if (tabla === "periodizations" && cols.includes("athlete_groups")) {
      r.athlete_groups = this.t.athlete_groups!.find((g) => g.id === f.group_id) ?? null;
    }
    return r;
  }
}

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

/** El borrador del entrenador: 15 semanas en 3 bloques, con casillas a mano y en blanco. */
function borradorDelEntrenador(): BorradorDelMapa {
  let b = ok(borradorEnBlanco("2026-10-19", "2027-01-31"));
  b = ok(dividirBloque(b, 0, 6));
  b = ok(dividirBloque(b, 1, 6)); // 6 + 6 + 3
  b = ok(ponerObjetivo(b, 0, "Base"));
  b = ok(ponerObjetivo(b, 1, "Duatlón"));
  b = ok(ponerCasilla(b, 0, "natacion", { zona_foco: "Z4", carga: "sin_carga" }));
  b = ok(ponerCasilla(b, 1, "carrera", { fase: "especifico", zona_foco: "Z5", nota: "series en pista" }));
  b = ok(ponerCasilla(b, 1, "natacion", null));
  return b;
}

async function crear(bd: Bd, b = borradorDelEntrenador()) {
  const r = await crearPlanDelGrupo(bd.cliente(), "g1", { borrador: b, nombre: "Adarraga 26-27" });
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

/* -------------------------------------------------------------------------- */

describe("crear el plan del grupo desde el borrador", () => {
  it("escribe exactamente sus bloques, sus semanas y sus casillas", async () => {
    const bd = new Bd();
    const r = await crear(bd);
    expect(r.semanas).toBe(15);
    expect(r.aviso).toBeNull();
    const plan = bd.t.periodizations![0]!;
    expect(plan).toMatchObject({ group_id: "g1", athlete_id: null, name: "Adarraga 26-27", start_date: "2026-10-19", end_date: "2027-01-31" });
    const mesos = bd.t.mesocycles!;
    expect(mesos.map((m) => [m.start_date, m.end_date, m.coach_block_objective])).toEqual([
      ["2026-10-19", "2026-11-29", "Base"],
      ["2026-11-30", "2027-01-10", "Duatlón"],
      ["2027-01-11", "2027-01-31", null],
    ]);
    // La fase guardada: la que él puso (específico en carrera) o base; nunca la del motor.
    expect(mesos.map((m) => m.phase_id)).toEqual([1, 2, 1]);
    expect(bd.t.microcycles).toHaveLength(15);
    // Casillas: bloque 1 con fila para los cuatro (natación a mano); bloque 2 sin natación; bloque 3 en blanco = sin filas.
    const filas = bd.t.mesocycle_discipline_intent!;
    expect(filas.filter((f) => f.mesocycle_id === mesos[0]!.id).map((f) => f.discipline_code)).toEqual(["natacion", "ciclismo", "carrera", "gimnasio"]);
    expect(filas.find((f) => f.mesocycle_id === mesos[0]!.id && f.discipline_code === "natacion")).toMatchObject({ focus_zone: "Z4", load_mode: "sin_carga" });
    expect(filas.filter((f) => f.mesocycle_id === mesos[1]!.id).map((f) => f.discipline_code)).toEqual(["ciclismo", "carrera", "gimnasio"]);
    expect(filas.find((f) => f.mesocycle_id === mesos[1]!.id && f.discipline_code === "carrera")).toMatchObject({
      phase_code: "especifico",
      focus_zone: "Z5",
      intent_text: "series en pista",
    });
    expect(filas.filter((f) => f.mesocycle_id === mesos[2]!.id)).toEqual([]);
  });

  it("lo que se escribe se lee igual en el mapa (ida y vuelta)", async () => {
    const bd = new Bd();
    const b = borradorDelEntrenador();
    const r = await crear(bd, b);
    const p = bd.t.periodizations!.find((x) => x.id === r.planId)!;
    const leido = await leerPlanDelMapa(bd.cliente(), p as never, []);
    expect(leido!.guardado.bloques.map((x) => x.tipos)).toEqual(b.bloques.map((x) => x.tipos));
  });

  it("no crea uno que se solape con otro plan del grupo", async () => {
    const bd = new Bd();
    await crear(bd);
    const r = await crearPlanDelGrupo(bd.cliente(), "g1", { borrador: borradorDelEntrenador() });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/Se solapa con «Adarraga 26-27»/);
  });

  it("sin la migración de las casillas: crea los bloques y dice que falta aplicar un cambio", async () => {
    const bd = new Bd();
    bd.fallos.push({ tabla: "mesocycle_discipline_intent", op: "upsert", error: { code: "42501", message: "new row violates row-level security policy" } });
    const r = await crear(bd);
    expect(r.aviso).toBe(MENSAJE_CASILLAS_PENDIENTE);
    expect(bd.t.mesocycles).toHaveLength(3);
  });

  it("si fallan las semanas, no deja nada a medias", async () => {
    const bd = new Bd();
    bd.fallos.push({ tabla: "microcycles", op: "insert", error: { code: "23505", message: "duplicado" } });
    const r = await crearPlanDelGrupo(bd.cliente(), "g1", { borrador: borradorDelEntrenador() });
    expect(r.ok).toBe(false);
    expect(bd.t.periodizations).toEqual([]);
    expect(bd.t.mesocycles).toEqual([]);
  });
});

describe("cambiar los bloques de un plan que ya existe", () => {
  async function conPlan() {
    const bd = new Bd();
    const r = await crear(bd);
    // Un hueco del grupo en la semana 2 (26-oct).
    const s2 = bd.t.microcycles!.find((m) => m.week_start === "2026-10-26")!;
    bd.t.group_plan_slots!.push({ id: "h1", periodization_id: r.planId, microcycle_id: s2.id, borrado_en: null });
    const p = bd.t.periodizations![0]!;
    const leido = await leerPlanDelMapa(bd.cliente(), p as never, []);
    return { bd, planId: r.planId, guardado: leido!.guardado };
  }

  it("la vista previa NO escribe nada", async () => {
    const { bd, planId } = await conPlan();
    const antes = bd.escrituras;
    const { borradorDesdeGuardado } = await import("@/lib/periodization/mapa-temporada/cambios-de-bloques");
    const leido = await leerPlanDelMapa(bd.cliente(), bd.t.periodizations![0] as never, []);
    const b = ok(moverLimite(borradorDesdeGuardado(leido!.guardado), 0, 2));
    const v = await vistaPreviaDeBloques(bd.cliente(), planId, b);
    expect(v.ok).toBe(true);
    expect(v.ok && v.data.frases.length).toBeGreaterThan(0);
    expect(bd.escrituras).toBe(antes);
  });

  it("mover un límite conserva las semanas y sus huecos; deshacer deja todo como estaba", async () => {
    const { bd, planId, guardado } = await conPlan();
    const { borradorDesdeGuardado } = await import("@/lib/periodization/mapa-temporada/cambios-de-bloques");
    const idsSemanas = bd.t.microcycles!.map((m) => m.id).sort();
    const antesMesos = bd.t.microcycles!.map((m) => [m.id, m.mesocycle_id]);
    const b = ok(moverLimite(borradorDesdeGuardado(guardado), 0, -2)); // Base 4 sem, Duatlón 8
    const r = await guardarBloquesDelPlan(bd.cliente(), planId, b);
    if (!r.ok) throw new Error(r.error);
    expect(bd.t.microcycles!.map((m) => m.id).sort()).toEqual(idsSemanas);
    expect(bd.t.group_plan_slots).toHaveLength(1);
    const mesos = bd.t.mesocycles!;
    expect(mesos.map((m) => [m.start_date, m.end_date])).toEqual([
      ["2026-10-19", "2026-11-15"],
      ["2026-11-16", "2027-01-10"],
      ["2027-01-11", "2027-01-31"],
    ]);
    // Deshacer = guardar el borrador de antes.
    const d = await guardarBloquesDelPlan(bd.cliente(), planId, r.data.antes);
    if (!d.ok) throw new Error(d.error);
    expect(bd.t.microcycles!.map((m) => [m.id, m.mesocycle_id])).toEqual(antesMesos);
    expect(bd.t.mesocycles!.map((m) => m.end_date)).toEqual(["2026-11-29", "2027-01-10", "2027-01-31"]);
  });

  it("la descarga del bloque y una semana a mano se guardan (loading_pattern y microcycle_type) y se deshacen", async () => {
    const { bd, planId } = await conPlan();
    const { borradorDesdeGuardado } = await import("@/lib/periodization/mapa-temporada/cambios-de-bloques");
    const { alternarSemana, ponerPatron } = await import("@/lib/periodization/mapa-temporada/borrador");
    const ciclo = (bd.t.athlete_groups?.[0]?.recovery_cycle_weeks as number | null | undefined) ?? null;
    const leido = await leerPlanDelMapa(bd.cliente(), bd.t.periodizations![0] as never, []);
    const inicial = borradorDesdeGuardado(leido!.guardado, ciclo);
    const tiposAntes = bd.t.microcycles!.map((m) => [m.week_start, m.microcycle_type]);
    // Base sin descarga, y la 2ª semana del Duatlón (7-dic) a descarga.
    let b = ok(ponerPatron(inicial, 0, "sin"));
    b = ok(alternarSemana(b, "2026-12-07", false));
    const v = await vistaPreviaDeBloques(bd.cliente(), planId, b);
    expect(v.ok && v.data.frases.some((f) => f.includes("Sin descarga"))).toBe(true);
    expect(v.ok && v.data.frases).toContain("Semana del 7 dic: descarga.");
    const r = await guardarBloquesDelPlan(bd.cliente(), planId, b);
    if (!r.ok) throw new Error(r.error);
    const base = bd.t.mesocycles!.find((m) => m.start_date === "2026-10-19")!;
    expect(base.loading_pattern).toBe("custom");
    const semanasBase = bd.t.microcycles!.filter((m) => m.mesocycle_id === base.id);
    expect(semanasBase.some((m) => m.microcycle_type === "REC")).toBe(false);
    expect(bd.t.microcycles!.find((m) => m.week_start === "2026-12-07")!.microcycle_type).toBe("REC");
    // Releído, el mapa lo enseña igual: Base «sin descarga» y esa semana a mano.
    const releido = await leerPlanDelMapa(bd.cliente(), bd.t.periodizations![0] as never, []);
    const vuelta = borradorDesdeGuardado(releido!.guardado, ciclo);
    expect(vuelta.bloques[0]!.patron).toBe("sin");
    expect(vuelta.semanas_a_mano?.["2026-12-07"]).toBe("REC");
    // Deshacer.
    const d = await guardarBloquesDelPlan(bd.cliente(), planId, r.data.antes);
    if (!d.ok) throw new Error(d.error);
    expect(bd.t.microcycles!.map((m) => [m.week_start, m.microcycle_type])).toEqual(tiposAntes);
    expect(bd.t.mesocycles!.find((m) => m.start_date === "2026-10-19")!.loading_pattern ?? null).toBeNull();
  });

  it("dividir y luego deshacer: el bloque nuevo desaparece y sus semanas vuelven", async () => {
    const { bd, planId, guardado } = await conPlan();
    const { borradorDesdeGuardado } = await import("@/lib/periodization/mapa-temporada/cambios-de-bloques");
    const b = ok(dividirBloque(borradorDesdeGuardado(guardado), 1, 3));
    const r = await guardarBloquesDelPlan(bd.cliente(), planId, b);
    if (!r.ok) throw new Error(r.error);
    expect(bd.t.mesocycles).toHaveLength(4);
    // El nuevo hereda la copia de las casillas del que se dividió.
    const nuevo = bd.t.mesocycles!.find((m) => m.start_date === "2026-12-21")!;
    expect(bd.t.mesocycle_discipline_intent!.filter((f) => f.mesocycle_id === nuevo.id).map((f) => f.discipline_code)).toEqual([
      "ciclismo",
      "carrera",
      "gimnasio",
    ]);
    const d = await guardarBloquesDelPlan(bd.cliente(), planId, r.data.antes);
    if (!d.ok) throw new Error(d.error);
    expect(bd.t.mesocycles).toHaveLength(3);
    expect(bd.t.microcycles).toHaveLength(15);
    expect(bd.t.mesocycle_discipline_intent!.some((f) => f.mesocycle_id === nuevo.id)).toBe(false);
  });

  it("acortar el plan quitando una semana con huecos se bloquea y no escribe", async () => {
    const { bd, planId, guardado } = await conPlan();
    const { borradorDesdeGuardado } = await import("@/lib/periodization/mapa-temporada/cambios-de-bloques");
    const b = ok(cambiarFin(borradorDesdeGuardado(guardado), "2026-10-25"));
    const antes = bd.escrituras;
    const r = await guardarBloquesDelPlan(bd.cliente(), planId, b);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/1 hueco del plan del grupo.*quítalo antes/);
    expect(bd.escrituras).toBe(antes);
  });

  it("alargar añade semanas al último bloque y mueve el fin del plan", async () => {
    const { bd, planId, guardado } = await conPlan();
    const { borradorDesdeGuardado } = await import("@/lib/periodization/mapa-temporada/cambios-de-bloques");
    const b = ok(cambiarFin(borradorDesdeGuardado(guardado), shiftIso("2027-01-31", 14)));
    const r = await guardarBloquesDelPlan(bd.cliente(), planId, b);
    if (!r.ok) throw new Error(r.error);
    expect(bd.t.microcycles).toHaveLength(17);
    expect(bd.t.periodizations![0]!.end_date).toBe("2027-02-14");
  });
});

describe("deshacer la creación", () => {
  it("borra el plan recién creado (con sus huecos, avisados)", async () => {
    const bd = new Bd();
    const r = await crear(bd);
    bd.t.group_plan_slots!.push({ id: "h1", periodization_id: r.planId, microcycle_id: bd.t.microcycles![0]!.id, borrado_en: null });
    const antes = await antesDeDeshacerCreacion(bd.cliente(), r.planId);
    expect(antes.ok && antes.data).toEqual({ huecos: 1, nombre: "Adarraga 26-27" });
    const d = await deshacerCreacionDelPlan(bd.cliente(), r.planId);
    expect(d.ok).toBe(true);
    expect(bd.t.periodizations).toEqual([]);
    expect(bd.t.mesocycles).toEqual([]);
    expect(bd.t.microcycles).toEqual([]);
    expect(bd.t.group_plan_slots).toEqual([]);
  });

  it("no lo borra si ya se aplicó a los atletas", async () => {
    const bd = new Bd();
    const r = await crear(bd);
    bd.t.group_plan_applications!.push({ id: "a1", periodization_id: r.planId });
    const d = await deshacerCreacionDelPlan(bd.cliente(), r.planId);
    expect(d.ok).toBe(false);
    expect(bd.t.periodizations).toHaveLength(1);
  });
});
