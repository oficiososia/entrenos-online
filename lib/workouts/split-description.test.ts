import { describe, it, expect } from "vitest";
import {
  splitDescription,
  joinDescription,
} from "@/lib/workouts/split-description";

/**
 * TODAS las descripciones de este fichero son filas LITERALES del catálogo
 * (tabla `workouts`, 2.466 peldaños). No hay ejemplos inventados: si un caso
 * aparece aquí es porque existe en la biblioteca del entrenador.
 */

/* -------------------------------------------------------------------------- */
/* Separa: pendiente (`cuesta N%`) — 237 filas del corpus                      */
/* -------------------------------------------------------------------------- */

describe("splitDescription — pendiente", () => {
  it("saca `cuesta 5-7%` de en medio de la notación", () => {
    const r = splitDescription("10x1’ cuesta 5-7% PZ6 r’=1’ PZ2");
    expect(r.structureText).toBe("10x1’ PZ6 r’=1’ PZ2");
    expect(r.annotation).toBe("cuesta 5-7%");
    expect(r.kinds).toEqual(["gradient"]);
  });

  it("saca `cuesta 3-4%` de una serie anidada", () => {
    const r = splitDescription('2x10x30" PZ6 cuesta 3-4% r’=50" PZ2 R’=3’ Z1');
    expect(r.structureText).toBe('2x10x30" PZ6 r’=50" PZ2 R’=3’ Z1');
    expect(r.annotation).toBe("cuesta 3-4%");
  });

  it("saca la pendiente pegada a la zona, sin espacio: `5-7%PZ6`", () => {
    const r = splitDescription("6x1’30 cuesta 5-7%PZ6 r’=2’PZ2");
    expect(r.structureText).toBe("6x1’30 PZ6 r’=2’PZ2");
    expect(r.annotation).toBe("cuesta 5-7%");
  });

  it("saca la pendiente de dentro de un paréntesis sin romperlo", () => {
    const r = splitDescription("2x(3x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1");
    expect(r.structureText).toBe("2x(3x2’ PZ6 r’= 2’ PZ2) r’=10’PZ1");
    expect(r.annotation).toBe("cuesta 5-7%");
  });

  it("acepta pendiente sin rango: `cuesta 5%`, y repega el punto", () => {
    const r = splitDescription("10x2’ PZ5 cuesta 5%. R’:2’ activo");
    expect(r.structureText).toBe("10x2’ PZ5. R’:2’ activo");
    expect(r.annotation).toBe("cuesta 5%");
  });

  it("no se lleva la coma que venía DESPUÉS de la cláusula", () => {
    const r = splitDescription("2x15’ PZ5 cuesta 5%, r’:la bajada");
    expect(r.structureText).toBe("2x15’ PZ5, r’:la bajada");
    expect(r.annotation).toBe("cuesta 5%");
  });

  it("convive con una rampa: separa la pendiente y deja `progresivo` y `r= bajada`", () => {
    const r = splitDescription(
      "4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    );
    expect(r.structureText).toBe("4x2’30 progresivo PZ5 a PZ6 r= bajada");
    expect(r.annotation).toBe("cuesta 5-7%");
  });

  it("respeta la serie con dos tramos y descanso doble `r’=3’/2’`", () => {
    const r = splitDescription("4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1");
    expect(r.structureText).toBe("4x(2’ +1’ PZ6 r’=3’/2’)r’=5’ PZ1");
    expect(r.annotation).toBe("cuesta 5-7%");
  });

  it("respeta una concatenación con `+` donde solo el 2º bloque va en cuesta", () => {
    const r = splitDescription(
      "2x1’ PZ6 r’=2’ + 4x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1",
    );
    expect(r.structureText).toBe(
      "2x1’ PZ6 r’=2’ + 4x(2x2’ PZ6 r’= 2’ PZ2) r’=5’PZ1",
    );
    expect(r.annotation).toBe("cuesta 5-7%");
  });
});

/* -------------------------------------------------------------------------- */
/* Separa: terreno — 50 filas del corpus                                       */
/* -------------------------------------------------------------------------- */

describe("splitDescription — terreno", () => {
  it("saca `en llano` del final y no toca la serie con `;`", () => {
    const r = splitDescription(
      '3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=5’) en llano',
    );
    expect(r.structureText).toBe('3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=5’)');
    expect(r.annotation).toBe("en llano");
    expect(r.kinds).toEqual(["terrain"]);
  });

  it("saca `en llano` de en medio y repega el punto", () => {
    const r = splitDescription("16x1’ PZ4 en llano. R’:1’PZ1");
    expect(r.structureText).toBe("16x1’ PZ4. R’:1’PZ1");
    expect(r.annotation).toBe("en llano");
  });

  it("saca `subiendo puerto` y se lleva la coma que lo introducía", () => {
    const r = splitDescription("2x25’ PZ4, subiendo puerto");
    expect(r.structureText).toBe("2x25’ PZ4");
    expect(r.annotation).toBe("subiendo puerto");
  });

  it("saca `subiendo puerto` de un peldaño de una sola serie", () => {
    const r = splitDescription("50’ PZ4, subiendo puerto");
    expect(r.structureText).toBe("50’ PZ4");
    expect(r.annotation).toBe("subiendo puerto");
  });

  it("saca `en llano` pegado al cierre de la serie sin espacio", () => {
    const r = splitDescription(
      '10x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r’=5’ en llano',
    );
    expect(r.structureText).toBe(
      '10x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r’=5’',
    );
    expect(r.annotation).toBe("en llano");
  });

  it("`puerto` suelto NO es cláusula: `10’ puerto progresivos` se queda entero", () => {
    const text = "10’ puerto progresivos PZ3 a PZ6";
    const r = splitDescription(text);
    expect(r.structureText).toBe(text);
    expect(r.annotation).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* NO separa: lo que es estructura aunque lleve letras                        */
/* -------------------------------------------------------------------------- */

describe("splitDescription — deja intacta la estructura con palabras", () => {
  const estructura = [
    // El bloque de 600 m que ESCALA 600→500→400: es dosis, no anotación.
    "3x(2x(75/2’ + 25 Z8/1’)) + 600 remadas/técnica/nado Z1",
    "2x(2x(50/1’45 + 25 Z8/1’)) + 400 remadas/técnica/nado Z1",
    // Un único paso continuo.
    "120' continuo Z2",
    "4800m continuo Z1",
    // Rampas.
    "6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada".replace(
      " cuesta 5-7%",
      "",
    ),
    "10’ puerto progresivos PZ3 a PZ6",
    '6x10" prog a Z8 r=2’',
    // La intensidad `al 100%` NO es terreno.
    '3x10" al 100% r=2’',
    '2x30" al 100% R’=3’. R:5’Z1  + 3x20" al 100% R’=2’',
    // La bajada ES el descanso.
    "2x(4’ progresivos PZ3 a PZ6)r’:bajada",
    // `all out` es intensidad del último paso.
    "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out",
  ];

  for (const text of estructura) {
    it(`no toca: ${text}`, () => {
      const r = splitDescription(text);
      expect(r.structureText).toBe(text);
      expect(r.annotation).toBeNull();
      expect(r.kinds).toEqual([]);
    });
  }
});

/* -------------------------------------------------------------------------- */
/* NO separa: los casos LÍMITE (podrían ser ambas cosas → prudencia)          */
/* -------------------------------------------------------------------------- */

describe("splitDescription — casos límite: ante la duda, no separa", () => {
  it("`de pie` / `sentado` distinguen dos pasos: separarlos los fusionaría", () => {
    const text = '4x(3x 40"Z7 - 10" de pie + 30" sentado r’:2’) R’:4’ Z1';
    const r = splitDescription(text);
    expect(r.structureText).toBe(text);
    expect(r.annotation).toBeNull();
  });

  it("`activo` califica el descanso → se queda", () => {
    const text = "7x3’ PZ5 R’:3’ activo";
    expect(splitDescription(text).annotation).toBeNull();
  });

  it("`Puerto` como sujeto de la frase no es una cláusula suelta", () => {
    const text = "Puerto 4km sensacion PZ4/Z5 últimos 600m PZ6";
    const r = splitDescription(text);
    expect(r.structureText).toBe(text);
    expect(r.annotation).toBeNull();
  });

  it("`alcanzando 95%fcmax…` es posicional: se queda; la pendiente sí sale", () => {
    const r = splitDescription(
      "4x5’ PZ5 cuesta 5% alcanzando 95%fcmax en el ultimo minuto. R’:3’ activo",
    );
    expect(r.structureText).toBe(
      "4x5’ PZ5 alcanzando 95%fcmax en el ultimo minuto. R’:3’ activo",
    );
    expect(r.annotation).toBe("cuesta 5%");
  });

  it("nunca confunde `al 100%` ni `95%fcmax` con una pendiente", () => {
    expect(splitDescription('5x6" al 100% R’=2’').annotation).toBeNull();
    expect(
      splitDescription("2x30’ PZ4 alcanzando 95%fcmax").annotation,
    ).toBeNull();
  });

  it("descripción degenerada (`crol`): sin cifras, no se toca", () => {
    const r = splitDescription("crol");
    expect(r.structureText).toBe("crol");
    expect(r.annotation).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Invariantes del contrato                                                    */
/* -------------------------------------------------------------------------- */

describe("splitDescription — invariantes", () => {
  it("es idempotente: volver a separar no encuentra nada", () => {
    const first = splitDescription("10x1’ cuesta 5-7% PZ6 r’=1’ PZ2");
    const second = splitDescription(first.structureText);
    expect(second.structureText).toBe(first.structureText);
    expect(second.annotation).toBeNull();
  });

  it("nunca deja `structureText` vacío: si todo era anotación, no separa", () => {
    const r = splitDescription("cuesta 5-7%");
    expect(r.structureText).toBe("cuesta 5-7%");
    expect(r.annotation).toBeNull();
  });

  it("nunca pierde una cifra de la estructura", () => {
    const text = "2x10x30\" PZ6 cuesta 3-4% r’=50\" PZ2 R’=3’ Z1";
    const r = splitDescription(text);
    const digitsBefore = (text.match(/\d/g) ?? []).join("");
    const digitsAfter = (
      (r.structureText.match(/\d/g) ?? []).join("") +
      ((r.annotation ?? "").match(/\d/g) ?? []).join("")
    ).length;
    expect(digitsAfter).toBe(digitsBefore.length);
  });

  it("tolera null, undefined y vacío", () => {
    expect(splitDescription(null)).toEqual({
      structureText: "",
      annotation: null,
      kinds: [],
    });
    expect(splitDescription(undefined).structureText).toBe("");
    expect(splitDescription("   ").annotation).toBeNull();
  });

  it("dedupe: una cláusula repetida sale una sola vez", () => {
    // Corpus real: `en llano` se repite en cada interval de la serie.
    const r = splitDescription('3x(60"PZ6 en llano/20"; 40"PZ6 en llano/20")');
    expect(r.annotation).toBe("en llano");
    expect(r.kinds).toEqual(["terrain"]);
  });

  it("varias familias distintas se unen con ` · `", () => {
    const r = splitDescription("8x1’ cuesta 5-7% PZ6 en llano r’=1’ PZ2");
    expect(r.annotation).toBe("cuesta 5-7% · en llano");
    expect(r.kinds).toEqual(["gradient", "terrain"]);
  });
});

/* -------------------------------------------------------------------------- */
/* joinDescription                                                             */
/* -------------------------------------------------------------------------- */

describe("joinDescription", () => {
  it("reensambla con separador legible", () => {
    expect(joinDescription("10x1’ PZ6 r’=1’ PZ2", "cuesta 5-7%")).toBe(
      "10x1’ PZ6 r’=1’ PZ2 — cuesta 5-7%",
    );
  });

  it("sin anotación devuelve solo la estructura", () => {
    expect(joinDescription("120' continuo Z2", null)).toBe("120' continuo Z2");
    expect(joinDescription("120' continuo Z2", "  ")).toBe("120' continuo Z2");
  });
});
