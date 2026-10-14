import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "./bd-falsa";
import { aplicarImportacion, type EntradaAplicar } from "./aplicar-core";
import { CONSENTIMIENTO_VERSION } from "./consentimiento";
import { MENSAJE_FALTA_LA_MIGRACION } from "./importaciones";

// Nombres y emails INVENTADOS.
const COACH = "coach-1";

const LISTA = [
  "Nombre;Apellidos;Email;Grupo",
  "Lucía;Garrido;lucia@ejemplo.test;Élite",
  "Mario;Ortiz;mario@ejemplo.test;Club Norte",
  "Marta;Zubiri;;Club Norte",
  "Pablo;Soto;pablo@ejemplo.test;",
].join("\n");

const entrada = (texto = LISTA, extra: Partial<EntradaAplicar> = {}): EntradaAplicar => ({
  texto,
  consentimiento: { declarado: true, version: CONSENTIMIENTO_VERSION },
  ...extra,
});

/** Un entrenador con un grupo («Élite») y una ficha existente. */
function baseDeDatos(): BdFalsa {
  return new BdFalsa({
    athletes: [
      { id: "viejo-1", coach_id: COACH, first_name: "Elena", last_name: "Vidal", email: "elena@ejemplo.test" },
    ],
    athlete_groups: [{ id: "g-elite", coach_id: COACH, name: "Élite" }],
    tp_importaciones: [],
  });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("aplicarImportacion — el camino feliz", () => {
  it("crea los atletas y los grupos que faltan, mete a cada uno en el suyo y lo apunta TODO en la importación", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada());
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    // 4 atletas nuevos además de la ficha que ya había.
    const atletas = bd.filas("athletes");
    expect(atletas).toHaveLength(5);
    const porNombre = (n: string) => atletas.find((a) => a.first_name === n)!;
    expect(porNombre("Lucía")).toMatchObject({ coach_id: COACH, last_name: "Garrido", email: "lucia@ejemplo.test" });
    expect(porNombre("Marta").email).toBeNull();

    // Un grupo nuevo («Club Norte», una sola vez aunque dos líneas lo pidan); «Élite» ya existía.
    const grupos = bd.filas("athlete_groups");
    expect(grupos.map((g) => g.name)).toEqual(["Élite", "Club Norte"]);
    const norte = grupos.find((g) => g.name === "Club Norte")!;

    // Pertenencias: Lucía a Élite; Mario y Marta a Club Norte; Pablo, sin grupo.
    const miembros = bd.filas("athlete_group_members").map((m) => [m.athlete_id, m.group_id]);
    expect(miembros).toEqual(
      expect.arrayContaining([
        [porNombre("Lucía").id, "g-elite"],
        [porNombre("Mario").id, norte.id],
        [porNombre("Marta").id, norte.id],
      ]),
    );
    expect(miembros).toHaveLength(3);

    // La importación: consentimiento declarado, versión, y todo lo creado.
    const [imp] = bd.filas("tp_importaciones");
    expect(imp).toMatchObject({
      coach_id: COACH,
      consentimiento_version: CONSENTIMIENTO_VERSION,
      deshecha_at: null,
    });
    expect(typeof imp.consentimiento_declarado_at).toBe("string");
    expect(new Set(imp.atletas_creados as string[])).toEqual(
      new Set(["Lucía", "Mario", "Marta", "Pablo"].map((n) => String(porNombre(n).id))),
    );
    expect(imp.grupos_creados).toEqual([norte.id]);
    expect(r.importacionId).toBe(imp.id);
    expect(r.atletas.map((a) => a.nombre)).toEqual(["Lucía Garrido", "Mario Ortiz", "Marta Zubiri", "Pablo Soto"]);
    expect(r.gruposCreados).toEqual([{ id: norte.id, nombre: "Club Norte" }]);
  });

  it("aplicar NO guarda ninguna sesión de TrainingPeaks (eso es de sesiones-core, por trozos): solo atletas, grupos, pertenencias y el sello", async () => {
    const bd = baseDeDatos();
    await aplicarImportacion(bd.cliente(), COACH, entrada());
    const escritas = new Set(bd.consultas.filter((c) => c.op !== "select").map((c) => c.tabla));
    expect([...escritas].sort()).toEqual(["athlete_groups", "athlete_group_members", "athletes", "tp_importaciones"].sort());
  });

  it("las cifras de la pasada en seco se guardan en la importación", async () => {
    const bd = baseDeDatos();
    await aplicarImportacion(bd.cliente(), COACH, entrada(LISTA, { resumen: { atletas: 4, sesiones: 0 } }));
    expect(bd.filas("tp_importaciones")[0].resumen).toEqual({ atletas: 4, sesiones: 0 });
  });

  it("las líneas que ya existían no se tocan (ni se crean ni se mueven de grupo) y se devuelven", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(
      bd.cliente(),
      COACH,
      entrada("Elena;Vidal;elena@ejemplo.test;Club Norte\nMario;Ortiz;mario@ejemplo.test"),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.yaExistian.map((l) => l.nombre)).toEqual(["Elena"]);
    expect(bd.filas("athletes")).toHaveLength(2);
    // Elena no entró en «Club Norte» (que ni siquiera se creó: ninguna línea NUEVA lo pide).
    expect(bd.filas("athlete_groups").map((g) => g.name)).toEqual(["Élite"]);
    expect(bd.filas("athlete_group_members")).toEqual([]);
  });

  it("el grupo por defecto va a las líneas sin grupo, y un grupo nuevo desmarcado deja al atleta sin grupo", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(
      bd.cliente(),
      COACH,
      entrada("Ana;Pérez\nBea;Soto;;Club Norte\nCarla;Gil;;Otro", {
        grupoPorDefecto: "Élite",
        gruposQueNoSeCrean: ["otro"],
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // «Club Norte» sí nace; «Otro», desmarcado, no.
    expect(bd.filas("athlete_groups").map((g) => g.name)).toEqual(["Élite", "Club Norte"]);
    expect(Object.fromEntries(r.atletas.map((a) => [a.nombre, a.grupo]))).toEqual({
      "Ana Pérez": "Élite",
      "Bea Soto": "Club Norte",
      "Carla Gil": null,
    });
    expect(bd.filas("athlete_group_members")).toHaveLength(2);
  });

  it("reintentar la misma lista no duplica a nadie", async () => {
    const bd = baseDeDatos();
    await aplicarImportacion(bd.cliente(), COACH, entrada());
    const segunda = await aplicarImportacion(bd.cliente(), COACH, entrada());
    expect(segunda.ok).toBe(false);
    if (segunda.ok) return;
    expect(segunda.error).toContain("ya están en tu lista");
    expect(bd.filas("athletes")).toHaveLength(5);
    expect(bd.filas("tp_importaciones")).toHaveLength(1);
  });

  it("el servidor vuelve a leer el roster: un atleta creado en otra pestaña antes de aplicar no se duplica", async () => {
    const bd = baseDeDatos();
    // La pantalla vio «Lucía» como nueva; entretanto otra pestaña la creó.
    bd.tablas.athletes.push({
      id: "otra-pestana",
      coach_id: COACH,
      first_name: "Lucia",
      last_name: "GARRIDO",
      email: null,
    });
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.yaExistian.map((l) => l.nombre)).toEqual(["Lucía"]);
    expect(bd.filas("athletes").filter((a) => String(a.first_name).toLowerCase().startsWith("luc"))).toHaveLength(1);
  });
});

describe("aplicarImportacion — lo que la para antes de escribir nada", () => {
  const sinEscribir = (bd: BdFalsa) => expect(bd.consultas.filter((c) => c.op !== "select")).toEqual([]);

  it("sin la casilla del consentimiento", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(bd.cliente(), COACH, { ...entrada(), consentimiento: { declarado: false, version: CONSENTIMIENTO_VERSION } });
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.error).toContain("consentimiento");
    sinEscribir(bd);
  });

  it("con la versión del texto de otro día: el que se le enseñó no es el que se guardaría", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(bd.cliente(), COACH, { ...entrada(), consentimiento: { declarado: true, version: "2020-01-01" } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("ha cambiado");
    sinEscribir(bd);
  });

  it("con líneas en error no se crea NADA y se devuelven las líneas", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(
      bd.cliente(),
      COACH,
      entrada("Lucía;Garrido;lucia@ejemplo.test\nMario;Ortiz;correo-roto\nPablo;Soto;ELENA@ejemplo.test"),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("2 líneas con error");
    expect(r.lineasConError?.map((l) => l.motivo)).toEqual(["email_invalido", "email_usado_por_otra_ficha"]);
    sinEscribir(bd);
  });

  it("lista vacía y lista de gente que ya está: errores claros", async () => {
    const bd = baseDeDatos();
    const vacia = await aplicarImportacion(bd.cliente(), COACH, entrada("\n\n"));
    expect(vacia.ok).toBe(false);
    const todos = await aplicarImportacion(bd.cliente(), COACH, entrada("Elena;Vidal"));
    expect(todos.ok).toBe(false);
    if (!todos.ok) expect(todos.error).toContain("ya están en tu lista");
    sinEscribir(bd);
  });

  it("SIN la migración de tp_importaciones: error explícito «falta aplicar la migración …» y ningún atleta creado", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("tp_importaciones");
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe(MENSAJE_FALTA_LA_MIGRACION);
    expect(r.error).toContain("20261014130100_importaciones_tp.sql");
    expect(bd.filas("athletes")).toHaveLength(1);
    expect(bd.filas("athlete_groups")).toHaveLength(1);
  });
});

describe("aplicarImportacion — cuando algo falla a medias", () => {
  it("si falla un atleta: para, dice cuál, y lo ya creado queda apuntado para poder deshacerlo", async () => {
    const bd = baseDeDatos();
    // El 3.er alta falla (Marta): Lucía y Mario ya entraron.
    bd.fallar("athletes", "insert", { code: "XX000", message: "boom" }, { despues: 2, veces: 1 });
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("Línea 4"); // Marta Zubiri: la 4.ª línea del texto (la 1.ª es la cabecera)
    expect(r.error).toContain("Marta Zubiri");
    expect(r.error).toContain("deshacerla");
    expect(r.atletas.map((a) => a.nombre)).toEqual(["Lucía Garrido", "Mario Ortiz"]);
    // Sellados en la importación, y el grupo nuevo también.
    const [imp] = bd.filas("tp_importaciones");
    expect((imp.atletas_creados as string[]).length).toBe(2);
    expect((imp.grupos_creados as string[]).length).toBe(1);
    expect(r.importacionId).toBe(imp.id);
    // Y nadie más: Marta y Pablo no existen.
    expect(bd.filas("athletes")).toHaveLength(3);
  });

  it("si falla el alta de un grupo: para antes de crear atletas", async () => {
    const bd = baseDeDatos();
    bd.fallar("athlete_groups", "insert", { code: "XX000", message: "boom" });
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("Club Norte");
    expect(bd.filas("athletes")).toHaveLength(1);
  });

  it("si falla meter a los atletas en su grupo: lo creado queda apuntado", async () => {
    const bd = baseDeDatos();
    bd.fallar("athlete_group_members", "upsert", { code: "XX000", message: "boom" });
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("grupo");
    expect(r.atletas).toHaveLength(4);
    expect((bd.filas("tp_importaciones")[0].atletas_creados as string[]).length).toBe(4);
  });

  it("si no se puede apuntar el atleta recién creado en la importación, se para: no se sigue sin sello", async () => {
    const bd = baseDeDatos();
    bd.fallar("tp_importaciones", "update", { code: "XX000", message: "boom" });
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada());
    expect(r.ok).toBe(false);
    // El primer grupo nuevo ya no se puede sellar: ni un solo atleta se llega a crear.
    expect(bd.filas("athletes")).toHaveLength(1);
  });
});

describe("aplicarImportacion — una importación SIN atletas nuevos (las sesiones son de atletas que ya existen)", () => {
  it("con ficheros asignados se apunta igualmente: solo el sello, sin crear ni mover nada", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada("Elena;Vidal", { conFicheros: true, resumen: { hechas: 12 } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletas).toEqual([]);
    expect(r.gruposCreados).toEqual([]);
    expect(r.yaExistian.map((l) => l.nombre)).toEqual(["Elena"]);
    expect(bd.filas("athletes")).toHaveLength(1);
    expect(bd.filas("athlete_group_members")).toEqual([]);
    const [imp] = bd.filas("tp_importaciones");
    expect(imp).toMatchObject({ id: r.importacionId, coach_id: COACH, atletas_creados: [], grupos_creados: [], resumen: { hechas: 12 } });
    expect(typeof imp.consentimiento_declarado_at).toBe("string");
    // Lo único que se escribe es el sello.
    expect([...new Set(bd.consultas.filter((c) => c.op !== "select").map((c) => c.tabla))]).toEqual(["tp_importaciones"]);
  });

  it("con el cuadro de texto vacío y ficheros también vale (todos los atletas son del roster)", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada("", { conFicheros: true }));
    expect(r.ok).toBe(true);
    expect(bd.filas("tp_importaciones")).toHaveLength(1);
  });

  it("sin ficheros sigue igual: nada que crear es un error y no escribe", async () => {
    const bd = baseDeDatos();
    const sin = await aplicarImportacion(bd.cliente(), COACH, entrada("Elena;Vidal"));
    expect(sin.ok).toBe(false);
    const vacia = await aplicarImportacion(bd.cliente(), COACH, entrada("", { conFicheros: false }));
    expect(vacia.ok).toBe(false);
    expect(bd.consultas.filter((c) => c.op !== "select")).toEqual([]);
  });

  it("con ficheros pero con una línea en error: sigue sin resolverse a medias", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada("Mario;Ortiz;correo-roto", { conFicheros: true }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("1 línea con error");
    expect(bd.consultas.filter((c) => c.op !== "select")).toEqual([]);
  });

  it("con ficheros y atletas nuevos hace las dos cosas: crea y apunta", async () => {
    const bd = baseDeDatos();
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada("Mario;Ortiz;mario@ejemplo.test", { conFicheros: true }));
    expect(r.ok && r.atletas.map((a) => a.nombre)).toEqual(["Mario Ortiz"]);
  });

  it("sin la migración de tp_importaciones tampoco apunta una importación sin atletas", async () => {
    const bd = baseDeDatos();
    bd.ausentes.add("tp_importaciones");
    const r = await aplicarImportacion(bd.cliente(), COACH, entrada("Elena;Vidal", { conFicheros: true }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe(MENSAJE_FALTA_LA_MIGRACION);
  });
});
