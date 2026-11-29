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

describe("InformeDenso sin plan (una guía, alcance genérico)", () => {
  const { plan: _plan, ...sinPlan } = FILA.cifras as unknown as CifrasDelInforme & { plan?: unknown };
  void _plan;
  const guia = renderToStaticMarkup(
    <InformeDenso
      carrera={FILA.entradas.carrera as unknown as FotoDeLaCarrera}
      cifras={sinPlan as CifrasDelInforme}
      secciones={secciones}
      cabeceraDeSeccion={(s) => <button type="button">editar {s.clave}</button>}
    />,
  );

  it("pinta las secciones con su texto, su marca de oculto y sus botones", () => {
    expect(guia).not.toContain("Sin cifras.");
    for (const s of secciones) {
      expect(guia).toContain(s.titulo);
      expect(guia).toContain(`editar ${s.clave}`);
      const trozo = s.texto.slice(0, 30);
      if (/^[\wáéíóúñü ,.·:()-]+$/i.test(trozo)) expect(guia).toContain(trozo);
    }
    expect(guia).toContain(">oculto<");
  });

  it("sin las cifras ni el calendario del plan", () => {
    expect(guia).not.toContain('aria-label="Cifras"');
    expect(guia).not.toContain(`id="cal-d"`);
  });
});

describe("rangos con los extremos iguales (QA 29-nov: «llegada 12:45–12:45»)", () => {
  const base = FILA.cifras as unknown as CifrasDelInforme;
  const plan = base.plan as unknown as { ritmo: Record<string, unknown> };
  const cifras = {
    ...base,
    luz: { ...(base.luz as object), llegada_desde: "12:45", llegada_hasta: "12:45", llegada_despues_de_la_puesta: false },
    plan: { ...plan, ritmo: { ...plan.ritmo, tiempo_s: { rapido: 12600, lento: 12600 } } },
  } as unknown as CifrasDelInforme;
  const html = renderToStaticMarkup(<InformeDenso carrera={FILA.entradas.carrera as unknown as FotoDeLaCarrera} cifras={cifras} secciones={secciones} />);

  it("la llegada y el tiempo final van una vez", () => {
    expect(html).toContain("llegada 12:45");
    expect(html).not.toContain("12:45–12:45");
    expect(html).not.toMatch(/3:30:00–3:30:00/);
  });
});
