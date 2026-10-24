import { describe, expect, it, vi } from "vitest";

import { filaDeCrudo, type FilaTp, type Hecho } from "./filas";
import { construirHuella, huellasDelFichero } from "./huella";
import type { DatosDelCruce } from "./cruce";
import { guardarEnOrden, type Guardar } from "./guardar-en-orden";
import {
  claveDeCompeticion,
  competicionesQueEntran,
  duplicadasDeLaTarjeta,
  pasadaEnSeco,
  planDeGuardado,
  temporadasConPlanificadas,
  type FicheroLeido,
  type HuellasYaImportadas,
} from "./pasada-en-seco";
import { CUENTA_VACIA, trocearSesiones } from "./sesiones";

const HECHO = { duracionH: 1 } as Hecho;

function fila(dia: string, tipo: string, titulo: string, o: { hecho?: boolean; plan?: boolean } = {}): FilaTp {
  return {
    dia,
    tipo,
    titulo,
    descripcion: "",
    planificado: o.plan === false ? null : { duracionH: 1, distanciaM: null },
    hecho: o.hecho ? HECHO : null,
    crudo: {},
  };
}

const temporada2425: FilaTp[] = [
  fila("2024-07-01", "Run", "A", { hecho: true }),
  fila("2024-12-10", "Bike", "B", { hecho: true }),
  fila("2024-12-10", "Bike", "B", { hecho: true }), // doble sesión
  fila("2025-03-01", "Swim", "C"), // solo planificada
  fila("2025-07-01", "Bike", "Frontera", { hecho: true }),
];
const temporada2526: FilaTp[] = [
  fila("2025-07-01", "Bike", "Frontera", { hecho: true }), // la misma del día frontera
  fila("2025-09-15", "Run", "D", { hecho: true }),
  fila("2026-02-02", "Swim", "E"),
  fila("2026-02-03", "Swim", "Solo título", { plan: false }), // ni hecha ni planificada
];

const f = (nombre: string, atletaRef: string | null, filas: FilaTp[], extra: Partial<FicheroLeido> = {}): FicheroLeido => ({
  nombre,
  atletaRef,
  filas,
  ...extra,
});

describe("pasadaEnSeco", () => {
  it("dos descargas de 12 meses y una copia «(1)»: la copia entera y el día frontera cuentan como repetidos", () => {
    const r = pasadaEnSeco([
      f("24-25.zip", "a1", temporada2425, { dayOff: 1 }),
      f("25-26.zip", "a1", temporada2526),
      f("25-26 (1).zip", "a1", temporada2526),
    ]);
    expect(r.sinAsignar).toEqual([]);
    expect(r.atletas).toHaveLength(1);
    const t = r.atletas[0];
    expect(t.filasLeidas).toBe(5 + 4 + 4);
    // Repetidas: la frontera de la segunda descarga (1) + las 4 de la copia.
    expect(t.repetidasEntreZip).toBe(5);
    expect(t.filasUnicas).toBe(8);
    expect(t.ficheros).toEqual([
      { nombre: "24-25.zip", filas: 5, repetidas: 0 },
      { nombre: "25-26.zip", filas: 4, repetidas: 1 },
      { nombre: "25-26 (1).zip", filas: 4, repetidas: 4 },
    ]);
    // Hechas: A, B, B, Frontera, D. Planificadas: todas menos la de solo título.
    expect(t.hechasQueEntran).toBe(5);
    expect(t.planificadasQueEntran).toBe(7);
    expect(t.sinContenido).toBe(1);
    expect(t.hechasYaEstaban).toBe(0);
    expect(t.planificadasYaEstaban).toBe(0);
    expect(t.dayOff).toBe(1);
  });

  it("el rango y las temporadas cortadas el 1-nov (aunque las descargas vayan de julio a julio)", () => {
    const [t] = pasadaEnSeco([f("24-25.zip", "a1", temporada2425), f("25-26.zip", "a1", temporada2526)]).atletas;
    expect(t.rango).toEqual({ desde: "2024-07-01", hasta: "2026-02-03" });
    expect(t.temporadas.map((x) => [x.etiqueta, x.inicio, x.fin, x.hechas, x.planificadas])).toEqual([
      ["23/24", "2023-11-01", "2024-10-31", 1, 1],
      ["24/25", "2024-11-01", "2025-10-31", 4, 5],
      ["25/26", "2025-11-01", "2026-10-31", 0, 1],
    ]);
  });

  it("lo que ya estaba de una importación anterior no vuelve a entrar", () => {
    const huellas = huellasDelFichero("a1", temporada2425);
    const ya = new Map([
      [
        "a1",
        {
          // Las dos primeras hechas ya estaban guardadas como actividades.
          hechas: new Set([huellas[0], huellas[1]]),
          planificadas: new Set([huellas[3]]),
        },
      ],
    ]);
    const [t] = pasadaEnSeco([f("24-25.zip", "a1", temporada2425)], ya).atletas;
    expect(t.hechasYaEstaban).toBe(2);
    expect(t.hechasQueEntran).toBe(2);
    expect(t.planificadasYaEstaban).toBe(1);
    expect(t.planificadasQueEntran).toBe(4);
  });

  it("varios atletas: una tarjeta cada uno, y las mismas filas de dos atletas no se funden", () => {
    const r = pasadaEnSeco([f("a.zip", "a1", temporada2526), f("b.zip", "a2", temporada2526)]);
    expect(r.atletas.map((t) => [t.atletaRef, t.filasUnicas, t.repetidasEntreZip])).toEqual([
      ["a1", 4, 0],
      ["a2", 4, 0],
    ]);
  });

  it("un fichero sin atleta no entra: va a «sinAsignar»", () => {
    const r = pasadaEnSeco([f("a.zip", "a1", temporada2526), f("suelto.csv", null, temporada2425)]);
    expect(r.sinAsignar).toEqual([{ nombre: "suelto.csv", filas: 5 }]);
    expect(r.atletas).toHaveLength(1);
  });

  it("un atleta sin filas: tarjeta a cero y sin rango", () => {
    const [t] = pasadaEnSeco([f("vacio.zip", "a1", [])]).atletas;
    expect(t.filasUnicas).toBe(0);
    expect(t.rango).toBeNull();
    expect(t.temporadas).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* F2b: el cruce y lo que hay que guardar                              */
/* ------------------------------------------------------------------ */

const hechoCompleto = (extra: Partial<Hecho> = {}): Hecho => ({
  duracionH: 1,
  distanciaM: null,
  fcMedia: 150,
  fcMax: null,
  potenciaMedia: null,
  potenciaMax: null,
  energiaKj: null,
  velocidadMedia: null,
  velocidadMax: null,
  cadenciaMedia: null,
  cadenciaMax: null,
  rpe: null,
  sensacion: null,
  comentarioAtleta: "",
  comentarioEntrenador: "",
  ifTp: null,
  tssTp: null,
  ...extra,
});
const filaHecha = (dia: string, tipo: string, titulo: string, crudo: Record<string, string> = {}): FilaTp => ({
  dia,
  tipo,
  titulo,
  descripcion: "",
  planificado: null,
  hecho: hechoCompleto(),
  crudo,
});

describe("pasadaEnSeco — el cruce con lo que el atleta ya tiene", () => {
  const filas = [filaHecha("2026-04-02", "Run", "Rodaje"), filaHecha("2026-04-03", "Run", "Otro"), filaHecha("2026-04-04", "Bike", "Bici")];
  const umbrales = { ftpWatts: null, thresholdHr: 170, maxHr: null, thresholdPaceSPerKm: null, cssSwimSPer100m: null };

  it("sin los datos del atleta, `cruce` es null (todavía no se ha leído: no se inventa un cero)", () => {
    const [t] = pasadaEnSeco([f("a.zip", "a1", filas)]).atletas;
    expect(t.cruce).toBeNull();
  });

  it("con ellos: se funden las que coinciden con una viva, y el resto entra solo con su TSS", () => {
    const cruces = new Map<string, DatosDelCruce>([
      ["a1", { vivas: [{ dia: "2026-04-02", deporte: "Run", duracionS: 3600 }], umbrales }],
    ]);
    const [t] = pasadaEnSeco([f("a.zip", "a1", filas)], new Map(), cruces).atletas;
    expect(t.hechasQueEntran).toBe(3);
    expect(t.cruce).toMatchObject({ fundidas: 1, solas: 2, conTss: 2, sinUmbrales: false });
  });

  it("lo que ya estaba NO se vuelve a cruzar ni a contar como nueva", () => {
    const ya = new Map([["a1", { hechas: new Set(huellasDelFichero("a1", filas).slice(0, 1)), planificadas: new Set<string>() }]]);
    const cruces = new Map<string, DatosDelCruce>([["a1", { vivas: [{ dia: "2026-04-02", deporte: "Run", duracionS: 3600 }], umbrales }]]);
    const [t] = pasadaEnSeco([f("a.zip", "a1", filas)], ya, cruces).atletas;
    expect(t.hechasYaEstaban).toBe(1);
    expect(t.hechasQueEntran).toBe(2);
    // La que ya estaba era la que se fundía con la viva: ahora no hay nada que fundir.
    expect(t.cruce).toMatchObject({ fundidas: 0, solas: 2 });
  });

  it("un atleta nuevo (ref de línea) con un cruce vacío: todo solo y con la carga prevista de los umbrales que se calcularán", () => {
    const cruces = new Map<string, DatosDelCruce>([["linea:1:ana", { vivas: [], umbrales: null }]]);
    const [t] = pasadaEnSeco([f("a.zip", "linea:1:ana", filas)], new Map(), cruces).atletas;
    expect(t.cruce).toMatchObject({ fundidas: 0, solas: 3, sinUmbrales: true, conPrevistos: true });
  });
});

describe("planDeGuardado — lo que se manda al servidor", () => {
  const crudo = (n: string) => ({ Title: n });
  const sesionesDe = (plan: ReturnType<typeof planDeGuardado>, ref: string) => plan.get(ref)?.sesiones;

  it("las hechas y las planificadas, sin repetidas entre ZIP, con el orden que fija su huella; de una solo planificada viajan sus 6 columnas", () => {
    const doble = [filaHecha("2025-03-10", "Swim", "Nado", crudo("a")), filaHecha("2025-03-10", "Swim", "Nado", crudo("b"))];
    const plan: FilaTp = {
      ...fila("2025-03-11", "Run", "Solo plan"),
      crudo: { Title: "Solo plan", WorkoutType: "Run", WorkoutDay: "2025-03-11", PlannedDuration: "1", AthleteComments: "no pude", Rpe: "3" },
    };
    const vacia = fila("2025-03-12", "Run", "Solo título", { plan: false }); // ni hecha ni planificada
    const r = planDeGuardado([f("a.zip", "a1", [...doble, plan, vacia]), f("copia.zip", "a1", doble)]);
    expect(r.get("a1")).toEqual({
      sesiones: [
        { orden: 1, crudo: crudo("a") },
        { orden: 2, crudo: crudo("b") },
        // Nada ejecutado viaja con un día solo planificado (ni comentarios ni RPE).
        { orden: 1, crudo: { Title: "Solo plan", WorkoutType: "Run", WorkoutDay: "2025-03-11", PlannedDuration: "1" } },
      ],
      yaEstabanSinViajar: { hechas: 0, planificadas: 0 },
    });
  });

  it("si lo hecho ya estaba pero lo planificado no, la fila viaja con SOLO lo planificado; si estaban las dos, no viaja", () => {
    const hechaYPlan: FilaTp = {
      ...filaHecha("2025-03-10", "Run", "A"),
      planificado: { duracionH: 1, distanciaM: null },
      crudo: { Title: "A", WorkoutType: "Run", WorkoutDay: "2025-03-10", PlannedDuration: "1", TimeTotalInHours: "1", HeartRateAverage: "150" },
    };
    const [h] = huellasDelFichero("a1", [hechaYPlan]);
    const soloHecha = new Map([["a1", { hechas: new Set([h]), planificadas: new Set<string>() }]]);
    expect(planDeGuardado([f("a.zip", "a1", [hechaYPlan])], soloHecha).get("a1")).toEqual({
      sesiones: [{ orden: 1, crudo: { Title: "A", WorkoutType: "Run", WorkoutDay: "2025-03-10", PlannedDuration: "1" } }],
      yaEstabanSinViajar: { hechas: 1, planificadas: 0 },
    });
    const lasDos = new Map([["a1", { hechas: new Set([h]), planificadas: new Set([h]) }]]);
    expect(planDeGuardado([f("a.zip", "a1", [hechaYPlan])], lasDos).get("a1")).toEqual({
      sesiones: [],
      yaEstabanSinViajar: { hechas: 1, planificadas: 1 },
    });
    // Si lo planificado ya estaba y lo hecho no, viaja ENTERA (el servidor contará lo planificado como «ya estaba»).
    const soloPlan = new Map([["a1", { hechas: new Set<string>(), planificadas: new Set([h]) }]]);
    expect(planDeGuardado([f("a.zip", "a1", [hechaYPlan])], soloPlan).get("a1")).toEqual({
      sesiones: [{ orden: 1, crudo: hechaYPlan.crudo }],
      yaEstabanSinViajar: { hechas: 0, planificadas: 0 },
    });
  });

  it("coincide con `hechasQueEntran` y `planificadasQueEntran` (una fila puede llevar las dos)", () => {
    const filas = [...temporada2425];
    const [t] = pasadaEnSeco([f("a.zip", "a1", filas)]).atletas;
    const guardar = sesionesDe(planDeGuardado([f("a.zip", "a1", filas)]), "a1") ?? [];
    // 4 hechas (todas planificadas también) + 1 solo planificada.
    expect(t.hechasQueEntran).toBe(4);
    expect(t.planificadasQueEntran).toBe(5);
    expect(guardar).toHaveLength(5);
    expect(temporadasConPlanificadas(pasadaEnSeco([f("a.zip", "a1", filas)]))).toBe(2);
  });

  it("coincide con `hechasQueEntran` y deja fuera lo que ya estaba", () => {
    const filas = [filaHecha("2025-03-10", "Run", "A"), filaHecha("2025-03-11", "Run", "B"), filaHecha("2025-03-12", "Run", "C")];
    const huellas = huellasDelFichero("a1", filas);
    const ya = new Map([["a1", { hechas: new Set([huellas[1]]), planificadas: new Set<string>() }]]);
    const guardar = sesionesDe(planDeGuardado([f("a.zip", "a1", filas)], ya), "a1");
    const [t] = pasadaEnSeco([f("a.zip", "a1", filas)], ya).atletas;
    expect(guardar).toHaveLength(t.hechasQueEntran);
    expect(guardar).toHaveLength(2);
  });

  it("sin nada nuevo, el atleta sale sin nada que mandar y con lo que ya estaba; sin nada de nada, no sale; los ficheros sin atleta no se guardan", () => {
    const filas = [filaHecha("2025-03-10", "Run", "A")];
    const ya = new Map([["a1", { hechas: new Set(huellasDelFichero("a1", filas)), planificadas: new Set<string>() }]]);
    const r = planDeGuardado([f("a.zip", "a1", filas), f("suelto.csv", null, filas)], ya);
    expect([...r]).toEqual([["a1", { sesiones: [], yaEstabanSinViajar: { hechas: 1, planificadas: 0 } }]]);
    expect(planDeGuardado([f("a.zip", "a1", [fila("2025-03-12", "Run", "Solo título", { plan: false })])]).size).toBe(0);
  });

  it("una fila hecha por dos atletas distintos es de cada uno", () => {
    const r = planDeGuardado([f("a.zip", "a1", [filaHecha("2025-03-10", "Run", "A")]), f("b.zip", "a2", [filaHecha("2025-03-10", "Run", "A")])]);
    expect([...r.keys()]).toEqual(["a1", "a2"]);
  });
});

describe("«ya estaban»: la tarjeta de la pasada y el resultado de importar dicen el MISMO número", () => {
  // Filas sacadas de su crudo, como al leer el fichero: así el servidor falso las relee igual que el de verdad.
  const deCrudo = (c: Record<string, string>): FilaTp => {
    const r = filaDeCrudo(c);
    if (r.tipo !== "fila") throw new Error("fila de prueba mal escrita");
    return r.fila;
  };
  const hechaYPlan = (dia: string, titulo: string) =>
    deCrudo({ Title: titulo, WorkoutType: "Run", WorkoutDay: dia, PlannedDuration: "1", TimeTotalInHours: "1" });
  const soloPlan = (dia: string, titulo: string) => deCrudo({ Title: titulo, WorkoutType: "Bike", WorkoutDay: dia, PlannedDuration: "2" });

  /** El servidor, reducido a su cuenta: relee cada fila (`filaDeCrudo` + `construirHuella`) contra lo ya guardado. */
  const servidor =
    (ya: HuellasYaImportadas): Guardar =>
    async (_imp, atletaId, sesiones) => {
      const cuenta = { ...CUENTA_VACIA, temporadas: [] as string[] };
      for (const s of sesiones) {
        const r = filaDeCrudo(s.crudo);
        if (r.tipo !== "fila") {
          cuenta.descartadas++;
          continue;
        }
        const huella = construirHuella(atletaId, r.fila, s.orden);
        if (r.fila.hecho) cuenta[ya.hechas.has(huella) ? "yaEstaban" : "guardadas"]++;
        if (r.fila.planificado) cuenta[ya.planificadas.has(huella) ? "planificadasYaEstaban" : "planificadas"]++;
      }
      return { ok: true, ...cuenta, carga: null, errorDeCarga: null };
    };

  async function importar(filas: FilaTp[], ya: HuellasYaImportadas) {
    const ficheros = [f("a.zip", "a1", filas)];
    const yaImportadas = new Map([["a1", ya]]);
    const [tarjeta] = pasadaEnSeco(ficheros, yaImportadas).atletas;
    const plan = planDeGuardado(ficheros, yaImportadas).get("a1")!;
    const llamar = vi.fn(servidor(ya));
    const { porAtleta } = await guardarEnOrden(
      "imp",
      [{ atletaId: "a1", nombre: "Ana", nuevo: false, llamadas: trocearSesiones(plan.sesiones), yaEstabanSinViajar: plan.yaEstabanSinViajar }],
      llamar,
    );
    return { tarjeta, resultado: porAtleta[0], llamar };
  }

  it("cada combinación de lo que ya estaba: lo que no viaja y lo que el servidor reconoce suman lo de la tarjeta", async () => {
    const filas = [
      hechaYPlan("2025-03-10", "A"), // las dos ya estaban: no viaja
      hechaYPlan("2025-03-11", "B"), // la hecha ya estaba: viaja solo lo planificado
      hechaYPlan("2025-03-12", "C"), // lo planificado ya estaba: viaja entera
      soloPlan("2025-03-13", "D"), // ya estaba: no viaja
      hechaYPlan("2025-03-14", "E"), // nueva entera
      soloPlan("2025-03-15", "G"), // nueva
    ];
    const h = huellasDelFichero("a1", filas);
    const ya = { hechas: new Set([h[0], h[1]]), planificadas: new Set([h[0], h[2], h[3]]) };

    const { tarjeta, resultado } = await importar(filas, ya);

    expect(tarjeta).toMatchObject({ hechasQueEntran: 2, hechasYaEstaban: 2, planificadasQueEntran: 3, planificadasYaEstaban: 3 });
    expect(resultado).toMatchObject({
      guardadas: tarjeta.hechasQueEntran,
      yaEstaban: tarjeta.hechasYaEstaban,
      planificadas: tarjeta.planificadasQueEntran,
      planificadasYaEstaban: tarjeta.planificadasYaEstaban,
      completo: true,
    });
  });

  it("reimportar con TODO lo hecho ya guardado (15-oct: «0 · 634 ya estaban»): el resultado no dice «0 ya estaban»", async () => {
    const filas = Array.from({ length: 6 }, (_, i) => hechaYPlan(`2025-04-${i + 10}`, `S${i}`));
    const ya = { hechas: new Set(huellasDelFichero("a1", filas)), planificadas: new Set<string>() };

    const { tarjeta, resultado } = await importar(filas, ya);

    expect(tarjeta).toMatchObject({ hechasQueEntran: 0, hechasYaEstaban: 6, planificadasQueEntran: 6 });
    expect(resultado).toMatchObject({ guardadas: 0, yaEstaban: 6, planificadas: 6, planificadasYaEstaban: 0 });
  });

  it("si de un atleta no viaja nada, no se llama al servidor y su resultado sale completo con lo que ya estaba", async () => {
    const filas = [hechaYPlan("2025-03-10", "A"), soloPlan("2025-03-11", "B")];
    const h = huellasDelFichero("a1", filas);
    const ya = { hechas: new Set([h[0]]), planificadas: new Set(h) };

    const { tarjeta, resultado, llamar } = await importar(filas, ya);

    expect(llamar).not.toHaveBeenCalled();
    expect(resultado).toMatchObject({ completo: true, yaEstaban: tarjeta.hechasYaEstaban, planificadasYaEstaban: tarjeta.planificadasYaEstaban });
    expect(resultado).toMatchObject({ yaEstaban: 1, planificadasYaEstaban: 2 });
  });
});

/* ------------------------------------------------------------------------ */
/* F1 · la misma sesión en dos filas · F2 · las competiciones probables       */
/* ------------------------------------------------------------------------ */

/** Una carrera a pie hecha (datos inventados), con o sin plan. */
function aPie(dia: string, titulo: string, min: number, metros: number, plan = false): FilaTp {
  return {
    dia,
    tipo: "Run",
    titulo,
    descripcion: "",
    planificado: plan ? { duracionH: min / 60, distanciaM: metros } : null,
    hecho: { duracionH: min / 60, distanciaM: metros, comentarioAtleta: "", comentarioEntrenador: "" } as Hecho,
    crudo: { Title: titulo, WorkoutType: "Run", WorkoutDay: dia },
  };
}

describe("pasadaEnSeco — la misma sesión en dos filas (F1)", () => {
  // El día del 10K: la fila planificada con el título de la prueba y la del reloj, «Running», sin plan.
  const prueba = aPie("2026-01-11", "10K de la ciudad", 31.28, 10_100, true);
  const reloj = aPie("2026-01-11", "Running", 31.29, 10_084);
  const otra = aPie("2026-01-12", "Rodaje", 50, 9000, true);

  it("entra una sola vez, la pasada lo dice, y solo viaja la planificada", () => {
    const fs = [f("25-26.zip", "a1", [reloj, prueba, otra])];
    const [t] = pasadaEnSeco(fs).atletas;
    expect(t.hechasQueEntran).toBe(2);
    expect(t.duplicadas).toEqual([{ dia: "2026-01-11", tipo: "Run" }]);
    const plan = planDeGuardado(fs).get("a1")!;
    expect(plan.sesiones.map((s) => s.crudo.Title)).toEqual(["10K de la ciudad", "Rodaje"]);
  });

  it("y la carga lo cuenta una vez: al cruce solo llega la que se queda", () => {
    const [t] = pasadaEnSeco([f("x.zip", "a1", [reloj, prueba])], new Map(), new Map([["a1", { vivas: [], umbrales: null }]])).atletas;
    expect(t.cruce?.solas).toBe(1);
  });

  it("si la del reloj ya entró en una importación de antes, la planificada no vuelve a meter la sesión", () => {
    const fs = [f("x.zip", "a1", [reloj, prueba])];
    const [hReloj] = huellasDelFichero("a1", [reloj]);
    const ya = new Map([["a1", { hechas: new Set([hReloj]), planificadas: new Set<string>() }]]);
    const [t] = pasadaEnSeco(fs, ya).atletas;
    expect(t).toMatchObject({ hechasQueEntran: 0, hechasYaEstaban: 1, planificadasQueEntran: 1 });
    // Viaja solo su parte planificada.
    const plan = planDeGuardado(fs, ya).get("a1")!;
    expect(plan.sesiones).toHaveLength(1);
    expect(plan.sesiones[0].crudo.TimeTotalInHours).toBeUndefined();
    expect(plan.yaEstabanSinViajar).toEqual({ hechas: 1, planificadas: 0 });
  });
});

describe("pasadaEnSeco — las competiciones probables (F2)", () => {
  const MIN = 60_000;
  const fit = (dia: string, deporte: string, desdeMin: number, durMin: number) => ({
    dia,
    deporte,
    inicioMs: Date.parse(`${dia}T08:00:00Z`) + desdeMin * MIN,
    duracionS: durMin * 60,
  });
  // 30 rodajes planificados, de 2,7 a 3,3 m/s.
  const rodajes = Array.from({ length: 30 }, (_, i) =>
    aPie(`2025-10-${String(1 + i).padStart(2, "0")}`, `Rodaje ${i}`, 50, 8000 + (i % 5) * 500, true),
  );
  const filas = [...rodajes, aPie("2026-06-07", "Running", 32, 10_000), aPie("2026-02-08", "Running", 15, 4500)];
  const ficheros = new Map([
    ["a1", [fit("2025-06-15", "Swim", 0, 12), fit("2025-06-15", "Ride", 14, 32), fit("2025-06-15", "Run", 49, 17)]],
  ]);

  it("salen en la tarjeta: la cadena y el 10K entran solos; el 5K espera su casilla", () => {
    const [t] = pasadaEnSeco([f("x.zip", "a1", filas)], new Map(), new Map(), ficheros).atletas;
    expect(t.competiciones.map((c) => [c.dia, c.tipo, c.confianza, c.entraSola, c.yaEstaba])).toEqual([
      ["2025-06-15", "triatlon", "alta", true, false],
      ["2026-02-08", "carrera_a_pie", "media", false, false],
      ["2026-06-07", "carrera_a_pie", "alta", true, false],
    ]);
    expect(competicionesQueEntran(t, new Set()).map((c) => c.dia)).toEqual(["2025-06-15", "2026-06-07"]);
    expect(competicionesQueEntran(t, new Set([claveDeCompeticion("a1", "2026-02-08")])).map((c) => c.dia)).toEqual([
      "2025-06-15",
      "2026-02-08",
      "2026-06-07",
    ]);
  });

  it("la que ya tiene una carrera ese día sale como «ya estaba» y no entra", () => {
    const ya = new Map([["a1", { hechas: new Set<string>(), planificadas: new Set<string>(), fechasDeCarreras: new Set(["2026-06-07"]) }]]);
    const [t] = pasadaEnSeco([f("x.zip", "a1", filas)], ya, new Map(), ficheros).atletas;
    expect(t.competiciones.find((c) => c.dia === "2026-06-07")?.yaEstaba).toBe(true);
    expect(competicionesQueEntran(t, new Set([claveDeCompeticion("a1", "2026-06-07")])).map((c) => c.dia)).toEqual(["2025-06-15"]);
  });

  it("la copia del reloj de una sesión duplicada cuenta como «sin plan» para el detector", () => {
    const prueba = aPie("2026-01-11", "10K de la ciudad", 31.28, 10_100, true);
    const reloj = aPie("2026-01-11", "Running", 31.29, 10_084);
    const [t] = pasadaEnSeco([f("x.zip", "a1", [...rodajes, prueba, reloj])]).atletas;
    expect(t.competiciones.map((c) => [c.dia, c.confianza])).toEqual([["2026-01-11", "alta"]]);
    expect(t.duplicadas).toHaveLength(1);
  });
});

describe("duplicadasDeLaTarjeta — la columna «Duplicadas» del resultado por atleta", () => {
  it("suma las repetidas entre ZIP y la misma sesión en dos filas; sin tarjeta, 0", () => {
    expect(duplicadasDeLaTarjeta({ repetidasEntreZip: 3, duplicadas: [{ dia: "2026-10-01", tipo: "Run" }] })).toBe(4);
    expect(duplicadasDeLaTarjeta(undefined)).toBe(0);
  });
});
