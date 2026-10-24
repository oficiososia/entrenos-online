import { describe, expect, it } from "vitest";

import { leerAlta, type AtletaDelRoster } from "./alta-en-bloque";
import {
  asignarFichero,
  candidatos,
  esRefDeLinea,
  opcionesDelDesplegable,
  refDeLinea,
  rellenarConLosZip,
} from "./asignar-ficheros";

// Nombres INVENTADOS.
const roster: AtletaDelRoster[] = [
  { id: "r1", nombre: "Lucía", apellidos: "Garrido Sanz", email: null },
  { id: "r2", nombre: "Mario", apellidos: "Ortiz", email: null },
  { id: "r3", nombre: "Mario", apellidos: "Ortiz Vega", email: null },
];
const ctx = { roster, grupos: [] };

describe("candidatos", () => {
  it("el roster entero y solo las líneas NUEVAS (ni las que ya existen ni las que tienen error)", () => {
    const lineas = leerAlta("Ana;Pérez\nMario;Ortiz\nBea;Soto;mal-email\nCarla;Gil", ctx);
    const c = candidatos(roster, lineas);
    expect(c.map((x) => x.ref)).toEqual(["r1", "r2", "r3", refDeLinea(lineas[0]), refDeLinea(lineas[3])]);
    expect(c.filter((x) => x.origen === "linea").every((x) => esRefDeLinea(x.ref))).toBe(true);
    expect(esRefDeLinea("r1")).toBe(false);
  });
});

describe("asignarFichero — la propuesta y la mano", () => {
  const lista = candidatos(roster, leerAlta("Ana;Pérez", ctx));

  it("un único candidato: se propone", () => {
    const a = asignarFichero(["Garrido", "Lucia"], { tipo: "propuesta" }, lista);
    expect(a).toMatchObject({ ref: "r1", como: "propuesta" });
    // El roster tiene un segundo apellido que el fichero de TP no trae: parcial, pero único.
    expect(a.emparejado?.coincidencia).toBe("parcial");
  });

  it("una línea nueva del paso 1 también se propone", () => {
    expect(asignarFichero(["Perez", "Ana"], { tipo: "propuesta" }, lista)).toMatchObject({
      ref: refDeLinea(leerAlta("Ana;Pérez", ctx)[0]),
      como: "propuesta",
    });
  });

  it("varios candidatos o ninguno: sin atleta, con el motivo; NUNCA se elige uno", () => {
    // «Mario Ortiz» es exacto con r2 pero «Mario Ortiz» sola también está contenida en r3: exacta gana.
    expect(asignarFichero(["Ortiz", "Mario"], { tipo: "propuesta" }, lista).ref).toBe("r2");
    const ambiguo = asignarFichero(["Ortiz"], { tipo: "propuesta" }, lista);
    expect(ambiguo.ref).toBeNull();
    expect(ambiguo.como).toBe("sin_atleta");
    const ninguno = asignarFichero(["Desconocido", "Zacarias"], { tipo: "propuesta" }, lista);
    expect(ninguno).toMatchObject({ ref: null, como: "sin_atleta" });
    expect(ninguno.emparejado?.motivo).toBe("ninguno");
  });

  it("un CSV suelto (sin palabras) o un ZIP sin nombre: no hay propuesta", () => {
    expect(asignarFichero(null, { tipo: "propuesta" }, lista)).toEqual({ ref: null, emparejado: null, como: "sin_atleta" });
    expect(asignarFichero([], { tipo: "propuesta" }, lista).emparejado).toBeNull();
  });

  it("lo que elige el entrenador manda sobre la propuesta, también si elige «ninguno»", () => {
    expect(asignarFichero(["Garrido", "Lucia"], { tipo: "mano", ref: "r2" }, lista)).toMatchObject({ ref: "r2", como: "mano" });
    expect(asignarFichero(["Garrido", "Lucia"], { tipo: "mano", ref: null }, lista)).toMatchObject({
      ref: null,
      como: "sin_atleta",
    });
  });

  it("una elección que apunta a una línea que ya no existe deja el fichero sin atleta: no se reasigna", () => {
    const [ana] = leerAlta("Ana;Pérez", ctx);
    const sinLineas = candidatos(roster, []);
    expect(asignarFichero(null, { tipo: "mano", ref: refDeLinea(ana) }, sinLineas)).toMatchObject({
      ref: null,
      como: "sin_atleta",
    });
  });

  it("si el entrenador cambia el nombre de esa línea, la elección a mano ya no vale: no pasa a la persona nueva", () => {
    const [ana] = leerAlta("Ana;Pérez", ctx);
    const [otra] = leerAlta("Ana;Peral", ctx); // misma línea 1, otra persona
    const eleccion = { tipo: "mano" as const, ref: refDeLinea(ana) };
    expect(asignarFichero(null, eleccion, candidatos(roster, [ana]))).toMatchObject({ como: "mano" });
    expect(asignarFichero(null, eleccion, candidatos(roster, [otra]))).toMatchObject({ ref: null, como: "sin_atleta" });
  });
});

describe("asignarFichero — un nombre libre (fichero renombrado)", () => {
  const lista = candidatos(roster, []);

  it("coincidencia exacta: se asigna sola", () => {
    expect(asignarFichero(["Lucia", "Garrido", "Sanz"], { tipo: "propuesta" }, lista, "libre")).toMatchObject({
      ref: "r1",
      como: "propuesta",
    });
  });

  it("parcial: se sugiere pero espera a que el entrenador la confirme", () => {
    const a = asignarFichero(["Garrido", "Lucia"], { tipo: "propuesta" }, lista, "libre");
    expect(a).toMatchObject({ ref: null, como: "sin_atleta" });
    expect(a.emparejado?.propuesto?.ref).toBe("r1");
    expect(opcionesDelDesplegable(a.emparejado, lista).sugeridos.map((c) => c.ref)).toEqual(["r1"]);
  });

  it("confirmada a mano, entra", () => {
    expect(asignarFichero(["Garrido", "Lucia"], { tipo: "mano", ref: "r1" }, lista, "libre")).toMatchObject({
      ref: "r1",
      como: "mano",
    });
  });
});

describe("opcionesDelDesplegable", () => {
  it("primero los que emparejar ve como posibles, luego el resto por orden alfabético", () => {
    const lista = candidatos(roster, leerAlta("Ana;Pérez", ctx));
    const { emparejado } = asignarFichero(["Ortiz"], { tipo: "propuesta" }, lista);
    const o = opcionesDelDesplegable(emparejado, lista);
    expect(o.sugeridos.map((c) => c.ref)).toEqual(expect.arrayContaining(["r2", "r3"]));
    expect(o.sugeridos).toHaveLength(2);
    expect(o.otros.map((c) => `${c.nombre} ${c.apellidos}`)).toEqual(["Ana Pérez", "Lucía Garrido Sanz"]);
  });

  it("sin propuesta posible, todos van en «otros»", () => {
    const lista = candidatos(roster, []);
    const o = opcionesDelDesplegable(null, lista);
    expect(o.sugeridos).toEqual([]);
    expect(o.otros).toHaveLength(3);
  });
});

describe("rellenarConLosZip", () => {
  const zips = [
    "WorkoutExport-Zubiri-Marta-2025-07-01-2026-07-01.zip",
    "WorkoutExport-Zubiri-Marta-2026-07-01-2026-10-01.zip",
    "WorkoutExport-Garrido-Lucia-2025-07-01-2026-07-01.zip",
    "workouts.csv",
  ];

  it("añade una línea por persona NUEVA, con «;», y no a quien ya está en el roster", () => {
    const r = rellenarConLosZip("", zips, ctx);
    expect(r.anadidas.map((l) => `${l.nombre} ${l.apellidos}`)).toEqual(["Marta Zubiri"]);
    expect(r.texto).toBe("Marta;Zubiri;;");
    expect(r.yaEstaban).toBe(1); // Lucía Garrido ya es del roster
  });

  it("pulsarlo dos veces no duplica; lo que el entrenador ya escribió se queda intacto", () => {
    const primero = rellenarConLosZip("Nombre;Apellidos;Email;Grupo\nBea;Soto;bea@ejemplo.test;Club\n", zips, ctx);
    expect(primero.texto).toBe("Nombre;Apellidos;Email;Grupo\nBea;Soto;bea@ejemplo.test;Club\nMarta;Zubiri;;");
    const segundo = rellenarConLosZip(primero.texto, zips, ctx);
    expect(segundo.anadidas).toEqual([]);
    expect(segundo.texto).toBe(primero.texto);
  });

  it("no añade a quien el entrenador ya escribió con otro orden o con tildes", () => {
    const r = rellenarConLosZip("Marta;Zubirí", ["WorkoutExport-Zubiri-Marta-2025-07-01-2026-07-01.zip"], ctx);
    expect(r.anadidas).toEqual([]);
  });

  it("si el nombre encaja con VARIOS atletas, tampoco se añade: ya hay alguien así", () => {
    const homonimos = {
      roster: [
        { id: "h1", nombre: "Pepe", apellidos: "Roca", email: null },
        { id: "h2", nombre: "Pepe", apellidos: "Roca", email: null },
      ],
      grupos: [],
    };
    const r = rellenarConLosZip("", ["WorkoutExport-Roca-Pepe-2025-07-01-2026-07-01.zip"], homonimos);
    expect(r.anadidas).toEqual([]);
  });

  it("las líneas añadidas se vuelven a leer como líneas válidas del paso 1", () => {
    const r = rellenarConLosZip("", zips, ctx);
    const [l] = leerAlta(r.texto, ctx);
    expect(l).toMatchObject({ estado: "nueva", nombre: "Marta", apellidos: "Zubiri", email: null, grupo: null });
  });
});

describe("numeroDeRefDeLinea — de la referencia de una línea nueva a su número de línea", () => {
  it("lee el número de `refDeLinea` y nada más", async () => {
    const { numeroDeRefDeLinea } = await import("./asignar-ficheros");
    const linea = leerAlta("Ana;Muestra\nBea;Soto", ctx)[1];
    expect(numeroDeRefDeLinea(refDeLinea(linea))).toBe(2);
    expect(numeroDeRefDeLinea("linea:12:ana muestra")).toBe(12);
    expect(numeroDeRefDeLinea("r1")).toBeNull();
    expect(numeroDeRefDeLinea("linea:x:ana")).toBeNull();
  });
});
