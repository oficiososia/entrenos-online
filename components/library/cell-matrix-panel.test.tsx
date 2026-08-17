// @vitest-environment jsdom

/**
 * Que el panel PINTE de verdad la matriz. Sin esto, el camino de datos podría
 * estar perfecto y la pantalla seguir sin enseñar nada: es exactamente lo que
 * pasa hoy con los `hallazgos` de `verificarColumna`, que se calculan, llegan a
 * la server action y ninguna pantalla los dibuja.
 *
 * La matriz de estas pruebas NO está escrita a mano: sale de
 * `construirMatrizCelda` con entrenos reales del entrenador, así que si el motor
 * cambia de forma esto se entera.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { MatrizDeCeldaVista } from "@/app/(app)/library/cell-matrix-actions";

const proponerMatrizCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-matrix-actions", () => ({
  proponerMatrizCelda: (...args: unknown[]) => proponerMatrizCelda(...args),
}));

import { CellMatrixPanel } from "./cell-matrix-panel";

/* -------------------------------------------------------------------------- */

const CELDA_Z4: PeldanoDeCelda[] = [
  { id: 3575, texto: '3x200Z4 r=15" R=100Z1 4x200Z4 r=15"', structure: null, indice: 1 },
  { id: 3578, texto: '9x100Z4 r=15" R=100Z1 18x50Z4 r=8"', structure: null, indice: 2 },
  {
    id: 3567,
    texto: '2x200Z4 r=15" R=100Z1 2x300Z4 r=20" R=100Z1 2x400Z4 r=25"',
    structure: null,
    indice: 3,
  },
];

function vista(indiceSemilla: number): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 1,
      disciplina: "natacion",
      zona: "Z4",
      objetivo: "desarrollo_habilidad",
      objetivoNombre: "Habilidad",
      nivel: 5,
    },
    peldanos: CELDA_Z4.length,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z4",
      nivel: 5,
      semilla: CELDA_Z4[indiceSemilla]!,
      peldanos: CELDA_Z4,
    }),
  };
}

/**
 * Su celda REAL de ciclismo·Z4·mantenimiento·N10 (`workout_blocks` 22). Va por
 * TIEMPO, que es la mitad del catálogo que la matriz no sabía ni leer hasta el
 * 2026-08-16: el panel nunca había pintado una celda así.
 */
const CELDA_BICI: PeldanoDeCelda[] = [
  { id: 1261, texto: "16x1' PZ4 en llano. R':1'PZ1", structure: null },
  { id: 1349, texto: "15x2' PZ4 en llano. R':2'PZ1", structure: null },
];

function vistaBici(): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 22,
      disciplina: "ciclismo",
      zona: "Z4",
      objetivo: "mantenimiento",
      objetivoNombre: "Mantenimiento",
      nivel: 10,
    },
    peldanos: CELDA_BICI.length,
    matriz: construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: CELDA_BICI[0]!,
      peldanos: CELDA_BICI,
    }),
  };
}

/**
 * Su celda REAL de ciclismo·Z4·desarrollo_activar·N10 (`workout_blocks` 21), la
 * de puerto: cinco formas a dos dosis. Es la celda de su corrección («la
 * escalera ya está dentro de la rejilla»), y la que obliga a marcar casillas
 * fuera de la columna base.
 */
const CELDA_PUERTO: PeldanoDeCelda[] = [
  { id: 1262, texto: "6x8’ PZ4, subiendo puerto", structure: null, indice: 1 },
  { id: 1270, texto: "4x12’ PZ4, subiendo puerto", structure: null, indice: 2 },
  { id: 1280, texto: "3x17’ PZ4, subiendo puerto", structure: null, indice: 3 },
  { id: 1290, texto: "2x25’ PZ4, subiendo puerto", structure: null, indice: 4 },
  { id: 1300, texto: "50’ PZ4, subiendo puerto", structure: null, indice: 5 },
  { id: 1310, texto: "6x10’ PZ4, subiendo puerto", structure: null, indice: 6 },
  { id: 1320, texto: "4x15’ PZ4, subiendo puerto", structure: null, indice: 7 },
  { id: 1330, texto: "3x20’ PZ4, subiendo puerto", structure: null, indice: 8 },
  { id: 1340, texto: "2x30’ PZ4, subiendo puerto", structure: null, indice: 9 },
  { id: 1350, texto: "60’ PZ4, subiendo puerto", structure: null, indice: 10 },
];

function vistaPuerto(peldanos: PeldanoDeCelda[] = CELDA_PUERTO): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 21,
      disciplina: "ciclismo",
      zona: "Z4",
      objetivo: "desarrollo_activar",
      objetivoNombre: "Activar",
      nivel: 10,
    },
    peldanos: peldanos.length,
    matriz: construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: peldanos[0]!,
      peldanos,
    }),
  };
}

beforeEach(() => {
  proponerMatrizCelda.mockReset();
});

describe("CellMatrixPanel", () => {
  it("pinta la rejilla: una columna por volumen y una fila por continuidad", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    // Las tres columnas de volumen, con su incremento REAL. «1400 m» sale dos
    // veces a propósito: es el volumen de la semilla y el de la columna base.
    // Desde que el eje se ancla en SUS dosis (2026-08-16) la tercera es 1800:
    // no la elige el escalón, la elige que él entrena ahí.
    await waitFor(() => expect(screen.getAllByText("1400 m").length).toBe(2));
    expect(screen.getByText("1600 m")).toBeTruthy();
    expect(screen.getByText("1800 m")).toBeTruthy();
    expect(screen.getByText("base")).toBeTruthy();
    // El escalón real de cada columna se enseña aunque no cuadre con el pedido:
    // es lo que separa «el parámetro se aplicó» de «el parámetro se cumplió».
    expect(screen.getByText(/\+14,3%.*pedía \+10,0%/)).toBeTruthy();
    expect(screen.getByText(/\+12,5%.*pedía \+10,0%/)).toBeTruthy();

    // Las casillas, con su forma.
    expect(screen.getByText("7x200Z4")).toBeTruthy();
    expect(screen.getByText("14x100Z4")).toBeTruthy();

    // La tabla tiene tantas filas de datos como filas trae el esqueleto.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const filas = screen.getAllByRole("row");
    expect(filas).toHaveLength(v.matriz.esqueleto.rows.length + 1); // + cabecera
  });

  it("enseña los HUECOS como huecos, con su motivo", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("no cabe").length).toBeGreaterThan(0));
    const hueco = screen.getAllByText("no cabe")[0]!.closest("div");
    expect(hueco?.getAttribute("title")).toContain("no hay manera de repartir");
  });

  it("enseña la DESVIACIÓN de volumen de cada casilla", async () => {
    const v = vista(0);
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    // La casilla desviada se DERIVA del fixture (que sale del motor real) en
    // vez de cablearse a mano: la versión anterior fijaba «5x350 = −2,8% de
    // 1800», y al unificar la tolerancia la columna pasó a 1750 y ese 5x350 se
    // volvió EXACTO — el test rompía por decir la verdad. Así sobrevive a que
    // el motor recoloque columnas sin dejar de poder fallar si la desviación
    // deja de pintarse.
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    const { esqueleto } = v.matriz;
    let desviada: string | null = null;
    let hayExacta = false;
    esqueleto.rows.forEach((row) => {
      row.cells.forEach((c, col) => {
        if (!c) return;
        if (c.volumeDeviation > 1e-9 && desviada === null) {
          const signo = c.volume > esqueleto.volumes[col]! ? "\\+" : "−";
          desviada = `${signo}${(c.volumeDeviation * 100).toFixed(1).replace(".", ",")}% de ${esqueleto.volumes[col]} m`;
        }
        if (c.volumeDeviation <= 1e-9) hayExacta = true;
      });
    });
    // La banda tiene que estar TRABAJANDO en esta celda: si ninguna casilla se
    // desvía, la tolerancia unificada ha dejado de aplicarse y esto debe caer.
    expect(desviada).not.toBeNull();
    expect(hayExacta).toBe(true);

    await waitFor(() => expect(screen.getAllByText(/exacto/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(new RegExp(desviada!)).length).toBeGreaterThan(0);
  });

  it("dice DÓNDE cae su entreno cuando la rejilla lo contiene", async () => {
    // La coordenada se DERIVA del motor, no se cablea: desde que el eje de
    // filas va anclado en sus peldaños (2026-08-16) la rejilla gana filas por
    // debajo y el `7x200` se corre hacia abajo. Cablear el número obligaría a
    // reescribir este test cada vez que el motor recoloca filas por una razón
    // buena, y peor: podría pasar en verde señalando la casilla equivocada.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    const coord = v.matriz.semillaEnLaMatriz;
    expect(coord).not.toBeNull();

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() =>
      expect(
        screen.getByText(
          new RegExp(`De aquí parte la rejilla: fila ${coord!.fila} · columna ${coord!.col}`),
        ),
      ).toBeTruthy(),
    );
    expect(screen.getAllByText("tu entreno").length).toBeGreaterThan(0);
  });

  it("cuenta cuántos peldaños suyos tienen fila en el eje", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    const { conFila, medibles } = v.matriz.contencion;
    await waitFor(() =>
      expect(screen.getByText(`${conFila} de ${medibles} con fila`)).toBeTruthy(),
    );
  });

  it("enseña el techo del nivel, y «sin medir» cuando nadie lo ha pasado", async () => {
    const v = vista(0);
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("techo del nivel")).toBeTruthy());
    // El fixture no pasa techo: se escribe «sin medir», no se deja en blanco.
    expect(screen.getByText("sin medir")).toBeTruthy();
    expect(screen.getByText("techo del nivel").closest("li")?.getAttribute("title")).toContain(
      "nadie ha buscado",
    );
  });

  /* ------------------------------------------------------------------------ */
  /* TODA SU ESCALERA MARCADA, no solo la semilla y no solo la columna base    */
  /* ------------------------------------------------------------------------ */

  it("marca como SUYAS las casillas de otras columnas, no solo la base", async () => {
    // Su `2x200 + 2x300 + 2x400` son 1.800 m: vive en la tercera columna. Con
    // la marca vieja (`semillaEnLaMatriz`, columna 1) era invisible en su propia
    // rejilla.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const piramide = v.matriz.peldanosUbicados.find((u) => u.id === 3567)!;
    expect(piramide.casilla?.col).toBe(3);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    // Dos casillas suyas: el `7x200` de la base y el `6x300` de la columna 3.
    // Se cuenta DENTRO de la tabla: la leyenda también lleva la etiqueta.
    await waitFor(() => expect(screen.getByText("6x300Z4")).toBeTruthy());
    const tabla = within(screen.getByRole("table"));
    expect(tabla.getAllByText("tu entreno")).toHaveLength(2);
    const casilla = screen.getByText("6x300Z4").closest("div")!;
    expect(casilla.textContent).toContain("tu entreno");
  });

  it("ENLAZA cada casilla suya con su peldaño de la escalera", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    // `#peldano-N` es el ancla que ya pinta `block-ladder-view.tsx`, que en la
    // pantalla del bloque está justo encima de esta tabla.
    const enlace = screen.getByRole("link", { name: "peldaño 1" });
    expect(enlace.getAttribute("href")).toBe("#peldano-1");
    expect(enlace.getAttribute("title")).toContain("3x200Z4");
    expect(screen.getByRole("link", { name: "peldaño 3" }).getAttribute("href")).toBe("#peldano-3");
  });

  it("sin índice NO inventa un ancla: enseña el número del entreno", async () => {
    // Un `variation_index` deducido de la posición apuntaría al peldaño
    // equivocado sin decirlo. Mejor sin enlace que con un enlace mentiroso.
    const sinIndice = CELDA_Z4.map((p) => ({ ...p, indice: undefined }));
    proponerMatrizCelda.mockResolvedValue({
      ok: true,
      data: {
        ...vista(0),
        matriz: construirMatrizCelda({
          disciplina: "natacion",
          zona: "Z4",
          nivel: 5,
          semilla: sinIndice[0]!,
          peldanos: sinIndice,
        }),
      },
    });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("tu entreno").length).toBeGreaterThan(0));
    expect(screen.queryByRole("link", { name: "peldaño 1" })).toBeNull();
    expect(screen.getByText("entreno 3575 (sin nº de peldaño)")).toBeTruthy();
    // Y la leyenda no promete un enlace que no está.
    expect(screen.getByText(/es un entreno que escribiste de verdad/).textContent).toContain(
      "el número del entreno",
    );
  });

  it("los entrenos suyos que NO caben se VEN, con su motivo, fuera de los avisos", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.contencion.sinCasilla).toEqual([3578]);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() =>
      expect(
        screen.getByText("1 de tus 3 entrenos de esta celda no caben en ninguna casilla"),
      ).toBeTruthy(),
    );
    // El motivo, entero y a la vista. Sale DOS veces a propósito: aquí, junto a
    // la tabla, y otra en la lista de avisos plegada. Lo que se comprueba es que
    // al menos una NO está dentro del `<details>` — si solo estuviera ahí,
    // habría que descubrirlo abriendo un desplegable.
    const motivos = screen.getAllByText(/tiene su forma en la rejilla pero no su dosis/);
    expect(motivos.length).toBeGreaterThan(0);
    expect(motivos.some((n) => n.closest("details") === null)).toBe(true);
    expect(screen.getByText(/no es un fallo de tus entrenos/i)).toBeTruthy();
  });

  it("cuando caben TODOS no aparece ese bloque — la condición puede ser falsa", async () => {
    // Su `16x1'` solo, que por fuerza cabe en la rejilla que nace de él.
    const solo = [CELDA_BICI[0]!];
    const matriz = construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: solo[0]!,
      peldanos: solo,
    });
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.sinCasilla).toEqual([]);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: { ...vistaBici(), matriz } });
    render(<CellMatrixPanel workoutId={1261} />);

    await waitFor(() => expect(screen.getByText("16x1'Z4")).toBeTruthy());
    expect(screen.queryByText(/no caben en ninguna casilla/)).toBeNull();
  });

  /* ------------------------------------------------------------------------ */
  /* SU CELDA DE PUERTO (block 21) — cinco formas a dos dosis                  */
  /* ------------------------------------------------------------------------ */

  it("block 21: marca sus DOS grupos de peldaños, en columnas distintas", async () => {
    const v = vistaPuerto();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1262} />);

    // TRES casillas suyas desde que el eje se ancla en sus dosis: la de 48'
    // (`6x8'` y `4x12'`), la de 50' (los tres que antes no cabían) y la de 60'
    // (los cinco de una hora). Ninguna de las tres se podía marcar antes.
    await waitFor(() => expect(screen.getByText("2 entrenos tuyos")).toBeTruthy());
    expect(screen.getByText("3 entrenos tuyos")).toBeTruthy();
    expect(screen.getByText("5 entrenos tuyos")).toBeTruthy();
    // Y ya no hay ninguno fuera: el aviso de «no caben» desaparece.
    expect(screen.queryByText(/no caben en ninguna casilla/)).toBeNull();
  });

  it("block 21: TODO en minutos — ni una cifra en segundos crudos", async () => {
    // «2880 s» no es su idioma: son 48'. Cabeceras y casillas, las dos.
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaPuerto() });
    render(<CellMatrixPanel workoutId={1262} />);

    // `48'` sale dos veces: en la cabecera de la columna y en el total de su
    // casilla. Las dos tienen que estar en minutos, que es de lo que va esto.
    await waitFor(() => expect(screen.getAllByText("48'").length).toBeGreaterThan(0));
    expect(screen.getAllByText("50'").length).toBeGreaterThan(0);
    expect(screen.getAllByText("60'").length).toBeGreaterThan(0);
    expect(screen.getByText("6x8'Z4")).toBeTruthy();
    expect(screen.getByText("1x48'Z4")).toBeTruthy();
    expect(screen.queryByText("2880 s")).toBeNull();
    expect(screen.queryByText(/3540 s/)).toBeNull();
    expect(screen.queryByText("6x480Z4")).toBeNull();
  });

  /* ------------------------------------------------------------------------ */
  /* UNA CELDA DE TIEMPO (ciclismo) — antes ni llegaba a pintarse              */
  /* ------------------------------------------------------------------------ */

  it("pinta una celda de TIEMPO en su notación, no en segundos crudos", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaBici() });
    render(<CellMatrixPanel workoutId={1261} />);

    // Las columnas también van en su notación: 960 s son 16'.
    await waitFor(() => expect(screen.getAllByText("16'").length).toBeGreaterThan(0));
    expect(screen.queryByText("960 s")).toBeNull();
    // …y las casillas en la notación del entrenador: `16x1'`, no `16x60`.
    expect(screen.getByText("16x1'Z4")).toBeTruthy();
    expect(screen.getByText("8x2'Z4")).toBeTruthy();
    expect(screen.queryByText("16x60Z4")).toBeNull();
  });

  it("una celda de bici NO enseña nada del piso de descanso de natación", async () => {
    const v = vistaBici();
    if (!v.matriz.medible) throw new Error("la matriz de bici debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1261} />);

    await waitFor(() => expect(screen.getByText("16x1'Z4")).toBeTruthy());
    for (const a of v.matriz.avisos) expect(a).not.toContain("piso");
  });

  it("y avisa cuando NO lo contiene — la condición puede ser falsa", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(1) });
    render(<CellMatrixPanel workoutId={3578} />);

    await waitFor(() =>
      expect(screen.getByText("La rejilla no contiene tu propio entreno")).toBeTruthy(),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* LA LEYENDA — «añade qué significa cada cosa» (él, 2026-08-17)             */
  /* ------------------------------------------------------------------------ */

  it("explica qué es cada cosa SIN pasar el ratón por encima", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("cada fila")).toBeTruthy());
    expect(screen.getByText("cada columna")).toBeTruthy();
    // Fila y columna, en su idioma.
    expect(screen.getByText(/todas las casillas de una fila llevan el mismo volumen/)).toBeTruthy();
    expect(screen.getByText(/un escalón de volumen/)).toBeTruthy();
    // Qué es «tu entreno».
    const tuyo = screen.getByText(/es un entreno que escribiste de verdad/);
    expect(tuyo).toBeTruthy();
    // Con índices hay enlace, y la leyenda lo dice. Sin ellos NO lo promete.
    expect(tuyo.textContent).toContain("almohadilla");
    // Qué es la desviación, y qué es «no cabe».
    expect(screen.getByText(/no cuadra exactamente con el de su columna/)).toBeTruthy();
    expect(screen.getByText(/no hay manera de repartir el volumen de esa columna/)).toBeTruthy();
  });

  it("la leyenda de «repetición nueva» dice las repeticiones que él usa, y NO regaña", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    // La marca de la casilla va corta; la explicación entera vive en la leyenda,
    // visible en la misma pantalla y sin pasar el ratón.
    await waitFor(() => expect(screen.getAllByText("✎ repetición nueva").length).toBeGreaterThan(0));
    const texto = screen.getByText(/no está entre las que usas en esta celda/);
    // Enumera SU vocabulario (aquí escribe 50, 100, 200, 300 y 400).
    expect(texto.textContent).toContain("aquí usas 50, 100, 200, 300, 400");
    // Y deja claro que es el objetivo, no un reproche. Esto es doctrina suya
    // explícita y ya se ha incumplido tres veces.
    expect(texto.textContent).toContain("Es una forma NUEVA");
    expect(texto.textContent).toContain("no es un reproche ni un error");
  });

  it("la leyenda solo explica lo que hay: sin tope de nivel, no habla de él", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.pasos.some((p) => p.topeDeNivel)).toBe(false);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("cada fila")).toBeTruthy());
    expect(screen.queryByText(/lo que toca es subir de nivel/)).toBeNull();
  });

  it("y cuando el eje SÍ se para en el techo, la leyenda lo explica", async () => {
    const conTecho = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z4",
      nivel: 5,
      semilla: CELDA_Z4[0]!,
      peldanos: CELDA_Z4,
      columnas: 3,
      // Medido: el techo del N5 es el volumen de esta misma celda en N6.
      techoVolumen: { valor: 1700, procedencia: "test: volumen en zona de la celda en N6" },
    });
    if (!conTecho.medible) throw new Error("debería ser medible");
    expect(conTecho.pasos.some((p) => p.topeDeNivel)).toBe(true);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: { ...vista(0), matriz: conTecho } });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("tope del nivel").length).toBeGreaterThan(0));
    expect(screen.getByText(/lo que toca es subir de nivel/)).toBeTruthy();
  });

  /* ------------------------------------------------------------------------ */

  it("enseña cada parámetro con su procedencia, no un número pelado", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("repetición mín.")).toBeTruthy());
    const item = screen.getByText("repetición mín.").closest("li");
    expect(item?.getAttribute("title")).toContain("medido");
    expect(screen.getByText("escalón").closest("li")?.getAttribute("title")).toContain("N5");
  });

  it("un fallo de consulta se enseña como fallo, NUNCA como «no hay datos»", async () => {
    proponerMatrizCelda.mockResolvedValue({
      ok: false,
      error: "No se pudo leer el entreno. La consulta falló.",
    });
    render(<CellMatrixPanel workoutId={1} />);

    await waitFor(() => expect(screen.getByText(/La consulta falló/)).toBeTruthy());
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("una celda no medible explica POR QUÉ, sin rejilla vacía que parezca un bug", async () => {
    proponerMatrizCelda.mockResolvedValue({
      ok: true,
      data: {
        ...vista(0),
        matriz: { medible: false as const, motivo: "No se puede medir el vocabulario." },
      },
    });
    render(<CellMatrixPanel workoutId={1} />);

    await waitFor(() =>
      expect(screen.getByText("Esta celda no se puede poner en rejilla todavía")).toBeTruthy(),
    );
    expect(screen.getByText(/vocabulario/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("no escribe: el panel solo llama a la acción de LECTURA, una vez", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);
    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    expect(proponerMatrizCelda).toHaveBeenCalledTimes(1);
    expect(proponerMatrizCelda).toHaveBeenCalledWith({ workout_id: 3575 });
  });
});
