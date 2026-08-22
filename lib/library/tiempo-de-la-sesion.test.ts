import { describe, it, expect } from "vitest";
import {
  tiempoDeLaEstructura,
  tiempoDeLaSesion,
  ritmoDelNivelDesdeUmbral,
  METROS_DE_LA_UNIDAD,
  type RitmoDelNivel,
  type ParteDeLaSesion,
} from "./tiempo-de-la-sesion";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Azúcar de fixtures                                                          */
/* -------------------------------------------------------------------------- */

const estructura = (...steps: Step[]): WorkoutStructure => ({ version: 1, steps });

/** Ritmo plano: el mismo para todas las zonas. Lo justo para medir la fórmula. */
const ritmoPlano = (
  segundosPorUnidad: number,
  metrosDeLaUnidad = 100,
  nivelN: number | null = 4,
): RitmoDelNivel => ({
  segundosPorUnidad: () => segundosPorUnidad,
  metrosDeLaUnidad,
  nivelN,
});

/** 1:30 /100 m — el ritmo con el que el entrenador cuenta una sesión de fondo. */
const NADO_90_POR_100 = ritmoPlano(90, 100, 4);

/* -------------------------------------------------------------------------- */
/* Lo que resuelve: los metros cuentan                                        */
/* -------------------------------------------------------------------------- */

describe("tiempoDeLaEstructura · natación medida en metros", () => {
  it("estima el tiempo de unos metros con el ritmo de su zona", () => {
    // 4x100 Z3 a 1:30/100 → 4 × 90 s = 6 min. Sin un solo `duration_s`.
    const t = tiempoDeLaEstructura(
      estructura({
        type: "repeat",
        reps: 4,
        children: [{ type: "interval", distance_m: 100, target: { zone: "Z3" } }],
      }),
      "natacion",
      NADO_90_POR_100,
    );

    expect(t.segundos).toBe(360);
    expect(t.estimados).toBe(360);
    expect(t.declarados).toBe(0);
    expect(t.motivos).toEqual([]);
  });

  it("sin ritmo del nivel no inventa un número: dice que falta el umbral", () => {
    const t = tiempoDeLaEstructura(
      estructura({ type: "interval", distance_m: 400, target: { zone: "Z3" } }),
      "natacion",
      null,
    );

    expect(t.segundos).toBeNull();
    expect(t.motivos).toContain("sin_umbral");
  });

  it("una zona sin ritmo en el nivel tampoco se estima", () => {
    // El nivel tiene ritmo de Z3 pero no de Z6: solo se puede estimar lo primero.
    const soloZ3: RitmoDelNivel = {
      segundosPorUnidad: (zona) => (zona === "Z3" ? 90 : null),
      metrosDeLaUnidad: 100,
      nivelN: 4,
    };
    const t = tiempoDeLaEstructura(
      estructura({ type: "interval", distance_m: 100, target: { zone: "Z6" } }),
      "natacion",
      soloZ3,
    );

    expect(t.segundos).toBeNull();
    expect(t.motivos).toEqual(["sin_umbral"]);
  });

  it("metros sin zona declarada: no hay ritmo que aplicarles", () => {
    const t = tiempoDeLaEstructura(
      estructura({ type: "interval", distance_m: 200 }),
      "natacion",
      NADO_90_POR_100,
    );

    expect(t.segundos).toBeNull();
    expect(t.motivos).toEqual(["sin_zona"]);
  });

  it("lee la zona con el criterio de la app: de un rango toma el extremo alto", () => {
    // "Z4-Z5" es Z5 (zoneNumber). El ritmo se pide con el código tal cual y el
    // buscador del nivel lo normaliza igual.
    const soloZ5: RitmoDelNivel = {
      segundosPorUnidad: (zona) => (zona === "Z4-Z5" ? 75 : null),
      metrosDeLaUnidad: 100,
      nivelN: 6,
    };
    const t = tiempoDeLaEstructura(
      estructura({ type: "interval", distance_m: 200, target: { zone: "Z4-Z5" } }),
      "natacion",
      soloZ5,
    );

    expect(t.segundos).toBe(150);
  });
});

/* -------------------------------------------------------------------------- */
/* El caso que da nombre al módulo: 3.200 m ≠ «1 min»                          */
/* -------------------------------------------------------------------------- */

describe("tiempoDeLaEstructura · el caso de los 3.200 m de nado", () => {
  /** 8x400 Z3 r=10" — 3.200 m nadados y 80 s cronometrados. */
  const losTresMilDoscientos = estructura({
    type: "repeat",
    reps: 8,
    children: [
      { type: "interval", distance_m: 400, target: { zone: "Z3" } },
      { type: "rest", duration_s: 10 },
    ],
  });

  it("no sale «1 min»: los 3.200 m pesan más que los descansos", () => {
    const t = tiempoDeLaEstructura(losTresMilDoscientos, "natacion", NADO_90_POR_100);

    // Lo que enseñaba la escalera antes: solo los descansos, 80 s = 1 min.
    expect(t.declarados).toBe(80);
    expect(t.segundos).not.toBeNull();
    expect(t.segundos!).toBeGreaterThan(80 * 10);

    // Y lo que tiene que enseñar: del orden de 45-60 min a 1:30/100.
    const minutos = t.segundos! / 60;
    expect(minutos).toBeGreaterThanOrEqual(45);
    expect(minutos).toBeLessThanOrEqual(60);

    // 8 × 400 m a 90 s/100 = 2.880 s de nado + 80 s de descanso.
    expect(t.estimados).toBe(2880);
    expect(t.segundos).toBe(2960);
  });

  it("sin ritmo, esos mismos 3.200 m no dan tiempo ninguno: dan null", () => {
    const t = tiempoDeLaEstructura(losTresMilDoscientos, "natacion", null);

    expect(t.segundos).toBeNull();
    expect(t.motivos).toContain("sin_umbral");
    // Los 80 s de descanso se contaron, pero NO se sirven como el total.
    expect(t.declarados).toBe(80);
  });
});

/* -------------------------------------------------------------------------- */
/* Mezcla de unidades, repeticiones y rampas                                  */
/* -------------------------------------------------------------------------- */

describe("tiempoDeLaEstructura · mezcla y anidamiento", () => {
  it("suma lo declarado y lo estimado, y dice cuánto es cada cosa", () => {
    const t = tiempoDeLaEstructura(
      estructura(
        { type: "interval", duration_s: 600, target: { zone: "Z1" } }, // 10' declarados
        { type: "interval", distance_m: 800, target: { zone: "Z3" } }, // 800 m → 720 s
        { type: "rest", duration_s: 120 }, // 2' declarados
      ),
      "natacion",
      NADO_90_POR_100,
    );

    expect(t.declarados).toBe(720);
    expect(t.estimados).toBe(720);
    expect(t.segundos).toBe(1440);
    expect(t.motivos).toEqual([]);
  });

  it("los repeat anidados se expanden por sus reps", () => {
    // 3 × (2 × (100 m Z3 + 20\")) = 600 m y 120 s.
    const t = tiempoDeLaEstructura(
      estructura({
        type: "repeat",
        reps: 3,
        children: [
          {
            type: "repeat",
            reps: 2,
            children: [
              { type: "interval", distance_m: 100, target: { zone: "Z3" } },
              { type: "rest", duration_s: 20 },
            ],
          },
        ],
      }),
      "natacion",
      NADO_90_POR_100,
    );

    expect(t.estimados).toBe(540); // 6 × 90 s
    expect(t.declarados).toBe(120); // 6 × 20 s
    expect(t.segundos).toBe(660);
  });

  it("una rampa en metros se reparte a mitades entre su zona de salida y la de llegada", () => {
    const porZona: RitmoDelNivel = {
      segundosPorUnidad: (zona) =>
        zona === "Z2" ? 100 : zona === "Z4" ? 80 : null,
      metrosDeLaUnidad: 100,
      nivelN: 5,
    };
    const t = tiempoDeLaEstructura(
      estructura({
        type: "ramp",
        distance_m: 400,
        ramp_from: { zone: "Z2" },
        ramp_to: { zone: "Z4" },
      }),
      "natacion",
      porZona,
    );

    // 200 m a 100 s/100 (200 s) + 200 m a 80 s/100 (160 s).
    expect(t.segundos).toBe(360);
    expect(t.estimados).toBe(360);
  });

  it("un descanso abierto (sin medida ninguna) deja la parte sin tiempo", () => {
    // `r':la bajada` es un descanso de verdad, pero dura lo que dure.
    const t = tiempoDeLaEstructura(
      estructura(
        { type: "interval", distance_m: 400, target: { zone: "Z3" } },
        { type: "rest", note: "la bajada" },
      ),
      "natacion",
      NADO_90_POR_100,
    );

    expect(t.segundos).toBeNull();
    expect(t.motivos).toEqual(["sin_medida"]);
  });

  it("una estructura vacía no dura 0: no se puede decir cuánto dura", () => {
    const t = tiempoDeLaEstructura(estructura(), "natacion", NADO_90_POR_100);

    expect(t.segundos).toBeNull();
    expect(t.motivos).toEqual(["sin_medida"]);
  });

  it("lo que no es una estructura válida se dice, no se cuenta como cero", () => {
    expect(tiempoDeLaEstructura(null, "natacion", NADO_90_POR_100).motivos).toEqual([
      "estructura_ilegible",
    ]);
    expect(tiempoDeLaEstructura({ pasos: [] }, "natacion", null).segundos).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Ciclismo: de vatios y metros no sale un tiempo                             */
/* -------------------------------------------------------------------------- */

describe("tiempoDeLaEstructura · ciclismo", () => {
  it("metros en bici: nunca un número, siempre el motivo", () => {
    const t = tiempoDeLaEstructura(
      estructura({ type: "interval", distance_m: 20000, target: { zone: "Z3" } }),
      "ciclismo",
      // Aunque alguien le colase un ritmo, en bici no se usa.
      ritmoPlano(200, 1000, 6),
    );

    expect(t.segundos).toBeNull();
    expect(t.motivos).toEqual(["ciclismo_en_metros"]);
    expect(t.estimados).toBe(0);
  });

  it("en bici lo declarado por tiempo sí se suma con normalidad", () => {
    const t = tiempoDeLaEstructura(
      estructura(
        { type: "interval", duration_s: 1800, target: { zone: "Z2" } },
        { type: "interval", duration_s: 900, target: { zone: "Z4" } },
      ),
      "ciclismo",
      null,
    );

    expect(t.segundos).toBe(2700);
    expect(t.declarados).toBe(2700);
  });

  it("no hay ritmo de nivel para bici: el umbral son vatios", () => {
    expect(METROS_DE_LA_UNIDAD.ciclismo).toBeNull();
    expect(
      ritmoDelNivelDesdeUmbral({
        disciplina: "ciclismo",
        umbralSegundos: 240,
        bandas: [{ zone_code: "Z3", pct_low: 0.8, pct_high: 0.9 }],
      }),
    ).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Carrera: la unidad del ritmo es el km                                      */
/* -------------------------------------------------------------------------- */

describe("tiempoDeLaEstructura · carrera", () => {
  it("los metros de carrera se convierten con el ritmo por km", () => {
    // 5.000 m a 4:00 /km → 20 min.
    const t = tiempoDeLaEstructura(
      estructura({ type: "interval", distance_m: 5000, target: { zone: "Z3" } }),
      "carrera",
      ritmoPlano(240, 1000, 7),
    );

    expect(t.segundos).toBe(1200);
    expect(METROS_DE_LA_UNIDAD.carrera).toBe(1000);
  });
});

/* -------------------------------------------------------------------------- */
/* El ritmo del nivel a partir del umbral                                     */
/* -------------------------------------------------------------------------- */

describe("ritmoDelNivelDesdeUmbral", () => {
  const bandas = [
    { zone_code: "Z2", pct_low: 0.7, pct_high: 0.8 },
    { zone_code: "Z4", pct_low: 0.98, pct_high: 1.02 },
  ];

  it("saca el ritmo de cada zona del umbral del nivel", () => {
    const r = ritmoDelNivelDesdeUmbral({
      disciplina: "natacion",
      umbralSegundos: 90, // 1:30 /100 m
      bandas,
      nivelN: 4,
    });

    expect(r).not.toBeNull();
    expect(r!.metrosDeLaUnidad).toBe(100);
    expect(r!.nivelN).toBe(4);

    // Z2 al punto medio de la banda: (90/0,7 + 90/0,8) / 2 ≈ 120,5 s/100 m.
    expect(r!.segundosPorUnidad("Z2")).toBeCloseTo((90 / 0.7 + 90 / 0.8) / 2, 6);
    // Z4 rodea el umbral: el punto medio queda pegado a 90 s.
    expect(r!.segundosPorUnidad("Z4")).toBeCloseTo((90 / 0.98 + 90 / 1.02) / 2, 6);
    // Una zona que el nivel no declara no se inventa.
    expect(r!.segundosPorUnidad("Z6")).toBeNull();
    expect(r!.segundosPorUnidad(null)).toBeNull();
  });

  it("una zona más dura da un ritmo más rápido que una suave", () => {
    const r = ritmoDelNivelDesdeUmbral({
      disciplina: "natacion",
      umbralSegundos: 90,
      bandas,
    })!;

    expect(r.segundosPorUnidad("Z4")!).toBeLessThan(r.segundosPorUnidad("Z2")!);
  });

  it("sin umbral no hay ritmo: no se estima nada (regla dura)", () => {
    for (const umbral of [null, undefined, 0, -5, Number.NaN]) {
      expect(
        ritmoDelNivelDesdeUmbral({
          disciplina: "natacion",
          umbralSegundos: umbral,
          bandas,
        }),
      ).toBeNull();
    }
  });

  it("normaliza el código de zona de las bandas ('z4' y 'Z4' son la misma)", () => {
    const r = ritmoDelNivelDesdeUmbral({
      disciplina: "natacion",
      umbralSegundos: 90,
      bandas: [{ zone_code: "z4", pct_low: 1, pct_high: 1 }],
    })!;

    expect(r.segundosPorUnidad("Z4")).toBe(90);
  });
});

/* -------------------------------------------------------------------------- */
/* La sesión entera                                                            */
/* -------------------------------------------------------------------------- */

describe("tiempoDeLaSesion", () => {
  const calentamiento = estructura({
    type: "interval",
    distance_m: 400,
    target: { zone: "Z1" },
  });
  const principal = estructura({
    type: "repeat",
    reps: 8,
    children: [
      { type: "interval", distance_m: 100, target: { zone: "Z3" } },
      { type: "rest", duration_s: 15 },
    ],
  });
  const vuelta = estructura({ type: "interval", distance_m: 200, target: { zone: "Z1" } });

  const lasTres: ParteDeLaSesion[] = [
    { clave: "calentamiento", structure: calentamiento },
    { clave: "principal", structure: principal },
    { clave: "vuelta", structure: vuelta },
  ];

  it("con las tres partes puestas y ritmo, da el total de la sesión", () => {
    const s = tiempoDeLaSesion(lasTres, "natacion", NADO_90_POR_100);

    // 400 m (360 s) + 800 m (720 s) + 120 s de descansos + 200 m (180 s).
    expect(s.totalSegundos).toBe(360 + 720 + 120 + 180);
    expect(s.partesQueFaltan).toEqual([]);
    expect(s.porQueNoHayTotal).toBeNull();
    expect(s.porParte.principal!.segundos).toBe(840);
  });

  it("si falta la vuelta a la calma no hay total, y se nombra la que falta", () => {
    const s = tiempoDeLaSesion(
      [
        { clave: "calentamiento", structure: calentamiento },
        { clave: "principal", structure: principal },
        { clave: "vuelta", structure: null },
      ],
      "natacion",
      NADO_90_POR_100,
    );

    expect(s.totalSegundos).toBeNull();
    expect(s.partesQueFaltan).toEqual(["vuelta"]);
    expect(s.porQueNoHayTotal).toContain("vuelta a la calma");
    // Lo medido sigue estando: se puede enseñar por partes, no sumarlo.
    expect(s.porParte.principal!.segundos).toBe(840);
    expect(s.porParte.vuelta).toBeNull();
  });

  it("una parte que ni siquiera viene en la lista cuenta como que falta", () => {
    const s = tiempoDeLaSesion(
      [{ clave: "principal", structure: principal }],
      "natacion",
      NADO_90_POR_100,
    );

    expect(s.totalSegundos).toBeNull();
    expect(s.partesQueFaltan).toEqual(["calentamiento", "vuelta"]);
    expect(s.porQueNoHayTotal).toContain("faltan");
  });

  it("una parte que no se puede medir tumba el total aunque estén las tres", () => {
    const s = tiempoDeLaSesion(
      [
        { clave: "calentamiento", structure: calentamiento },
        { clave: "principal", structure: principal },
        {
          clave: "vuelta",
          structure: estructura({ type: "rest", note: "flojo hasta que salgas" }),
        },
      ],
      "natacion",
      NADO_90_POR_100,
    );

    expect(s.totalSegundos).toBeNull();
    expect(s.partesQueFaltan).toEqual([]);
    expect(s.porQueNoHayTotal).toContain("la vuelta a la calma");
    expect(s.porQueNoHayTotal).toContain("ni distancia ni duración");
  });

  it("sin umbral la sesión entera se queda sin total y lo explica", () => {
    const s = tiempoDeLaSesion(lasTres, "natacion", null);

    expect(s.totalSegundos).toBeNull();
    expect(s.porQueNoHayTotal).toContain("no consta el ritmo de ese nivel");
    expect(s.avisoDeProcedencia).toBeNull(); // no se ha estimado nada
  });

  it("avisa SIEMPRE de que el ritmo es el del nivel y no el del atleta", () => {
    const s = tiempoDeLaSesion(lasTres, "natacion", NADO_90_POR_100);

    expect(s.avisoDeProcedencia).toContain("ritmo del nivel N4");
    expect(s.avisoDeProcedencia).toContain("no con el de tu atleta");
  });

  it("sin nivel conocido sigue avisando de que el ritmo no es el del atleta", () => {
    const s = tiempoDeLaSesion(lasTres, "natacion", ritmoPlano(90, 100, null));

    expect(s.avisoDeProcedencia).toContain("ritmo del nivel");
    expect(s.avisoDeProcedencia).toContain("no con el de tu atleta");
  });

  it("no avisa de procedencia cuando todo el tiempo venía declarado", () => {
    const porTiempo = estructura({
      type: "interval",
      duration_s: 600,
      target: { zone: "Z2" },
    });
    const s = tiempoDeLaSesion(
      [
        { clave: "calentamiento", structure: porTiempo },
        { clave: "principal", structure: porTiempo },
        { clave: "vuelta", structure: porTiempo },
      ],
      "ciclismo",
      null,
    );

    expect(s.totalSegundos).toBe(1800);
    expect(s.avisoDeProcedencia).toBeNull();
  });

  it("avisa de procedencia aunque el total se caiga: el ritmo del nivel se usó igual", () => {
    const s = tiempoDeLaSesion(
      [
        { clave: "calentamiento", structure: calentamiento },
        { clave: "principal", structure: principal },
        { clave: "vuelta", structure: null },
      ],
      "natacion",
      NADO_90_POR_100,
    );

    expect(s.totalSegundos).toBeNull();
    expect(s.avisoDeProcedencia).toContain("ritmo del nivel N4");
  });

  it("la frase del hueco es una sola frase en español, no un código", () => {
    const s = tiempoDeLaSesion(
      [{ clave: "calentamiento", structure: calentamiento }],
      "natacion",
      NADO_90_POR_100,
    );

    expect(s.porQueNoHayTotal).toBe(
      "No se puede dar el tiempo de la sesión: faltan el bloque principal y la vuelta a la calma.",
    );
  });
});
