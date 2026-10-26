import { describe, expect, it } from "vitest";

import { shiftIso } from "@/lib/periodization/utils";
import {
  alternarSemana,
  dividirBloque,
  moverLimite,
  ponerCasilla,
  ponerSubidaPorSemana,
  cambiarFin,
  unirConSiguiente,
  type BorradorDelMapa,
} from "./borrador";
import { borradorDesdeGuardado, planificarCambios, tiposDeSemanaDelBorrador, type EstructuraGuardada } from "./cambios-de-bloques";
import { esSemanaDeDescarga } from "./descargas";

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

/** Un plan guardado: 3 bloques (4 + 4 + 2 semanas) desde el 19-oct, con huecos en la semana 2. */
function guardado(): EstructuraGuardada {
  const mesos = [
    { id: "m1", semanas: 4, fase: "base" },
    { id: "m2", semanas: 4, fase: "especifico" },
    { id: "m3", semanas: 2, fase: "descarga" },
  ];
  const bloques: EstructuraGuardada["bloques"] = [];
  const semanas: EstructuraGuardada["semanas"] = [];
  let lunes = "2026-10-19";
  for (const m of mesos) {
    const inicio = lunes;
    for (let k = 0; k < m.semanas; k++) {
      semanas.push({ id: `s-${lunes}`, lunes, mesocycle_id: m.id, microcycle_type: "CARGA", huecos: lunes === "2026-10-26" ? 2 : 0 });
      lunes = shiftIso(lunes, 7);
    }
    bloques.push({ id: m.id, inicio, fin: shiftIso(lunes, -1), phase_code: m.fase, objetivo: null, horas: null, tipos: {} });
  }
  return { inicio: "2026-10-19", fin: shiftIso(lunes, -1), bloques, semanas };
}

describe("del plan guardado al borrador", () => {
  it("un bloque por mesociclo, con su id y su fase guardada como pista (no en las casillas)", () => {
    const b = borradorDesdeGuardado(guardado());
    expect(b.inicio).toBe("2026-10-19");
    expect(b.bloques.map((x) => [x.id, x.semanas, x.fase_sugerida])).toEqual([
      ["m1", 4, "base"],
      ["m2", 4, "especifico"],
      ["m3", 2, "descarga"],
    ]);
    expect(b.bloques.every((x) => Object.keys(x.tipos).length === 0)).toBe(true);
  });

  it("sin tocar nada no hay cambios", () => {
    const g = guardado();
    const c = planificarCambios(g, borradorDesdeGuardado(g), null);
    expect(c.sinCambios).toBe(true);
    expect(c.frases).toEqual([]);
  });
});

describe("la subida por semana de carga del plan (26-oct-2026)", () => {
  it("del guardado al borrador y vuelta: la del plan viaja; sin ella no aparece la clave", () => {
    expect(borradorDesdeGuardado(guardado())).not.toHaveProperty("subida_por_semana");
    expect(borradorDesdeGuardado({ ...guardado(), subida_por_semana: 0.065 }).subida_por_semana).toBe(0.065);
  });

  it("ponerla: redondeada, null la quita, fuera de 0-15 % no vale, la misma devuelve el mismo borrador", () => {
    const b = borradorDesdeGuardado(guardado());
    expect(ok(ponerSubidaPorSemana(b, 0.13000001)).subida_por_semana).toBe(0.13);
    expect(ok(ponerSubidaPorSemana(ok(ponerSubidaPorSemana(b, 0.13)), null))).not.toHaveProperty("subida_por_semana");
    expect(ponerSubidaPorSemana(b, 0.2).ok).toBe(false);
    expect(ponerSubidaPorSemana(b, -0.01).ok).toBe(false);
    expect(ok(ponerSubidaPorSemana(b, null))).toBe(b);
  });

  it("cambiarla es un cambio del plan (con su frase) que no toca ningún tipo de semana", () => {
    const g = guardado();
    const c = planificarCambios(g, ok(ponerSubidaPorSemana(borradorDesdeGuardado(g), 0.065)), 3);
    expect(c.subidaPorSemana).toEqual({ valor: 0.065 });
    expect(c.frases).toEqual(["Subida por semana de carga: la tuya (4 %) → 6,5 %."]);
    expect(c.tiposDeSemana).toEqual(planificarCambios(g, borradorDesdeGuardado(g), 3).tiposDeSemana);
    expect(c.sinCambios).toBe(false);
    const vuelta = planificarCambios({ ...g, subida_por_semana: 0.065 }, borradorDesdeGuardado(g), 3);
    expect(vuelta.subidaPorSemana).toEqual({ valor: null });
    const igual = planificarCambios({ ...g, subida_por_semana: 0.065 }, borradorDesdeGuardado({ ...g, subida_por_semana: 0.065 }), 3);
    expect(igual.subidaPorSemana).toBeUndefined();
  });
});

describe("el plan de cambios", () => {
  it("mover un límite REASIGNA la semana (conserva su id y sus huecos) y recalcula el tipo solo en los bloques que cambian", () => {
    const g = guardado();
    const b = ok(moverLimite(borradorDesdeGuardado(g), 0, 1)); // m1 5 sem, m2 3 sem
    const c = planificarCambios(g, b, 3);
    expect(c.semanasQueSeMueven).toEqual([{ id: "s-2026-11-16", lunes: "2026-11-16", a: "m1" }]);
    expect(c.semanasNuevas).toEqual([]);
    expect(c.semanasQueSeQuitan).toEqual([]);
    expect(c.bloquesQueSeQuitan).toEqual([]);
    expect(c.bloques.find((x) => x.clave === "m1")).toMatchObject({ inicio: "2026-10-19", fin: "2026-11-22" });
    expect(c.frases.some((f) => f.includes("Bloque 1") || f.includes("«Bloque 1»"))).toBe(true);
    // m3 no cambia: ninguna de sus semanas recalcula su tipo.
    expect(c.tiposDeSemana.some((t) => t.lunes >= "2026-12-14")).toBe(false);
    expect(c.bloqueos).toEqual([]);
  });

  it("dividir crea un bloque nuevo y le pasa sus semanas; unir quita uno y sus semanas pasan al otro", () => {
    const g = guardado();
    const d = ok(dividirBloque(borradorDesdeGuardado(g), 1, 2));
    const c = planificarCambios(g, d, null);
    const nuevo = c.bloques.find((x) => !x.existe)!;
    expect(nuevo.inicio).toBe("2026-11-30");
    expect(c.semanasQueSeMueven.map((s) => s.a)).toEqual([nuevo.clave, nuevo.clave]);
    expect(c.frases.some((f) => /^Nuevo bloque «Bloque 3»: 30 nov/.test(f))).toBe(true);

    const u = ok(unirConSiguiente(borradorDesdeGuardado(g), 1));
    const cu = planificarCambios(g, u, null);
    expect(cu.bloquesQueSeQuitan).toEqual(["m3"]);
    expect(cu.semanasQueSeMueven.map((s) => s.a)).toEqual(["m2", "m2"]);
    expect(cu.frases.some((f) => f.startsWith("Se quita"))).toBe(true);
  });

  it("alargar añade semanas; acortar quita semanas vacías y NO las que tienen huecos", () => {
    const g = guardado();
    const largo = ok(cambiarFin(borradorDesdeGuardado(g), "2027-01-10"));
    const cl = planificarCambios(g, largo, null);
    expect(cl.semanasNuevas.map((s) => s.lunes)).toEqual(["2026-12-28", "2027-01-04"]);
    expect(cl.semanasNuevas.every((s) => s.a === "m3")).toBe(true);
    expect(cl.fin).toBe("2027-01-10");

    const corto = ok(cambiarFin(borradorDesdeGuardado(g), "2026-11-22"));
    const cc = planificarCambios(g, corto, null);
    expect(cc.bloqueos).toEqual([]);
    expect(cc.bloquesQueSeQuitan).toEqual(["m3"]);
    expect(cc.semanasQueSeQuitan).toHaveLength(5);

    const muyCorto = ok(cambiarFin(borradorDesdeGuardado(g), "2026-10-25"));
    const cm = planificarCambios(g, muyCorto, null);
    expect(cm.bloqueos).toHaveLength(1);
    expect(cm.bloqueos[0]).toMatch(/26 oct.*2 huecos/);
  });

  it("las casillas que cambian se escriben y se cuentan en sus palabras", () => {
    const g = guardado();
    let b = borradorDesdeGuardado(g);
    b = ok(ponerCasilla(b, 0, "carrera", { zona_foco: "Z5" }));
    b = ok(ponerCasilla(b, 0, "natacion", { carga: "sin_carga" }));
    const c = planificarCambios(g, b, null);
    expect(c.casillas).toHaveLength(1);
    expect(c.casillas[0]!.clave).toBe("m1");
    expect(c.frases).toContain("  Carrera en «Bloque 1»: en blanco → Z5.");
    expect(c.frases).toContain("  Natación en «Bloque 1»: en blanco → sin carga, solo rodajes.");
    expect(c.semanasQueSeMueven).toEqual([]);
  });

  it("deshacer: planificar de vuelta al borrador de antes deja todo como estaba", () => {
    const g = guardado();
    const antes = borradorDesdeGuardado(g);
    const despues: BorradorDelMapa = ok(moverLimite(ok(dividirBloque(antes, 1, 2)), 0, 1));
    const ida = planificarCambios(g, despues, null);
    // Simula la BD tras la ida.
    const idDe = new Map(ida.bloques.map((x) => [x.clave, x.existe ? x.clave : `nuevo-${x.order_index}`] as const));
    const g2: EstructuraGuardada = {
      inicio: ida.inicio,
      fin: ida.fin,
      bloques: ida.bloques.map((x) => ({ id: idDe.get(x.clave)!, inicio: x.inicio, fin: x.fin, phase_code: x.phase_code, objetivo: x.objetivo, horas: x.horas, tipos: {} })),
      semanas: g.semanas.map((s) => {
        const m = ida.semanasQueSeMueven.find((x) => x.id === s.id);
        return m ? { ...s, mesocycle_id: idDe.get(m.a)! } : s;
      }),
    };
    const vuelta = planificarCambios(g2, antes, null);
    expect(vuelta.bloquesQueSeQuitan).toEqual(["nuevo-2"]);
    const final = g2.semanas.map((s) => {
      const m = vuelta.semanasQueSeMueven.find((x) => x.id === s.id);
      return m ? m.a : s.mesocycle_id;
    });
    expect(final).toEqual(g.semanas.map((s) => s.mesocycle_id));
  });
});

/**
 * El riesgo del 14-oct-2026: al guardar cambios de bloques el tipo de semana
 * se recalcula en los bloques que cambian y podía pisar uno puesto A MANO en
 * la Foto (`microcycles.microcycle_type`, la misma columna). Una semana con un
 * tipo distinto del que da el patrón de su bloque guardado se conserva, salvo
 * que cambie de bloque o que él la pase en el mapa de carga a descarga.
 */
describe("el tipo de semana puesto a mano en la Foto", () => {
  const CICLO = 3;

  /** El plan guardado con el tipo de cada semana como sale del patrón de su bloque. */
  function guardadoDelPatron(): EstructuraGuardada {
    const g = guardado();
    const { semanas_a_mano: _sinAMano, ...base } = borradorDesdeGuardado(g, CICLO);
    void _sinAMano;
    const tipos = tiposDeSemanaDelBorrador(base, CICLO);
    return { ...g, semanas: g.semanas.map((s) => ({ ...s, microcycle_type: tipos.get(s.lunes)! })) };
  }

  /** Pone a mano (como la Foto) el tipo de la semana del lunes `lunes`. */
  function aMano(g: EstructuraGuardada, lunes: string, tipo: string): EstructuraGuardada {
    return { ...g, semanas: g.semanas.map((s) => (s.lunes === lunes ? { ...s, microcycle_type: tipo } : s)) };
  }

  /** Otro tipo de la misma clase (carga o descarga) que `t`: lo que la Foto deja poner. */
  function otroDeLaMismaClase(t: string): string {
    if (t === "REC") return "AJUSTE";
    if (t === "AJUSTE" || t === "RECU") return "REC";
    return t === "IMPACTO" ? "CARGA" : "IMPACTO";
  }

  it("sin tocar nada no hay cambios, aunque haya semanas con el tipo puesto a mano", () => {
    const base = guardadoDelPatron();
    const g = aMano(base, "2026-11-23", otroDeLaMismaClase(base.semanas.find((s) => s.lunes === "2026-11-23")!.microcycle_type!));
    const c = planificarCambios(g, borradorDesdeGuardado(g, CICLO), CICLO);
    expect(c.sinCambios).toBe(true);
    expect(c.tiposDeSemana).toEqual([]);
  });

  it("un bloque que cambia de fechas NO pisa la semana puesta a mano que se queda en él", () => {
    const base = guardadoDelPatron();
    // m2 (16-nov … 13-dic): la semana del 23-nov tiene un tipo puesto a mano en la Foto.
    const manual = otroDeLaMismaClase(base.semanas.find((s) => s.lunes === "2026-11-23")!.microcycle_type!);
    const g = aMano(base, "2026-11-23", manual);
    // m1 crece una semana: m2 empieza el 23-nov y su ciclo se recuenta desde ahí.
    const movido = ok(moverLimite(borradorDesdeGuardado(g, CICLO), 0, 1));
    // Sin la regla, el recálculo pondría otro tipo en esa semana:
    expect(tiposDeSemanaDelBorrador(movido, CICLO).get("2026-11-23")).not.toBe(manual);
    const c = planificarCambios(g, movido, CICLO);
    expect(c.semanasQueSeMueven.map((s) => s.lunes)).toEqual(["2026-11-16"]);
    expect(c.tiposDeSemana.some((t) => t.lunes === "2026-11-23")).toBe(false);
    expect(c.frases).toContain("1 semana con el tipo puesto a mano lo conserva.");
    // Las demás semanas de m2, que no están a mano, sí se recalculan.
    const despues = tiposDeSemanaDelBorrador(movido, CICLO);
    for (const s of g.semanas.filter((x) => x.mesocycle_id === "m2" && x.lunes > "2026-11-23")) {
      const t = c.tiposDeSemana.find((x) => x.lunes === s.lunes);
      if (despues.get(s.lunes) !== s.microcycle_type) expect(t?.tipo).toBe(despues.get(s.lunes));
    }
  });

  it("la semana puesta a mano que CAMBIA de bloque sí se recalcula", () => {
    const base = guardadoDelPatron();
    const g = aMano(base, "2026-11-16", "AJUSTE");
    const movido = ok(moverLimite(borradorDesdeGuardado(g, CICLO), 0, 1)); // el 16-nov pasa de m2 a m1
    const nuevo = tiposDeSemanaDelBorrador(movido, CICLO).get("2026-11-16")!;
    expect(nuevo).not.toBe("AJUSTE");
    const c = planificarCambios(g, movido, CICLO);
    expect(c.semanasQueSeMueven).toEqual([{ id: "s-2026-11-16", lunes: "2026-11-16", a: "m1" }]);
    expect(c.tiposDeSemana).toContainEqual({ lunes: "2026-11-16", tipo: nuevo });
  });

  it("si él la pasa en el mapa de carga a descarga (o al revés), se escribe lo que él puso", () => {
    const base = guardadoDelPatron();
    const t = base.semanas.find((s) => s.lunes === "2026-11-23")!.microcycle_type!;
    const g = aMano(base, "2026-11-23", otroDeLaMismaClase(t));
    const b = ok(alternarSemana(borradorDesdeGuardado(g, CICLO), "2026-11-23", esSemanaDeDescarga(t)));
    const c = planificarCambios(g, b, CICLO);
    expect(c.tiposDeSemana).toEqual([{ lunes: "2026-11-23", tipo: esSemanaDeDescarga(t) ? "CARGA" : "REC" }]);
    expect(c.frases).toContain(`Semana del 23 nov: ${esSemanaDeDescarga(t) ? "carga" : "descarga"}.`);
  });
});
