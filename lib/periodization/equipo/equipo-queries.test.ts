/**
 * La lectura del equipo, con un cliente de guion: compone atletas, grupo,
 * planes y estructura en filas; un atleta sin plan sale igual; los de prueba
 * se ocultan; y un fallo de lectura va a `lecturasCaidas` (nunca se confunde
 * con «no tiene plan»).
 */
import { describe, expect, it, vi } from "vitest";

// Las mini semanas son otra lectura (fail-soft, con su test); aquí se cuenta la estructura.
vi.mock("@/lib/periodization/mini-semana-queries", () => ({ leerMiniSemanasParaElMapa: async () => new Map() }));

import { shiftIso } from "@/lib/periodization/utils";
import { leerEquipo } from "./equipo-queries";

type Respuesta = { data?: unknown; error?: { code?: string; message: string } | null };

/** Cliente que responde por tabla, ignorando los filtros (la RLS y los `in` los hace la base). */
function cliente(porTabla: Record<string, Respuesta | (() => Respuesta)>) {
  const consultadas: string[] = [];
  return {
    consultadas,
    from: (tabla: string) => {
      consultadas.push(tabla);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "gte", "lte", "order", "not", "is", "limit"]) b[m] = () => b;
      b.then = (ok: (v: unknown) => unknown) => {
        const r = porTabla[tabla];
        const v = typeof r === "function" ? r() : r;
        return Promise.resolve({ data: [], error: null, ...v }).then(ok);
      };
      return b;
    },
  };
}

const FICHA = (id: string, nombre: string, horas: number) => ({
  id,
  first_name: nombre,
  last_name: "Prueba",
  modality: "triathlon",
  weekly_hours_target: horas,
  max_weekly_hours: null,
  includes_gym: true,
  birthdate: null,
  recovery_cycle_weeks: 3,
});

const HOY = "2026-10-21";

/** Un plan de 4 semanas desde el 19-oct con un solo bloque «base». */
function datosDelPlan() {
  const semanas = Array.from({ length: 4 }, (_, i) => ({
    id: `s${i}`,
    mesocycle_id: "m1",
    week_start: shiftIso("2026-10-19", 7 * i),
    microcycle_type: "CARGA",
  }));
  return {
    periodizations: { data: [{ id: "p1", name: "Ironman 2027", start_date: "2026-10-19", end_date: "2026-11-15", athlete_id: "a1", recovery_cycle_weeks_override: null }] },
    mesocycles: {
      data: [
        {
          id: "m1",
          periodization_id: "p1",
          start_date: "2026-10-19",
          end_date: "2026-11-15",
          order_index: 0,
          phase_id: 1,
          coach_block_objective: "Base aeróbica",
          weekly_hours_target: null,
          loading_pattern: null,
          coach_block_mode: null,
          coach_limiter_discipline: null,
          coach_block_adjusted: false,
        },
      ],
    },
    training_phases: { data: [{ id: 1, code: "base" }] },
    microcycles: { data: semanas },
    mesocycle_discipline_intent: { data: [] },
  };
}

const ATLETAS = { data: [FICHA("a1", "Ana", 8), FICHA("a2", "Luis", 6), FICHA("a3", "Prueba", 5)] };

describe("leerEquipo", () => {
  it("una fila por atleta: el que tiene plan con sus semanas, el que no con la fila vacía, y el grupo", async () => {
    const c = cliente({
      athletes: ATLETAS,
      ...datosDelPlan(),
      athlete_group_members: {
        data: [{ athlete_id: "a1", group_id: "g1", ciclo_propio: false, dias_horas_propios: false, athlete_groups: { id: "g1", name: "Adarraga", color: "azul", recovery_cycle_weeks: null, available_days: null, weekly_hours_target: null } }],
      },
    });
    const r = await leerEquipo(c, { hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(r.lecturasCaidas).toEqual([]);
    expect(r.filas.map((f) => f.atleta.nombre)).toEqual(["Ana Prueba", "Luis Prueba", "Prueba Prueba"]);
    const ana = r.filas[0]!;
    expect(ana.grupo).toEqual({ id: "g1", nombre: "Adarraga" });
    expect(Object.keys(ana.celdas)).toEqual(["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"]);
    expect(ana.celdas["2026-10-19"]).toMatchObject({ bloque: "Base aeróbica", inicioDeBloque: true, planId: "p1" });
    expect(ana.celdas["2026-10-19"]!.horas).toBeGreaterThan(0);
    expect(ana.planAbierto).toEqual({ id: "p1", nombre: "Ironman 2027" });
    const luis = r.filas[1]!;
    expect(luis).toMatchObject({ planAbierto: null, celdas: {}, planes: [] });
  });

  it("oculta a los atletas de prueba salvo que se pidan, y lo cuenta", async () => {
    const guion = { athletes: ATLETAS, ...datosDelPlan() };
    const sin = await leerEquipo(cliente(guion), { hoy: HOY, incluirDePrueba: false, idsDePrueba: new Set(["a3"]) });
    expect(sin.filas.map((f) => f.atleta.id)).toEqual(["a1", "a2"]);
    expect(sin.ocultosDePrueba).toBe(1);
    const con = await leerEquipo(cliente(guion), { hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set(["a3"]) });
    expect(con.filas.map((f) => f.atleta.id)).toEqual(["a1", "a2", "a3"]);
    expect(con.ocultosDePrueba).toBe(0);
  });

  it("los de prueba se quitan ANTES de leer sus planes: si todos lo son, no se pregunta por planes", async () => {
    const c = cliente({ athletes: { data: [FICHA("a3", "Prueba", 5)] }, ...datosDelPlan() });
    const r = await leerEquipo(c, { hoy: HOY, incluirDePrueba: false, idsDePrueba: new Set(["a3"]) });
    expect(r.filas).toEqual([]);
    expect(r.ocultosDePrueba).toBe(1);
    expect(c.consultadas).toEqual(["athletes"]);
  });

  it("sin atletas de prueba ocultos (solo inactivos, o ninguno), `ocultosDePrueba` es 0", async () => {
    const r = await leerEquipo(cliente({ athletes: { data: [] } }), { hoy: HOY, incluirDePrueba: false, idsDePrueba: new Set(["a3"]) });
    expect(r.ocultosDePrueba).toBe(0);
  });

  it("la estructura de todos los planes en tanda: las fases UNA vez, no una por plan", async () => {
    const datos = datosDelPlan();
    const dosPlanes = {
      ...datos,
      periodizations: {
        data: [
          ...(datos.periodizations.data as Array<Record<string, unknown>>),
          { id: "p2", name: "Maratón", start_date: "2026-10-19", end_date: "2026-11-15", athlete_id: "a2", recovery_cycle_weeks_override: null },
        ],
      },
    };
    const c = cliente({ athletes: ATLETAS, ...dosPlanes });
    await leerEquipo(c, { hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(c.consultadas.filter((t) => t === "training_phases")).toHaveLength(1);
    expect(c.consultadas.filter((t) => t === "mesocycles")).toHaveLength(1);
    expect(c.consultadas.filter((t) => t === "microcycles")).toHaveLength(1);
  });

  it("si no se pueden leer los grupos, lo dice (no enseña a todos «sin grupo» como si fuera verdad)", async () => {
    const c = cliente({ athletes: ATLETAS, ...datosDelPlan(), athlete_group_members: { error: { code: "57014", message: "statement timeout" } } });
    const r = await leerEquipo(c, { hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(r.lecturasCaidas).toContain("Los grupos de tus atletas");
  });

  it("si no se supo qué atletas son de prueba, no oculta a nadie y lo dice", async () => {
    const r = await leerEquipo(cliente({ athletes: ATLETAS, ...datosDelPlan() }), { hoy: HOY, incluirDePrueba: false, idsDePrueba: null });
    expect(r.filas).toHaveLength(3);
    expect(r.lecturasCaidas).toContain("Qué atletas son de prueba");
  });

  it("si no se pueden leer los planes, lo dice y no los da por inexistentes", async () => {
    const c = cliente({ athletes: ATLETAS, periodizations: { error: { code: "57014", message: "statement timeout" } } });
    const r = await leerEquipo(c, { hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(r.lecturasCaidas).toEqual(["Los planes de tus atletas"]);
    expect(r.filas).toHaveLength(3);
  });

  it("si no se puede leer la estructura de un plan, nombra el plan y el atleta", async () => {
    const c = cliente({ athletes: ATLETAS, ...datosDelPlan(), mesocycles: { error: { code: "57014", message: "statement timeout" } } });
    const r = await leerEquipo(c, { hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(r.lecturasCaidas).toEqual(["El plan «Ironman 2027» de Ana Prueba"]);
    expect(r.filas.find((f) => f.atleta.id === "a1")!.celdas).toEqual({});
  });

  it("si no se pueden leer los atletas, no hay filas y lo dice", async () => {
    const r = await leerEquipo(cliente({ athletes: { error: { code: "57014", message: "statement timeout" } } }), { hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(r).toEqual({ hoy: HOY, filas: [], lecturasCaidas: ["Tus atletas"], ocultosDePrueba: 0 });
  });

  it("sin atletas no pregunta por planes", async () => {
    const c = cliente({ athletes: { data: [] } });
    const r = await leerEquipo(c, { hoy: HOY, incluirDePrueba: true, idsDePrueba: new Set() });
    expect(r.filas).toEqual([]);
    expect(c.consultadas).toEqual(["athletes"]);
  });
});
