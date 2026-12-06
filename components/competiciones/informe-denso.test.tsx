import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { avisosDeCafeina } from "@/lib/preparacion-carrera/dia-d";
import type { CifrasDelInforme, FotoDeLaCarrera, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";

import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";
import { CATALOGO_DE_MUESTRA, carreraConGeles, RESPUESTAS_CON_TOMAS } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";

import FILA from "./fila-con-ocultas.json";
import { avisosDelProducto, CAFEINA_CON_CALOR, filasDeLasTomas, InformeDenso } from "./informe-denso";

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

/* ── Las tomas para el entrenador (NUTRICION-TOMAS §5) ───────────────────── */

describe("las tomas en denso y en la tabla de cifras", () => {
  const e = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA });
  const plan = e.cifras.plan as PlanDelInforme;

  it("las filas: Tomas (TM, ✎ productos), Cafeína (R11, ✎ cafeína) y una por lo que da la carrera, con su certeza", () => {
    const f = filasDeLasTomas(plan);
    expect(f.map((x) => [x.clave, x.traza.regla, x.accion])).toEqual([
      ["tomas", "TM", "productos"],
      ["cafeina", "R11", "cafeina"],
      ["carrera_0", "TM", null],
      ["carrera_1", "TM", null],
    ]);
    // pc-reglas-1.2: con «30_a_60» en entrenos, la banda de 4 h es 45–60 g/h.
    expect(f[0]!.valor).toMatch(/^\d+ · ≈\d+ g\/h \(45–60\)$/);
    expect(f[1]!.valor).toMatch(/^desde km 19,5 · \d+ mg/);
    expect(f[2]!.valor).toBe("km 16,2 · 25,8 · 34 · probable · da lo mismo o más");
    expect(filasDeLasTomas({ ...plan, tomas: undefined as never })).toEqual([]);
  });

  it("con calor (banda alta), la cafeína lleva la marca para que el entrenador la confirme", () => {
    const caluroso = { ...plan, bebida: { ...plan.bebida, banda: "alta" as const } };
    expect(filasDeLasTomas(caluroso)[1]!.valor).toContain(CAFEINA_CON_CALOR);
    expect(CAFEINA_CON_CALOR).toBe("⚠ Cafeína con calor: confírmala");
    expect(filasDeLasTomas(plan)[1]!.valor).not.toContain("calor");
    // Una sola vez, y el mismo criterio que el aviso `con_calor` de la fila del día D.
    expect(filasDeLasTomas(caluroso)[1]!.valor.split(CAFEINA_CON_CALOR)).toHaveLength(2);
    expect(avisosDeCafeina(caluroso, null)).toContain("con_calor");
  });

  it("con calor y solo la de antes de la salida (las tomas sin cafeína), la marca también", () => {
    const soloAntes = { ...plan, bebida: { ...plan.bebida, banda: "alta" as const }, tomas: { ...plan.tomas, cafeina: { ...plan.tomas.cafeina, aplica: false, total_mg: 0 } } };
    expect(filasDeLasTomas(soloAntes)[1]!.valor).toContain(CAFEINA_CON_CALOR);
    const sinNada = { ...soloAntes, cafeina: { ...soloAntes.cafeina, aplica: false } };
    expect(filasDeLasTomas(sinNada)[1]!.valor).not.toContain(CAFEINA_CON_CALOR);
  });

  it("sin cafeína, dice por qué", () => {
    const sin = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: { ...RESPUESTAS_CON_TOMAS, cafeina_probada: "no" }, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA });
    expect(filasDeLasTomas(sin.cifras.plan as PlanDelInforme)[1]!.valor).toBe("no · no la ha probado");
  });

  it("el bloque: la tabla, lo que lleva y la columna ⚠ (sin verificar, sodio de la sal, discrepancia, probable), solo aquí", () => {
    const html = renderToStaticMarkup(<InformeDenso carrera={e.entradas.carrera!} cifras={e.cifras} secciones={e.secciones} catalogo={CATALOGO_DE_MUESTRA} />);
    expect(html).toContain('aria-label="Tomas"');
    expect(html).toContain("Tu gel · Maurten · Gel 100");
    expect(html).toContain("Lleva: ");
    expect(html).toContain("La ficha UK y la ES no dan el mismo sodio.");
    expect(html).toContain("sodio de la sal");
    expect(html).toContain("probable");
    expect(html).toContain("No cuenta en tu plan: no lo has probado en tus entrenos");
    // El entrenador sí ve la marca deducida (probable).
    expect(html).toContain("probablemente es Enervit · Liquid Gel Orange (naranja)");
    expect(html).not.toMatch(/te sirve/i);
  });

  it("⚠ de un producto", () => {
    const [gel, caf] = plan.tomas.productos;
    expect(avisosDelProducto(gel!, CATALOGO_DE_MUESTRA)).toEqual(["sodio de la sal"]);
    expect(avisosDelProducto(caf!, CATALOGO_DE_MUESTRA)).toEqual(["sodio de la sal", "La ficha UK y la ES no dan el mismo sodio."]);
    expect(avisosDelProducto({ ...gel!, verificado: false, sodio_mg: null, certeza: "probable" })).toEqual(["sin verificar", "probable"]);
  });
});
