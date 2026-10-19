/**
 * El selector del hueco (deporte → zona → tipo) y lo que enseña al acabar:
 * la cascada sale de LO QUE EXISTE en su biblioteca, cada paso vacía los de
 * debajo, y la celda se enseña en N10 —su nivel de referencia— en SU orden,
 * con el peldaño #k de cada nivel (o nada) y «máquina» donde no lo escribió él.
 */

import { describe, expect, it } from "vitest";

import type { CeldaDerivable, PeldanoDeCelda } from "@/lib/library/derivar/celda";
import { coordenadaDeEntreno } from "@/lib/grupos/hueco";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import {
  SIN_SELECCION,
  bloqueDelHueco,
  celdaElegida,
  deporteConCatalogo,
  elegirEnElHueco,
  filasDelPeldano,
  menuDeLaBiblioteca,
  nivelesDeLaTabla,
  nivelesDelGrupo,
  peldanosDeReferencia,
  sugerenciasDeLaSeleccion,
  tiposDeLaZona,
  versionAPoner,
  zonasDelDeporte,
  textoInicialDelDia,
} from "./selector-del-hueco";

/* ------------------------------------------------------------------ menú -- */

const DISC = new Map([
  [1, "natacion"],
  [2, "ciclismo"],
  [3, "carrera"],
  [4, "gimnasio"],
]);
const OBJ = new Map([
  [10, { code: "desarrollo_activar", name: "Activar y recuperar" }],
  [11, { code: "desarrollo_habilidad", name: "Habilidad de mantener" }],
  [12, { code: "desarrollo_progresion", name: "Progresión a máximo volumen de zona" }],
  [13, { code: "desarrollo_generico", name: "Desarrollo" }],
  [14, { code: "mantenimiento", name: "Mantenimiento" }],
]);
const fila = (disciplineId: number, zoneCode: string, objectiveId: number) => ({ disciplineId, zoneCode, objectiveId });

const MENU = menuDeLaBiblioteca(
  [
    fila(1, "Z2", 13),
    fila(1, "Z2", 13), // repetida (otro peldaño de la misma celda)
    fila(1, "Z1", 12),
    fila(1, "Z2", 10),
    fila(3, "Z5", 14),
    fila(3, "Z1", 10),
    fila(4, "Z1", 10), // gimnasio: sin catálogo en el selector
    fila(1, "Z3", 99), // objetivo desconocido: fuera
  ],
  { disciplinaPorId: DISC, objetivoPorId: OBJ },
);

describe("el menú: solo lo que existe en su biblioteca", () => {
  it("las zonas dependen del deporte, de Z1 a Z8", () => {
    expect(zonasDelDeporte(MENU, "natacion").map((z) => z.zona)).toEqual(["Z1", "Z2"]);
    expect(zonasDelDeporte(MENU, "carrera").map((z) => z.zona)).toEqual(["Z1", "Z5"]);
    expect(zonasDelDeporte(MENU, "ciclismo")).toEqual([]);
    expect(zonasDelDeporte(MENU, "fuerza")).toEqual([]);
    expect(zonasDelDeporte(MENU, null)).toEqual([]);
  });

  it("los tipos dependen de la zona, con el nombre de su biblioteca y en el orden de su rejilla", () => {
    expect(tiposDeLaZona(MENU, "natacion", "Z2")).toEqual([
      { objetivo: "desarrollo_activar", nombre: "Activar y recuperar" },
      { objetivo: "desarrollo_generico", nombre: "Desarrollo" },
    ]);
    expect(tiposDeLaZona(MENU, "natacion", "Z1")).toEqual([
      { objetivo: "desarrollo_progresion", nombre: "Progresión a máximo volumen de zona" },
    ]);
    expect(tiposDeLaZona(MENU, "carrera", "Z2")).toEqual([]);
    expect(tiposDeLaZona(MENU, "natacion", null)).toEqual([]);
  });
});

/* ------------------------------------------------------------- cascada -- */

describe("la cascada: cambiar un paso vacía los de debajo; tocar el elegido lo quita", () => {
  it("elige deporte, zona y tipo en orden", () => {
    let s = elegirEnElHueco(SIN_SELECCION, "deporte", "natacion");
    s = elegirEnElHueco(s, "zona", "Z2");
    s = elegirEnElHueco(s, "objetivo", "desarrollo_generico");
    expect(s).toEqual({ deporte: "natacion", zona: "Z2", objetivo: "desarrollo_generico" });
    expect(celdaElegida(s)).toEqual({ disciplina: "natacion", zona: "Z2", objetivo: "desarrollo_generico" });
  });

  it("cambiar el deporte vacía zona y tipo; cambiar la zona vacía el tipo", () => {
    const completa = { deporte: "natacion" as const, zona: "Z2", objetivo: "desarrollo_generico" };
    expect(elegirEnElHueco(completa, "deporte", "carrera")).toEqual({ deporte: "carrera", zona: null, objetivo: null });
    expect(elegirEnElHueco(completa, "zona", "Z1")).toEqual({ deporte: "natacion", zona: "Z1", objetivo: null });
  });

  it("tocar otra vez el elegido lo quita, con lo de debajo", () => {
    const completa = { deporte: "natacion" as const, zona: "Z2", objetivo: "desarrollo_generico" };
    expect(elegirEnElHueco(completa, "objetivo", "desarrollo_generico")).toEqual({ ...completa, objetivo: null });
    expect(elegirEnElHueco(completa, "zona", "Z2")).toEqual({ deporte: "natacion", zona: null, objetivo: null });
    expect(elegirEnElHueco(completa, "deporte", "natacion")).toEqual(SIN_SELECCION);
  });

  it("un paso sin el de arriba no hace nada", () => {
    expect(elegirEnElHueco(SIN_SELECCION, "zona", "Z2")).toEqual(SIN_SELECCION);
    const soloDeporte = { deporte: "carrera" as const, zona: null, objetivo: null };
    expect(elegirEnElHueco(soloDeporte, "objetivo", "mantenimiento")).toEqual(soloDeporte);
  });

  it("la fuerza no tiene celda ni buscador", () => {
    const fuerza = elegirEnElHueco(SIN_SELECCION, "deporte", "fuerza");
    expect(celdaElegida({ ...fuerza, zona: "Z1", objetivo: "x" })).toBeNull();
    expect(deporteConCatalogo("fuerza")).toBe(false);
    expect(deporteConCatalogo(null)).toBe(true);
    expect(deporteConCatalogo("carrera")).toBe(true);
  });
});

describe("cada paso acota las sugerencias", () => {
  const grupos = [
    { disciplina: "natacion", nota: null, sugerencias: [{ clave: "a", zona: "Z2" }, { clave: "b", zona: "Z1" }] },
    { disciplina: "carrera", nota: null, sugerencias: [{ clave: "c", zona: "Z2" }] },
  ];
  it("sin deporte, todas como estaban", () => {
    expect(sugerenciasDeLaSeleccion(grupos, SIN_SELECCION)).toEqual(grupos);
  });
  it("con deporte, las suyas; con zona, las de esa zona", () => {
    const nat = sugerenciasDeLaSeleccion(grupos, { deporte: "natacion", zona: null, objetivo: null });
    expect(nat.map((g) => g.disciplina)).toEqual(["natacion"]);
    expect(nat[0]!.sugerencias.map((s) => s.clave)).toEqual(["a", "b"]);
    const z1 = sugerenciasDeLaSeleccion(grupos, { deporte: "natacion", zona: "Z1", objetivo: null });
    expect(z1[0]!.sugerencias.map((s) => s.clave)).toEqual(["b"]);
  });
});

/* --------------------------------------------- la celda: N10 y el #k -- */

const p = (workout_id: number, nivel: number, variation_index: number, texto: string, source: string | null = "coach_imported"): PeldanoDeCelda => ({
  workout_id,
  nivel,
  variation_index,
  texto,
  source,
});

const CELDA: CeldaDerivable = {
  disciplina: "natacion",
  zona: "Z2",
  objetivo: "desarrollo_generico",
  niveles: [],
  peldanos: [
    // N10, desordenados a propósito: manda SU orden (variation_index).
    p(103, 10, 3, "12x200/10\" Z2"),
    p(101, 10, 1, "10x200/10\" Z2"),
    p(102, 10, 2, "11x200/10\" Z2", "machine_generated"),
    // N8 sin el #3.
    p(81, 8, 1, "8x200/10\" Z2"),
    p(82, 8, 2, "9x200/10\" Z2"),
    // N5 completo.
    p(51, 5, 1, "6x200/15\" Z2"),
    p(52, 5, 2, "7x200/15\" Z2"),
    p(53, 5, 3, "8x200/15\" Z2", null),
  ],
};

describe("la celda elegida: sus peldaños en N10, en SU orden", () => {
  it("N10 por variation_index, no por como llegan", () => {
    expect(peldanosDeReferencia(CELDA).map((x) => x.workout_id)).toEqual([101, 102, 103]);
  });
  it("sin N10, nada", () => {
    expect(peldanosDeReferencia({ ...CELDA, peldanos: CELDA.peldanos.filter((x) => x.nivel !== 10) })).toEqual([]);
  });
});

describe("el peldaño #k en cada nivel", () => {
  it("grupo: los niveles que hay en él con sus nombres, de mayor a menor; quien no tiene nivel no sale", () => {
    const niveles = nivelesDelGrupo(
      [
        { nombre: "Miguel", niveles: { natacion: 8, carrera: 5 } },
        { nombre: "Javi", niveles: { natacion: 8 } },
        { nombre: "Ana", niveles: { natacion: 5 } },
        { nombre: "Luis", niveles: { carrera: 7 } },
      ],
      "natacion",
    );
    expect(niveles).toEqual([
      { nivel: 8, nombres: ["Javi", "Miguel"] },
      { nivel: 5, nombres: ["Ana"] },
    ]);
  });

  it("N10 de referencia arriba, cada nivel con su #k, y «—» (null) donde no hay #k", () => {
    const filas = filasDelPeldano(CELDA, 3, [
      { nivel: 8, nombres: ["Javi", "Miguel"] },
      { nivel: 5, nombres: ["Ana"] },
    ]);
    expect(filas.map((f) => [f.nivel, f.nombres, f.peldano?.workout_id ?? null, f.maquina])).toEqual([
      [10, [], 103, false],
      [8, ["Javi", "Miguel"], null, false],
      [5, ["Ana"], 53, true],
    ]);
  });

  it("si alguien está en N10, sus nombres van en la fila de referencia (sin repetirla)", () => {
    const filas = filasDelPeldano(CELDA, 2, [{ nivel: 10, nombres: ["Eva"] }]);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ nivel: 10, nombres: ["Eva"], maquina: true });
    expect(filas[0]!.peldano?.workout_id).toBe(102);
  });

  it("atleta: se pone la versión de SU nivel; sin #k en su nivel, o sin nivel, nada", () => {
    expect(versionAPoner(CELDA, 2, 8)?.workout_id).toBe(82);
    expect(versionAPoner(CELDA, 3, 8)).toBeNull();
    expect(versionAPoner(CELDA, 2, null)).toBeNull();
  });

  it("grupo: se pone la de N10, y el hueco guarda nivel_ref 10 y el peldaño k", () => {
    const n10 = versionAPoner(CELDA, 3, 10)!;
    expect(n10.workout_id).toBe(103);
    // Lo que `ponerHueco` guarda de ese entreno (`coordenadaParaHueco` → `coordenadaDeEntreno`).
    const fam = (workoutId: number, levelId: number, variationIndex: number) =>
      ({ workoutId, levelId, variationIndex, familyId: "fam-z2", blockId: levelId, disciplineId: 1, zoneId: 2, zoneCode: "Z2" }) as CatalogBlockRow;
    const index = [fam(101, 110, 1), fam(102, 110, 2), fam(103, 110, 3), fam(81, 108, 1), fam(82, 108, 2)];
    const niveles = { levelIdByN: new Map([[10, 110], [8, 108]]), nByLevelId: new Map([[110, 10], [108, 8]]) };
    expect(coordenadaDeEntreno(index, n10.workout_id, niveles)).toMatchObject({ nivel: 10, peldano: 3, familyId: "fam-z2" });
  });
});

describe("la tabla «nivel → texto» y el bloque del hueco (para «Pide un entreno»)", () => {
  it("N10 siempre, los pedidos de mayor a menor, sin repetir y con los nombres juntos", () => {
    expect(
      nivelesDeLaTabla([
        { nivel: 6, nombres: ["Ana"] },
        { nivel: 10, nombres: ["Luis"] },
        { nivel: 6, nombres: ["Eva"] },
      ]),
    ).toEqual([
      { nivel: 10, nombres: ["Luis"] },
      { nivel: 6, nombres: ["Ana", "Eva"] },
    ]);
    expect(nivelesDeLaTabla([])).toEqual([{ nivel: 10, nombres: [] }]);
  });

  it("3+1 de cuatro semanas; sin descarga si el bloque es todo carga; sin semana, nada", () => {
    expect(bloqueDelHueco({ weekInBlock: 1, loadWeeksInBlock: 3, weeksInBlock: 4 })).toEqual({ semana: 1, semanas: 4, patron: "3+1" });
    expect(bloqueDelHueco({ weekInBlock: 2, loadWeeksInBlock: 3, weeksInBlock: 8 })).toEqual({ semana: 2, semanas: 8, patron: "3+1" });
    expect(bloqueDelHueco({ weekInBlock: 3, loadWeeksInBlock: 3, weeksInBlock: 3 })).toEqual({ semana: 3, semanas: 3, patron: "sin" });
    expect(bloqueDelHueco({ weekInBlock: 1, loadWeeksInBlock: 7, weeksInBlock: 8 })?.patron).toBeNull();
    expect(bloqueDelHueco(null)).toBeNull();
  });
});

describe("textoInicialDelDia", () => {
  const pedidos = [
    { disciplina: "natacion", texto: "natación continuo Z2 1h30" },
    { disciplina: "carrera", texto: "carrera Z2 45'" },
  ];
  it("sin deporte, la primera del día; con deporte, la suya; sin nada, en blanco", () => {
    expect(textoInicialDelDia(pedidos, null)).toBe("natación continuo Z2 1h30");
    expect(textoInicialDelDia(pedidos, "carrera")).toBe("carrera Z2 45'");
    expect(textoInicialDelDia(pedidos, "ciclismo")).toBe("");
    expect(textoInicialDelDia(pedidos, "fuerza")).toBe("");
    expect(textoInicialDelDia([], null)).toBe("");
    expect(textoInicialDelDia(null, null)).toBe("");
  });
});
