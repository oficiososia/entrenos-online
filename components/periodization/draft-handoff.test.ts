/**
 * Traspaso del borrador conversacional al formulario clásico.
 *
 * El fallo que cubre: "Prefiero el formulario" llevaba a la lista de
 * periodizaciones y el diálogo se abría EN BLANCO, perdiendo todo lo hablado.
 */

import { beforeEach, describe, expect, it } from "vitest";

import {
  parseDraftHandoff,
  readDraftHandoff,
  writeDraftHandoff,
  type PeriodizationDraftHandoff,
} from "@/components/periodization/draft-handoff";

function sample(): PeriodizationDraftHandoff {
  return {
    athlete_id: "3f2a1c9e-1111-4b2a-8c1d-9e0f1a2b3c4d",
    periodization_name: "Ironman Vitoria 2027 - review",
    start_date: "2026-09-01",
    end_date: "2027-05-30",
    event_name: "Ironman de Vitoria",
    event_date: "2027-05-30",
    priority: "A",
    sport: "triathlon",
    distance: "ironman",
    notes: "Poco tiempo entre semana",
    preferences_text: "Priorizar rodillo entre semana",
    methodology_id: "91a2b3c4-2222-4d5e-8f60-112233445566",
    mesos: [
      {
        phase_code: "base",
        start_date: "2026-09-01",
        end_date: "2026-12-31",
        notes: "",
      },
    ],
  };
}

describe("draft handoff", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("va y vuelve sin perder ningún campo", () => {
    const draft = sample();
    writeDraftHandoff(draft);
    expect(readDraftHandoff()).toEqual(draft);
  });

  it("es de un solo uso: la segunda lectura ya no devuelve nada", () => {
    writeDraftHandoff(sample());
    expect(readDraftHandoff()).not.toBeNull();
    expect(readDraftHandoff()).toBeNull();
  });

  it("sin traspaso previo devuelve null", () => {
    expect(readDraftHandoff()).toBeNull();
  });

  it("no revienta con basura en sessionStorage", () => {
    window.sessionStorage.setItem(
      "periodization:new:draft-handoff",
      "{esto no es json",
    );
    expect(readDraftHandoff()).toBeNull();
  });
});

describe("parseDraftHandoff", () => {
  it("rechaza lo que no es un objeto", () => {
    expect(parseDraftHandoff(null)).toBeNull();
    expect(parseDraftHandoff("hola")).toBeNull();
    expect(parseDraftHandoff(7)).toBeNull();
  });

  it("normaliza campos ausentes o de tipo raro a cadena vacía", () => {
    const parsed = parseDraftHandoff({ athlete_id: 42, start_date: "2026-09-01" });
    expect(parsed).not.toBeNull();
    expect(parsed?.athlete_id).toBe("");
    expect(parsed?.start_date).toBe("2026-09-01");
    expect(parsed?.periodization_name).toBe("");
    expect(parsed?.mesos).toEqual([]);
  });

  it("descarta mesociclos que no son objetos", () => {
    const parsed = parseDraftHandoff({
      mesos: [
        null,
        "x",
        { phase_code: "base", start_date: "2026-09-01", end_date: "2026-09-28" },
      ],
    });
    expect(parsed?.mesos).toEqual([
      {
        phase_code: "base",
        start_date: "2026-09-01",
        end_date: "2026-09-28",
        notes: "",
      },
    ]);
  });
});
