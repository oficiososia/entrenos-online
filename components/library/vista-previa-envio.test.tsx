import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { VistaPreviaEnvio } from "@/components/library/vista-previa-envio";

/**
 * LO QUE SE COPIA TIENE QUE PODER VERSE ANTES DE COPIARLO.
 *
 * Hasta hoy las dos cadenas existían separadas y solo se podían copiar: el
 * botón se las llevaba al portapapeles y él las descubría ya pegadas en
 * TrainingPeaks. Estas pruebas fijan las tres cosas que hacen que enseñarlas
 * sirva de algo:
 *
 *   · que se vean LAS DOS y con el nombre del botón que se lleva cada una,
 *   · que el texto salga TAL CUAL, con sus saltos de línea (si se colapsan,
 *     se está enseñando algo distinto de lo que se copia),
 *   · que el contexto de ejecución mal cortado salga con su aviso, porque ese
 *     trozo acaba pegado al primer paso del entreno del atleta.
 */
describe("<VistaPreviaEnvio /> — las dos partes, visibles y con su nombre", () => {
  it("enseña las dos con los MISMOS rótulos que los botones que las copian", () => {
    render(<VistaPreviaEnvio bloques={"6x8' Z4"} descripcion="subiendo puerto, sentado" />);
    expect(screen.getByText("Bloques")).toBeDefined();
    expect(screen.getByText("Descripción")).toBeDefined();
    expect(screen.getByText("6x8' Z4")).toBeDefined();
    expect(screen.getByText("subiendo puerto, sentado")).toBeDefined();
  });

  it("dice qué es cada una: sin eso se ven dos cajas de texto y no se sabe cuál es cuál", () => {
    render(<VistaPreviaEnvio bloques={"6x8' Z4"} descripcion="prosa" />);
    expect(screen.getByText(/Lo medible/)).toBeDefined();
    expect(screen.getByText(/Es lo que lee tu atleta/)).toBeDefined();
  });

  it("conserva los saltos de línea: el formato de los laps ES el contenido", () => {
    const laps = "Calentamiento — Z2 · 10'\nPrincipal — Z4 · 48'";
    const { container } = render(<VistaPreviaEnvio bloques={laps} descripcion="" />);
    const pre = container.querySelector("pre");
    expect(pre?.textContent).toBe(laps);
  });

  it("cuando una parte está vacía lo DICE, en vez de dejar un hueco mudo", () => {
    render(<VistaPreviaEnvio bloques="" descripcion="solo prosa" />);
    expect(screen.getByText("Este entreno no tiene bloques que copiar.")).toBeDefined();
  });

  it("sin bloques que enseñar (la sesión, que va en .zwo) no pinta el hueco", () => {
    // `null` ≠ `""`: uno es «no tiene» y el otro «por aquí no van». Una sesión
    // compuesta no tiene texto de bloques, y anunciar que le faltan sería
    // mentir sobre una vía que no es la suya.
    render(<VistaPreviaEnvio descripcion="Principal — Z4 · 48'" />);
    expect(screen.queryByText("Bloques")).toBeNull();
    expect(screen.queryByText("Este entreno no tiene bloques que copiar.")).toBeNull();
  });

  it("sin ninguna de las dos no se pinta nada: un desplegable vacío promete algo dentro", () => {
    const { container } = render(<VistaPreviaEnvio bloques="" descripcion="   " />);
    expect(container.querySelector("details")).toBeNull();
  });
});

describe("<VistaPreviaEnvio /> — el contexto de ejecución y su aviso", () => {
  it("el contexto MAL CORTADO sale aparte, con lo que pasa y dónde acaba", () => {
    // Suyo: `10x300 variando material en Z1` → «variando material en».
    render(
      <VistaPreviaEnvio
        bloques={"10x300 Z1"}
        descripcion="10x300 variando material en Z1"
        contexto="variando material en"
      />,
    );
    expect(screen.getByText("Contexto de ejecución")).toBeDefined();
    expect(screen.getByText("variando material en")).toBeDefined();
    expect(screen.getByText(/se corta a mitad de frase/)).toBeDefined();
    expect(screen.getByText(/le llega a tu atleta/)).toBeDefined();
  });

  it("el contexto LIMPIO no se saca aparte: ya viaja dentro de los bloques", () => {
    // Su bloque 21. Sacar un aviso aquí sería ruido sobre el caso que sale bien.
    render(
      <VistaPreviaEnvio
        bloques={"6x8' Z4 — subiendo puerto"}
        descripcion="6x8’ PZ4, subiendo puerto"
        contexto="subiendo puerto"
      />,
    );
    expect(screen.queryByText("Contexto de ejecución")).toBeNull();
  });

  it("sin contexto no hay caja de contexto", () => {
    render(<VistaPreviaEnvio bloques={"6x8' Z4"} descripcion="prosa" contexto={null} />);
    expect(screen.queryByText("Contexto de ejecución")).toBeNull();
  });
});
