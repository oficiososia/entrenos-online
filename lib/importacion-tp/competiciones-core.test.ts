import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "./bd-falsa";
import {
  borrarCompeticiones,
  fechasDeCarrerasDelAtleta,
  guardarCompeticiones,
  PRIORIDAD_DEL_HISTORICO,
  selloDeImportacion,
  type CompeticionAGuardar,
} from "./competiciones-core";
import { guardarCompeticionesEnOrden } from "./competiciones-en-orden";

// Ids y nombres INVENTADOS.
const COACH = "coach-1";
const IMP = "imp-1";

const triatlon: CompeticionAGuardar = { dia: "2025-06-15", tipo: "triatlon", duracionMin: 59, tramos: "N-B-C", confianza: "alta" };
const diezK: CompeticionAGuardar = { dia: "2026-06-07", tipo: "carrera_a_pie", duracionMin: 32, tramos: "C", confianza: "alta" };
const cincoK: CompeticionAGuardar = { dia: "2026-02-08", tipo: "carrera_a_pie", duracionMin: 15, tramos: "C", confianza: "media" };

function baseDeDatos(extra: Record<string, Array<Record<string, unknown>>> = {}): BdFalsa {
  return new BdFalsa({
    athletes: [
      { id: "a1", coach_id: COACH, first_name: "Ana", last_name: "Muestra" },
      { id: "ajeno", coach_id: "otro", first_name: "Cleo", last_name: "Vidal" },
    ],
    tp_importaciones: [
      { id: IMP, coach_id: COACH, deshecha_at: null },
      { id: "imp-vieja", coach_id: COACH, deshecha_at: "2026-10-01T00:00:00Z" },
    ],
    carreras: [],
    athlete_goal_events: [],
    ...extra,
  });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("guardarCompeticiones", () => {
  it("cada una entra como carrera del entrenador (alta 'importacion', con el sello) y el atleta, apuntado con prioridad C", async () => {
    const bd = baseDeDatos();
    const r = await guardarCompeticiones(bd.cliente(), COACH, IMP, "a1", [diezK, triatlon]);
    expect(r).toEqual({ ok: true, guardadas: 2, yaEstaban: 0 });

    const carreras = bd.filas("carreras");
    expect(carreras.map((c) => [c.fecha, c.nombre, c.deporte, c.alta, c.alta_detalle, c.coach_id])).toEqual([
      ["2025-06-15", "Triatlón (de TrainingPeaks)", "triathlon", "importacion", selloDeImportacion(IMP), COACH],
      ["2026-06-07", "Carrera a pie (de TrainingPeaks)", "run", "importacion", selloDeImportacion(IMP), COACH],
    ]);
    const parts = bd.filas("athlete_goal_events");
    expect(parts.map((p) => [p.athlete_id, p.priority, p.event_date, p.carrera_id])).toEqual([
      ["a1", "C", "2025-06-15", carreras[0].id],
      ["a1", "C", "2026-06-07", carreras[1].id],
    ]);
    expect(PRIORIDAD_DEL_HISTORICO).toBe("C");
  });

  it("casa por fecha: si ese día ya tiene una carrera (suya, también una baja), no crea otra", async () => {
    const bd = baseDeDatos({
      carreras: [{ id: "c-suya", coach_id: COACH, nombre: "Su 10K", fecha: "2026-06-07", alta: "calendario" }],
      athlete_goal_events: [
        { id: "p1", athlete_id: "a1", carrera_id: "c-suya", event_date: "2026-06-07", name: "Su 10K", priority: "A", participa: true },
        { id: "p2", athlete_id: "a1", carrera_id: "c-otra", event_date: "2025-06-15", name: "Otra", priority: "B", participa: false },
      ],
    });
    const r = await guardarCompeticiones(bd.cliente(), COACH, IMP, "a1", [triatlon, diezK, cincoK]);
    expect(r).toEqual({ ok: true, guardadas: 1, yaEstaban: 2 });
    expect(bd.filas("carreras").map((c) => c.fecha)).toEqual(["2026-06-07", "2026-02-08"]);
  });

  it("reimportar no duplica: la segunda vez todas «ya estaban»", async () => {
    const bd = baseDeDatos();
    await guardarCompeticiones(bd.cliente(), COACH, IMP, "a1", [triatlon, diezK]);
    const r = await guardarCompeticiones(bd.cliente(), COACH, IMP, "a1", [triatlon, diezK]);
    expect(r).toEqual({ ok: true, guardadas: 0, yaEstaban: 2 });
    expect(bd.filas("carreras")).toHaveLength(2);
    expect(bd.filas("athlete_goal_events")).toHaveLength(2);
  });

  it("dos del mismo día en la lista: una", async () => {
    const bd = baseDeDatos();
    const r = await guardarCompeticiones(bd.cliente(), COACH, IMP, "a1", [diezK, { ...diezK, confianza: "media" }]);
    expect(r.guardadas).toBe(1);
  });

  it("ni en un atleta ajeno, ni en una importación ajena o deshecha", async () => {
    const bd = baseDeDatos();
    expect((await guardarCompeticiones(bd.cliente(), COACH, IMP, "ajeno", [diezK])).ok).toBe(false);
    expect((await guardarCompeticiones(bd.cliente(), "otro", IMP, "ajeno", [diezK])).ok).toBe(false);
    expect((await guardarCompeticiones(bd.cliente(), COACH, "imp-vieja", "a1", [diezK])).ok).toBe(false);
    expect(bd.filas("carreras")).toEqual([]);
  });

  it("si apuntar falla, la carrera recién creada no se queda suelta y se dice cuál", async () => {
    const bd = baseDeDatos();
    bd.fallar("athlete_goal_events", "insert", { message: "sin permiso" });
    const r = await guardarCompeticiones(bd.cliente(), COACH, IMP, "a1", [triatlon]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("2025-06-15");
    expect(bd.filas("carreras")).toEqual([]);
  });
});

describe("fechasDeCarrerasDelAtleta", () => {
  it("las suyas (también las bajas), sin repetir y en orden", async () => {
    const bd = baseDeDatos({
      athlete_goal_events: [
        { id: "p1", athlete_id: "a1", carrera_id: "c1", event_date: "2026-06-07", participa: true },
        { id: "p2", athlete_id: "a1", carrera_id: "c2", event_date: "2025-06-15", participa: false },
        { id: "p3", athlete_id: "otro", carrera_id: "c3", event_date: "2025-01-01", participa: true },
      ],
    });
    expect(await fechasDeCarrerasDelAtleta(bd.cliente(), "a1")).toEqual({ ok: true, fechas: ["2025-06-15", "2026-06-07"] });
  });
});

describe("borrarCompeticiones (deshacer)", () => {
  it("borra las de su sello y deja las que ya se usan (un plan, más gente) y las de otra importación", async () => {
    const bd = baseDeDatos();
    await guardarCompeticiones(bd.cliente(), COACH, IMP, "a1", [triatlon, diezK, cincoK]);
    const deDia = (dia: string) => bd.filas("carreras").find((c) => c.fecha === dia)!;
    const [cTri, cDiez] = [deDia("2025-06-15"), deDia("2026-06-07")];
    // El entrenador ha usado dos: el 10K es la carrera de un plan y al triatlón ha apuntado a otra atleta.
    bd.filas("athlete_goal_events").find((p) => p.carrera_id === cDiez.id)!.periodization_id = "plan-1";
    bd.filas("athlete_goal_events").push({ id: "px", athlete_id: "a2", carrera_id: cTri.id, event_date: "2025-06-15", periodization_id: null });
    // Una de otra importación.
    bd.filas("carreras").push({ id: "c-otra", coach_id: COACH, nombre: "X", fecha: "2024-01-01", alta: "importacion", alta_detalle: selloDeImportacion("imp-2") });

    const r = await borrarCompeticiones(bd.cliente(), COACH, IMP);
    expect(r).toEqual({
      ok: true,
      borradas: 1,
      conservadas: [
        { nombre: "Triatlón (de TrainingPeaks)", fecha: "2025-06-15", motivo: "has apuntado a más gente" },
        { nombre: "Carrera a pie (de TrainingPeaks)", fecha: "2026-06-07", motivo: "es la carrera de un plan" },
      ],
    });
    expect(bd.filas("carreras").map((c) => c.fecha).sort()).toEqual(["2024-01-01", "2025-06-15", "2026-06-07"]);
    // La participación del 5K se fue con su carrera (la ON DELETE CASCADE).
    expect(bd.filas("athlete_goal_events").some((p) => p.event_date === "2026-02-08")).toBe(false);
  });

  it("sin nada de su sello no toca nada", async () => {
    const bd = baseDeDatos();
    expect(await borrarCompeticiones(bd.cliente(), COACH, IMP)).toEqual({ ok: true, borradas: 0, conservadas: [] });
  });
});

describe("guardarCompeticionesEnOrden", () => {
  it("atleta a atleta; si uno falla, para y dice con quién", async () => {
    const guardar = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, guardadas: 2, yaEstaban: 1 })
      .mockResolvedValueOnce({ ok: false, error: "se cayó", guardadas: 0, yaEstaban: 0 });
    const r = await guardarCompeticionesEnOrden(
      IMP,
      [
        { atletaId: "a1", nombre: "Ana Muestra", competiciones: [triatlon] },
        { atletaId: "a2", nombre: "Bea Soto", competiciones: [diezK] },
        { atletaId: "a3", nombre: "Cleo Vidal", competiciones: [cincoK] },
      ],
      guardar,
    );
    expect(guardar).toHaveBeenCalledTimes(2);
    expect(r.porAtleta.map((a) => [a.nombre, a.guardadas, a.yaEstaban])).toEqual([
      ["Ana Muestra", 2, 1],
      ["Bea Soto", 0, 0],
    ]);
    expect(r.parada?.mensaje).toBe("Se paró con Bea Soto: se cayó");
  });
});
