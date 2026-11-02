import { describe, expect, it } from "vitest";

import {
  barajar,
  emparejarPorDia,
  esSuave,
  horasDeResistencia,
  puntuarCaso,
  resumirVariante,
  validarRespuesta,
  violacionesDe,
  type SesionDelBanco,
} from "./evaluar-progresion-semana";

const s = (dia: number, disciplina: SesionDelBanco["disciplina"], texto: string, duracion_s: number | null = null, distancia_m: number | null = null): SesionDelBanco => ({
  dia,
  disciplina,
  texto,
  duracion_s,
  distancia_m,
});

describe("validarRespuesta", () => {
  it("acepta el array del esquema y `{ sesiones }`", () => {
    const a = [{ dia: 1, disciplina: "carrera", texto: "45'Z1", duracion_s: 2700, distancia_m: null, cambio: "igual" }];
    expect(validarRespuesta(a)).toMatchObject({ ok: true, sesiones: [{ dia: 1, disciplina: "carrera", duracion_s: 2700 }] });
    expect(validarRespuesta({ sesiones: a }).ok).toBe(true);
  });

  it("una sesión malformada invalida la respuesta entera", () => {
    const r = validarRespuesta([
      { dia: 1, disciplina: "carrera", texto: "45'Z1", duracion_s: 2700, distancia_m: null },
      { dia: 8, disciplina: "remo", texto: "", duracion_s: -1, distancia_m: null },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toHaveLength(4);
  });

  it("números en texto valen con aviso; lo que no es array, no", () => {
    const r = validarRespuesta([{ dia: "2", disciplina: "Ciclismo", texto: "90'Z1", duracion_s: "5400", distancia_m: null }]);
    expect(r).toMatchObject({ ok: true, sesiones: [{ dia: 2, disciplina: "ciclismo", duracion_s: 5400 }] });
    if (r.ok) expect(r.avisos.length).toBe(2);
    expect(validarRespuesta("hola").ok).toBe(false);
    expect(validarRespuesta([]).ok).toBe(false);
  });
});

describe("emparejarPorDia", () => {
  it("empareja por día y disciplina en orden, y deja lo que sobra al final", () => {
    const reales = [s(1, "carrera", "40'Z1"), s(1, "natacion", "A"), s(3, "carrera", "B")];
    const props = [s(1, "natacion", "x"), s(1, "carrera", "y"), s(5, "carrera", "z")];
    const p = emparejarPorDia(reales, props);
    expect(p.map((x) => [x.real?.texto ?? null, x.propuesta?.texto ?? null])).toEqual([
      ["40'Z1", "y"],
      ["A", "x"],
      ["B", null],
      [null, "z"],
    ]);
  });
});

describe("puntuarCaso", () => {
  const n = [s(1, "carrera", "40'Z1", 2400), s(2, "ciclismo", "90'Z1", 5400), s(3, "natacion", "8x100/10\" Z1", 1500, 800)];
  const reales = [s(1, "carrera", "45'Z1", 2700), s(2, "ciclismo", "90' Z1", 5400), s(3, "natacion", "10x100/10\" Z1", 1800, 1000)];

  it("acierto exacto con el texto normalizado, molde, errores, horas y copias", () => {
    const propuestas = [s(1, "carrera", "45'Z1", 2700), s(2, "ciclismo", "90'Z1", 5400), s(3, "natacion", "9x100/10\" Z1", 1650, 900)];
    const p = puntuarCaso({ n, reales, propuestas, horasObjetivo: 2.6 });
    expect(p.aciertos).toBe(2); // el espacio de «90' Z1» no cuenta
    expect(p.mismoMolde).toBe(3);
    expect(p.copiadas).toBe(1);
    expect(p.faltan).toBe(0);
    expect(p.sobran).toBe(0);
    expect(p.erroresDistancia).toEqual([0.1]);
    expect(p.horasPropuesta).toBeCloseTo((2700 + 5400 + 1650) / 3600);
    expect(p.horasReal).toBeCloseTo((2700 + 5400 + 1800) / 3600);
  });

  it("lo que no está es «falta» y lo de más «sobra»", () => {
    const p = puntuarCaso({ n, reales, propuestas: [s(1, "carrera", "45'Z1", 2700), s(6, "ciclismo", "180'Z1", 10800)], horasObjetivo: null });
    expect(p).toMatchObject({ emparejadas: 1, faltan: 2, sobran: 1, aciertos: 1 });
  });

  it("el resumen cuenta las sesiones de los casos inválidos como fallo", () => {
    const p = puntuarCaso({ n, reales, propuestas: reales, horasObjetivo: null });
    const r = resumirVariante(2, [p], 5, 4);
    expect(r).toMatchObject({ casos: 2, casosValidos: 1, reales: 8, aciertos: 3, faltan: 5 });
  });
});

describe("violaciones de doctrina", () => {
  it("un salto por encima de su techo medido (carrera corta +20 %)", () => {
    expect(violacionesDe(s(1, "carrera", "45'Z1", 2700), s(1, "carrera", "40'Z1", 2400))).toEqual([]);
    expect(violacionesDe(s(1, "carrera", "60'Z1", 3600), s(1, "carrera", "40'Z1", 2400))).toContain("salto_sobre_techo");
  });

  it("zonas cambiadas en una sesión suave", () => {
    expect(violacionesDe(s(1, "carrera", "40'Z2", 2400), s(1, "carrera", "40'Z1", 2400))).toContain("zonas_en_suave");
    expect(violacionesDe(s(3, "carrera", "20'Z1 5x4'Z4/2' 10'Z1", 3600), s(3, "carrera", "20'Z1 4x4'Z4/2' 10'Z1", 3240))).not.toContain("zonas_en_suave");
  });

  it("bici o carrera sin duración", () => {
    expect(violacionesDe(s(2, "ciclismo", "90'Z1", null), null)).toContain("sin_duracion");
    expect(violacionesDe(s(2, "fuerza", "3 x 8 (20)", null), null)).toEqual([]);
  });

  it("las zonas pegadas a los metros («25Z2») cuentan: el mismo nado suave no cambia de zonas", () => {
    const n = s(1, "natacion", "2000Z1", null, 2000);
    const p = s(1, "natacion", "2200 Z1", null, 2200);
    expect(esSuave(n)).toBe(true);
    expect(violacionesDe(p, n)).not.toContain("zonas_en_suave");
    expect(violacionesDe(s(1, "natacion", "2200 Z2", null, 2200), n)).toContain("zonas_en_suave");
  });
});

describe("horas y barajado", () => {
  it("un nado sin duración cuenta por sus metros; la fuerza no cuenta", () => {
    expect(horasDeResistencia([s(1, "natacion", "x", null, 4000), s(1, "fuerza", "y", 2700)])).toBeCloseTo((4000 * 0.9) / 3600);
  });

  it("barajar es reproducible con la misma semilla y no pierde nada", () => {
    const xs = ["real", "codigo", "copiar", "haiku", "sonnet"];
    expect(barajar(xs, 3)).toEqual(barajar(xs, 3));
    expect([...barajar(xs, 3)].sort()).toEqual([...xs].sort());
  });
});
