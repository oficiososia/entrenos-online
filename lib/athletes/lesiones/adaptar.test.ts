/**
 * Tests de `adaptarPorLesion`: una tabla de casos por restricción × tipo ×
 * fase con su `porque`, y las reglas transversales (nunca inventa, no rompe
 * otra lesión, no dos duras el mismo día, piscina, sin plan de gestión, los
 * cuatro objetivos, la etapa por fecha, la escalera de vuelta). Puro.
 */
import { describe, expect, it } from "vitest";

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { adaptarPorLesion, adaptarPorLesionEnSuSemana, textoDeIntencion, type CatalogoParaSustituir, type SesionPropuesta } from "./adaptar";
import { etapaDesdeEstado, type InjuryStageRow, type ObjetivoDeGestion } from "./etapas";
import { MATRIZ, PARAMETROS_DE_LA_MATRIZ } from "./matriz";
import { REGLAS_DEL_TRASLADO_Y_EL_RECORTE, duracionDelTexto } from "@/lib/workouts/trasladar-sesion";

const HOY = "2026-10-22";

/** Su catálogo: un entreno por disciplina y zona (id = 100·disc + zona). */
const DISC_ID: Record<string, number> = { natacion: 1, ciclismo: 2, carrera: 3 };
function catalogo(sinEntreno: string[] = []): CatalogoParaSustituir {
  return {
    elegir: ({ disciplina, zona }) => {
      if (sinEntreno.includes(`${disciplina}:${zona}`)) return null;
      const z = Number(zona.slice(1));
      return { workoutId: DISC_ID[disciplina]! * 100 + z, titulo: `${disciplina} ${zona}` };
    },
    peldanoDeVuelta: (familyId, n) => (familyId === "fam-vuelta" && n <= 6 ? { workoutId: 900 + n, titulo: `Vuelta ${n}`, total: 6 } : null),
    disciplinaDeFamilia: (id) => (id === "fam-vuelta" ? "carrera" : null),
    nombreDeFamilia: (id) => (id === "fam-vuelta" ? "Vuelta a correr" : null),
  };
}

function lesion(
  restrictions: string[],
  over: Partial<AthleteInjuryRow> & { objetivo?: ObjetivoDeGestion | null; etapa?: Partial<InjuryStageRow> } = {},
): AthleteInjuryRow {
  const { objetivo = "mantener_forma", etapa: et, ...rest } = over;
  const e = { ...etapaDesdeEstado({ id: "e1", injuryId: "inj", status: "activa", started_on: "2026-10-01", resolved_on: null, restrictions }), ...et };
  return {
    id: "inj",
    athlete_id: "ana",
    body_zone: "rodilla",
    side: "der",
    status: "activa",
    severity: null,
    title: null,
    notes: null,
    started_on: "2026-10-01",
    resolved_on: null,
    source: "coach",
    created_at: "",
    updated_at: "",
    objetivo_gestion: objetivo,
    etapa_actual_id: "e1",
    etapas: [e],
    ...rest,
  };
}

const sesion = (over: Partial<SesionPropuesta> = {}): SesionPropuesta => ({
  fecha: "2026-10-28",
  disciplina: "carrera",
  zona: "Z4",
  tipo: "series",
  tipoDeducido: false,
  duracionS: 3600,
  workoutId: 304,
  titulo: "Series Z4",
  ...over,
});

const ctx = (over: Partial<Parameters<typeof adaptarPorLesion>[0]["contexto"]> = {}) => ({
  fase: "especifico",
  mismoDia: [],
  ordenEnLaSemana: 1,
  diasDePiscina: null,
  ...over,
});

function adaptar(s: SesionPropuesta, l: AthleteInjuryRow[], c = ctx(), cat = catalogo()) {
  return adaptarPorLesion({ sesion: s, lesiones: l, contexto: c, catalogo: cat, hoy: HOY });
}

describe("sin:carrera — la tabla de §5.2 (mantener la forma)", () => {
  const casos: Array<[string, Partial<SesionPropuesta>, string, string, number | null, RegExp]> = [
    // [fase, sesión, acción, disciplina destino, duración, porque]
    ["base", {}, "sustituir", "ciclismo", 3600, /series de carrera → series de bici en la misma zona \(mantener la forma, bloque base\)/],
    ["especifico", {}, "sustituir", "ciclismo", 3600, /series de bici en la misma zona \(mantener la forma, bloque específico\)/],
    ["pico", {}, "sustituir", "ciclismo", 1800, /series de bici reducidas, misma zona/],
    ["descarga", {}, "quitar", "", null, /→ se quita \(mantener la forma, descarga\)/],
    ["transicion", {}, "sustituir", "ciclismo", 7200, /bici suave.*transición/],
    ["base", { tipo: "suave", zona: "Z2" }, "sustituir", "ciclismo", 7200, /rodaje de carrera → bici suave, el doble de tiempo/],
    ["base", { tipo: "larga", zona: "Z2", duracionS: 6000 }, "sustituir", "ciclismo", 12000, /larga de carrera → larga de bici \(×2 del tiempo\)/],
    ["pico", { tipo: "larga", zona: "Z2" }, "quitar", "", null, /larga de carrera → se quita/],
    ["base", { tipo: "tecnica", zona: "Z2" }, "quitar", "", null, /técnica de carrera → se quita/],
  ];
  for (const [fase, s, accion, destino, dur, porque] of casos) {
    it(`${fase} · ${s.tipo ?? "series"} → ${accion}${destino ? ` a ${destino}` : ""}`, () => {
      const r = adaptar(sesion(s), [lesion(["sin:carrera"])], ctx({ fase }));
      expect(r.accion).toBe(accion);
      if (r.accion === "mantener") return;
      expect(r.porque).toMatch(/^por lesión: rodilla derecha · aguda · /);
      expect(r.porque).toMatch(porque);
      if (r.accion === "sustituir") {
        expect(r.por.disciplina).toBe(destino);
        expect(r.por.duracionS).toBe(dur);
      }
    });
  }

  it("la celda lleva su procedencia: series en base = RESPALDO (R5, R7); descarga = DOCTRINA", () => {
    const base = adaptar(sesion(), [lesion(["sin:carrera"])], ctx({ fase: "base" }));
    const desc = adaptar(sesion(), [lesion(["sin:carrera"])], ctx({ fase: "descarga" }));
    expect(base).toMatchObject({ procedencia: "RESPALDO", fuente: "R5, R7" });
    expect(desc).toMatchObject({ procedencia: "DOCTRINA" });
  });

  it("toda la matriz es parámetro con nombre; los factores entre disciplinas son los de la investigación del 2-nov (ECO)", () => {
    expect(REGLAS_DEL_TRASLADO_Y_EL_RECORTE).toMatchObject({ biciACarrera: 0.5, carreraABiciSuave: 2, carreraABiciCalidad: 1 });
    expect(PARAMETROS_DE_LA_MATRIZ.factorSeriesEnPico).toBe(0.5);
    expect(Object.keys(MATRIZ)).toEqual(["sin:carrera", "tope_zona:carrera", "sin:natacion", "sin:ciclismo", "tope_zona:otra"]);
  });

  it("ofrece las alternativas de la celda en «Cambiar» (y siempre «quitar»)", () => {
    const r = adaptar(sesion(), [lesion(["sin:carrera"])], ctx({ fase: "base" }));
    if (r.accion !== "sustituir") throw new Error(r.accion);
    expect(r.alternativas.map((a) => a.id)).toEqual(["suave_bici", "quitar"]);
  });
});

describe("las otras restricciones", () => {
  it("tope_zona:carrera:Z2 — las series a bici; el rodaje se mantiene", () => {
    const l = [lesion(["tope_zona:carrera:Z2"])];
    expect(adaptar(sesion(), l)).toMatchObject({ accion: "sustituir", por: { disciplina: "ciclismo", zona: "Z4" } });
    expect(adaptar(sesion({ tipo: "suave", zona: "Z2" }), l)).toEqual({ accion: "mantener" });
  });

  it("tope_zona en bici: la misma disciplina al tope (lo que hace el motor)", () => {
    const r = adaptar(sesion({ disciplina: "ciclismo", zona: "Z5" }), [lesion(["tope_zona:ciclismo:Z3"])]);
    expect(r).toMatchObject({ accion: "sustituir", por: { disciplina: "ciclismo", zona: "Z3", workoutId: 203 } });
  });

  it("sin:natacion — sin respaldo: se quita por defecto", () => {
    const r = adaptar(sesion({ disciplina: "natacion", zona: "Z2", tipo: "suave" }), [lesion(["sin:natacion"], { body_zone: "hombro" })]);
    expect(r).toMatchObject({ accion: "quitar", procedencia: "DOCTRINA" });
  });

  it("sin:ciclismo — la larga NO se pasa a carrera (R11)", () => {
    const r = adaptar(sesion({ disciplina: "ciclismo", zona: "Z2", tipo: "larga" }), [lesion(["sin:ciclismo"])]);
    expect(r.accion).toBe("quitar");
  });

  it("tope_duracion — la misma sesión, más corta", () => {
    const r = adaptar(sesion({ disciplina: "ciclismo", zona: "Z2", tipo: "suave", duracionS: 7200 }), [lesion(["tope_duracion:ciclismo:60"])]);
    expect(r).toMatchObject({ accion: "reducir", por: { duracionS: 3600, workoutId: 304 } });
  });

  it("sin_fuerza — el gimnasio se quita", () => {
    expect(adaptar(sesion({ disciplina: "gimnasio", zona: null, tipo: "gym" }), [lesion(["sin_fuerza"])]).accion).toBe("quitar");
  });

  it("una sesión que la lesión no toca se mantiene", () => {
    expect(adaptar(sesion({ disciplina: "natacion", zona: "Z4" }), [lesion(["sin:carrera"])])).toEqual({ accion: "mantener" });
  });
});

describe("reglas transversales", () => {
  it("NUNCA inventa: sin entreno suyo que valga → sin_propuesta con la intención", () => {
    const r = adaptar(sesion(), [lesion(["sin:carrera"])], ctx({ fase: "pico" }), catalogo(["ciclismo:Z4"]));
    expect(r).toMatchObject({ accion: "quitar" });
    const r2 = adaptar(sesion(), [lesion(["sin:carrera"])], ctx({ fase: "especifico" }), catalogo(["ciclismo:Z4"]));
    // En específico la siguiente opción es quitar: la elige y lo dice.
    expect(r2.accion).toBe("quitar");
    const r3 = adaptar(sesion({ tipo: "larga", zona: "Z2" }), [lesion(["sin:carrera"])], ctx({ fase: "base" }), catalogo(["ciclismo:Z1"]));
    expect(r3.accion).toBe("quitar");
    expect(textoDeIntencion({ disciplina: "ciclismo", tipo: "series", zona: "Z4", duracionS: 3600 })).toBe("Bici · series Z4 · 60′");
  });

  it("si no hay ninguna opción con entreno, sin_propuesta (desde ahí, «Pide un entreno»)", () => {
    const l = [lesion(["sin:carrera"])];
    const r = adaptarPorLesion({
      sesion: sesion(),
      lesiones: l,
      contexto: ctx({ fase: "especifico" }),
      catalogo: { ...catalogo(), elegir: () => null },
      hoy: HOY,
    });
    // Específico: [series de bici, quitar] → quitar existe: se elige quitar.
    expect(r.accion).toBe("quitar");
    const solo = adaptarPorLesion({
      sesion: sesion({ disciplina: "ciclismo", zona: "Z5" }),
      lesiones: [lesion(["tope_zona:ciclismo:Z3"], { etapa: { politica: { excepciones: [] } } })],
      contexto: ctx(),
      catalogo: { ...catalogo(), elegir: () => null },
      hoy: HOY,
    });
    expect(solo.accion).toBe("quitar");
  });

  it("no rompe otra lesión: con sin:carrera y sin:ciclismo, la carrera no se pasa a bici", () => {
    const r = adaptar(sesion(), [lesion(["sin:carrera", "sin:ciclismo"])], ctx({ fase: "base" }));
    expect(r.accion).toBe("quitar");
  });

  it("no rompe el tope de la otra disciplina: las series pasan a bici al tope de bici", () => {
    const r = adaptar(sesion(), [lesion(["sin:carrera", "tope_zona:ciclismo:Z3"])]);
    expect(r).toMatchObject({ accion: "sustituir", por: { disciplina: "ciclismo", zona: "Z3" } });
    if (r.accion === "sustituir") expect(r.porque).toMatch(/al tope de Z3 en bici/);
  });

  it("no mete una segunda sesión dura el mismo día: la propuesta pasa a suave", () => {
    const r = adaptar(sesion(), [lesion(["sin:carrera"])], ctx({ mismoDia: [{ disciplina: "natacion", zona: "Z5" }] }));
    expect(r).toMatchObject({ accion: "sustituir", por: { zona: PARAMETROS_DE_LA_MATRIZ.zonaSuave, tipo: "suave" } });
  });

  it("no cae en un día sin piscina: el nado suave no se ofrece el miércoles si solo hay piscina martes y jueves", () => {
    // 2026-10-28 es miércoles. Base · suave: [bici suave, nado suave, quitar]; con sin:carrera y sin:ciclismo, el nado no cabe.
    const r = adaptar(sesion({ tipo: "suave", zona: "Z2" }), [lesion(["sin:carrera", "sin:ciclismo"])], ctx({ fase: "base", diasDePiscina: [2, 4] }));
    expect(r.accion).toBe("quitar");
    const jueves = adaptar(sesion({ tipo: "suave", zona: "Z2", fecha: "2026-10-29" }), [lesion(["sin:carrera", "sin:ciclismo"])], ctx({ fase: "base", diasDePiscina: [2, 4] }));
    expect(jueves).toMatchObject({ accion: "sustituir", por: { disciplina: "natacion" } });
  });

  it("sin plan de gestión: se propone igual, marcado sinPlan (no se escribe hasta que decida)", () => {
    const r = adaptar(sesion(), [lesion(["sin:carrera"], { objetivo: null })]);
    expect(r).toMatchObject({ accion: "sustituir", sinPlan: true });
    if (r.accion !== "mantener") expect(r.porque).toMatch(/sin plan de gestión/);
  });

  it("el tipo deducido se dice: «leída como larga»", () => {
    const r = adaptar(sesion({ tipo: "larga", zona: "Z2", tipoDeducido: true }), [lesion(["sin:carrera"])], ctx({ fase: "base" }));
    if (r.accion === "mantener") throw new Error("mantener");
    expect(r.porque).toMatch(/larga de carrera \(leída como larga\)/);
  });

  it("la etapa es la PREVISTA para la fecha: en noviembre ya rige la vuelta", () => {
    const aguda = { ...etapaDesdeEstado({ id: "e1", injuryId: "inj", status: "activa", started_on: "2026-10-01", resolved_on: null, restrictions: ["sin:carrera"] }), fin_previsto: "2026-11-01" };
    const vuelta = { ...etapaDesdeEstado({ id: "e2", injuryId: "inj", status: "activa", started_on: null, resolved_on: null, restrictions: ["tope_zona:carrera:Z2"] }), orden: 2, etapa: "vuelta" as const, inicio_previsto: "2026-11-02", inicio_real: null };
    const l = lesion([], { etapas: [aguda, vuelta], etapa_actual_id: "e1" });
    expect(adaptar(sesion({ tipo: "suave", zona: "Z2" }), [l]).accion).toBe("sustituir");
    expect(adaptar(sesion({ tipo: "suave", zona: "Z2", fecha: "2026-11-04" }), [l])).toEqual({ accion: "mantener" });
  });

  it("varias lesiones se componen: gana la más restrictiva", () => {
    const a = lesion(["tope_zona:carrera:Z3"], { id: "a", etapa: { id: "ea", injury_id: "a" }, etapa_actual_id: "ea" });
    const b = lesion(["sin:carrera"], { id: "b", etapa: { id: "eb", injury_id: "b" }, etapa_actual_id: "eb" });
    const r = adaptar(sesion(), [a, b]);
    if (r.accion === "mantener") throw new Error("mantener");
    expect(r.lesion.injuryId).toBe("b");
  });
});

describe("los cuatro objetivos mueven la celda (decisión 3)", () => {
  it("proteger: un paso hacia reducir/quitar (las series pasan a bici suave)", () => {
    const r = adaptar(sesion(), [lesion(["sin:carrera"], { objetivo: "proteger" })], ctx({ fase: "base" }));
    expect(r).toMatchObject({ accion: "sustituir", por: { disciplina: "ciclismo", zona: PARAMETROS_DE_LA_MATRIZ.zonaSuave } });
    if (r.accion !== "mantener") expect(r.porque).toMatch(/\(proteger, bloque base\)/);
  });

  it("llegar a la carrera: en pico gana lo conservador; en base, como mantener la forma", () => {
    const pico = adaptar(sesion(), [lesion(["sin:carrera"], { objetivo: "llegar_a_carrera" })], ctx({ fase: "pico" }));
    expect(pico).toMatchObject({ por: { zona: PARAMETROS_DE_LA_MATRIZ.zonaSuave } });
    const base = adaptar(sesion(), [lesion(["sin:carrera"], { objetivo: "llegar_a_carrera" })], ctx({ fase: "base" }));
    expect(base).toMatchObject({ por: { zona: "Z4" } });
  });

  it("aprovechar: lo liberado va a su limitador", () => {
    const r = adaptar(sesion(), [lesion(["sin:carrera"], { objetivo: "aprovechar" })], ctx({ fase: "base", disciplinaLimitadora: "natacion" }));
    expect(r).toMatchObject({ accion: "sustituir", por: { disciplina: "natacion", zona: "Z4" } });
    if (r.accion !== "mantener") expect(r.porque).toMatch(/nado en la misma zona \(su limitador\)/);
  });

  it("su excepción en la etapa manda sobre la opción por defecto", () => {
    const l = lesion(["sin:carrera"], { etapa: { politica: { excepciones: [{ restriccion: "sin:carrera", tipo: "series", fase: null, opcion: "quitar" }] } } });
    expect(adaptar(sesion(), [l], ctx({ fase: "base" })).accion).toBe("quitar");
  });
});

describe("la etapa de vuelta con su escalera (§3.4, §5.6)", () => {
  const vuelta = (over: Partial<InjuryStageRow> = {}) =>
    lesion([], { status: "recuperandose", etapa: { etapa: "vuelta", vuelta_family_id: "fam-vuelta", vuelta_peldano_inicial: 1, vuelta_ritmo: 1, inicio_previsto: "2026-10-12", inicio_real: "2026-10-12", ...over } });

  it("la carrera de la semana es el peldaño que toca (1 por semana desde que empezó)", () => {
    const r = adaptar(sesion({ tipo: "suave", zona: "Z2" }), [vuelta()]);
    expect(r).toMatchObject({ accion: "vuelta", peldano: { numero: 3, total: 6 }, por: { workoutId: 903 } });
    if (r.accion === "vuelta") expect(r.porque).toMatch(/peldaño 3 de 6 de «Vuelta a correr»/);
  });

  it("las de más en la semana se tratan como si no pudiera correr", () => {
    const r = adaptarPorLesionEnSuSemana({ sesion: sesion(), lesiones: [vuelta()], contexto: ctx({ ordenEnLaSemana: 3 }), catalogo: catalogo(), hoy: HOY });
    expect(r).toMatchObject({ accion: "sustituir", por: { disciplina: "ciclismo" } });
    if (r.accion !== "mantener") expect(r.porque).toMatch(/ya lleva 2 de vuelta esta semana/);
  });
});

describe("su sesión de texto: en bici o recortada, y elige él (29-oct)", () => {
  /** El hueco de texto del grupo del 28-oct (Alejandro, tobillo izquierdo). */
  const SU_SESION = "Carrera\n12' Z1\n4x30\" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";
  const deTexto = (over: Partial<SesionPropuesta> = {}) =>
    sesion({ workoutId: null, titulo: SU_SESION, zona: null, tipo: "series", tipoDeducido: true, duracionS: 3690, ...over });
  const ritmos = { carrera: (z: string | null) => (z === "Z8" ? 150 : z === "Z1" ? 304 : null) };
  const conTexto = (s: SesionPropuesta, l: AthleteInjuryRow[], c = ctx({ fase: "base" })) =>
    adaptarPorLesion({ sesion: s, lesiones: l, contexto: c, catalogo: catalogo(), hoy: HOY, ritmos });

  it("el caso exacto: las dos opciones, ninguna de la biblioteca", () => {
    const r = conTexto(deTexto(), [lesion(["tope_zona:carrera:Z2"], { objetivo: null })]);
    expect(r.accion).toBe("elegir");
    if (r.accion !== "elegir") return;
    const [bici, recortada, quitar] = r.alternativas;
    expect(bici).toMatchObject({ id: "trasladar", accion: "sustituir", por: { disciplina: "ciclismo", workoutId: null, zona: "Z8" } });
    expect(bici!.accion === "sustituir" && bici!.por.titulo).toBe(
      // C2 (investigación del 2-nov): lo suave ×2, la calidad ×1.
      "Ciclismo\n24' Z1\n4x30\" Progresivos\n2x(3x15\"Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n20' suaves",
    );
    expect(recortada).toMatchObject({ id: "recortar", escribeComo: "reducir", por: { disciplina: "carrera", workoutId: null, titulo: "Carrera\n12' Z1\n4x30\" Progresivos\n10' suaves", duracionS: 1440 } });
    expect(quitar).toMatchObject({ id: "quitar", accion: "quitar" });
    expect(r.noCaben).toEqual([]);
    expect(r.porque).toMatch(/→ tu sesión en bici · lo suave ×2, la calidad ×1 · los metros a su ritmo o tu carrera recortada · sin lo que pasa de Z2/);
  });

  it("sin carrera en la etapa: solo en bici, con el porqué de la otra", () => {
    const r = conTexto(deTexto(), [lesion(["sin:carrera"])]);
    expect(r.accion).toBe("elegir");
    if (r.accion !== "elegir") return;
    expect(r.alternativas.map((x) => x.id)).toEqual(["trasladar", "quitar"]);
    expect(r.noCaben).toEqual([{ id: "recortar", texto: "tu carrera recortada", porque: "la etapa no permite carrera" }]);
  });

  it("otra lesión sin bici: solo la carrera recortada", () => {
    const r = conTexto(deTexto(), [lesion(["tope_zona:carrera:Z2", "sin:ciclismo"])]);
    expect(r.accion).toBe("elegir");
    if (r.accion !== "elegir") return;
    expect(r.alternativas.map((x) => x.id)).toEqual(["recortar", "quitar"]);
    expect(r.noCaben[0]).toMatchObject({ id: "trasladar", porque: "sin bici" });
  });

  it("dos duras el mismo día: la de bici no cabe", () => {
    const r = conTexto(deTexto(), [lesion(["tope_zona:carrera:Z2"])], ctx({ fase: "base", mismoDia: [{ disciplina: "natacion", zona: "Z4" }] }));
    expect(r.accion === "elegir" && r.alternativas.map((x) => x.id)).toEqual(["recortar", "quitar"]);
    expect(r.accion === "elegir" && r.noCaben[0]!.porque).toBe("ese día ya hay otra sesión dura");
  });

  it("si no cabe ninguna, sin propuesta (nunca la biblioteca)", () => {
    const r = conTexto(deTexto(), [lesion(["sin:carrera", "sin:ciclismo"])]);
    expect(r.accion).toBe("sin_propuesta");
    if (r.accion === "sin_propuesta") expect(r.noCaben?.map((x) => x.id)).toEqual(["trasladar", "recortar"]);
  });

  it("un entreno de su biblioteca sigue eligiendo de la biblioteca", () => {
    const r = conTexto(sesion(), [lesion(["sin:carrera"])]);
    expect(r).toMatchObject({ accion: "sustituir", por: { disciplina: "ciclismo", workoutId: 204 } });
  });
});

describe("la batería del 2-nov (scripts/eval/lesiones-bateria.ts): su texto con topes y esfuerzos al máximo", () => {
  const texto = (titulo: string, over: Partial<SesionPropuesta> = {}) =>
    sesion({ workoutId: null, titulo, zona: null, tipo: "suave", tipoDeducido: true, duracionS: 3900, ...over });

  it("tope_duracion: su carrera de texto más larga que el tope se recorta al tope, CON su texto (antes se mantenía)", () => {
    const r = adaptar(texto("Carrera\n65'Z1", { tipo: "larga" }), [lesion(["tope_duracion:carrera:30"])]);
    expect(r.accion).toBe("reducir");
    if (r.accion !== "reducir") return;
    expect(r.por).toMatchObject({ disciplina: "carrera", workoutId: null, titulo: "Carrera\n30'Z1", duracionS: 1800 });
    expect(r.porque).toMatch(/→ 30′ como máximo/);
  });

  it("tope_duracion: un texto que solo dice la serie (la sesión dura más) se queda y su tiempo baja al tope", () => {
    const r = adaptar(texto('Ciclismo\n2x(6x10" ALL OUT)', { disciplina: "ciclismo", duracionS: 5160 }), [lesion(["tope_duracion:ciclismo:60"])]);
    expect(r.accion).toBe("reducir");
    if (r.accion !== "reducir") return;
    expect(r.por).toMatchObject({ titulo: 'Ciclismo\n2x(6x10" ALL OUT)', duracionS: 3600 });
  });

  it("un esfuerzo al máximo sin zona escrita (ALL OUT) pasa cualquier tope de zona: no se mantiene", () => {
    const s = texto("Ciclismo\n15'Z1 2x(6x10\" ALL OUT) 10'Z1", { disciplina: "ciclismo", tipo: "series", duracionS: 3600 });
    const r = adaptar(s, [lesion(["tope_zona:ciclismo:Z2"])]);
    expect(r.accion).toBe("elegir");
    if (r.accion !== "elegir") return;
    const recortada = r.alternativas.find((x) => x.id === "recortar");
    expect(recortada?.accion === "sustituir" && recortada.por.titulo).toBe("Ciclismo\n15'Z1 10'Z1");
  });

  it("su texto con esfuerzos al máximo, a carrera con tope: los esprints pasan a progresivos (C1), no se quitan", () => {
    const s = texto('Ciclismo\n2x(6x10" ALL OUT)', { disciplina: "ciclismo", tipo: "series", duracionS: 5160 });
    const r = adaptar(s, [lesion(["sin:ciclismo", "tope_zona:carrera:Z2"])], ctx({ fase: "base" }));
    expect(r.accion).toBe("elegir");
    const t = r.accion === "elegir" ? r.alternativas.find((x) => x.id === "trasladar") : undefined;
    expect(t?.accion === "sustituir" && t.por).toMatchObject({ titulo: 'Carrera\n2x(6x10" progresivos)', duracionS: 2580 });
  });

  it("trasladar un texto que solo dice la serie conserva el tiempo de la sesión (no la deja en 4′)", () => {
    const s = texto('Carrera\n6x40" Progresivos', { tipo: "suave", duracionS: 3120 });
    const r = adaptar(s, [lesion(["sin:carrera"])], ctx({ fase: "base" }));
    expect(r.accion).toBe("elegir");
    const bici = r.accion === "elegir" ? r.alternativas.find((x) => x.id === "trasladar") : undefined;
    expect(bici?.accion === "sustituir" && bici.por).toMatchObject({ disciplina: "ciclismo", titulo: 'Ciclismo\n6x40" Progresivos', duracionS: 6240 });
  });
});

describe("tope de duración que su texto no alcanza ni recortado (batería del 2-nov)", () => {
  const MIERCOLES = "Carrera\n12' Z1\n4x30\" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";

  it("sus descansos pasaban de 30′: ahora baja sus r= y quita repeticiones enteras hasta caber (antes, «no cabe ni recortada»)", () => {
    const s = sesion({ workoutId: null, titulo: MIERCOLES, zona: null, tipo: "series", tipoDeducido: true, duracionS: 3690 });
    const r = adaptar(s, [lesion(["tope_duracion:carrera:30"])]);
    expect(r.accion).toBe("reducir");
    if (r.accion !== "reducir") return;
    expect(r.por.duracionS).toBeLessThanOrEqual(1800);
    // El texto dice lo que dura (±10 %), con su Z8 y su Z6: la misma sesión, más corta; nunca migajas.
    const enTexto = duracionDelTexto(r.por.titulo!, "carrera")!;
    expect(Math.abs(enTexto - 1800)).toBeLessThanOrEqual(180);
    expect(r.por.titulo).toMatch(/Z8/);
    expect(r.por.titulo).toMatch(/Z6/);
  });

  it("si ni así cabe, sigue sin propuesta y decide él", () => {
    const s = sesion({ workoutId: null, titulo: "Carrera\n10'Z1 R=20' 10'Z1", zona: null, tipo: "suave", tipoDeducido: true, duracionS: 2400 });
    const r = adaptar(s, [lesion(["tope_duracion:carrera:10"])]);
    expect(r.accion).toBe("sin_propuesta");
  });

  it("un texto que no se mide (sin números) se queda y su tiempo baja al tope", () => {
    const s = sesion({ workoutId: null, titulo: "Carrera\nrodaje por terreno ondulado", zona: null, tipo: "suave", duracionS: 3900 });
    const r = adaptar(s, [lesion(["tope_duracion:carrera:30"])]);
    expect(r).toMatchObject({ accion: "reducir", por: { titulo: "Carrera\nrodaje por terreno ondulado", duracionS: 1800 } });
  });
});

describe("ronda 2 de la batería: el traslado cumple lo que su celda ya dice", () => {
  const MIERCOLES = "Carrera\n12' Z1\n4x30\" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";
  const ritmos = { carrera: (z: string | null) => (z === "Z8" ? 150 : z === "Z1" ? 304 : null) };
  const conTexto = (s: SesionPropuesta, l: AthleteInjuryRow[], c = ctx({ fase: "base" })) =>
    adaptarPorLesion({ sesion: s, lesiones: l, contexto: c, catalogo: catalogo(), hoy: HOY, ritmos });
  const traslado = (r: ReturnType<typeof adaptarPorLesion>) => {
    const a = r.accion === "elegir" ? r.alternativas.find((x) => x.id === "trasladar") : undefined;
    return a?.accion === "sustituir" ? a : undefined;
  };
  const texto = (titulo: string, over: Partial<SesionPropuesta> = {}) =>
    sesion({ workoutId: null, titulo, zona: null, tipoDeducido: true, ...over });

  it("el factor de su celda: un rodaje de bici de 100′ sin bici es carrera suave CORTA (×0,5), no 100′ de carrera", () => {
    const r = conTexto(texto("Ciclismo\n100'Z1", { disciplina: "ciclismo", tipo: "suave", duracionS: 6000 }), [lesion(["sin:ciclismo"])]);
    expect(traslado(r)?.por).toMatchObject({ disciplina: "carrera", titulo: "Carrera\n50'Z1", duracionS: 3000 });
    expect(traslado(r)?.texto).toMatch(/×0,5 del tiempo/);
  });

  it("la larga de carrera a bici ×2 (lo suave, ECO: investigación del 2-nov), y con su tope de duración en bici, el tope", () => {
    const larga = texto("Carrera\n65'Z1", { tipo: "larga", duracionS: 3900 });
    expect(traslado(conTexto(larga, [lesion(["sin:carrera"])]))?.por).toMatchObject({ titulo: "Ciclismo\n130'Z1", duracionS: 7800 });
    expect(traslado(conTexto(larga, [lesion(["sin:carrera", "tope_duracion:ciclismo:60"])]))?.por).toMatchObject({ titulo: "Ciclismo\n60'Z1", duracionS: 3600 });
  });

  it("en descarga su celda dice «bici suave»: fuera las series, su tiempo en suave", () => {
    const r = conTexto(texto(MIERCOLES, { tipo: "series", duracionS: 3690 }), [lesion(["sin:carrera"])], ctx({ fase: "descarga" }));
    const t = traslado(r)!;
    expect(t.por.titulo).toMatch(/^Ciclismo\n24' Z1\n4x30" Progresivos\n\d+' Z1\n20' suaves$/);
    expect(t.por.zona).toBe("Z1");
    expect(t.texto).toMatch(/suave/);
  });

  it("el tope del destino QUITA la pieza (nunca `3x20\"Z2`) y completa su tiempo en suave", () => {
    const r = conTexto(texto(MIERCOLES, { tipo: "series", duracionS: 3690 }), [lesion(["sin:carrera", "tope_zona:ciclismo:Z2"])]);
    const t = traslado(r)!;
    expect(t.por.titulo).not.toMatch(/Z2 r=|x2'Z2/);
    expect(t.por.titulo).toMatch(/^Ciclismo\n24' Z1\n4x30" Progresivos\n\d+' Z1\n20' suaves$/);
    expect(t.texto).toMatch(/sin lo que pasa de Z2/);
    expect(Math.abs(t.por.duracionS! - 4680)).toBeLessThanOrEqual(60);
  });

  it("proteger (decisión 3: un paso más conservador) también mueve el traslado: series → bici suave", () => {
    const r = conTexto(texto(MIERCOLES, { tipo: "series", duracionS: 3690 }), [lesion(["sin:carrera"], { objetivo: "proteger" })]);
    expect(traslado(r)?.por.titulo).not.toMatch(/Z8|Z6/);
  });
});

describe("ronda 3 de la batería: el traslado en pico dura lo que pide su celda", () => {
  const MIERCOLES = "Carrera\n12' Z1\n4x30\" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";
  const ritmos = { carrera: (z: string | null) => (z === "Z8" ? 150 : z === "Z1" ? 304 : null) };

  it("series de bici reducidas (×0,5 sobre lo suave ×2 y la calidad ×1): su tiempo (±10 %), no 41′ de más", () => {
    const s = sesion({ workoutId: null, titulo: MIERCOLES, zona: null, tipo: "series", tipoDeducido: true, duracionS: 3690 });
    const r = adaptarPorLesion({ sesion: s, lesiones: [lesion(["sin:carrera"])], contexto: ctx({ fase: "pico" }), catalogo: catalogo(), hoy: HOY, ritmos });
    const t = r.accion === "elegir" ? r.alternativas.find((x) => x.id === "trasladar") : undefined;
    expect(t?.accion).toBe("sustituir");
    if (t?.accion !== "sustituir") return;
    expect(Math.abs(t.por.duracionS! - 2340)).toBeLessThanOrEqual(234);
    expect(t.por.titulo).toMatch(/Z8/);
  });
});

describe("validador del 2-nov: un «tope» suelto en su texto no es un esfuerzo máximo", () => {
  for (const titulo of ["Carrera\n45' Z2 con FC tope 150", "Carrera\nRodaje suave 50', tope Z2"]) {
    it(`«${titulo.split("\n")[1]}» con tope Z2 se mantiene`, () => {
      const s = sesion({ workoutId: null, titulo, zona: null, tipo: "suave", tipoDeducido: true, duracionS: 2700 });
      expect(adaptar(s, [lesion(["tope_zona:carrera:Z2"])]).accion).toBe("mantener");
    });
  }
});

describe("su decisión del 2-nov: la lesión también entra en su fuerza, su material de nado y sus bloques", () => {
  const conEtapa = (zona: AthleteInjuryRow["body_zone"], etapa: "aguda" | "controlada" | "vuelta", restrictions: string[] = []) =>
    lesion(restrictions, { body_zone: zona, etapa: { etapa } });
  const FUERZA = "Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada Press de banca Sentadillas Press de Hombro Dorsal remo";
  const fuerza = (titulo = FUERZA) => sesion({ disciplina: "gimnasio", tipo: "gym", zona: null, workoutId: null, titulo, duracionS: 2700 });

  it("fuerza con la rodilla en aguda: fuera las sentadillas; el resto se queda", () => {
    const r = adaptar(fuerza(), [conEtapa("rodilla", "aguda")]);
    expect(r.accion).toBe("reducir");
    if (r.accion !== "reducir") return;
    expect(r.por.titulo).toBe("Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada Press de banca Press de Hombro Dorsal remo");
    expect(r.porque).toMatch(/sin Sentadillas/);
  });

  it("con el hombro: fuera los press, el dorsal y el remo", () => {
    const r = adaptar(fuerza(), [conEtapa("hombro", "controlada")]);
    expect(r.accion === "reducir" && r.por.titulo).toBe("Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada Sentadillas");
  });

  it("en la vuelta la fuerza no se toca", () => {
    expect(adaptar(fuerza(), [conEtapa("rodilla", "vuelta")]).accion).toBe("mantener");
  });

  it("si no queda ningún ejercicio, sin propuesta con su porqué", () => {
    const r = adaptar(fuerza("Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Sentadillas Zancadas"), [conEtapa("rodilla", "aguda")]);
    expect(r.accion).toBe("sin_propuesta");
    expect(r.accion === "sin_propuesta" && r.porque).toMatch(/no queda ningún ejercicio/);
  });

  const NADO = 'Natación\n4x150/10" pa AL Z1 2x 4x75/10" 25Z1-25PN 8x100/10" br pa tubo Z2';
  const nado = () => sesion({ disciplina: "natacion", tipo: "suave", zona: null, workoutId: null, titulo: NADO, duracionS: 2700 });

  it("hombro: su nado sin palas, pull ni tubo; lo demás igual (aletas incluidas)", () => {
    const r = adaptar(nado(), [conEtapa("hombro", "vuelta")]);
    expect(r.accion).toBe("reducir");
    if (r.accion !== "reducir") return;
    expect(r.por.titulo).toBe('Natación\n4x150/10" AL Z1 2x 4x75/10" 25Z1-25PN 8x100/10" Z2');
    expect(r.porque).toMatch(/sin palas, pull ni tubo/);
  });

  it("codo: solo si su etapa lo dice (evitar:palas)", () => {
    expect(adaptar(nado(), [conEtapa("codo", "vuelta")]).accion).toBe("mantener");
    expect(adaptar(nado(), [conEtapa("codo", "vuelta", ["evitar:palas"])]).accion).toBe("reducir");
  });

  it("tope_bloque: su rodaje de 65′ en bloques de 8′ como máximo, con su pausa", () => {
    const s = sesion({ workoutId: null, titulo: "Carrera\n65'Z1", zona: null, tipo: "larga", tipoDeducido: true, duracionS: 3900 });
    const r = adaptar(s, [lesion(["tope_bloque:carrera:8"])]);
    expect(r.accion).toBe("reducir");
    if (r.accion !== "reducir") return;
    expect(r.por.titulo).toBe("Carrera\n8x8'Z1 r=1'");
    expect(r.porque).toMatch(/bloques de 8′/);
  });

  it("tope_bloque: lo que ya va en bloques cortos se mantiene", () => {
    const s = sesion({ workoutId: null, titulo: "Carrera\n6x5'Z2 r=1'", zona: null, tipo: "suave", tipoDeducido: true, duracionS: 2100 });
    expect(adaptar(s, [lesion(["tope_bloque:carrera:8"])]).accion).toBe("mantener");
  });
});

describe("C1 · bici → carrera (investigación del 2-nov): ×0,5, sin esprints máximos y con el tope de su carrera más larga", () => {
  const BICI_ALL_OUT = sesion({ disciplina: "ciclismo", workoutId: null, titulo: 'Ciclismo\n2x(6x10" ALL OUT)', zona: null, tipo: "series", tipoDeducido: true, duracionS: 5160 });
  const traslado = (r: ReturnType<typeof adaptarPorLesion>) => {
    const a = r.accion === "elegir" ? r.alternativas.find((x) => x.id === "trasladar") : undefined;
    return a?.accion === "sustituir" ? a : undefined;
  };

  it("sus esprints de bici pasan a progresivos, al ×0,5 (43′, no 86′ de carrera)", () => {
    const r = adaptarPorLesion({ sesion: BICI_ALL_OUT, lesiones: [lesion(["sin:ciclismo"])], contexto: ctx({ fase: "base" }), catalogo: catalogo(), hoy: HOY });
    expect(traslado(r)?.por).toMatchObject({ disciplina: "carrera", titulo: 'Carrera\n2x(6x10" progresivos)', duracionS: 2580 });
  });

  it("con su carrera más larga de 30 días (30′), no pasa de 33′", () => {
    const r = adaptarPorLesion({ sesion: BICI_ALL_OUT, lesiones: [lesion(["sin:ciclismo"])], contexto: ctx({ fase: "base" }), catalogo: catalogo(), hoy: HOY, carreraMasLarga30dS: 1800 });
    expect(traslado(r)?.por.duracionS).toBe(1980);
  });

  it("de su biblioteca, las series de bici a carrera también ×0,5", () => {
    const r = adaptar(sesion({ disciplina: "ciclismo", zona: "Z4", tipo: "series", duracionS: 3600, workoutId: 204 }), [lesion(["sin:ciclismo"])], ctx({ fase: "base" }));
    expect(r).toMatchObject({ accion: "sustituir", por: { disciplina: "carrera", duracionS: 1800 } });
  });
});
