import { describe, expect, it } from "vitest";

import {
  estanteDe,
  etiquetaDeRol,
  lecturasDelEstante,
  llevaActivacion,
  llevaTecnica,
  medidaDePieza,
  nombreDeLaPieza,
  pasaElFiltro,
  repartirEnEstantes,
  type PiezaDelEstante,
  type SerieDePieza,
} from "@/lib/library/estantes-de-calentamiento";

/* -------------------------------------------------------------------------- */
/* Constructores de prueba                                                     */
/* -------------------------------------------------------------------------- */

function serie(p: Partial<SerieDePieza> = {}): SerieDePieza {
  return { texto: "8x50/10\" Z1", metros: 400, segundos: null, rol: null, ...p };
}

function pieza(p: Partial<PiezaDelEstante> = {}): PiezaDelEstante {
  const series = p.series ?? [serie()];
  return {
    id: "id-1",
    nombreGuardado: "Un nombre suyo de verdad",
    tipo: "warmup",
    discCode: "natacion",
    discNombre: "Natación",
    pieceKind: "warmup",
    series,
    metros: series.reduce((a, s) => a + (s.metros ?? 0), 0) || null,
    segundos: series.reduce((a, s) => a + (s.segundos ?? 0), 0) || null,
    duracionEstimadaS: null,
    bloquesQueLaUsan: 0,
    esDelSistema: true,
    ...p,
  };
}

/* ========================================================================== */
/* EL NOMBRE                                                                  */
/* ========================================================================== */

describe("nombreDeLaPieza · el nombre solo se pinta si lo escribió él", () => {
  it("descarta el nombre que repite, literal, el texto de su propia serie", () => {
    // Es la plantilla del script que sembró el catálogo:
    // `Calentamiento natacion · 1200 m en 2 series · <primera serie>`.
    const p = pieza({
      nombreGuardado: 'Nadar suave · 8x50/10" Z1 · y a por ello',
      series: [serie({ texto: '8x50/10" Z1' })],
    });
    const r = nombreDeLaPieza(p.nombreGuardado, p.series);
    expect(r.esSuyo).toBe(false);
    expect(r.texto).toBeNull();
    expect(r.motivo).toBe("repite_su_contenido");
  });

  it("descarta el prefijo de rol y disciplina, que es la coordenada de esta familia", () => {
    const r = nombreDeLaPieza("Activación carrera · progresivos", [
      serie({ texto: "6x40\" progresivos" }),
    ]);
    expect(r.esSuyo).toBe(false);
    expect(r.motivo).toBe("prefijo_de_rol");
  });

  it("descarta «natacion» sin tilde igual que con ella: son 82 del catálogo", () => {
    expect(nombreDeLaPieza("Calentamiento natacion · algo", []).esSuyo).toBe(false);
    expect(nombreDeLaPieza("Calentamiento natación · algo", []).esSuyo).toBe(false);
  });

  it("compara ignorando comillas tipográficas y aspas: es tipografía, no contenido", () => {
    const r = nombreDeLaPieza('Serie 8×50/10” Z1 repetida', [
      serie({ texto: '8x50/10" Z1 repetida' }),
    ]);
    expect(r.esSuyo).toBe(false);
    expect(r.motivo).toBe("repite_su_contenido");
  });

  it("conserva un nombre que él sí escribió", () => {
    const r = nombreDeLaPieza("El de los martes con palas", [
      serie({ texto: '8x50/10" Z1' }),
    ]);
    expect(r.esSuyo).toBe(true);
    expect(r.texto).toBe("El de los martes con palas");
  });

  it("no pinta nada cuando no hay nombre guardado", () => {
    expect(nombreDeLaPieza(null, []).texto).toBeNull();
    expect(nombreDeLaPieza("   ", []).esSuyo).toBe(false);
  });

  it("no descarta por un fragmento cortísimo: `25` dentro del nombre no es repetir la serie", () => {
    const r = nombreDeLaPieza("El de 25 metros", [serie({ texto: "25" })]);
    expect(r.esSuyo).toBe(true);
  });
});

/* ========================================================================== */
/* LA MEDIDA                                                                  */
/* ========================================================================== */

describe("medidaDePieza · sin medida se dice la consecuencia, no el estado interno", () => {
  it("una pieza sin metros, sin segundos y sin estimada no llega al reloj", () => {
    const r = medidaDePieza({ metros: null, segundos: null, duracionEstimadaS: null });
    expect(r.hayMedida).toBe(false);
    expect(r.consecuencia).toContain("No llega al reloj");
  });

  it("mira también los SEGUNDOS de las series, que la tarjeta vieja no miraba", () => {
    const r = medidaDePieza({ metros: null, segundos: 900, duracionEstimadaS: null });
    expect(r.hayMedida).toBe(true);
    expect(r.segundos).toBe(900);
  });

  it("acepta la duración estimada de la sesión cuando no hay nada en las series", () => {
    const r = medidaDePieza({ metros: null, segundos: null, duracionEstimadaS: 720 });
    expect(r.hayMedida).toBe(true);
    expect(r.segundos).toBe(720);
  });

  it("un cero NO es una medida: sería un número que no se sostiene", () => {
    const r = medidaDePieza({ metros: 0, segundos: 0, duracionEstimadaS: 0 });
    expect(r.hayMedida).toBe(false);
  });

  it("prefiere los segundos de la serie a la estimada de la sesión", () => {
    const r = medidaDePieza({ metros: null, segundos: 300, duracionEstimadaS: 999 });
    expect(r.segundos).toBe(300);
  });
});

/* ========================================================================== */
/* LOS DOS ESTANTES                                                           */
/* ========================================================================== */

describe("repartirEnEstantes · separa sin borrar ni fusionar", () => {
  it("un entero tiene varias series; una suelta, una", () => {
    expect(estanteDe({ series: [1, 2] })).toBe("entero");
    expect(estanteDe({ series: [1] })).toBe("suelta");
    expect(estanteDe({ series: [] })).toBe("suelta");
  });

  it("las dos listas juntas suman exactamente lo que entró", () => {
    const piezas = [
      pieza({ id: "a", series: [serie(), serie()] }),
      pieza({ id: "b", series: [serie()] }),
      pieza({ id: "c", series: [] }),
    ];
    const r = repartirEnEstantes(piezas);
    expect(r.enteros).toHaveLength(1);
    expect(r.sueltas).toHaveLength(2);
    expect(r.enteros.length + r.sueltas.length).toBe(piezas.length);
  });

  it("marca la suelta cuyo texto ya vive dentro de un entero, y dice en cuál", () => {
    const dentro = pieza({
      id: "entero",
      series: [serie({ texto: "400 Z1 suave" }), serie({ texto: '8x50/10" Z1' })],
    });
    const suelta = pieza({ id: "suelta", series: [serie({ texto: "400 Z1 suave" })] });
    const r = repartirEnEstantes([dentro, suelta]);
    expect(r.yaVivenDentro.has("suelta")).toBe(true);
    expect(r.dondeVive.get("suelta")).toEqual(["entero"]);
  });

  it("NO la esconde: la suelta marcada sigue en su estante", () => {
    const dentro = pieza({ id: "e", series: [serie({ texto: "400 Z1" }), serie()] });
    const suelta = pieza({ id: "s", series: [serie({ texto: "400 Z1" })] });
    const r = repartirEnEstantes([dentro, suelta]);
    expect(r.sueltas.map((p) => p.id)).toContain("s");
  });

  it("una suelta que no está en ningún entero no se marca", () => {
    const dentro = pieza({ id: "e", series: [serie({ texto: "400 Z1" }), serie()] });
    const suelta = pieza({ id: "s", series: [serie({ texto: "otra cosa muy distinta" })] });
    const r = repartirEnEstantes([dentro, suelta]);
    expect(r.yaVivenDentro.size).toBe(0);
  });
});

/* ========================================================================== */
/* LAS CUATRO LECTURAS                                                        */
/* ========================================================================== */

describe("lecturasDelEstante · los cuatro números salen de lo que hay delante", () => {
  const piezas = [
    pieza({ id: "1", series: [serie(), serie()], bloquesQueLaUsan: 2 }),
    pieza({ id: "2", series: [serie()], bloquesQueLaUsan: 0 }),
    pieza({
      id: "3",
      series: [serie({ metros: null })],
      metros: null,
      segundos: null,
      bloquesQueLaUsan: 0,
    }),
  ];
  const lecturas = lecturasDelEstante(piezas, repartirEnEstantes(piezas));
  const por = (c: string) => lecturas.find((l) => l.clave === c)!;

  it("cuenta enteros y sueltas por su número de series", () => {
    expect(por("enteros").n).toBe(1);
    expect(por("sueltas").n).toBe(2);
  });

  it("cuenta las que no apunta ningún bloque", () => {
    expect(por("sin_colgar").n).toBe(2);
    expect(por("sin_colgar").esProblema).toBe(true);
  });

  it("cuenta las que no llegan al reloj y lo rotula por su consecuencia", () => {
    expect(por("sin_medida").n).toBe(1);
    expect(por("sin_medida").titulo).toBe("no llegan al reloj");
  });

  it("cuando no hay problema, la frase lo dice y deja de ser problema", () => {
    const todasBien = [pieza({ id: "x", bloquesQueLaUsan: 1 })];
    const l = lecturasDelEstante(todasBien, repartirEnEstantes(todasBien));
    expect(l.find((x) => x.clave === "sin_colgar")!.esProblema).toBe(false);
    expect(l.find((x) => x.clave === "sin_medida")!.esProblema).toBe(false);
  });
});

/* ========================================================================== */
/* BUSCAR SIN NOMBRES                                                         */
/* ========================================================================== */

describe("pasaElFiltro · se busca por la notación, la forma y el tamaño", () => {
  const conTecnica = pieza({
    id: "t",
    series: [serie({ rol: "drill", texto: "4x100 técnica recobro" }), serie()],
  });
  const conActivacion = pieza({
    id: "a",
    series: [serie(), serie({ rol: "preset", texto: "4x50 PROG 1-4" })],
  });
  const pelada = pieza({ id: "p", series: [serie({ texto: "1000 VR" })] });

  it("el texto libre busca dentro de la NOTACIÓN, no solo del nombre", () => {
    expect(pasaElFiltro(pelada, { texto: "1000 VR" })).toBe(true);
    expect(pasaElFiltro(pelada, { texto: "recobro" })).toBe(false);
  });

  it("distingue la técnica por el rol declarado de la serie", () => {
    expect(llevaTecnica(conTecnica)).toBe(true);
    expect(llevaTecnica(pelada)).toBe(false);
    expect(pasaElFiltro(conTecnica, { forma: "con_tecnica" })).toBe(true);
    expect(pasaElFiltro(pelada, { forma: "con_tecnica" })).toBe(false);
  });

  it("distingue la activación por `preset` y por el piece_kind", () => {
    expect(llevaActivacion(conActivacion)).toBe(true);
    expect(llevaActivacion(pieza({ pieceKind: "activation", series: [serie()] }))).toBe(
      true,
    );
    expect(llevaActivacion(pelada)).toBe(false);
    expect(pasaElFiltro(pelada, { forma: "sin_activacion" })).toBe(true);
  });

  it("juzga el tamaño contra la banda, y solo cuando hay banda", () => {
    const banda = { min: 1300, max: 2100 };
    const grande = pieza({ id: "g", metros: 1600 });
    const corta = pieza({ id: "c", metros: 600 });
    expect(pasaElFiltro(grande, { tamano: "dentro", banda })).toBe(true);
    expect(pasaElFiltro(corta, { tamano: "dentro", banda })).toBe(false);
    expect(pasaElFiltro(corta, { tamano: "por_debajo", banda })).toBe(true);
  });

  it("SIN banda el eje de tamaño se apaga en vez de inventar el criterio", () => {
    const corta = pieza({ id: "c", metros: 600 });
    // Sin banda, «dentro» no puede decidir: no se descarta a nadie.
    expect(pasaElFiltro(corta, { tamano: "dentro", banda: null })).toBe(true);
  });

  it("el filtro «sin medir» encuentra justo las que no llegan al reloj", () => {
    const sinMedida = pieza({ id: "s", metros: null, segundos: null });
    expect(pasaElFiltro(sinMedida, { tamano: "sin_medida" })).toBe(true);
    expect(pasaElFiltro(pieza({ metros: 800 }), { tamano: "sin_medida" })).toBe(false);
  });

  it("los ejes se combinan: hay que cumplirlos todos", () => {
    expect(
      pasaElFiltro(conTecnica, { forma: "con_tecnica", texto: "recobro" }),
    ).toBe(true);
    expect(
      pasaElFiltro(conTecnica, { forma: "con_tecnica", texto: "no existe" }),
    ).toBe(false);
  });

  it("sin filtro pasan todas", () => {
    expect(pasaElFiltro(pelada, {})).toBe(true);
  });
});

describe("etiquetaDeRol · el rol se dice en su idioma, nunca el código", () => {
  it("traduce los roles conocidos", () => {
    expect(etiquetaDeRol("preset")).toBe("Activación");
    expect(etiquetaDeRol("drill")).toBe("Técnica");
    expect(etiquetaDeRol("warmup")).toBe("Preparación");
  });

  it("calla cuando el rol no consta o no es uno de los suyos", () => {
    expect(etiquetaDeRol(null)).toBeNull();
    expect(etiquetaDeRol("inventado")).toBeNull();
  });
});
