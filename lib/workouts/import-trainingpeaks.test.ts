import { describe, expect, it } from "vitest";

import {
  parseTrainingPeaksPaste,
  piezasAccesorias,
  sportToDiscipline,
  TP_ALLOWED_COLUMNS,
} from "@/lib/workouts/import-trainingpeaks";

/** Todo el texto de entreno de este fichero es suyo, verbatim de la BD. */

describe("sportToDiscipline — el WorkoutType de TP", () => {
  it("traduce las tres disciplinas del modelo", () => {
    expect(sportToDiscipline("Swim")).toBe("natacion");
    expect(sportToDiscipline("Bike")).toBe("ciclismo");
    expect(sportToDiscipline("Run")).toBe("carrera");
  });

  it("deja fuera lo que no tiene sitio en la cuadrícula", () => {
    for (const t of ["Strength", "Brick", "Custom", "Day Off", "Other"]) {
      expect(sportToDiscipline(t)).toBeNull();
    }
  });
});

describe("parseTrainingPeaksPaste — texto suelto", () => {
  it("lee un entreno suyo y detecta su zona", () => {
    const r = parseTrainingPeaksPaste(`3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1`, {
      discipline: "natacion",
    });
    expect(r.source).toBe("texto");
    expect(r.workouts).toHaveLength(1);
    expect(r.workouts[0].zone).toBe("Z6");
    expect(r.workouts[0].status).toBe("parsed");
    expect(r.workouts[0].notation).toContain("3x(100Z6");
  });

  it("normaliza su notación tipográfica al leerla", () => {
    // Comillas tipográficas del Excel: `’` en vez de `'`.
    const r = parseTrainingPeaksPaste(`12x50 c/1’15`, { discipline: "natacion" });
    expect(r.workouts[0].notation).toBe(`12x50 c/1'15`);
  });

  it("cada línea es un entreno, y lo dice", () => {
    const r = parseTrainingPeaksPaste(
      [`6x50 c/2’`, `8x50 c/1’30`, `12x50 c/1’15`].join("\n"),
      { discipline: "natacion" },
    );
    expect(r.workouts).toHaveLength(3);
    expect(r.notes.join(" ")).toContain("una línea en blanco");
  });

  it("un párrafo con calentamiento + serie elige la SERIE como peldaño", () => {
    const r = parseTrainingPeaksPaste(
      ["Calentamiento 400 Z1", `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1`, "Vuelta a la calma 200 Z1"].join(
        "\n",
      ) + "\n\n",
      { discipline: "natacion" },
    );
    expect(r.workouts).toHaveLength(1);
    const w = r.workouts[0];
    expect(w.notation).toContain("3x(100Z6");
    expect(w.lines).toHaveLength(3);
    expect(w.lines.filter((l) => l.isMain)).toHaveLength(1);
    expect(w.lines[1].isMain).toBe(true);
    expect(w.warnings.join(" ")).toContain("calentamiento");
  });

  it("no se traga un texto vacío", () => {
    const r = parseTrainingPeaksPaste("   \n  \n ");
    expect(r.workouts).toHaveLength(0);
    expect(r.notes.join(" ")).toContain("no hay nada");
  });

  it("marca lo que no puede leer en vez de fingir que lo entendió", () => {
    const r = parseTrainingPeaksPaste("nadar un rato suave y luego apretar", {
      discipline: "natacion",
    });
    expect(r.workouts[0].status).not.toBe("parsed");
    expect(r.workouts[0].warnings.join(" ")).toMatch(/no se pudo leer|parte/);
  });
});

describe("parseTrainingPeaksPaste — CSV de «Export Data»", () => {
  const csv = [
    `Title,WorkoutType,WorkoutDescription,WorkoutDay,PlannedDuration,HeartRateAverage,Weight`,
    `Serie Z6,Swim,"3x(100Z6 r=100Z1 + 6x25 Z6 C/45"" )R=200Z1",2026-03-02,1.0,148,72`,
    `Rodaje,Run,"3x10' Z4 r=3'",2026-03-04,1.2,155,72`,
    `Fuerza,Strength,"4x8 sentadilla",2026-03-05,0.8,110,72`,
  ].join("\n");

  it("reconoce el CSV por su cabecera, no por las comas", () => {
    const r = parseTrainingPeaksPaste(csv);
    expect(r.source).toBe("csv");
  });

  it("importa nado y carrera, y deja fuera lo que no cabe en la cuadrícula", () => {
    const r = parseTrainingPeaksPaste(csv);
    expect(r.workouts.map((w) => w.discipline)).toEqual(["natacion", "carrera"]);
    expect(r.skipped).toHaveLength(1);
    expect(r.skipped[0].reason).toContain("Strength");
  });

  it("PRIVACIDAD: avisa de que solo ha leído la lista blanca de columnas", () => {
    const r = parseTrainingPeaksPaste(csv);
    const note = r.notes.join(" ");
    expect(note).toContain("solo se han leído");
    for (const c of TP_ALLOWED_COLUMNS) expect(note).toContain(c);
    // HeartRateAverage y Weight están en el CSV y NO deben aparecer en nada
    // de lo que devolvemos.
    expect(JSON.stringify(r)).not.toContain("148");
    expect(JSON.stringify(r)).not.toContain("HeartRateAverage");
  });

  it("conserva título y día como trazabilidad, no como contenido", () => {
    const r = parseTrainingPeaksPaste(csv);
    expect(r.workouts[0].title).toBe("Serie Z6");
    expect(r.workouts[0].day).toBe("2026-03-02");
    expect(r.workouts[0].notation).not.toContain("2026-03-02");
  });

  it("lee las comillas escapadas de RFC 4180 sin romper su notación", () => {
    const r = parseTrainingPeaksPaste(csv);
    expect(r.workouts[0].notation).toContain(`C/45"`);
  });
});

/* ========================================================================== */
/* LA SESIÓN COMPLETA — el defecto que se arregló                             */
/* ========================================================================== */

describe("una sesión completa produce TODAS sus partes", () => {
  /**
   * EL CASO DEL INFORME. Antes: una sola fila, la del calentamiento, marcada
   * "no se entiende", y el principal y la vuelta a la calma desaparecidos sin
   * aviso. La culpa era la etiqueta de rol: `Principal: 3x(...)` no se parseaba
   * y `3x(...)` sí.
   */
  const CON_ETIQUETAS = [
    `Calentamiento: 400 libre suave + 4x50 tecnica r=15"`,
    `Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1`,
    `Vuelta a la calma: 200 suave`,
  ].join("\n");

  it("lee las tres partes y NO tira ninguna", () => {
    const r = parseTrainingPeaksPaste(CON_ETIQUETAS, { discipline: "natacion" });
    expect(r.workouts).toHaveLength(1);
    expect(r.workouts[0].lines).toHaveLength(3);
  });

  it("la etiqueta de rol ya no impide leer la serie", () => {
    const r = parseTrainingPeaksPaste(CON_ETIQUETAS, { discipline: "natacion" });
    const w = r.workouts[0];
    expect(w.status).toBe("parsed");
    expect(w.zone).toBe("Z6");
    expect(w.notation).toContain("3x(100Z6");
    // Y la etiqueta NO se queda pegada a su notación: es el papel, no el texto.
    expect(w.notation).not.toContain("Principal:");
  });

  it("el peldaño es la SERIE, no el calentamiento", () => {
    const r = parseTrainingPeaksPaste(CON_ETIQUETAS, { discipline: "natacion" });
    const w = r.workouts[0];
    const main = w.lines.find((l) => l.isMain);
    expect(main?.role).toBe("main");
    expect(main?.notation).toContain("3x(100Z6");
    expect(w.lines.filter((l) => l.isMain)).toHaveLength(1);
  });

  it("cada parte sabe qué papel tiene", () => {
    const r = parseTrainingPeaksPaste(CON_ETIQUETAS, { discipline: "natacion" });
    expect(r.workouts[0].lines.map((l) => l.role)).toEqual([
      "preparation",
      "main",
      "cooldown",
    ]);
  });

  it("dice que hay partes que no van a la casilla, en vez de tragárselas", () => {
    const r = parseTrainingPeaksPaste(CON_ETIQUETAS, { discipline: "natacion" });
    expect(r.workouts[0].warnings.join(" ")).toContain("no van a la casilla");
  });

  it("guarda el pegado entero como procedencia", () => {
    const r = parseTrainingPeaksPaste(CON_ETIQUETAS, { discipline: "natacion" });
    expect(r.workouts[0].rawPaste).toContain("Vuelta a la calma");
  });
});

describe("el caso de VERDAD: su notación, SIN etiquetas", () => {
  /**
   * Esto es lo que él escribe de verdad: una línea plana, sin una sola palabra
   * de rol. El léxico viejo (`ACCESSORY_HINTS`) cazaba el 2,2 % de sus
   * calentamientos y el 0,0 % de sus vueltas a la calma. El segmentador por
   * islas los saca por posición.
   */
  const SIN_ETIQUETAS = `3X 200/20"1Z1 4x50/10"Z2 3x 6x50/10" Z6 100Z1`;

  it("saca las tres partes de una línea plana sin etiquetas", () => {
    const r = parseTrainingPeaksPaste(SIN_ETIQUETAS, { discipline: "natacion" });
    expect(r.workouts).toHaveLength(1);
    const roles = r.workouts[0].lines.map((l) => l.role);
    expect(roles).toContain("preparation");
    expect(roles).toContain("main");
    expect(roles).toContain("cooldown");
  });

  it("el peldaño es la serie de Z6, no el calentamiento ni el soltar", () => {
    const r = parseTrainingPeaksPaste(SIN_ETIQUETAS, { discipline: "natacion" });
    const main = r.workouts[0].lines.find((l) => l.isMain);
    expect(main?.notation).toContain("Z6");
    expect(r.workouts[0].zone).toBe("Z6");
  });

  it("carrera: 15'Z1 5x3'Z5 8'Z1 también se abre en tres", () => {
    const r = parseTrainingPeaksPaste("15'Z1 5x3'Z5 8'Z1", { discipline: "carrera" });
    expect(r.workouts[0].lines.map((l) => l.role)).toEqual([
      "preparation",
      "main",
      "cooldown",
    ]);
  });
});

describe("varias líneas: ¿tres entrenos o un entreno de tres partes?", () => {
  it("series sueltas siguen siendo entrenos distintos", () => {
    const r = parseTrainingPeaksPaste([`6x50 c/2'`, `8x50 c/1'30`, `12x50 c/1'15`].join("\n"), {
      discipline: "natacion",
    });
    expect(r.workouts).toHaveLength(3);
  });

  it("una serie envuelta en calentamiento y calma es UN entreno", () => {
    const r = parseTrainingPeaksPaste(
      [`400 Z1`, `3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1`, `200 Z1`].join("\n"),
      { discipline: "natacion" },
    );
    expect(r.workouts).toHaveLength(1);
    expect(r.workouts[0].lines).toHaveLength(3);
  });
});

describe("lo que no se entiende NUNCA se tira en silencio", () => {
  it("la parte ilegible sigue teniendo su fila y conserva su texto", () => {
    const r = parseTrainingPeaksPaste(
      [`400 Z1`, `Variado: nadar un rato y apretar`, `200 Z1`].join("\n"),
      { discipline: "natacion" },
    );
    const todas = r.workouts.flatMap((w) => w.lines);
    const ilegible = todas.find((l) => l.parse.status === "unparsed");
    expect(ilegible).toBeDefined();
    expect(ilegible!.raw).toContain("nadar un rato");
  });

  it("dice DÓNDE se atascó, no solo que no lo entiende", () => {
    const r = parseTrainingPeaksPaste("nadar un rato suave y luego apretar", {
      discipline: "natacion",
    });
    const l = r.workouts[0].lines.find((x) => x.parse.status === "unparsed");
    expect(l?.stuckOn).toBeTruthy();
    expect(l?.stuckOn).toContain("nadar");
  });
});

describe("las piezas que no van a la casilla", () => {
  const r = parseTrainingPeaksPaste(
    [`400 Z1`, `3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1`, `200 Z1`].join("\n"),
    { discipline: "natacion" },
  );

  it("saca el calentamiento y la vuelta a la calma como piezas propias", () => {
    const piezas = piezasAccesorias(r.workouts[0]);
    expect(piezas.map((p) => p.role)).toEqual(["preparation", "cooldown"]);
  });

  it("van con SU TEXTO y nada más — sin estructura, por decisión suya", () => {
    const piezas = piezasAccesorias(r.workouts[0]);
    for (const p of piezas) {
      expect(p.text.length).toBeGreaterThan(0);
      // El contrato es texto: si algún día aparece aquí una estructura, es que
      // alguien ha revertido la decisión sin leer por qué se tomó.
      expect(Object.keys(p).sort()).toEqual(["role", "roleLabel", "text"]);
    }
  });

  it("el papel se dice en su idioma, nunca el código crudo", () => {
    for (const p of piezasAccesorias(r.workouts[0])) {
      expect(p.roleLabel).not.toMatch(/_|warmup|cooldown|main/);
    }
  });

  it("la serie principal NO es una pieza accesoria", () => {
    expect(piezasAccesorias(r.workouts[0]).map((p) => p.text).join(" ")).not.toContain("3x(100Z6");
  });
});

/* ========================================================================== */
/* La coordenada del título, ya enganchada al lector                          */
/* ========================================================================== */

describe("parseTrainingPeaksPaste — el título trae la coordenada", () => {
  /** Un CSV de "Export Data" con las filas que se le pasen. */
  const csv = (filas: Array<[string, string, string]>) =>
    [
      `"Title","WorkoutType","WorkoutDescription","PlannedDuration","WorkoutDay"`,
      ...filas.map(([t, tipo, d]) =>
        [t, tipo, d, "1", "2026-08-17"].map((s) => `"${s.replace(/"/g, '""')}"`).join(","),
      ),
    ].join("\n");

  it("cuelga la coordenada de cada entreno, y la disciplina viene del WorkoutType", () => {
    const r = parseTrainingPeaksPaste(
      csv([["10N.TOP-Z6.D.A", "Bike", `13x1’30 cuesta 5-7%PZ6 r’=1’30PZ2`]]),
    );
    expect(r.workouts).toHaveLength(1);
    const w = r.workouts[0];
    expect(w.discipline).toBe("ciclismo"); // de WorkoutType, no del título
    expect(w.coordinate).not.toBeNull();
    expect(w.coordinate!.level).toBe(10);
    expect(w.coordinate!.peldano).toBe(10);
    expect(w.coordinate!.zoneCode).toBe("Z6");
    expect(w.coordinate!.objectiveCode).toBe("desarrollo_activar");
  });

  it("un título que no es coordenada deja el hueco a null, sin inventárselo", () => {
    const r = parseTrainingPeaksPaste(csv([["Rodaje suave", "Run", "40' Z2"]]));
    expect(r.workouts[0].coordinate).toBeNull();
  });

  it("un pegado suelto (sin título) tampoco tiene coordenada", () => {
    const r = parseTrainingPeaksPaste(`3x(100Z6 r=100Z1)R=200Z1`, { discipline: "natacion" });
    expect(r.workouts[0].coordinate).toBeNull();
  });

  it("SU TEXTO NO SE TOCA: `rawPaste` conserva el apóstrofo tipográfico U+2019", () => {
    // La regla de oro. Lo que se guarda al importar es esto, no `notation`:
    // medido sobre sus 70 reales, `notation` difiere del original en 70 de 70.
    const suyo = `2x(10x1’ cuesta 5-7% PZ6 r’= 1’15 PZ2) r’=10’PZ1`;
    const r = parseTrainingPeaksPaste(csv([["10N.3-Z6.D.A", "Bike", suyo]]));
    expect(r.workouts[0].rawPaste).toBe(suyo);
    expect(r.workouts[0].rawPaste).toContain("’");
    expect(r.workouts[0].notation).toContain("'"); // el lector sí lo normaliza
  });

  it("y tampoco toca el espacio duro, que antes se reescribía en todo el pegado", () => {
    const conNbsp = `20x1’\u00a0cuesta 5-7% PZ6 r’=1’15 PZ2`;
    const r = parseTrainingPeaksPaste(csv([["10N.6-Z6.D.A", "Bike", conNbsp]]));
    expect(r.workouts[0].rawPaste).toBe(conNbsp);
    expect(r.workouts[0].rawPaste).toContain("\u00a0");
    // Y aun así se lee: `normalizeNotation` lo convierte antes de parsear.
    expect(r.workouts[0].status).not.toBe("unparsed");
  });
});

describe("varias series principales seguidas son UNA serie (fallo de los 900 m, 20-dic)", () => {
  /**
   * Su texto: tres bloques en Z6 con el suave entre ellos. Antes se troceaba
   * en tres «Serie principal» de 300 m y a la casilla iba SOLO la primera: las
   * otras dos se perdían en silencio.
   */
  const TRES_BLOQUES = `3x100z6 C/1'45 R=200Z1 + 6x50Z6 C/1' R=150Z1 + 12X25Z6 C/30"`;

  it("se lee como UNA principal de 900 m en zona, con los suaves entre bloques", () => {
    const r = parseTrainingPeaksPaste(TRES_BLOQUES, { discipline: "natacion" });
    expect(r.workouts).toHaveLength(1);
    const w = r.workouts[0];
    const principales = w.lines.filter((l) => l.role === "main");
    expect(principales).toHaveLength(1);
    expect(principales[0].isMain).toBe(true);
    expect(principales[0].workAmount).toBe(900);
    expect(w.notation).toBe(TRES_BLOQUES);
    expect(w.zone).toBe("Z6");
    expect(w.status).toBe("parsed");
  });

  it("la parte unida recuerda sus bloques, para poder separarlos", () => {
    const w = parseTrainingPeaksPaste(TRES_BLOQUES, { discipline: "natacion" }).workouts[0];
    expect(w.lines[0].bloques).toEqual([`3x100z6 C/1'45 R=200Z1`, `6x50Z6 C/1' R=150Z1`, `12X25Z6 C/30"`]);
  });

  it("dice que los ha unido, en vez de decidirlo en silencio", () => {
    const w = parseTrainingPeaksPaste(TRES_BLOQUES, { discipline: "natacion" }).workouts[0];
    expect(w.warnings.join(" ")).toMatch(/3 bloques seguidos en Z6/);
  });

  it("con calentamiento y vuelta a la calma alrededor, une solo los bloques del medio", () => {
    const w = parseTrainingPeaksPaste(`400 Z1 + ${TRES_BLOQUES} + 200 Z1`, { discipline: "natacion" })
      .workouts[0];
    expect(w.lines.map((l) => l.role)).toEqual(["preparation", "main", "cooldown"]);
    expect(w.notation).toBe(TRES_BLOQUES);
    expect(w.lines[1].workAmount).toBe(900);
  });

  it("dos principales de zonas distintas NO se unen, pero se avisa de que hay dos", () => {
    const w = parseTrainingPeaksPaste(`8x100Z3 C/1'40 R=200Z1 + 4x50Z6 C/1'`, { discipline: "natacion" })
      .workouts[0];
    const principales = w.lines.filter((l) => l.role === "main");
    expect(principales).toHaveLength(2);
    expect(principales.filter((l) => l.isMain)).toHaveLength(1);
    expect(w.warnings.join(" ")).toMatch(/2 series principales/);
  });

  it("sus líneas, si las cortó él, no se unen: un salto de línea suyo es una decisión", () => {
    const r = parseTrainingPeaksPaste(`3x100z6 C/1'45 R=200Z1\n6x50Z6 C/1' R=150Z1`, { discipline: "natacion" });
    const lineas = r.workouts.flatMap((w) => w.lines);
    expect(lineas.filter((l) => l.role === "main")).toHaveLength(2);
    expect(lineas.some((l) => l.bloques)).toBe(false);
  });
});
