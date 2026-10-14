import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aplicarImportacion } from "./aplicar-core";
import { BdFalsa } from "./bd-falsa";
import { CONSENTIMIENTO_VERSION } from "./consentimiento";
import { deshacerImportacion, TABLAS_DEL_ATLETA, TABLAS_QUE_CUELGAN } from "./deshacer-core";
import { MENSAJE_FALTA_LA_MIGRACION } from "./importaciones";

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
      { athlete_id: "viejo-1", group_id: "g-elite", ciclo_propio: false, objetivos_propios: false, dias_horas_propios: false },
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
    expect(r).toEqual({ ok: true, importacionId, atletasBorrados: 4, gruposBorrados: 1, conservados: [] });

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

  it("SIN la migración de tp_importaciones: error explícito «falta aplicar la migración …», no «no hay importaciones»", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("tp_importaciones");
    const r = await deshacerImportacion(bd.cliente(), COACH, "lo-que-sea");
    expect(r).toEqual({ ok: false, error: MENSAJE_FALTA_LA_MIGRACION });
  });

  it("restaura las pertenencias de un atleta que la importación MOVIÓ de grupo", async () => {
    const bd = baseDeDatos();
    // Una importación (de cuando mover existentes era posible): Elena estaba en Élite y la pasó a Club Norte.
    bd.tablas.athlete_groups.push({ id: "g-norte", coach_id: COACH, name: "Club Norte", created_at: "x", updated_at: "x" });
    bd.tablas.athlete_group_members = [
      { athlete_id: "viejo-1", group_id: "g-norte", ciclo_propio: false, objetivos_propios: false, dias_horas_propios: false },
    ];
    bd.tablas.tp_importaciones.push({
      id: "imp-x",
      coach_id: COACH,
      atletas_creados: [],
      grupos_creados: ["g-norte"],
      pertenencias_antes: [
        { athlete_id: "viejo-1", group_id: "g-elite", ciclo_propio: true, objetivos_propios: false, dias_horas_propios: false },
      ],
      deshecha_at: null,
    });
    const r = await deshacerImportacion(bd.cliente(), COACH, "imp-x");
    expect(r).toMatchObject({ ok: true, atletasBorrados: 0, gruposBorrados: 1 });
    // Vuelve a Élite, con su excepción de antes.
    expect(bd.filas("athlete_group_members")).toEqual([
      { athlete_id: "viejo-1", group_id: "g-elite", ciclo_propio: true, objetivos_propios: false, dias_horas_propios: false },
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
    ["strava_activities", "actividades de Strava"],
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
    bd.filas("athletes").find((a) => a.id === id("Marta"))!.coach_notes = "Viene de una lesión de rodilla";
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

  it("una tabla que aún no existe (migración sin aplicar) no cuenta como fallo", async () => {
    const bd = baseDeDatos();
    const { importacionId } = await aplicada(bd);
    bd.ausentes.add("group_slot_overrides");
    bd.ausentes.add("trainingpeaks_activities");
    const r = await deshacerImportacion(bd.cliente(), COACH, importacionId);
    expect(r).toMatchObject({ ok: true, atletasBorrados: 4, conservados: [] });
  });

  it("encuentra el trabajo de un atleta aunque otro tenga más de 1.000 filas delante (PostgREST corta en 1.000)", async () => {
    const bd = baseDeDatos();
    const { importacionId, id } = await aplicada(bd);
    const muchas = Array.from({ length: 1500 }, (_, i) => ({ athlete_id: id("Lucía"), id: i }));
    bd.tablas.strava_activities = [...muchas, { athlete_id: id("Pablo"), id: 9999 }];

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
