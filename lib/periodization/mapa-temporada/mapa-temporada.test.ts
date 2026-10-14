/**
 * Tests del mapa de temporada. El caso realista es la temporada 2026-27 del
 * grupo Adarraga: las 10 carreras de `docs/calendarios/2027-adarraga.json`
 * (todas A, elegidas por el entrenador el 14-oct-2026) y los 7 bloques del
 * boceto que aprobó, traducidos a los vocabularios del código:
 *   Técnica/Libre/Rodajes → transicion · Base → base · Construcción → especifico ·
 *   Específico → pico · Mantenimiento → mantenimiento ·
 *   Adaptación → aa · Fuerza máxima → mxs · Potencia → conversion.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { computeEventWindow, type EventDistance } from "@/lib/planning/event-windows";
import { rampCapPerWeek } from "@/lib/planning/ctl-objetivo";
import {
  calcularMapaTemporada,
  type BloqueMapa,
  type CarreraMapa,
  type EntradaMapaTemporada,
  type TiposDeBloque,
} from "./mapa-temporada";

/* -------------------------------------------------------------------------- */
/* Fixture: temporada Adarraga                                                 */
/* -------------------------------------------------------------------------- */

interface CarreraJson {
  nombre: string;
  fecha: string;
  fin?: string;
  lugar: string;
  prioridad: "A" | "B" | "C";
  distancia: string;
}

const calendario = JSON.parse(
  readFileSync(path.join(process.cwd(), "docs/calendarios/2027-adarraga.json"), "utf8"),
) as { grupo: CarreraJson[]; subgrupos: CarreraJson[] };

/** Lo que hará el adaptador del modelo de carreras: su distancia → la de event-windows. */
function distancia(d: string): EventDistance {
  if (d === "olimpico") return "olympic";
  if (d === "sprint" || d === "supersprint") return "sprint";
  return "custom";
}

const CARRERAS: CarreraMapa[] = [...calendario.grupo, ...calendario.subgrupos].map((c) => ({
  nombre: c.lugar,
  fecha: c.fecha,
  fin: c.fin ?? null,
  prioridad: c.prioridad,
  distancia: distancia(c.distancia),
}));

function lunesMas(semanas: number): string {
  const d = new Date(Date.UTC(2026, 9, 5, 12)); // lunes 5-oct-2026, semana 0 del boceto
  d.setUTCDate(d.getUTCDate() + 7 * semanas);
  return d.toISOString().slice(0, 10);
}

function bloque(nombre: string, semana: number, semanas: number, tipos: TiposDeBloque): BloqueMapa {
  const fin = new Date(`${lunesMas(semana + semanas)}T12:00:00Z`);
  fin.setUTCDate(fin.getUTCDate() - 1);
  return { nombre, inicio: lunesMas(semana), fin: fin.toISOString().slice(0, 10), tipos };
}

const BLOQUES_BOCETO: BloqueMapa[] = [
  bloque("Transición", 0, 3, { natacion: "transicion", ciclismo: "transicion", carrera: "transicion", gimnasio: "aa" }),
  bloque("Base 1", 3, 6, { natacion: "base", ciclismo: "base", carrera: "base", gimnasio: "mxs" }),
  bloque("Base 2", 9, 7, { natacion: "base", ciclismo: "especifico", carrera: "base", gimnasio: "mxs" }),
  bloque("Duatlón", 16, 13, { natacion: "mantenimiento", ciclismo: "pico", carrera: "pico", gimnasio: "conversion" }),
  bloque("Triatlón 1", 29, 8, { natacion: "especifico", ciclismo: "pico", carrera: "pico", gimnasio: "mantenimiento" }),
  bloque("Verano", 37, 9, { natacion: "pico", ciclismo: "especifico", carrera: "especifico", gimnasio: "mantenimiento" }),
  bloque("Banyoles", 46, 6, { natacion: "pico", ciclismo: "pico", carrera: "pico", gimnasio: "mantenimiento" }),
];

function adarraga(extra: Partial<EntradaMapaTemporada> = {}): EntradaMapaTemporada {
  return {
    bloques: BLOQUES_BOCETO,
    carreras: CARRERAS,
    horas_semana_referencia: 10,
    ciclo_semanas_de_carga: 3,
    ctl_inicial: 45,
    modalidad: "triathlon",
    distancia_referencia: "sprint",
    ...extra,
  };
}

const codigos = (m: ReturnType<typeof calcularMapaTemporada>) => m.avisos.map((a) => a.codigo);

/* -------------------------------------------------------------------------- */
/* El caso realista                                                            */
/* -------------------------------------------------------------------------- */

describe("mapa de temporada · Adarraga 2026-27", () => {
  const mapa = calcularMapaTemporada(adarraga());

  it("cubre las 52 semanas del boceto sin huecos ni solapes", () => {
    expect(mapa.inicio).toBe("2026-10-05");
    expect(mapa.fin).toBe("2027-10-03");
    expect(mapa.dias).toHaveLength(364);
    expect(mapa.semanas).toHaveLength(52);
    expect(mapa.dias.every((d) => d.bloque != null)).toBe(true);
    expect(codigos(mapa)).not.toContain("bloques_solapados");
    expect(codigos(mapa)).not.toContain("semanas_sin_bloque");
    expect(codigos(mapa)).not.toContain("fuerza_sin_bloque_en_base");
  });

  it("las 10 carreras están dentro, con la ventana de la doctrina", () => {
    expect(mapa.carreras).toHaveLength(10);
    for (const c of mapa.carreras) {
      const v = computeEventWindow({ priority: "A", distance: c.carrera.distancia!, athlete_age: null });
      expect(c.dentro_del_mapa).toBe(true);
      expect(c.origen_afinamiento).toBe("doctrina");
      expect(c.dias_afinamiento).toBe(v.taper_days);
      expect(c.dias_transicion).toBe(v.recovery_days);
      expect(c.rango_tsb).toEqual({ min: 15, max: 25 });
      expect(c.tsb_dia).not.toBeNull();
    }
  });

  it("avisa de las A demasiado juntas para recuperar y afinar — y solo de esas", () => {
    const juntas = mapa.avisos.filter((a) => a.codigo === "carreras_a_demasiado_juntas");
    // Sprint A: 7 días de recuperación + 7 de afinamiento = 14 libres entre una y otra.
    // Ciudad Real→Albacete (12) · Albacete→Huesca (5) · Huesca→Avilés (12) ·
    // Avilés→Roquetas (12) · Pontevedra→Tudela (5). No: La Nucía→Ciudad Real (26),
    // Roquetas→Águilas (26), Águilas→Pontevedra, Tudela→Banyoles.
    expect(juntas.map((a) => CARRERAS[a.carrera!]!.nombre)).toEqual([
      "Albacete",
      "Huesca",
      "Avilés",
      "Roquetas de Mar",
      "Tudela",
    ]);
    const huesca = juntas.find((a) => CARRERAS[a.carrera!]!.nombre === "Huesca")!;
    expect(huesca.texto).toContain("hay 5 días y harían falta 14");
    expect(huesca.gravedad).toBe("aviso");
  });

  it("el aviso de frescura sale exactamente para las A que llegan fuera de +15/+25", () => {
    for (const c of mapa.carreras) {
      const idx = CARRERAS.indexOf(c.carrera);
      const aviso = mapa.avisos.find((a) => a.codigo === "tsb_fuera_de_rango" && a.carrera === idx);
      const tsb = Math.round(c.tsb_dia!);
      const fuera = tsb < 15 || tsb > 25;
      expect(Boolean(aviso)).toBe(fuera);
      if (aviso && c.tsb_dia! < 15) {
        expect(aviso.gravedad).toBe("aviso");
        expect(aviso.texto).toMatch(/^Llegas a /);
        expect(aviso.texto).toContain("de +15 a +25");
      }
    }
  });

  it("con estos bloques, la racha de A de duatlón llega sin frescura (el hallazgo que el mapa tiene que enseñar)", () => {
    const avisadas = mapa.avisos
      .filter((a) => a.codigo === "tsb_fuera_de_rango")
      .map((a) => CARRERAS[a.carrera!]!.nombre);
    // La Nucía llega a +15 justo; las demás por debajo, Águilas incluso en negativo.
    expect(avisadas).not.toContain("La Nucía");
    expect(avisadas).toHaveLength(9);
    expect(mapa.carreras.find((c) => c.carrera.nombre === "Águilas")!.tsb_dia!).toBeLessThan(0);
  });

  it("el afinamiento recorta la carga los días previos a cada carrera", () => {
    const iNucia = mapa.dias.findIndex((d) => d.fecha === "2027-01-30");
    const previos = mapa.dias.slice(iNucia - 7, iNucia);
    expect(previos.every((d) => d.modificador === "afinamiento")).toBe(true);
    expect(mapa.dias[iNucia]!.modificador).toBe("carrera");
    expect(mapa.dias[iNucia + 2]!.modificador).toBe("transicion");
    // Misma semana del bloque una semana antes, sin afinamiento: el doble (A = −50%).
    const sinRecorte = mapa.dias[iNucia - 14]!;
    expect(sinRecorte.modificador).toBeNull();
    expect(previos[0]!.tss).toBeLessThan(sinRecorte.tss);
  });

  it("la forma es coherente día a día (TSB = CTL − ATL) y la semana cierra en su domingo", () => {
    for (const d of mapa.dias) expect(Math.abs(d.tsb! - (d.ctl! - d.atl!))).toBeLessThanOrEqual(0.11);
    const s = mapa.semanas[10]!;
    const domingo = mapa.dias.find((d) => d.fecha === new Date(Date.parse(`${s.inicio}T12:00:00Z`) + 6 * 864e5).toISOString().slice(0, 10))!;
    expect(s.ctl).toBe(domingo.ctl);
  });

  it("la rampa de cada semana usa el tope del motor (rampCapPerWeek sobre el CTL previo)", () => {
    const s = mapa.semanas[5]!;
    const previa = mapa.semanas[4]!;
    expect(s.tope_rampa).toBeCloseTo(rampCapPerWeek(previa.ctl!, "triathlon"), 0);
    expect(s.delta_ctl).toBeCloseTo(s.ctl! - previa.ctl!, 0);
  });

  it("sin mezcla de la metodología lo dice; con ella, no", () => {
    expect(codigos(mapa)).toContain("carga_estimada_sin_metodologia");
    const mezcla = [
      { zone_code: "Z1", target_pct: 60 },
      { zone_code: "Z2", target_pct: 25 },
      { zone_code: "Z4", target_pct: 15 },
    ];
    const conMezcla = calcularMapaTemporada(
      adarraga({ mezclas_de_zonas: { base: mezcla, build: mezcla, peak: mezcla, race: mezcla } }),
    );
    expect(codigos(conMezcla)).not.toContain("carga_estimada_sin_metodologia");
    expect(conMezcla.procedencia.fases_sin_mezcla).toEqual([]);
  });

  it("los avisos van tuteando, con código estable y ordenados por gravedad", () => {
    const orden = { critico: 0, aviso: 1, info: 2 };
    for (let i = 1; i < mapa.avisos.length; i++) {
      expect(orden[mapa.avisos[i]!.gravedad]).toBeGreaterThanOrEqual(orden[mapa.avisos[i - 1]!.gravedad]);
    }
    for (const a of mapa.avisos) {
      expect(a.desde <= a.hasta).toBe(true);
      expect(a.texto).not.toMatch(/\busted\b/i);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Reglas, una a una                                                           */
/* -------------------------------------------------------------------------- */

describe("avisos por reglas", () => {
  it("rampa: un atleta con poca forma y un bloque grande sube más de lo seguro", () => {
    const m = calcularMapaTemporada(
      adarraga({
        ctl_inicial: 12,
        bloques: [bloque("Choque", 0, 4, { natacion: "especifico", ciclismo: "especifico", carrera: "especifico", gimnasio: "mxs" })],
        carreras: [],
        horas_semana_referencia: 14,
      }),
    );
    const rampa = m.avisos.find((a) => a.codigo === "rampa_ctl_excesiva");
    expect(rampa).toBeDefined();
    expect(rampa!.desde).toBe("2026-10-05");
    expect(m.semanas[0]!.delta_ctl!).toBeGreaterThan(m.semanas[0]!.tope_rampa!);
    // Con la forma de partida ya alta, la misma carga no dispara nada.
    const m2 = calcularMapaTemporada(
      adarraga({
        ctl_inicial: 80,
        bloques: [bloque("Choque", 0, 4, { natacion: "especifico", ciclismo: "especifico", carrera: "especifico", gimnasio: "mxs" })],
        carreras: [],
        horas_semana_referencia: 14,
      }),
    );
    expect(codigos(m2)).not.toContain("rampa_ctl_excesiva");
  });

  it("A sin afinamiento (0 días puestos a propósito) y afinamiento corto", () => {
    const carreras = CARRERAS.map((c) =>
      c.nombre === "La Nucía" ? { ...c, dias_afinamiento: 0 } : c.nombre === "Banyoles" ? { ...c, dias_afinamiento: 3 } : c,
    );
    const m = calcularMapaTemporada(adarraga({ carreras }));
    const sin = m.avisos.filter((a) => a.codigo === "carrera_a_sin_afinamiento");
    expect(sin.map((a) => carreras[a.carrera!]!.nombre)).toEqual(["La Nucía"]);
    const corto = m.avisos.filter((a) => a.codigo === "afinamiento_corto");
    expect(corto.map((a) => carreras[a.carrera!]!.nombre)).toEqual(["Banyoles"]);
    expect(m.carreras.find((c) => c.carrera.nombre === "La Nucía")!.origen_afinamiento).toBe("carrera");
  });

  it("dos A juntas dejan de chocar si una baja a B (las B no entran en la regla por defecto)", () => {
    const carreras = CARRERAS.map((c) => (c.nombre === "Huesca" ? { ...c, prioridad: "B" as const } : c));
    const m = calcularMapaTemporada(adarraga({ carreras }));
    const juntas = m.avisos.filter((a) => a.codigo === "carreras_a_demasiado_juntas");
    // Albacete→Avilés ya tiene 19 días libres: solo quedan CR→Albacete, Avilés→Roquetas, Pontevedra→Tudela.
    expect(juntas.map((a) => carreras[a.carrera!]!.nombre)).toEqual(["Albacete", "Roquetas de Mar", "Tudela"]);
  });

  it("fuerza: un bloque de base sin gimnasio avisa; si el atleta no hace gimnasio, no", () => {
    const bloques = BLOQUES_BOCETO.map((b) =>
      b.nombre === "Base 1" ? { ...b, tipos: { ...b.tipos, gimnasio: null } } : b,
    );
    const m = calcularMapaTemporada(adarraga({ bloques }));
    const fuerza = m.avisos.filter((a) => a.codigo === "fuerza_sin_bloque_en_base");
    expect(fuerza).toHaveLength(1);
    expect(fuerza[0]!.texto).toContain("«Base 1»");
    expect(fuerza[0]!.texto).toContain("hasta 3 sesiones");
    expect(codigos(calcularMapaTemporada(adarraga({ bloques, incluye_gimnasio: false })))).not.toContain(
      "fuerza_sin_bloque_en_base",
    );
  });

  it("horas: el bloque que no cabe en el máximo del atleta", () => {
    const bloques = BLOQUES_BOCETO.map((b) => (b.nombre === "Triatlón 1" ? { ...b, horas_semana: 16 } : b));
    const m = calcularMapaTemporada(adarraga({ bloques, horas_maximas_semana: 12 }));
    const horas = m.avisos.filter((a) => a.codigo === "horas_sobre_maximo");
    expect(horas.length).toBeGreaterThan(0);
    for (const a of horas) {
      expect(a.desde >= bloques[4]!.inicio && a.hasta <= bloques[4]!.fin).toBe(true);
    }
    expect(codigos(calcularMapaTemporada(adarraga({ horas_maximas_semana: 12 })))).not.toContain(
      "horas_sobre_maximo",
    );
  });

  it("solape y hueco entre bloques", () => {
    const solape = calcularMapaTemporada(
      adarraga({
        carreras: [],
        bloques: [
          { inicio: "2026-10-05", fin: "2026-10-25", tipos: BLOQUES_BOCETO[1]!.tipos, nombre: "A" },
          { inicio: "2026-10-19", fin: "2026-11-08", tipos: BLOQUES_BOCETO[1]!.tipos, nombre: "B" },
          { inicio: "2026-11-23", fin: "2026-12-06", tipos: BLOQUES_BOCETO[1]!.tipos, nombre: "C" },
        ],
      }),
    );
    const s = solape.avisos.find((a) => a.codigo === "bloques_solapados")!;
    expect(s.gravedad).toBe("critico");
    expect([s.desde, s.hasta]).toEqual(["2026-10-19", "2026-10-25"]);
    const h = solape.avisos.find((a) => a.codigo === "semanas_sin_bloque")!;
    expect([h.desde, h.hasta]).toEqual(["2026-11-09", "2026-11-22"]);
    expect(solape.dias.find((d) => d.fecha === "2026-11-15")!.tss).toBe(0);
  });

  it("bloque con fechas imposibles: fuera del mapa y avisado", () => {
    const m = calcularMapaTemporada(
      adarraga({ bloques: [...BLOQUES_BOCETO, { inicio: "2027-12-10", fin: "2027-12-01", tipos: BLOQUES_BOCETO[0]!.tipos }] }),
    );
    expect(m.avisos.find((a) => a.codigo === "bloque_fechas_invalidas")!.bloque).toBe(7);
    expect(m.fin).toBe("2027-10-03");
  });

  it("carrera fuera de los bloques", () => {
    const m = calcularMapaTemporada(
      adarraga({ carreras: [...CARRERAS, { nombre: "Mundial", fecha: "2027-11-20", prioridad: "A", distancia: "olympic" }] }),
    );
    const c = m.carreras.find((x) => x.carrera.nombre === "Mundial")!;
    expect(c.dentro_del_mapa).toBe(false);
    expect(c.tsb_dia).toBeNull();
    expect(codigos(m)).toContain("carrera_fuera_del_mapa");
  });

  it("parámetros: el rango de TSB se puede pisar (null = no se comprueba)", () => {
    const m = calcularMapaTemporada(adarraga({ parametros: { rango_tsb_por_prioridad: { A: null } } }));
    expect(codigos(m)).not.toContain("tsb_fuera_de_rango");
    expect(m.carreras.every((c) => c.rango_tsb === null)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Procedencia y carga                                                         */
/* -------------------------------------------------------------------------- */

describe("procedencia y carga", () => {
  it("sin CTL de partida fiable no se proyecta forma, pero sí la carga", () => {
    for (const ctl of [null, 0]) {
      const m = calcularMapaTemporada(adarraga({ ctl_inicial: ctl }));
      expect(m.procedencia.ctl_inicial).toBe("desconocido");
      expect(m.dias.every((d) => d.ctl == null && d.tsb == null)).toBe(true);
      expect(m.semanas.some((s) => s.tss > 0)).toBe(true);
      expect(codigos(m)).toContain("ctl_desconocido");
      expect(codigos(m)).not.toContain("tsb_fuera_de_rango");
      expect(codigos(m)).not.toContain("rampa_ctl_excesiva");
    }
  });

  it("sin horas de referencia ni del bloque: asume las prudentes de la modalidad y avisa", () => {
    const m = calcularMapaTemporada(adarraga({ horas_semana_referencia: null }));
    expect(m.procedencia.horas_referencia).toBe("asumidas");
    expect(m.procedencia.horas_referencia_usadas).toBe(7); // fallbackWeeklyHours("triathlon")
    expect(codigos(m)).toContain("horas_asumidas");
    // Un bloque con horas propias no asume nada.
    const propias = calcularMapaTemporada(
      adarraga({ horas_semana_referencia: null, bloques: BLOQUES_BOCETO.map((b) => ({ ...b, horas_semana: 9 })) }),
    );
    expect(codigos(propias)).not.toContain("horas_asumidas");
  });

  it("sacar un deporte del bloque reparte sus horas entre los demás (el presupuesto lo pone la semana)", () => {
    const tipos: TiposDeBloque = { natacion: "base", ciclismo: "base", carrera: "base", gimnasio: "mxs" };
    const conTodo = calcularMapaTemporada(
      adarraga({ carreras: [], bloques: [bloque("B", 0, 4, tipos)] }),
    );
    const sinNado = calcularMapaTemporada(
      adarraga({ carreras: [], bloques: [bloque("B", 0, 4, { ...tipos, natacion: null })] }),
    );
    for (let i = 0; i < 4; i++) {
      expect(sinNado.semanas[i]!.horas.natacion).toBe(0);
      expect(sinNado.semanas[i]!.horas_total).toBeCloseTo(conTodo.semanas[i]!.horas_total, 1);
      expect(sinNado.semanas[i]!.tipos_de_semana.natacion).toBeUndefined();
    }
  });

  it("la ondulación sigue el ciclo del atleta (3+1): la cuarta semana es REC y pesa menos", () => {
    const tipos: TiposDeBloque = { natacion: "base", ciclismo: "base", carrera: "base", gimnasio: "mxs" };
    const m = calcularMapaTemporada(adarraga({ carreras: [], bloques: [bloque("B", 0, 8, tipos)] }));
    expect(m.semanas.map((s) => s.tipos_de_semana.ciclismo)).toEqual([
      "CARGA", "CARGA", "IMPACTO", "REC", "CARGA", "CARGA", "IMPACTO", "REC",
    ]);
    expect(m.semanas[3]!.horas_total).toBeLessThan(m.semanas[2]!.horas_total);
  });

  it("un deporte en descarga no se recorta otra vez en el afinamiento", () => {
    const tipos: TiposDeBloque = { natacion: "descarga", ciclismo: "pico", carrera: "pico", gimnasio: "mantenimiento" };
    const m = calcularMapaTemporada(
      adarraga({
        bloques: [bloque("Afino", 0, 2, tipos)],
        carreras: [{ nombre: "Test", fecha: "2026-10-17", prioridad: "A", distancia: "sprint" }],
      }),
    );
    const antes = m.dias.find((d) => d.fecha === "2026-10-05")!; // semana 1, sin recorte
    const afino = m.dias.find((d) => d.fecha === "2026-10-12")!; // semana 2, afinamiento
    expect(afino.modificador).toBe("afinamiento");
    expect(afino.tss_por_deporte.ciclismo).toBeLessThan(antes.tss_por_deporte.ciclismo * 0.75);
    // La natación solo baja lo que baja su propio bloque de descarga, no el −50% encima.
    expect(afino.tss_por_deporte.natacion).toBeGreaterThan(antes.tss_por_deporte.natacion * 0.55);
  });

  it("el TSS de la propia prueba sustituye la carga de sus días", () => {
    const carreras = CARRERAS.map((c) => (c.nombre === "La Nucía" ? { ...c, tss_carrera: 180 } : c));
    const m = calcularMapaTemporada(adarraga({ carreras }));
    const dias = m.dias.filter((d) => d.fecha === "2027-01-30" || d.fecha === "2027-01-31");
    expect(dias.map((d) => d.tss)).toEqual([90, 90]);
  });
});
