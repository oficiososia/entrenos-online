import { describe, expect, it } from "vitest";

import {
  CLAVES_INSIGNIA,
  catalogoDeInsignias,
  esClaveInsignia,
  evaluarInsignias,
  proximas,
  rachaActual,
  semanaCumplida,
  semanaNeutra,
  tituloDeInsignia,
  type EntradaInsignias,
  type InsigniaNueva,
  type MesDeAtleta,
  type SemanaDeAtleta,
} from "@/lib/grupo-social/insignias";
import { PARAMETROS_GRUPO_SOCIAL } from "@/lib/grupo-social/parametros";
import { sumarDias } from "@/lib/grupo-social/semana";

/** Lunes de la semana 1 de las pruebas (2026-W02). */
const L0 = "2026-01-05";
const HOY = "2027-06-01"; // todo cerrado

type Tipo = "C" | "R" | "B" | "-" | "L" | "LC";

/**
 * Una semana por letra: C cumplida (5/5), R rota (3/5 = 60 %), B baja (1/5 = 20 %),
 * «-» sin plan, L lesión (0/5), LC lesión y cumplida.
 */
function semanas(patron: string, extra: Partial<SemanaDeAtleta> = {}): SemanaDeAtleta[] {
  return patron.split(" ").map((t, i) => {
    const tipo = t as Tipo;
    const base: SemanaDeAtleta = {
      semana: sumarDias(L0, 7 * i),
      planificadas: 5,
      hechas: 5,
      nadosHechos: 0,
      segundosHechos: 0,
      lesion: false,
      grupoPlanificadas: 0,
      grupoHechas: 0,
      metaPct: null,
      ...extra,
    };
    switch (tipo) {
      case "C":
        return base;
      case "R":
        return { ...base, hechas: 3 };
      case "B":
        return { ...base, hechas: 1 };
      case "-":
        return { ...base, planificadas: 0, hechas: 0 };
      case "L":
        return { ...base, hechas: 0, lesion: true };
      case "LC":
        return { ...base, lesion: true };
    }
  });
}

const vacio: EntradaInsignias = { semanas: [], meses: [], records: [], ganadas: [] };

function evaluar(e: Partial<EntradaInsignias>, desde: string | null = null, hoy = HOY): InsigniaNueva[] {
  return evaluarInsignias({ ...vacio, ...e }, { hoy, desde });
}

const claves = (xs: InsigniaNueva[], prefijo?: string) =>
  xs.filter((x) => !prefijo || x.clave.startsWith(prefijo)).map((x) => `${x.clave}@${x.periodo}`);

describe("reglas de la semana", () => {
  it("cumplida = ≥ 80 % con al menos 2 planificadas", () => {
    expect(semanaCumplida({ planificadas: 5, hechas: 4 })).toBe(true);
    expect(semanaCumplida({ planificadas: 5, hechas: 3 })).toBe(false);
    expect(semanaCumplida({ planificadas: 1, hechas: 1 })).toBe(false);
    expect(semanaCumplida({ planificadas: 2, hechas: 2 })).toBe(true);
    expect(semanaCumplida({ planificadas: 0, hechas: 0 })).toBe(false);
    // 4 de 5 exacto: el redondeo no lo tumba.
    expect(semanaCumplida({ planificadas: 10, hechas: 8 })).toBe(true);
  });

  it("neutra: sin plan o con lesión", () => {
    expect(semanaNeutra({ planificadas: 1, lesion: false })).toBe(true);
    expect(semanaNeutra({ planificadas: 5, lesion: true })).toBe(true);
    expect(semanaNeutra({ planificadas: 5, lesion: false })).toBe(false);
  });

  it("racha actual se salta las neutras", () => {
    expect(rachaActual(semanas("R C - C L C"))).toBe(3);
    expect(rachaActual(semanas("C C R"))).toBe(0);
    expect(rachaActual([])).toBe(0);
  });
});

describe("semana cumplida", () => {
  it("una por semana cerrada cumplida", () => {
    const r = evaluar({ semanas: semanas("C R C") });
    expect(claves(r, "semana")).toEqual(["semana_cumplida@2026-W02", "semana_cumplida@2026-W04"]);
    expect(r[0]!.detalle).toEqual({ pct: 100 });
  });

  it("la semana en curso no se da (aún puede cambiar el plan)", () => {
    const s = semanas("C C");
    // hoy = domingo de la segunda semana → solo la primera está cerrada.
    expect(claves(evaluar({ semanas: s }, null, sumarDias(L0, 13)), "semana")).toEqual(["semana_cumplida@2026-W02"]);
  });

  it("no repite lo ya ganado", () => {
    const r = evaluar({
      semanas: semanas("C C"),
      ganadas: [{ clave: "semana_cumplida", periodo: "2026-W02" }],
    });
    expect(claves(r, "semana")).toEqual(["semana_cumplida@2026-W03"]);
  });
});

describe("rachas", () => {
  it("racha_4 al llegar a 4", () => {
    const r = evaluar({ semanas: semanas("C C C C C") });
    // El periodo es la semana en que EMPEZÓ la racha.
    expect(claves(r, "racha")).toEqual(["racha_4@2026-W02"]);
    expect(r.find((x) => x.clave === "racha_4")!.detalle).toEqual({ semanas: 4 });
  });

  it("una semana sin plan no rompe ni cuenta", () => {
    expect(claves(evaluar({ semanas: semanas("C C - C C") }), "racha")).toEqual(["racha_4@2026-W02"]);
    // una semana con 1 sola sesión planificada es «sin plan»
    const s = semanas("C C C C");
    s.splice(2, 0, { ...s[0]!, semana: "x", planificadas: 1, hechas: 0 });
    const reindexadas = s.map((x, i) => ({ ...x, semana: sumarDias(L0, 7 * i) }));
    expect(claves(evaluar({ semanas: reindexadas }), "racha")).toEqual(["racha_4@2026-W02"]);
  });

  it("una semana con lesión no rompe ni cuenta, aunque la cumpla", () => {
    expect(claves(evaluar({ semanas: semanas("C C L C C") }), "racha")).toEqual(["racha_4@2026-W02"]);
    expect(claves(evaluar({ semanas: semanas("C C LC C") }), "racha")).toEqual([]);
  });

  it("una semana rota la reinicia", () => {
    expect(claves(evaluar({ semanas: semanas("C C C R C C C C") }), "racha")).toEqual(["racha_4@2026-W06"]);
  });

  it("8, 12 y 26 en la misma racha; y una racha nueva vuelve a dar la de 4", () => {
    const larga = Array.from({ length: 26 }, () => "C").join(" ");
    const r = evaluar({ semanas: semanas(`${larga} R C C C C`) });
    expect(claves(r, "racha").map((x) => x.split("@")[0])).toEqual(["racha_4", "racha_8", "racha_12", "racha_26", "racha_4"]);
    const dosCuatro = r.filter((x) => x.clave === "racha_4").map((x) => x.periodo);
    expect(new Set(dosCuatro).size).toBe(2);
  });

  it("lo anterior a `desde` no se otorga, pero la racha sigue contando", () => {
    const s = semanas("C C C C C C C C");
    // desde = domingo de la 6.ª semana
    const desde = sumarDias(L0, 7 * 5 + 6);
    const r = evaluar({ semanas: s }, desde);
    expect(claves(r, "racha")).toEqual(["racha_8@2026-W02"]);
    expect(claves(r, "semana")).toEqual(["semana_cumplida@2026-W07", "semana_cumplida@2026-W08", "semana_cumplida@2026-W09"]);
  });

  it("con la ventana de 60 semanas del cron, una racha de 70 no se vuelve a premiar al correrse la ventana", () => {
    // 70 semanas cumplidas con ≥ 3 nados: la primera pasada ve todo y otorga.
    const todas = semanas(Array.from({ length: 70 }, () => "C").join(" "), { nadosHechos: 3 });
    const primera = evaluar({ semanas: todas });
    expect(claves(primera, "racha")).toEqual(["racha_4@2026-W02", "racha_8@2026-W02", "racha_12@2026-W02", "racha_26@2026-W02"]);
    expect(claves(primera, "agua")).toHaveLength(17); // 4, 8, … 68
    const ganadas = primera.map(({ clave, periodo }) => ({ clave, periodo }));
    // Las pasadas siguientes solo ven las últimas 60: la racha «empieza» 10 semanas más tarde.
    for (const corte of [1, 10, 30]) {
      const ventana = todas.slice(corte, corte + 60);
      const otra = evaluar({ semanas: ventana, ganadas });
      expect(claves(otra, "racha"), `corte ${corte}`).toEqual([]);
      expect(claves(otra, "agua"), `corte ${corte}`).toEqual([]);
    }
  });

  it("una racha NUEVA (tras romperse) sí vuelve a dar sus umbrales aunque ya los ganara antes", () => {
    const s = semanas("C C C C R C C C C");
    const ganadas = [{ clave: "racha_4" as const, periodo: "2026-W02" }];
    expect(claves(evaluar({ semanas: s, ganadas }), "racha")).toEqual(["racha_4@2026-W07"]);
  });

  it("por defecto, nada anterior al lanzamiento", () => {
    const r = evaluarInsignias({ ...vacio, semanas: semanas("C C C C") }, { hoy: HOY });
    expect(r).toEqual([]);
    expect(PARAMETROS_GRUPO_SOCIAL.inicioInsignias).toBe("2026-11-02");
  });
});

describe("agua constante", () => {
  const conNados = (patron: string) =>
    patron.split(" ").map((n, i): SemanaDeAtleta => ({
      semana: sumarDias(L0, 7 * i),
      planificadas: n === "L" || n === "-" ? (n === "-" ? 0 : 5) : 5,
      hechas: 5,
      nadosHechos: n === "L" || n === "-" ? 0 : Number(n),
      segundosHechos: 0,
      lesion: n === "L",
      grupoPlanificadas: 0,
      grupoHechas: 0,
      metaPct: null,
    }));

  it("≥ 3 nados 4 semanas seguidas, y otra vez a las 8", () => {
    expect(claves(evaluar({ semanas: conNados("3 3 4 3") }), "agua")).toEqual(["agua_constante@2026-W02+4"]);
    expect(claves(evaluar({ semanas: conNados("3 3 3 3 3 3 3 3") }), "agua")).toEqual([
      "agua_constante@2026-W02+4",
      "agua_constante@2026-W02+8",
    ]);
  });

  it("una semana con 2 rompe; lesión o sin plan no rompen", () => {
    expect(claves(evaluar({ semanas: conNados("3 3 2 3 3") }), "agua")).toEqual([]);
    expect(claves(evaluar({ semanas: conNados("3 3 L 3 3") }), "agua")).toEqual(["agua_constante@2026-W02+4"]);
    expect(claves(evaluar({ semanas: conNados("3 - 3 3 3") }), "agua")).toEqual(["agua_constante@2026-W02+4"]);
  });
});

describe("meta del grupo", () => {
  it("el grupo llega y él cumple", () => {
    const s = semanas("C", { grupoPlanificadas: 20, grupoHechas: 17 });
    const r = evaluar({ semanas: s });
    expect(claves(r, "meta")).toEqual(["meta_del_grupo@2026-W02"]);
    expect(r.find((x) => x.clave === "meta_del_grupo")!.detalle).toEqual({ grupo_pct: 85, meta_pct: 85 });
  });

  it("el grupo se queda a 84 %, no", () => {
    expect(claves(evaluar({ semanas: semanas("C", { grupoPlanificadas: 100, grupoHechas: 84 }) }), "meta")).toEqual([]);
  });

  it("él no cumplió, no (aunque el grupo llegue)", () => {
    expect(claves(evaluar({ semanas: semanas("R", { grupoPlanificadas: 10, grupoHechas: 10 }) }), "meta")).toEqual([]);
  });

  it("la meta propia del grupo manda", () => {
    expect(
      claves(evaluar({ semanas: semanas("C", { grupoPlanificadas: 100, grupoHechas: 82, metaPct: 80 }) }), "meta"),
    ).toEqual(["meta_del_grupo@2026-W02"]);
  });

  it("sin plan del grupo, no", () => {
    expect(claves(evaluar({ semanas: semanas("C") }), "meta")).toEqual([]);
  });
});

describe("la vuelta", () => {
  it("2 bajas y 2 cumplidas", () => {
    expect(claves(evaluar({ semanas: semanas("B B C C") }), "vuelta")).toEqual(["vuelta@2026-W05"]);
  });

  it("con una sola baja, no", () => {
    expect(claves(evaluar({ semanas: semanas("C B C C") }), "vuelta")).toEqual([]);
  });

  it("la lesión cuenta como baja", () => {
    expect(claves(evaluar({ semanas: semanas("L L C C") }), "vuelta")).toEqual(["vuelta@2026-W05"]);
    expect(claves(evaluar({ semanas: semanas("B L C C") }), "vuelta")).toEqual(["vuelta@2026-W05"]);
  });

  it("las semanas sin plan (y sin lesión) se saltan", () => {
    expect(claves(evaluar({ semanas: semanas("B B - C C") }), "vuelta")).toEqual(["vuelta@2026-W06"]);
    expect(claves(evaluar({ semanas: semanas("B - B C - C") }), "vuelta")).toEqual(["vuelta@2026-W07"]);
  });

  it("una semana normal (entre 30 y 80 %) entre medias la corta", () => {
    expect(claves(evaluar({ semanas: semanas("B B C R C") }), "vuelta")).toEqual([]);
    expect(claves(evaluar({ semanas: semanas("B R C C") }), "vuelta")).toEqual([]);
  });

  it("se da una vez por vuelta, no cada semana que sigue", () => {
    expect(claves(evaluar({ semanas: semanas("B B C C C C") }), "vuelta")).toEqual(["vuelta@2026-W05"]);
    expect(claves(evaluar({ semanas: semanas("B B C C B B B C C") }), "vuelta")).toEqual([
      "vuelta@2026-W05",
      "vuelta@2026-W10",
    ]);
  });
});

describe("meses", () => {
  const mes = (m: string, segundos: number, planificadas = 0, hechas = 0): MesDeAtleta => ({ mes: m, segundos, planificadas, hechas });

  it("mes constante: ≥ 85 % con al menos 4 sesiones, solo meses cerrados", () => {
    const r = evaluar(
      { meses: [mes("2026-01", 0, 20, 17), mes("2026-02", 0, 20, 16), mes("2026-03", 0, 3, 3), mes("2026-04", 0, 20, 20)] },
      null,
      "2026-04-15",
    );
    expect(claves(r, "mes_constante")).toEqual(["mes_constante@2026-01"]);
  });

  it("mes récord: más horas que ningún mes anterior, con ≥ 3 meses de histórico", () => {
    const r = evaluar({
      meses: [mes("2026-01", 10), mes("2026-02", 20), mes("2026-03", 30), mes("2026-04", 40), mes("2026-05", 40), mes("2026-06", 35)],
    });
    // 2026-03 tiene solo 2 meses detrás; 2026-05 empata (no supera).
    expect(claves(r, "mes_record")).toEqual(["mes_record@2026-04"]);
    expect(r.find((x) => x.clave === "mes_record")!.detalle).toEqual({ segundos: 40 });
  });

  it("los meses sin datos cuentan como histórico por calendario", () => {
    const r = evaluar({ meses: [mes("2026-01", 10), mes("2026-05", 5), mes("2026-06", 50)] });
    expect(claves(r, "mes_record")).toEqual(["mes_record@2026-06"]);
  });

  it("los meses anteriores al primer dato no cuentan como histórico", () => {
    const r = evaluar({ meses: [mes("2025-01", 0, 10, 0), mes("2026-01", 10), mes("2026-02", 50)] });
    expect(claves(r, "mes_record")).toEqual([]);
  });
});

describe("primera distancia", () => {
  it("el primer récord que llega a cada hito", () => {
    const r = evaluar({
      records: [
        { deporte: "carrera", dia: "2026-02-01", metros: 5000 },
        { deporte: "carrera", dia: "2026-03-01", metros: 10500 },
        { deporte: "carrera", dia: "2026-04-01", metros: 21100 },
        { deporte: "natacion", dia: "2026-03-10", metros: 2000 },
        { deporte: "ciclismo", dia: "2026-05-10", metros: 99999 },
      ],
    });
    expect(claves(r, "primera")).toEqual([
      "primera_distancia@carrera-10000",
      "primera_distancia@natacion-2000",
      "primera_distancia@carrera-21100",
    ]);
    expect(r.find((x) => x.periodo === "carrera-10000")!.detalle).toEqual({ deporte: "carrera", metros: 10000, dia: "2026-03-01" });
  });

  it("un récord grande da todos los hitos que cruza el mismo día", () => {
    const r = evaluar({ records: [{ deporte: "ciclismo", dia: "2026-06-01", metros: 170000 }] });
    expect(claves(r, "primera")).toEqual(["primera_distancia@ciclismo-100000", "primera_distancia@ciclismo-160000"]);
  });

  it("no da lo que aún no ha pasado ni lo ya ganado", () => {
    const r = evaluar(
      {
        records: [
          { deporte: "carrera", dia: "2026-03-01", metros: 10000 },
          { deporte: "natacion", dia: "2026-03-01", metros: 3000 },
        ],
        ganadas: [{ clave: "primera_distancia", periodo: "natacion-2000" }],
      },
      null,
      "2026-02-28",
    );
    expect(r).toEqual([]);
  });
});

describe("todo junto", () => {
  it("en orden cronológico", () => {
    const r = evaluar({
      semanas: semanas("C C C C"),
      records: [{ deporte: "carrera", dia: "2026-01-06", metros: 10000 }],
    });
    expect(r[0]!.clave).toBe("primera_distancia");
    expect(r.at(-1)!.clave).toBe("racha_4");
  });

  it("sin datos, nada", () => {
    expect(evaluar({})).toEqual([]);
  });
});

describe("próximas (la vitrina)", () => {
  it("racha, agua y el siguiente hito", () => {
    const s = semanas("C C C C C C").map((x) => ({ ...x, nadosHechos: 3 }));
    const p = proximas({ ...vacio, semanas: s, records: [{ deporte: "carrera", dia: "2026-01-01", metros: 12000 }] }, HOY);
    expect(p.racha).toBe(6);
    expect(p.siguienteRacha).toBe(8);
    expect(p.aguaSeguidas).toBe(6);
    expect(p.siguienteHito.carrera).toEqual({ mejor: 12000, hito: 21100 });
    expect(p.siguienteHito.natacion).toEqual({ mejor: 0, hito: 2000 });
  });

  it("con todas las rachas y todos los hitos, nada siguiente", () => {
    const larga = Array.from({ length: 27 }, () => "C").join(" ");
    const p = proximas({ ...vacio, semanas: semanas(larga), records: [{ deporte: "ciclismo", dia: "2026-01-01", metros: 200000 }] }, HOY);
    expect(p.siguienteRacha).toBeNull();
    expect(p.siguienteHito.ciclismo).toBeNull();
  });
});

describe("catálogo", () => {
  it("cada clave tiene nombre y descripción", () => {
    const c = catalogoDeInsignias();
    for (const k of CLAVES_INSIGNIA) {
      expect(c[k].nombre.length).toBeGreaterThan(0);
      expect(c[k].descripcion.length).toBeGreaterThan(0);
    }
    expect(c.semana_cumplida.descripcion).toContain("80 %");
  });

  it("los títulos del feed", () => {
    expect(tituloDeInsignia("primera_distancia", "carrera-21100")).toBe("Primeros 21,1 km corriendo");
    expect(tituloDeInsignia("primera_distancia", "natacion-2000")).toBe("Primeros 2 km nadando");
    expect(tituloDeInsignia("primera_distancia", "ciclismo-160000")).toBe("Primeros 160 km en bici");
    expect(tituloDeInsignia("racha_8", "2026-W45")).toBe("8 semanas seguidas");
    expect(tituloDeInsignia("primera_distancia", "rara")).toBe("Primera distancia");
  });

  it("valida las claves", () => {
    expect(esClaveInsignia("racha_26")).toBe(true);
    expect(esClaveInsignia("racha_5")).toBe(false);
  });
});
