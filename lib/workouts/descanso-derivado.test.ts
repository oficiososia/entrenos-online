import { describe, it, expect } from "vitest";

import {
  derivarDescansoAbierto,
  textoDescansoDerivado,
  MARCA_DERIVADO,
  RATIO_MAXIMO_DERIVADO,
} from "@/lib/workouts/descanso-derivado";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

/**
 * El despeje del descanso que él no escribió con un número, contra SUS DATOS
 * reales: `historico-tp/biblioteca/2026-08-17_a_21_ciclismo-Z6-D.MA_50.csv`.
 * `plannedS` = su `PlannedDuration` (el CSV la trae en horas decimales).
 */
const h = (horas: number) => horas * 3600;

function derivar(texto: string, plannedS: number | null) {
  const p = parseWorkoutDescription(texto, "ciclismo");
  return derivarDescansoAbierto(p.structure, plannedS);
}

describe("el método se valida solo: donde el descanso SÍ está escrito, el residuo es CERO", () => {
  // Estas siete filas suyas no tienen ningún hueco, así que el residuo de la
  // resta tiene que ser exactamente 0. Si `PlannedDuration` y el texto no
  // cuadraran, el método entero no valdría — y cuadran al segundo.
  const CONTROLES: { texto: string; plannedS: number; trabajoS: number; descansoS: number }[] = [
    { texto: `4x2’ cuesta 5-7% PZ6 r’=2’ PZ2`, plannedS: h(0.266666666666667), trabajoS: 480, descansoS: 480 },
    { texto: `5x2’ cuesta 5-7% PZ6 r’=2’ PZ2`, plannedS: h(0.333333333333333), trabajoS: 600, descansoS: 600 },
    { texto: `6x2’ cuesta 5-7% PZ6 r’=2’ PZ2`, plannedS: h(0.4), trabajoS: 720, descansoS: 720 },
    { texto: `2x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1`, plannedS: h(0.433333333333333), trabajoS: 480, descansoS: 1080 },
    { texto: `2x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1`, plannedS: h(0.6), trabajoS: 480, descansoS: 1680 },
    { texto: `3x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1`, plannedS: h(0.65), trabajoS: 720, descansoS: 1620 },
    { texto: `2x(3x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1`, plannedS: h(0.733333333333333), trabajoS: 720, descansoS: 1920 },
  ];

  for (const c of CONTROLES) {
    it(`${c.texto} — trabajo + descanso escrito = PlannedDuration`, () => {
      const d = derivar(c.texto, c.plannedS);
      expect(d.trabajoS).toBe(c.trabajoS);
      expect(d.descansoEscritoS).toBe(c.descansoS);
      expect(d.huecos).toBe(0);
      expect(d.estado).toBe("no-derivable"); // no hay hueco que rellenar
      // El control: la resta da cero (con el redondeo de las horas decimales).
      expect(c.plannedS - c.trabajoS - c.descansoS).toBeCloseTo(0, 2);
    });
  }
});

describe("donde pone «bajada», el número sale de la resta", () => {
  it("familia `NxT progresivo … r= bajada` → 120 s EXACTOS por bajada, siete veces", () => {
    const FAMILIA: { texto: string; plannedS: number; huecos: number }[] = [
      { texto: `3x2’45" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`, plannedS: h(0.2375), huecos: 3 },
      { texto: `3x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`, plannedS: h(0.25), huecos: 3 },
      { texto: `5x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`, plannedS: h(0.333333333333333), huecos: 5 },
      { texto: `4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`, plannedS: h(0.283333333333333), huecos: 4 },
      { texto: `4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`, plannedS: h(0.3), huecos: 4 },
      { texto: `6x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`, plannedS: h(0.4), huecos: 6 },
      { texto: `4x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`, plannedS: h(0.333333333333333), huecos: 4 },
    ];
    for (const c of FAMILIA) {
      const d = derivar(c.texto, c.plannedS);
      expect(d.estado, c.texto).toBe("derivado");
      if (d.estado !== "derivado") continue;
      expect(d.huecos, c.texto).toBe(c.huecos);
      expect(d.segundosPorHueco, c.texto).toBeCloseTo(120, 1);
    }
  });

  it("familia `2x(N’ progresivos)r’:bajada` → 180 s por bajada", () => {
    for (const c of [
      { texto: `2x(5’ progresivos PZ3 a PZ6)r’:bajada`, plannedS: h(0.266666666666667) },
      { texto: `2x(6’ progresivos PZ3 a PZ6)r’:bajada`, plannedS: h(0.3) },
      { texto: `2x(4’ progresivos PZ3 a PZ6)r’:bajada`, plannedS: h(0.233333333333333) },
    ]) {
      const d = derivar(c.texto, c.plannedS);
      expect(d.estado, c.texto).toBe("derivado");
      if (d.estado !== "derivado") continue;
      expect(d.segundosPorHueco, c.texto).toBeCloseTo(180, 1);
    }
  });

  it("su pirámide → 225 s (3’45), idéntico en N1 y en N3", () => {
    const n1 = derivar(
      `7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;`,
      h(0.516666666666667),
    );
    const n3 = derivar(
      `8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;`,
      h(0.533333333333333),
    );
    expect(n1.estado).toBe("derivado");
    expect(n3.estado).toBe("derivado");
    if (n1.estado !== "derivado" || n3.estado !== "derivado") return;
    expect(n1.segundosPorHueco).toBeCloseTo(225, 1);
    expect(n3.segundosPorHueco).toBeCloseTo(225, 1);
  });
});

describe("cuando no se puede despejar, NO se inventa", () => {
  it("`1N.6` — 38’ para `2x(4’ progresivos)` despeja 15’ de bajada: absurdo, no derivable", () => {
    // El MISMO texto tiene 14’ en `2N.6` y despeja los 3’ de su familia. Uno de
    // los dos campos está mal puesto y no sabemos cuál: se dice y ya está.
    const d = derivar(`2x(4’ progresivos PZ3 a PZ6)r’:bajada`, h(0.633333333333333));
    expect(d.estado).toBe("no-derivable");
    if (d.estado !== "no-derivable") return;
    expect(d.motivo).toBe("residuo-absurdo");
    expect(d.residuoS).toBeCloseTo(1800, 0); // 30’ entre 2 huecos = 15’ cada uno
  });

  it("sin PlannedDuration no hay de dónde despejar", () => {
    const d = derivar(`2x(4’ progresivos PZ3 a PZ6)r’:bajada`, null);
    expect(d.estado).toBe("no-derivable");
    if (d.estado !== "no-derivable") return;
    expect(d.motivo).toBe("sin-duracion-planificada");
    expect(d.huecos).toBe(2); // los huecos SÍ se cuentan: se sabe que están
  });

  it("una duración planificada que no cubre ni lo escrito es un campo malo, no un descanso", () => {
    const d = derivar(`2x(4’ progresivos PZ3 a PZ6)r’:bajada`, h(0.1)); // 6’ para 8’ de trabajo
    expect(d.estado).toBe("no-derivable");
    if (d.estado !== "no-derivable") return;
    expect(d.motivo).toBe("residuo-no-positivo");
  });

  it("sin huecos no hay nada que derivar, por muy redonda que sea la resta", () => {
    const d = derivar(`4x2’ cuesta 5-7% PZ6 r’=2’ PZ2`, h(0.266666666666667));
    expect(d.estado).toBe("no-derivable");
    if (d.estado !== "no-derivable") return;
    expect(d.motivo).toBe("sin-huecos");
  });

  it("un entreno por DISTANCIA no se despeja contra una duración", () => {
    // Haría falta el ritmo del atleta, que el catálogo no fija a propósito.
    const p = parseWorkoutDescription(`4x100 Z6 r= bajada`, "natacion");
    const d = derivarDescansoAbierto(p.structure, 900);
    expect(d.estado).toBe("no-derivable");
    if (d.estado !== "no-derivable") return;
    expect(d.motivo).toBe("entreno-por-distancia");
  });

  it("el tope de lo creíble es un PARÁMETRO: subiéndolo, el caso raro pasa", () => {
    const d = derivar(`2x(4’ progresivos PZ3 a PZ6)r’:bajada`, h(0.633333333333333), );
    expect(d.estado).toBe("no-derivable");
    const p = parseWorkoutDescription(`2x(4’ progresivos PZ3 a PZ6)r’:bajada`, "ciclismo");
    const suelto = derivarDescansoAbierto(p.structure, h(0.633333333333333), { ratioMaximo: 10 });
    expect(suelto.estado).toBe("derivado");
    expect(RATIO_MAXIMO_DERIVADO).toBe(2);
  });
});

describe("un descanso derivado se pinta con su marca, nunca como suyo", () => {
  it("`textoDescansoDerivado` mete el `≈`", () => {
    expect(MARCA_DERIVADO).toBe("≈");
    expect(textoDescansoDerivado(120)).toBe("r≈2’");
    expect(textoDescansoDerivado(225)).toBe("r≈3’45");
    expect(textoDescansoDerivado(45)).toBe(`r≈45"`);
  });
});
