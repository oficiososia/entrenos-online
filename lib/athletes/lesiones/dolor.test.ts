import { describe, expect, it } from "vitest";

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { avisosDeDolor, type ReporteDeDolor } from "@/lib/athletes/lesiones/dolor";
import type { InjuryStageRow } from "@/lib/athletes/lesiones/etapas";

function etapa(p: Partial<InjuryStageRow> & { id: string; orden: number }): InjuryStageRow {
  return {
    injury_id: "L1",
    etapa: "vuelta",
    inicio_previsto: "2026-10-01",
    fin_previsto: null,
    inicio_real: "2026-10-01",
    fin_real: null,
    restrictions: [],
    solo_aviso: [],
    politica: {},
    vuelta_family_id: null,
    vuelta_peldano_inicial: null,
    vuelta_ritmo: null,
    umbral_dolor: null,
    criterio_paso: null,
    ...p,
  };
}

function lesion(p: Partial<AthleteInjuryRow> = {}): AthleteInjuryRow {
  return {
    id: "L1",
    athlete_id: "A",
    body_zone: "rodilla",
    side: "der",
    status: "recuperandose",
    severity: null,
    title: null,
    notes: null,
    started_on: "2026-10-01",
    resolved_on: null,
    source: "coach",
    created_at: "",
    updated_at: "",
    tejido: "hueso",
    etapa_actual_id: "E1",
    etapas: [etapa({ id: "E1", orden: 1 })],
    ...p,
  };
}

let n = 0;
function rep(p: Partial<ReporteDeDolor>): ReporteDeDolor {
  n += 1;
  return { id: `R${String(n).padStart(2, "0")}`, injury_id: "L1", assignment_id: null, fecha: "2026-10-20", tipo: "sesion", dolor: 0, como_siempre: null, visto_en: null, ...p };
}

describe("avisosDeDolor", () => {
  it("hueso: umbral 0 — cualquier dolor avisa, con la regla de retroceso por la vez", () => {
    const a = avisosDeDolor([rep({ fecha: "2026-10-20", dolor: 2 }), rep({ fecha: "2026-10-22", dolor: 0 }), rep({ fecha: "2026-10-23", dolor: 1 })], [lesion()], "2026-10-24");
    expect(a.map((x) => [x.fecha, x.vez])).toEqual([
      ["2026-10-23", 2],
      ["2026-10-20", 1],
    ]);
    expect(a[0]!.texto).toBe("Dolor 1/10 · rodilla derecha · umbral 0 (hueso)");
    expect(a[0]!.retroceso).toBe("Según la regla de retroceso: tres días de descanso o cruzado");
  });

  it("tendón: hasta 5 no avisa; el umbral de la etapa manda sobre el del tejido", () => {
    expect(avisosDeDolor([rep({ dolor: 5 })], [lesion({ tejido: "tendon" })], "2026-10-24")).toEqual([]);
    expect(avisosDeDolor([rep({ dolor: 6 })], [lesion({ tejido: "tendon" })], "2026-10-24")).toHaveLength(1);
    const conUmbral = lesion({ tejido: "tendon", etapas: [etapa({ id: "E1", orden: 1, umbral_dolor: 3 })] });
    expect(avisosDeDolor([rep({ dolor: 4 })], [conUmbral], "2026-10-24")[0]!.texto).toContain("umbral 3 (de la etapa)");
  });

  it("sin umbral el dolor no avisa solo; la mañana «no como siempre» avisa siempre", () => {
    const musculo = lesion({ tejido: "musculo" });
    expect(avisosDeDolor([rep({ dolor: 7 })], [musculo], "2026-10-24")).toEqual([]);
    const m = avisosDeDolor([rep({ tipo: "manana_siguiente", dolor: null, como_siempre: false })], [musculo], "2026-10-24");
    expect(m[0]!.texto).toBe("Esta mañana no como siempre · rodilla derecha");
  });

  it("lo visto cuenta para la vez pero no se enseña; de alta, nada; la tercera baja dos pasos", () => {
    const a = avisosDeDolor(
      [rep({ fecha: "2026-10-18", dolor: 1, visto_en: "x" }), rep({ fecha: "2026-10-19", dolor: 1, visto_en: "x" }), rep({ fecha: "2026-10-21", dolor: 1 })],
      [lesion()],
      "2026-10-24",
    );
    expect(a).toHaveLength(1);
    expect(a[0]!.vez).toBe(3);
    expect(a[0]!.retroceso).toContain("bajar dos pasos");
    expect(avisosDeDolor([rep({ dolor: 3 })], [lesion({ status: "historica" })], "2026-10-24")).toEqual([]);
  });
});
