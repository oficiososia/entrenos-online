/**
 * QUE EL AVISO NO MIENTA — las cuatro formas en que una comprobación
 * automática se estropea, fijadas aquí para que no vuelvan.
 *
 *  1. **Avisar del valor y no del cambio.** Un 37% que ayer era 37% no es una
 *     alarma. Si esto se rompe, todas las pasadas salen en rojo, él deja de
 *     mirarlas, y el motor entero vale cero.
 *  2. **Confundir crecer con empeorar.** Si él mete 500 peldaños nuevos, el
 *     numerador sube sin que nada vaya peor. Comparar cuentas en vez de
 *     proporciones convertiría cada semana de trabajo suyo en una falsa alarma.
 *  3. **Servir «no pude medirlo» como «está bien».** Es el fallo de esta
 *     semana repetido dentro del propio medidor: una comprobación que revienta
 *     tiene que salir ROTA, no a cero y no desaparecida.
 *  4. **Perder la población.** Un número sin denominador no es una medida.
 *
 * Módulo puro: sin base, sin red, sin reloj.
 */
import { describe, expect, it } from "vitest";

import {
  compararMedida,
  compararPasadas,
  hayQueAvisar,
  porGravedad,
  resumen,
} from "./comparar";
import type { Medida, Pasada, Resultado } from "./tipos";

/** Atajo del test: `poblacion` se pasa como número suelto y aquí se completa. */
function medida(
  over: Omit<Partial<Medida>, "poblacion"> & Pick<Medida, "n"> & { poblacion?: number },
): Medida {
  return {
    clave: over.clave ?? "m",
    titulo: over.titulo ?? "una medida",
    n: over.n,
    poblacion: { n: over.poblacion ?? 100, que: "casillas" },
    unidad: "casillas",
    mejor: over.mejor ?? "menos",
    tolerancia: over.tolerancia,
    deberia: over.deberia ?? null,
    muestras: over.muestras,
  };
}

function pasada(resultados: Resultado[]): Pasada {
  return { cuando: "2026-08-22T07:00:00.000Z", commit: "abc1234", donde: "test", resultados };
}

function medido(clave: string, medidas: Medida[]): Resultado {
  return {
    clave,
    titulo: clave,
    clase: "codigo",
    estado: "medida",
    medidas,
    cuando: "2026-08-22T07:00:00.000Z",
    duracionMs: 1,
  };
}

function rota(clave: string, fallo: string): Resultado {
  return {
    clave,
    titulo: clave,
    clase: "lectura",
    estado: "rota",
    fallo,
    medidas: [],
    cuando: "2026-08-22T07:00:00.000Z",
    duracionMs: 1,
  };
}

describe("la señal es que empeore, no el valor", () => {
  it("un número alto que NO se ha movido sale como «igual»", () => {
    // 37,4% de casillas repetidas es alto. Si ayer era 37,4%, no es una alarma.
    const hoy = medida({ n: 6998, poblacion: 18699 });
    const ayer = medida({ n: 6998, poblacion: 18699 });
    expect(compararMedida(hoy, ayer).direccion).toBe("igual");
  });

  it("un número bajo que sube SÍ es una alarma", () => {
    // El descanso de nado en metros: del 2,4% al 3,0% es la regresión que hay
    // que cazar, aunque el valor absoluto siga siendo pequeño.
    const hoy = medida({ n: 114, poblacion: 3799 });
    const ayer = medida({ n: 91, poblacion: 3799 });
    const r = compararMedida(hoy, ayer);
    expect(r.direccion).toBe("empeora");
    expect(r.deltaPuntos).toBeCloseTo(0.6, 1);
  });

  it("bajar es mejorar cuando menos es mejor", () => {
    expect(compararMedida(medida({ n: 5 }), medida({ n: 50 })).direccion).toBe("mejora");
  });

  it("con `mejor: mas` la dirección se invierte", () => {
    // El listón del generador: cuantas más casillas pasen, mejor.
    const hoy = medida({ n: 60, mejor: "mas" });
    const ayer = medida({ n: 80, mejor: "mas" });
    expect(compararMedida(hoy, ayer).direccion).toBe("empeora");
  });
});

describe("crecer no es empeorar", () => {
  it("si sube la población y el numerador en la misma proporción, sale «igual»", () => {
    // Él mete 500 peldaños nuevos. La rejilla no ha empeorado.
    const ayer = medida({ n: 100, poblacion: 1000 });
    const hoy = medida({ n: 150, poblacion: 1500 });
    expect(compararMedida(hoy, ayer).direccion).toBe("igual");
  });

  it("con población nueva y numerador quieto, mejora", () => {
    const ayer = medida({ n: 100, poblacion: 1000 });
    const hoy = medida({ n: 100, poblacion: 1500 });
    expect(compararMedida(hoy, ayer).direccion).toBe("mejora");
  });

  it("la tolerancia va en puntos porcentuales y por defecto es cero", () => {
    const ayer = medida({ n: 100, poblacion: 1000 });
    const casi = medida({ n: 101, poblacion: 1000 });
    expect(compararMedida(casi, ayer).direccion).toBe("empeora");
    const conHolgura = medida({ n: 101, poblacion: 1000, tolerancia: 2 });
    expect(compararMedida(conHolgura, ayer).direccion).toBe("igual");
  });
});

describe("«no pude medirlo» no es «está bien»", () => {
  it("una comprobación rota sale ROTA, con su texto, y no como cero", () => {
    const cambios = compararPasadas(
      pasada([rota("rejilla", "PostgREST devolvió 500")]),
      pasada([medido("rejilla", [medida({ n: 10 })])]),
    );
    expect(cambios).toHaveLength(1);
    expect(cambios[0]!.direccion).toBe("rota");
    expect(cambios[0]!.ahora).toBeNull();
    expect(cambios[0]!.frase).toContain("PostgREST devolvió 500");
    expect(hayQueAvisar(cambios)).toBe(true);
  });

  it("una población de cero no es un cero: es no haber medido", () => {
    const hoy = medida({ n: 0, poblacion: 0 });
    const ayer = medida({ n: 10, poblacion: 100 });
    expect(compararMedida(hoy, ayer).direccion).toBe("rota");
  });

  it("volver a medir después de estar rota se dice, no se disfraza de nueva", () => {
    const cambios = compararPasadas(
      pasada([medido("rejilla", [medida({ n: 10 })])]),
      pasada([rota("rejilla", "sin credenciales")]),
    );
    expect(cambios[0]!.direccion).toBe("se-arregla");
  });

  it("una comprobación que nunca se había medido sale «nueva», no «igual»", () => {
    const cambios = compararPasadas(pasada([medido("nueva", [medida({ n: 3 })])]), null);
    expect(cambios[0]!.direccion).toBe("nueva");
    expect(hayQueAvisar(cambios)).toBe(false);
  });
});

describe("arreglar algo no puede parecer romperlo", () => {
  it("una medida de CONTEXTO que sube sale «cambia» y NO dispara la alarma", () => {
    // El caso real: el commit 8c6eccf arregló la salida del descanso de nado y
    // las celdas retiradas por repetidas subieron de 46 a 407 — porque al
    // escribirla bien, más celdas colisionan. Es la sombra de un arreglo.
    const ayer = medida({ n: 46, poblacion: 18699, mejor: "contexto" });
    const hoy = medida({ n: 407, poblacion: 18699, mejor: "contexto" });
    const r = compararMedida(hoy, ayer);
    expect(r.direccion).toBe("cambia");

    const cambios = compararPasadas(
      pasada([medido("rejilla", [hoy])]),
      pasada([medido("rejilla", [ayer])]),
    );
    expect(hayQueAvisar(cambios)).toBe(false);
    expect(cambios[0]!.frase).toContain("se mueve");
  });

  it("mejorar mucho tampoco dispara la alarma", () => {
    const cambios = compararPasadas(
      pasada([medido("rejilla", [medida({ n: 91, poblacion: 3799 })])]),
      pasada([medido("rejilla", [medida({ n: 3760, poblacion: 3799 })])]),
    );
    expect(cambios[0]!.direccion).toBe("mejora");
    expect(hayQueAvisar(cambios)).toBe(false);
  });

  it("si el SUELO se mueve, la frase lo dice — aunque el porcentaje no cambie", () => {
    // 3.799 → 2.735 celdas de nado tras un arreglo del parser. Un porcentaje
    // quieto sobre otra población no es el mismo número.
    const cambios = compararPasadas(
      pasada([medido("a", [medida({ n: 100, poblacion: 2735 })])]),
      pasada([medido("a", [medida({ n: 139, poblacion: 3799 })])]),
    );
    expect(cambios[0]!.poblacionMovida).toBe(true);
    expect(cambios[0]!.frase).toContain("el suelo se ha movido");
    expect(cambios[0]!.frase).toContain("3799");
    expect(cambios[0]!.frase).toContain("2735");
  });

  it("una medida de contexto que no se mueve sigue saliendo «igual»", () => {
    const m = medida({ n: 407, poblacion: 18699, mejor: "contexto" });
    expect(compararMedida(m, m).direccion).toBe("igual");
  });
});

describe("el aviso da la cara por lo que importa", () => {
  it("solo empeorar o romperse hacen saltar el aviso", () => {
    const soloMejoras = compararPasadas(
      pasada([medido("a", [medida({ n: 1 })])]),
      pasada([medido("a", [medida({ n: 50 })])]),
    );
    expect(hayQueAvisar(soloMejoras)).toBe(false);
  });

  it("lo roto va antes que lo que empeora, y eso antes que lo demás", () => {
    const cambios = compararPasadas(
      pasada([
        medido("a", [medida({ clave: "igual", n: 10 })]),
        medido("b", [medida({ clave: "peor", n: 40 })]),
        rota("c", "reventó"),
      ]),
      pasada([
        medido("a", [medida({ clave: "igual", n: 10 })]),
        medido("b", [medida({ clave: "peor", n: 10 })]),
        medido("c", [medida({ n: 1 })]),
      ]),
    );
    const orden = porGravedad(cambios).map((c) => c.direccion);
    expect(orden[0]).toBe("rota");
    expect(orden[1]).toBe("empeora");
    expect(orden[2]).toBe("igual");
    expect(resumen(cambios)).toMatchObject({ rota: 1, empeora: 1, igual: 1 });
  });

  it("la frase lleva SIEMPRE la población, no solo el número", () => {
    const cambios = compararPasadas(
      pasada([medido("a", [medida({ n: 91, poblacion: 3799 })])]),
      pasada([medido("a", [medida({ n: 50, poblacion: 3799 })])]),
    );
    expect(cambios[0]!.frase).toContain("3799 casillas");
    expect(cambios[0]!.frase).toContain("EMPEORA");
  });

  it("una medida que desaparece de la pasada nueva no genera ruido", () => {
    // Correr `--solo` una comprobación no puede marcar las demás como rotas.
    const cambios = compararPasadas(
      pasada([medido("a", [medida({ n: 1 })])]),
      pasada([medido("a", [medida({ n: 1 })]), medido("b", [medida({ n: 2 })])]),
    );
    expect(cambios).toHaveLength(1);
    expect(cambios[0]!.claveComprobacion).toBe("a");
  });
});
