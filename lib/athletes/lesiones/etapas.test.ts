/**
 * Tests de etapas.ts — la lesión como objeto vivo: qué etapa rige en una fecha
 * (sin pasar nunca sola), el estado grueso derivado, «Pasar de etapa», «Dar
 * el alta» y las plantillas por tejido. Puro.
 */
import { describe, expect, it } from "vitest";

import {
  carreraDentroDeLaLesion,
  darElAlta,
  estadoDesdeEtapas,
  etapaDesdeEstado,
  etapaEnLaFecha,
  leerPolitica,
  pasarDeEtapa,
  plantillaConFechas,
  plantillaDeEtapas,
  tocaPreguntarSiPasa,
  umbralDeDolor,
  type InjuryStageRow,
} from "./etapas";

function etapa(orden: number, over: Partial<InjuryStageRow>): InjuryStageRow {
  return { ...etapaDesdeEstado({ id: `e${orden}`, injuryId: "i", status: "activa", started_on: null, resolved_on: null }), orden, inicio_real: null, ...over };
}

/** Aguda (en curso desde el 1-oct) → vuelta (prevista el 3-nov) → alta (1-dic). */
const LESION = {
  etapas: [
    etapa(1, { etapa: "aguda", inicio_previsto: "2026-10-01", inicio_real: "2026-10-01", fin_previsto: "2026-11-02" }),
    etapa(2, { etapa: "vuelta", inicio_previsto: "2026-11-03", fin_previsto: "2026-11-30" }),
    etapa(3, { etapa: "alta", inicio_previsto: "2026-12-01" }),
  ],
  etapa_actual_id: "e1",
};

describe("etapaEnLaFecha", () => {
  it("rige la etapa prevista para cada fecha (las semanas futuras ven su etapa)", () => {
    const hoy = "2026-10-22";
    expect(etapaEnLaFecha(LESION, "2026-10-27", hoy)?.etapa).toBe("aguda");
    expect(etapaEnLaFecha(LESION, "2026-11-10", hoy)?.etapa).toBe("vuelta");
    expect(etapaEnLaFecha(LESION, "2026-12-05", hoy)?.etapa).toBe("alta");
    expect(etapaEnLaFecha(LESION, "2026-09-20", hoy)).toBeNull();
  });

  it("NUNCA pasa sola: si la vuelta debía empezar y no la ha pasado, la previsión se aplaza a mañana", () => {
    const hoy = "2026-11-05";
    expect(etapaEnLaFecha(LESION, "2026-11-05", hoy)?.etapa).toBe("aguda");
    expect(etapaEnLaFecha(LESION, "2026-11-06", hoy)?.etapa).toBe("vuelta");
    // Todo lo de después se aplaza lo mismo (3 días): el alta, al 4-dic.
    expect(etapaEnLaFecha(LESION, "2026-12-02", hoy)?.etapa).toBe("vuelta");
    expect(etapaEnLaFecha(LESION, "2026-12-04", hoy)?.etapa).toBe("alta");
  });
});

describe("estadoDesdeEtapas (el ÚNICO cálculo del estado grueso)", () => {
  it("aguda/controlada → activa; vuelta → recuperandose; alta → historica con su fecha", () => {
    expect(estadoDesdeEtapas(LESION.etapas, 1, "2026-10-22")).toEqual({ status: "activa", resolved_on: null, alta_prevista: "2026-12-01" });
    expect(estadoDesdeEtapas(LESION.etapas, 2, "2026-10-22").status).toBe("recuperandose");
    expect(estadoDesdeEtapas(LESION.etapas, 3, "2026-10-22")).toMatchObject({ status: "historica", resolved_on: "2026-12-01" });
  });

  it("sin etapa de alta, el alta prevista es el fin de la última", () => {
    expect(estadoDesdeEtapas(LESION.etapas.slice(0, 2), 1, "2026-10-22").alta_prevista).toBe("2026-11-30");
  });
});

describe("pasarDeEtapa", () => {
  it("«Pasa» antes de lo previsto: la siguiente empieza hoy y las de después se adelantan lo mismo", () => {
    const r = pasarDeEtapa(LESION.etapas, 1, "pasa", "2026-10-27");
    if (!r.ok) throw new Error(r.error);
    expect(r.ordenActual).toBe(2);
    expect(r.etapas[0]).toMatchObject({ fin_real: "2026-10-26" });
    expect(r.etapas[1]).toMatchObject({ inicio_previsto: "2026-10-27", inicio_real: "2026-10-27", fin_previsto: "2026-11-23" });
    expect(r.etapas[2]).toMatchObject({ inicio_previsto: "2026-11-24" });
  });

  it("«Una semana más»: alarga la actual y empuja las siguientes 7 días", () => {
    const r = pasarDeEtapa(LESION.etapas, 1, "una_semana_mas", "2026-11-02");
    if (!r.ok) throw new Error(r.error);
    expect(r.ordenActual).toBe(1);
    expect(r.etapas.map((e) => e.inicio_previsto)).toEqual(["2026-10-01", "2026-11-10", "2026-12-08"]);
  });

  it("«Atrás una etapa»: vuelve a la anterior desde hoy y aplaza lo demás", () => {
    const enVuelta = pasarDeEtapa(LESION.etapas, 1, "pasa", "2026-11-03");
    if (!enVuelta.ok) throw new Error(enVuelta.error);
    const r = pasarDeEtapa(enVuelta.etapas, 2, "atras", "2026-11-10");
    if (!r.ok) throw new Error(r.error);
    expect(r.ordenActual).toBe(1);
    expect(r.etapas[0]).toMatchObject({ fin_real: null, fin_previsto: "2026-12-12" });
    expect(r.etapas[1]).toMatchObject({ inicio_previsto: "2026-12-13", inicio_real: null });
  });

  it("sin etapa siguiente o anterior, lo dice", () => {
    expect(pasarDeEtapa(LESION.etapas, 3, "pasa", "2026-12-05").ok).toBe(false);
    expect(pasarDeEtapa(LESION.etapas, 1, "atras", "2026-10-05").ok).toBe(false);
  });
});

describe("darElAlta", () => {
  it("cierra la actual la víspera y la de alta empieza ese día", () => {
    const r = darElAlta(LESION.etapas, 1, "2026-10-30");
    expect(r.ordenActual).toBe(3);
    expect(r.nueva).toBe(false);
    expect(r.etapas[0]).toMatchObject({ fin_real: "2026-10-29" });
    expect(r.etapas[2]).toMatchObject({ inicio_real: "2026-10-30" });
  });

  it("sin etapa de alta, la añade al final", () => {
    const r = darElAlta(LESION.etapas.slice(0, 1), 1, "2026-10-30");
    expect(r.nueva).toBe(true);
    expect(r.etapas.map((e) => e.etapa)).toEqual(["aguda", "alta"]);
  });
});

describe("tocaPreguntarSiPasa (§3.2: solo avisa)", () => {
  it("cuando llega el fin previsto de la actual y hay siguiente", () => {
    expect(tocaPreguntarSiPasa(LESION, "2026-11-01")).toBe(false);
    expect(tocaPreguntarSiPasa(LESION, "2026-11-02")).toBe(true);
  });
});

describe("plantillas por tejido (punto de partida, a calibrar)", () => {
  it("hueso de rodilla: aguda y controlada sin carrera, vuelta con tope, alta — RESPALDO", () => {
    const p = plantillaDeEtapas("hueso", "rodilla");
    expect(p.map((e) => [e.etapa, e.restrictions])).toEqual([
      ["aguda", ["sin:carrera"]],
      ["controlada", ["sin:carrera"]],
      ["vuelta", ["tope_zona:carrera:Z2"]],
      ["alta", []],
    ]);
    expect(p.every((e) => e.procedencia === "RESPALDO")).toBe(true);
  });

  it("tendón de hombro: restringe el agua, no la carrera", () => {
    expect(plantillaDeEtapas("tendon", "hombro")[0]!.restrictions).toEqual(["tope_zona:natacion:Z2"]);
  });

  // Validado por el entrenador 24-oct-2026: «clavícula: depende de si tiene rodillo».
  it("clavícula (hueso) SIN rodillo: aguda y controlada sin agua ni bici, vuelta con tope en ambas; la carrera no se toca", () => {
    for (const material of [undefined, null, {}, { rodillo: false }]) {
      const p = plantillaDeEtapas("hueso", "clavicula", material);
      expect(p.map((e) => [e.etapa, e.restrictions])).toEqual([
        ["aguda", ["sin:natacion", "sin:ciclismo"]],
        ["controlada", ["sin:natacion", "sin:ciclismo"]],
        ["vuelta", ["tope_zona:natacion:Z2", "tope_zona:ciclismo:Z2"]],
        ["alta", []],
      ]);
    }
  });

  it("clavícula (hueso) CON rodillo: aguda y controlada con la bici solo en rodillo (no sin bici); la vuelta igual", () => {
    const p = plantillaDeEtapas("hueso", "clavicula", { rodillo: true });
    expect(p.map((e) => [e.etapa, e.restrictions])).toEqual([
      ["aguda", ["sin:natacion", "solo_rodillo"]],
      ["controlada", ["sin:natacion", "solo_rodillo"]],
      ["vuelta", ["tope_zona:natacion:Z2", "tope_zona:ciclismo:Z2"]],
      ["alta", []],
    ]);
  });

  it("el rodillo solo cambia las zonas de ZONAS_CON_BICI_EN_RODILLO: una rodilla con rodillo sigue igual", () => {
    expect(plantillaDeEtapas("hueso", "rodilla", { rodillo: true })[0]!.restrictions).toEqual(["sin:carrera"]);
  });

  it("músculo, articulación y otro restringen por etapa como hueso y tendón (su decisión del 2-nov), DOCTRINA", () => {
    const r = (t: "musculo" | "articulacion" | "otro", zona = "rodilla") => plantillaDeEtapas(t, zona).map((e) => [e.etapa, e.restrictions]);
    expect(r("musculo")).toEqual([["aguda", ["sin:carrera"]], ["controlada", ["tope_zona:carrera:Z2"]], ["vuelta", ["tope_zona:carrera:Z2"]], ["alta", []]]);
    expect(r("articulacion")).toEqual([["aguda", ["sin:carrera"]], ["controlada", ["sin:carrera"]], ["vuelta", ["tope_zona:carrera:Z2"]], ["alta", []]]);
    expect(r("otro")).toEqual(r("musculo"));
    expect(plantillaDeEtapas("musculo", "hombro")[0]!.restrictions).toEqual(["sin:natacion"]);
    expect(plantillaDeEtapas("musculo", "isquios").every((e) => e.procedencia === "DOCTRINA")).toBe(true);
    // Las semanas de partida no cambian (1 · 2 · 3).
    expect(plantillaDeEtapas("musculo", "rodilla").map((e) => e.semanas)).toEqual([1, 2, 3, null]);
  });

  it("con fechas encadenadas desde el inicio", () => {
    const f = plantillaConFechas(plantillaDeEtapas("hueso", "tobillo"), "2026-10-20");
    expect(f.map((e) => [e.inicio_previsto, e.fin_previsto])).toEqual([
      ["2026-10-20", "2026-11-09"],
      ["2026-11-10", "2026-11-30"],
      ["2026-12-01", "2027-01-11"],
      ["2027-01-12", null],
    ]);
  });
});

describe("umbral de dolor, carreras, política", () => {
  it("el de la etapa manda; si no, el del tejido (hueso 0, tendón 5, resto suyo)", () => {
    expect(umbralDeDolor("hueso", null)).toBe(0);
    expect(umbralDeDolor("tendon", null)).toBe(5);
    expect(umbralDeDolor("musculo", null)).toBeNull();
    expect(umbralDeDolor("hueso", 2)).toBe(2);
  });

  it("una carrera cae dentro hasta el alta prevista + afinamiento", () => {
    expect(carreraDentroDeLaLesion("2026-12-10", "2026-10-22", "2026-12-01")).toBe(true);
    expect(carreraDentroDeLaLesion("2026-12-20", "2026-10-22", "2026-12-01")).toBe(false);
    expect(carreraDentroDeLaLesion("2026-10-01", "2026-10-22", null)).toBe(false);
  });

  it("una política rota no rompe: se ignora", () => {
    expect(leerPolitica({ excepciones: [{ tipo: "rara" }] })).toEqual({ excepciones: [] });
    expect(leerPolitica(null)).toEqual({ excepciones: [] });
  });
});
