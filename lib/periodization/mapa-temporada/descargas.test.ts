import { describe, expect, it } from "vitest";

import { shiftIso } from "@/lib/periodization/utils";
import { mesocycleWeekPlan } from "@/lib/periodization/mesocycle-progression";
import { esBloqueEnBlanco } from "@/lib/periodization/semanas-del-dueno";
import {
  alternarSemana,
  aBloquesDelMotor,
  borradorEnBlanco,
  dividirBloque,
  ponerFactorDescarga,
  ponerPatron,
  type BorradorDelMapa,
} from "./borrador";
import { parsearBorrador } from "./borrador-schema";
import { borradorDesdeGuardado, planificarCambios, tiposDeSemanaDelBorrador, type EstructuraGuardada } from "./cambios-de-bloques";
import { FACTOR_SEMANA_DE_ENTRADA } from "@/lib/periodization/microcycle-type-factors";
import {
  FACTOR_DESCARGA_A_MANO,
  aplicarSemanasAMano,
  claseDeSemana,
  esSemanaDeDescarga,
  siguienteSemanaAMano,
  textoDeSemanaAMano,
  cicloDelPatron,
  patronAGuardar,
  patronDesdeGuardado,
  semanasAManoDesdeGuardado,
} from "./descargas";
import { calcularMapaTemporada } from "./mapa-temporada";

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

const OCHO = ok(borradorEnBlanco("2026-10-19", "2026-12-13")); // 8 semanas, un bloque

function tiposDelMapa(b: BorradorDelMapa, ciclo: number | null): string[] {
  const m = calcularMapaTemporada({
    bloques: aBloquesDelMotor(b),
    carreras: [],
    horas_semana_referencia: 9,
    ciclo_semanas_de_carga: ciclo,
    ctl_inicial: 40,
    modalidad: "triathlon",
    distancia_referencia: "sprint",
  });
  return m.semanas.map((s) => s.tipos_de_semana.carrera ?? "·");
}

describe("el patrón de descarga del bloque", () => {
  it("«sin descarga»: ninguna REC; con patrón, su ciclo; sin patrón, el del grupo", () => {
    expect(cicloDelPatron("sin", 3)).toEqual({ cicloSemanasDeCarga: null, sinDescarga: true });
    expect(cicloDelPatron("2+1", 3)).toEqual({ cicloSemanasDeCarga: 2, sinDescarga: false });
    expect(cicloDelPatron(null, 3)).toEqual({ cicloSemanasDeCarga: 3, sinDescarga: false });
    const sin = mesocycleWeekPlan(8, "base", { sinDescarga: true });
    expect(sin.some((w) => w.type === "REC")).toBe(false);
    expect(sin[7]!.type).toBe("IMPACTO");
  });

  it("el motor del mapa lo usa: 3+1 del grupo, 2+1 o sin descarga en el bloque", () => {
    expect(tiposDelMapa(OCHO, 3).filter((t) => t === "REC")).toHaveLength(2);
    expect(tiposDelMapa(ok(ponerPatron(OCHO, 0, "2+1")), 3).filter((t) => t === "REC").length).toBeGreaterThanOrEqual(2);
    expect(tiposDelMapa(ok(ponerPatron(OCHO, 0, "sin")), 3)).not.toContain("REC");
  });

  it("«sin descarga» se guarda como custom y se lee de vuelta solo si no hay ninguna descarga", () => {
    expect(patronAGuardar("sin")).toBe("custom");
    expect(patronAGuardar("3+1")).toBe("3+1");
    expect(patronAGuardar(null)).toBeNull();
    expect(patronDesdeGuardado("custom", ["CARGA", "IMPACTO"])).toBe("sin");
    expect(patronDesdeGuardado("custom", ["CARGA", "REC"])).toBeNull();
    expect(patronDesdeGuardado("4+1", [])).toBe("4+1");
    expect(patronDesdeGuardado(null, [])).toBeNull();
  });
});

describe("una semana puesta a mano en carga, descarga o entrada", () => {
  it("tocarla recorre lo calculado → lo contrario → ENTRADA → lo calculado", () => {
    const lunes = shiftIso(OCHO.inicio, 7); // 2ª semana: carga
    const a = ok(alternarSemana(OCHO, lunes, false));
    expect(a.semanas_a_mano).toEqual({ [lunes]: "REC" });
    expect(tiposDelMapa(a, 3)[1]).toBe("REC");
    const b = ok(alternarSemana(a, lunes, true));
    expect(b.semanas_a_mano).toEqual({ [lunes]: "ENTRADA" });
    expect(tiposDelMapa(b, 3)[1]).toBe("ENTRADA");
    const c = ok(alternarSemana(b, lunes, false));
    expect(c.semanas_a_mano).toEqual({});
    expect(tiposDelMapa(c, 3)[1]).toBe(tiposDelMapa(OCHO, 3)[1]);
    expect(alternarSemana(OCHO, "2027-05-03", false).ok).toBe(false);
  });

  it("desde una descarga calculada: carga → ENTRADA → la descarga", () => {
    const rec = shiftIso(OCHO.inicio, 21); // 4ª: la descarga del 3+1
    expect(siguienteSemanaAMano(null, true)).toBe("CARGA");
    expect(siguienteSemanaAMano("CARGA", true)).toBe("ENTRADA");
    expect(siguienteSemanaAMano("ENTRADA", true)).toBeNull();
    const a = ok(alternarSemana(OCHO, rec, true));
    const b = ok(alternarSemana(a, rec, true));
    expect(tiposDelMapa(b, 3)[3]).toBe("ENTRADA");
    expect(tiposDelMapa(ok(alternarSemana(b, rec, true)), 3)[3]).toBe("REC");
  });

  it("ENTRADA es carga suave, no descarga, y se nombra en sus palabras", () => {
    expect(esSemanaDeDescarga("ENTRADA")).toBe(false);
    expect(claseDeSemana("ENTRADA")).toBe("entrada");
    expect(claseDeSemana("IMPACTO")).toBe("carga");
    expect(claseDeSemana("AJUSTE")).toBe("descarga");
    expect(textoDeSemanaAMano("ENTRADA")).toBe("entrada");
    expect(textoDeSemanaAMano(null)).toBe("como sale del ciclo");
  });

  it("una semana de ENTRADA lleva el factor de ENTRADA (0,82): menos horas que la carga, más que la descarga", () => {
    const horas = (b: BorradorDelMapa) =>
      calcularMapaTemporada({
        bloques: aBloquesDelMotor(b),
        carreras: [],
        horas_semana_referencia: 9,
        ciclo_semanas_de_carga: 3,
        ctl_inicial: 40,
        modalidad: "triathlon",
        distancia_referencia: "sprint",
      }).semanas.map((s) => s.horas_total);
    // «Sin descarga» y la 5ª semana en ENTRADA: la primera del ciclo siguiente.
    const sin = ok(ponerPatron(OCHO, 0, "sin"));
    const lunes = shiftIso(OCHO.inicio, 28);
    const conEntrada = ok(alternarSemana(ok(alternarSemana(sin, lunes, false)), lunes, true));
    expect(conEntrada.semanas_a_mano).toEqual({ [lunes]: "ENTRADA" });
    expect(tiposDelMapa(conEntrada, 3)[4]).toBe("ENTRADA");
    expect(tiposDelMapa(conEntrada, 3)).not.toContain("REC");
    expect(horas(conEntrada)[4]!).toBeLessThan(horas(sin)[4]!);
    const enDescarga = ok(alternarSemana(sin, lunes, false));
    expect(horas(conEntrada)[4]!).toBeGreaterThan(horas(enDescarga)[4]!);
    expect(aplicarSemanasAMano([{ type: "REC", hoursFactor: 0.55, factorLarga: 0.55 }, { type: "CARGA", hoursFactor: 1.1, factorLarga: 1.1 }], ["ENTRADA", "ENTRADA"])).toEqual([
      { type: "ENTRADA", hoursFactor: FACTOR_SEMANA_DE_ENTRADA, factorLarga: FACTOR_SEMANA_DE_ENTRADA },
      { type: "ENTRADA", hoursFactor: FACTOR_SEMANA_DE_ENTRADA, factorLarga: FACTOR_SEMANA_DE_ENTRADA },
    ]);
  });

  it("baja las horas de esa semana (y las sube si se quita una descarga)", () => {
    const horas = (b: BorradorDelMapa) =>
      calcularMapaTemporada({
        bloques: aBloquesDelMotor(b),
        carreras: [],
        horas_semana_referencia: 9,
        ciclo_semanas_de_carga: 3,
        ctl_inicial: 40,
        modalidad: "triathlon",
        distancia_referencia: "sprint",
      }).semanas.map((s) => s.horas_total);
    const antes = horas(OCHO);
    const lunes = shiftIso(OCHO.inicio, 7);
    expect(horas(ok(alternarSemana(OCHO, lunes, false)))[1]!).toBeLessThan(antes[1]!);
    const rec = shiftIso(OCHO.inicio, 21); // 4ª: la descarga del 3+1
    expect(horas(ok(alternarSemana(OCHO, rec, true)))[3]!).toBeGreaterThan(antes[3]!);
  });

  it("aplicarSemanasAMano: una descarga a mano vale lo que la REC de su ciclo (factorDeDescarga × media de las cargas de delante)", () => {
    // Antes copiaba el factor de la REC del bloque (o 0,55). Desde el
    // 17-oct-2026 usa la MISMA función que `mesocycleWeekPlan`
    // (factor-de-descarga.ts): sin cargas delante, `FACTOR_DESCARGA_A_MANO`
    // (0,70, el 3+1 por defecto); con N cargas delante, factorDeDescarga(N) ×
    // su media.
    const plan = [
      { type: "CARGA" as const, hoursFactor: 0.9, factorLarga: 0.9 },
      { type: "IMPACTO" as const, hoursFactor: 1.1, factorLarga: 1.1 },
      { type: "REC" as const, hoursFactor: 0.5, factorLarga: 0.5 },
    ];
    expect(FACTOR_DESCARGA_A_MANO).toBe(0.7);
    expect(aplicarSemanasAMano(plan, ["REC", null, "CARGA"])).toEqual([
      { type: "REC", hoursFactor: 0.7, factorLarga: 0.7 },
      { type: "IMPACTO", hoursFactor: 1.1, factorLarga: 1.1 },
      { type: "CARGA", hoursFactor: 1, factorLarga: 1 },
    ]);
    // La IMPACTO a mano en descarga: 1 carga delante (0,9) → 1+1 → 0,80 × 0,9.
    expect(aplicarSemanasAMano(plan, [null, "REC", null])[1]).toEqual({ type: "REC", hoursFactor: 0.72, factorLarga: 0.72 });
    // Con el ajuste del entrenador para el bloque (0,9), acotado a [0,60, 0,95].
    expect(aplicarSemanasAMano(plan, [null, "REC", null], 0.9)[1]).toEqual({ type: "REC", hoursFactor: 0.81, factorLarga: 0.81 });
    expect(aplicarSemanasAMano(plan, ["REC", null, null], 0.3)[0]).toEqual({ type: "REC", hoursFactor: 0.6, factorLarga: 0.6 });
  });
});

describe("guardar y volver a leer", () => {
  /** El plan de 8 semanas guardado tal como lo escribiría «Crear el plan» con el 3+1 del grupo. */
  function guardado(b: BorradorDelMapa, ciclo: number): EstructuraGuardada {
    const tipos = tiposDeSemanaDelBorrador(b, ciclo);
    const semanas = [...tipos.entries()].map(([lunes, t]) => ({ id: `s-${lunes}`, lunes, mesocycle_id: "m1", microcycle_type: t, huecos: 0 }));
    return {
      inicio: b.inicio,
      fin: "2026-12-13",
      bloques: [{ id: "m1", inicio: b.inicio, fin: "2026-12-13", phase_code: "base", objetivo: null, horas: null, tipos: {}, loading_pattern: null }],
      semanas,
    };
  }
  const BASE: BorradorDelMapa = { ...OCHO, bloques: [{ ...OCHO.bloques[0]!, id: "m1", clave: "m1", fase_sugerida: "base" }] };

  it("sin tocar nada no hay cambios", () => {
    const g = guardado(BASE, 3);
    expect(planificarCambios(g, borradorDesdeGuardado(g, 3), 3).sinCambios).toBe(true);
  });

  it("cambiar el patrón reescribe el tipo de sus semanas y lo dice; el loading_pattern va al bloque", () => {
    const g = guardado(BASE, 3);
    const c = planificarCambios(g, ok(ponerPatron(borradorDesdeGuardado(g, 3), 0, "sin")), 3);
    expect(c.frases.some((f) => f.includes("descarga el ciclo del grupo → Sin descarga"))).toBe(true);
    expect(c.bloques[0]!.loading_pattern).toBe("custom");
    expect(c.tiposDeSemana.some((t) => t.tipo === "REC")).toBe(false);
    expect(c.tiposDeSemana.length).toBeGreaterThan(0);
  });

  it("una semana a mano se escribe sola en `microcycle_type` y vuelve como «a mano» al leer", () => {
    const g = guardado(BASE, 3);
    const lunes = shiftIso(BASE.inicio, 7);
    const c = planificarCambios(g, ok(alternarSemana(borradorDesdeGuardado(g, 3), lunes, false)), 3);
    expect(c.tiposDeSemana).toEqual([{ lunes, tipo: "REC" }]);
    expect(c.frases).toContain("Semana del 26 oct: descarga.");
    // Lo guardado, releído: esa semana sale como puesta a mano.
    const g2: EstructuraGuardada = { ...g, semanas: g.semanas.map((s) => (s.lunes === lunes ? { ...s, microcycle_type: "REC" } : s)) };
    expect(borradorDesdeGuardado(g2, 3).semanas_a_mano).toEqual({ [lunes]: "REC" });
    expect(semanasAManoDesdeGuardado(tiposDeSemanaDelBorrador(BASE, 3), [{ lunes, tipo: "IMPACTO" }])).toEqual({});
  });

  it("una semana en ENTRADA se escribe como 'ENTRADA', se lee como a mano y quitarla vuelve a lo del ciclo", () => {
    const g = guardado(BASE, 3);
    const lunes = shiftIso(BASE.inicio, 7);
    const b = ok(alternarSemana(ok(alternarSemana(borradorDesdeGuardado(g, 3), lunes, false)), lunes, true));
    expect(tiposDeSemanaDelBorrador(b, 3).get(lunes)).toBe("ENTRADA");
    const c = planificarCambios(g, b, 3);
    expect(c.tiposDeSemana).toEqual([{ lunes, tipo: "ENTRADA" }]);
    expect(c.frases).toContain("Semana del 26 oct: entrada.");
    const g2: EstructuraGuardada = { ...g, semanas: g.semanas.map((s) => (s.lunes === lunes ? { ...s, microcycle_type: "ENTRADA" } : s)) };
    const leido = borradorDesdeGuardado(g2, 3);
    expect(leido.semanas_a_mano).toEqual({ [lunes]: "ENTRADA" });
    expect(planificarCambios(g2, leido, 3).sinCambios).toBe(true);
    // Un toque más: vuelve a lo que sale del ciclo, y eso se escribe.
    const vuelta = planificarCambios(g2, ok(alternarSemana(leido, lunes, false)), 3);
    expect(vuelta.tiposDeSemana).toEqual([{ lunes, tipo: tiposDeSemanaDelBorrador(BASE, 3).get(lunes) }]);
    // ENTRADA sobre una descarga calculada también es a mano (no es descarga).
    const rec = shiftIso(BASE.inicio, 21);
    expect(semanasAManoDesdeGuardado(tiposDeSemanaDelBorrador(BASE, 3), [{ lunes: rec, tipo: "ENTRADA" }])).toEqual({ [rec]: "ENTRADA" });
  });
});

describe("el porcentaje de la descarga del bloque (17-oct-2026)", () => {
  const horas = (b: BorradorDelMapa) =>
    calcularMapaTemporada({
      bloques: aBloquesDelMotor(b),
      carreras: [],
      horas_semana_referencia: 9,
      ciclo_semanas_de_carga: 3,
      ctl_inicial: 40,
      modalidad: "triathlon",
      distancia_referencia: "sprint",
    }).semanas.map((s) => s.horas_total);

  it("ponerFactorDescarga: lo pone acotado (0,60-0,95), null vuelve a la del ciclo, y lo raro no entra", () => {
    expect(ok(ponerFactorDescarga(OCHO, 0, 0.8)).bloques[0]!.factor_descarga).toBe(0.8);
    expect(ok(ponerFactorDescarga(OCHO, 0, 0.5)).bloques[0]!.factor_descarga).toBe(0.6);
    expect(ok(ponerFactorDescarga(OCHO, 0, 1)).bloques[0]!.factor_descarga).toBe(0.95);
    expect(ok(ponerFactorDescarga(ok(ponerFactorDescarga(OCHO, 0, 0.8)), 0, null)).bloques[0]!.factor_descarga).toBeNull();
    expect(ponerFactorDescarga(OCHO, 0, Number.NaN).ok).toBe(false);
    expect(ponerFactorDescarga(OCHO, 3, 0.8).ok).toBe(false);
    // Sin cambio, el mismo borrador (no cuenta como gesto).
    expect(ok(ponerFactorDescarga(OCHO, 0, null))).toBe(OCHO);
  });

  it("es trabajo suyo (el bloque ya no está «en blanco»), viaja al dividir y cruza el borde (zod) dentro de 0,60-0,95", () => {
    const con = ok(ponerFactorDescarga(OCHO, 0, 0.8));
    expect(esBloqueEnBlanco(OCHO.bloques[0]!)).toBe(true);
    expect(esBloqueEnBlanco(con.bloques[0]!)).toBe(false);
    expect(ok(dividirBloque(con, 0, 4)).bloques.map((x) => x.factor_descarga)).toEqual([0.8, 0.8]);
    const p = parsearBorrador(JSON.parse(JSON.stringify(con)));
    expect(p.ok && p.borrador.bloques[0]!.factor_descarga).toBe(0.8);
    const fuera = JSON.parse(JSON.stringify(con));
    fuera.bloques[0].factor_descarga = 0.5;
    expect(parsearBorrador(fuera).ok).toBe(false);
    fuera.bloques[0].factor_descarga = 1;
    expect(parsearBorrador(fuera).ok).toBe(false);
  });

  it("el mapa lo usa: solo cambian las horas de las semanas de descarga, en proporción", () => {
    const def = horas(OCHO); // 3+1 del grupo en 8 semanas: descargas en la 4.ª y la 8.ª
    const aj = horas(ok(ponerFactorDescarga(OCHO, 0, 0.9)));
    expect(tiposDelMapa(ok(ponerFactorDescarga(OCHO, 0, 0.9)), 3)).toEqual(tiposDelMapa(OCHO, 3));
    def.forEach((h, i) => {
      if (i === 3 || i === 7) expect(aj[i]! / h).toBeCloseTo(0.9 / 0.7, 2);
      else expect(aj[i]).toBe(h);
    });
  });

  it("guardar: va aparte (factoresDeDescarga), no recalcula tipos, lo dice, y se relee", () => {
    const BASE: BorradorDelMapa = { ...OCHO, bloques: [{ ...OCHO.bloques[0]!, id: "m1", clave: "m1", fase_sugerida: "base" }] };
    const tipos = tiposDeSemanaDelBorrador(BASE, 3);
    const g: EstructuraGuardada = {
      inicio: BASE.inicio,
      fin: "2026-12-13",
      bloques: [{ id: "m1", inicio: BASE.inicio, fin: "2026-12-13", phase_code: "base", objetivo: null, horas: null, tipos: {}, loading_pattern: null }],
      semanas: [...tipos.entries()].map(([lunes, t]) => ({ id: `s-${lunes}`, lunes, mesocycle_id: "m1", microcycle_type: t, huecos: 0 })),
    };
    const c = planificarCambios(g, ok(ponerFactorDescarga(borradorDesdeGuardado(g, 3), 0, 0.75)), 3);
    expect(c.factoresDeDescarga).toEqual([{ clave: "m1", factor: 0.75 }]);
    expect(c.bloques[0]!.factor_descarga).toBe(0.75);
    expect(c.tiposDeSemana).toEqual([]);
    expect(c.frases).toEqual(["«Bloque 1»: profundidad de la descarga la del ciclo → 75 %."]);
    expect(c.sinCambios).toBe(false);
    // Releído con la columna: sale en el borrador y sin cambios.
    const g2: EstructuraGuardada = { ...g, bloques: [{ ...g.bloques[0]!, deload_factor: 0.75 }] };
    const leido = borradorDesdeGuardado(g2, 3);
    expect(leido.bloques[0]!.factor_descarga).toBe(0.75);
    expect(planificarCambios(g2, leido, 3).sinCambios).toBe(true);
    // Un bloque NUEVO con porcentaje también lo lleva.
    const nuevo = planificarCambios({ inicio: BASE.inicio, fin: "2026-12-13", bloques: [], semanas: [] }, ok(ponerFactorDescarga(OCHO, 0, 0.8)), 3);
    expect(nuevo.factoresDeDescarga).toEqual([{ clave: OCHO.bloques[0]!.clave, factor: 0.8 }]);
  });
});
