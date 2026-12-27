import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { leerActividades, type ClienteActividades } from "@/lib/actividades/leer";
import { aplicarImportacion } from "./aplicar-core";
import { BdFalsa } from "./bd-falsa";
import { calcularCarga } from "./carga-core";
import { guardarCompeticiones } from "./competiciones-core";
import { CONSENTIMIENTO_VERSION } from "./consentimiento";
import { deshacerImportacion, TABLAS_DEL_ATLETA, TABLAS_QUE_CUELGAN } from "./deshacer-core";
import { COLUMNAS_TP } from "./filas";
import { guardarSesiones, type SesionAGuardar } from "./sesiones-core";

// Nombres y emails INVENTADOS.
const COACH = "coach-1";

const LISTA = [
  "Lucía;Garrido;lucia@ejemplo.test;Élite",
  "Mario;Ortiz;mario@ejemplo.test;Club Norte",
  "Marta;Zubiri;;Club Norte",
  "Pablo;Soto;pablo@ejemplo.test;",
].join("\n");

function baseDeDatos(): BdFalsa {
  return new BdFalsa({
    athletes: [{ id: "viejo-1", coach_id: COACH, first_name: "Elena", last_name: "Vidal", email: "elena@ejemplo.test" }],
    athlete_groups: [{ id: "g-elite", coach_id: COACH, name: "Élite" }],
    athlete_group_members: [
      { athlete_id: "viejo-1", group_id: "g-elite", ciclo_propio: false, dias_horas_propios: false },
    ],
    tp_importaciones: [],
  });
}

/** Aplica la lista y devuelve la importación y los ids por nombre de pila. */
async function aplicada(bd: BdFalsa) {
  const r = await aplicarImportacion(bd.cliente(), COACH, {
    texto: LISTA,
    consentimiento: { declarado: true, version: CONSENTIMIENTO_VERSION },
  });
  if (!r.ok) throw new Error(`la importación de partida falló: ${r.error}`);
  const id = (nombre: string) => r.atletas.find((a) => a.nombre.startsWith(nombre))!.id;
  return { importacionId: r.importacionId, id, grupoNorte: r.gruposCreados[0].id };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("deshacerImportacion — ida y vuelta", () => {
  it("deja el roster, los grupos y las pertenencias EXACTAMENTE como estaban, y marca la importación", async () => {
    const bd = baseDeDatos();
    const antes = JSON.stringify({
      athletes: bd.filas("athletes"),
      athlete_groups: bd.filas("athlete_groups"),
      athlete_group_members: bd.filas("athlete_group_members"),
    });
    const { importacionId } = await aplicada(bd);
    expect(bd.filas("athletes")).toHaveLength(5);

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toEqual({
      ok: true,
      importacionId,
      sesionesBorradas: 0,
      potenciasBorradas: 0,
      recorridosBorrados: 0,
      planificadasBorradas: 0,
      temporadasBorradas: 0,
      competicionesBorradas: 0,
      atletasBorrados: 4,
      gruposBorrados: 1,
      conservados: [],
    });

    const despues = JSON.stringify({
      athletes: bd.filas("athletes"),
      athlete_groups: bd.filas("athlete_groups"),
      athlete_group_members: bd.filas("athlete_group_members"),
    });
    expect(despues).toBe(antes);
    // La importación NO se borra: queda el rastro, marcada.
    expect(bd.filas("tp_importaciones")).toHaveLength(1);
    expect(typeof bd.filas("tp_importaciones")[0].deshecha_at).toBe("string");
  });

  it("no se puede deshacer dos veces", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    await deshacerImportacion(bd.cliente(), COACH, importacionId);
    const otra = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(otra).toEqual({ ok: false, error: "Esa importación ya estaba deshecha." });
  });

  it("una importación que no existe (o no es suya: la RLS no la deja ver) da un error claro", async () => {
    const bd = baseDeDatos();
    const r = await deshacerImportacion(bd.cliente(), COACH, "no-existe");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("No encuentro esa importación");
  });

  it("la importación de OTRO entrenador no se toca (segunda llave, además de la RLS)", async () => {
    const bd = baseDeDatos();
    bd.tablas.tp_importaciones.push({
      id: "imp-ajena",
      coach_id: "otro-entrenador",
      atletas_creados: ["viejo-1"],
      grupos_creados: [],
      pertenencias_antes: [],
      deshecha_at: null,
    });
    const r = await deshacerImportacion(bd.cliente(), COACH, "imp-ajena");
    expect(r.ok).toBe(false);
    expect(bd.filas("athletes")).toHaveLength(1);
  });

  it("si tp_importaciones no se puede leer (aunque la tabla haya desaparecido): error normal y anotado, no «no hay importaciones»", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("tp_importaciones");
    const r = await deshacerImportacion(bd.cliente(), COACH, "lo-que-sea");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toMatch(/migraci|no encuentro esa importación/i);
    expect(console.error).toHaveBeenCalled();
    expect(bd.filas("athletes")).toHaveLength(1);
  });

  it("restaura las pertenencias de un atleta que la importación MOVIÓ de grupo", async () => {
    const bd = baseDeDatos();
    // Una importación (de cuando mover existentes era posible): Elena estaba en Élite y la pasó a Club Norte.
    bd.tablas.athlete_groups.push({ id: "g-norte", coach_id: COACH, name: "Club Norte", created_at: "x", updated_at: "x" });
    bd.tablas.athlete_group_members = [
      { athlete_id: "viejo-1", group_id: "g-norte", ciclo_propio: false, dias_horas_propios: false },
    ];
    bd.tablas.tp_importaciones.push({
      id: "imp-x",
      coach_id: COACH,
      atletas_creados: [],
      grupos_creados: ["g-norte"],
      pertenencias_antes: [
        { athlete_id: "viejo-1", group_id: "g-elite", ciclo_propio: true, dias_horas_propios: false },
      ],
      deshecha_at: null,
    });
    const r = await deshacerImportacion(bd.cliente(), COACH, "imp-x");
    expect(r).toMatchObject({ ok: true, atletasBorrados: 0, gruposBorrados: 1 });
    // Vuelve a Élite, con su excepción de antes.
    expect(bd.filas("athlete_group_members")).toEqual([
      { athlete_id: "viejo-1", group_id: "g-elite", ciclo_propio: true, dias_horas_propios: false },
    ]);
    expect(bd.filas("athlete_groups").map((g) => g.id)).toEqual(["g-elite"]);
  });
});

describe("deshacerImportacion — lo que NO borra, con su motivo", () => {
  it("un atleta que ya se registró con su email (tiene cuenta): se queda, y se dice", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    bd.filas("athletes").find((a) => a.id === id("Mario"))!.user_id = "usuario-1";

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletasBorrados).toBe(3);
    expect(r.conservados).toEqual([
      expect.objectContaining({ tipo: "atleta", id: id("Mario"), nombre: "Mario Ortiz", motivo: expect.stringContaining("cuenta") }),
    ]);
    // Mario ya no está en el grupo (los grupos vuelven como estaban), así que «Club Norte» queda vacío y se va.
    expect(r.gruposBorrados).toBe(1);
    expect(bd.filas("athletes").map((a) => a.first_name)).toContain("Mario");
    expect(bd.filas("athletes")).toHaveLength(2);
  });

  it.each([
    ["periodizations", "un plan de entrenamiento"],
    ["athlete_thresholds", "umbrales"],
    ["athlete_injuries", "lesiones"],
    ["coach_athlete_messages", "mensajes"],
    ["intervals_activities", "actividades de intervals.icu"],
    ["athlete_field_history", "cambios hechos en su ficha"],
  ])("un atleta con filas en %s: se queda (tiene %s)", async (tabla, texto) => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    (bd.tablas[tabla] ??= []).push({ athlete_id: id("Pablo") });

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletasBorrados).toBe(3);
    const pablo = r.conservados.find((c) => c.tipo === "atleta");
    expect(pablo).toMatchObject({ id: id("Pablo"), nombre: "Pablo Soto" });
    expect(pablo?.motivo).toContain(texto);
  });

  it("un atleta con notas del entrenador o con foto: se queda", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    (bd.tablas.athlete_coach_notes ??= []).push({ athlete_id: id("Marta"), notes: "Viene de una lesión de rodilla" });
    bd.filas("athletes").find((a) => a.id === id("Pablo"))!.photo_path = "fotos/pablo.jpg";

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const atletas = r.conservados.filter((c) => c.tipo === "atleta");
    expect(atletas.map((c) => c.nombre).sort()).toEqual(["Marta Zubiri", "Pablo Soto"]);
    expect(atletas.find((c) => c.nombre === "Marta Zubiri")?.motivo).toContain("notas");
    expect(atletas.find((c) => c.nombre === "Pablo Soto")?.motivo).toContain("foto");
    expect(r.atletasBorrados).toBe(2);
  });

  it("si no se puede COMPROBAR una tabla, ante la duda no se borra NINGÚN atleta", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    bd.fallar("athlete_injuries", "select", { code: "42501", message: "permission denied for table athlete_injuries" });

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletasBorrados).toBe(0);
    expect(r.conservados.filter((c) => c.tipo === "atleta")).toHaveLength(4);
    expect(r.conservados[0].motivo).toContain("no he podido comprobar");
    expect(bd.filas("athletes")).toHaveLength(5);
  });

  it("las tablas del PROPIO atleta, que el entrenador no puede leer, no impiden borrar (prueba en vivo del 14-oct)", async () => {
    // En producción `intervals_icu_connections` da 42501 al entrenador y las
    // otras dos devuelven cero filas por RLS: preguntarlas bloqueaba TODO
    // borrado. Las cubre la regla del `user_id`, así que ni se preguntan.
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    for (const tabla of TABLAS_DEL_ATLETA) {
      bd.fallar(tabla, "select", { code: "42501", message: `permission denied for table ${tabla}` });
    }
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toMatchObject({ ok: true, atletasBorrados: 4, conservados: [] });
  });

  it("las dos listas no se pisan: una tabla del atleta nunca se pregunta como trabajo del entrenador", () => {
    for (const tabla of TABLAS_DEL_ATLETA) expect(Object.keys(TABLAS_QUE_CUELGAN)).not.toContain(tabla);
  });

  it("una tabla que no existe tampoco se da por vacía: ante la duda, no se borra ningún atleta", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    bd.ausentes.add("group_slot_overrides");
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletasBorrados).toBe(0);
    expect(r.conservados.filter((c) => c.tipo === "atleta")).toHaveLength(4);
    expect(r.conservados[0].motivo).toContain("no he podido comprobar");
    expect(bd.filas("athletes")).toHaveLength(5);
  });

  it("encuentra el trabajo de un atleta aunque otro tenga más de 1.000 filas delante (PostgREST corta en 1.000)", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    const muchas = Array.from({ length: 1500 }, (_, i) => ({ athlete_id: id("Lucía"), id: `i${i}` }));
    bd.tablas.intervals_activities = [...muchas, { athlete_id: id("Pablo"), id: "i9999" }];

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const quedan = r.conservados.filter((c) => c.tipo === "atleta").map((c) => c.nombre);
    expect(quedan.sort()).toEqual(["Lucía Garrido", "Pablo Soto"]);
  });

  it("si la RLS no deja borrar (0 filas sin error), se dice en vez de contarlo como borrado", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    const cliente = bd.cliente();
    const from = cliente.from.bind(cliente);
    (cliente as unknown as { from: (t: string) => unknown }).from = (tabla: string) => {
      const b = from(tabla as never) as unknown as Record<string, unknown>;
      if (tabla === "athletes") {
        // Un delete que la RLS deja en 0 filas: devuelve éxito y lista vacía.
        b.delete = () => ({ in: () => ({ select: () => Promise.resolve({ data: [], error: null }) }) });
      }
      return b;
    };
    const r = await deshacerImportacion(cliente, COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletasBorrados).toBe(0);
    expect(r.conservados.filter((c) => c.tipo === "atleta")).toHaveLength(4);
    expect(r.conservados[0].motivo).toContain("no se ha podido borrar");
  });
});

describe("deshacerImportacion — los grupos creados", () => {
  it("un grupo creado al que ya se ha metido a otro atleta: se queda", async () => {
    const bd = baseDeDatos();
    const { importacionId, grupoNorte } = await aplicada(bd);
    // El entrenador movió a Elena (ficha de antes) a «Club Norte».
    bd.filas("athlete_group_members").find((m) => m.athlete_id === "viejo-1")!.group_id = grupoNorte;

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.gruposBorrados).toBe(0);
    expect(r.conservados).toEqual([
      expect.objectContaining({ tipo: "grupo", id: grupoNorte, nombre: "Club Norte", motivo: expect.stringContaining("ya tiene atletas") }),
    ]);
    expect(bd.filas("athlete_groups").map((g) => g.id)).toContain(grupoNorte);
  });

  it("un grupo creado que el entrenador ha modificado (updated_at distinto): se queda", async () => {
    const bd = baseDeDatos();
    const { importacionId, grupoNorte } = await aplicada(bd);
    bd.filas("athlete_groups").find((g) => g.id === grupoNorte)!.updated_at = "2026-10-15T08:00:00.000Z";
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.gruposBorrados).toBe(0);
    expect(r.conservados).toEqual([
      expect.objectContaining({ tipo: "grupo", id: grupoNorte, motivo: expect.stringContaining("modificado") }),
    ]);
  });

  it("un grupo creado con un plan o con carreras: se queda", async () => {
    const bd = baseDeDatos();
    const { importacionId, grupoNorte } = await aplicada(bd);
    bd.tablas.periodizations = [{ id: "p1", group_id: grupoNorte }];
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.conservados.find((c) => c.tipo === "grupo")?.motivo).toContain("plan");
  });
});

describe("deshacerImportacion — antes de borrar, los grupos tienen que haber vuelto", () => {
  it("si no se pueden restaurar las pertenencias, no se borra nada y la importación sigue sin marcar", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    bd.fallar("athlete_group_members", "delete", { code: "XX000", message: "boom" });

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("No se ha borrado nada");
    expect(bd.filas("athletes")).toHaveLength(5);
    expect(bd.filas("tp_importaciones")[0].deshecha_at).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* F2b: las sesiones de TrainingPeaks                                  */
/* ------------------------------------------------------------------ */

const vacia = Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])) as Record<string, string>;
const carrera = (dia: string, extra: Record<string, string> = {}): SesionAGuardar => ({
  orden: 1,
  crudo: { ...vacia, WorkoutDay: dia, WorkoutType: "Run", Title: `Rodaje ${dia}`, TimeTotalInHours: "1", HeartRateAverage: "150", DistanceInMeters: "10000", ...extra },
});

describe("deshacerImportacion — las sesiones de TrainingPeaks", () => {
  it("borra por SELLO las de los atletas creados y las de un atleta que YA existía, y dice cuántas", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [carrera("2026-03-01"), carrera("2026-03-02")]);
    await guardarSesiones(bd.cliente(), COACH, importacionId, "viejo-1", [carrera("2026-03-01")]);
    expect(bd.filas("trainingpeaks_activities")).toHaveLength(3);

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toEqual({
      ok: true,
      importacionId,
      sesionesBorradas: 3,
      potenciasBorradas: 0,
      recorridosBorrados: 0,
      planificadasBorradas: 0,
      temporadasBorradas: 0,
      competicionesBorradas: 0,
      atletasBorrados: 4,
      gruposBorrados: 1,
      conservados: [],
    });
    expect(bd.filas("trainingpeaks_activities")).toEqual([]);
    // El atleta que ya existía sigue ahí; los creados se han ido (sus sesiones no los bloquearon).
    expect(bd.filas("athletes").map((a) => a.id)).toEqual(["viejo-1"]);
  });

  it("NO toca las sesiones de otra importación (otro sello) ni lo vivo; y esas sí bloquean borrar al atleta creado", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    bd.tablas.tp_importaciones.push({ id: "otra", coach_id: COACH, deshecha_at: null, atletas_creados: [], grupos_creados: [], pertenencias_antes: [], resumen: {} });
    bd.tablas.intervals_activities = [{ id: "i1", athlete_id: id("Lucía"), source: "COROS", start_date_local: "2026-03-01T07:00:00+00:00" }];
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [carrera("2026-03-01")]);
    await guardarSesiones(bd.cliente(), COACH, "otra", id("Lucía"), [carrera("2026-03-05")]);
    const vivoAntes = JSON.stringify(bd.filas("intervals_activities"));

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sesionesBorradas).toBe(1);
    // Solo queda la de la otra importación…
    expect(bd.filas("trainingpeaks_activities").map((f) => f.importacion_id)).toEqual(["otra"]);
    // …lo vivo no se ha tocado…
    expect(JSON.stringify(bd.filas("intervals_activities"))).toBe(vivoAntes);
    // …y, como Lucía tiene sesiones de TrainingPeaks que NO son de esta importación, se queda y se dice.
    expect(r.conservados).toEqual([
      expect.objectContaining({ tipo: "atleta", id: id("Lucía"), motivo: expect.stringContaining("tiene actividades de TrainingPeaks") }),
    ]);
  });

  it("las deja anotadas en el resumen de la importación (para «Importaciones anteriores» tras recargar), sin pisar lo que ya tenía", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    bd.tablas.tp_importaciones[0].resumen = { hechas: 12, ficheros: 2 };
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [carrera("2026-03-01"), carrera("2026-03-02")]);
    await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(bd.filas("tp_importaciones")[0].resumen).toEqual({ hechas: 12, ficheros: 2, sesionesBorradas: 2, planificadasBorradas: 0, potenciasBorradas: 0, recorridosBorrados: 0, competicionesBorradas: 0 });
  });

  it("los RECORRIDOS: borra los de su sello y los de las sesiones que borra (aunque los guardara otra importación); ni uno de intervals.icu", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [carrera("2026-03-01"), carrera("2026-03-02")]);
    const [s1, s2] = bd.filas("trainingpeaks_activities").map((f) => String(f.id));
    bd.tablas.actividad_trazas = [
      { actividad_id: s1, athlete_id: id("Lucía"), importacion_id: importacionId },
      // Otra importación (un ZIP vuelto a soltar) le puso el recorrido a una sesión de ESTA.
      { actividad_id: s2, athlete_id: id("Lucía"), importacion_id: "otra-importacion" },
      { actividad_id: "tp-de-otra-sesion", athlete_id: "viejo-1", importacion_id: "otra-importacion" },
      { actividad_id: "i100", athlete_id: "viejo-1", importacion_id: null },
    ];
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toMatchObject({ ok: true, sesionesBorradas: 2, recorridosBorrados: 1 });
    expect(bd.filas("actividad_trazas").map((f) => f.actividad_id)).toEqual(["tp-de-otra-sesion", "i100"]);
    expect(bd.filas("tp_importaciones")[0].resumen).toMatchObject({ recorridosBorrados: 1 });
  });

  it("una importación sin sesiones: 0, y no pregunta más de lo necesario", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok && r.sesionesBorradas).toBe(0);
    expect(bd.hechas("delete", "trainingpeaks_activities")).toEqual([]);
  });

  it("si la tabla de sesiones no se puede leer (aunque haya desaparecido): para, lo dice como un fallo normal y NO borra ningún atleta", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    bd.ausentes.add("trainingpeaks_activities");
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("No se ha borrado ningún atleta");
    expect(r.error).not.toMatch(/migraci/i);
    expect(console.error).toHaveBeenCalled();
    expect(bd.filas("athletes")).toHaveLength(5);
  });

  it("borra de un atleta en un DELETE (no uno gigante) y cuenta más de 1.000 sin que PostgREST las recorte", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    const muchas = Array.from({ length: 1100 }, (_, i) => carrera(new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10)));
    for (let i = 0; i < muchas.length; i += 500) {
      await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), muchas.slice(i, i + 500));
    }
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Mario"), [carrera("2026-03-01")]);
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok && r.sesionesBorradas).toBe(1101);
    // Un DELETE por atleta, filtrado por SELLO y por atleta.
    const borrados = bd.hechas("delete", "trainingpeaks_activities");
    expect(borrados).toHaveLength(2);
    for (const b of borrados) expect(b.filtros.map((x) => x[1]).sort()).toEqual(["athlete_id", "importacion_id"]);
  });

  it("si el borrado falla, para ANTES de tocar ningún atleta y lo dice", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [carrera("2026-03-01")]);
    bd.fallar("trainingpeaks_activities", "delete", { code: "XX000", message: "boom" });
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("No se ha borrado ningún atleta");
    expect(bd.filas("athletes")).toHaveLength(5);
    expect(bd.filas("tp_importaciones")[0].deshecha_at).toBeNull();
  });

  it("si la RLS deja el DELETE en cero filas (sin error), se dice cuántas quedan en vez de contarlas borradas", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [carrera("2026-03-01"), carrera("2026-03-02")]);
    const real = bd.cliente();
    const cliente = {
      from: (t: string) => {
        const q = real.from(t as never) as unknown as Record<string, (...a: unknown[]) => unknown>;
        if (t !== "trainingpeaks_activities") return q;
        return new Proxy(q, {
          get: (obj, prop) => (prop === "delete" ? () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }) : obj[prop as string]),
        });
      },
    } as unknown as ReturnType<BdFalsa["cliente"]>;
    const r = await deshacerImportacion(cliente, COACH, importacionId);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/No he podido borrar 2 de las 2 sesiones.*permiso.*No se ha borrado ningún atleta/);
    expect(bd.filas("athletes")).toHaveLength(5);
  });
});

describe("importar y deshacer — la ida y vuelta del CTL (lo que se lee queda como antes, al decimal)", () => {
  /** Una sesión viva (intervals.icu). */
  const viva = (id: number, dia: string, tss: number | null) => ({
    id: `i${id}`,
    athlete_id: "viejo-1",
    source: "GARMIN_CONNECT",
    start_date_local: `${dia}T07:00:00+00:00`,
    type: "Run",
    moving_time_s: 3600,
    distance_m: 10000,
    average_heartrate: 150,
    tss,
    if_factor: tss === null ? null : 0.882,
    matched_assignment_id: null,
    manual_pair: false,
  });

  it("importar (guardar + carga) y deshacer devuelve las actividades que se leen EXACTAMENTE como estaban", async () => {
    const bd = baseDeDatos();
    bd.tablas.athlete_physiology = [{ athlete_id: "viejo-1", threshold_hr: 170 }];
    // Una viva CON TSS y otra SIN: ninguna de las dos debe cambiar.
    bd.tablas.intervals_activities = [viva(1, "2026-03-01", 77.9), viva(2, "2026-03-10", null)];
    bd.tablas.trainingpeaks_activities = [];

    const leer = async () => {
      const l = await leerActividades(bd.cliente() as unknown as ClienteActividades, { athleteIds: ["viejo-1"] });
      if (!l.ok) throw new Error(l.error);
      return l.actividades;
    };
    const antes = await leer();
    expect(antes).toHaveLength(2);

    const { importacionId } = await aplicada(bd);
    // Dos sesiones fundidas con las vivas (mismo día), y una nueva sola.
    await guardarSesiones(bd.cliente(), COACH, importacionId, "viejo-1", [carrera("2026-03-01"), carrera("2026-03-10"), carrera("2026-03-20")]);
    const carga = await calcularCarga(bd.cliente(), COACH, importacionId, "viejo-1");
    expect(carga).toMatchObject({ ok: true, guardadas: 3, fundidas: 2, solas: 1, conTss: 1 });

    const durante = await leer();
    expect(durante).toHaveLength(3); // las fundidas cuentan UNA vez
    // Lo vivo no se movió ni un decimal mientras la importación estaba en pie.
    expect(bd.filas("intervals_activities").map((f) => f.tss)).toEqual([77.9, null]);

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok && r.sesionesBorradas).toBe(3);
    expect(await leer()).toEqual(antes);
  });
});

/* ------------------------------------------------------------------ */
/* F4a: los días planificados del corpus                               */
/* ------------------------------------------------------------------ */

/** Un día planificado (y no hecho) de bici. */
const plan = (dia: string, titulo = `Plan ${dia}`): SesionAGuardar => ({
  orden: 1,
  crudo: { ...vacia, WorkoutDay: dia, WorkoutType: "Bike", Title: titulo, WorkoutDescription: "2h Z2", PlannedDuration: "2" },
});

describe("deshacerImportacion — los días planificados del corpus", () => {
  it("los borra por SELLO, borra la temporada que se queda vacía y OLVIDA el seudónimo vacío (identidad y perfil); lo dice", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [plan("2025-09-01"), plan("2026-08-01"), carrera("2026-03-01")]);
    await guardarSesiones(bd.cliente(), COACH, importacionId, "viejo-1", [plan("2025-10-01")]);
    expect(bd.filas("corpus_sesiones")).toHaveLength(3);
    expect(bd.filas("corpus_temporadas")).toHaveLength(3);
    expect(bd.filas("corpus_identidad")).toHaveLength(2);

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toMatchObject({ ok: true, sesionesBorradas: 1, planificadasBorradas: 3, temporadasBorradas: 3, atletasBorrados: 4 });
    for (const t of ["corpus_sesiones", "corpus_temporadas", "corpus_identidad", "corpus_perfiles"]) expect(bd.filas(t), t).toEqual([]);
    // La fila de la importación NO se borra (queda el rastro) y anota lo borrado.
    expect(bd.filas("tp_importaciones")[0]).toMatchObject({ resumen: expect.objectContaining({ sesionesBorradas: 1, planificadasBorradas: 3 }) });
    expect(bd.filas("tp_importaciones")[0].deshecha_at).not.toBeNull();
  });

  it("la temporada que pierde PARTE vuelve a pendiente; lo de otra importación no se toca; y el atleta creado con corpus de otra importación se queda", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    bd.tablas.tp_importaciones.push({ id: "otra", coach_id: COACH, deshecha_at: null, atletas_creados: [], grupos_creados: [], pertenencias_antes: [], resumen: {} });
    await guardarSesiones(bd.cliente(), COACH, "otra", id("Lucía"), [plan("2025-09-01")]);
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [plan("2025-10-01")]);
    // La temporada ya tenía su resumen y su veredicto.
    Object.assign(bd.filas("corpus_temporadas")[0], {
      estado: "generado",
      resumen: { idea: "Base" },
      modelo: "gpt-5",
      generado_at: "2026-10-14T11:00:00.000Z",
      veredicto: "confirmado",
      veredicto_at: "2026-10-14T12:00:00.000Z",
    });

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toMatchObject({ ok: true, planificadasBorradas: 1, temporadasBorradas: 0 });
    expect(bd.filas("corpus_sesiones").map((s) => s.importacion_id)).toEqual(["otra"]);
    expect(bd.filas("corpus_temporadas")[0]).toMatchObject({ estado: "pendiente", resumen: null, veredicto: "pendiente", veredicto_at: null });
    expect(bd.filas("corpus_identidad")).toHaveLength(1);
    if (!r.ok) return;
    expect(r.conservados).toEqual([
      expect.objectContaining({ tipo: "atleta", id: id("Lucía"), motivo: expect.stringContaining("días planificados de otra importación") }),
    ]);
  });

  it("más de 1.000 días planificados: pagina, un DELETE por perfil (sello + perfil) y cuenta antes y después", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    const muchos = Array.from({ length: 1100 }, (_, i) => plan(new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10)));
    for (let i = 0; i < muchos.length; i += 500) await guardarSesiones(bd.cliente(), COACH, importacionId, id("Mario"), muchos.slice(i, i + 500));
    await guardarSesiones(bd.cliente(), COACH, importacionId, "viejo-1", [plan("2026-03-01")]);
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok && r.planificadasBorradas).toBe(1101);
    const borrados = bd.hechas("delete", "corpus_sesiones");
    expect(borrados).toHaveLength(2);
    for (const b of borrados) expect(b.filtros.map((x) => x[1]).sort()).toEqual(["importacion_id", "perfil_id"]);
    expect(bd.filas("corpus_sesiones")).toEqual([]);
  });

  it("si el corpus no se puede leer (migración sin aplicar): para, error normal y anotado, y NO borra ningún atleta", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    bd.ausentes.add("corpus_sesiones");
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("No se ha borrado ningún atleta");
    expect(r.error).not.toMatch(/migraci/i);
    expect(console.error).toHaveBeenCalled();
    expect(bd.filas("athletes")).toHaveLength(5);
    expect(bd.filas("tp_importaciones")[0].deshecha_at).toBeNull();
  });

  it("si la RLS deja el DELETE en cero filas (sin error), lo dice en vez de contarlos borrados", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    await guardarSesiones(bd.cliente(), COACH, importacionId, id("Lucía"), [plan("2025-09-01"), plan("2025-09-02")]);
    const real = bd.cliente();
    const cliente = {
      from: (t: string) => {
        const q = real.from(t as never) as unknown as Record<string, (...a: unknown[]) => unknown>;
        if (t !== "corpus_sesiones") return q;
        return new Proxy(q, {
          get: (obj, prop) => (prop === "delete" ? () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }) : obj[prop as string]),
        });
      },
    } as unknown as ReturnType<BdFalsa["cliente"]>;
    const r = await deshacerImportacion(cliente, COACH, importacionId);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/No he podido borrar 2 de los 2 días planificados.*No se ha borrado ningún atleta/);
    expect(bd.filas("athletes")).toHaveLength(5);
  });
});

describe("deshacerImportacion — las competiciones que guardó (F3)", () => {
  it("las borra y el atleta creado ya no queda bloqueado por «carreras objetivo»", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    const g = await guardarCompeticiones(bd.cliente(), COACH, importacionId, id("Lucía"), [
      { dia: "2025-06-15", tipo: "triatlon", duracionMin: 59, tramos: "N-B-C", confianza: "alta" },
    ]);
    expect(g).toMatchObject({ ok: true, guardadas: 1 });

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toMatchObject({ ok: true, competicionesBorradas: 1, atletasBorrados: 4, conservados: [] });
    expect(bd.filas("carreras")).toEqual([]);
    expect(bd.filas("athlete_goal_events")).toEqual([]);
    expect(bd.filas("tp_importaciones")[0].resumen).toMatchObject({ competicionesBorradas: 1 });
  });

  it("la que el entrenador ya ha hecho carrera de un plan se queda, con su motivo", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    await guardarCompeticiones(bd.cliente(), COACH, importacionId, id("Mario"), [
      { dia: "2026-06-07", tipo: "carrera_a_pie", duracionMin: 32, tramos: "C", confianza: "alta" },
    ]);
    bd.filas("athlete_goal_events")[0].periodization_id = "plan-1";

    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toMatchObject({ ok: true, competicionesBorradas: 0 });
    if (r.ok) {
      expect(r.conservados).toContainEqual(
        expect.objectContaining({ tipo: "carrera", motivo: "es la carrera de un plan" }),
      );
      // Mario sigue: tiene una carrera objetivo.
      expect(r.conservados).toContainEqual(expect.objectContaining({ tipo: "atleta", motivo: expect.stringContaining("carreras objetivo") }));
    }
    expect(bd.filas("carreras")).toHaveLength(1);
  });
});
