import { describe, it, expect } from "vitest";

import {
  cellVolumeLabel,
  cellVolumeRange,
  mainAmountForScaling,
  unidadDelBloque,
  type CellVolumeSource,
} from "@/lib/library/catalog-volume";
import { MEDIDA_MINIMA_CREIBLE_M, MEDIDA_MINIMA_CREIBLE_S } from "@/lib/format";

/**
 * Fila mínima: los cuatro campos de volumen y la unidad MEDIDA de los peldaños.
 * `unidad: null` = bloque sin peldaños medibles (los 27 cascarones reales).
 */
function bloque(o: {
  zvs?: number | null;
  zvm?: number | null;
  tvm?: number | null;
  tds?: number | null;
  unidades?: Array<"s" | "m" | null>;
}): CellVolumeSource {
  return {
    zone_volume_seconds: o.zvs ?? null,
    zone_volume_meters: o.zvm ?? null,
    target_volume_meters: o.tvm ?? null,
    target_duration_seconds: o.tds ?? null,
    peldanos: (o.unidades ?? []).map((u) => ({ measure_unit: u })),
  };
}

describe("unidadDelBloque — la unidad la ponen los peldaños, no la disciplina", () => {
  it("lee metros y segundos de `workouts.measure_unit`", () => {
    expect(unidadDelBloque(bloque({ unidades: ["m", "m", "m"] }))).toBe("meters");
    expect(unidadDelBloque(bloque({ unidades: ["s", "s"] }))).toBe("seconds");
  });

  it("sin peldaños medibles NO inventa una unidad: devuelve null", () => {
    expect(unidadDelBloque(bloque({ unidades: [] }))).toBeNull();
    expect(unidadDelBloque(bloque({ unidades: [null, null] }))).toBeNull();
  });

  it("decide por mayoría — un peldaño sin parsear no arrastra a los otros", () => {
    expect(unidadDelBloque(bloque({ unidades: ["m", "m", "m", "s"] }))).toBe("meters");
    expect(unidadDelBloque(bloque({ unidades: ["s", "s", "s", "m"] }))).toBe("seconds");
  });

  it("el empate cae a metros", () => {
    expect(unidadDelBloque(bloque({ unidades: ["m", "s"] }))).toBe("meters");
  });
});

describe("cellVolumeLabel — nunca cruza unidades", () => {
  /**
   * EL CASO REAL que abrió esto: nado·Z6·mantenimiento N1 (bloque #135). Tiene
   * `zone_volume_seconds = 60` —un valor sintético, N×60— y sus tres peldaños
   * son metros (`3x25Z6 C/45"`, 75 m). La cascada vieja probaba segundos
   * primero y pintaba «1'»; el mapa decía `1' → 10'` mientras la celda enseñaba
   * 600/650/900 m.
   */
  it("un bloque de nado medido en metros ignora los segundos de zona", () => {
    const n1 = bloque({ zvs: 60, tvm: 75, unidades: ["m", "m", "m"] });
    expect(cellVolumeLabel(n1)).toBe("75 m");
  });

  it("un bloque medido en tiempo ignora los metros", () => {
    // carrera·Z3·activar N10: `20x(1'Z3+3'Z1)` — 4.800 s en zona.
    const n10 = bloque({ zvs: 4800, zvm: 7000, unidades: ["s"] });
    expect(cellVolumeLabel(n10)).toBe("1h 20'");
  });

  it("manda el volumen canónico de ZONA sobre el objetivo del bloque", () => {
    expect(cellVolumeLabel(bloque({ zvm: 6900, tvm: 4000, unidades: ["m"] }))).toBe("6900 m");
  });

  it("cae al objetivo del bloque cuando no hay volumen de zona", () => {
    expect(cellVolumeLabel(bloque({ tvm: 4000, unidades: ["m"] }))).toBe("4000 m");
  });

  it("CALLA cuando el bloque no tiene unidad medible — no inventa la que le cuadre", () => {
    // Los 26 cascarones de natación·Z5: sin un solo peldaño, pero con
    // `zone_volume_seconds` poblado. Antes pintaban «12'».
    expect(cellVolumeLabel(bloque({ zvs: 720, tds: 720, unidades: [] }))).toBe("");
  });

  it("calla cuando tiene unidad pero ningún dato en ESA unidad", () => {
    expect(cellVolumeLabel(bloque({ zvs: 1800, unidades: ["m"] }))).toBe("");
  });
});

describe("cellVolumeLabel — el suelo de credibilidad, sólo donde se calibró", () => {
  it("descarta un OBJETIVO por debajo del suelo (el conteo de repeticiones)", () => {
    // carrera #40: `target_volume_meters = 8` sobre peldaños de 13 km.
    expect(cellVolumeLabel(bloque({ tvm: 8, unidades: ["m"] }))).toBe("");
    expect(
      cellVolumeLabel(bloque({ tvm: MEDIDA_MINIMA_CREIBLE_M - 1, unidades: ["m"] })),
    ).toBe("");
    expect(
      cellVolumeLabel(bloque({ tds: MEDIDA_MINIMA_CREIBLE_S - 1, unidades: ["s"] })),
    ).toBe("");
  });

  it("acepta el objetivo justo en el suelo", () => {
    expect(
      cellVolumeLabel(bloque({ tvm: MEDIDA_MINIMA_CREIBLE_M, unidades: ["m"] })),
    ).toBe("50 m");
  });

  /**
   * LA DISTINCIÓN QUE IMPORTA. El suelo salió de la basura de importación en
   * las columnas de OBJETIVO. El volumen de ZONA es del Excel del entrenador y
   * ahí 60 s SÍ son ciertos: son los 13 bloques de Z7/Z8 con juegos de sprint.
   * Un suelo plano habría borrado 13 medidas buenas para tapar una mala.
   */
  it("NO aplica el suelo al volumen de zona: 60 s de sprint son ciertos", () => {
    expect(cellVolumeLabel(bloque({ zvs: 60, unidades: ["s"] }))).toBe("1'");
  });
});

describe("cellVolumeRange — una flecha no puede unir dos ejes", () => {
  it("dibuja el arco cuando los dos extremos comparten unidad", () => {
    const low = bloque({ zvm: 1500, unidades: ["m"] });
    const high = bloque({ zvm: 3000, unidades: ["m"] });
    expect(cellVolumeRange(low, high)).toBe("1500 m → 3000 m");
  });

  it("colapsa a un solo valor cuando los extremos miden igual", () => {
    const x = bloque({ zvm: 1500, unidades: ["m"] });
    expect(cellVolumeRange(x, { ...x })).toBe("1500 m");
  });

  it("NO cruza metros con minutos — el `150 m → 2'` de nado·Z8", () => {
    const low = bloque({ zvm: 150, unidades: ["m"] });
    const high = bloque({ zvs: 120, unidades: ["s"] });
    expect(cellVolumeRange(low, high)).toBe("");
  });

  it("con un extremo mudo devuelve el otro", () => {
    const low = bloque({ zvm: 1500, unidades: ["m"] });
    const mudo = bloque({ zvs: 720, unidades: [] });
    expect(cellVolumeRange(low, mudo)).toBe("1500 m");
    expect(cellVolumeRange(mudo, low)).toBe("1500 m");
  });

  it("sin extremos, nada", () => {
    expect(cellVolumeRange(null, null)).toBe("");
  });
});

describe("mainAmountForScaling — misma precedencia, SIN suelo y con unidad explícita", () => {
  it("mira sólo el par de campos de la unidad que se le pide", () => {
    const row = bloque({ zvs: 1800, zvm: 7000, unidades: ["s"] });
    expect(mainAmountForScaling(row, "meters")).toBe(7000);
    expect(mainAmountForScaling(row, "seconds")).toBe(1800);
  });

  it("zona antes que objetivo", () => {
    expect(mainAmountForScaling(bloque({ zvm: 6900, tvm: 4000 }), "meters")).toBe(6900);
    expect(mainAmountForScaling(bloque({ tvm: 4000 }), "meters")).toBe(4000);
  });

  it("NO aplica el suelo: escalar no es enseñar", () => {
    expect(mainAmountForScaling(bloque({ tvm: 8 }), "meters")).toBe(8);
  });

  it("null cuando no hay nada en esa unidad", () => {
    expect(mainAmountForScaling(bloque({ zvm: 1500 }), "seconds")).toBeNull();
  });
});
