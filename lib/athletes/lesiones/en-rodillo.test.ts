import { describe, expect, it } from "vitest";

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { biciSoloEnRodillo, conLineaEnRodillo, fechasConBiciEnRodillo, LINEA_EN_RODILLO } from "@/lib/athletes/lesiones/en-rodillo";
import { etapaDesdeEstado, plantillaConFechas, plantillaDeEtapas, type InjuryStageRow } from "@/lib/athletes/lesiones/etapas";

// Hoy dentro de la aguda: las fechas previstas no se desplazan (nunca se pasa de etapa sola).
const HOY = "2026-10-05";

/** Una clavícula con las etapas de SU plantilla, empezando el 1-oct. */
function clavicula(material: { rodillo?: boolean } | null): AthleteInjuryRow {
  const etapas: InjuryStageRow[] = plantillaConFechas(plantillaDeEtapas("hueso", "clavicula", material), "2026-10-01").map((p, i) => ({
    ...etapaDesdeEstado({ id: `e${i + 1}`, injuryId: "cla", status: "activa", started_on: p.inicio_previsto, resolved_on: null }),
    orden: i + 1,
    etapa: p.etapa,
    inicio_previsto: p.inicio_previsto,
    inicio_real: i === 0 ? p.inicio_previsto : null,
    fin_previsto: p.fin_previsto,
    fin_real: null,
    restrictions: [...p.restrictions],
  }));
  return {
    id: "cla",
    athlete_id: "ath-1",
    body_zone: "clavicula",
    side: null,
    status: "activa",
    severity: null,
    title: null,
    notes: null,
    started_on: "2026-10-01",
    resolved_on: null,
    source: "coach",
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    etapas,
    etapa_actual_id: "e1",
  } as unknown as AthleteInjuryRow;
}

describe("bici solo en rodillo (clavícula, validado por el entrenador 24-oct-2026)", () => {
  it("CON rodillo: en aguda la bici va en rodillo (no se excluye)", () => {
    expect(biciSoloEnRodillo([clavicula({ rodillo: true })], "2026-10-25", HOY)).toBe(true);
  });

  it("SIN rodillo: no hay bici que marcar (la plantilla puso sin:ciclismo)", () => {
    expect(biciSoloEnRodillo([clavicula({ rodillo: false })], "2026-10-25", HOY)).toBe(false);
    expect(biciSoloEnRodillo([clavicula(null)], "2026-10-25", HOY)).toBe(false);
  });

  it("rige la etapa de ESA fecha: en la vuelta (tope Z2) ya no va en rodillo", () => {
    // aguda 3 sem + controlada 3 sem desde el 1-oct → la vuelta empieza el 12-nov.
    expect(biciSoloEnRodillo([clavicula({ rodillo: true })], "2026-11-11", HOY)).toBe(true);
    expect(biciSoloEnRodillo([clavicula({ rodillo: true })], "2026-11-12", HOY)).toBe(false);
  });

  it("si sin:ciclismo también rige, gana la exclusión", () => {
    const l = clavicula({ rodillo: true });
    l.etapas[0]!.restrictions.push("sin:ciclismo");
    expect(biciSoloEnRodillo([l], "2026-10-10", HOY)).toBe(false);
  });

  it("fechasConBiciEnRodillo: solo las fechas que lo llevan; sin lesiones, ninguna", () => {
    const fechas = ["2026-10-25", "2026-10-25", "2026-11-20"];
    expect([...fechasConBiciEnRodillo([clavicula({ rodillo: true })], fechas, HOY)]).toEqual(["2026-10-25"]);
    expect(fechasConBiciEnRodillo([], fechas, HOY).size).toBe(0);
  });

  it("la línea va arriba, una sola vez", () => {
    expect(conLineaEnRodillo("60' Z2")).toBe(`${LINEA_EN_RODILLO}\n\n60' Z2`);
    expect(conLineaEnRodillo("")).toBe(LINEA_EN_RODILLO);
    expect(conLineaEnRodillo("60' Z2 en rodillo")).toBe("60' Z2 en rodillo");
  });
});
