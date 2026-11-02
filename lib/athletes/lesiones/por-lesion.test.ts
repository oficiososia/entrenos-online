/**
 * Tests de lo común a los caminos que ponen entrenos con una lesión
 * (`por-lesion.ts`): la decisión por defecto (con plan, aceptada; sin plan,
 * por decidir), lo que se escribe con cada decisión, la pasada de una semana
 * (orden de la vuelta, no dos duras, tipo deducido) y el registro. Puro.
 */
import { describe, expect, it } from "vitest";

import { entrada, indice, lesionSinCarrera } from "@/lib/athletes/lesiones/datos-de-prueba";
import {
  adaptarLasSesiones,
  contarPorLesion,
  decisionDesdeFuera,
  firmaPorLesion,
  lunesDe,
  registroDeLinea,
  resultadoPorLesion,
  vistaPorLesion,
  type SesionParaAdaptar,
} from "@/lib/athletes/lesiones/por-lesion";

const ses = (over: Partial<SesionParaAdaptar> = {}): SesionParaAdaptar => ({
  clave: "s1",
  fecha: "2026-10-28",
  disciplina: "carrera",
  zona: "Z4",
  tipo: "series",
  duracionS: 3600,
  workoutId: 304,
  titulo: "Series Z4",
  peldano: 1,
  ...over,
});

describe("adaptarLasSesiones", () => {
  it("con plan de gestión: la propuesta viene aceptada y se escribe el sustituto suyo", () => {
    const m = adaptarLasSesiones(entrada({ sesiones: [ses()] }));
    const l = m.get("s1")!;
    expect(l.ajuste.accion).toBe("sustituir");
    expect(l.decision).toEqual({ tipo: "aceptar" });
    expect(l.elegida).toBe(false);
    expect(l.resultado).toMatchObject({ tipo: "poner", accion: "sustituir", workoutId: 204, disciplina: "ciclismo", zona: "Z4" });
    expect(l.ajuste.porque).toMatch(/^por lesión: rodilla derecha · aguda · series de carrera → series de bici/);
  });

  it("sin plan de gestión: conflicto que NO se escribe hasta que decida", () => {
    const m = adaptarLasSesiones(entrada({ sesiones: [ses()], lesiones: [lesionSinCarrera({ objetivo_gestion: null })] }));
    const l = m.get("s1")!;
    expect(l.decision).toBeNull();
    expect(l.resultado).toBeNull();
    expect(contarPorLesion(m.values())).toEqual({ porLesion: 1, porDecidir: 1 });
    expect(firmaPorLesion(l)).toBe("?");
  });

  it("lo que él decide manda: quitar, sin adaptar, otra opción", () => {
    const quitar = adaptarLasSesiones(entrada({ sesiones: [ses()], decisiones: new Map([["s1", { tipo: "quitar" }]]) })).get("s1")!;
    expect(quitar.resultado).toEqual({ tipo: "quitar", accion: "quitar" });
    expect(quitar.elegida).toBe(true);
    const igual = adaptarLasSesiones(entrada({ sesiones: [ses()], decisiones: new Map([["s1", { tipo: "sin_adaptar" }]]) })).get("s1")!;
    expect(igual.resultado).toMatchObject({ tipo: "poner", accion: "sin_adaptar", workoutId: 304, disciplina: "carrera" });
  });

  it("lo que la lesión no toca no sale (nado sin restricción)", () => {
    expect(adaptarLasSesiones(entrada({ sesiones: [ses({ disciplina: "natacion", workoutId: 104 })] })).size).toBe(0);
  });

  it("no dos duras el mismo día: con otra dura ese día, el sustituto va suave", () => {
    const m = adaptarLasSesiones(entrada({ sesiones: [ses()], yaPuesto: [{ fecha: "2026-10-28", disciplina: "natacion", zona: "Z4" }] }));
    expect(m.get("s1")!.resultado).toMatchObject({ zona: "Z1" });
  });

  it("la etapa prevista de ESA fecha: de alta prevista antes de la sesión, no adapta", () => {
    const conAlta = lesionSinCarrera({}, { fin_previsto: "2026-10-25" });
    conAlta.etapas.push({ ...conAlta.etapas[0]!, id: "e2", orden: 2, etapa: "alta", inicio_previsto: "2026-10-26", inicio_real: null, fin_previsto: null, fin_real: null, restrictions: [], solo_aviso: [] });
    expect(adaptarLasSesiones(entrada({ sesiones: [ses()], lesiones: [conAlta] })).size).toBe(0);
    expect(adaptarLasSesiones(entrada({ sesiones: [ses({ fecha: "2026-10-24" })], lesiones: [conAlta] })).size).toBe(1);
  });

  it("deduce el tipo cuando no viene (la más larga de la semana es la larga)", () => {
    const m = adaptarLasSesiones(
      entrada({
        sesiones: [
          ses({ clave: "a", zona: "Z2", tipo: null, duracionS: 5400, workoutId: 302, fecha: "2026-10-31" }),
          ses({ clave: "b", zona: "Z2", tipo: null, duracionS: 2400, workoutId: 302, fecha: "2026-10-27" }),
        ],
      }),
    );
    expect(m.get("a")!.ajuste.porque).toMatch(/larga de carrera \(leída como larga\)/);
    expect(m.get("b")!.ajuste.porque).toMatch(/rodaje de carrera \(leída como rodaje\)/);
  });

  it("la escalera de vuelta: las primeras de la semana son peldaño, la tercera no", () => {
    const fam = [1, 2, 3].map((n) => ({ workoutId: 950 + n, disciplineId: 3, zoneId: 31, zoneCode: "Z1", objectiveId: 9, levelId: 60, estimatedTss: null, variationIndex: n, familyId: "fam-vuelta" }));
    const vuelta = lesionSinCarrera({ status: "recuperandose" }, { etapa: "vuelta", restrictions: [], solo_aviso: [], vuelta_family_id: "fam-vuelta", vuelta_peldano_inicial: 1, vuelta_ritmo: 1 });
    const m = adaptarLasSesiones(
      entrada({
        lesiones: [vuelta],
        catalogo: { ...entrada().catalogo, index: indice(fam) },
        sesiones: ["2026-10-27", "2026-10-29", "2026-10-31"].map((f, i) => ses({ clave: `v${i}`, fecha: f, zona: "Z2", tipo: "suave", workoutId: 302 })),
      }),
    );
    expect(m.get("v0")!.ajuste.accion).toBe("vuelta");
    expect(m.get("v1")!.ajuste.accion).toBe("vuelta");
    expect(m.get("v2")!.ajuste.accion).not.toBe("vuelta");
  });
});

describe("resultadoPorLesion · decisionDesdeFuera · registro", () => {
  it("una alternativa que ya no existe no escribe nada", () => {
    const l = adaptarLasSesiones(entrada({ sesiones: [ses()] })).get("s1")!;
    expect(resultadoPorLesion({ tipo: "alternativa", id: "no-existe" }, l.ajuste, l.original)).toBeNull();
  });

  it("sanea lo que llega del navegador", () => {
    expect(decisionDesdeFuera({ tipo: "aceptar", extra: 1 })).toEqual({ tipo: "aceptar" });
    expect(decisionDesdeFuera({ tipo: "alternativa", id: "x" })).toEqual({ tipo: "alternativa", id: "x" });
    expect(decisionDesdeFuera({ tipo: "como_el_grupo" })).toBeNull();
    expect(decisionDesdeFuera("aceptar")).toBeNull();
  });

  it("registra el antes y el después; «sin adaptar» no se registra", () => {
    const l = adaptarLasSesiones(entrada({ sesiones: [ses()] })).get("s1")!;
    const r = registroDeLinea(l, { athleteId: "ana", fecha: "2026-10-28", assignmentId: "as1", microcycleId: "mc1" })!;
    expect(r).toMatchObject({
      injury_id: "inj",
      athlete_id: "ana",
      stage_id: "e1",
      assignment_id: "as1",
      accion: "sustituir",
      antes: { workoutId: 304, disciplina: "carrera", microcycleId: "mc1" },
      despues: { workoutId: 204, disciplina: "ciclismo" },
    });
    const igual = adaptarLasSesiones(entrada({ sesiones: [ses()], decisiones: new Map([["s1", { tipo: "sin_adaptar" }]]) })).get("s1")!;
    expect(registroDeLinea(igual, { athleteId: "ana", fecha: "2026-10-28", assignmentId: "as1", microcycleId: "mc1" })).toBeNull();
  });

  it("lunesDe", () => {
    expect(lunesDe("2026-10-28")).toBe("2026-10-26");
    expect(lunesDe("2026-11-01")).toBe("2026-10-26");
    expect(lunesDe("2026-10-26")).toBe("2026-10-26");
  });
});

describe("su sesión de texto (elegir)", () => {
  const texto = "Carrera\n12' Z1\n2x(3x100Z8 r=2')R=5'Z1\n10' suaves";
  it("no hay ninguna por defecto, ni con plan de gestión; lo elegido es lo que se escribe", () => {
    const base = { clave: "k", fecha: "2026-10-28", disciplina: "carrera", zona: null, tipo: "series" as const, duracionS: 3000, workoutId: null, titulo: texto, peldano: null };
    const l = adaptarLasSesiones(entrada({ sesiones: [base] })).get("k")!;
    expect(l.ajuste.accion).toBe("elegir");
    expect(l.decision).toBeNull();
    expect(l.resultado).toBeNull();
    expect(resultadoPorLesion({ tipo: "aceptar" }, l.ajuste, l.original)).toBeNull();
    const r = resultadoPorLesion({ tipo: "alternativa", id: "trasladar" }, l.ajuste, l.original);
    expect(r).toMatchObject({ tipo: "poner", accion: "sustituir", workoutId: null, disciplina: "ciclismo" });
    expect(r && r.tipo === "poner" && r.titulo?.startsWith("Ciclismo\n24' Z1\n2x(3x")).toBe(true);
  });
});

describe("la vista de cada opción lleva su deporte (para la pantalla, sin leer la cabecera del texto)", () => {
  it("trasladar → ciclismo; quitar → null", () => {
    const base = { clave: "k", fecha: "2026-10-28", disciplina: "carrera", zona: null, tipo: "series" as const, duracionS: 3000, workoutId: null, titulo: "Carrera\n12' Z1\n2x(3x100Z8 r=2')R=5'Z1\n10' suaves", peldano: null };
    const l = adaptarLasSesiones(entrada({ sesiones: [base] })).get("k")!;
    const v =vistaPorLesion(l.ajuste, l.decision, l.elegida, l.resultado, () => null);
    expect(v.alternativas.map((x) => [x.id, x.disciplina])).toEqual([
      ["trasladar", "ciclismo"],
      ["quitar", null],
    ]);
  });
});
