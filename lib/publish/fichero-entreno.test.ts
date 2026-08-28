import { describe, expect, it } from "vitest";

import { ficheroDeEntreno, SEPARADOR } from "@/lib/publish/fichero-entreno";
import { unificarEntreno } from "@/lib/publish/entreno-unificado";
import type { Step } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Material REAL suyo                                                         */
/* -------------------------------------------------------------------------- */

/** Su celda de carrera Z6 (`workouts` #1364). Lleva `"` y el ’ U+2019. */
const CELDA_CARRERA = "3x(2x30\"Z6 r=45\")R=3’Z1";
/** Su calentamiento de bici/carrera (`session_segments` real). */
const CALENTAMIENTO = "10' Z1 · 3' Z2 · 2' Z3";
/** Su vuelta a la calma. */
const VUELTA = "10' Z1";
/** Su celda de nado Z7 (`workouts` #5). */
const CELDA_NADO = "2x(3x50 c/2’ ) R’;3’ o 200Z1";

const PASO_Z1: Step = { type: "interval", duration_s: 600, target: { zone: "Z1" } };
const PASO_Z4: Step = { type: "interval", duration_s: 480, target: { zone: "Z4" } };
/** Una serie de nado: por DISTANCIA, que es lo que el `.zwo` no sabe medir. */
const PASO_NADO: Step = { type: "interval", distance_m: 50, target: { zone: "Z7" }, send_off_s: 120 };

/**
 * Lee un `.zwo` con el parser XML DE VERDAD del entorno de test (jsdom).
 * LANZA si el XML no está bien formado — eso es parte de lo que se prueba: un
 * fichero que no parsea no lo importa nadie.
 */
function leerZwo(xml: string): { name: string; description: string; sportType: string; bloques: Element[] } {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const error = doc.querySelector("parsererror");
  if (error) throw new Error(`XML mal formado: ${error.textContent}`);
  const texto = (tag: string) => doc.querySelector(tag)?.textContent ?? "";
  return {
    name: texto("name"),
    description: texto("description"),
    sportType: texto("sportType"),
    bloques: Array.from(doc.querySelector("workout")?.children ?? []),
  };
}

/* -------------------------------------------------------------------------- */

describe("ficheroDeEntreno — bici y carrera salen en .zwo", () => {
  const entreno = unificarEntreno({
    piezas: [
      { parte: "warmup", notacion: CALENTAMIENTO, structure: { version: 1, steps: [PASO_Z1] } },
      { parte: "main", notacion: CELDA_CARRERA, structure: { version: 1, steps: [PASO_Z4] } },
      { parte: "cooldown", notacion: VUELTA, structure: { version: 1, steps: [PASO_Z1] } },
    ],
  });

  it("produce un `.zwo` que es XML BIEN FORMADO", () => {
    const f = ficheroDeEntreno({
      titulo: "Carrera · Z6",
      descripcion: entreno.descripcion,
      discipline: "carrera",
      pasos: entreno.pasos,
    })!;
    expect(f.formato).toBe("zwo");
    expect(f.nombre.endsWith(".zwo")).toBe(true);
    // Si no parsea, `leerZwo` lanza y el test cae aquí.
    expect(leerZwo(f.contenido).sportType).toBe("run");
  });

  it("SU NOTACIÓN sale intacta al leer el XML: ni una comilla ni un apóstrofo cambiados", () => {
    // En el fichero van escapadas (`&quot;`, `&apos;`) porque lo exige XML; lo
    // que tiene que ser idéntico es lo que TrainingPeaks LEE al importarlo.
    const f = ficheroDeEntreno({
      titulo: "Carrera · Z6",
      descripcion: entreno.descripcion,
      discipline: "carrera",
      pasos: entreno.pasos,
    })!;
    expect(leerZwo(f.contenido).description).toBe(entreno.descripcion);
    for (const suyo of [CALENTAMIENTO, CELDA_CARRERA, VUELTA]) {
      expect(leerZwo(f.contenido).description).toContain(suyo);
    }
  });

  it("las TRES partes van en UN solo `<workout>`, en orden", () => {
    const f = ficheroDeEntreno({
      titulo: "Carrera · Z6",
      descripcion: entreno.descripcion,
      discipline: "carrera",
      pasos: entreno.pasos,
    })!;
    const { bloques } = leerZwo(f.contenido);
    expect(bloques).toHaveLength(3);
    // El primero es el calentamiento (Z1) y el último la vuelta (Z1); en medio,
    // la serie (Z4). Sin unificar, aquí solo habría un bloque.
    expect(bloques[0]!.getAttribute("Power")).toBe(bloques[2]!.getAttribute("Power"));
    expect(Number(bloques[1]!.getAttribute("Power"))).toBeGreaterThan(
      Number(bloques[0]!.getAttribute("Power")),
    );
  });

  it("NO le apila debajo una versión re-escrita de sus series", () => {
    // Antes se añadía «— Pasos sin estructura en TrainingPeaks —» con los laps
    // re-formateados. Con su notación entera delante, eso era decirlo dos veces
    // y la segunda con nuestras palabras.
    const f = ficheroDeEntreno({
      titulo: "Carrera · Z6",
      descripcion: entreno.descripcion,
      discipline: "carrera",
      pasos: entreno.pasos,
    })!;
    expect(f.contenido).not.toContain("Pasos sin estructura");
  });
});

describe("ficheroDeEntreno — el nado NO se queda fuera", () => {
  const entreno = unificarEntreno({
    piezas: [{ parte: "main", notacion: CELDA_NADO, structure: { version: 1, steps: [PASO_NADO] } }],
  });
  const f = ficheroDeEntreno({
    titulo: "Natación · Z7",
    descripcion: entreno.descripcion,
    discipline: "natacion",
    pasos: entreno.pasos,
  })!;

  it("sale en la forma de intervals.icu, no en un `.zwo` que nadie sabe leer", () => {
    // Zwift no tiene modo natación y su formato solo documenta bike/run: un
    // `.zwo` de nado sería una apuesta, no una entrega.
    expect(f.formato).toBe("icu");
    expect(f.nombre.endsWith(".txt")).toBe(true);
    expect(f.motivoSinZwo).toBe("swim");
  });

  it("lleva SU notación Y los bloques medidos por distancia", () => {
    expect(f.contenido).toContain(CELDA_NADO);
    // `mtr` y no `m`: en su sintaxis `m` son MINUTOS.
    expect(f.contenido).toContain("50 mtr");
    expect(f.pasosMedidos).toBe(1);
  });
});

describe("ficheroDeEntreno — el separador que salva el 85% de su catálogo", () => {
  // Medido sobre sus 3.648 textos: 3.116 acaban en una línea que intervals.icu
  // podría leer como cabecera de repetición (`2x(3x50…`). Si esa línea quedara
  // pegada al primer paso, se llevaría la serie por delante.
  const entreno = unificarEntreno({
    piezas: [{ parte: "main", notacion: CELDA_NADO, structure: { version: 1, steps: [PASO_NADO] } }],
  });
  const f = ficheroDeEntreno({
    titulo: "Natación · Z7",
    descripcion: entreno.descripcion,
    discipline: "natacion",
    pasos: entreno.pasos,
  })!;
  const lineas = f.contenido.split("\n");

  it("mete SIEMPRE el separador entre su texto y los bloques", () => {
    expect(f.contenido).toContain(SEPARADOR);
    expect(lineas.indexOf(SEPARADOR)).toBeGreaterThan(lineas.indexOf(CELDA_NADO));
  });

  it("su última línea de notación ya NO es la anterior al primer paso", () => {
    const primerPaso = lineas.findIndex((l) => l.startsWith("- "));
    const separador = lineas.indexOf(SEPARADOR);
    expect(primerPaso).toBeGreaterThan(separador);
    // Entre su notación y el primer paso hay al menos el separador.
    const enMedio = lineas.slice(lineas.indexOf(CELDA_NADO) + 1, primerPaso);
    expect(enMedio).toContain(SEPARADOR);
  });

  it("el separador no se puede leer ni como paso ni como repetición", () => {
    // Es un encabezado markdown: su guía documenta que los ignora al parsear.
    expect(SEPARADOR.startsWith("-")).toBe(false);
    expect(/^\s*\d+\s*[xX]/.test(SEPARADOR)).toBe(false);
  });
});

describe("ficheroDeEntreno — lo que el `.zwo` no puede, lo puede la otra forma", () => {
  it("una serie de carrera POR DISTANCIA cae a intervals.icu, que sí la mide", () => {
    // `.zwo` solo sabe medir tiempo. Antes esto salía con la gráfica vacía.
    const suyo = "6x1000 Z4 r=1'30\"";
    const pasoDistancia: Step = { type: "interval", distance_m: 1000, target: { zone: "Z4" } };
    const f = ficheroDeEntreno({
      titulo: "Carrera · series",
      descripcion: suyo,
      discipline: "carrera",
      pasos: [pasoDistancia],
    })!;
    expect(f.formato).toBe("icu");
    expect(f.motivoSinZwo).toBe("no-structurable-steps");
    expect(f.contenido).toContain(suyo);
    expect(f.contenido).toContain("1000 mtr");
  });

  it("sin nada medible sale igual, con su texto y sin gráfica inventada", () => {
    const suyo = "1000 variando entre pies y tecnica nado Z1.";
    const f = ficheroDeEntreno({
      titulo: "Natación · Z1",
      descripcion: suyo,
      discipline: "natacion",
      pasos: [],
    })!;
    expect(f.formato).toBe("texto");
    expect(f.contenido).toContain(suyo);
    expect(f.contenido).not.toContain(SEPARADOR);
    expect(f.pasosMedidos).toBe(0);
  });

  it("sin notación NI pasos no se emite fichero: uno vacío es peor que ninguno", () => {
    expect(
      ficheroDeEntreno({ titulo: "x", descripcion: "  ", discipline: "ciclismo", pasos: [] }),
    ).toBeNull();
  });
});
