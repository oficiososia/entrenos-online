import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { marcoEditadoSchema } from "@/lib/workouts/marco-editado";
import {
  MARCO_VACIO,
  cantidadEnTexto,
  filaDeLinea,
  leerCantidadDelMarco,
  sesionEnteraConMarco,
  leerPrincipal,
  lineaDeFila,
  marcoAGuardar,
  marcoDeLoGuardado,
  medidaDeLinea,
  principalConMarco,
  principalConRecuperacion,
  proponerMarco,
  totalConMarco,
  totalConMarcoGuardado,
} from "./marco-del-entreno";

const min = (m: number) => m * 60;

describe("leerPrincipal", () => {
  it("«4x22' faciles» mide 1h28 y tiene 4 recuperaciones por poner", () => {
    const p = leerPrincipal("4x22' faciles", "ciclismo");
    expect(p.cantidad).toBe(min(88));
    expect(p.huecos).toBe(4);
    expect(p.zonaDeLasSeries).toBeNull();
  });

  it("una serie con su recuperación escrita no pide ninguna", () => {
    expect(leerPrincipal("3x10' Z3 r=3' Z1", "carrera").huecos).toBe(0);
  });

  it("en el agua mide metros; la salida ya es su recuperación", () => {
    expect(leerPrincipal("10x100 Z5 c/1'40\"", "natacion")).toMatchObject({ cantidad: 1000, huecos: 0 });
    expect(leerPrincipal("8x100 Z5", "natacion")).toMatchObject({ cantidad: 800, huecos: 8, zonaDeLasSeries: "Z5" });
  });

  it("fuera del agua, lo que va en metros no se mide en tiempo (sin ritmo no se inventa)", () => {
    expect(leerPrincipal("6x1000 Z4", "carrera").cantidad).toBeNull();
  });

  it("lo que no se lee entero no se mide", () => {
    expect(leerPrincipal("Rodaje 40' Z1-Z2 + 6 rectas", "carrera").cantidad).toBeNull();
  });
});

describe("proponerMarco", () => {
  it("el rodillo «4x22' faciles» con 1:40: calentamiento y vuelta que cuadran, sin recuperación inventada en Z1-Z2", () => {
    const m = proponerMarco({ disciplina: "ciclismo", texto: "4x22' faciles", planificado: min(100) });
    expect(m).not.toBeNull();
    expect(m!.recuperacion).toBeNull();
    expect(m!.antes).toEqual([{ papel: "calentamiento", cantidad: min(5), zona: "progresivo" }]);
    expect(m!.despues).toEqual([{ papel: "vuelta", cantidad: min(7), zona: "Z1" }]);
    expect(totalConMarco(leerPrincipal("4x22' faciles", "ciclismo"), m)).toBe(min(100));
  });

  it("sin nada que falte (o menos de un grano) no propone nada", () => {
    expect(proponerMarco({ disciplina: "ciclismo", texto: "4x22' faciles", planificado: min(90) })).toBeNull();
    expect(proponerMarco({ disciplina: "ciclismo", texto: "4x22' faciles", planificado: null })).toBeNull();
    expect(proponerMarco({ disciplina: "carrera", texto: "Rodaje 40' Z1-Z2 + 6 rectas", planificado: min(45) })).toBeNull();
  });

  it("bici Z4 sin recuperación escrita: la despeja y la acota a SUS extremos (ciclismo·Z4: 1′-2′)", () => {
    const m = proponerMarco({ disciplina: "ciclismo", texto: "6x4' Z4", planificado: min(75) });
    expect(m!.recuperacion).toEqual({ cantidad: 120, zona: "Z1" });
    const total = totalConMarco(leerPrincipal("6x4' Z4", "ciclismo"), m);
    expect(total).toBe(min(75));
    // Calentamiento de su doctrina en Z4 (20′ en N10) más su parte del resto.
    expect(m!.antes[0]!.cantidad).toBeGreaterThanOrEqual(min(20));
    expect(m!.antes[0]!.cantidad % 300).toBe(0);
  });

  it("si el marco de su doctrina no cabe, se encoge y la suma sigue cuadrando", () => {
    const m = proponerMarco({ disciplina: "carrera", texto: "3x10' Z3 r=3' Z1", planificado: min(60) });
    const total = totalConMarco(leerPrincipal("3x10' Z3 r=3' Z1", "carrera"), m);
    expect(total).toBe(min(60));
    expect(m!.antes[0]!.cantidad % 300).toBe(0);
  });

  it("con su calentamiento y su vuelta escritos, lo que falta son las recuperaciones de la serie sin ellas (la resta de sus dos datos)", () => {
    const t = `16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`;
    const m = proponerMarco({ disciplina: "carrera", texto: t, planificado: 3000 });
    expect(m).toEqual({ unidad: "s", antes: [], recuperacion: { cantidad: 70, zona: "Z1" }, despues: [] });
    expect(principalConRecuperacion(t, "r=1′10″ Z1", "carrera")).toBe(`16'Z1 4x40" PROG r=1′10″ Z1 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`);
  });

  it("el nado: calentamiento en metros y la recuperación de SU lista {50, 100, 200}", () => {
    const m = proponerMarco({ disciplina: "natacion", texto: "8x100 Z5", planificado: 2500 });
    expect(m!.unidad).toBe("m");
    expect([50, 100, 200]).toContain(m!.recuperacion!.cantidad);
    expect(totalConMarco(leerPrincipal("8x100 Z5", "natacion"), m)).toBe(2500);
  });

  it("nado con la salida escrita: sin recuperación, solo lo que falta", () => {
    const m = proponerMarco({ disciplina: "natacion", texto: "10x100 Z5 c/1'40\"", planificado: 2500 });
    expect(m!.recuperacion).toBeNull();
    expect(totalConMarco(leerPrincipal("10x100 Z5 c/1'40\"", "natacion"), m)).toBe(2500);
  });
});

describe("lo que se guarda", () => {
  it("las filas se escriben en su notación y el lector las vuelve a leer", () => {
    expect(lineaDeFila({ cantidad: min(10), zona: "progresivo" }, "s")).toBe("10′ progresivo Z1 a Z2");
    expect(lineaDeFila({ cantidad: min(7), zona: "Z1" }, "s")).toBe("7′ Z1");
    for (const l of ["10′ progresivo Z1 a Z2", "7′ Z1", "1′30″ Z2"]) {
      expect(parseWorkoutDescription(l, "ciclismo").status).toBe("parsed");
    }
    expect(filaDeLinea("10′ progresivo Z1 a Z2", "ciclismo", "calentamiento")).toEqual({ papel: "calentamiento", cantidad: 600, zona: "progresivo" });
    expect(filaDeLinea("400 progresivo Z1 a Z2", "natacion", "calentamiento")).toEqual({ papel: "calentamiento", cantidad: 400, zona: "progresivo" });
  });

  it("ida y vuelta: filas → marco_editado → filas", () => {
    const m = proponerMarco({ disciplina: "ciclismo", texto: "6x4' Z4", planificado: min(75) })!;
    const g = marcoAGuardar(m);
    expect(marcoEditadoSchema.safeParse(g).success).toBe(true);
    expect(g.recuperacion).toBe("r=2′ Z1");
    expect(marcoDeLoGuardado(g, "ciclismo")).toEqual(m);
    expect(totalConMarcoGuardado("6x4' Z4", g, "ciclismo")).toBe(min(75));
  });

  it("las líneas de «Pide un entreno» con banda («28’ Z1-Z2») se miden y se editan como su progresivo", () => {
    expect(medidaDeLinea("28’ Z1-Z2", "ciclismo")).toEqual({ cantidad: min(28), zonas: ["Z1", "Z2"] });
    expect(filaDeLinea("28’ Z1-Z2", "ciclismo", "vuelta")).toEqual({ papel: "vuelta", cantidad: min(28), zona: "progresivo" });
  });

  it("una línea que no es una pieza sola se respeta tal cual", () => {
    const g = { antes: ["1000 Z1 + 4x100 25 TEC PUÑOS-75 Z1"], despues: [] };
    const m = marcoDeLoGuardado(g, "natacion");
    expect(m.antes).toEqual([]);
    expect(m.otrasAntes).toEqual(g.antes);
    expect(marcoAGuardar(m).antes).toEqual(g.antes);
  });

  it("el marco vacío es «sin marco»: la principal sola", () => {
    expect(totalConMarcoGuardado("4x22' faciles", MARCO_VACIO, "ciclismo")).toBe(min(88));
  });
});

describe("lo que se teclea y la ficha", () => {
  it("minutos, m:ss o metros; lo que no vale, false", () => {
    expect(leerCantidadDelMarco("10", "s")).toBe(600);
    expect(leerCantidadDelMarco("1:30", "s")).toBe(90);
    expect(leerCantidadDelMarco("1'30", "s")).toBe(90);
    expect(leerCantidadDelMarco("2,5", "s")).toBe(150);
    expect(leerCantidadDelMarco("400", "m")).toBe(400);
    expect(leerCantidadDelMarco("", "s")).toBeNull();
    expect(leerCantidadDelMarco("diez", "s")).toBe(false);
    expect(leerCantidadDelMarco("1:75", "s")).toBe(false);
    expect(cantidadEnTexto(90, "s")).toBe("1:30");
    expect(cantidadEnTexto(600, "s")).toBe("10");
  });

  it("la sesión entera: la cabecera del Libre, su antes, la principal (con su recuperación) y su después", () => {
    const marco = { antes: ["30’ Z1-Z2", "20’ progresivo"], despues: ["30’ Z1-Z2", "10’ Z1"] };
    expect(sesionEnteraConMarco("2x6' PZ4 r=4' PZ1", marco, "ciclismo").split("\n")).toEqual([
      "30’ Z1-Z2",
      "20’ progresivo",
      "2x6' PZ4 r=4' PZ1",
      "30’ Z1-Z2",
      "10’ Z1",
    ]);
    expect(sesionEnteraConMarco("Ciclismo · Rodillo\n4x22' faciles", { antes: ["5′ Z1"], despues: [], recuperacion: "r=1′ Z1" }, "ciclismo")).toBe(
      "Ciclismo · Rodillo\n5′ Z1\n4x22' faciles r=1′ Z1",
    );
  });
});

describe("principalConRecuperacion", () => {
  it("escribe la recuperación detrás de la serie que no la tiene", () => {
    expect(principalConRecuperacion("4x22' faciles", "r=4′ Z1", "ciclismo")).toBe("4x22' faciles r=4′ Z1");
    const p = leerPrincipal("4x22' faciles r=4′ Z1", "ciclismo");
    expect(p.cantidad).toBe(min(104));
  });

  it("en cada serie sin recuperación, y no en la que ya la tiene", () => {
    const t = principalConRecuperacion("3x10' Z3\n4x5' Z4 r=2' Z1", "r=3′ Z1", "carrera");
    expect(t).toBe("3x10' Z3 r=3′ Z1\n4x5' Z4 r=2' Z1");
  });

  it("en el agua, en metros", () => {
    expect(principalConMarco("8x100 Z5", { recuperacion: "r=100 Z1" }, "natacion")).toBe("8x100 Z5 r=100 Z1");
    expect(leerPrincipal("8x100 Z5 r=100 Z1", "natacion").cantidad).toBe(1600);
  });

  it("sin recuperación, o si el lector no lo leería, la principal tal cual", () => {
    expect(principalConMarco("4x22' faciles", null, "ciclismo")).toBe("4x22' faciles");
    expect(principalConRecuperacion("2x(4x5' Z4)", "r=2′ Z1", "ciclismo")).toBe("2x(4x5' Z4)");
  });
});
