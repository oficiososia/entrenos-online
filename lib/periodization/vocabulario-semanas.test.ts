import { describe, expect, it } from "vitest";

import {
  cicloOrigenLabel,
  cicloValueLabel,
  describirCuandoEntraEnHorizonte,
  describirHorizonte,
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

describe("El ciclo de recuperación, con su origen", () => {
  it("con ciclo: N+1 y su origen", () => {
    expect(cicloValueLabel({ semanasDeCarga: 3, origen: "atleta" })).toBe("3+1");
    expect(cicloOrigenLabel({ semanasDeCarga: 3, origen: "atleta" })).toBe("atleta");
    expect(cicloOrigenLabel({ semanasDeCarga: 2, origen: "plan" })).toBe("este plan");
    expect(cicloOrigenLabel({ semanasDeCarga: 2, origen: "excepcion" })).toBe("excepción del atleta");
  });

  it("si manda el grupo, se nombra", () => {
    expect(cicloOrigenLabel({ semanasDeCarga: 3, origen: "grupo", grupo: "Élite" })).toBe("grupo Élite");
    expect(cicloOrigenLabel({ semanasDeCarga: 3, origen: "grupo" })).toBe("grupo");
  });

  it("sin ciclo: la cadencia la decide la fase", () => {
    expect(cicloValueLabel(null)).toBe("Por fase");
    expect(cicloOrigenLabel(null)).toBe("doctrina");
  });
});
