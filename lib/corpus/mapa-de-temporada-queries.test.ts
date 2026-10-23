import { describe, expect, it } from "vitest";

import { BdFalsa, type Fila } from "@/lib/importacion-tp/bd-falsa";
import { leerMapaDeTemporadaDeAtletas, leerTrainingPeaksParaElMapaDelGrupo } from "@/lib/corpus/mapa-de-temporada-queries";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SIN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PA = "11111111-1111-4111-8111-111111111111";
const PB = "22222222-2222-4222-8222-222222222222";

let n = 0;
function fila(perfil: string, dia: string, tipo: string, descripcion: string, h: string | null, m: string | null = null): Fila {
  n++;
  return {
    id: `f-${n}`,
    perfil_id: perfil,
    importacion_id: "imp",
    huella: `${perfil}|${dia}|${tipo}|${n}`,
    workout_day: dia,
    tipo,
    titulo: "",
    descripcion,
    duracion_planificada_h: h,
    distancia_planificada_m: m,
  };
}

/** Dos semanas iguales para los dos, y una tercera semana de A fuera de la ventana (la «referencia»). */
function sesiones(): Fila[] {
  const out: Fila[] = [];
  for (const [perfil, lunes] of [
    [PA, "2030-09-02"],
    [PA, "2030-09-09"],
    [PB, "2030-09-02"],
    [PB, "2030-09-09"],
  ] as const) {
    const d = (k: number) => `2030-09-${String(Number(lunes.slice(8)) + k).padStart(2, "0")}`;
    out.push(
      fila(perfil, d(0), "Swim", `2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa`, "0.55", "2000"),
      fila(perfil, d(1), "Bike", "", "1.5"),
      fila(perfil, d(2), "Run", `16'Z1 4x40" PROG 8x1'Z5/1'Z1 10'Z1`, "0.83"),
      fila(perfil, d(5), "Bike", "", "2.5"),
    );
  }
  out.push(fila(PA, "2030-06-02", "Run", "6x1000 Z4 r=2'", "0.9"));
  return out;
}

function bd(extra: Record<string, Fila[]> = {}) {
  return new BdFalsa({
    corpus_identidad: [
      { perfil_id: PA, athlete_id: A },
      { perfil_id: PB, athlete_id: B },
    ],
    corpus_sesiones: sesiones(),
    athlete_injuries: [],
    injury_stages: [],
    ...extra,
  });
}

describe("leerMapaDeTemporadaDeAtletas", () => {
  it("lee el corpus entero de cada atleta por su seudónimo, recorta la ventana y dice quién no tiene corpus", async () => {
    const r = await leerMapaDeTemporadaDeAtletas(bd().cliente(), { atletas: [B, A, SIN], desde: "2030-09-01", hasta: "2030-09-15" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sinCorpus).toEqual([SIN]);
    expect(r.lectura.sesiones).toHaveLength(16);
    expect(new Set(r.lectura.sesiones.map((s) => s.atleta))).toEqual(new Set([A, B]));
    // Los numeric de PostgREST llegan como texto: se leen como número.
    expect(r.lectura.sesiones.find((s) => s.disciplina === "natacion")!.volumen).toBe(2000);
    // La fila de junio no entra en la ventana pero sí en la referencia (el precedente).
    expect(r.lectura.familias.find((f) => f.disciplina === "carrera" && !f.sinTexto)!.precedente).not.toBeNull();
    expect(r.lectura.grupo[0]!.nucleo).toEqual([A, B]);
    expect(r.lesionesLeidas).toBe(true);
  });

  it("casa las lesiones del atleta (su id, sus fechas)", async () => {
    const lesion = {
      id: "les-1",
      athlete_id: B,
      body_zone: "rodilla",
      side: "der",
      status: "activa",
      severity: null,
      title: null,
      notes: null,
      started_on: "2030-08-01",
      resolved_on: null,
      source: "coach",
      created_at: "2030-08-01T00:00:00Z",
      updated_at: "2030-08-01T00:00:00Z",
      tejido: null,
      inicio: null,
      objetivo_gestion: null,
      etapa_actual_id: null,
      alta_prevista: null,
      nota_para_atleta: null,
    };
    const base = bd({ athlete_injuries: [lesion] });
    // B recorta la carrera de la segunda semana: posible restricción, cubierta por su lesión.
    const filas = base.filas("corpus_sesiones");
    const i = filas.findIndex((f) => f.perfil_id === PB && f.workout_day === "2030-09-11");
    filas[i] = { ...filas[i]!, descripcion: "", duracion_planificada_h: "0.3" };
    const r = await leerMapaDeTemporadaDeAtletas(base.cliente(), { atletas: [A, B], desde: "2030-09-01", hasta: "2030-09-15" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lectura.posiblesRestricciones.map((x) => [x.atleta, x.disciplina, x.explicadaPor])).toEqual([[B, "carrera", "les-1"]]);
  });

  it("un fallo al leer el corpus es un error dicho, nunca «no hay corpus»", async () => {
    const base = bd();
    base.fallar("corpus_sesiones", "select", { code: "57014", message: "timeout" });
    const r = await leerMapaDeTemporadaDeAtletas(base.cliente(), { atletas: [A], desde: "2030-09-01", hasta: "2030-09-15" });
    expect(r).toMatchObject({ ok: false, donde: "sesiones" });
  });

  it("sin la migración de lesiones, lee igual y lo dice", async () => {
    const base = bd();
    base.fallar("athlete_injuries", "select", { code: "42P01", message: 'relation "athlete_injuries" does not exist' });
    const r = await leerMapaDeTemporadaDeAtletas(base.cliente(), { atletas: [A, B], desde: "2030-09-01", hasta: "2030-09-15" });
    expect(r.ok && r.lesionesLeidas).toBe(false);
    expect(r.ok && r.lectura.sesiones.length).toBe(16);
  });
});

describe("leerTrainingPeaksParaElMapaDelGrupo", () => {
  const GRUPO = "99999999-9999-4999-8999-999999999999";
  it("lee a los miembros del grupo y devuelve lo que el mapa recibe", async () => {
    const base = bd({
      athlete_group_members: [
        { group_id: GRUPO, athlete_id: A },
        { group_id: GRUPO, athlete_id: B },
        { group_id: GRUPO, athlete_id: SIN },
        { group_id: "otro", athlete_id: "x" },
      ],
    });
    const r = await leerTrainingPeaksParaElMapaDelGrupo(base.cliente(), GRUPO, { desde: "2030-09-01", hasta: "2030-09-15" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.atletas, r.sinCorpus]).toEqual([3, 1]);
    expect(r.leido.semanas.map((s) => s.lunes)).toEqual(["2030-09-02", "2030-09-09"]);
    expect(r.leido.semanas[0]!.horas).toBeCloseTo(0.55 + 1.5 + 0.83 + 2.5, 1);
  });

  it("si no se pueden leer los miembros, se dice", async () => {
    const base = bd({ athlete_group_members: [] });
    base.fallar("athlete_group_members", "select", { code: "57014", message: "timeout" });
    const r = await leerTrainingPeaksParaElMapaDelGrupo(base.cliente(), GRUPO, { desde: "2030-09-01", hasta: "2030-09-15" });
    expect(r).toMatchObject({ ok: false, donde: "miembros" });
  });
});
