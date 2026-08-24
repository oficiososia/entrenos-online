import { describe, expect, it } from "vitest";

import { parseTrainingPeaksPaste } from "@/lib/workouts/import-trainingpeaks";
import {
  describirHuecos,
  planificarImportacion,
  type CasillaGuardada,
} from "@/lib/workouts/tp-import-plan";

/** Todo el texto de entreno de este fichero es SUYO, verbatim de sus exports. */

/** Un CSV mínimo de "Export Data" con las filas que se le pasen. */
function csv(filas: Array<[titulo: string, tipo: string, descripcion: string]>): string {
  const cab = `"Title","WorkoutType","WorkoutDescription","PlannedDuration","WorkoutDay"`;
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return [
    cab,
    ...filas.map(([t, tipo, d]) => [q(t), q(tipo), q(d), q("1"), q("2026-08-17")].join(",")),
  ].join("\n");
}

const leer = (texto: string) => parseTrainingPeaksPaste(texto).workouts;

/* Su notación real, tal cual sale del export — apóstrofo tipográfico incluido. */
const N1_1 = `2x(2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3’))R’=10’PZ1`;
const N1_2 = `4x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r’=5’ en llano`;

describe("planificarImportacion — las cuatro cuentas", () => {
  it("celda vacía: todo entra nuevo, y dice cuántas faltan", () => {
    const w = leer(csv([["1N.1-Z6.D.A", "Bike", N1_1]]));
    const plan = planificarImportacion(w, []);
    expect(plan.totales.nuevas).toBe(1);
    expect(plan.totales.pisan).toBe(0);
    expect(plan.totales.identicas).toBe(0);
    expect(plan.celdas).toHaveLength(1);
    expect(plan.celdas[0].objectiveCode).toBe("desarrollo_activar");
    // 100 casillas menos la que entra.
    expect(plan.celdas[0].huecos).toHaveLength(99);
  });

  it("lo que ya está guardado IGUAL no hace nada — ni una escritura", () => {
    const w = leer(csv([["1N.1-Z6.D.A", "Bike", N1_1]]));
    const guardado: CasillaGuardada[] = [
      {
        disciplineCode: "ciclismo",
        zoneCode: "Z6",
        objectiveCode: "desarrollo_activar",
        level: 1,
        peldano: 1,
        description: N1_1,
      },
    ];
    const plan = planificarImportacion(w, guardado);
    expect(plan.totales.identicas).toBe(1);
    expect(plan.totales.nuevas).toBe(0);
    expect(plan.totales.pisan).toBe(0);
  });

  it("lo que PISA se marca, y enseña el texto viejo al lado del nuevo", () => {
    const w = leer(csv([["1N.1-Z6.D.A", "Bike", N1_1]]));
    const guardado: CasillaGuardada[] = [
      {
        disciplineCode: "ciclismo",
        zoneCode: "Z6",
        objectiveCode: "desarrollo_activar",
        level: 1,
        peldano: 1,
        description: N1_2,
      },
    ];
    const plan = planificarImportacion(w, guardado);
    expect(plan.totales.pisan).toBe(1);
    const fila = plan.celdas[0].filas[0];
    expect(fila.estado).toBe("pisa");
    expect(fila.textoGuardado).toBe(N1_2);
    expect(fila.texto).toBe(N1_1);
  });

  it("EL TEXTO SE GUARDA TAL CUAL: el apóstrofo tipográfico no se toca", () => {
    // Ésta es la regla de oro y su prueba. `notation` normaliza U+2019 a `'`, y
    // medido sobre sus 70 reales difiere del original en 70 de 70. El plan
    // guarda `rawPaste`, así que vuelve a TrainingPeaks idéntico.
    const w = leer(csv([["1N.1-Z6.D.A", "Bike", N1_1]]));
    const plan = planificarImportacion(w, []);
    expect(plan.celdas[0].filas[0].texto).toBe(N1_1);
    expect(plan.celdas[0].filas[0].texto).toContain("’");
    expect(w[0].notation).not.toBe(N1_1); // el lector sí lo normaliza — por eso no se usa
  });
});

describe("planificarImportacion — lo que NO entra", () => {
  it("un sufijo desconocido deja sus entrenos fuera y lo pregunta con su recuento", () => {
    const w = leer(
      csv([
        ["1N.1-Z6.M", "Bike", N1_1],
        ["1N.2-Z6.M", "Bike", N1_2],
      ]),
    );
    const plan = planificarImportacion(w, []);
    expect(plan.celdas).toHaveLength(0);
    expect(plan.totales.sinSitio).toBe(2);
    // `aviso: null` porque aquí la `M` va DETRÁS y sola: el título dice el
    // objetivo una sola vez, así que no hay nada que preferir ni que avisar.
    expect(plan.sufijosPendientes).toEqual([
      { suffix: "M", n: 2, ejemplo: "1N.1-Z6.M", aviso: null },
    ]);
  });

  it("cuando el título dice el objetivo DOS veces, lo pregunta por el de delante Y lo avisa", () => {
    // Sus dos exports del 2026-08-24: `M.` delante y un `D.A` de copiar y pegar
    // detrás. Con el sufijo mandando, estos entrenos se irían a
    // `desarrollo_activar` — la celda equivocada — sin dar un solo error.
    const w = leer(
      csv([
        ["M.1N.1-Z6.", "Bike", N1_1],
        ["M.1N.3-Z6.D.A", "Bike", N1_2],
      ]),
    );
    const plan = planificarImportacion(w, []);
    expect(plan.celdas).toHaveLength(0);
    expect(plan.totales.sinSitio).toBe(2);
    expect(plan.sufijosPendientes).toHaveLength(1);
    const p = plan.sufijosPendientes[0];
    expect(p.suffix).toBe("M");
    expect(p.n).toBe(2);
    expect(p.aviso).toBe("el título trae «M.» delante y «D.A» detrás: se usa «M.», el de delante");
  });

  it("y con el prefijo confirmado por él, los dos van a la MISMA celda", () => {
    const w = leer(
      csv([
        ["M.1N.1-Z6.", "Bike", N1_1],
        ["M.1N.3-Z6.D.A", "Bike", N1_2],
      ]),
    );
    const plan = planificarImportacion(w, [], { M: "mantenimiento" });
    expect(plan.celdas).toHaveLength(1);
    expect(plan.celdas[0].objectiveCode).toBe("mantenimiento");
    expect(plan.totales.nuevas).toBe(2);
    expect(plan.totales.sinSitio).toBe(0);
  });

  it("y en cuanto ÉL dice qué es, entran a esa celda", () => {
    const w = leer(csv([["1N.1-Z6.M", "Bike", N1_1]]));
    const plan = planificarImportacion(w, [], { "M": "mantenimiento" });
    expect(plan.sufijosPendientes).toHaveLength(0);
    expect(plan.celdas).toHaveLength(1);
    expect(plan.celdas[0].objectiveCode).toBe("mantenimiento");
    expect(plan.totales.nuevas).toBe(1);
  });

  it("un título sin sufijo también se pregunta, con la clave vacía", () => {
    const w = leer(csv([["5N.1-Z8", "Bike", N1_1]]));
    expect(planificarImportacion(w, []).sufijosPendientes[0]).toMatchObject({ suffix: "", n: 1 });
    const decidido = planificarImportacion(w, [], { "": "mantenimiento" });
    expect(decidido.celdas[0].objectiveCode).toBe("mantenimiento");
  });

  it("dos entrenos que quieren la misma casilla con texto distinto NO entran: chocan", () => {
    // «Se queda el último» escribiría uno en silencio y perdería el otro.
    const w = leer(
      csv([
        ["1N.1-Z6.D.A", "Bike", N1_1],
        ["1N.1-Z6.D.A", "Bike", N1_2],
      ]),
    );
    const plan = planificarImportacion(w, []);
    expect(plan.totales.chocan).toBe(2);
    expect(plan.totales.nuevas).toBe(0);
    // Y la casilla sigue contando como hueco, porque no se va a llenar.
    expect(plan.celdas[0].huecos.some((h) => h.level === 1 && h.peldano === 1)).toBe(true);
  });

  it("el mismo entreno dos veces no es un choque: es un duplicado", () => {
    const w = leer(
      csv([
        ["1N.1-Z6.D.A", "Bike", N1_1],
        ["1N.1-Z6.D.A", "Bike", N1_1],
      ]),
    );
    const plan = planificarImportacion(w, []);
    expect(plan.totales.chocan).toBe(0);
    expect(plan.totales.nuevas).toBe(1);
    expect(plan.totales.identicas).toBe(1);
  });

  it("un título sin coordenada se queda fuera con su motivo escrito", () => {
    const w = leer(csv([["Rodaje suave", "Bike", N1_1]]));
    const plan = planificarImportacion(w, []);
    expect(plan.totales.sinSitio).toBe(1);
    expect(plan.sinSitio[0].falta).toEqual(["el título no trae coordenada"]);
  });
});

describe("describirHuecos — dicho como se lee", () => {
  it("un nivel al que le faltan los diez peldaños se nombra por el nivel", () => {
    const huecos = [7, 8, 9].flatMap((l) =>
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => ({ level: l, peldano: p })),
    );
    expect(describirHuecos(huecos)).toBe("N7, N8 y N9 enteros");
  });

  it("un nivel al que le faltan tres se nombra por sus peldaños", () => {
    expect(
      describirHuecos([
        { level: 4, peldano: 3 },
        { level: 4, peldano: 7 },
      ]),
    ).toBe("N4 (peldaños 3 y 7)");
  });

  it("mezcla los dos casos sin repetirse", () => {
    const huecos = [
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => ({ level: 9, peldano: p })),
      { level: 4, peldano: 3 },
    ];
    expect(describirHuecos(huecos)).toBe("N9 entero y N4 (peldaño 3)");
  });

  it("sin huecos no dice nada", () => {
    expect(describirHuecos([])).toBe("");
  });
});
