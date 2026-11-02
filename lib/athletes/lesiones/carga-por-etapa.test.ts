/**
 * Tests de la CARGA DE LA ETAPA (`carga-por-etapa.ts`) y de cómo la cumplen
 * los caminos: `restriccionesQueRigen`/`parseRestrictions` (códigos y factor),
 * `adaptarPorLesion` (reducir, tope de zona leído del texto libre) y la carga
 * del mapa (`factorDeCargaPorLesion`). El caso de Iván y Alejandro: una vuelta
 * SIN restricciones escritas ya no pasa la semana del grupo tal cual. Puro.
 */
import { describe, expect, it } from "vitest";

import { parseRestrictions, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { adaptarPorLesion, type CatalogoParaSustituir, type SesionPropuesta } from "./adaptar";
import {
  PARAMETROS_DE_CARGA_POR_ETAPA,
  cargaDeLaEtapa,
  cargaEnLaFecha,
  codigosDeLaCarga,
  factorDeCargaPorLesion,
  factorEnLaSemana,
  grupoDeCarga,
} from "./carga-por-etapa";
import { politicaSchema, type Etapa, type InjuryStageRow } from "./etapas";

const HOY = "2026-10-26";

function etapa(e: Etapa, inicio: string, over: Partial<InjuryStageRow> = {}): InjuryStageRow {
  return {
    id: `st-${e}`,
    injury_id: "inj",
    orden: 1,
    etapa: e,
    inicio_previsto: inicio,
    fin_previsto: null,
    inicio_real: inicio,
    fin_real: null,
    restrictions: [],
    solo_aviso: [],
    politica: { excepciones: [] },
    vuelta_family_id: null,
    vuelta_peldano_inicial: null,
    vuelta_ritmo: null,
    umbral_dolor: null,
    criterio_paso: null,
    ...over,
  };
}

function lesion(zona: AthleteInjuryRow["body_zone"], st: InjuryStageRow, over: Partial<AthleteInjuryRow> = {}): AthleteInjuryRow {
  return {
    id: "inj",
    athlete_id: "ale",
    body_zone: zona,
    side: "izq",
    status: st.etapa === "vuelta" ? "recuperandose" : "activa",
    severity: null,
    title: null,
    notes: null,
    started_on: st.inicio_real,
    resolved_on: null,
    source: "coach",
    created_at: "",
    updated_at: "",
    tejido: null,
    objetivo_gestion: null,
    etapa_actual_id: st.id,
    etapas: [st],
    ...over,
  };
}

const catalogo: CatalogoParaSustituir = {
  elegir: () => null,
  peldanoDeVuelta: () => null,
  disciplinaDeFamilia: () => null,
};

const sesion = (over: Partial<SesionPropuesta> = {}): SesionPropuesta => ({
  fecha: "2026-11-02",
  disciplina: "carrera",
  zona: null,
  tipo: "suave",
  tipoDeducido: true,
  duracionS: 2700,
  workoutId: null,
  titulo: "Carrera\n45'Z1",
  ...over,
});

function adaptar(s: SesionPropuesta, l: AthleteInjuryRow[]) {
  return adaptarPorLesion({ sesion: s, lesiones: l, contexto: { fase: "base", mismoDia: [], ordenEnLaSemana: 1, diasDePiscina: null }, catalogo, hoy: HOY });
}

describe("los números de partida", () => {
  it("el grupo: el tejido manda si es hueso o tendón; si no, la zona", () => {
    expect(grupoDeCarga({ body_zone: "gemelo_soleo" })).toBe("pantorrilla");
    expect(grupoDeCarga({ body_zone: "tobillo" })).toBe("tobillo");
    expect(grupoDeCarga({ body_zone: "gemelo_soleo", tejido: "tendon" })).toBe("tendon");
    expect(grupoDeCarga({ body_zone: "tobillo", tejido: "hueso" })).toBe("hueso");
    expect(grupoDeCarga({ body_zone: "rodilla" })).toBe("otra");
  });

  it("cada número lleva su procedencia y su fuente", () => {
    for (const g of Object.values(PARAMETROS_DE_CARGA_POR_ETAPA)) {
      for (const c of Object.values(g)) {
        expect(c.fuente.length).toBeGreaterThan(0);
        expect(["RESPALDO", "EXTRAPOLADO", "OPINION_EXPERTA", "SIN_RESPALDO"]).toContain(c.procedencia);
      }
    }
  });

  it("la subida es lineal hasta el 100 % y no pasa de 1", () => {
    const n = { factorInicial: 0.45, semanasHasta100: 4 };
    expect([0, 1, 2, 3, 4, 9].map((s) => factorEnLaSemana(n, s))).toEqual([0.45, 0.59, 0.73, 0.86, 1, 1]);
    expect(factorEnLaSemana({ factorInicial: 0.5, semanasHasta100: null }, 9)).toBe(0.5);
  });

  it("lo que él pone en la etapa (`politica.carga`) manda y sobrevive al guardado", () => {
    const politica = politicaSchema.parse({ excepciones: [], carga: { factorInicial: 0.6, topeZonaMientrasSube: null } });
    expect(politica.carga).toEqual({ factorInicial: 0.6, topeZonaMientrasSube: null });
    const c = cargaDeLaEtapa({ body_zone: "tobillo" }, { etapa: "vuelta", politica });
    expect(c).toMatchObject({ factorInicial: 0.6, semanasHasta100: 4, topeZonaMientrasSube: null, suya: true });
  });
});

describe("en una fecha", () => {
  it("Alejandro (tobillo, vuelta desde el 17-oct): el 2-nov es la semana 3, al 73 % y con tope Z2", () => {
    const l = lesion("tobillo", etapa("vuelta", "2026-10-17"));
    const c = cargaEnLaFecha(l, "2026-11-02", HOY)!;
    expect(c).toMatchObject({ semana: 2, factor: 0.73, topeZona: "Z2", disciplinas: ["carrera"] });
    expect(codigosDeLaCarga(c)).toEqual(["tope_zona:carrera:Z2"]);
  });

  it("Iván (gemelo/sóleo, vuelta desde el 16-ago): ya está al 100 %: no ajusta nada", () => {
    expect(cargaEnLaFecha(lesion("gemelo_soleo", etapa("vuelta", "2026-08-16")), "2026-11-02", HOY)).toBeNull();
  });

  it("en aguda la disciplina que carga no se hace: `sin:carrera`", () => {
    const c = cargaEnLaFecha(lesion("gemelo_soleo", etapa("aguda", "2026-10-20")), "2026-11-02", HOY)!;
    expect(c.factor).toBe(0);
    expect(codigosDeLaCarga(c)).toEqual(["sin:carrera"]);
  });

  it("una zona sin números (rodilla sin tejido) y el alta no ajustan", () => {
    expect(cargaEnLaFecha(lesion("rodilla", etapa("vuelta", "2026-10-20")), "2026-11-02", HOY)).toBeNull();
    expect(cargaEnLaFecha(lesion("tobillo", etapa("alta", "2026-10-20")), "2026-11-02", HOY)).toBeNull();
  });
});

describe("la cumplen los caminos", () => {
  const alejandro = lesion("tobillo", etapa("vuelta", "2026-10-17"));

  it("las restricciones que rigen ganan los códigos y el factor (solo con fecha)", () => {
    const c = parseRestrictions([alejandro], null, { fecha: "2026-11-02", hoy: HOY });
    expect(c.zoneCapByDiscipline.get("carrera")).toBe("Z2");
    expect(c.volumeFactorByDiscipline.get("carrera")).toEqual({ factor: 0.73, injuryId: "inj" });
    const sinFecha = parseRestrictions([alejandro], null);
    expect(sinFecha.zoneCapByDiscipline.size).toBe(0);
    expect(sinFecha.volumeFactorByDiscipline.size).toBe(0);
  });

  it("gana la más restrictiva: su tope escrito (Z1) sobre el de la carga (Z2)", () => {
    const l = lesion("tobillo", etapa("vuelta", "2026-10-17", { restrictions: ["tope_zona:carrera:Z1"] }));
    expect(parseRestrictions([l], null, { fecha: "2026-11-02", hoy: HOY }).zoneCapByDiscipline.get("carrera")).toBe("Z1");
  });

  it("un rodaje de texto libre se recorta a su fracción, CON su texto (antes decía 45′ y duraba 35′) y la marca «por lesión»", () => {
    const r = adaptar(sesion(), [alejandro]);
    expect(r.accion).toBe("reducir");
    if (r.accion !== "reducir") return;
    expect(r.por).toMatchObject({ workoutId: null, titulo: "Carrera\n35'Z1", duracionS: 2100 });
    expect(r.porque).toBe("por lesión: tobillo izquierdo · vuelta progresiva · semana 3 · rodaje de carrera (leída como rodaje) → 73 % · 35′");
    expect(r.sinPlan).toBe(true);
  });

  it("unas series escritas a mano se leen por su zona MAYOR y chocan con el tope", () => {
    const r = adaptar(sesion({ titulo: "Carrera\n12' Z1\n2x(3x100Z8 r=2')\n2x2'Z6", tipo: "series", duracionS: 3690 }), [alejandro]);
    expect(r.accion).not.toBe("mantener");
    expect(r.accion === "mantener" ? "" : r.porque).toMatch(/series de carrera/);
  });

  it("la bici y el agua no se tocan", () => {
    expect(adaptar(sesion({ disciplina: "ciclismo", titulo: "Ciclismo\n90'Z1" }), [alejandro]).accion).toBe("mantener");
  });

  it("el mapa: el factor por disciplina en un día (gana el más bajo entre lesiones)", () => {
    const aguda = lesion("gemelo_soleo", etapa("aguda", "2026-10-25"), { id: "inj2" });
    expect(factorDeCargaPorLesion([alejandro], "2026-11-02", HOY)).toEqual({ carrera: 0.73 });
    expect(factorDeCargaPorLesion([alejandro, aguda], "2026-11-02", HOY)).toEqual({ carrera: 0 });
    expect(factorDeCargaPorLesion([alejandro], "2026-12-01", HOY)).toEqual({});
  });
});

describe("clavícula con rodillo (batería del 2-nov)", () => {
  // Su decisión del 24-oct: «clavícula: depende de si tiene rodillo». Con rodillo la etapa
  // trae `solo_rodillo` y la bici SE MANTIENE; la carga del hueso (factor 0 en aguda) no la quita.
  const conRodillo = (e: Etapa) =>
    lesion("clavicula", etapa(e, "2026-10-20", { restrictions: ["sin:natacion", "solo_rodillo"] }), { tejido: "hueso" });

  it("en aguda la carga quita el agua, no la bici en rodillo", () => {
    const c = cargaEnLaFecha(conRodillo("aguda"), "2026-11-02", HOY)!;
    expect(c.disciplinas).toEqual(["natacion"]);
    expect(codigosDeLaCarga(c)).toEqual(["sin:natacion"]);
    const r = parseRestrictions([conRodillo("aguda")], null, { fecha: "2026-11-02", hoy: HOY });
    expect(r.excludedDisciplines.has("ciclismo")).toBe(false);
    expect(r.bikeIndoorOnly).toBe(true);
  });

  it("sin rodillo (sin:ciclismo en la etapa) la bici sigue fuera", () => {
    const l = lesion("clavicula", etapa("aguda", "2026-10-20", { restrictions: ["sin:natacion", "sin:ciclismo"] }), { tejido: "hueso" });
    expect(cargaEnLaFecha(l, "2026-11-02", HOY)!.disciplinas).toEqual(["natacion", "ciclismo"]);
  });
});
