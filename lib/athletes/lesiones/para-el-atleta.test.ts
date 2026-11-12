import { describe, expect, it } from "vitest";

import { BODY_ZONE_LABEL, INJURY_SIDE_LABEL, RESTRICTION_DISCIPLINES, parseRestrictionCode } from "@/lib/athletes/injuries";
import { ETAPA_LABEL, etapaActual, type InjuryStageRow } from "@/lib/athletes/lesiones/etapas";
import {
  altasConfirmadas,
  ETAPA_EN_PALABRAS,
  LADO,
  ZONA_DEL_CUERPO,
  miEtapaActual,
  periodoDelDia,
  periodosDeLesion,
  periodosEntre,
  restriccionParaElAtleta,
  sesionesParaLaMananaSiguiente,
  tarjetaDeLesion,
  type MiEtapa,
  type MiLesion,
} from "@/lib/athletes/lesiones/para-el-atleta";

function etapa(p: Partial<MiEtapa> & { id: string; orden: number; etapa: string }): MiEtapa {
  return { injury_id: "L1", inicio_previsto: null, inicio_real: null, restrictions: [], solo_aviso: [], criterio_paso: null, ...p };
}

const lesion: MiLesion = {
  id: "L1",
  body_zone: "rodilla",
  side: "der",
  status: "activa",
  tejido: "hueso",
  started_on: "2026-10-01",
  alta_prevista: "2026-12-20",
  etapa_actual_id: "E1",
  nota_para_atleta: "  Hielo después de la bici.  ",
  title: " Fractura de estrés ",
};

describe("espejo de los vocabularios (el original es injuries.ts / etapas.ts)", () => {
  it("zonas, lados y etapas son los mismos", () => {
    expect(ZONA_DEL_CUERPO).toEqual(BODY_ZONE_LABEL);
    expect(LADO).toEqual(INJURY_SIDE_LABEL);
    expect(ETAPA_EN_PALABRAS).toEqual(ETAPA_LABEL);
  });

  it("entiende todo código válido del vocabulario y nada que no lo sea", () => {
    const codigos = [
      "sin_fuerza",
      "sin_cuestas",
      "solo_rodillo",
      "evitar:saltos",
      ...RESTRICTION_DISCIPLINES.flatMap((d) => [`sin:${d}`, `tope_zona:${d}:Z2`, `tope_duracion:${d}:20`, `tope_bloque:${d}:8`]),
    ];
    for (const c of codigos) {
      expect(parseRestrictionCode(c)).not.toBeNull();
      expect(restriccionParaElAtleta(c)).not.toBeNull();
    }
    for (const c of ["sin:remo", "tope_zona:carrera:Z9", "cualquiera"]) {
      expect(parseRestrictionCode(c)).toBeNull();
      expect(restriccionParaElAtleta(c)).toBeNull();
    }
  });

  it("la etapa actual es la misma que la de etapaActual", () => {
    const es = [etapa({ id: "E1", orden: 1, etapa: "aguda", inicio_real: "2026-10-01" }), etapa({ id: "E2", orden: 2, etapa: "controlada", inicio_real: "2026-10-15" })];
    const comoFila = es.map((e) => ({ ...e, fin_previsto: null, fin_real: null, vuelta_family_id: null, vuelta_peldano_inicial: null, vuelta_ritmo: null, umbral_dolor: null, restrictions: [...e.restrictions], solo_aviso: [...e.solo_aviso] })) as InjuryStageRow[];
    for (const marca of ["E1", "E2", null]) {
      expect(miEtapaActual({ etapa_actual_id: marca }, es)?.id).toBe(etapaActual({ etapas: comoFila, etapa_actual_id: marca })?.id);
    }
  });
});

describe("tarjetaDeLesion", () => {
  it("de TÚ: zona y lado, etapa, lo que no puede, lo que evita, si va bien, criterio y su nota", () => {
    const t = tarjetaDeLesion(
      lesion,
      [
        etapa({ id: "E1", orden: 1, etapa: "aguda", inicio_real: "2026-10-01", restrictions: ["sin:carrera", "tope_zona:ciclismo:Z2", "sin_cuestas"], criterio_paso: "Caminar 30′ sin dolor" }),
        etapa({ id: "E2", orden: 2, etapa: "vuelta", inicio_previsto: "2026-11-10" }),
      ],
      "2026-10-24",
    );
    expect(t).toEqual({
      id: "L1",
      zona: "Rodilla derecha",
      titulo: "Fractura de estrés",
      etapa: "Aguda",
      noPuedes: ["Nada de correr", "Bici: nada por encima de Z2", "Sin cuestas"],
      mejorEvita: [],
      siVaBien: "Si va bien, Vuelta progresiva a partir del 10 nov",
      criterio: "Caminar 30′ sin dolor",
      nota: "Hielo después de la bici.",
      pideDolor: true,
      recuperacion: null,
    });
  });

  it("lo de solo aviso no se dice como prohibido", () => {
    const t = tarjetaDeLesion(lesion, [etapa({ id: "E1", orden: 1, etapa: "vuelta", restrictions: ["sin:carrera"], solo_aviso: ["sin:carrera"] })], "2026-10-24");
    expect(t?.noPuedes).toEqual([]);
    expect(t?.mejorEvita).toEqual(["Nada de correr"]);
  });

  it("sin etapa siguiente, el alta prevista; de alta, no hay tarjeta", () => {
    expect(tarjetaDeLesion(lesion, [etapa({ id: "E1", orden: 1, etapa: "controlada" })], "2026-10-24")?.siVaBien).toBe("Si va bien, alta a partir del 20 dic");
    expect(tarjetaDeLesion({ ...lesion, status: "historica" }, [], "2026-10-24")).toBeNull();
    expect(tarjetaDeLesion(lesion, [etapa({ id: "E1", orden: 1, etapa: "alta" })], "2026-10-24")).toBeNull();
  });

  it("concuerda el lado con la zona", () => {
    expect(tarjetaDeLesion({ ...lesion, body_zone: "hombro", side: "izq" }, [], "2026-10-24")?.zona).toBe("Hombro izquierdo");
    expect(tarjetaDeLesion({ ...lesion, body_zone: "clavicula", side: "der" }, [], "2026-10-24")?.zona).toBe("Clavícula derecha");
    expect(tarjetaDeLesion({ ...lesion, body_zone: "costillas", side: "der" }, [], "2026-10-24")?.zona).toBe("Costillas derechas");
    expect(tarjetaDeLesion({ ...lesion, body_zone: "isquios", side: "der" }, [], "2026-10-24")?.zona).toBe("Isquiotibiales derechos");
    expect(tarjetaDeLesion({ ...lesion, side: "bilateral" }, [], "2026-10-24")?.zona).toBe("Rodilla (bilateral)");
    expect(tarjetaDeLesion({ ...lesion, side: null }, [], "2026-10-24")?.zona).toBe("Rodilla");
  });
});

describe("sesionesParaLaMananaSiguiente", () => {
  it("pregunta por las de ayer con dolor apuntado y sin respuesta de la mañana", () => {
    const r = [
      { assignment_id: "A", fecha: "2026-10-23", tipo: "sesion" as const, dolor: 3, como_siempre: null },
      { assignment_id: "B", fecha: "2026-10-23", tipo: "sesion" as const, dolor: 0, como_siempre: null },
      { assignment_id: "B", fecha: "2026-10-24", tipo: "manana_siguiente" as const, dolor: null, como_siempre: true },
      { assignment_id: "C", fecha: "2026-10-22", tipo: "sesion" as const, dolor: 5, como_siempre: null },
    ];
    expect(sesionesParaLaMananaSiguiente(r, "2026-10-24")).toEqual(["A"]);
    expect(sesionesParaLaMananaSiguiente(r, "2026-11-01")).toEqual([]);
  });
});

describe("periodosDeLesion (la vista Carga de las dos apps)", () => {
  const es = [
    etapa({ id: "E1", orden: 1, etapa: "aguda", inicio_real: "2026-09-01" }),
    etapa({ id: "E2", orden: 2, etapa: "controlada", inicio_real: "2026-09-15" }),
    etapa({ id: "E3", orden: 3, etapa: "vuelta", inicio_previsto: "2026-10-01", inicio_real: "2026-10-01" }),
    etapa({ id: "E4", orden: 4, etapa: "alta", inicio_previsto: "2026-11-20" }),
  ];

  it("un tramo por etapa vivida; la última sigue abierta; lo previsto no se pinta", () => {
    expect(periodosDeLesion([lesion], es, "2026-10-26")).toEqual([
      { injuryId: "L1", zona: "Rodilla derecha", etapa: "aguda", etapaEnPalabras: "Aguda", desde: "2026-09-01", hasta: "2026-09-14" },
      { injuryId: "L1", zona: "Rodilla derecha", etapa: "controlada", etapaEnPalabras: "Controlada", desde: "2026-09-15", hasta: "2026-09-30" },
      { injuryId: "L1", zona: "Rodilla derecha", etapa: "vuelta", etapaEnPalabras: "Vuelta progresiva", desde: "2026-10-01", hasta: null },
    ]);
  });

  it("de alta: el tramo acaba la víspera del alta, o en `resolved_on`", () => {
    const conAlta = periodosDeLesion([{ ...lesion, status: "historica" }], es.map((e) => (e.id === "E4" ? { ...e, inicio_real: "2026-10-20" } : e)), "2026-10-26");
    expect(conAlta.at(-1)).toMatchObject({ etapa: "vuelta", hasta: "2026-10-19" });
    const sinAlta = periodosDeLesion([{ ...lesion, status: "historica", resolved_on: "2026-10-10" }], es.slice(0, 3), "2026-10-26");
    expect(sinAlta.at(-1)).toMatchObject({ etapa: "vuelta", hasta: "2026-10-10" });
  });

  it("el día y la semana: el tramo que la toca", () => {
    const ps = periodosDeLesion([lesion], es, "2026-10-26");
    expect(periodoDelDia(ps, "2026-09-20")?.etapa).toBe("controlada");
    expect(periodoDelDia(ps, "2026-08-31")).toBeNull();
    expect(periodosEntre(ps, "2026-09-28", "2026-10-04").map((p) => p.etapa)).toEqual(["controlada", "vuelta"]);
  });
});

describe("la recuperación (decisión del 12-nov)", () => {
  const etapas = [etapa({ id: "E1", orden: 1, etapa: "aguda", inicio_real: "2026-10-01" })];
  it("pedida, «aún no» o nada; la lesión sigue abierta", () => {
    expect(tarjetaDeLesion({ ...lesion, recuperacion_pedida_en: "2026-11-10T08:00:00Z" }, etapas, "2026-11-12")?.recuperacion).toBe("pedida");
    expect(tarjetaDeLesion({ ...lesion, recuperacion_rechazada_en: "2026-11-11T08:00:00Z" }, etapas, "2026-11-12")?.recuperacion).toBe("aun_no");
    expect(tarjetaDeLesion(lesion, etapas, "2026-11-12")?.recuperacion).toBeNull();
  });
  it("«Alta confirmada» solo de las que él pidió y durante 7 días", () => {
    const cerrada: MiLesion = { ...lesion, status: "historica", resolved_on: "2026-11-06", recuperacion_pedida_en: "2026-11-05T08:00:00Z" };
    expect(altasConfirmadas([cerrada], "2026-11-12")).toEqual([{ id: "L1", zona: "Rodilla derecha", texto: "Alta confirmada · 6 nov" }]);
    expect(altasConfirmadas([cerrada], "2026-11-13")).toEqual([]);
    expect(altasConfirmadas([{ ...cerrada, recuperacion_pedida_en: null }], "2026-11-12")).toEqual([]);
    expect(altasConfirmadas([{ ...cerrada, status: "activa" }], "2026-11-12")).toEqual([]);
  });
});
