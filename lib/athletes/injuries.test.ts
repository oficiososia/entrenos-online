/**
 * Tests de lib/athletes/injuries.ts — vocabulario de restricciones,
 * compilador de alias, EngineConstraints y validador plan-vs-restricciones.
 *
 * Módulo PURO: sin mocks de Supabase ni de Next. Lo que se fija aquí:
 *  1. El vocabulario cerrado v1 (§2.4 de la spec) — debe coincidir EXACTAMENTE
 *     con `fn_injury_restriction_code_valid` de la migración
 *     20260803160000_athlete_injuries_ficha.sql. Si tocas uno, toca el otro.
 *  2. Que los alias del coach compilan a primitivas y NUNCA se persisten.
 *  3. Que con varias lesiones gana la restricción MÁS restrictiva.
 *  4. Que en F0 (`enforced: false`) el motor NO miente: todo va como
 *     `restriccion_solo_aviso`.
 */

import { describe, it, expect } from "vitest";

import { etapaDesdeEstado } from "@/lib/athletes/lesiones/etapas";

import {
  ALIAS_LONG_BOUT_CAP_MIN,
  availableGymEquipment,
  BODY_ZONES,
  BODY_ZONE_LABEL,
  zonaYLado,
  COACH_RESTRICTION_ALIASES,
  RESTRICTION_WARNING_CODES,
  compileRestrictions,
  computeRestrictionWarnings,
  describeFichaForPrompt,
  formatDays,
  injuryLabel,
  isEmptyConstraints,
  isHardRestriction,
  isValidRestrictionCode,
  parseEquipmentProfile,
  parseRestrictionCode,
  parseRestrictions,
  restrictionLabel,
  type AthleteInjuryRow,
} from "@/lib/athletes/injuries";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Una lesión de UNA etapa con estas restricciones (la misma regla que migra lo
 * viejo: `etapaDesdeEstado`). Los tests de varias etapas montan las suyas.
 */
function injury(over: Partial<AthleteInjuryRow> & { restrictions?: string[] } = {}): AthleteInjuryRow {
  const { restrictions = [], ...rest } = over;
  const base = {
    id: "inj-1",
    athlete_id: "ath-1",
    body_zone: "rodilla" as const,
    side: null,
    status: "activa" as const,
    severity: null,
    title: null,
    notes: null,
    started_on: null,
    resolved_on: null,
    source: "coach" as const,
    created_at: "2026-08-01T00:00:00Z",
    updated_at: "2026-08-01T00:00:00Z",
    ...rest,
  };
  return {
    ...base,
    etapas:
      rest.etapas ??
      [etapaDesdeEstado({ id: `${base.id}-e1`, injuryId: base.id, status: base.status, started_on: base.started_on, resolved_on: base.resolved_on, restrictions })],
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Vocabulario                                                              */
/* -------------------------------------------------------------------------- */

describe("vocabulario de restricciones (lista CERRADA v1)", () => {
  const VALIDOS = [
    "sin:natacion",
    "sin:ciclismo",
    "sin:carrera",
    "tope_zona:carrera:Z2",
    "tope_zona:natacion:Z8",
    "tope_duracion:ciclismo:90",
    "tope_duracion:carrera:1",
    "tope_bloque:carrera:8",
    "sin_fuerza",
    "sin_cuestas",
    "solo_rodillo",
    "evitar:cuestas muy largas",
  ];

  const INVALIDOS = [
    "",
    "   ",
    "sin:futbol",
    "sin:",
    "tope_zona:carrera:Z9",
    "tope_zona:carrera:Z0",
    "tope_zona:carrera",
    "tope_duracion:carrera:0",
    "tope_duracion:carrera:abc",
    "tope_duracion:carrera:12345",
    "tope_bloque:natacion:-5",
    "sin_series",
    "evitar:",
    `evitar:${"x".repeat(81)}`,
    "evitar:con\nsalto",
    "SIN:CARRERA",
  ];

  it.each(VALIDOS)("acepta %s", (code) => {
    expect(isValidRestrictionCode(code)).toBe(true);
    expect(parseRestrictionCode(code)).not.toBeNull();
  });

  it.each(INVALIDOS)("rechaza %s", (code) => {
    expect(isValidRestrictionCode(code)).toBe(false);
  });

  it("distingue primitivas DURAS de SOLO-AVISO", () => {
    // solo_rodillo es DURA desde el 24-oct-2026 (clavícula, validado por el entrenador).
    for (const c of ["sin:carrera", "tope_zona:carrera:Z2", "tope_duracion:ciclismo:90", "tope_bloque:carrera:8", "sin_fuerza", "solo_rodillo"]) {
      expect(isHardRestriction(c)).toBe(true);
    }
    for (const c of ["sin_cuestas", "evitar:barro"]) {
      expect(isHardRestriction(c)).toBe(false);
    }
  });

  it("normaliza el texto de evitar: (recorta espacios) y conserva los ':' internos", () => {
    const r = parseRestrictionCode("evitar:  bajadas técnicas: las de grava  ");
    expect(r).toMatchObject({ kind: "evitar", text: "bajadas técnicas: las de grava" });
    expect(r?.code).toBe("evitar:bajadas técnicas: las de grava");
  });

  it("el coach nunca ve códigos: cada primitiva tiene etiqueta humana", () => {
    expect(restrictionLabel("sin:carrera")).toBe("Sin carrera (sin impacto)");
    expect(restrictionLabel("sin:natacion")).toBe("Sin natación");
    expect(restrictionLabel("tope_zona:carrera:Z2")).toBe("Carrera: nada por encima de Z2");
    expect(restrictionLabel("tope_duracion:ciclismo:90")).toBe("Bici: sesiones de 90 min como máximo");
    expect(restrictionLabel("tope_bloque:carrera:8")).toBe("Carrera: bloques continuos de 8 min como máximo");
    expect(restrictionLabel("sin_fuerza")).toBe("Sin gimnasio");
    expect(restrictionLabel("evitar:barro")).toBe("Evitar: barro");
  });

  it("un código desconocido se muestra crudo en vez de romper la UI", () => {
    expect(restrictionLabel("sin:parapente")).toBe("sin:parapente");
  });

  it("las zonas corporales son las 16 del CHECK de BD", () => {
    expect(BODY_ZONES).toHaveLength(16);
    expect(BODY_ZONES).toContain("otra");
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Compilador de alias                                                      */
/* -------------------------------------------------------------------------- */

describe("compileRestrictions (alias de coach → primitivas)", () => {
  it("los tres alias de la spec compilan a lo que dice la spec", () => {
    expect(compileRestrictions(["sin_impacto"]).codes).toEqual(["sin:carrera"]);
    expect(compileRestrictions(["sin_series_carrera"]).codes).toEqual(["tope_zona:carrera:Z2"]);
    expect(compileRestrictions(["sin_series_largas_carrera"]).codes).toEqual([
      `tope_bloque:carrera:${ALIAS_LONG_BOUT_CAP_MIN}`,
    ]);
  });

  it("TODO alias del catálogo compila a primitivas válidas (nunca baja un alias a BD)", () => {
    for (const alias of COACH_RESTRICTION_ALIASES) {
      const { codes, rejected } = compileRestrictions([alias.id]);
      expect(rejected).toEqual([]);
      expect(codes.length).toBeGreaterThan(0);
      for (const c of codes) expect(isValidRestrictionCode(c)).toBe(true);
      // El id del alias jamás se guarda tal cual salvo que coincida con una
      // primitiva del vocabulario (sin_cuestas / solo_rodillo lo hacen aposta).
      if (!isValidRestrictionCode(alias.id)) expect(codes).not.toContain(alias.id);
    }
  });

  it("acepta códigos crudos mezclados con alias, deduplica y ordena", () => {
    const r = compileRestrictions([
      "sin_impacto",
      "sin:carrera", // duplicado del alias anterior
      "sin_fuerza",
      "  ",
    ]);
    expect(r.codes).toEqual(["sin:carrera", "sin_fuerza"]);
    expect(r.rejected).toEqual([]);
  });

  it("rechaza lo desconocido con un motivo en español, sin tirar el resto", () => {
    const r = compileRestrictions(["sin:carrera", "sin:parapente"]);
    expect(r.codes).toEqual(["sin:carrera"]);
    expect(r.rejected).toHaveLength(1);
    expect(r.rejected[0].reason).toContain("no es una restricción reconocida");
  });

  it("es estable: el mismo conjunto en otro orden da la MISMA fila", () => {
    const a = compileRestrictions(["sin_fuerza", "sin:carrera"]).codes;
    const b = compileRestrictions(["sin:carrera", "sin_fuerza"]).codes;
    expect(a).toEqual(b);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. equipment_profile                                                        */
/* -------------------------------------------------------------------------- */

describe("parseEquipmentProfile", () => {
  it("acepta lo del esquema y descarta lo que no lo es", () => {
    expect(
      parseEquipmentProfile({
        rodillo: true,
        potenciometro: "sí", // tipo inválido → fuera
        pool_days: [4, 2, 2, 9, 6],
        pool_length_m: 25, // retirada: el largo vive en la COLUMNA, no en el JSON
        gym_dias: [1, 3],
        clave_inventada: 1,
      }),
    ).toEqual({
      rodillo: true,
      pool_days: [2, 4, 6],
      gym_dias: [1, 3],
    });
  });

  it("el largo de piscina ya no es del JSON: la clave se descarta (vive en athletes.pool_length_m)", () => {
    expect(parseEquipmentProfile({ pool_length_m: 25 })).toEqual({});
    expect(parseEquipmentProfile({ pool_length_m: 50 })).toEqual({});
  });

  it("no rompe con null/array/string (el JSONB es opaco)", () => {
    expect(parseEquipmentProfile(null)).toEqual({});
    expect(parseEquipmentProfile([1, 2])).toEqual({});
    expect(parseEquipmentProfile("rodillo")).toEqual({});
  });

  it("acepta los 9 flags de material de gimnasio (v3) y descarta tipos malos", () => {
    expect(
      parseEquipmentProfile({
        barra: true,
        mancuernas: false,
        maquina: "sí", // tipo inválido → fuera
        polea: true,
        gomas: true,
        cajon: true,
        comba: true,
        barra_fija: true,
        rueda: true,
      }),
    ).toEqual({
      barra: true,
      mancuernas: false,
      polea: true,
      gomas: true,
      cajon: true,
      comba: true,
      barra_fija: true,
      rueda: true,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* 3b. availableGymEquipment (material → StrengthEquipment del motor)           */
/* -------------------------------------------------------------------------- */

describe("availableGymEquipment", () => {
  it("perfil vacío = undefined (sin restricción: gimnasio completo, decisión C)", () => {
    expect(availableGymEquipment({})).toBeUndefined();
    // Un perfil con SOLO material de resistencia tampoco declara gym.
    expect(availableGymEquipment({ rodillo: true, pool_days: [1, 3] })).toBeUndefined();
  });

  it("un flag marcado añade `ninguno` (peso corporal siempre disponible)", () => {
    expect(availableGymEquipment({ barra: true })).toEqual(["ninguno", "barra"]);
  });

  it("varios flags conservan el orden de GYM_EQUIPMENT_FLAGS y solo los `true`", () => {
    expect(
      availableGymEquipment({ mancuernas: true, barra: false, cajon: true }),
    ).toEqual(["ninguno", "mancuernas", "cajon"]);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. parseRestrictions → EngineConstraints                                    */
/* -------------------------------------------------------------------------- */

describe("parseRestrictions (ficha → contrato del motor)", () => {
  it("sin lesiones ni material, no impone nada", () => {
    const c = parseRestrictions([], null);
    expect(isEmptyConstraints(c)).toBe(true);
  });

  it("una lesión ACTIVA con primitivas duras llena los mapas", () => {
    const c = parseRestrictions(
      [
        injury({
          restrictions: ["sin:carrera", "tope_duracion:ciclismo:90", "sin_fuerza"],
        }),
      ],
      null,
    );
    expect([...c.excludedDisciplines]).toEqual(["carrera"]);
    expect(c.durationCapS.get("ciclismo")).toBe(90 * 60);
    expect(c.noStrength).toBe(true);
    expect(c.adviceOnly).toEqual([]);
  });

  it("una lesión HISTÓRICA no impone nada", () => {
    const c = parseRestrictions(
      [injury({ status: "historica", resolved_on: "2026-01-10", restrictions: ["sin:carrera"] })],
      null,
    );
    expect(isEmptyConstraints(c)).toBe(true);
    expect(c.appliedInjuries).toEqual([]);
  });

  it("lo que era RECUPERÁNDOSE, migrado a una etapa de vuelta con todo «solo aviso», sale igual que antes: recuerda, no prohíbe", () => {
    const c = parseRestrictions(
      [injury({ status: "recuperandose", restrictions: ["sin:carrera"] })],
      null,
    );
    expect(c.excludedDisciplines.size).toBe(0);
    expect(c.adviceOnly).toHaveLength(1);
    expect(c.adviceOnly[0]).toMatchObject({
      code: "sin:carrera",
      reason: "solo_aviso_en_la_etapa",
    });
  });

  it("la VUELTA PROGRESIVA impone sus topes: se acabó la degradación por estado (H2)", () => {
    const vuelta = { ...etapaDesdeEstado({ id: "e2", injuryId: "inj-1", status: "activa", started_on: "2026-10-01", resolved_on: null, restrictions: ["tope_zona:carrera:Z1"] }), etapa: "vuelta" as const };
    const c = parseRestrictions([injury({ status: "recuperandose", etapas: [vuelta], etapa_actual_id: "e2" })], null);
    expect(c.zoneCapByDiscipline.get("carrera")).toBe("Z1");
    expect(c.adviceOnly).toEqual([]);
    expect(c.appliedInjuries[0]).toMatchObject({ etapa: "vuelta", label: "lesión rodilla vuelta progresiva" });
  });

  it("solo aviso es POR CÓDIGO dentro de la etapa: una se impone y la otra se recuerda", () => {
    const e = etapaDesdeEstado({ id: "e1", injuryId: "inj-1", status: "activa", started_on: "2026-10-01", resolved_on: null, restrictions: ["sin:carrera", "tope_zona:ciclismo:Z2"] });
    const c = parseRestrictions([injury({ etapas: [{ ...e, solo_aviso: ["tope_zona:ciclismo:Z2"] }] })], null);
    expect([...c.excludedDisciplines]).toEqual(["carrera"]);
    expect(c.zoneCapByDiscipline.size).toBe(0);
    expect(c.adviceOnly.map((a) => a.code)).toEqual(["tope_zona:ciclismo:Z2"]);
    expect(c.appliedInjuries[0]!.restrictions.map((r) => r.code)).toEqual(["sin:carrera"]);
  });

  it("POR FECHA: una semana futura recibe la etapa PREVISTA para ella", () => {
    const aguda = { ...etapaDesdeEstado({ id: "e1", injuryId: "inj-1", status: "activa", started_on: "2026-10-01", resolved_on: null, restrictions: ["sin:carrera"] }), fin_previsto: "2026-10-31" };
    const vuelta = {
      ...etapaDesdeEstado({ id: "e2", injuryId: "inj-1", status: "activa", started_on: null, resolved_on: null, restrictions: ["tope_zona:carrera:Z2"] }),
      orden: 2,
      etapa: "vuelta" as const,
      inicio_previsto: "2026-11-01",
      inicio_real: null,
    };
    const l = injury({ etapas: [aguda, vuelta], etapa_actual_id: "e1" });
    const hoy = "2026-10-22";
    expect([...parseRestrictions([l], null, { fecha: "2026-10-27", hoy }).excludedDisciplines]).toEqual(["carrera"]);
    const nov = parseRestrictions([l], null, { fecha: "2026-11-03", hoy });
    expect(nov.excludedDisciplines.size).toBe(0);
    expect(nov.zoneCapByDiscipline.get("carrera")).toBe("Z2");
  });

  it("con dos lesiones sobre la misma disciplina gana la MÁS restrictiva", () => {
    const c = parseRestrictions(
      [
        injury({ id: "a", restrictions: ["tope_zona:carrera:Z4", "tope_bloque:carrera:20"] }),
        injury({ id: "b", restrictions: ["tope_zona:carrera:Z2", "tope_bloque:carrera:8"] }),
      ],
      null,
    );
    expect(c.zoneCapByDiscipline.get("carrera")).toBe("Z2");
    expect(c.continuousBoutCapS.get("carrera")).toBe(8 * 60);
  });

  it("las solo-aviso nunca entran en los mapas duros", () => {
    const c = parseRestrictions([injury({ restrictions: ["sin_cuestas", "evitar:barro"] })], null);
    expect(isEmptyConstraints(c)).toBe(false); // hay adviceOnly
    expect(c.excludedDisciplines.size).toBe(0);
    expect(c.adviceOnly.map((a) => a.code).sort()).toEqual(["evitar:barro", "sin_cuestas"]);
    expect(c.adviceOnly.every((a) => a.reason === "sin_dato_en_catalogo")).toBe(true);
  });

  it("solo_rodillo es DURA: la bici NO se excluye, se marca solo en rodillo", () => {
    const c = parseRestrictions([injury({ restrictions: ["sin:natacion", "solo_rodillo"] })], null);
    expect(c.bikeIndoorOnly).toBe(true);
    expect(c.excludedDisciplines.has("ciclismo")).toBe(false);
    expect(c.adviceOnly).toEqual([]);
    expect(isEmptyConstraints(parseRestrictions([injury({ restrictions: ["solo_rodillo"] })], null))).toBe(false);
  });

  it("solo_rodillo: el aviso del plan la da por IMPUESTA, no por solo-aviso", () => {
    const c = parseRestrictions([injury({ restrictions: ["solo_rodillo"] })], null);
    const w = computeRestrictionWarnings({ constraints: c, enforced: true });
    expect(w.map((x) => x.code)).toEqual(["restriccion_lesion"]);
    expect(w[0]!.message).toContain("Solo rodillo");
  });

  it("guarda la PROCEDENCIA de cada restricción (trazabilidad §3.3)", () => {
    const c = parseRestrictions(
      [
        injury({
          id: "inj-rodilla",
          title: "Tendinopatía rotuliana",
          started_on: "2026-07-12",
          restrictions: ["tope_zona:carrera:Z2"],
        }),
      ],
      null,
    );
    const prov = c.provenance.get("tope_zona:carrera:Z2");
    expect(prov?.injuryId).toBe("inj-rodilla");
    expect(prov?.label).toContain("rodilla");
    expect(prov?.label).toContain("Tendinopatía rotuliana");
    expect(prov?.label).toContain("12 jul");
  });

  it("pool_days de 7 días NO es restricción (no acota nada)", () => {
    const c = parseRestrictions([], { pool_days: [1, 2, 3, 4, 5, 6, 7] });
    expect(c.poolDays).toBeNull();
  });

  it("pool_days acotados sí llegan al contrato; el contrato ya no lleva largo de piscina", () => {
    const c = parseRestrictions([], { pool_days: [2, 4, 6] });
    expect(c.poolDays).toEqual([2, 4, 6]);
    expect("poolLengthM" in c).toBe(false);
  });

  it("un código desconocido en BD se ignora sin tumbar la generación", () => {
    const c = parseRestrictions(
      [injury({ restrictions: ["sin:parapente", "sin:carrera"] })],
      null,
    );
    expect([...c.excludedDisciplines]).toEqual(["carrera"]);
    expect(c.appliedInjuries[0].restrictions).toHaveLength(1);
  });
});

describe("injuryLabel", () => {
  it("compone la etiqueta que citan los avisos", () => {
    expect(
      injuryLabel(
        injury({
          body_zone: "gemelo_soleo",
          side: "der",
          title: "Rotura fibrilar",
          started_on: "2026-07-12",
        }),
      ),
    ).toBe("lesión gemelo / sóleo derecho aguda («Rotura fibrilar», desde 12 jul)");
  });

  it("dice la ETAPA en palabras de coach («vuelta progresiva»), no el código", () => {
    expect(injuryLabel(injury({ status: "recuperandose" }))).toBe("lesión rodilla vuelta progresiva");
  });

  it("sin etapas, el estado grueso en palabras de coach («en recuperación»)", () => {
    expect(injuryLabel(injury({ status: "recuperandose", etapas: [] }))).toBe("lesión rodilla en recuperación");
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Avisos                                                                   */
/* -------------------------------------------------------------------------- */

describe("computeRestrictionWarnings", () => {
  it("sin restricciones no avisa nada (un aviso que siempre salta no informa)", () => {
    expect(
      computeRestrictionWarnings({
        constraints: parseRestrictions([], null),
        availableDays: [1, 2, 3, 4, 5, 6, 7],
        enforced: false,
      }),
    ).toEqual([]);
  });

  it("F0 (enforced=false): la restricción DURA se reporta como solo-aviso, nunca como aplicada", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions(
        [injury({ title: "Tendinopatía rotuliana", restrictions: ["tope_zona:carrera:Z2"] })],
        null,
      ),
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      enforced: false,
    });
    const codes = w.map((x) => x.code);
    expect(codes).toEqual([RESTRICTION_WARNING_CODES.soloAviso]);
    expect(codes).not.toContain(RESTRICTION_WARNING_CODES.lesion);
    expect(w[0].message).toContain("Carrera: nada por encima de Z2");
    expect(w[0].message).toContain("TODAVÍA no las impone");
  });

  it("F1 (enforced=true): la dura pasa a restriccion_lesion con su procedencia", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions(
        [
          injury({
            title: "Tendinopatía rotuliana",
            started_on: "2026-07-12",
            restrictions: ["tope_zona:carrera:Z2"],
          }),
        ],
        null,
      ),
      availableDays: null,
      enforced: true,
    });
    const lesion = w.find((x) => x.code === RESTRICTION_WARNING_CODES.lesion);
    expect(lesion).toBeDefined();
    expect(lesion!.message).toContain("Carrera: nada por encima de Z2");
    expect(lesion!.message).toContain("por: lesión rodilla aguda");
    expect(w.find((x) => x.code === RESTRICTION_WARNING_CODES.soloAviso)).toBeUndefined();
  });

  it("F1 PARCIAL: `enforcedKinds` es POR KIND, no por lesión — una lesión con DOS restricciones (una enchufada, otra no) sale partida en los DOS avisos", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions(
        [
          injury({
            title: "Fascitis + tendinopatía",
            restrictions: ["tope_zona:carrera:Z2", "tope_bloque:carrera:8"],
          }),
        ],
        null,
      ),
      availableDays: null,
      enforced: true,
      enforcedKinds: new Set(["sin_disciplina", "tope_zona", "sin_fuerza"]),
    });
    const lesion = w.find((x) => x.code === RESTRICTION_WARNING_CODES.lesion);
    const solo = w.find((x) => x.code === RESTRICTION_WARNING_CODES.soloAviso);
    // tope_zona (enchufado) → restriccion_lesion, con SOLO esa restricción.
    expect(lesion).toBeDefined();
    expect(lesion!.message).toContain("Carrera: nada por encima de Z2");
    expect(lesion!.message).not.toContain("bloques continuos");
    // tope_bloque (todavía no enchufado) → restriccion_solo_aviso, de la MISMA lesión.
    expect(solo).toBeDefined();
    expect(solo!.message).toContain("bloques continuos de 8 min");
    expect(solo!.message).not.toContain("nada por encima de Z2");
  });

  it("enforcedKinds AUSENTE con enforced=true → default ENGINE_ENFORCED_RESTRICTION_KINDS (mismo resultado que antes de este parámetro)", () => {
    const input = {
      constraints: parseRestrictions(
        [injury({ title: "Tendinopatía rotuliana", restrictions: ["tope_zona:carrera:Z2"] })],
        null,
      ),
      availableDays: null,
      enforced: true,
    } as const;
    const conDefault = computeRestrictionWarnings(input);
    const conExplicito = computeRestrictionWarnings({
      ...input,
      enforcedKinds: new Set(["sin_disciplina", "tope_zona", "sin_fuerza"]),
    });
    expect(conDefault).toEqual(conExplicito);
  });

  it("F1: pool_days acotados generan restriccion_material", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions([], { pool_days: [2, 4, 6] }),
      availableDays: [1, 2, 3, 4, 5, 6, 7],
      enforced: true,
    });
    const mat = w.find((x) => x.code === RESTRICTION_WARNING_CODES.material);
    expect(mat).toBeDefined();
    expect(mat!.message).toContain("martes, jueves y sábado");
  });

  it("CONFLICTO: pool_days ∩ available_days = ∅ (se detecta igual en F0)", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions([], { pool_days: [6, 7] }),
      availableDays: [1, 2, 3],
      enforced: false,
    });
    const conf = w.find((x) => x.code === RESTRICTION_WARNING_CODES.conflicto);
    expect(conf).toBeDefined();
    expect(conf!.message).toContain("no coinciden con ningún día entrenable");
  });

  it("CONFLICTO: no lo hay si el nado está excluido por lesión (no hay nada que colocar)", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions([injury({ restrictions: ["sin:natacion"] })], {
        pool_days: [6, 7],
      }),
      availableDays: [1, 2, 3],
      enforced: true,
    });
    expect(w.find((x) => x.code === RESTRICTION_WARNING_CODES.conflicto)).toBeUndefined();
  });

  it("CONFLICTO: las tres disciplinas excluidas", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions(
        [injury({ restrictions: ["sin:natacion", "sin:ciclismo", "sin:carrera"] })],
        null,
      ),
      availableDays: null,
      enforced: true,
    });
    const conf = w.find((x) => x.code === RESTRICTION_WARNING_CODES.conflicto);
    expect(conf!.message).toContain("no queda nada que planificar");
  });

  it("las solo-aviso se agrupan: la misma restricción en 3 lesiones no sale 3 veces", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions(
        [
          injury({ id: "a", restrictions: ["sin_cuestas"] }),
          injury({ id: "b", body_zone: "tobillo", restrictions: ["sin_cuestas"] }),
          injury({ id: "c", body_zone: "cadera", restrictions: ["sin_cuestas"] }),
        ],
        null,
      ),
      availableDays: null,
      enforced: true,
    });
    const aviso = w.find((x) => x.code === RESTRICTION_WARNING_CODES.soloAviso)!;
    expect(aviso.message.match(/Sin cuestas/g)).toHaveLength(1);
  });

  it("cada código sale UNA sola vez (plan_warnings tiene UNIQUE por (plan, code))", () => {
    const w = computeRestrictionWarnings({
      constraints: parseRestrictions(
        [
          injury({ id: "a", restrictions: ["sin:carrera"] }),
          injury({ id: "b", body_zone: "hombro", restrictions: ["sin:natacion"] }),
        ],
        { pool_days: [2, 4] },
      ),
      availableDays: [1, 2, 3, 4, 5],
      enforced: true,
    });
    expect(new Set(w.map((x) => x.code)).size).toBe(w.length);
  });
});

describe("formatDays", () => {
  it("habla como un entrenador, no como un array", () => {
    expect(formatDays([2, 4, 6])).toBe("martes, jueves y sábado");
    expect(formatDays([1])).toBe("lunes");
    expect(formatDays([])).toBe("—");
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Resumen para prompts                                                     */
/* -------------------------------------------------------------------------- */

describe("describeFichaForPrompt", () => {
  it("vacío si no hay nada que contar (un bloque de prompt vacío es peor que ninguno)", () => {
    expect(describeFichaForPrompt([], null)).toBe("");
    expect(describeFichaForPrompt([], {})).toBe("");
  });

  it("cuenta lesiones vigentes con su efecto, el histórico agregado y el material", () => {
    const text = describeFichaForPrompt(
      [
        injury({ id: "a", title: "Tendinopatía rotuliana", restrictions: ["tope_zona:carrera:Z2"] }),
        injury({ id: "b", body_zone: "hombro", status: "historica", resolved_on: "2025-04-01" }),
      ],
      { rodillo: true, pool_days: [2, 4] },
    );
    expect(text).toContain("Ficha deportiva");
    expect(text).toContain("Carrera: nada por encima de Z2");
    expect(text).toContain("Historial de lesiones");
    expect(text).toContain("Hombro");
    expect(text).toContain("Rodillo: sí");
    expect(text).toContain("martes y jueves");
  });

  it("el largo de piscina sale del valor que se le pasa (la columna), no del JSON", () => {
    expect(describeFichaForPrompt([], {}, 50)).toContain("Largo de piscina: 50 m");
    // la clave vieja del JSON ya no cuenta
    expect(describeFichaForPrompt([], { pool_length_m: 25 } as never, null)).toBe("");
    expect(describeFichaForPrompt([], { rodillo: true }, null)).not.toContain("Largo de piscina");
  });

  it("una lesión sin restricciones lo dice en vez de callarlo", () => {
    expect(describeFichaForPrompt([injury()], null)).toContain("sin restricciones declaradas");
  });

  it("lista SOLO el material de gimnasio declarado como presente", () => {
    const text = describeFichaForPrompt([], {
      barra: true,
      mancuernas: false,
      cajon: true,
    });
    expect(text).toContain("Gimnasio (material)");
    expect(text).toContain("Barra + discos");
    expect(text).toContain("Cajón");
    // Lo NO marcado no infla el prompt.
    expect(text).not.toContain("Mancuernas");
  });
});

describe("clavícula y concordancia del lado con la zona", () => {
  it("la clavícula es una zona con etiqueta, y el vocabulario de la alta (espejo) la lleva igual", async () => {
    const { ZONAS_LESION, ZONA_LESION_ETIQUETA } = await import("@/lib/altas/cuestionario");
    expect(BODY_ZONES).toContain("clavicula");
    expect(BODY_ZONE_LABEL.clavicula).toBe("Clavícula");
    expect([...ZONAS_LESION]).toEqual([...BODY_ZONES]);
    expect(ZONA_LESION_ETIQUETA).toEqual(BODY_ZONE_LABEL);
  });

  it("el lado concuerda: clavícula derecha, rodilla izquierda, hombro derecho, costillas derechas, isquios izquierdos", () => {
    expect(zonaYLado({ body_zone: "clavicula", side: "der" })).toBe("clavícula derecha");
    expect(zonaYLado({ body_zone: "rodilla", side: "izq" })).toBe("rodilla izquierda");
    expect(zonaYLado({ body_zone: "hombro", side: "der" })).toBe("hombro derecho");
    expect(zonaYLado({ body_zone: "costillas", side: "der" })).toBe("costillas derechas");
    expect(zonaYLado({ body_zone: "isquios", side: "izq" })).toBe("isquiotibiales izquierdos");
    expect(zonaYLado({ body_zone: "clavicula", side: "bilateral" })).toBe("clavícula bilateral");
    expect(zonaYLado({ body_zone: "clavicula", side: null })).toBe("clavícula");
  });
});
