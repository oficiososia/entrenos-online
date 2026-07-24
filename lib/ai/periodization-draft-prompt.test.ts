/**
 * Guardarraíles del copiloto de alta de periodización.
 *
 * Cada bloque de tests corresponde a un fallo REAL observado recorriendo la app
 * (sesión del 24/07): el copiloto pidió confirmar el atleta tres veces y la
 * metodología dos, cambió de recomendación sin motivo, dijo "Listo. Procedo a
 * crear" sin crear nada, y soltó `athlete_id` y `block_issurin` a un entrenador.
 */

import { describe, expect, it } from "vitest";

import {
  buildDraftStateBlock,
  buildHistoryBlock,
  claimsPlanCreated,
  confirmedLines,
  creationLaunchedReply,
  detectCreateIntent,
  methodologyNameById,
  missingRequiredFields,
  parseIntent,
  sanitizeCopilotReply,
  truthfulCreationReply,
} from "@/lib/ai/periodization-draft-prompt";
import {
  emptyDraft,
  type ConversationalDraft,
} from "@/lib/periodization/conversational-draft";
import type { MethodologyListItem } from "@/lib/methodologies/queries";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const ATHLETE_UUID = "3f2a1c9e-1111-4b2a-8c1d-9e0f1a2b3c4d";
const CEJUELA_UUID = "91a2b3c4-2222-4d5e-8f60-112233445566";

const METHODOLOGIES: MethodologyListItem[] = [
  {
    id: CEJUELA_UUID,
    code: "cejuela",
    name: "Cejuela",
    description_short: "ECO como moneda de carga multidisciplina.",
    display_order: 1,
  },
  {
    id: "aa11bb22-3333-4444-5555-666677778888",
    code: "block_issurin",
    name: "Metodología por bloques (Issurin)",
    description_short: "Bloques concentrados de carga.",
    display_order: 2,
  },
  {
    id: "cc99dd88-7777-4666-8555-444433332222",
    code: "polarized_80_20",
    name: "Polarizado 80/20",
    description_short: "Mucho fácil, poco duro, casi nada en medio.",
    display_order: 3,
  },
];

/** El borrador tal y como quedó tras el turno 2 de la sesión real. */
function fullDraft(): ConversationalDraft {
  return {
    ...emptyDraft(ATHLETE_UUID),
    periodization_name: "Ironman Vitoria 2027 - review",
    event_name: "Ironman de Vitoria",
    event_date: "2027-05-30",
    sport: "triathlon",
    distance: "ironman",
    priority: "A",
    start_date: "2026-09-01",
    end_date: "2027-05-30",
    weekly_hours: "15",
    methodology_id: CEJUELA_UUID,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. No converge: "créalo ya" tiene que crear                                 */
/* -------------------------------------------------------------------------- */

describe("detectCreateIntent", () => {
  it("reconoce las órdenes de cierre de la sesión real", () => {
    // Turno 4 y turno 5 de la transcripción: ninguno disparó nada.
    expect(
      detectCreateIntent(
        "No, deja cejuela como acordamos. Mantén esas fechas y crea el plan",
      ),
    ).toBe(true);
    expect(detectCreateIntent("Sí, es él. Créalo ya, por favor")).toBe(true);
  });

  it("reconoce otras formas naturales de pedir el cierre", () => {
    for (const phrase of [
      "créalo",
      "Créala ya",
      "créamelo",
      "crea la periodización",
      "crear el plan ya",
      "dale de alta",
      "guárdalo",
      "guarda el plan",
      "hazlo ya",
      "Adelante, crea el plan",
    ]) {
      expect(detectCreateIntent(phrase), phrase).toBe(true);
    }
  });

  it("no dispara con frases que no piden crear", () => {
    for (const phrase of [
      "",
      "Miguel Benito, triatleta, 15 horas semanales",
      "Llámalo 'Ironman Vitoria 2027 - review'",
      "Sí, es ese. Aplica cejuela y que empiece el 1 de septiembre de 2026",
      "¿Qué metodología me recomiendas?",
      "Ya está creado el mesociclo base",
    ]) {
      expect(detectCreateIntent(phrase), phrase).toBe(false);
    }
  });

  it("respeta la negación explícita del entrenador", () => {
    expect(detectCreateIntent("Todavía no lo crees, antes revisa las fechas")).toBe(
      false,
    );
    expect(detectCreateIntent("No crees el plan aún")).toBe(false);
    expect(detectCreateIntent("Espera, no lo crees")).toBe(false);
  });
});

describe("parseIntent", () => {
  it("solo acepta el literal create_plan", () => {
    expect(parseIntent("create_plan")).toBe("create_plan");
    expect(parseIntent("continue")).toBe("continue");
    expect(parseIntent("crear")).toBe("continue");
    expect(parseIntent(undefined)).toBe("continue");
    expect(parseIntent(null)).toBe("continue");
    expect(parseIntent(42)).toBe("continue");
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Afirma lo que no hace                                                    */
/* -------------------------------------------------------------------------- */

describe("claimsPlanCreated", () => {
  it("caza la frase exacta de la sesión real", () => {
    expect(
      claimsPlanCreated(
        "Listo. Procedo a crear la periodización. ¿Confirmas que aplique la metodología 'cejuela'?",
      ),
    ).toBe(true);
  });

  it("caza otras atribuciones de una acción que no puede ejecutar", () => {
    for (const reply of [
      "He creado el plan con las fechas acordadas.",
      "Estoy creando la periodización ahora mismo.",
      "Ya está creada, revísala cuando quieras.",
      "Periodización creada.",
      "Acabo de crear el plan.",
      "Voy a dar de alta el plan.",
    ]) {
      expect(claimsPlanCreated(reply), reply).toBe(true);
    }
  });

  it("no marca mensajes honestos", () => {
    for (const reply of [
      "El borrador está completo. Pulsa Crear periodización y lo cierro.",
      "Todavía no puedo crear el plan: falta la fecha de fin.",
      "¿Hacia qué prueba y fecha planificamos?",
      "Recomiendo Cejuela por la distancia y las horas semanales.",
      "Creo que con 15 h/semana el bloque específico se te queda corto.",
    ]) {
      expect(claimsPlanCreated(reply), reply).toBe(false);
    }
  });

  it("los mensajes honestos que genera la app nunca se autodetectan como mentira", () => {
    expect(claimsPlanCreated(truthfulCreationReply([]))).toBe(false);
    expect(
      claimsPlanCreated(truthfulCreationReply(["el atleta", "la fecha de fin"])),
    ).toBe(false);
  });
});

describe("truthfulCreationReply", () => {
  it("dice exactamente qué falta, sin prometer nada", () => {
    expect(truthfulCreationReply(["la fecha de fin"])).toContain(
      "falta la fecha de fin",
    );
    expect(
      truthfulCreationReply(["el atleta", "el nombre del plan", "la fecha de fin"]),
    ).toContain("falta el atleta, el nombre del plan y la fecha de fin");
  });

  it("sin nada que falte, remite al botón en vez de fingir que crea", () => {
    const reply = truthfulCreationReply([]);
    expect(reply).toContain("Crear periodización");
    expect(claimsPlanCreated(reply)).toBe(false);
  });
});

describe("creationLaunchedReply", () => {
  it("nombra el plan cuando lo hay", () => {
    expect(creationLaunchedReply("Ironman Vitoria 2027")).toContain(
      "Ironman Vitoria 2027",
    );
    expect(creationLaunchedReply("   ")).toContain("Creando el plan");
  });
});

/* -------------------------------------------------------------------------- */
/* 3. No repreguntar lo ya confirmado                                          */
/* -------------------------------------------------------------------------- */

describe("missingRequiredFields", () => {
  it("un borrador vacío pide los cuatro requeridos", () => {
    expect(missingRequiredFields(emptyDraft())).toEqual([
      "el atleta",
      "el nombre del plan",
      "la fecha de inicio",
      "la fecha de fin",
    ]);
  });

  it("un borrador completo no pide nada", () => {
    expect(missingRequiredFields(fullDraft())).toEqual([]);
  });

  it("detecta el rango invertido", () => {
    const d = { ...fullDraft(), start_date: "2027-06-01" };
    expect(missingRequiredFields(d)).toEqual([
      "un rango de fechas válido (el fin cae antes que el inicio)",
    ]);
  });
});

describe("confirmedLines", () => {
  it("lista los datos ya cerrados con nombres legibles", () => {
    const lines = confirmedLines(fullDraft(), {
      athleteName: "Miguel Benito Castellanos",
      methodologies: METHODOLOGIES,
    });
    const joined = lines.join("\n");

    expect(joined).toContain("Miguel Benito Castellanos");
    expect(joined).toContain("Ironman Vitoria 2027 - review");
    expect(joined).toContain("Cejuela");
    expect(joined).toContain("Triatlón");
    expect(joined).toContain("2026-09-01");
  });

  it("no filtra ni un id ni un código interno", () => {
    const joined = confirmedLines(fullDraft(), {
      athleteName: "Miguel Benito Castellanos",
      methodologies: METHODOLOGIES,
    }).join("\n");

    expect(joined).not.toContain(ATHLETE_UUID);
    expect(joined).not.toContain(CEJUELA_UUID);
    expect(joined).not.toContain("athlete_id");
    expect(joined).not.toContain("methodology_id");
    expect(joined).not.toContain("cejuela"); // el code en minúscula, no el nombre
  });

  it("un borrador vacío no confirma nada", () => {
    expect(confirmedLines(emptyDraft(), { methodologies: METHODOLOGIES })).toEqual(
      ["Prioridad de la prueba: A - Principal"],
    );
  });
});

describe("buildDraftStateBlock", () => {
  it("prohíbe repreguntar lo confirmado y acota lo preguntable", () => {
    const block = buildDraftStateBlock(
      { ...fullDraft(), end_date: "" },
      { athleteName: "Miguel Benito Castellanos", methodologies: METHODOLOGIES },
    );

    expect(block).toContain("PROHIBIDO volver a preguntarlo");
    expect(block).toContain("Miguel Benito Castellanos");
    expect(block).toContain("FALTA PARA PODER CREAR");
    expect(block).toContain("la fecha de fin");
  });

  it("con el borrador completo ordena NO preguntar", () => {
    const block = buildDraftStateBlock(fullDraft(), {
      athleteName: "Miguel Benito Castellanos",
      methodologies: METHODOLOGIES,
    });

    expect(block).toContain("NO FALTA NADA");
    expect(block).not.toContain("FALTA PARA PODER CREAR");
  });

  it("marca la metodología como decidida para que no proponga otra", () => {
    const block = buildDraftStateBlock(fullDraft(), {
      athleteName: "Miguel Benito Castellanos",
      methodologies: METHODOLOGIES,
    });

    expect(block).toContain("YA APLICADA y decidida");
  });

  it("REGRESIÓN: el modelo nunca ve un UUID ni un nombre de columna", () => {
    const block = buildDraftStateBlock(fullDraft(), {
      athleteName: "Miguel Benito Castellanos",
      methodologies: METHODOLOGIES,
    });

    // Antes se volcaba `athlete_id: <uuid>` / `methodology_id: <uuid>`: el modelo
    // no podía saber que el atleta ya estaba elegido y repreguntaba en bucle.
    expect(block).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
    expect(block).not.toMatch(/\b[a-z]+_(id|code|date|name|text|hours)\b/);
  });
});

describe("buildHistoryBlock", () => {
  it("vacío si no hay historial", () => {
    expect(buildHistoryBlock(undefined)).toBe("");
    expect(buildHistoryBlock([])).toBe("");
  });

  it("etiqueta los turnos y avisa de no repetirse", () => {
    const block = buildHistoryBlock([
      { role: "assistant", text: "Recomiendo Cejuela." },
      { role: "user", text: "Sí, aplícala." },
    ]);
    expect(block).toContain("Tú: Recomiendo Cejuela.");
    expect(block).toContain("Entrenador: Sí, aplícala.");
    expect(block).toContain("vuelvas a recomendar lo que ya recomendaste");
  });

  it("recorta a los últimos turnos", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      role: "user" as const,
      text: `turno ${i}`,
    }));
    const block = buildHistoryBlock(many);
    expect(block).not.toContain("turno 0\n");
    expect(block).toContain("turno 29");
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Nada de códigos internos en el chat                                      */
/* -------------------------------------------------------------------------- */

describe("sanitizeCopilotReply", () => {
  it("traduce el código de metodología al nombre del catálogo", () => {
    const out = sanitizeCopilotReply(
      "Recomiendo metodología por bloques (block_issurin) para el bloque específico.",
      METHODOLOGIES,
    );
    expect(out).not.toContain("block_issurin");
    expect(out).toContain("Metodología por bloques (Issurin)");
  });

  it("traduce también el código entre comillas o backticks", () => {
    expect(
      sanitizeCopilotReply("Aplico `polarized_80_20`.", METHODOLOGIES),
    ).toBe("Aplico Polarizado 80/20.");
    expect(
      sanitizeCopilotReply('Aplico "polarized_80_20".', METHODOLOGIES),
    ).not.toContain("polarized_80_20");
  });

  it("no duplica cuando el código ya es el nombre legible", () => {
    const out = sanitizeCopilotReply(
      "Mantengo Cejuela como acordamos.",
      METHODOLOGIES,
    );
    expect(out).toBe("Mantengo Cejuela como acordamos.");
  });

  it("traduce los nombres de columna que se filtran al chat", () => {
    const out = sanitizeCopilotReply(
      "¿Confirmas que 'Miguel Benito' es el atleta a crear o me das su athlete_id?",
      METHODOLOGIES,
    );
    expect(out).not.toContain("athlete_id");
    expect(out).toContain("el atleta");
  });

  it("prefiere la clave más larga (weekly_hours_target gana a weekly_hours)", () => {
    const out = sanitizeCopilotReply("Actualizo weekly_hours_target a 15.");
    expect(out).toBe("Actualizo las horas por semana a 15.");
  });

  it("cubre el resto de campos del borrador", () => {
    const out = sanitizeCopilotReply(
      "Necesito start_date, end_date, event_date y methodology_code.",
    );
    expect(out).not.toMatch(/_(id|code|date|name|text)\b/);
  });

  it("quita em-dash y formato de código", () => {
    expect(sanitizeCopilotReply("Base — 12 semanas")).toBe("Base - 12 semanas");
    expect(sanitizeCopilotReply("Pulsa `Crear periodización`")).toBe(
      "Pulsa Crear periodización",
    );
  });

  it("deja intacto un mensaje ya limpio", () => {
    const clean =
      "Recomiendo Cejuela: 39 semanas hasta Vitoria dan margen para dos bloques base.";
    expect(sanitizeCopilotReply(clean, METHODOLOGIES)).toBe(clean);
  });
});

describe("methodologyNameById", () => {
  it("resuelve el nombre legible y nunca devuelve el id", () => {
    expect(methodologyNameById(CEJUELA_UUID, METHODOLOGIES)).toBe("Cejuela");
    expect(methodologyNameById("", METHODOLOGIES)).toBe("");
    expect(methodologyNameById("no-existe", METHODOLOGIES)).toBe("");
  });
});
