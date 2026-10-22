/**
 * Tests del REPERTORIO DE TÉCNICA (`lib/ai/swim/technique-drills.ts`).
 *
 * Módulo puro: aquí no hay LLM, ni BD, ni mocks. Lo que se protege:
 *  1. Que las palabras del coach se lean bien ("se le cae el codo", "patada
 *     floja", "se le va la cadera") — si el clasificador falla, el bloque
 *     entero ataca la carencia equivocada.
 *  2. Que el repertorio esté sano: sin ids repetidos, toda carencia cubierta,
 *     y ningún ejercicio por encima de Z2.
 *  3. Que el verificador anti-invención distinga un drill real de uno inventado
 *     y de un "técnica variada" — que es el encargo literal del coach.
 */

import { describe, it, expect } from "vitest";

import {
  SWIM_CARENCIAS,
  SWIM_CARENCIA_CODES,
  SWIM_DRILL_REPERTOIRE,
  classifySwimCarencia,
  drillById,
  drillIsAvailable,
  drillsForCarencia,
  matchDrillsInText,
  metersFromDuration,
  missingTechniqueMetersQuestion,
  normalizeForMatch,
  noteNamesADrill,
  pickDrills,
  techniquePaceSecPer100,
} from "@/lib/ai/swim/technique-drills";

/* -------------------------------------------------------------------------- */
/* 1. Leer la carencia en las palabras del coach                               */
/* -------------------------------------------------------------------------- */

describe("classifySwimCarencia", () => {
  it.each([
    ["a este atleta se le cae el codo en el agarre", "agarre_codo_caido"],
    ["se le cae el codo", "agarre_codo_caido"],
    ["necesita respiración bilateral", "respiracion"],
    ["respira siempre del mismo lado", "respiracion"],
    ["patada floja", "patada"],
    ["tiene los tobillos muy rígidos", "patada"],
    ["se le va la cadera", "rolido_cadera"],
    ["nada muy plano, no rota", "rolido_cadera"],
    ["las piernas se le hunden", "posicion_cuerpo"],
    ["da muchísimas brazadas por largo", "deslizamiento"],
    ["la mano entra cruzando la línea media", "entrada_mano"],
  ])("lee %j como %s", (text, expected) => {
    expect(classifySwimCarencia(text).code).toBe(expected);
  });

  it("funciona sin acentos y con mayúsculas (el coach escribe rápido)", () => {
    expect(classifySwimCarencia("NECESITA RESPIRACION BILATERAL").code).toBe("respiracion");
    expect(classifySwimCarencia("se le va la CADERA").code).toBe("rolido_cadera");
  });

  it("devuelve TODAS las carencias cuando el coach nombra varias", () => {
    const m = classifySwimCarencia(
      "se le cae el codo en el agarre y encima respira siempre del mismo lado",
    );
    expect(m.all).toContain("agarre_codo_caido");
    expect(m.all).toContain("respiracion");
  });

  it("no inventa una carencia cuando el texto no dice nada reconocible", () => {
    const m = classifySwimCarencia("hazme algo para el martes");
    expect(m.code).toBeNull();
    expect(m.all).toEqual([]);
  });

  it("con texto vacío no revienta", () => {
    expect(classifySwimCarencia("").code).toBeNull();
    expect(classifySwimCarencia(null).code).toBeNull();
    expect(classifySwimCarencia(undefined).code).toBeNull();
  });

  it("guarda el fragmento que disparó la detección (trazabilidad)", () => {
    const m = classifySwimCarencia("se le cae el codo en el agarre");
    expect(m.matched.length).toBeGreaterThan(0);
  });
});

describe("normalizeForMatch", () => {
  it("quita acentos y colapsa espacios", () => {
    expect(normalizeForMatch("  RESPIRACIÓN   Bilateral ")).toBe("respiracion bilateral");
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Salud del repertorio                                                     */
/* -------------------------------------------------------------------------- */

/** Ejercicios suyos sin indicaciones de ejecución (no hacen falta, 19-oct-2026): sin cues, no se inventan. */
const EJECUCION_SIN_DESCRIBIR = [
  "punto_muerto_doble",
  "gambrill",
  "virajes_muy_largos",
  "descompensado",
  // dictados el 22-oct-2026: qué son, no cómo se ejecutan
  "un_brazo_el_otro",
  "remada",
  "subacuatico",
  "ondulacion",
  "ondulacion_subacuatica",
  "recobro_tocando_cabeza",
  "recobro_tocando_agua",
  "recobro_brazo_estirado",
];

describe("SWIM_DRILL_REPERTOIRE", () => {
  it("no tiene ids repetidos", () => {
    const ids = SWIM_DRILL_REPERTOIRE.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("no tiene nombres repetidos", () => {
    const names = SWIM_DRILL_REPERTOIRE.map((d) => d.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("cubre TODAS las carencias con al menos 2 ejercicios", () => {
    for (const code of SWIM_CARENCIA_CODES) {
      expect(drillsForCarencia(code).length, `carencia ${code}`).toBeGreaterThanOrEqual(2);
    }
  });

  it("ningún ejercicio pasa de Z2 — la técnica no es una serie", () => {
    for (const d of SWIM_DRILL_REPERTOIRE) {
      expect(["Z1", "Z2"], `${d.id} tope ${d.zoneMax}`).toContain(d.zoneMax);
    }
  });

  it("todo ejercicio trae foco, cues y porqué (nada de nombres sueltos)", () => {
    for (const d of SWIM_DRILL_REPERTOIRE) {
      expect(d.focus.length, d.id).toBeGreaterThan(10);
      if (!EJECUCION_SIN_DESCRIBIR.includes(d.id)) expect(d.cues.length, d.id).toBeGreaterThanOrEqual(1);
      expect(d.why.length, d.id).toBeGreaterThan(20);
    }
  });

  it("solo sus ejercicios sin ejecución dictada (PMD, GAMBRILL, VML, DESC y los del 22-oct) van sin cues: sin indicaciones de ejecución (no hacen falta) y no se inventa", () => {
    const sinCues = SWIM_DRILL_REPERTOIRE.filter((d) => d.cues.length === 0).map((d) => d.id);
    expect(sinCues.sort()).toEqual([...EJECUCION_SIN_DESCRIBIR].sort());
  });

  it("toda carencia declarada por un ejercicio existe en el catálogo", () => {
    for (const d of SWIM_DRILL_REPERTOIRE) {
      for (const c of d.carencias) expect(SWIM_CARENCIAS[c], `${d.id} → ${c}`).toBeTruthy();
    }
  });

  it("drillById encuentra lo que hay y no lo que no", () => {
    expect(drillById("catch_up")?.name).toBe("catch-up");
    expect(drillById("hipopresivos_acuaticos")).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Selección                                                                */
/* -------------------------------------------------------------------------- */

describe("pickDrills", () => {
  it("devuelve ejercicios de la carencia pedida", () => {
    const picked = pickDrills(["agarre_codo_caido"], { count: 3, rng: () => 0 });
    expect(picked.length).toBe(3);
    for (const d of picked) expect(d.carencias).toContain("agarre_codo_caido");
  });

  it("nunca repite un ejercicio dentro del mismo bloque", () => {
    const picked = pickDrills(["patada"], { count: 4, rng: () => 0.5 });
    expect(new Set(picked.map((d) => d.id)).size).toBe(picked.length);
  });

  it("reparte entre las dos carencias cuando el coach nombra dos", () => {
    const picked = pickDrills(["agarre_codo_caido", "respiracion"], { count: 2, rng: () => 0 });
    const attacked = new Set(picked.flatMap((d) => d.carencias));
    expect(attacked.has("agarre_codo_caido")).toBe(true);
    expect(attacked.has("respiracion")).toBe(true);
  });

  it("sin carencia reconocida da un bloque transversal, no vacío", () => {
    const picked = pickDrills([], { count: 3, rng: () => 0 });
    expect(picked.length).toBe(3);
  });

  it("rota con rng: dos peticiones iguales no dan siempre lo mismo", () => {
    const a = pickDrills(["patada"], { count: 2, rng: () => 0 }).map((d) => d.id);
    const b = pickDrills(["patada"], { count: 2, rng: () => 0.9 }).map((d) => d.id);
    expect(a.join()).not.toBe(b.join());
  });

  it("descarta ejercicios cuyo material obligatorio no está disponible", () => {
    // Sin tabla ni aletas, la patada no puede salir con tabla.
    const picked = pickDrills(["patada"], { count: 5, equipmentAvailable: ["snorkel"], rng: () => 0 });
    for (const d of picked) {
      if (d.equipment.length > 0 && !d.equipmentOptional) {
        expect(d.equipment.every((e) => e === "snorkel"), d.id).toBe(true);
      }
    }
  });
});

describe("drillIsAvailable", () => {
  const conTabla = SWIM_DRILL_REPERTOIRE.find((d) => d.id === "patada_tabla")!;
  const sinMaterial = SWIM_DRILL_REPERTOIRE.find((d) => d.id === "catch_up")!;
  const opcional = SWIM_DRILL_REPERTOIRE.find((d) => d.id === "sculling_frontal")!;

  it("el que no necesita material siempre se puede", () => {
    expect(drillIsAvailable(sinMaterial, [])).toBe(true);
  });

  it("el que lo necesita se descarta si no está", () => {
    expect(drillIsAvailable(conTabla, ["palas"])).toBe(false);
    expect(drillIsAvailable(conTabla, ["tabla"])).toBe(true);
  });

  it("el material OPCIONAL no descarta el ejercicio", () => {
    expect(drillIsAvailable(opcional, ["palas"])).toBe(true);
  });

  it("sin lista de material declarada, no se filtra nada", () => {
    expect(drillIsAvailable(conTabla, undefined)).toBe(true);
    expect(drillIsAvailable(conTabla, [])).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. El verificador anti-invención (el encargo del coach)                     */
/* -------------------------------------------------------------------------- */

describe("matchDrillsInText", () => {
  it("reconoce el ejercicio por su nombre", () => {
    expect(matchDrillsInText("4x50 con snorkel, 6-1-6 alternando").map((d) => d.id)).toContain(
      "seis_uno_seis",
    );
  });

  it("reconoce el ejercicio por un sinónimo", () => {
    expect(matchDrillsInText("6x25 fist drill").map((d) => d.id)).toContain("puno_cerrado");
    expect(matchDrillsInText("8x50 en relevo").map((d) => d.id)).toContain("catch_up");
  });

  it("no reconoce nada en un drill INVENTADO", () => {
    expect(matchDrillsInText("6x50 de hipopresivos acuáticos con tensor dorsal")).toEqual([]);
  });

  it("no reconoce nada en 'técnica' a secas", () => {
    expect(matchDrillsInText("4x50 técnica")).toEqual([]);
  });

  it("es insensible a acentos y mayúsculas", () => {
    expect(matchDrillsInText("PUÑO CERRADO").map((d) => d.id)).toContain("puno_cerrado");
  });
});

describe("noteNamesADrill", () => {
  it("acepta una nota que nombra un ejercicio real", () => {
    expect(noteNamesADrill("6-1-6 alternando — foco en codo alto y rolido")).toBe(true);
  });

  it("rechaza las vaguedades que el coach no quiere", () => {
    expect(noteNamesADrill("técnica variada")).toBe(false);
    expect(noteNamesADrill("drills variados")).toBe(false);
    expect(noteNamesADrill("ejercicios de técnica")).toBe(false);
  });

  it("rechaza la nota vacía", () => {
    expect(noteNamesADrill("")).toBe(false);
    expect(noteNamesADrill(null)).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Metros a partir de una duración                                          */
/* -------------------------------------------------------------------------- */

describe("metersFromDuration", () => {
  it("crece con la duración", () => {
    expect(metersFromDuration(20, 5, 25)).toBeGreaterThan(metersFromDuration(10, 5, 25));
  });

  it("un nivel más alto cubre más metros en el mismo tiempo", () => {
    expect(metersFromDuration(15, 9, 25)).toBeGreaterThan(metersFromDuration(15, 2, 25));
  });

  it("redondea a la piscina", () => {
    expect(metersFromDuration(13, 5, 25) % 25).toBe(0);
    expect(metersFromDuration(13, 5, 50) % 50).toBe(0);
  });

  it("nunca devuelve menos de un largo", () => {
    expect(metersFromDuration(0.1, 1, 50)).toBeGreaterThanOrEqual(50);
  });

  it("el ritmo de técnica es lento a propósito (>=110 s/100 m)", () => {
    for (let n = 1; n <= 10; n++) expect(techniquePaceSecPer100(n)).toBeGreaterThanOrEqual(110);
  });
});

describe("missingTechniqueMetersQuestion", () => {
  it("pregunta por metros y ofrece los minutos como alternativa", () => {
    const q = missingTechniqueMetersQuestion("Agarre / codo caído");
    expect(q).toMatch(/cuántos metros/i);
    expect(q).toMatch(/minutos/i);
  });

  it("funciona sin carencia identificada", () => {
    expect(missingTechniqueMetersQuestion(null)).toMatch(/cuántos metros/i);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Memoria y semilla de pickDrills (18-oct-2026)                            */
/* -------------------------------------------------------------------------- */

describe("pickDrills — memoria y semilla", () => {
  it("con la misma semilla elige lo mismo (determinista en tests)", () => {
    const a = pickDrills(["agarre_codo_caido", "respiracion"], { count: 3, seed: 11 }).map((d) => d.id);
    const b = pickDrills(["agarre_codo_caido", "respiracion"], { count: 3, seed: 11 }).map((d) => d.id);
    expect(a).toEqual(b);
  });

  it("semillas distintas varían la elección", () => {
    const sets = new Set(
      Array.from({ length: 10 }, (_, i) => pickDrills(["agarre_codo_caido"], { count: 2, seed: i }).map((d) => d.id).join()),
    );
    expect(sets.size).toBeGreaterThan(1);
  });

  it("evita los ejercicios usados hace poco mientras la carencia tenga otros", () => {
    const usados = pickDrills(["agarre_codo_caido"], { count: 3, seed: 1 }).map((d) => d.id);
    const ahora = pickDrills(["agarre_codo_caido"], { count: 3, seed: 1, avoidIds: usados }).map((d) => d.id);
    expect(ahora.length).toBeGreaterThan(0);
    for (const id of ahora) expect(usados).not.toContain(id);
  });

  it("si la carencia SOLO tiene ejercicios ya usados, repite antes que dejarla sin atender", () => {
    const todos = drillsForCarencia("entrada_mano").map((d) => d.id);
    const picked = pickDrills(["entrada_mano"], { count: 1, seed: 2, avoidIds: todos });
    expect(picked).toHaveLength(1);
    expect(picked[0].carencias).toContain("entrada_mano");
  });

  it("dos peticiones seguidas por la misma carencia, pasando lo de la primera, no repiten", () => {
    const primera = pickDrills(["patada"], { count: 2, seed: "conv-1" });
    const segunda = pickDrills(["patada"], { count: 2, seed: "conv-1", avoidIds: primera.map((d) => d.id) });
    expect(segunda.map((d) => d.id).some((id) => primera.some((p) => p.id === id))).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Revisión del repertorio y del verificador (18-oct-2026)                  */
/* -------------------------------------------------------------------------- */

describe("repertorio — correcciones del 18-oct", () => {
  it("«entrada de mano» ya NO devuelve el punto muerto (catch-up): sus ejercicios hablan de la entrada", () => {
    expect(drillById("catch_up")!.carencias).not.toContain("entrada_mano");
    for (let i = 0; i < 20; i++) {
      for (const d of pickDrills(["entrada_mano"], { count: 3, seed: i })) expect(d.id).not.toBe("catch_up");
    }
  });

  it("el vocabulario del entrenador identifica sus ejercicios: PM, puntos muertos, PUÑOS, N1BZ, TUBO", () => {
    expect(matchDrillsInText("4x50 PM").map((d) => d.id)).toEqual(["catch_up"]);
    expect(matchDrillsInText("4x50 puntos muertos").map((d) => d.id)).toEqual(["catch_up"]);
    expect(matchDrillsInText("4x25 PUÑOS").map((d) => d.id)).toEqual(["puno_cerrado"]);
    expect(matchDrillsInText("4x50 N1BZ").map((d) => d.id)).toEqual(["un_brazo"]);
    expect(matchDrillsInText("técnica con tubo").map((d) => d.id)).toEqual(["respiracion_snorkel_progresiva"]);
  });

  it("`PMD` (punto muerto DOBLE) es otro ejercicio suyo: no se lee como catch-up, ni PM como PMD", () => {
    expect(matchDrillsInText("4x75 25 PUÑOS - 25 PMD - 25 PROG").map((d) => d.id)).toEqual(["puno_cerrado", "punto_muerto_doble"]);
    expect(matchDrillsInText("punto muerto doble").map((d) => d.id)).toEqual(["punto_muerto_doble"]);
    expect(matchDrillsInText("puntos muertos dobles").map((d) => d.id)).toEqual(["punto_muerto_doble"]);
    expect(matchDrillsInText("4x50 PM").map((d) => d.id)).toEqual(["catch_up"]);
    expect(matchDrillsInText("4x50 PM - 4x50 PMD").map((d) => d.id).sort()).toEqual(["catch_up", "punto_muerto_doble"]);
  });

  it("GAMBRILL y VML (sus siglas y sus nombres) se leen como ejercicios del repertorio", () => {
    expect(matchDrillsInText("8x50 (25 GAMBRILL - 25Z2)").map((d) => d.id)).toEqual(["gambrill"]);
    expect(matchDrillsInText("600 AL PA VML resp C3").map((d) => d.id)).toEqual(["virajes_muy_largos"]);
    expect(matchDrillsInText("virajes muy largos").map((d) => d.id)).toEqual(["virajes_muy_largos"]);
  });

  it("DESC es «descompensado» (dictado 20-oct-2026): patada y posición del cuerpo, y no se confunde con otros", () => {
    expect([...drillById("descompensado")!.carencias].sort()).toEqual(["patada", "posicion_cuerpo"]);
    expect(matchDrillsInText("25 tocando agua - 25 descompensado - 25 gambrill").map((d) => d.id)).toEqual(["gambrill", "descompensado"]);
    expect(matchDrillsInText("4x150 50Z1-25 DESC-50Z1-25ESP").map((d) => d.id)).toEqual(["descompensado"]);
    expect(matchDrillsInText("4x50 desc").map((d) => d.id)).toEqual(["descompensado"]);
    // Colisiones: ni descanso, ni descendente, ni descripción lo activan.
    for (const t of ["descanso 30\"", "pirámide descendente", "descripción del entreno", "descalzo", "descubre"]) {
      expect(matchDrillsInText(t).map((d) => d.id), t).not.toContain("descompensado");
    }
  });

  it("carencias dictadas el 19-oct-2026: PMD, GAMBRILL y VML", () => {
    const c = (id: string) => [...drillById(id)!.carencias].sort();
    expect(c("punto_muerto_doble")).toEqual(["deslizamiento", "entrada_mano", "posicion_cuerpo", "rolido_cadera"]);
    expect(c("gambrill")).toEqual(["patada", "rolido_cadera"]);
    expect(c("virajes_muy_largos")).toEqual(["deslizamiento", "patada", "posicion_cuerpo", "respiracion"]);
  });

  it("el snorkel quita la respiración, no la entrena: sin `respiracion`", () => {
    expect([...drillById("respiracion_snorkel_progresiva")!.carencias].sort()).toEqual(["agarre_codo_caido", "posicion_cuerpo"]);
    expect(drillsForCarencia("respiracion").map((d) => d.id)).not.toContain("respiracion_snorkel_progresiva");
  });

  it("gana la coincidencia más larga: «rolido con snorkel» no cuenta además como «técnica con snorkel»", () => {
    expect(matchDrillsInText("6x50 rolido con snorkel").map((d) => d.id)).toEqual(["rolido_snorkel"]);
  });

  it("un FOCO no es un ejercicio: «foco en el rolido» no cuela «rolido con snorkel»", () => {
    expect(matchDrillsInText("6-1-6 alternando — foco en codo alto y rolido").map((d) => d.id)).toEqual(["seis_uno_seis"]);
  });

  it("palabra completa: un alias no muerde dentro de otra palabra", () => {
    expect(matchDrillsInText("pmdx")).toEqual([]);
    expect(matchDrillsInText("tablas de multiplicar")).toEqual([]);
  });
});
