/**
 * La zona de foco, «sin carga» y la mezcla del TSS previsto se DERIVAN de la
 * mini semana en los bloques que la tienen (propuesta mini-semana-mesociclo
 * §4.7 y §5.7); en los que no, todo sigue como hoy.
 */
import { describe, expect, it } from "vitest";

import type { SesionTipo } from "@/lib/periodization/mini-semana";
import { ifDeLaZona } from "@/lib/zones";

/** IF de la zona en su deporte (lib/zones.ts, centro de la banda; 21-oct-2026). */
const IF = (zona: string, deporte: string) => ifDeLaZona(zona, deporte)!;
import { calcularMapaTemporada } from "./mapa-temporada";
import { aBloquesDelMotor, type BorradorDelMapa } from "./borrador";
import { PARAMETROS_MAPA_POR_DEFECTO } from "./parametros";
import {
  estaDerivadaDeLaMiniSemana,
  focoDeLaMiniSemana,
  mezclaDeLaMiniSemana,
  sesionesDelDeporte,
  tiposConMiniSemana,
} from "./mini-semana-del-mapa";
import { resolverCasilla } from "./casillas";
import type { BloqueMapa, EntradaMapaTemporada, TiposDeBloque } from "./tipos";

const P = PARAMETROS_MAPA_POR_DEFECTO;

let n = 0;
function s(p: Partial<SesionTipo> & Pick<SesionTipo, "disciplina" | "tipo">): SesionTipo {
  return { id: `s${n++}`, dia: 1, orden: 0, zonas: [], caracter: null, duracionS: null, nota: null, ...p };
}

describe("focoDeLaMiniSemana", () => {
  it("la unión de las zonas ≥ Z3 de las series, ordenadas", () => {
    const foco = focoDeLaMiniSemana([
      s({ disciplina: "carrera", tipo: "series", zonas: ["Z5"], caracter: "especifico" }),
      s({ disciplina: "carrera", tipo: "series", zonas: ["Z3", "Z2"], caracter: "base" }),
      s({ disciplina: "carrera", tipo: "suave", zonas: ["Z2"] }),
    ]);
    expect(foco).toEqual({ zonas: ["Z3", "Z5"], sinCarga: false });
  });

  it("sin series ⇒ sin carga y sin zona", () => {
    expect(focoDeLaMiniSemana([s({ disciplina: "natacion", tipo: "suave" }), s({ disciplina: "natacion", tipo: "larga" })])).toEqual({
      zonas: [],
      sinCarga: true,
    });
  });

  it("series con solo Z2: hay series (no es sin carga) pero ninguna zona de foco", () => {
    expect(focoDeLaMiniSemana([s({ disciplina: "ciclismo", tipo: "series", zonas: ["Z2"] })])).toEqual({ zonas: [], sinCarga: false });
  });
});

describe("tiposConMiniSemana", () => {
  const sesiones = [s({ disciplina: "carrera", tipo: "series", zonas: ["Z4"] }), s({ disciplina: "natacion", tipo: "suave" })];

  it("sustituye zona y carga solo en los deportes con sesiones; la fase y la nota quedan", () => {
    const tipos: TiposDeBloque = {
      natacion: { fase: "base", zona_foco: "Z6" },
      ciclismo: { fase: "base", zona_foco: "Z5" },
      carrera: { fase: "especifico", zona_foco: "Z7", nota: "cuestas" },
      gimnasio: { fase: "mxs" },
    };
    const out = tiposConMiniSemana(tipos, sesiones);
    expect(out.carrera).toEqual({ fase: "especifico", zona_foco: "Z4", carga: null, nota: "cuestas" });
    expect(out.natacion).toEqual({ fase: "base", zona_foco: null, carga: "sin_carga" });
    expect(out.ciclismo).toBe(tipos.ciclismo); // sin sesiones: lo suyo
    expect(out.gimnasio).toBe(tipos.gimnasio);
    expect(tipos.carrera!.zona_foco).toBe("Z7"); // no muta
  });

  it("«no entra» sigue sin entrar, y una casilla en blanco con sesiones se deriva", () => {
    const out = tiposConMiniSemana({ carrera: null, natacion: undefined }, [
      s({ disciplina: "carrera", tipo: "series", zonas: ["Z5"] }),
      s({ disciplina: "natacion", tipo: "series", zonas: ["Z4"] }),
    ]);
    expect(out.carrera).toBeNull();
    expect(out.natacion).toEqual({ zona_foco: "Z4", carga: null });
  });

  it("sin mini semana devuelve los mismos tipos", () => {
    const tipos: TiposDeBloque = { carrera: { zona_foco: "Z5" } };
    expect(tiposConMiniSemana(tipos, null)).toBe(tipos);
    expect(tiposConMiniSemana(tipos, [])).toBe(tipos);
  });

  it("estaDerivadaDeLaMiniSemana y sesionesDelDeporte", () => {
    expect(estaDerivadaDeLaMiniSemana(sesiones, "carrera")).toBe(true);
    expect(estaDerivadaDeLaMiniSemana(sesiones, "ciclismo")).toBe(false);
    expect(sesionesDelDeporte(sesiones, "natacion")).toHaveLength(1);
  });
});

describe("mezclaDeLaMiniSemana", () => {
  const suma = (m: NonNullable<ReturnType<typeof mezclaDeLaMiniSemana>>) => m.reduce((x, y) => x + y.target_pct, 0);

  it("por duración si la tienen", () => {
    const m = mezclaDeLaMiniSemana(
      [
        s({ disciplina: "carrera", tipo: "suave", duracionS: 3600 }),
        s({ disciplina: "carrera", tipo: "series", zonas: ["Z5"], duracionS: 1800 }),
      ],
      P,
    )!;
    // La suave cuenta en Z1: su zona por defecto desde el 21-oct-2026 (antes Z2).
    expect(m).toEqual([
      { zone_code: "Z1", target_pct: expect.closeTo(66.67, 1) },
      { zone_code: "Z5", target_pct: expect.closeTo(33.33, 1) },
    ]);
    expect(suma(m)).toBeCloseTo(100, 6);
  });

  it("a partes iguales entre las que no tienen duración", () => {
    const m = mezclaDeLaMiniSemana(
      [s({ disciplina: "ciclismo", tipo: "suave" }), s({ disciplina: "ciclismo", tipo: "larga" }), s({ disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] })],
      P,
    )!;
    expect(m.find((x) => x.zone_code === "Z1")!.target_pct).toBeCloseTo(66.67, 1);
    expect(m.find((x) => x.zone_code === "Z4")!.target_pct).toBeCloseTo(33.33, 1);
  });

  it("una sesión sin duración pesa como la media de las que sí", () => {
    const m = mezclaDeLaMiniSemana(
      [
        s({ disciplina: "carrera", tipo: "series", zonas: ["Z4"], duracionS: 3000 }),
        s({ disciplina: "carrera", tipo: "series", zonas: ["Z5"], duracionS: 1000 }),
        s({ disciplina: "carrera", tipo: "suave" }),
      ],
      P,
    )!;
    // media = 2000 → Z1 (la suave) 2000, Z4 3000, Z5 1000
    expect(m.find((x) => x.zone_code === "Z1")!.target_pct).toBeCloseTo(33.33, 1);
    expect(m.find((x) => x.zone_code === "Z4")!.target_pct).toBeCloseTo(50, 1);
  });

  it("el peso de una sesión con varias zonas se reparte entre ellas", () => {
    const m = mezclaDeLaMiniSemana([s({ disciplina: "natacion", tipo: "series", zonas: ["Z4", "Z5"], duracionS: 3600 })], P)!;
    expect(m).toEqual([
      { zone_code: "Z4", target_pct: 50 },
      { zone_code: "Z5", target_pct: 50 },
    ]);
  });

  it("sin series (sin carga): todo a rodaje; sin sesiones o sin zonas: null", () => {
    expect(mezclaDeLaMiniSemana([s({ disciplina: "natacion", tipo: "tecnica" })], P)).toEqual([{ zone_code: P.zona_rodaje, target_pct: 100 }]);
    expect(mezclaDeLaMiniSemana([], P)).toBeNull();
    expect(mezclaDeLaMiniSemana([s({ disciplina: "carrera", tipo: "series" })], P)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* En el motor                                                                 */
/* -------------------------------------------------------------------------- */

function bloque(tipos: TiposDeBloque, extra: Partial<BloqueMapa> = {}): BloqueMapa {
  return { id: "m1", nombre: "Base 1", inicio: "2026-10-05", fin: "2026-11-01", tipos, ...extra };
}
function entrada(b: BloqueMapa): EntradaMapaTemporada {
  return {
    bloques: [b],
    carreras: [],
    horas_semana_referencia: 10,
    ciclo_semanas_de_carga: 3,
    ctl_inicial: 45,
    modalidad: "triathlon",
    distancia_referencia: "sprint",
  };
}
const tssSemana = (m: ReturnType<typeof calcularMapaTemporada>, i: number, d: "natacion" | "ciclismo" | "carrera") =>
  m.dias.slice(i * 7, i * 7 + 7).reduce((x, y) => x + y.tss_por_deporte[d], 0);

describe("resolverCasilla con mini semana", () => {
  const sesiones = [s({ disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z5"] }), s({ disciplina: "carrera", tipo: "suave", zonas: ["Z2"] })];

  it("la zona de foco es la derivada (lo escrito no cuenta) y la fase sigue siendo suya", () => {
    const c = resolverCasilla(bloque({ carrera: { fase: "especifico", zona_foco: "Z7" } }, { mini_semana: sesiones }), "carrera", P);
    expect(c.fase).toBe("especifico");
    expect(c.fase_supuesta).toBe(false);
    expect(c.zona_foco).toEqual(["Z4", "Z5"]);
    expect(c.carga).toBeNull();
    expect(c.mini_semana).toHaveLength(2);
  });

  it("un deporte sin sesiones en la mini semana conserva su casilla", () => {
    const c = resolverCasilla(bloque({ ciclismo: { fase: "base", zona_foco: "Z5" } }, { mini_semana: sesiones }), "ciclismo", P);
    expect(c.zona_foco).toBe("Z5");
    expect(c.mini_semana).toBeUndefined();
  });

  it("sin mini semana en el bloque, como hoy", () => {
    const c = resolverCasilla(bloque({ carrera: { fase: "base", zona_foco: "Z7" } }), "carrera", P);
    expect(c.zona_foco).toBe("Z7");
    expect(c.mini_semana).toBeUndefined();
  });
});

describe("el TSS previsto de un bloque con mini semana", () => {
  const tipos: TiposDeBloque = { carrera: { fase: "mantenimiento", zona_foco: "Z7" }, natacion: { fase: "mantenimiento" } };
  const sesiones = [
    s({ disciplina: "carrera", tipo: "suave", duracionS: 3600 }),
    s({ disciplina: "carrera", tipo: "series", zonas: ["Z5"], duracionS: 1800 }),
  ];
  const con = calcularMapaTemporada(entrada(bloque(tipos, { mini_semana: sesiones })));
  const sin = calcularMapaTemporada(entrada(bloque(tipos)));

  it("sale de la mezcla de sus sesiones, no del 20 % de la zona escrita", () => {
    const porHora = ((2 / 3) * IF(P.zona_rodaje, "carrera") ** 2 + (1 / 3) * IF("Z5", "carrera") ** 2) * 100;
    for (let i = 0; i < 4; i++) {
      const h = con.semanas[i]!.horas.carrera;
      expect(Math.abs(tssSemana(con, i, "carrera") - h * porHora)).toBeLessThan(1.5);
    }
    // Y no es lo de la casilla escrita (Z7 al 20 %).
    expect(tssSemana(con, 1, "carrera")).not.toBeCloseTo(tssSemana(sin, 1, "carrera"), 0);
  });

  it("un deporte sin sesiones en la mini semana da lo mismo que sin ella", () => {
    for (let i = 0; i < 4; i++) expect(tssSemana(con, i, "natacion")).toBe(tssSemana(sin, i, "natacion"));
  });

  it("sin series: «sin carga» derivado, con su factor de volumen y todo a rodaje", () => {
    const suave = calcularMapaTemporada(entrada(bloque(tipos, { mini_semana: [s({ disciplina: "carrera", tipo: "suave" })] })));
    expect(suave.semanas[0]!.horas.carrera).toBeCloseTo(sin.semanas[0]!.horas.carrera * P.factor_volumen_sin_carga, 1);
    expect(Math.abs(tssSemana(suave, 0, "carrera") - suave.semanas[0]!.horas.carrera * IF(P.zona_rodaje, "carrera") ** 2 * 100)).toBeLessThan(1.5);
  });
});

describe("aBloquesDelMotor con mini semana", () => {
  const borrador: BorradorDelMapa = {
    inicio: "2026-10-05",
    bloques: [
      { clave: "a", id: "m1", semanas: 2, objetivo: null, horas_semana: null, fase_sugerida: null, tipos: {} },
      { clave: "b", id: "m2", semanas: 2, objetivo: null, horas_semana: null, fase_sugerida: null, tipos: {} },
      { clave: "n1", id: null, semanas: 2, objetivo: null, horas_semana: null, fase_sugerida: null, tipos: {} },
    ],
  };
  const unaSesion = [s({ disciplina: "carrera", tipo: "series", zonas: ["Z5"] })];

  it("solo los bloques con mini semana PROPIA y con sesiones la llevan", () => {
    const bloques = aBloquesDelMotor(borrador, [
      { mesocicloId: "m1", inicio: "2026-10-05", fin: "2026-10-18", propia: true, sesiones: unaSesion },
      { mesocicloId: "m2", inicio: "2026-10-19", fin: "2026-11-01", propia: false, sesiones: [] },
    ]);
    expect(bloques[0]!.mini_semana).toEqual(unaSesion);
    expect(bloques[1]!.mini_semana).toBeUndefined();
    expect(bloques[2]!.mini_semana).toBeUndefined();
  });

  it("una mini semana propia pero vacía no deriva nada", () => {
    const bloques = aBloquesDelMotor(borrador, [{ mesocicloId: "m1", inicio: "2026-10-05", fin: "2026-10-18", propia: true, sesiones: [] }]);
    expect(bloques[0]!.mini_semana).toBeUndefined();
  });

  it("sin mini semanas, la salida es la de siempre", () => {
    expect(aBloquesDelMotor(borrador).some((b) => "mini_semana" in b)).toBe(false);
  });
});
