/**
 * El marco que él acepta en el editor (`lib/workouts/marco-del-entreno.ts`)
 * llega a lo que se publica en intervals.icu y al reloj, y a lo que se copia:
 * un Libre con su marco publica el calentamiento, la principal con sus
 * recuperaciones y la vuelta, y su duración es la suma.
 */
import { describe, expect, it } from "vitest";

import { assignmentToIcuEvent } from "@/lib/publish/icu-payload";
import { medirNotacion } from "@/lib/publish/medir-notacion";
import { entrenoDeAsignacion } from "@/lib/publish/piezas-de-asignacion";
import { sesionDeAsignacionParaPegar, sesionesDeHuecos } from "@/lib/publish/sesion-para-pegar";
import { marcoAGuardar, proponerMarco } from "@/lib/workouts/marco-del-entreno";
import type { AssignmentRow } from "@/lib/periodization/queries";

function libre(custom: string, marco: AssignmentRow["marco_editado"], plannedS: number | null = null): AssignmentRow {
  return {
    id: "a-1",
    microcycle_id: "mc-1",
    scheduled_date: "2026-10-27",
    scheduled_time: null,
    workout_id: null,
    session_id: null,
    custom_description: custom,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    planned_duration_s: plannedS,
    session: null,
    workout: null,
    marco_editado: marco,
  } as unknown as AssignmentRow;
}

const MARCO_RODILLO = marcoAGuardar(proponerMarco({ disciplina: "ciclismo", texto: "4x22' faciles", planificado: 6000 })!);

describe("un Libre con su marco aceptado", () => {
  it("se compone en tres partes: calentamiento, la principal y la vuelta", () => {
    const e = entrenoDeAsignacion({ assignment: libre("Ciclismo · Rodillo\n4x22' faciles", MARCO_RODILLO) });
    expect(e?.discipline).toBe("ciclismo");
    expect(e?.titulo).toBe("Ciclismo · Rodillo");
    expect(e?.piezas.map((p) => [p.parte, p.notacion])).toEqual([
      ["warmup", "5′ progresivo Z1 a Z2"],
      ["main", "4x22' faciles"],
      ["cooldown", "7′ Z1"],
    ]);
  });

  it("llega a intervals.icu con sus pasos y la duración de la suma (1:40)", () => {
    const ev = assignmentToIcuEvent(libre("Ciclismo · Rodillo\n4x22' faciles", MARCO_RODILLO, 6000), null, { medir: medirNotacion });
    expect(ev?.moving_time).toBe(6000);
    expect(ev?.description).toContain("5′ progresivo Z1 a Z2");
    expect(ev?.description).toContain("7′ Z1");
  });

  it("la recuperación aceptada va escrita detrás de la serie, y cuenta en el reloj", () => {
    const marco = { antes: ["15′ progresivo Z1 a Z2"], despues: ["10′ Z1"], recuperacion: "r=2′ Z1" };
    const a = libre("Ciclismo\n6x4' Z4", marco);
    const e = entrenoDeAsignacion({ assignment: a });
    expect(e?.piezas.find((p) => p.parte === "main")?.notacion).toBe("6x4' Z4 r=2′ Z1");
    const ev = assignmentToIcuEvent(a, null, { medir: medirNotacion });
    expect(ev?.moving_time).toBe((15 + 6 * 6 + 10) * 60);
  });

  it("y se copia entera para pegar", () => {
    const s = sesionDeAsignacionParaPegar(libre("Ciclismo · Rodillo\n4x22' faciles", MARCO_RODILLO), null);
    expect(s?.descripcion).toContain("5′ progresivo Z1 a Z2");
    expect(s?.descripcion).toContain("4x22' faciles");
    expect(s?.descripcion).toContain("7′ Z1");
  });

  it("sin marco, o con el marco vacío, lo de siempre: el texto, sin piezas inventadas", () => {
    expect(entrenoDeAsignacion({ assignment: libre("Ciclismo\n4x22' faciles", null) })).toBeNull();
    const vacio = entrenoDeAsignacion({ assignment: libre("Ciclismo\n4x22' faciles", { antes: [], despues: [] }) });
    expect(vacio?.piezas.map((p) => p.parte)).toEqual(["main"]);
  });

  it("un hueco de texto del grupo con su marco se copia con él", () => {
    const [s] = sesionesDeHuecos(
      [{ clave: "h1", fecha: "2026-10-27", disciplina: "ciclismo", titulo: null, principal: "4x22' faciles", workoutId: null, marcoEditado: MARCO_RODILLO }],
      new Map(),
    );
    expect(s!.descripcion).toContain("5′ progresivo Z1 a Z2");
    expect(s!.descripcion).toContain("7′ Z1");
  });
});
