import { describe, expect, it } from "vitest";

import {
  CLAVES_INSIGNIA,
  catalogoDeInsignias,
  escaleraDeInsignia,
  esClaveInsignia,
  evaluarInsignias,
  nivelDeInsignia,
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

type Tipo = "C" | "R" | "B" | "-" | "0";

/**
 * Una semana por letra: C cumplida (5/5), R rota (3/5 = 60 %), B baja (1/5 = 20 %),
 * «-» sin plan, 0 nada hecho (0/5). No hay «lesión»: las insignias no la miran.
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
      metaAlcanzada: null,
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
      case "0":
        return { ...base, hechas: 0 };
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

  it("neutra: solo sin plan (la lesión no se mira)", () => {
    expect(semanaNeutra({ planificadas: 1 })).toBe(true);
    expect(semanaNeutra({ planificadas: 0 })).toBe(true);
    expect(semanaNeutra({ planificadas: 5 })).toBe(false);
  });

  it("racha actual se salta las neutras", () => {
    expect(rachaActual(semanas("R C - C C"))).toBe(3);
    expect(rachaActual(semanas("C C 0 C"))).toBe(1);
    expect(rachaActual(semanas("C C R"))).toBe(0);
    expect(rachaActual([])).toBe(0);
  });

  it("con `hoy`, como el ranking: cerradas + la actual solo si ya está cumplida", () => {
    const enCurso = sumarDias(L0, 14 + 2); // miércoles de la 3.ª semana
    expect(rachaActual(semanas("C C R"), PARAMETROS_GRUPO_SOCIAL, enCurso)).toBe(2); // en curso sin cumplir: ni rompe ni cuenta
    expect(rachaActual(semanas("C C C"), PARAMETROS_GRUPO_SOCIAL, enCurso)).toBe(3); // ya cumplida: cuenta
    expect(rachaActual(semanas("C C R"), PARAMETROS_GRUPO_SOCIAL, sumarDias(L0, 21))).toBe(0); // cerrada sin cumplir: rompe
  });
});

describe("semana cumplida (las del año, 15-nov-2026)", () => {
  const cumplidas = (n: number, rotas = "") => semanas(`${rotas}${Array.from({ length: n }, () => "C").join(" ")}`.trim());

  it("ya no se da cada semana: se dan las cumplidas del año en sus peldaños (6, 13…)", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.semanasCumplidasAnio).toEqual([6, 13, 26, 39, 48]);
    expect(claves(evaluar({ semanas: cumplidas(5) }), "semana")).toEqual([]);
    const r = evaluar({ semanas: cumplidas(13) });
    expect(claves(r, "semana")).toEqual(["semana_cumplida@6-2026", "semana_cumplida@13-2026"]);
    expect(r.find((x) => x.periodo === "6-2026")!.detalle).toEqual({ semanas: 6, anio: "2026" });
  });

  it("las rotas no cuentan pero tampoco borran lo del año (no es una racha)", () => {
    expect(claves(evaluar({ semanas: semanas("C C R C C R C C") }), "semana")).toEqual(["semana_cumplida@6-2026"]);
  });

  it("la semana en curso no cuenta (aún puede cambiar el plan)", () => {
    // hoy = domingo de la 6.ª semana → solo 5 cerradas.
    expect(claves(evaluar({ semanas: cumplidas(6) }, null, sumarDias(L0, 7 * 5 + 5)), "semana")).toEqual([]);
  });

  it("cada año empieza de cero", () => {
    const s = semanas(Array.from({ length: 56 }, () => "C").join(" "));
    // L0 = 5-ene-2026: 52 semanas en 2026 y 4 en 2027 (aún no llega a 6).
    expect(claves(evaluar({ semanas: s }), "semana")).toEqual([
      "semana_cumplida@6-2026",
      "semana_cumplida@13-2026",
      "semana_cumplida@26-2026",
      "semana_cumplida@39-2026",
      "semana_cumplida@48-2026",
    ]);
  });

  it("no repite lo ya ganado, y las semanas sueltas de antes se leen como siempre", () => {
    const r = evaluar({ semanas: cumplidas(6), ganadas: [{ clave: "semana_cumplida", periodo: "6-2026" }] });
    expect(claves(r, "semana")).toEqual([]);
    expect(tituloDeInsignia("semana_cumplida", "13-2026")).toBe("13 semanas cumplidas en 2026");
    expect(tituloDeInsignia("semana_cumplida", "2026-W45")).toBe("Semana cumplida");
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

  it("una semana con plan y sin cumplir la rompe, haya lesión o no (la lesión no se mira)", () => {
    expect(claves(evaluar({ semanas: semanas("C C 0 C C") }), "racha")).toEqual([]);
    expect(claves(evaluar({ semanas: semanas("C C C C") }), "racha")).toEqual(["racha_4@2026-W02"]);
  });

  it("una semana rota la reinicia", () => {
    expect(claves(evaluar({ semanas: semanas("C C C R C C C C") }), "racha")).toEqual(["racha_4@2026-W06"]);
  });

  it("8, 16 y 26 en la misma racha (el 12 ya no es peldaño); y una racha nueva vuelve a dar la de 4", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.rachas).toEqual([4, 8, 16, 26, 52]);
    const larga = Array.from({ length: 26 }, () => "C").join(" ");
    const r = evaluar({ semanas: semanas(`${larga} R C C C C`) });
    expect(claves(r, "racha").map((x) => x.split("@")[0])).toEqual(["racha_4", "racha_8", "racha_16", "racha_26", "racha_4"]);
    const dosCuatro = r.filter((x) => x.clave === "racha_4").map((x) => x.periodo);
    expect(new Set(dosCuatro).size).toBe(2);
  });

  it("lo anterior a `desde` no se otorga, pero la racha sigue contando", () => {
    const s = semanas("C C C C C C C C");
    // desde = domingo de la 6.ª semana
    const desde = sumarDias(L0, 7 * 5 + 6);
    const r = evaluar({ semanas: s }, desde);
    expect(claves(r, "racha")).toEqual(["racha_8@2026-W02"]);
    // La 6.ª del año se cumplió la semana del corte: cuenta (el año suma las anteriores).
    expect(claves(r, "semana")).toEqual(["semana_cumplida@6-2026"]);
  });

  it("con la ventana de 60 semanas del cron, una racha de 70 no se vuelve a premiar al correrse la ventana", () => {
    // 70 semanas cumplidas con ≥ 3 nados: la primera pasada ve todo y otorga.
    const todas = semanas(Array.from({ length: 70 }, () => "C").join(" "), { nadosHechos: 3 });
    const primera = evaluar({ semanas: todas });
    expect(claves(primera, "racha")).toEqual([
      "racha_4@2026-W02",
      "racha_8@2026-W02",
      "racha_16@2026-W02",
      "racha_26@2026-W02",
      "racha_52@2026-W02",
    ]);
    expect(claves(primera, "agua")).toHaveLength(5); // 4, 8, 16, 26, 52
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
      planificadas: n === "-" ? 0 : 5,
      hechas: 5,
      nadosHechos: n === "-" ? 0 : Number(n),
      segundosHechos: 0,
      metaAlcanzada: null,
    }));

  it("≥ 3 nados 4 semanas seguidas, y otra vez en cada peldaño (8, 16…), no en cada múltiplo de 4", () => {
    expect(claves(evaluar({ semanas: conNados("3 3 4 3") }), "agua")).toEqual(["agua_constante@2026-W02+4"]);
    expect(claves(evaluar({ semanas: conNados(Array.from({ length: 16 }, () => "3").join(" ")) }), "agua")).toEqual([
      "agua_constante@2026-W02+4",
      "agua_constante@2026-W02+8",
      "agua_constante@2026-W02+16",
    ]);
    expect(tituloDeInsignia("agua_constante", "2026-W02+16")).toBe("Agua constante · 16 semanas");
  });

  it("una semana con plan y menos de 3 nados rompe (haya lesión o no); sin plan, no", () => {
    expect(claves(evaluar({ semanas: conNados("3 3 2 3 3") }), "agua")).toEqual([]);
    expect(claves(evaluar({ semanas: conNados("3 3 0 3 3") }), "agua")).toEqual([]);
    expect(claves(evaluar({ semanas: conNados("3 - 3 3 3") }), "agua")).toEqual(["agua_constante@2026-W02+4"]);
  });
});

describe("meta del grupo (semanas del año, 15-nov-2026)", () => {
  it("el grupo llega (lo dice la base) y él cumple, 4 semanas del año; el detalle NO lleva cifras del grupo", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.metaDelGrupoAnio).toEqual([4, 10, 20, 30, 40]);
    expect(claves(evaluar({ semanas: semanas("C C C", { metaAlcanzada: true }) }), "meta")).toEqual([]);
    const r = evaluar({ semanas: semanas("C C R C C", { metaAlcanzada: true }) });
    expect(claves(r, "meta")).toEqual(["meta_del_grupo@4-2026"]);
    expect(r.find((x) => x.clave === "meta_del_grupo")!.detalle).toEqual({ semanas: 4, anio: "2026" });
    expect(tituloDeInsignia("meta_del_grupo", "4-2026")).toBe("Meta del grupo · 4 semanas en 2026");
    expect(tituloDeInsignia("meta_del_grupo", "2026-W45")).toBe("Meta del grupo");
  });

  it("el grupo no llega (o él no comparte: la base manda false), no", () => {
    expect(claves(evaluar({ semanas: semanas("C C C C", { metaAlcanzada: false }) }), "meta")).toEqual([]);
  });

  it("él no cumplió, no (aunque el grupo llegue)", () => {
    expect(claves(evaluar({ semanas: semanas("R R R R", { metaAlcanzada: true }) }), "meta")).toEqual([]);
  });

  it("sin el dato (lo que lee el atleta: null), no se decide", () => {
    expect(claves(evaluar({ semanas: semanas("C C C C") }), "meta")).toEqual([]);
  });
});

describe("la vuelta", () => {
  it("2 bajas y 2 cumplidas", () => {
    expect(claves(evaluar({ semanas: semanas("B B C C") }), "vuelta")).toEqual(["vuelta@2026-W05"]);
  });

  it("con una sola baja, no", () => {
    expect(claves(evaluar({ semanas: semanas("C B C C") }), "vuelta")).toEqual([]);
  });

  it("solo cuentan como bajas las semanas por debajo del 30 % de su plan (la lesión no se mira)", () => {
    expect(claves(evaluar({ semanas: semanas("0 B C C") }), "vuelta")).toEqual(["vuelta@2026-W05"]);
    expect(claves(evaluar({ semanas: semanas("R R C C") }), "vuelta")).toEqual([]);
  });

  it("las semanas sin plan se saltan", () => {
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

  it("mes constante: meses SEGUIDOS ≥ 85 % (con ≥ 4 sesiones; los de menos, neutros), solo cerrados", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.mesesConstantesSeguidos).toEqual([2, 3, 6, 9, 12]);
    const r = evaluar(
      {
        meses: [
          mes("2026-01", 0, 20, 17),
          mes("2026-02", 0, 3, 3), // sin plan suficiente: ni rompe ni cuenta
          mes("2026-03", 0, 20, 18),
          mes("2026-04", 0, 20, 16), // 80 %: rompe
          mes("2026-05", 0, 20, 20),
          mes("2026-06", 0, 20, 20), // en curso
        ],
      },
      null,
      "2026-06-15",
    );
    expect(claves(r, "mes_constante")).toEqual(["mes_constante@2-2026-01"]);
    expect(r.find((x) => x.clave === "mes_constante")!.detalle).toEqual({ meses: 2, desde: "2026-01" });
    expect(tituloDeInsignia("mes_constante", "3-2026-01")).toBe("3 meses constantes seguidos");
    expect(tituloDeInsignia("mes_constante", "2026-01")).toBe("Mes constante");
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
      "primera_distancia@natacion-1500",
      "primera_distancia@natacion-1900",
      "primera_distancia@carrera-15000",
      "primera_distancia@carrera-21100",
      "primera_distancia@ciclismo-60000",
    ]);
    expect(r.find((x) => x.periodo === "carrera-10000")!.detalle).toEqual({ deporte: "carrera", metros: 10000, dia: "2026-03-01" });
  });

  it("un récord grande da todos los hitos que cruza el mismo día", () => {
    const r = evaluar({ records: [{ deporte: "ciclismo", dia: "2026-06-01", metros: 170000 }] });
    expect(claves(r, "primera")).toEqual([
      "primera_distancia@ciclismo-60000",
      "primera_distancia@ciclismo-100000",
      "primera_distancia@ciclismo-150000",
    ]);
  });

  it("bici: 60, 100, 150, 200 y 250 km (el 160 de antes no es peldaño)", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.hitos.ciclismo).toEqual([60000, 100000, 150000, 200000, 250000]);
    const r = evaluar({ records: [{ deporte: "ciclismo", dia: "2026-06-01", metros: 205000 }] });
    expect(r.map((x) => x.periodo)).toEqual(["ciclismo-60000", "ciclismo-100000", "ciclismo-150000", "ciclismo-200000"]);
  });

  it("natación: olímpico, 70.3, Ironman, 6 y 10 km, y solo el que cruza (en UNA sesión)", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.hitos.natacion).toEqual([1500, 1900, 3800, 6000, 10000]);
    const r = evaluar({ records: [{ deporte: "natacion", dia: "2026-06-01", metros: 3450 }] });
    expect(r.map((x) => x.periodo)).toEqual(["natacion-1500", "natacion-1900"]);
    expect(evaluar({ records: [{ deporte: "natacion", dia: "2026-06-01", metros: 10000 }] })).toHaveLength(5);
    expect(evaluar({ records: [{ deporte: "natacion", dia: "2026-06-01", metros: 1499 }] })).toEqual([]);
    // Dos nados de 1 km NO suman 2 km: cada récord es de una sesión.
    const sueltos = evaluar({
      records: [
        { deporte: "natacion", dia: "2026-06-01", metros: 1500 },
        { deporte: "natacion", dia: "2026-06-03", metros: 1500 },
      ],
    });
    expect(sueltos.map((x) => x.periodo)).toEqual(["natacion-1500"]);
  });

  it("lo que se cruzó antes del lanzamiento no se reparte (sin histórico)", () => {
    const r = evaluar(
      { records: [{ deporte: "natacion", dia: "2026-10-20", metros: 6000 }] },
      PARAMETROS_GRUPO_SOCIAL.inicioInsignias,
      "2026-11-08",
    );
    expect(r).toEqual([]);
    const despues = evaluar(
      {
        records: [
          { deporte: "natacion", dia: "2026-10-20", metros: 2500 },
          { deporte: "natacion", dia: "2026-11-05", metros: 4200 },
        ],
      },
      PARAMETROS_GRUPO_SOCIAL.inicioInsignias,
      "2026-11-08",
    );
    // 1,5 y 1,9 km ya estaban cruzados en octubre; 3,8 es nuevo.
    expect(despues.map((x) => x.periodo)).toEqual(["natacion-3800"]);
  });

  it("no da lo que aún no ha pasado ni lo ya ganado", () => {
    const r = evaluar(
      {
        records: [
          { deporte: "carrera", dia: "2026-03-01", metros: 10000 },
          { deporte: "natacion", dia: "2026-03-01", metros: 3000 },
        ],
        ganadas: [{ clave: "primera_distancia", periodo: "natacion-1900" }],
      },
      null,
      "2026-02-28",
    );
    expect(r).toEqual([]);
  });
});

describe("desnivel en una salida", () => {
  it("umbrales: carrera 250 a 2500 y bici 500 a 4500 (el Everesting sale de la escalera)", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.hitosDesnivel).toEqual({ carrera: [250, 500, 1000, 1500, 2500], ciclismo: [500, 1000, 2000, 3000, 4500] });
  });

  it("da cada hito que cruza una sola salida, por deporte", () => {
    const r = evaluar({
      desniveles: [
        { deporte: "ciclismo", dia: "2026-05-01", metros: 1250 },
        { deporte: "carrera", dia: "2026-05-02", metros: 480 },
      ],
    });
    expect(claves(r, "desnivel")).toEqual(["desnivel@ciclismo-500", "desnivel@ciclismo-1000", "desnivel@carrera-250"]);
    expect(r[0]!.detalle).toEqual({ deporte: "ciclismo", metros: 500, dia: "2026-05-01" });
  });

  it("3100 m en bici se queda en el 3000; 2600 m corriendo llega al techo de la carrera", () => {
    const r = evaluar({
      desniveles: [
        { deporte: "ciclismo", dia: "2026-05-01", metros: 3100 },
        { deporte: "carrera", dia: "2026-05-02", metros: 2600 },
      ],
    });
    expect(r.filter((x) => x.clave === "desnivel" && x.periodo.startsWith("ciclismo")).map((x) => x.periodo)).toEqual([
      "ciclismo-500",
      "ciclismo-1000",
      "ciclismo-2000",
      "ciclismo-3000",
    ]);
    expect(r.filter((x) => x.clave === "desnivel" && x.periodo.startsWith("carrera")).map((x) => x.periodo)).toEqual([
      "carrera-250",
      "carrera-500",
      "carrera-1000",
      "carrera-1500",
      "carrera-2500",
    ]);
  });

  it("sin datos de desnivel (base antigua) no hay nada, y lo ya ganado no se repite", () => {
    expect(evaluar({})).toEqual([]);
    const r = evaluar({
      desniveles: [{ deporte: "carrera", dia: "2026-05-02", metros: 600 }],
      ganadas: [
        { clave: "desnivel", periodo: "carrera-250" },
        { clave: "desnivel", periodo: "carrera-500" },
      ],
    });
    expect(r).toEqual([]);
  });

  it("no se otorga lo cruzado antes del lanzamiento", () => {
    const r = evaluar(
      { desniveles: [{ deporte: "ciclismo", dia: "2026-10-31", metros: 900 }] },
      PARAMETROS_GRUPO_SOCIAL.inicioInsignias,
      "2026-11-08",
    );
    expect(r).toEqual([]);
  });

  it("próximas: el siguiente hito de desnivel de cada deporte", () => {
    const p = proximas({ ...vacio, desniveles: [{ deporte: "ciclismo", dia: "2026-01-01", metros: 1200 }] }, HOY);
    expect(p.siguienteDesnivel.ciclismo).toEqual({ mejor: 1200, hito: 2000 });
    expect(p.siguienteDesnivel.carrera).toEqual({ mejor: 0, hito: 250 });
    const tope = proximas({ ...vacio, desniveles: [{ deporte: "carrera", dia: "2026-01-01", metros: 9000 }] }, HOY);
    expect(tope.siguienteDesnivel.carrera).toBeNull();
    // El Everesting ya no se otorga; el de quien lo tuviera se lee como aurora.
    const ev = evaluar({ desniveles: [{ deporte: "ciclismo", dia: "2026-05-01", metros: 8900 }] });
    expect(ev.map((x) => x.periodo)).not.toContain("ciclismo-8848");
    expect(nivelDeInsignia("desnivel", "ciclismo-8848")).toBe("aurora");
  });

  it("títulos", () => {
    expect(tituloDeInsignia("desnivel", "ciclismo-1000")).toBe("+1000 m de desnivel en bici");
    expect(tituloDeInsignia("desnivel", "carrera-500")).toBe("+500 m de desnivel corriendo");
    expect(tituloDeInsignia("desnivel", "rara")).toBe("Desnivel");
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
    expect(p.siguienteAgua).toBe(8);
    expect(p.cumplidasAnio).toBe(0); // HOY es de 2027: el año empieza de cero
    expect(p.siguienteCumplidasAnio).toBe(6);
    expect(p.siguienteHito.carrera).toEqual({ mejor: 12000, hito: 15000 });
    expect(p.siguienteHito.natacion).toEqual({ mejor: 0, hito: 1500 });
  });

  it("meses constantes seguidos: los que lleva y el siguiente peldaño", () => {
    const m = (mes: string, hechas: number) => ({ mes, segundos: 0, planificadas: 20, hechas });
    const p = proximas({ ...vacio, meses: [m("2026-01", 10), m("2026-02", 18), m("2026-03", 19), m("2026-04", 20)] }, "2026-04-10");
    expect(p.mesesConstantes).toBe(2);
    expect(p.siguienteMesesConstantes).toBe(3);
  });

  it("la racha de la vitrina cuenta como el ranking: la semana en curso solo si ya está cumplida", () => {
    const enCurso = sumarDias(L0, 7 * 5 + 2); // miércoles de la 6.ª semana
    expect(proximas({ ...vacio, semanas: semanas("C C C C C R") }, enCurso).racha).toBe(5);
    expect(proximas({ ...vacio, semanas: semanas("C C C C C C") }, enCurso).racha).toBe(6);
    expect(proximas({ ...vacio, semanas: semanas("C C C C C R") }, sumarDias(L0, 7 * 6)).racha).toBe(0);
  });

  it("con todas las rachas y todos los hitos, nada siguiente", () => {
    const larga = Array.from({ length: 53 }, () => "C").join(" ");
    const p = proximas({ ...vacio, semanas: semanas(larga), records: [{ deporte: "ciclismo", dia: "2026-01-01", metros: 250000 }] }, HOY);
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
    expect(tituloDeInsignia("primera_distancia", "ciclismo-150000")).toBe("Primeros 150 km en bici");
    // El 160 que alguien ya ganó antes del cambio sigue leyéndose (el título sale del periodo).
    expect(tituloDeInsignia("primera_distancia", "ciclismo-160000")).toBe("Primeros 160 km en bici");
    expect(tituloDeInsignia("primera_distancia", "natacion-10000")).toBe("Primeros 10 km nadando");
    expect(tituloDeInsignia("primera_distancia", "natacion-1900")).toBe("Primeros 1,9 km nadando");
    expect(tituloDeInsignia("racha_8", "2026-W45")).toBe("8 semanas seguidas");
    expect(tituloDeInsignia("racha_52", "2026-W45")).toBe("52 semanas seguidas");
    expect(tituloDeInsignia("racha_12", "2026-W45")).toBe("12 semanas seguidas");
    expect(tituloDeInsignia("primera_distancia", "rara")).toBe("Primera distancia");
  });

  it("valida las claves", () => {
    expect(esClaveInsignia("racha_26")).toBe(true);
    expect(esClaveInsignia("racha_16")).toBe(true);
    expect(esClaveInsignia("racha_5")).toBe(false);
  });

  it("cada peldaño de cada escalera es una clave (las rachas, en el CHECK de la base)", () => {
    for (const n of PARAMETROS_GRUPO_SOCIAL.rachas) expect(esClaveInsignia(`racha_${n}`), `racha_${n}`).toBe(true);
  });
});

describe("la escalera (15-nov-2026)", () => {
  it("cinco peldaños, cobre a aurora: el k es el nivel k", () => {
    const e = escaleraDeInsignia("primera_distancia", "carrera-21100")!;
    expect(e.peldanos.map((x) => x.nivel)).toEqual(["cobre", "plata", "oro", "platino", "aurora"]);
    expect(e.peldanos.map((x) => x.etiqueta)).toEqual(["10 km", "15 km", "21,1 km", "30 km", "42,2 km"]);
    expect(e.indice).toBe(2);
    expect(e.nivel).toBe("oro");
    expect(e.antigua).toBe(false);
    expect(e.peldanos[4]!.periodo).toBe("carrera-42200");
  });

  it("las ganadas con un umbral de antes se conservan y toman el peldaño más alto que alcanzan (o cobre)", () => {
    expect(escaleraDeInsignia("primera_distancia", "natacion-1000")).toMatchObject({ nivel: "cobre", antigua: true, indice: -1 });
    expect(nivelDeInsignia("primera_distancia", "natacion-2000")).toBe("plata"); // ≥ 1,9 km
    expect(nivelDeInsignia("primera_distancia", "natacion-7000")).toBe("platino"); // ≥ 6 km
    expect(nivelDeInsignia("primera_distancia", "ciclismo-160000")).toBe("oro"); // ≥ 150 km
    expect(nivelDeInsignia("racha_12", "2026-W02")).toBe("plata"); // ≥ 8
    expect(nivelDeInsignia("racha_52", "2026-W02")).toBe("aurora");
    expect(nivelDeInsignia("semana_cumplida", "2026-W45")).toBe("cobre");
    expect(nivelDeInsignia("meta_del_grupo", "2026-W45")).toBe("cobre");
    expect(nivelDeInsignia("mes_constante", "2026-10")).toBe("cobre");
    expect(nivelDeInsignia("agua_constante", "2026-W02+12")).toBe("plata");
    expect(nivelDeInsignia("desnivel_mes", "ciclismo-2500-2026-11")).toBe("cobre");
    expect(nivelDeInsignia("racha_dias", "14-2026-10-26")).toBe("plata");
    expect(nivelDeInsignia("gran_fondo", "ciclismo")).toBe("plata"); // el de 100 km + 1.500 m
  });

  it("las del año, los meses seguidos y el agua", () => {
    expect(nivelDeInsignia("semana_cumplida", "26-2026")).toBe("oro");
    expect(nivelDeInsignia("mes_constante", "12-2026-01")).toBe("aurora");
    expect(escaleraDeInsignia("semana_cumplida", "13-2026")!.peldanos.map((x) => x.periodo)).toEqual([
      "6-2026",
      "13-2026",
      "26-2026",
      "39-2026",
      "48-2026",
    ]);
  });

  it("meta del mes y récord del grupo suben con las veces; sin veces, sin nivel", () => {
    expect(nivelDeInsignia("meta_mes_total", "2026-11", 1)).toBe("cobre");
    expect(nivelDeInsignia("meta_mes_total", "2026-11", 7)).toBe("oro");
    expect(nivelDeInsignia("record_grupo_carrera", "2026-11", 10)).toBe("aurora");
    expect(nivelDeInsignia("meta_mes_total", "2026-11")).toBeNull();
  });

  it("sin escalera: la vuelta y el mes récord", () => {
    expect(escaleraDeInsignia("vuelta", "2026-W05")).toBeNull();
    expect(escaleraDeInsignia("mes_record", "2026-10")).toBeNull();
  });
});
