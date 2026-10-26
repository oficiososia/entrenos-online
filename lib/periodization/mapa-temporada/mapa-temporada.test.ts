/**
 * Tests del mapa de temporada. El caso realista es la temporada 2026-27 del
 * grupo Adarraga: las 10 carreras de `docs/calendarios/2027-adarraga.json`
 * (todas A, elegidas por el entrenador el 14-oct-2026) y los 7 bloques del
 * boceto que aprobó, traducidos a los vocabularios del código:
 *   Técnica/Libre/Rodajes → transicion · Base → base · Construcción → especifico ·
 *   Específico → pico · Mantenimiento → mantenimiento ·
 *   Adaptación → aa · Fuerza máxima → mxs · Potencia → conversion.
 *
 * Al final, las casillas en blanco o escritas a mano (petición del 14-oct) y
 * la prueba de que lo que solo trae la fase da EXACTAMENTE lo mismo que antes.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { computeEventWindow, type EventDistance } from "@/lib/planning/event-windows";
import { rampCapPerWeek } from "@/lib/planning/ctl-objetivo";
import { planPhaseFromTrainingPhaseCode, phaseVolumeFactor } from "@/lib/periodization/discipline-volume";
import { motorPhaseFromTrainingPhaseCode, type TrainingPhaseCode } from "@/lib/periodization/phase-map";
import { ifDeLaZona } from "@/lib/zones";

/** IF de la zona en su deporte (lib/zones.ts, centro de la banda; 21-oct-2026). */
const IF = (zona: string, deporte: string) => ifDeLaZona(zona, deporte)!;
import { VOLUMEN_DESCARGA_MEDIDO_P8 } from "@/lib/periodization/microcycle-type-factors";
import type { StrengthPhase } from "@/lib/strength/catalog";
import { formaPrevista } from "@/lib/actividades/metrics";
import { PARAMETROS_MAPA_POR_DEFECTO } from "./parametros";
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

/** Casillas con solo la fase (la forma de antes del 14-oct); `null` = no entra. */
function t(
  natacion: TrainingPhaseCode | null,
  ciclismo: TrainingPhaseCode | null,
  carrera: TrainingPhaseCode | null,
  gimnasio: StrengthPhase | null,
): TiposDeBloque {
  const c = <F,>(fase: F | null) => (fase == null ? null : { fase });
  return { natacion: c(natacion), ciclismo: c(ciclismo), carrera: c(carrera), gimnasio: c(gimnasio) };
}

function bloque(nombre: string, semana: number, semanas: number, tipos?: TiposDeBloque): BloqueMapa {
  const fin = new Date(`${lunesMas(semana + semanas)}T12:00:00Z`);
  fin.setUTCDate(fin.getUTCDate() - 1);
  return { nombre, inicio: lunesMas(semana), fin: fin.toISOString().slice(0, 10), tipos };
}

const BLOQUES_BOCETO: BloqueMapa[] = [
  bloque("Transición", 0, 3, t("transicion", "transicion", "transicion", "aa")),
  bloque("Base 1", 3, 6, t("base", "base", "base", "mxs")),
  bloque("Base 2", 9, 7, t("base", "especifico", "base", "mxs")),
  bloque("Duatlón", 16, 13, t("mantenimiento", "pico", "pico", "conversion")),
  bloque("Triatlón 1", 29, 8, t("especifico", "pico", "pico", "mantenimiento")),
  bloque("Verano", 37, 9, t("pico", "especifico", "especifico", "mantenimiento")),
  bloque("Banyoles", 46, 6, t("pico", "pico", "pico", "mantenimiento")),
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
    expect(huesca.texto).toContain("5 días, faltan 9 (7 recuperar + 7 afinar)");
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
        expect(aviso.texto).toMatch(/\(A\): TSB /);
        expect(aviso.texto).toContain("de +15 a +25");
      }
    }
  });

  it("con estos bloques, la racha de A de duatlón llega sin frescura (el hallazgo que el mapa tiene que enseñar)", () => {
    const avisadas = mapa.avisos
      .filter((a) => a.codigo === "tsb_fuera_de_rango")
      .map((a) => CARRERAS[a.carrera!]!.nombre);
    // Las diez por debajo de +15, Águilas incluso en negativo. Hasta el 20-oct
    // La Nucía llegaba a +15 justo; con el sTSS (natación con IF³) el nado pesa
    // menos, el CTL de partida se sostiene peor y llega a +13,9: también avisada.
    expect(avisadas).toContain("La Nucía");
    expect(avisadas).toHaveLength(10);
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
        bloques: [bloque("Choque", 0, 4, t("especifico", "especifico", "especifico", "mxs"))],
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
        bloques: [bloque("Choque", 0, 4, t("especifico", "especifico", "especifico", "mxs"))],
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
    expect(fuerza[0]!.texto).toMatch(/base sin fuerza, doctrina \d–3 sesiones\/sem/);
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
    const tipos: TiposDeBloque = t("base", "base", "base", "mxs");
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
    const tipos: TiposDeBloque = t("base", "base", "base", "mxs");
    const m = calcularMapaTemporada(adarraga({ carreras: [], bloques: [bloque("B", 0, 8, tipos)] }));
    expect(m.semanas.map((s) => s.tipos_de_semana.ciclismo)).toEqual([
      "CARGA", "CARGA", "IMPACTO", "REC", "CARGA", "CARGA", "IMPACTO", "REC",
    ]);
    expect(m.semanas[3]!.horas_total).toBeLessThan(m.semanas[2]!.horas_total);
  });

  it("un deporte en descarga no se recorta otra vez en el afinamiento", () => {
    const tipos: TiposDeBloque = t("descarga", "pico", "pico", "mantenimiento");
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

/* -------------------------------------------------------------------------- */
/* Casillas en blanco o escritas a mano (14-oct-2026)                          */
/* -------------------------------------------------------------------------- */

/** TSS de un deporte en los 7 días de la semana `i` del mapa. */
function tssSemana(m: ReturnType<typeof calcularMapaTemporada>, i: number, d: "natacion" | "ciclismo" | "carrera") {
  return m.dias.slice(i * 7, i * 7 + 7).reduce((s, x) => s + x.tss_por_deporte[d], 0);
}

describe("compatibilidad: una casilla con solo la fase da EXACTAMENTE lo de antes", () => {
  // Huellas sha256 de la salida calculada con el código ANTERIOR a las
  // casillas (cuando la casilla era el código de fase a secas), sobre los
  // mismos cinco escenarios. Cualquier cambio de un solo decimal las rompe.
  // Rehechas el 15-oct-2026 sin el TEXTO de los avisos (se acortó a datos),
  // con el código de antes de acortarlo: el cálculo no cambió.
  // Rehechas el 17-oct-2026 por la decisión del entrenador «la descarga quita
  // demasiadas horas» (factor-de-descarga.ts: la REC pasa de 0,55-0,59 a
  // 0,65-0,80 de la media de carga de su ciclo). Antes de rehacerlas se
  // comprobó, volcando las semanas con el código anterior y con el nuevo, que
  // en los cinco escenarios los TIPOS de semana son idénticos y que las únicas
  // horas que cambian son las de las semanas de descarga (39 · 39 · 39 · 3 · 26
  // semanas-deporte); lo demás que cambia (TSS, CTL/ATL/TSB) es su consecuencia.
  // Rehechas el 20-oct-2026 por el sTSS (natación con IF³, `exponenteDelIf` en
  // doctrina-carga.ts). Antes de rehacerlas se comprobó, volcando los días y las
  // semanas con el exponente 2 y con el 3, que con el 2 salen las huellas de
  // antes, que las HORAS y el TSS de bici y carrera son idénticos y que solo
  // cambian el TSS de natación (adarraga 3.605 → 2.522 en la temporada) y lo
  // que sale de él (CTL/ATL/TSB y sus avisos de TSB). Duatlón, sin nado, no cambia.
  // Rehechas el 21-oct-2026 por el IF por zona único (`ifDeLaZona`, lib/zones.ts:
  // el centro de la banda de Cejuela, Z4 = 1,00; antes ZONE_IF con Z1 0,55 y
  // Z4 0,88). Antes de rehacerlas se comprobó, calculando los cinco escenarios
  // con la tabla vieja (mock) y con la nueva y quitando todo lo que es carga
  // (TSS, CTL/ATL/TSB, forma, avisos), que las HORAS, los TIPOS de semana y los
  // días son idénticos en los cinco; lo único que cambia fuera de la carga es
  // `tope_rampa` (el tope de horas que sale del CTL), en adarraga y duatlón.
  // Rehechas el 23-oct-2026 por la rampa casi plana del entrenador (encuesta
  // del 22-oct, pregunta 1: +7 % de la primera carga a la última de cada
  // ciclo, rampa-del-ciclo.ts; antes 0,82→1,18 y 0,7/0,85/1,0). Antes de
  // rehacerlas se volcaron las semanas con el código anterior y con el nuevo:
  // en los cinco escenarios los TIPOS de semana son idénticos y las horas de
  // la temporada se conservan (348,8 → 348,2 · 348,8 → 348,2 · 244,2 → 243,7 ·
  // 44,6 → 44,9 · 390,5 → 389,9 h); cambia el reparto entre las semanas de
  // carga de cada ciclo, y con él TSS, CTL/ATL/TSB y sus avisos. `factor_larga`
  // (la larga por semana, misma fecha) no estaba en la huella: se quita.
  // Rehechas el 26-oct-2026 por la subida POR SEMANA de carga (su +4 % medido,
  // rampa-del-ciclo.ts; antes +7 % de la primera a la última de cada racha):
  // los TIPOS no dependen de la subida (lo prueba «la subida del plan no
  // cambia ningún tipo ni las horas medias del bloque», abajo); cambia el
  // reparto entre las cargas (más en los 4+1 y las rachas largas, menos en los
  // 2+1) y con él TSS, CTL/ATL/TSB y sus avisos.
  const HUELLAS: Record<string, string> = {
    adarraga: "25216fd5901264eae144e99c30c84ed090d74ba0ad2f2dad4fb19ada3374ed22",
    mezcla: "e54bdfa0d27fa6fd01bdf2540624877358bdeb631752ddd67caec56b2d758eab",
    sin_ctl: "56ed4bb2a86d4c486527df960c681b69b0092e516e5450d452398c342d444fa9",
    sin_nado: "3e32e6d9be427da15678e9abe1dc1b4990a187ca9d1441280260fa521a60dbd2",
    duatlon: "b3ef6a857a0148e0d2a8c79247dc79618aa4ef09be2658b20adae8ded948a18a",
  };
  const mezcla = [
    { zone_code: "Z1", target_pct: 60 },
    { zone_code: "Z2", target_pct: 25 },
    { zone_code: "Z4", target_pct: 15 },
  ];
  const ESCENARIOS: Record<string, EntradaMapaTemporada> = {
    adarraga: adarraga(),
    mezcla: adarraga({ mezclas_de_zonas: { base: mezcla, build: mezcla, peak: mezcla, race: mezcla } }),
    sin_ctl: adarraga({ ctl_inicial: null, horas_semana_referencia: null }),
    // Deportes que NO entran (`null`), fuerza quitada, descarga y TSS de carrera.
    sin_nado: adarraga({
      carreras: [{ nombre: "T", fecha: "2026-10-24", prioridad: "A", distancia: "sprint", tss_carrera: 120 }],
      bloques: [bloque("B", 0, 4, t(null, "base", "descarga", null)), bloque("C", 4, 3, t("pico", null, "base", "aa"))],
    }),
    duatlon: adarraga({
      modalidad: "duathlon",
      horas_maximas_semana: 8,
      bloques: BLOQUES_BOCETO.map((b) => ({ ...b, horas_semana: 11 })),
    }),
  };

  for (const [nombre, entrada] of Object.entries(ESCENARIOS)) {
    it(nombre, () => {
      const { inicio, fin, dias: conHoras, semanas: conForma, carreras, avisos, procedencia } = calcularMapaTemporada(entrada);
      // Las horas de cada día (16-oct: la estimación del día, con su TSS) tampoco.
      const dias = conHoras.map(({ horas, ...antes }) => {
        void horas;
        return antes;
      });
      // Los campos que nacieron con la forma prevista única (15-oct-2026: de
      // dónde sale la carga y con cuál se proyecta) no estaban en la huella: se
      // quitan para medir que TODO lo de antes sale idéntico.
      // `factor_horas` (la rampa intra-bloque por deporte, 19-oct) tampoco: es
      // lo que ya multiplicaba las horas, ahora a la vista.
      const semanas = conForma.map(({ fuente_carga, tss_forma, origen_forma, factor_horas, factor_larga, ...antes }) => {
        void factor_horas;
        void factor_larga;
        void fuente_carga;
        void tss_forma;
        void origen_forma;
        return antes;
      });
      const huella = createHash("sha256")
        // Los avisos, sin su texto: el texto es redacción (15-oct se acortó a datos), la huella es el cálculo.
        .update(JSON.stringify({ inicio, fin, dias, semanas, carreras, avisos: avisos.map((a) => ({ ...a, texto: undefined })), procedencia }))
        .digest("hex");
      expect(huella).toBe(HUELLAS[nombre]);
    });
  }
});

describe("casillas escritas a mano · el ejemplo del entrenador", () => {
  // «Vamos a trabajar primero mantenimiento, zona 5 corriendo, zona 4 nadando,
  // y nadando sin carga, solo rodajes.»
  const aMano: TiposDeBloque = {
    natacion: { fase: "mantenimiento", zona_foco: "Z4", carga: "sin_carga" },
    ciclismo: { fase: "mantenimiento" },
    carrera: { fase: "mantenimiento", zona_foco: "Z5", nota: "series cortas en cuesta" },
  };
  const soloFase = t("mantenimiento", "mantenimiento", "mantenimiento", null);
  const entrada = (tipos: TiposDeBloque, extra: Partial<EntradaMapaTemporada> = {}) =>
    adarraga({ carreras: [], bloques: [bloque("Mantenimiento", 0, 4, tipos)], ...extra });
  const m = calcularMapaTemporada(entrada(aMano));
  const ref = calcularMapaTemporada(entrada(soloFase));
  const P = PARAMETROS_MAPA_POR_DEFECTO;

  it("natación sin carga: volumen × factor_volumen_sin_carga y todo a IF de rodaje", () => {
    // Su descarga MEDIDA (P8, 0,67): «sin carga» no sigue al factor de descarga
    // del motor, que desde el 17-oct-2026 es 0,70 (factor-de-descarga.ts).
    expect(P.factor_volumen_sin_carga).toBe(VOLUMEN_DESCARGA_MEDIDO_P8);
    for (let i = 0; i < 4; i++) {
      const h = m.semanas[i]!.horas.natacion;
      expect(h).toBeCloseTo(ref.semanas[i]!.horas.natacion * P.factor_volumen_sin_carga, 1);
      // TSS = horas × IF(rodaje)³ × 100 (sTSS de natación, `exponenteDelIf`): la Z4 no suma.
      expect(Math.abs(tssSemana(m, i, "natacion") - h * IF(P.zona_rodaje, "natacion") ** 3 * 100)).toBeLessThan(1.5);
    }
  });

  it("carrera con Z5 de foco: más TSS por hora que el rodaje, mismas horas", () => {
    const porHora = (0.8 * IF(P.zona_rodaje, "carrera") ** 2 + 0.2 * IF("Z5", "carrera") ** 2) * 100; 
    for (let i = 0; i < 4; i++) {
      const h = m.semanas[i]!.horas.carrera;
      expect(h).toBe(ref.semanas[i]!.horas.carrera);
      expect(Math.abs(tssSemana(m, i, "carrera") - h * porHora)).toBeLessThan(1.5); // redondeos semana · día · horas
      expect(tssSemana(m, i, "carrera")).toBeGreaterThan(tssSemana(ref, i, "carrera"));
    }
  });

  it("carrera con Z5 + Z7 de foco: el % de foco se reparte a partes iguales entre las dos", () => {
    const dos = calcularMapaTemporada(entrada({ ...aMano, carrera: { fase: "mantenimiento", zona_foco: ["Z5", "Z7"] } }));
    const porHora = (0.8 * IF(P.zona_rodaje, "carrera") ** 2 + 0.1 * IF("Z5", "carrera") ** 2 + 0.1 * IF("Z7", "carrera") ** 2) * 100;
    for (let i = 0; i < 4; i++) {
      const h = dos.semanas[i]!.horas.carrera;
      expect(h).toBe(ref.semanas[i]!.horas.carrera);
      expect(Math.abs(tssSemana(dos, i, "carrera") - h * porHora)).toBeLessThan(1.5);
    }
    expect(dos.bloques[0]!.casillas.carrera.zona_foco).toEqual(["Z5", "Z7"]);
    const sinCarga = calcularMapaTemporada(entrada({ natacion: { zona_foco: ["Z4", "Z5"], carga: "sin_carga" } }));
    expect(sinCarga.avisos.find((a) => a.codigo === "zona_foco_sin_carga")!.texto).toContain("natación Z4 + Z5 sin carga");
  });

  it("la bici, que solo trae la fase, no cambia; y las horas que pierde la natación no se reparten", () => {
    for (let i = 0; i < 4; i++) {
      expect(m.semanas[i]!.horas.ciclismo).toBe(ref.semanas[i]!.horas.ciclismo);
      expect(tssSemana(m, i, "ciclismo")).toBeCloseTo(tssSemana(ref, i, "ciclismo"), 5);
      expect(m.semanas[i]!.horas_total).toBeLessThan(ref.semanas[i]!.horas_total);
    }
  });

  it("devuelve lo escrito para pintarlo, con la nota tal cual", () => {
    const b = m.bloques[0]!;
    expect(b.nombre).toBe("Mantenimiento");
    expect(b.casillas.carrera).toEqual({
      estado: "definida",
      fase: "mantenimiento",
      fase_supuesta: false,
      zona_foco: "Z5",
      carga: null,
      nota: "series cortas en cuesta",
    });
    expect(b.casillas.natacion.carga).toBe("sin_carga");
    expect(b.gimnasio.estado).toBe("en_blanco");
  });

  it("avisa (info) de que la Z4 de una natación sin carga no suma; no hay nada sin definir", () => {
    const zs = m.avisos.filter((a) => a.codigo === "zona_foco_sin_carga");
    expect(zs).toHaveLength(1);
    expect(zs[0]!.gravedad).toBe("info");
    expect(zs[0]!.texto).toContain("natación Z4 sin carga");
    expect(codigos(m)).not.toContain("carga_aproximada_sin_definir");
  });

  it("el reparto de la zona de foco y el factor de «sin carga» son parámetros", () => {
    const pisado = calcularMapaTemporada(
      entrada(aMano, { parametros: { pct_zona_foco: 50, factor_volumen_sin_carga: 0.5 } }),
    );
    expect(pisado.semanas[0]!.horas.natacion).toBeCloseTo(ref.semanas[0]!.horas.natacion * 0.5, 1);
    expect(tssSemana(pisado, 0, "carrera")).toBeGreaterThan(tssSemana(m, 0, "carrera"));
  });
});

describe("casillas en blanco", () => {
  it("el defecto de la fase en blanco es el del motor (null → base)", () => {
    expect(planPhaseFromTrainingPhaseCode(PARAMETROS_MAPA_POR_DEFECTO.fase_si_en_blanco)).toBe(
      planPhaseFromTrainingPhaseCode(null),
    );
    expect(motorPhaseFromTrainingPhaseCode(PARAMETROS_MAPA_POR_DEFECTO.fase_si_en_blanco)).toBe(
      motorPhaseFromTrainingPhaseCode(null),
    );
  });

  it("un bloque entero en blanco no rompe nada: carga aproximada como base, y solo un aviso info", () => {
    const sinTipos: BloqueMapa = { nombre: "Ya veremos", inicio: "2026-10-05", fin: "2026-11-01" };
    const vacio: BloqueMapa = { ...sinTipos, tipos: {} };
    const comoBase = t("base", "base", "base", null);
    const base = calcularMapaTemporada(adarraga({ carreras: [], bloques: [{ ...sinTipos, tipos: comoBase }] }));
    for (const b of [sinTipos, vacio]) {
      const m = calcularMapaTemporada(adarraga({ carreras: [], bloques: [b] }));
      expect(m.dias).toHaveLength(28);
      expect(m.dias.every((d) => d.tss > 0)).toBe(true);
      expect(m.dias.map((d) => d.tss)).toEqual(base.dias.map((d) => d.tss));
      const aviso = m.avisos.filter((a) => a.codigo === "carga_aproximada_sin_definir");
      expect(aviso).toHaveLength(1);
      expect(aviso[0]!.gravedad).toBe("info");
      expect(aviso[0]!.texto).toBe(
        "«Ya veremos» está en blanco: su carga es aproximada, calculada como un bloque de base con sus " +
          "horas. Cuando lo tengas claro, ponle tipo y la curva será la suya.",
      );
      // Ni «sin deportes» ni «base sin fuerza»: no se le exige rellenarlo.
      expect(codigos(m)).not.toContain("bloque_sin_deportes");
      expect(codigos(m)).not.toContain("fuerza_sin_bloque_en_base");
      expect(m.avisos.every((a) => a.gravedad !== "critico")).toBe(true);
      expect(m.bloques[0]!.casillas.natacion).toEqual({
        estado: "en_blanco",
        fase: "base",
        fase_supuesta: true,
        zona_foco: null,
        carga: null,
        nota: null,
      });
      expect(m.semanas[0]!.tipo_gimnasio).toBeNull();
    }
  });

  it("la fase supuesta es un parámetro", () => {
    const b: BloqueMapa = { inicio: "2026-10-05", fin: "2026-11-01" };
    const base = calcularMapaTemporada(adarraga({ carreras: [], bloques: [b] }));
    const mant = calcularMapaTemporada(
      adarraga({ carreras: [], bloques: [b], parametros: { fase_si_en_blanco: "mantenimiento" } }),
    );
    const ratio = phaseVolumeFactor("maintenance") / phaseVolumeFactor("base");
    expect(mant.semanas[0]!.horas_total).toBeCloseTo(base.semanas[0]!.horas_total * ratio, 1);
    expect(mant.avisos.find((a) => a.codigo === "carga_aproximada_sin_definir")!.texto).toContain(
      "un bloque de mantenimiento",
    );
  });

  it("la fuerza en blanco en un bloque de base no avisa; quitada (`null`), sí", () => {
    const enBlanco: TiposDeBloque = { natacion: { fase: "base" }, ciclismo: { fase: "base" }, carrera: { fase: "base" } };
    const quitada: TiposDeBloque = { ...enBlanco, gimnasio: null };
    const conBlanco = calcularMapaTemporada(adarraga({ carreras: [], bloques: [bloque("B", 0, 4, enBlanco)] }));
    const conNull = calcularMapaTemporada(adarraga({ carreras: [], bloques: [bloque("B", 0, 4, quitada)] }));
    expect(codigos(conBlanco)).not.toContain("fuerza_sin_bloque_en_base");
    expect(codigos(conNull)).toContain("fuerza_sin_bloque_en_base");
  });
});

describe("casillas: temporada con bloques por fase, en blanco y a mano", () => {
  const porFase = bloque("Base", 0, 4, t("base", "base", "base", "mxs"));
  const enBlanco = bloque("Sin decidir", 4, 3);
  const aMano = bloque("A mano", 7, 4, {
    natacion: { zona_foco: "Z3" },
    ciclismo: null,
    carrera: { fase: "especifico", nota: "pista los martes" },
    gimnasio: { nota: "lo decido en diciembre" },
  });
  const m = calcularMapaTemporada(adarraga({ carreras: [], bloques: [porFase, enBlanco, aMano] }));

  it("las 11 semanas tienen carga, sin huecos ni avisos críticos", () => {
    expect(m.dias).toHaveLength(77);
    expect(m.dias.every((d) => d.bloque != null && d.tss > 0)).toBe(true);
    expect(m.avisos.every((a) => a.gravedad !== "critico")).toBe(true);
  });

  it("el bloque por fase sale igual que calculado solo", () => {
    const solo = calcularMapaTemporada(adarraga({ carreras: [], bloques: [porFase] }));
    expect(m.dias.slice(0, 28).map((d) => d.tss)).toEqual(solo.dias.map((d) => d.tss));
  });

  it("avisa de lo aproximado en el blanco y en el deporte sin tipo del bloque a mano — no en el de fases", () => {
    const aprox = m.avisos.filter((a) => a.codigo === "carga_aproximada_sin_definir");
    expect(aprox.map((a) => a.bloque)).toEqual([1, 2]);
    expect(aprox[0]!.texto).toContain("«Sin decidir» está en blanco");
    expect(aprox[1]!.texto).toBe(
      "En «A mano», natación no tiene tipo de bloque: su carga es aproximada, calculada como base.",
    );
  });

  it("el bloque a mano: la bici no entra, la natación lleva su zona sobre la fase supuesta y la fuerza guarda su nota", () => {
    const b = m.bloques[2]!;
    expect(b.casillas.ciclismo.estado).toBe("no_entra");
    expect(b.casillas.natacion).toMatchObject({ estado: "definida", fase: "base", fase_supuesta: true, zona_foco: "Z3" });
    expect(b.casillas.carrera).toMatchObject({ fase: "especifico", fase_supuesta: false, nota: "pista los martes" });
    expect(b.gimnasio).toEqual({ estado: "en_blanco", fase: null, nota: "lo decido en diciembre" });
    for (const s of m.semanas.slice(7)) {
      expect(s.horas.ciclismo).toBe(0);
      expect(s.tipos_de_semana.ciclismo).toBeUndefined();
      expect(s.tipo_gimnasio).toBeNull();
    }
    const nadoPorHora = tssSemana(m, 7, "natacion") / m.semanas[7]!.horas.natacion;
    // sTSS: IF³ en natación (`exponenteDelIf`).
    expect(Math.abs(nadoPorHora - (0.8 * IF(PARAMETROS_MAPA_POR_DEFECTO.zona_rodaje, "natacion") ** 3 + 0.2 * IF("Z3", "natacion") ** 3) * 100)).toBeLessThan(1);
  });
});

/* -------------------------------------------------------------------------- */
/* La forma prevista única (15-oct-2026): el ancla con su día y lo puesto      */
/* -------------------------------------------------------------------------- */

describe("forma: desde el día del ancla, con lo puesto donde lo hay", () => {
  const bloques = [bloque("Base", 0, 4, t("base", "base", "base", "mxs"))]; // 5-oct a 1-nov
  const conAncla = (extra: Partial<EntradaMapaTemporada> = {}) =>
    adarraga({ bloques, carreras: [], ctl_inicial: 30, ancla: { fecha: "2026-10-01", ctl: 30, atl: 55 }, ...extra });

  it("el ancla es de antes del mapa: los días hasta el primer lunes cuentan (no se reinicia en el borde)", () => {
    const m = calcularMapaTemporada(conAncla());
    // A mano: del jueves 1 al domingo 4 sin carga, y luego la del mapa.
    const aMano = formaPrevista(
      { fecha: "2026-10-01", ctl: 30, atl: 55 },
      new Map(Object.entries(m.carga_forma)),
      "2026-10-11",
      "2026-10-11",
    )[0]!;
    expect(m.semanas[0]!.tsb).toBe(Math.round(aMano.tsb * 10) / 10);
    // El mismo ancla puesto en la víspera del mapa (reiniciar en el borde) da otra cosa.
    const reiniciado = calcularMapaTemporada(conAncla({ ancla: { fecha: "2026-10-04", ctl: 30, atl: 55 } }));
    expect(reiniciado.semanas[0]!.tsb).not.toBe(m.semanas[0]!.tsb);
  });

  it("las semanas ya pasadas son la serie REAL (y la primera rampa se mide contra su domingo real)", () => {
    const pasado = Array.from({ length: 8 }, (_, i) => ({
      fecha: new Date(Date.UTC(2026, 9, 4 + i, 12)).toISOString().slice(0, 10),
      ctl: 28 + i * 0.1,
      atl: 40,
    }));
    const m = calcularMapaTemporada(conAncla({ ancla: { fecha: "2026-10-12", ctl: 28.8, atl: 40, pasado } }));
    // El domingo 11 ya pasó: la semana 1 es real, no proyectada.
    expect(m.semanas[0]).toMatchObject({ ctl: 28.7, atl: 40, origen_forma: "real" });
    expect(m.semanas[1]!.origen_forma).toBe("prevista");
    expect(m.semanas[0]!.delta_ctl).toBe(0.7); // 28,7 − 28,0 (el domingo 4, real)
  });

  it("`ancla: null` es «no hay ancla»: ni forma ni rampa, aunque haya `ctl_inicial`", () => {
    const m = calcularMapaTemporada(conAncla({ ancla: null }));
    expect(m.semanas.every((s) => s.tsb == null && s.delta_ctl == null)).toBe(true);
    expect(m.procedencia.ctl_inicial).toBe("desconocido");
  });

  it("una semana con TODAS sus horas puestas proyecta con ELLAS; las demás, con la estimación", () => {
    // Ancla en la víspera del mapa: sin días supuestos antes de la semana 1.
    const ancla = { fecha: "2026-10-04", ctl: 30, atl: 55 };
    const sin = calcularMapaTemporada(conAncla({ ancla }));
    // `horas_total` va redondeada a 2 decimales: un céntimo más para que la semana quede ENTERA puesta.
    const horas = sin.semanas[0]!.horas_total + 0.01;
    const con = calcularMapaTemporada(
      conAncla({ ancla, carga_colocada: { porDia: { "2026-10-07": 60 }, porSemana: { "2026-10-05": { conTss: 1, sinTss: 0, horas } } } }),
    );
    expect(con.semanas[0]).toMatchObject({ fuente_carga: "sesiones", tss_forma: 60 });
    expect(con.semanas[1]!.fuente_carga).toBe("estimación");
    expect(con.semanas[1]!.tss_forma).toBe(sin.semanas[1]!.tss_forma);
    expect(con.carga_forma["2026-10-07"]).toBe(60);
    expect(con.carga_forma["2026-10-05"]).toBeUndefined();
    expect(con.semanas[0]!.tsb!).toBeGreaterThan(sin.semanas[0]!.tsb!);
    // La carga del bloque (horas, TSS estimado) no cambia: solo con qué se proyecta.
    expect(con.semanas[0]!.tss).toBe(sin.semanas[0]!.tss);
  });

  it("media semana puesta: lo puesto + la estimación de las horas que faltan, «mixta» (≈)", () => {
    const sin = calcularMapaTemporada(conAncla());
    const horas = sin.semanas[0]!.horas_total;
    const con = calcularMapaTemporada(
      conAncla({ carga_colocada: { porDia: { "2026-10-07": 60 }, porSemana: { "2026-10-05": { conTss: 1, sinTss: 0, horas: horas / 2 } } } }),
    );
    expect(con.semanas[0]!.fuente_carga).toBe("mixta");
    // 60 puestos + la mitad de la estimación de la semana (a ±1 por los redondeos).
    expect(Math.abs(con.semanas[0]!.tss_forma - (60 + sin.semanas[0]!.tss_forma / 2))).toBeLessThanOrEqual(1);
  });

  it("los días entre el ancla y el mapa: lo puesto en ellos y la estimación del plan que los cubre", () => {
    const base = calcularMapaTemporada(conAncla());
    // Del 2 al 4-oct: un entreno puesto el 3 (de otro plan) y la estimación de su plan.
    const con = calcularMapaTemporada(
      conAncla({
        carga_colocada: { porDia: { "2026-10-03": 80 }, porSemana: { "2026-09-28": { conTss: 1, sinTss: 0, horas: 1 } } },
        estimacion_previa: {
          "2026-10-02": { tss: 50, horas: 1 },
          "2026-10-03": { tss: 50, horas: 1 },
          "2026-10-04": { tss: 50, horas: 1 },
        },
      }),
    );
    expect(base.carga_forma["2026-10-03"]).toBeUndefined();
    expect(con.carga_forma["2026-10-03"]).toBeGreaterThan(80);
    expect(con.carga_forma["2026-10-02"]).toBeGreaterThan(0);
    // Esa carga de antes cambia la forma de la primera semana.
    expect(con.semanas[0]!.tsb).not.toBe(base.semanas[0]!.tsb);
  });

  it("sin nada antes del mapa (descanso supuesto) la primera semana lleva «≈» aunque ella esté entera puesta", () => {
    // `horas_total` va redondeada a 2 decimales: un céntimo más para que la semana quede ENTERA puesta.
    const horas = calcularMapaTemporada(conAncla()).semanas[0]!.horas_total + 0.01;
    const llena = { porDia: { "2026-10-07": 60 }, porSemana: { "2026-10-05": { conTss: 1, sinTss: 0, horas } } };
    // Ancla el jueves 1: del 2 al 4 nada → «mixta».
    expect(calcularMapaTemporada(conAncla({ carga_colocada: llena })).semanas[0]!.fuente_carga).toBe("mixta");
    // Ancla en la víspera del mapa: no hay días supuestos → «sesiones».
    expect(
      calcularMapaTemporada(conAncla({ carga_colocada: llena, ancla: { fecha: "2026-10-04", ctl: 30, atl: 55 } })).semanas[0]!
        .fuente_carga,
    ).toBe("sesiones");
  });
});

describe("la subida por semana de carga del plan (rampa-del-ciclo.ts, 26-oct-2026)", () => {
  // Un 3+1 limpio de solo bici, sin carreras: las horas de las cargas son la rampa.
  const solo = (subida: number | null) =>
    calcularMapaTemporada(
      adarraga({
        carreras: [],
        ctl_inicial: null,
        subida_por_semana: subida,
        bloques: [bloque("B", 3, 4, t(null, "especifico", null, null))],
      }),
    );

  it("la subida del plan no cambia ningún tipo ni las horas medias de las cargas", () => {
    const tipos = (m: ReturnType<typeof solo>) => m.semanas.map((s) => JSON.stringify(s.tipos_de_semana));
    const mediaCargas = (m: ReturnType<typeof solo>) => m.semanas.slice(0, 3).reduce((a, s) => a + s.horas_total, 0) / 3;
    for (const s of [0, 0.065, 0.13]) {
      expect(tipos(solo(s))).toEqual(tipos(solo(null)));
      expect(mediaCargas(solo(s))).toBeCloseTo(mediaCargas(solo(null)), 1);
    }
  });

  it("sin ajuste sube la suya (+4 %), y con el +13 % que él puso el 26-oct sube +13 % la primera semana", () => {
    const pasos = (m: ReturnType<typeof solo>) =>
      [1, 2].map((k) => Math.round((m.semanas[k]!.horas_total / m.semanas[k - 1]!.horas_total - 1) * 100));
    expect(pasos(solo(null))).toEqual([4, 4]);
    expect(pasos(solo(0.13))).toEqual([13, 12]);
  });
});
