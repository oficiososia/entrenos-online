import { describe, expect, it } from "vitest";

import type { FilaTp, Hecho } from "./filas";
import { huellasDelFichero } from "./huella";
import type { DatosDelCruce } from "./cruce";
import { filasAGuardar, pasadaEnSeco, temporadasConPlanificadas, type FicheroLeido } from "./pasada-en-seco";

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

  it("el rango y las temporadas cortadas el 1-jul: el día 1-jul abre la siguiente", () => {
    const [t] = pasadaEnSeco([f("24-25.zip", "a1", temporada2425), f("25-26.zip", "a1", temporada2526)]).atletas;
    expect(t.rango).toEqual({ desde: "2024-07-01", hasta: "2026-02-03" });
    expect(t.temporadas.map((x) => [x.etiqueta, x.inicio, x.fin, x.hechas, x.planificadas])).toEqual([
      ["24/25", "2024-07-01", "2025-06-30", 3, 4],
      ["25/26", "2025-07-01", "2026-06-30", 2, 3],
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

  it("un atleta nuevo (ref de línea) con un cruce vacío: todo solo y sin carga hasta tener umbrales", () => {
    const cruces = new Map<string, DatosDelCruce>([["linea:1:ana", { vivas: [], umbrales: null }]]);
    const [t] = pasadaEnSeco([f("a.zip", "linea:1:ana", filas)], new Map(), cruces).atletas;
    expect(t.cruce).toMatchObject({ fundidas: 0, solas: 3, conTss: 0, sinUmbrales: true });
  });
});

describe("filasAGuardar — lo que se manda al servidor", () => {
  const crudo = (n: string) => ({ Title: n });

  it("las hechas y las planificadas, sin repetidas entre ZIP, con el orden que fija su huella; de una solo planificada viajan sus 6 columnas", () => {
    const doble = [filaHecha("2025-03-10", "Swim", "Nado", crudo("a")), filaHecha("2025-03-10", "Swim", "Nado", crudo("b"))];
    const plan: FilaTp = {
      ...fila("2025-03-11", "Run", "Solo plan"),
      crudo: { Title: "Solo plan", WorkoutType: "Run", WorkoutDay: "2025-03-11", PlannedDuration: "1", AthleteComments: "no pude", Rpe: "3" },
    };
    const vacia = fila("2025-03-12", "Run", "Solo título", { plan: false }); // ni hecha ni planificada
    const r = filasAGuardar([f("a.zip", "a1", [...doble, plan, vacia]), f("copia.zip", "a1", doble)]);
    expect(r.get("a1")).toEqual([
      { orden: 1, crudo: crudo("a") },
      { orden: 2, crudo: crudo("b") },
      // Nada ejecutado viaja con un día solo planificado (ni comentarios ni RPE).
      { orden: 1, crudo: { Title: "Solo plan", WorkoutType: "Run", WorkoutDay: "2025-03-11", PlannedDuration: "1" } },
    ]);
  });

  it("si lo hecho ya estaba pero lo planificado no, la fila viaja con SOLO lo planificado; si estaban las dos, no viaja", () => {
    const hechaYPlan: FilaTp = {
      ...filaHecha("2025-03-10", "Run", "A"),
      planificado: { duracionH: 1, distanciaM: null },
      crudo: { Title: "A", WorkoutType: "Run", WorkoutDay: "2025-03-10", PlannedDuration: "1", TimeTotalInHours: "1", HeartRateAverage: "150" },
    };
    const [h] = huellasDelFichero("a1", [hechaYPlan]);
    const soloHecha = new Map([["a1", { hechas: new Set([h]), planificadas: new Set<string>() }]]);
    expect(filasAGuardar([f("a.zip", "a1", [hechaYPlan])], soloHecha).get("a1")).toEqual([
      { orden: 1, crudo: { Title: "A", WorkoutType: "Run", WorkoutDay: "2025-03-10", PlannedDuration: "1" } },
    ]);
    const lasDos = new Map([["a1", { hechas: new Set([h]), planificadas: new Set([h]) }]]);
    expect(filasAGuardar([f("a.zip", "a1", [hechaYPlan])], lasDos).size).toBe(0);
    // Si lo planificado ya estaba y lo hecho no, viaja ENTERA (el servidor contará lo planificado como «ya estaba»).
    const soloPlan = new Map([["a1", { hechas: new Set<string>(), planificadas: new Set([h]) }]]);
    expect(filasAGuardar([f("a.zip", "a1", [hechaYPlan])], soloPlan).get("a1")).toEqual([{ orden: 1, crudo: hechaYPlan.crudo }]);
  });

  it("coincide con `hechasQueEntran` y `planificadasQueEntran` (una fila puede llevar las dos)", () => {
    const filas = [...temporada2425];
    const [t] = pasadaEnSeco([f("a.zip", "a1", filas)]).atletas;
    const guardar = filasAGuardar([f("a.zip", "a1", filas)]).get("a1") ?? [];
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
    const guardar = filasAGuardar([f("a.zip", "a1", filas)], ya);
    const [t] = pasadaEnSeco([f("a.zip", "a1", filas)], ya).atletas;
    expect(guardar.get("a1")).toHaveLength(t.hechasQueEntran);
    expect(guardar.get("a1")).toHaveLength(2);
  });

  it("sin nada nuevo, el atleta no aparece; los ficheros sin atleta no se guardan", () => {
    const filas = [filaHecha("2025-03-10", "Run", "A")];
    const ya = new Map([["a1", { hechas: new Set(huellasDelFichero("a1", filas)), planificadas: new Set<string>() }]]);
    expect(filasAGuardar([f("a.zip", "a1", filas), f("suelto.csv", null, filas)], ya).size).toBe(0);
  });

  it("una fila hecha por dos atletas distintos es de cada uno", () => {
    const r = filasAGuardar([f("a.zip", "a1", [filaHecha("2025-03-10", "Run", "A")]), f("b.zip", "a2", [filaHecha("2025-03-10", "Run", "A")])]);
    expect([...r.keys()]).toEqual(["a1", "a2"]);
  });
});
