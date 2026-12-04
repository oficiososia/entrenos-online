import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { InformeImpreso } from "@/components/preparacion-carrera/informe-impreso";
import type { InformeDeCarrera, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";

import FILA from "./fila-con-ocultas.json";
import { ANCHO_DEL_TELEFONO, VistaEnNexo } from "./vista-en-nexo";

const informe = FILA as unknown as InformeDeCarrera;
const secciones = FILA.secciones as SeccionDelInforme[];

/** Se monta en cada prueba: testing-library desmonta al acabar cada una. */
function montar() {
  const { container } = render(
    <VistaEnNexo>
      <InformeImpreso informe={informe} conDondeEntrenar />
    </VistaEnNexo>,
  );
  const marco = container.querySelector("iframe")!;
  return { container, marco, dentro: marco.contentDocument!.body };
}

describe("la pestaña «Nexo»: el pintor de Nexo en un teléfono de 375 px", () => {
  it("el informe va DENTRO del iframe de 375 px (sus `@media` miran ese ancho)", () => {
    const { container, marco, dentro } = montar();
    expect(marco.getAttribute("width")).toBe(String(ANCHO_DEL_TELEFONO));
    expect(dentro.querySelector("article")).not.toBeNull();
    expect(container.querySelector("article")).toBeNull();
  });

  it("es el pintor de Nexo: lo oculto no sale, lo visible sí", () => {
    const { dentro } = montar();
    // El pintor pega cada cifra a su unidad con un espacio duro (`unidadesPegadas`): se compara con el de siempre.
    const texto = (dentro.textContent ?? "").replace(/\u00a0/g, " ");
    for (const k of ["dia_d", "gestion"]) expect(texto).not.toContain(secciones.find((x) => x.clave === k)!.texto);
    expect(texto).toContain(secciones.find((x) => x.clave === "resumen")!.texto);
    expect(texto).toContain("Antes de usar este informe");
  });
});
