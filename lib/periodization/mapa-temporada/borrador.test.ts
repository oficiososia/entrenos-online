import { describe, expect, it } from "vitest";

import {
  aBloquesDelMotor,
  alternarSemana,
  baseDeLaPropuesta,
  borradorSinTrabajo,
  borradorEnBlanco,
  cambiarFin,
  cambiarInicio,
  cambiarSemanas,
  dividirBloque,
  erroresDelBorrador,
  estadoDeCasilla,
  faseParaGuardar,
  finDeBloque,
  finDelBorrador,
  finEnCarrera,
  inicioDeBloque,
  inicioTrasCarrera,
  moverLimite,
  ponerCasilla,
  ponerHorasDeSemana,
  proponerBorrador,
  semanasEntre,
  semanasTotales,
  textoCortoDeCasilla,
  textoDeCasilla,
  unirConSiguiente,
  usarFaseSugerida,
  type BorradorDelMapa,
} from "./borrador";
import { calcularMapaTemporada, type EntradaMapaTemporada } from "./mapa-temporada";

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

const BASE = ok(borradorEnBlanco("2026-10-19", "2027-01-31")); // 15 semanas

describe("el borrador del mapa: fechas", () => {
  it("un bloque en blanco de lunes a domingo, en semanas enteras", () => {
    expect(BASE.inicio).toBe("2026-10-19");
    expect(BASE.bloques).toHaveLength(1);
    expect(semanasTotales(BASE)).toBe(15);
    expect(finDelBorrador(BASE)).toBe("2027-01-31");
    expect(BASE.bloques[0]!.tipos).toEqual({});
  });

  it("una fecha a mitad de semana se lleva a su lunes y a su domingo", () => {
    expect(semanasEntre("2026-10-22", "2026-11-04")).toBe(3);
    const b = ok(borradorEnBlanco("2026-10-22", "2026-11-04"));
    expect(b.inicio).toBe("2026-10-19");
    expect(finDelBorrador(b)).toBe("2026-11-08");
  });

  it("empezar tras una carrera es el lunes siguiente; acabar en una, el domingo de su semana", () => {
    expect(inicioTrasCarrera("2027-01-30")).toBe("2027-02-01");
    expect(finEnCarrera("2027-01-30")).toBe("2027-01-31");
  });

  it("no acepta un fin antes del inicio ni más de 52 semanas", () => {
    expect(borradorEnBlanco("2026-10-19", "2026-10-01").ok).toBe(false);
    expect(borradorEnBlanco("2026-10-19", "2028-01-01").ok).toBe(false);
  });
});

describe("el borrador del mapa: gestos sobre los límites", () => {
  it("dividir: el primero se queda con su id y sus casillas; el segundo, nuevo y con copia", () => {
    const conId: BorradorDelMapa = { ...BASE, bloques: [{ ...BASE.bloques[0]!, id: "m1", clave: "m1", objetivo: "Base" }] };
    const conCasilla = ok(ponerCasilla(conId, 0, "carrera", { zona_foco: "Z5" }));
    const d = ok(dividirBloque(conCasilla, 0, 6));
    expect(d.bloques.map((b) => b.semanas)).toEqual([6, 9]);
    expect(d.bloques[0]!.id).toBe("m1");
    expect(d.bloques[1]!.id).toBeNull();
    expect(d.bloques[1]!.objetivo).toBeNull();
    expect(d.bloques[1]!.tipos.carrera).toEqual(d.bloques[0]!.tipos.carrera);
    expect(d.bloques[1]!.tipos.carrera).not.toBe(d.bloques[0]!.tipos.carrera);
    expect(inicioDeBloque(d, 1)).toBe("2026-11-30");
    expect(finDeBloque(d, 0)).toBe("2026-11-29");
    expect(semanasTotales(d)).toBe(15);
    expect(dividirBloque(d, 0, 6).ok).toBe(false);
  });

  it("mover el límite y cambiar semanas no cambian el fin; en el último bloque, sí", () => {
    const d = ok(dividirBloque(BASE, 0, 5));
    const m = ok(moverLimite(d, 0, 2));
    expect(m.bloques.map((b) => b.semanas)).toEqual([7, 8]);
    expect(moverLimite(m, 0, 8).ok).toBe(false);
    const c = ok(cambiarSemanas(m, 0, 4));
    expect(c.bloques.map((b) => b.semanas)).toEqual([4, 11]);
    const largo = ok(cambiarSemanas(c, 1, 13));
    expect(semanasTotales(largo)).toBe(17);
    expect(finDelBorrador(largo)).toBe("2027-02-14");
  });

  it("unir: gana el primero", () => {
    const d = ok(dividirBloque(BASE, 0, 5));
    const conNombre = { ...d, bloques: [{ ...d.bloques[0]!, objetivo: "Base 1" }, { ...d.bloques[1]!, objetivo: "Base 2" }] };
    const u = ok(unirConSiguiente(conNombre, 0));
    expect(u.bloques).toHaveLength(1);
    expect(u.bloques[0]!.objetivo).toBe("Base 1");
    expect(u.bloques[0]!.semanas).toBe(15);
    expect(unirConSiguiente(u, 0).ok).toBe(false);
  });

  it("mover el inicio y el fin quita semanas de los bloques de los extremos (y bloques enteros)", () => {
    const d = ok(dividirBloque(ok(dividirBloque(BASE, 0, 2)), 1, 3)); // 2 + 3 + 10
    const antes = ok(cambiarInicio(d, "2026-10-05"));
    expect(antes.inicio).toBe("2026-10-05");
    expect(antes.bloques.map((b) => b.semanas)).toEqual([4, 3, 10]);
    const despues = ok(cambiarInicio(d, "2026-11-09")); // −3 semanas: el primero (2) entero y 1 del segundo
    expect(despues.bloques.map((b) => b.semanas)).toEqual([2, 10]);
    const corto = ok(cambiarFin(d, "2026-12-20")); // 9 semanas
    expect(corto.bloques.map((b) => b.semanas)).toEqual([2, 3, 4]);
    expect(cambiarFin(d, "2026-10-01").ok).toBe(false);
  });
});

describe("el borrador del mapa: casillas", () => {
  it("tres estados: ausente = en blanco, null = no entra, con algo = a mano; vaciarla la deja en blanco", () => {
    let b = ok(ponerCasilla(BASE, 0, "natacion", { zona_foco: "Z4", carga: "sin_carga" }));
    b = ok(ponerCasilla(b, 0, "gimnasio", null));
    expect(estadoDeCasilla(b.bloques[0]!.tipos, "natacion")).toBe("a_mano");
    expect(estadoDeCasilla(b.bloques[0]!.tipos, "ciclismo")).toBe("en_blanco");
    expect(estadoDeCasilla(b.bloques[0]!.tipos, "gimnasio")).toBe("no_entra");
    expect(textoDeCasilla(b.bloques[0]!.tipos, "natacion")).toBe("Z4 · sin carga, solo rodajes");
    expect(textoDeCasilla(b.bloques[0]!.tipos, "gimnasio")).toBe("no entra");
    expect(textoCortoDeCasilla(b.bloques[0]!.tipos, "natacion")).toBe("Z4 · sin carga");
    expect(textoCortoDeCasilla(b.bloques[0]!.tipos, "ciclismo")).toBe("");
    expect(textoCortoDeCasilla(b.bloques[0]!.tipos, "gimnasio")).toBe("—");
    const vacia = ok(ponerCasilla(b, 0, "natacion", { fase: null, zona_foco: null, carga: null, nota: "  " }));
    expect("natacion" in vacia.bloques[0]!.tipos).toBe(false);
  });

  it("varias zonas de foco: «Base · Z5 + Z7», ordenadas y sin repetir; una sola se guarda como siempre", () => {
    let b = ok(ponerCasilla(BASE, 0, "carrera", { fase: "base", zona_foco: ["Z7", "Z5", "Z7"] }));
    expect(b.bloques[0]!.tipos.carrera).toMatchObject({ zona_foco: ["Z5", "Z7"] });
    expect(textoCortoDeCasilla(b.bloques[0]!.tipos, "carrera")).toBe("Base · Z5 + Z7");
    expect(textoDeCasilla(b.bloques[0]!.tipos, "carrera")).toBe("Base · Z5 + Z7");
    b = ok(ponerCasilla(b, 0, "carrera", { fase: "base", zona_foco: ["Z5"] }));
    expect(b.bloques[0]!.tipos.carrera).toMatchObject({ zona_foco: "Z5" });
    expect(textoCortoDeCasilla(b.bloques[0]!.tipos, "carrera")).toBe("Base · Z5");
    b = ok(ponerCasilla(b, 0, "carrera", { zona_foco: [] }));
    expect("carrera" in b.bloques[0]!.tipos).toBe(false);
  });

  it("usar la fase sugerida la pone en los tres deportes de resistencia que entran, y conserva lo demás", () => {
    let b: BorradorDelMapa = { ...BASE, bloques: [{ ...BASE.bloques[0]!, fase_sugerida: "especifico" }] };
    b = ok(ponerCasilla(b, 0, "carrera", { zona_foco: "Z5" }));
    b = ok(ponerCasilla(b, 0, "natacion", null));
    const u = ok(usarFaseSugerida(b, 0));
    expect(u.bloques[0]!.tipos.natacion).toBeNull();
    expect(u.bloques[0]!.tipos.ciclismo).toEqual({ fase: "especifico" });
    expect(u.bloques[0]!.tipos.carrera).toMatchObject({ fase: "especifico", zona_foco: "Z5" });
    expect(u.bloques[0]!.tipos.gimnasio).toBeUndefined();
  });

  it("la fase que se guarda: la más puesta, si no la sugerida, si no base", () => {
    const x = BASE.bloques[0]!;
    expect(faseParaGuardar(x)).toBe("base");
    expect(faseParaGuardar({ ...x, fase_sugerida: "pico" })).toBe("pico");
    expect(
      faseParaGuardar({
        ...x,
        fase_sugerida: "pico",
        tipos: { natacion: { fase: "mantenimiento" }, ciclismo: { fase: "especifico" }, carrera: { fase: "especifico" } },
      }),
    ).toBe("especifico");
  });

  it("no se puede guardar un bloque en el que no entra ningún deporte", () => {
    const b: BorradorDelMapa = {
      ...BASE,
      bloques: [{ ...BASE.bloques[0]!, tipos: { natacion: null, ciclismo: null, carrera: null, gimnasio: null } }],
    };
    expect(erroresDelBorrador(b)).toHaveLength(1);
    expect(erroresDelBorrador(BASE)).toEqual([]);
  });
});

describe("la propuesta del motor como borrador", () => {
  it("límites y fases de la doctrina como PISTA; las casillas, en blanco", () => {
    const p = ok(proponerBorrador({ inicio: "2026-10-19", fin: "2027-01-31", distancia: "sprint", ciclo: 3 }));
    expect(semanasTotales(p)).toBe(15);
    expect(p.bloques.length).toBeGreaterThan(1);
    expect(p.bloques.every((b) => Object.keys(b.tipos).length === 0)).toBe(true);
    expect(p.bloques.every((b) => b.fase_sugerida != null)).toBe(true);
    expect(p.bloques[p.bloques.length - 1]!.fase_sugerida).toBe("descarga");
  });
});

describe("«Proponer bloques» solo sobre un mapa sin trabajo suyo", () => {
  it("en blanco o recién propuesto: sin trabajo", () => {
    expect(borradorSinTrabajo(BASE)).toBe(true);
    expect(borradorSinTrabajo(ok(proponerBorrador({ inicio: "2026-10-19", fin: "2027-01-31", ciclo: 3 })))).toBe(true);
  });

  it("una casilla, un «no entra», un nombre, horas, una descarga o una semana a mano ya son trabajo", () => {
    const x = BASE.bloques[0]!;
    expect(borradorSinTrabajo(ok(ponerCasilla(BASE, 0, "carrera", { zona_foco: "Z5" })))).toBe(false);
    expect(borradorSinTrabajo(ok(ponerCasilla(BASE, 0, "gimnasio", null)))).toBe(false);
    expect(borradorSinTrabajo({ ...BASE, bloques: [{ ...x, objetivo: "Base 1" }] })).toBe(false);
    expect(borradorSinTrabajo({ ...BASE, bloques: [{ ...x, objetivo: "   " }] })).toBe(true);
    expect(borradorSinTrabajo({ ...BASE, bloques: [{ ...x, horas_semana: 10 }] })).toBe(false);
    expect(borradorSinTrabajo({ ...BASE, bloques: [{ ...x, patron: "3+1" }] })).toBe(false);
    expect(borradorSinTrabajo({ ...BASE, semanas_a_mano: { "2026-10-26": "REC" } })).toBe(false);
  });

  it("dice en qué se basa antes de pulsar", () => {
    expect(
      baseDeLaPropuesta({ carrera: { nombre: "Liga · Cto. España Duatlón", fecha: "2027-01-25" }, ciclo: 3, diasAfinamiento: 14 }),
    ).toMatch(/^Para Liga · Cto\. España Duatlón \(A · .+\) · ciclo 3\+1 · afinamiento de 14 días$/);
    expect(baseDeLaPropuesta({ carrera: { nombre: "X", fecha: "2027-01-25" }, ciclo: null, diasAfinamiento: null })).toMatch(
      /ciclo por defecto · afinamiento de la doctrina$/,
    );
    expect(baseDeLaPropuesta({ carrera: null, ciclo: 4, diasAfinamiento: null })).toBe(
      "Sin carrera A al final: base → específico → pico → descarga · ciclo 4+1",
    );
  });
});

describe("el borrador entra en el motor tal cual", () => {
  it("sus bloques son contiguos, con la casilla de cada deporte, y el motor las lee igual", () => {
    let b = ok(dividirBloque(BASE, 0, 6));
    b = ok(ponerCasilla(b, 1, "carrera", { fase: "especifico", zona_foco: "Z5" }));
    b = ok(ponerCasilla(b, 1, "natacion", null));
    const bloques = aBloquesDelMotor(b);
    expect(bloques[0]!.fin).toBe("2026-11-29");
    expect(bloques[1]!.inicio).toBe("2026-11-30");
    const mapa = calcularMapaTemporada({
      bloques,
      carreras: [],
      horas_semana_referencia: 9,
      ciclo_semanas_de_carga: 3,
      ctl_inicial: 40,
      modalidad: "triathlon",
      distancia_referencia: "sprint",
    });
    expect(mapa.semanas).toHaveLength(15);
    expect(mapa.bloques[1]!.casillas.natacion.estado).toBe("no_entra");
    expect(mapa.bloques[1]!.casillas.carrera).toMatchObject({ estado: "definida", fase: "especifico", zona_foco: "Z5" });
    expect(mapa.bloques[0]!.casillas.ciclismo.estado).toBe("en_blanco");
    expect(mapa.semanas.every((s) => s.ctl != null)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Horas de una semana suelta, a mano (18-oct-2026)                            */
/* -------------------------------------------------------------------------- */

describe("horas de una semana suelta puestas a mano", () => {
  // 8 semanas en un bloque de base, 3+1 del grupo: la 4.ª y la 8.ª son descarga.
  const OCHO = ok(borradorEnBlanco("2026-10-19", "2026-12-13"));
  const LUNES = Array.from({ length: 8 }, (_, k) => {
    const d = new Date(Date.UTC(2026, 9, 19 + 7 * k, 12));
    return d.toISOString().slice(0, 10);
  });
  const mapaDe = (b: BorradorDelMapa, extra: Partial<EntradaMapaTemporada> = {}) =>
    calcularMapaTemporada({
      bloques: aBloquesDelMotor(b),
      carreras: [],
      horas_semana_referencia: 10,
      ciclo_semanas_de_carga: 3,
      ctl_inicial: 40,
      ancla: { fecha: "2026-10-18", ctl: 40, atl: 40 },
      modalidad: "triathlon",
      distancia_referencia: "olympic",
      ...extra,
    });
  const tipo = (m: ReturnType<typeof mapaDe>, i: number) => Object.values(m.semanas[i]!.tipos_de_semana)[0];

  it("mandan sobre lo calculado (también sobre la descarga) y no cambian el tipo de semana", () => {
    const antes = mapaDe(OCHO);
    expect(tipo(antes, 3)).toBe("REC");
    const b = ok(ponerHorasDeSemana(OCHO, LUNES[3]!, 12));
    expect(b.horas_a_mano).toEqual({ [LUNES[3]!]: 12 });
    expect(aBloquesDelMotor(b)[0]!.horas_a_mano).toEqual([null, null, null, 12, null, null, null, null]);
    const m = mapaDe(b);
    expect(m.semanas[3]!.horas_total).toBe(12);
    expect(tipo(m, 3)).toBe("REC");
    // La proporción entre deportes es la de lo calculado.
    const r = (s: (typeof m.semanas)[number]) => s.horas.ciclismo / s.horas_total;
    expect(r(m.semanas[3]!)).toBeCloseTo(r(antes.semanas[3]!), 2);
    // Las demás semanas, igual que antes.
    expect(m.semanas[2]!.horas_total).toBe(antes.semanas[2]!.horas_total);
  });

  it("mandan sobre la ENTRADA puesta a mano", () => {
    let b = ok(alternarSemana(OCHO, LUNES[4]!, false)); // carga → descarga a mano
    b = ok(alternarSemana(b, LUNES[4]!, true)); // → ENTRADA
    expect(tipo(mapaDe(b), 4)).toBe("ENTRADA");
    const m = mapaDe(ok(ponerHorasDeSemana(b, LUNES[4]!, 6.5)));
    expect(m.semanas[4]!.horas_total).toBe(6.5);
    expect(tipo(m, 4)).toBe("ENTRADA");
  });

  it("CTL y TSB se recalculan con esas horas desde esa semana (y no antes)", () => {
    const antes = mapaDe(OCHO);
    const m = mapaDe(ok(ponerHorasDeSemana(OCHO, LUNES[1]!, 20)));
    expect(m.semanas[0]!.ctl).toBe(antes.semanas[0]!.ctl);
    expect(m.semanas[1]!.ctl!).toBeGreaterThan(antes.semanas[1]!.ctl!);
    expect(m.semanas[1]!.tsb!).toBeLessThan(antes.semanas[1]!.tsb!);
    expect(m.semanas[1]!.tss).toBeGreaterThan(antes.semanas[1]!.tss);
    expect(m.semanas[5]!.ctl!).toBeGreaterThan(antes.semanas[5]!.ctl!);
  });

  it("vaciar vuelve a lo calculado", () => {
    const con = ok(ponerHorasDeSemana(OCHO, LUNES[2]!, 3));
    const sin = ok(ponerHorasDeSemana(con, LUNES[2]!, null));
    expect(sin.horas_a_mano).toEqual({});
    expect(mapaDe(sin).semanas).toEqual(mapaDe(OCHO).semanas);
  });

  it("las carreras no recortan una semana con las horas puestas a mano", () => {
    // Domingo 29-nov: su afinamiento cae en la semana del 23-nov (LUNES[5]).
    const carreras = [{ nombre: "Liga", fecha: "2026-11-29", prioridad: "A" as const, distancia: "sprint" as const }];
    const sinMano = mapaDe(OCHO, { carreras });
    expect(sinMano.semanas[5]!.horas_total).toBeLessThan(mapaDe(OCHO).semanas[5]!.horas_total);
    const m = mapaDe(ok(ponerHorasDeSemana(OCHO, LUNES[5]!, 9)), { carreras });
    expect(m.semanas[5]!.horas_total).toBe(9);
  });

  it("rango de 0 a 40, a una décima; solo semanas del plan; cuenta como trabajo suyo", () => {
    expect(ponerHorasDeSemana(OCHO, LUNES[0]!, 41).ok).toBe(false);
    expect(ponerHorasDeSemana(OCHO, LUNES[0]!, -1).ok).toBe(false);
    expect(ponerHorasDeSemana(OCHO, "2027-03-01", 8).ok).toBe(false);
    expect(ok(ponerHorasDeSemana(OCHO, LUNES[0]!, 7.26)).horas_a_mano).toEqual({ [LUNES[0]!]: 7.3 });
    expect(ok(ponerHorasDeSemana(OCHO, LUNES[0]!, 0)).horas_a_mano).toEqual({ [LUNES[0]!]: 0 });
    expect(borradorSinTrabajo(OCHO)).toBe(true);
    expect(borradorSinTrabajo(ok(ponerHorasDeSemana(OCHO, LUNES[0]!, 8)))).toBe(false);
  });
});
