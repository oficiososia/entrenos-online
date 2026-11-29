import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { CifrasDelInforme, FotoDeLaCarrera, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";

import FILA from "./fila-con-ocultas.json";
import { InformeDenso } from "./informe-denso";

/** La revisión del entrenador: lo oculto SÍ se ve (él lo tiene que ver), marcado «oculto». */
const secciones = FILA.secciones as SeccionDelInforme[];
const html = renderToStaticMarkup(<InformeDenso carrera={FILA.entradas.carrera as unknown as FotoDeLaCarrera} cifras={FILA.cifras as unknown as CifrasDelInforme} secciones={secciones} />);
const marcas = (html.match(/>oculto</g) ?? []).length;

describe("InformeDenso con dos secciones ocultas", () => {
  it("enseña su texto, marcado «oculto»", () => {
    for (const k of ["dia_d", "gestion"]) expect(html).toContain(secciones.find((s) => s.clave === k)!.texto);
    // Las dos secciones, sus tres cifras (ritmo, tiempo final, bici) y las horas del día D.
    expect(marcas).toBeGreaterThanOrEqual(2 + 3 + (FILA.cifras.dia_d?.filas.length ?? 0));
  });

  it("sin ocultas, ninguna marca", () => {
    const todo = renderToStaticMarkup(
      <InformeDenso
        carrera={FILA.entradas.carrera as unknown as FotoDeLaCarrera}
        cifras={FILA.cifras as unknown as CifrasDelInforme}
        secciones={secciones.map((s) => ({ ...s, visible: true }))}
      />,
    );
    expect(todo).not.toContain(">oculto<");
  });
});
