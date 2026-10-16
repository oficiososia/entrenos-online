import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { leerImportacionesAnteriores, MAXIMO_DE_ANTERIORES } from "./anteriores";
import { BdFalsa } from "./bd-falsa";
import { deshacerImportacion } from "./deshacer-core";

const COACH = "coach-1";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const fila = (id: string, creada: string, extra: Record<string, unknown> = {}) => ({
  id,
  coach_id: COACH,
  created_at: creada,
  atletas_creados: ["a", "b"],
  grupos_creados: ["g"],
  resumen: { hechas: 12 },
  deshecha_at: null,
  ...extra,
});

describe("leerImportacionesAnteriores", () => {
  it("las del entrenador, la más reciente primero, con sus cifras", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [
        fila("vieja", "2026-10-01T10:00:00Z", { deshecha_at: "2026-10-02T09:00:00Z", grupos_creados: [] }),
        fila("nueva", "2026-10-14T10:00:00Z"),
        { ...fila("ajena", "2026-10-15T10:00:00Z"), coach_id: "otro" },
      ],
    });
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado).toBe("ok");
    if (r.estado !== "ok") return;
    expect(r.importaciones.map((i) => i.id)).toEqual(["nueva", "vieja"]);
    expect(r.importaciones[0]).toMatchObject({
      atletasCreados: 2,
      gruposCreados: 1,
      deshechaEn: null,
      resumen: { hechas: 12 },
      siguen: null,
    });
    expect(r.importaciones[1]).toMatchObject({ gruposCreados: 0, deshechaEn: "2026-10-02T09:00:00Z" });
  });

  it("sin ninguna importación: una lista vacía DE VERDAD (la tabla existe)", async () => {
    const r = await leerImportacionesAnteriores(new BdFalsa({ tp_importaciones: [] }).cliente(), COACH);
    expect(r).toEqual({ estado: "ok", importaciones: [] });
  });

  it("cualquier otro fallo de lectura: «error» con el mensaje, no una lista vacía", async () => {
    const bd = new BdFalsa({ tp_importaciones: [] });
    bd.fallar("tp_importaciones", "select", { code: "57014", message: "canceling statement due to statement timeout" });
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado).toBe("error");
    if (r.estado !== "error") return;
    expect(r.error.length).toBeGreaterThan(0);
  });

  it("no lee más de las que caben en una pantalla", async () => {
    const filas = Array.from({ length: MAXIMO_DE_ANTERIORES + 5 }, (_, i) =>
      fila(`i${i}`, `2026-09-${String((i % 28) + 1).padStart(2, "0")}T10:00:00Z`),
    );
    const r = await leerImportacionesAnteriores(new BdFalsa({ tp_importaciones: filas }).cliente(), COACH);
    expect(r.estado === "ok" && r.importaciones.length).toBe(MAXIMO_DE_ANTERIORES);
  });
});

describe("leerImportacionesAnteriores · lo que SIGUE en la lista tras deshacer", () => {
  const deshecha = { deshecha_at: "2026-10-14T12:00:00Z" };
  const atleta = (id: string, nombre: string, apellidos: string) => ({ id, first_name: nombre, last_name: apellidos });
  const importaciones = async (bd: BdFalsa) => {
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    if (r.estado !== "ok") throw new Error(`se esperaba «ok» y salió «${r.estado}»`);
    return Object.fromEntries(r.importaciones.map((i) => [i.id, i]));
  };

  it("de una deshecha dice cuáles de sus atletas y grupos siguen existiendo, con su nombre y en el orden en que se crearon", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [fila("d", "2026-10-10T10:00:00Z", { ...deshecha, atletas_creados: ["a1", "a2", "a3"], grupos_creados: ["g1", "g2"] })],
      // a2 y g2 se borraron al deshacer; a1 y a3 y g1 se quedaron.
      athletes: [atleta("a3", "Ana", "Muestra"), atleta("a1", "Bea", "Soto  "), atleta("otro", "Ajeno", "Ajeno")],
      athlete_groups: [{ id: "g1", name: "Club Norte" }],
    });
    const { d } = await importaciones(bd);
    expect(d.siguen).toEqual({
      estado: "ok",
      atletas: [
        { id: "a1", nombre: "Bea Soto" },
        { id: "a3", nombre: "Ana Muestra" },
      ],
      grupos: [{ id: "g1", nombre: "Club Norte" }],
    });
  });

  it("si todo lo creado se borró: «ok» con listas vacías (no «no comprobado»)", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [fila("d", "2026-10-10T10:00:00Z", deshecha)],
      athletes: [],
      athlete_groups: [],
    });
    expect((await importaciones(bd)).d.siguen).toEqual({ estado: "ok", atletas: [], grupos: [] });
  });

  it("una importación EN PIE no calcula nada (`siguen: null`) y no se lee ninguna tabla si no hay deshechas", async () => {
    const bd = new BdFalsa({ tp_importaciones: [fila("viva", "2026-10-10T10:00:00Z")], athletes: [atleta("a", "Ana", "Muestra")] });
    expect((await importaciones(bd)).viva.siguen).toBeNull();
    expect(bd.hechas("select", "athletes")).toHaveLength(0);
    expect(bd.hechas("select", "athlete_groups")).toHaveLength(0);
  });

  it("una sola consulta por tabla para TODAS las deshechas, solo con los ids de las deshechas y sin repetir", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [
        fila("d1", "2026-10-10T10:00:00Z", { ...deshecha, atletas_creados: ["a1", "a2"], grupos_creados: ["g1"] }),
        fila("d2", "2026-10-11T10:00:00Z", { ...deshecha, atletas_creados: ["a2", "a3"], grupos_creados: [] }),
        fila("viva", "2026-10-12T10:00:00Z", { atletas_creados: ["a-viva"], grupos_creados: ["g-viva"] }),
      ],
      athletes: [atleta("a2", "Ana", "Muestra"), atleta("a-viva", "Viva", "Viva")],
      athlete_groups: [],
    });
    const r = await importaciones(bd);
    const deAtletas = bd.hechas("select", "athletes");
    expect(deAtletas).toHaveLength(1);
    expect(deAtletas[0].filtros[0].slice(0, 2)).toEqual(["in", "id"]);
    expect([...(deAtletas[0].filtros[0][2] as string[])].sort()).toEqual(["a1", "a2", "a3"]);
    expect(bd.hechas("select", "athlete_groups")).toHaveLength(1);
    // a2 está en los `atletas_creados` de las dos: sigue en las dos.
    expect(r.d1.siguen).toMatchObject({ atletas: [{ id: "a2" }] });
    expect(r.d2.siguen).toMatchObject({ atletas: [{ id: "a2" }] });
    expect(r.viva.siguen).toBeNull();
  });

  it("pregunta por trozos de 100 ids y los encuentra todos (no se queda en el primer trozo)", async () => {
    const ids = Array.from({ length: 230 }, (_, i) => `a${i}`);
    const bd = new BdFalsa({
      tp_importaciones: [fila("d", "2026-10-10T10:00:00Z", { ...deshecha, atletas_creados: ids, grupos_creados: [] })],
      athletes: ids.map((id) => atleta(id, "N", id)),
    });
    const { d } = await importaciones(bd);
    const consultas = bd.hechas("select", "athletes");
    expect(consultas.map((c) => (c.filtros[0][2] as string[]).length)).toEqual([100, 100, 30]);
    expect(d.siguen && d.siguen.estado === "ok" && d.siguen.atletas).toHaveLength(230);
  });

  it("si falla la lectura de atletas: «no_comprobado» con el motivo, NO «ok» sin nadie; y la importación sin atletas no se entera", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [
        fila("con-atletas", "2026-10-10T10:00:00Z", { ...deshecha, atletas_creados: ["a1"], grupos_creados: ["g1"] }),
        fila("solo-grupos", "2026-10-11T10:00:00Z", { ...deshecha, atletas_creados: [], grupos_creados: ["g1"] }),
      ],
      athlete_groups: [{ id: "g1", name: "Club Norte" }],
    });
    bd.fallar("athletes", "select", { code: "57014", message: "canceling statement due to statement timeout" });
    const r = await importaciones(bd);
    const malo = r["con-atletas"].siguen;
    expect(malo?.estado).toBe("no_comprobado");
    expect(malo?.estado === "no_comprobado" && malo.error.length).toBeGreaterThan(0);
    expect(r["solo-grupos"].siguen).toEqual({ estado: "ok", atletas: [], grupos: [{ id: "g1", nombre: "Club Norte" }] });
  });

  it("si falla la lectura de grupos: «no_comprobado»", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [fila("d", "2026-10-10T10:00:00Z", deshecha)],
      athletes: [atleta("a", "Ana", "Muestra")],
    });
    bd.fallar("athlete_groups", "select", { code: "57014", message: "canceling statement due to statement timeout" });
    expect((await importaciones(bd)).d.siguen?.estado).toBe("no_comprobado");
  });

  it("si falla un trozo a mitad: «no_comprobado», no una lista a medias que parezca completa", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `a${i}`);
    const bd = new BdFalsa({
      tp_importaciones: [fila("d", "2026-10-10T10:00:00Z", { ...deshecha, atletas_creados: ids, grupos_creados: [] })],
      athletes: ids.map((id) => atleta(id, "N", id)),
    });
    bd.fallar("athletes", "select", { code: "57014", message: "statement timeout" }, { despues: 1 });
    expect((await importaciones(bd)).d.siguen?.estado).toBe("no_comprobado");
  });
});

describe("leerImportacionesAnteriores · las sesiones de TrainingPeaks que sigue teniendo guardadas", () => {
  const sesion = (id: string, importacion: string) => ({ id, athlete_id: "a1", importacion_id: importacion, huella: id });

  it("cuenta las de cada importación EN PIE (una deshecha no cuenta: ya no tiene ninguna)", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [
        fila("en-pie", "2026-10-14T10:00:00Z"),
        fila("sin-sesiones", "2026-10-13T10:00:00Z"),
        fila("deshecha", "2026-10-12T10:00:00Z", { deshecha_at: "2026-10-12T12:00:00Z", resumen: { sesionesBorradas: 7 } }),
      ],
      trainingpeaks_activities: [sesion("s1", "en-pie"), sesion("s2", "en-pie"), sesion("s3", "en-pie")],
    });
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado === "ok" && r.importaciones.map((i) => [i.id, i.sesiones])).toEqual([
      ["en-pie", 3],
      ["sin-sesiones", 0],
      ["deshecha", null],
    ]);
    // Lo que borró «Deshacer» sobrevive a recargar en el resumen.
    expect(r.estado === "ok" && r.importaciones[2].resumen?.sesionesBorradas).toBe(7);
  });

  it("si el recuento falla: «no_comprobado», NUNCA un 0 que se lea como «no guardó ninguna»", async () => {
    const bd = new BdFalsa({ tp_importaciones: [fila("en-pie", "2026-10-14T10:00:00Z")], trainingpeaks_activities: [] });
    bd.fallar("trainingpeaks_activities", "select", { code: "57014", message: "statement timeout" });
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado === "ok" && r.importaciones[0].sesiones).toBe("no_comprobado");
  });

  it("una tabla que desaparece es un fallo como cualquier otro: «no_comprobado» y anotado, no «null»", async () => {
    const bd = new BdFalsa({ tp_importaciones: [fila("en-pie", "2026-10-14T10:00:00Z")] });
    bd.ausentes.add("trainingpeaks_activities");
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado === "ok" && r.importaciones[0].sesiones).toBe("no_comprobado");
    expect(console.error).toHaveBeenCalled();
  });
});

describe("leerImportacionesAnteriores · los días planificados que sigue teniendo en el corpus", () => {
  const dia = (id: string, importacion: string) => ({ id, perfil_id: "p1", importacion_id: importacion, huella: `p1|${id}` });

  it("cuenta los de cada importación EN PIE, aparte de las sesiones hechas", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [
        fila("en-pie", "2026-10-14T10:00:00Z"),
        fila("deshecha", "2026-10-12T10:00:00Z", { deshecha_at: "2026-10-12T12:00:00Z", resumen: { planificadasBorradas: 5 } }),
      ],
      trainingpeaks_activities: [],
      corpus_sesiones: [dia("d1", "en-pie"), dia("d2", "en-pie")],
    });
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado === "ok" && r.importaciones.map((i) => [i.id, i.sesiones, i.planificadas])).toEqual([
      ["en-pie", 0, 2],
      ["deshecha", null, null],
    ]);
    expect(r.estado === "ok" && r.importaciones[1].resumen?.planificadasBorradas).toBe(5);
  });

  it("sin el corpus (migración sin aplicar): «no_comprobado» y anotado, no un 0; las sesiones hechas se cuentan igual", async () => {
    const bd = new BdFalsa({ tp_importaciones: [fila("en-pie", "2026-10-14T10:00:00Z")], trainingpeaks_activities: [] });
    bd.ausentes.add("corpus_sesiones");
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    expect(r.estado === "ok" && [r.importaciones[0].sesiones, r.importaciones[0].planificadas]).toEqual([0, "no_comprobado"]);
    expect(console.error).toHaveBeenCalled();
  });
});

describe("leerImportacionesAnteriores · las sesiones con potencia de sus ficheros de entreno (.FIT)", () => {
  const sesion = (id: string, importacion: string) => ({ id, athlete_id: "a1", importacion_id: importacion, huella: id });
  /** Una MMP guardada por la importación `importacion` (su sello), colgada de la sesión `actividad`. */
  const mmp = (actividad: string, importacion: string) => ({ actividad_id: actividad, importacion_id: importacion, mmp: { "5": 400 } });
  const cifras = async (bd: BdFalsa) => {
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    if (r.estado !== "ok") throw new Error(`se esperaba «ok» y salió «${r.estado}»`);
    return Object.fromEntries(r.importaciones.map((i) => [i.id, [i.sesiones, i.planificadas, i.potencias]]));
  };

  it("solo .FIT: 0 sesiones y N con potencia, contadas por SU sello (sus sesiones son de otra importación)", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [fila("csv", "2026-10-13T10:00:00Z"), fila("fit", "2026-10-14T10:00:00Z")],
      trainingpeaks_activities: [sesion("s1", "csv"), sesion("s2", "csv"), sesion("s3", "csv")],
      trainingpeaks_mmp: [mmp("s1", "fit"), mmp("s2", "fit")],
    });
    expect(await cifras(bd)).toEqual({ fit: [0, 0, 2], csv: [3, 0, 0] });
    // Un recuento por importación y por sello, sin traer filas (el corte de 1.000 no lo toca).
    const consultas = bd.hechas("select", "trainingpeaks_mmp");
    expect(consultas.map((c) => c.filtros)).toEqual([[["eq", "importacion_id", "fit"]], [["eq", "importacion_id", "csv"]]]);
  });

  it("mixta: sus sesiones y la potencia que guardó, cada cifra con su recuento", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [fila("mixta", "2026-10-14T10:00:00Z")],
      trainingpeaks_activities: [sesion("s1", "mixta"), sesion("s2", "mixta"), sesion("s3", "mixta")],
      corpus_sesiones: [{ id: "d1", perfil_id: "p1", importacion_id: "mixta", huella: "p1|d1" }],
      trainingpeaks_mmp: [mmp("s1", "mixta"), mmp("s3", "mixta")],
    });
    expect(await cifras(bd)).toEqual({ mixta: [3, 1, 2] });
  });

  it("sin potencia: 0 de verdad (la tabla existe y no tiene ninguna suya), no null ni «no_comprobado»", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [fila("csv", "2026-10-14T10:00:00Z")],
      trainingpeaks_activities: [sesion("s1", "csv")],
      trainingpeaks_mmp: [mmp("s1", "otra")],
    });
    expect(await cifras(bd)).toEqual({ csv: [1, 0, 0] });
  });

  it("si el recuento de la potencia falla: «no_comprobado» y anotado, NUNCA un 0; las otras cifras se cuentan igual", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [fila("fit", "2026-10-14T10:00:00Z")],
      trainingpeaks_activities: [],
      trainingpeaks_mmp: [mmp("s1", "fit")],
    });
    bd.fallar("trainingpeaks_mmp", "select", { code: "57014", message: "canceling statement due to statement timeout" });
    expect(await cifras(bd)).toEqual({ fit: [0, 0, "no_comprobado"] });
    expect(console.error).toHaveBeenCalled();
  });

  it("la tabla de la potencia que falta es una avería (su migración está aplicada): «no_comprobado», no 0", async () => {
    const bd = new BdFalsa({ tp_importaciones: [fila("fit", "2026-10-14T10:00:00Z")], trainingpeaks_activities: [] });
    bd.ausentes.add("trainingpeaks_mmp");
    expect((await cifras(bd)).fit[2]).toBe("no_comprobado");
    expect(console.error).toHaveBeenCalled();
  });

  it("deshecha: ya no se cuenta (null), y lo que quitó «Deshacer» queda en su resumen con la MISMA cifra que se contaba en pie", async () => {
    const bd = new BdFalsa({
      tp_importaciones: [
        fila("csv", "2026-10-13T10:00:00Z", { atletas_creados: [], grupos_creados: [], pertenencias_antes: [] }),
        fila("fit", "2026-10-14T10:00:00Z", { atletas_creados: [], grupos_creados: [], pertenencias_antes: [], resumen: { potencias: 2 } }),
      ],
      trainingpeaks_activities: [sesion("s1", "csv"), sesion("s2", "csv")],
      trainingpeaks_mmp: [mmp("s1", "fit"), mmp("s2", "fit")],
    });
    const enPie = (await cifras(bd)).fit[2];
    expect(enPie).toBe(2);

    expect(await deshacerImportacion(bd.cliente(), COACH, "fit")).toMatchObject({ ok: true, potenciasBorradas: 2, sesionesBorradas: 0 });
    const r = await leerImportacionesAnteriores(bd.cliente(), COACH);
    const fit = r.estado === "ok" ? r.importaciones.find((i) => i.id === "fit") : undefined;
    expect(fit).toMatchObject({ sesiones: null, planificadas: null, potencias: null });
    expect(fit?.resumen).toMatchObject({ potencias: 2, potenciasBorradas: enPie, sesionesBorradas: 0 });
    // La importación de las sesiones sigue en pie con las suyas, ya sin potencia.
    expect(r.estado === "ok" && r.importaciones.find((i) => i.id === "csv")).toMatchObject({ sesiones: 2, potencias: 0 });
  });
});
