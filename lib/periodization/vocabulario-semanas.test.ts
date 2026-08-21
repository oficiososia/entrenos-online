import { describe, expect, it } from "vitest";

import {
  contarEstadosDeSemana,
  describirCuandoEntraEnHorizonte,
  describirHorizonte,
  describirRecuentoSemanas,
  esEstadoAnomalo,
  ETIQUETA_ESTADO_SEMANA,
  EXPLICACION_ESTADO_SEMANA,
  PALABRA_SEMANA_PREVISTA,
  semanasHastaElHorizonte,
  TONO_ESTADO_SEMANA,
} from "./vocabulario-semanas";
import {
  ESTADOS_SEMANA_ANOMALOS,
  type EstadoSemana,
} from "./plan-temporal-state";

const TODAS: EstadoSemana[] = [
  "sembrada",
  "materializada",
  "en_curso",
  "vivida",
  "hueco_en_curso",
  "hueco_vivido",
];

describe("LA PALABRA — «Prevista» se define en un solo sitio", () => {
  it("la etiqueta de `sembrada` ES la constante, no una copia", () => {
    expect(ETIQUETA_ESTADO_SEMANA.sembrada).toBe(PALABRA_SEMANA_PREVISTA);
    expect(PALABRA_SEMANA_PREVISTA).toBe("Prevista");
  });

  it("ninguna otra casilla usa la palabra: cambiarla no arrastra a las demás", () => {
    const otras = TODAS.filter((e) => e !== "sembrada").map(
      (e) => ETIQUETA_ESTADO_SEMANA[e],
    );
    expect(otras).not.toContain(PALABRA_SEMANA_PREVISTA);
  });

  it("las seis casillas tienen etiqueta y explicación (nadie se inventa texto)", () => {
    for (const e of TODAS) {
      expect(ETIQUETA_ESTADO_SEMANA[e].length).toBeGreaterThan(0);
      expect(EXPLICACION_ESTADO_SEMANA[e].length).toBeGreaterThan(0);
    }
  });
});

describe("Tono — una semana Prevista NO es un problema", () => {
  it("`sembrada` no es aviso ni grave", () => {
    expect(TONO_ESTADO_SEMANA.sembrada).toBe("previsto");
  });

  it("las dos anomalías sí lo son, y la de la semana en curso es la más grave", () => {
    expect(TONO_ESTADO_SEMANA.hueco_en_curso).toBe("grave");
    expect(TONO_ESTADO_SEMANA.hueco_vivido).toBe("aviso");
  });

  it("`esEstadoAnomalo` no reimplementa el juicio: usa el del modelo", () => {
    for (const e of TODAS) {
      expect(esEstadoAnomalo(e)).toBe(ESTADOS_SEMANA_ANOMALOS.has(e));
    }
  });

  it("la explicación del hueco en curso habla de HOY", () => {
    expect(EXPLICACION_ESTADO_SEMANA.hueco_en_curso).toMatch(/hoy/i);
  });
});

describe("El horizonte NUNCA se enseña sin su origen", () => {
  it("doctrina", () => {
    expect(describirHorizonte({ semanas: 2, origen: "doctrina" })).toBe(
      "Entrenos puestos con 2 semanas de antelación (doctrina)",
    );
  });

  it("atleta", () => {
    expect(describirHorizonte({ semanas: 4, origen: "atleta" })).toBe(
      "Entrenos puestos con 4 semanas de antelación (este atleta)",
    );
  });

  it("plan, y en singular", () => {
    expect(describirHorizonte({ semanas: 1, origen: "plan" })).toBe(
      "Entrenos puestos con 1 semana de antelación (este plan)",
    );
  });

  it("los tres orígenes producen textos distintos entre sí", () => {
    const textos = (["plan", "atleta", "doctrina"] as const).map((origen) =>
      describirHorizonte({ semanas: 2, origen }),
    );
    expect(new Set(textos).size).toBe(3);
  });
});

describe("Cuándo le toca a una semana prevista", () => {
  it("con horizonte 2, la semana +1 ya está dentro", () => {
    expect(semanasHastaElHorizonte(1, 2)).toBe(0);
    expect(describirCuandoEntraEnHorizonte(1, 2)).toBeNull();
  });

  it("con horizonte 2, la semana +2 entra la que viene", () => {
    expect(semanasHastaElHorizonte(2, 2)).toBe(1);
    expect(describirCuandoEntraEnHorizonte(2, 2)).toBe("Le toca la semana que viene");
  });

  it("con horizonte 2, la semana +5 entra dentro de 4", () => {
    expect(describirCuandoEntraEnHorizonte(5, 2)).toBe("Le toca dentro de 4 semanas");
  });

  it("una semana vivida o en curso nunca «espera»", () => {
    expect(semanasHastaElHorizonte(0, 2)).toBe(0);
    expect(semanasHastaElHorizonte(-3, 2)).toBe(0);
  });
});

describe("Recuento de la cabecera del plan", () => {
  const estados: EstadoSemana[] = [
    "vivida",
    "vivida",
    "en_curso",
    "materializada",
    "sembrada",
    "sembrada",
    "sembrada",
  ];

  it("cuenta con entrenos / previstas / anómalas", () => {
    expect(contarEstadosDeSemana(estados)).toEqual({
      total: 7,
      conEntrenos: 4,
      previstas: 3,
      anomalas: 0,
    });
  });

  it("las anomalías no se cuentan como «con entrenos» (no las tienen)", () => {
    const r = contarEstadosDeSemana([...estados, "hueco_en_curso", "hueco_vivido"]);
    expect(r).toEqual({ total: 9, conEntrenos: 4, previstas: 3, anomalas: 2 });
  });

  it("la línea se lee entera y en singular cuando toca", () => {
    expect(
      describirRecuentoSemanas({
        total: 38,
        conEntrenos: 3,
        previstas: 35,
        anomalas: 0,
      }),
    ).toBe("38 semanas · 3 con entrenos · 35 previstas");
    expect(
      describirRecuentoSemanas({ total: 2, conEntrenos: 1, previstas: 1, anomalas: 0 }),
    ).toBe("2 semanas · 1 con entrenos · 1 prevista");
  });

  it("el tramo de anomalías solo aparece si las hay", () => {
    expect(
      describirRecuentoSemanas({ total: 5, conEntrenos: 4, previstas: 0, anomalas: 1 }),
    ).toContain("1 sin entrenos");
    expect(
      describirRecuentoSemanas({ total: 5, conEntrenos: 5, previstas: 0, anomalas: 0 }),
    ).not.toContain("sin entrenos");
  });
});
