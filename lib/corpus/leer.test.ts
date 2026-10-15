/**
 * LA ÚNICA PUERTA DE LECTURA DEL CORPUS y su confidencialidad (§3.6, decisión C):
 * lo propio, identificado; lo de OTROS atletas, solo como precedente anónimo.
 * Estos tests prueban que el dato NO SALE: ningún campo identificador en los
 * precedentes, tampoco dentro del resumen.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { anonimizarResumen, anonimizarTexto, paraAtleta, temporadasPropias } from "./leer";
import { palabrasDelRoster } from "./nombres-del-roster";

// Ids, nombres, emails y grupos INVENTADOS.
const COACH = "c0ac0000-0000-4000-8000-000000000001";
const OTRO_COACH = "c0ac0000-0000-4000-8000-000000000002";
const ANA = "a0000000-0000-4000-8000-0000000000a1";
const BEA = "a0000000-0000-4000-8000-0000000000b2";
const CLEO = "a0000000-0000-4000-8000-0000000000c3";
const AJENO = "a0000000-0000-4000-8000-0000000000d4";
const P_ANA = "b0000000-0000-4000-8000-0000000000a1";
const P_BEA = "b0000000-0000-4000-8000-0000000000b2";
const P_CLEO = "b0000000-0000-4000-8000-0000000000c3";
const P_AJENO = "b0000000-0000-4000-8000-0000000000d4";
const SESION_DE_BEA = "e0000000-0000-4000-8000-000000000001";
const T_BEA = "f0000000-0000-4000-8000-0000000000b2";

const IDENTIFICADORES = [COACH, ANA, BEA, CLEO, P_ANA, P_BEA, P_CLEO, SESION_DE_BEA, T_BEA, "Bea", "Soto", "Peña", "Club Norte", "bea@ejemplo.test"];

const temporada = (o: Record<string, unknown>) => ({
  perfil_entonces: {},
  resumen: null,
  estado: "pendiente",
  modelo: null,
  coste_usd: null,
  error_mensaje: null,
  generado_at: null,
  veredicto: "pendiente",
  veredicto_texto: null,
  veredicto_at: null,
  created_at: "2026-10-14T10:00:00.000Z",
  ...o,
});

/** El resumen de Bea tal como lo dejaría un modelo descuidado: con su nombre, fechas exactas, ids y su email. */
const RESUMEN_DE_BEA = {
  idea: "Bea Soto Peña preparó el 70.3 del 14 de junio con dos bloques de base; escribir a bea@ejemplo.test",
  atleta_id: BEA,
  perfilId: P_BEA,
  grupo: "Club Norte",
  bloques: [
    {
      nombre: "Base 1",
      que: "Volumen de bici en Z2; el lunes 10 de marzo subió a 3 h",
      citas: { semanas: ["2025-03-10", "2025-03-17", "2025-04-07"], sesiones: [SESION_DE_BEA] },
      hecho_el: "2025-03-12T07:00:00Z",
      comienzo: "10/03/2025",
    },
  ],
  nota: `Ver sesión ${SESION_DE_BEA}`,
};

function base(): BdFalsa {
  return new BdFalsa({
    athletes: [
      { id: ANA, coach_id: COACH, first_name: "Ana", last_name: "Muestra", email: "ana@ejemplo.test" },
      { id: BEA, coach_id: COACH, first_name: "Bea", last_name: "Soto Peña", email: "bea@ejemplo.test" },
      { id: CLEO, coach_id: COACH, first_name: "Cleo", last_name: "Vidal", email: null },
      { id: AJENO, coach_id: OTRO_COACH, first_name: "Dani", last_name: "Ruiz", email: null },
    ],
    corpus_perfiles: [
      { id: P_ANA, coach_id: COACH },
      { id: P_BEA, coach_id: COACH },
      { id: P_CLEO, coach_id: COACH },
      { id: P_AJENO, coach_id: OTRO_COACH },
    ],
    corpus_identidad: [
      { perfil_id: P_ANA, athlete_id: ANA },
      { perfil_id: P_BEA, athlete_id: BEA },
      { perfil_id: P_CLEO, athlete_id: CLEO },
      { perfil_id: P_AJENO, athlete_id: AJENO },
    ],
    corpus_temporadas: [
      temporada({
        id: "t-ana-24",
        perfil_id: P_ANA,
        desde: "2024-07-01",
        hasta: "2025-06-30",
        perfil_entonces: { niveles: { natacion: 5 } },
        resumen: { idea: "Ana: base en nado, 2024-09-02" },
        estado: "generado",
        modelo: "gpt-5",
        generado_at: "2026-10-14T11:00:00.000Z",
        veredicto: "corregido",
        veredicto_texto: "El bloque 2 era de fuerza",
        veredicto_at: "2026-10-14T12:00:00.000Z",
      }),
      temporada({ id: "t-ana-25", perfil_id: P_ANA, desde: "2025-07-01", hasta: "2026-06-30" }),
      temporada({
        id: T_BEA,
        perfil_id: P_BEA,
        desde: "2024-07-01",
        hasta: "2025-06-30",
        perfil_entonces: {
          niveles: { natacion: 6, ciclismo: 4 },
          horas_semana: 8,
          distancia_objetivo: "70.3",
          nombre: "Bea Soto",
          email: "bea@ejemplo.test",
          grupo: "Club Norte",
          fecha_nacimiento: "1991-02-03",
        },
        resumen: RESUMEN_DE_BEA,
        estado: "generado",
        modelo: "gpt-5",
        generado_at: "2026-10-14T11:00:00.000Z",
        veredicto: "confirmado",
        veredicto_texto: "Sí, Bea lo hizo así el 2025-03-10",
        veredicto_at: "2026-10-14T12:00:00.000Z",
      }),
      // Sin resumen: no es un precedente.
      temporada({ id: "t-cleo", perfil_id: P_CLEO, desde: "2025-07-01", hasta: "2026-06-30" }),
      // De OTRO entrenador: nunca (aunque la RLS fallara).
      temporada({
        id: "t-ajeno",
        perfil_id: P_AJENO,
        desde: "2023-07-01",
        hasta: "2024-06-30",
        resumen: { idea: "de otro entrenador" },
        estado: "generado",
        modelo: "gpt-5",
        generado_at: "2026-10-14T11:00:00.000Z",
      }),
    ],
  });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("paraAtleta — lo propio, identificado", () => {
  it("sus temporadas con fechas, perfil, resumen y veredicto (con su texto y su fecha)", async () => {
    const r = await paraAtleta(base().cliente(), ANA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.propias.map((t) => [t.temporada, t.desde, t.hasta, t.estado, t.veredicto])).toEqual([
      ["24/25", "2024-07-01", "2025-06-30", "generado", "corregido"],
      ["25/26", "2025-07-01", "2026-06-30", "pendiente", "pendiente"],
    ]);
    expect(r.propias[0]).toMatchObject({
      resumen: { idea: "Ana: base en nado, 2024-09-02" },
      veredictoTexto: "El bloque 2 era de fuerza",
      veredictoAt: "2026-10-14T12:00:00.000Z",
      perfilEntonces: { niveles: { natacion: 5 } },
    });
  });

  it("un atleta sin seudónimo no tiene temporadas propias, pero sí ve los precedentes", async () => {
    const bd = base();
    bd.tablas.corpus_identidad = bd.tablas.corpus_identidad.filter((i) => i.athlete_id !== ANA);
    const r = await paraAtleta(bd.cliente(), ANA);
    expect(r.ok && r.propias).toEqual([]);
    // Ahora la 24/25 de Ana ya no es «suya»: sale anónima, como la de Bea.
    expect(r.ok && r.precedentes).toHaveLength(2);
  });
});

describe("temporadasPropias — lo propio, sin leer nada de otros atletas", () => {
  it("las suyas con su seudónimo, el coste y el error de la última generación", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas[0] = { ...bd.tablas.corpus_temporadas[0]!, coste_usd: "0.081200" };
    const r = await temporadasPropias(bd.cliente(), ANA, COACH);
    expect(r.ok && r.perfilId).toBe(P_ANA);
    expect(r.ok && r.propias.map((t) => [t.temporada, t.costeUsd, t.errorMensaje])).toEqual([
      ["24/25", 0.0812, null],
      ["25/26", null, null],
    ]);
    // Ni el roster ni los perfiles de otros: solo su identidad y SUS temporadas.
    expect(bd.hechas("select", "athletes")).toHaveLength(0);
    expect(bd.hechas("select", "corpus_perfiles")).toHaveLength(0);
  });

  it("sin seudónimo: ninguna, y sin leer temporadas", async () => {
    const bd = base();
    bd.tablas.corpus_identidad = bd.tablas.corpus_identidad.filter((i) => i.athlete_id !== ANA);
    expect(await temporadasPropias(bd.cliente(), ANA)).toEqual({ ok: true, perfilId: null, propias: [] });
    expect(bd.hechas("select", "corpus_temporadas")).toHaveLength(0);
  });
});

describe("paraAtleta — lo de OTROS atletas, solo como precedente anónimo", () => {
  it("solo las temporadas CON RESUMEN de otros atletas del MISMO entrenador", async () => {
    const r = await paraAtleta(base().cliente(), ANA);
    if (!r.ok) throw new Error(r.error);
    // La de Bea (generada); no la de Cleo (sin resumen), ni la de otro entrenador, ni las de Ana.
    expect(r.precedentes).toHaveLength(1);
    expect(JSON.stringify(r.precedentes)).not.toContain("de otro entrenador");
  });

  it("cuatro claves y ninguna más: temporada «24/25», perfil (lista blanca), resumen y veredicto (sin texto ni fecha)", async () => {
    const r = await paraAtleta(base().cliente(), ANA);
    if (!r.ok) throw new Error(r.error);
    const [p] = r.precedentes;
    expect(Object.keys(p).sort()).toEqual(["perfil", "resumen", "temporada", "veredicto"]);
    expect(p.temporada).toBe("24/25");
    expect(p.veredicto).toBe("confirmado");
    expect(p.perfil).toEqual({ niveles: { natacion: 6, ciclismo: 4 }, horas_semana: 8, distancia_objetivo: "70.3" });
  });

  it("NINGÚN identificador sale en un precedente: ni ids, ni nombres, ni email, ni grupo, ni fechas más finas que el mes", async () => {
    const r = await paraAtleta(base().cliente(), ANA);
    if (!r.ok) throw new Error(r.error);
    const todo = JSON.stringify(r.precedentes);
    for (const x of IDENTIFICADORES) expect(todo, x).not.toContain(x);
    expect(todo).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(todo).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/);
    expect(todo).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(todo).not.toMatch(/"(id|desde|hasta|perfil_id|athlete_id|generado_at|veredicto_at|veredicto_texto|modelo|coste_usd)"/);
  });

  it("dentro del resumen: fechas al mes (y una sola vez), citas de sesiones fuera, nombres y email tapados, la estructura se queda", async () => {
    const r = await paraAtleta(base().cliente(), ANA);
    if (!r.ok) throw new Error(r.error);
    expect(r.precedentes[0].resumen).toEqual({
      idea: "[atleta] preparó el 70.3 del junio con dos bloques de base; escribir a [email]",
      bloques: [
        {
          nombre: "Base 1",
          que: "Volumen de bici en Z2; el lunes marzo subió a 3 h",
          citas: { semanas: ["2025-03", "2025-04"], sesiones: [] },
          hecho_el: "2025-03",
          comienzo: "03/2025",
        },
      ],
      nota: "Ver sesión ",
    });
  });

  it("si el atleta no es del entrenador o no existe: error, no un corpus vacío", async () => {
    const bd = base();
    bd.tablas.athletes = bd.tablas.athletes.filter((a) => a.id !== ANA);
    const r = await paraAtleta(bd.cliente(), ANA);
    expect(r.ok).toBe(false);
  });

  it("sin el corpus (migración sin aplicar) o con un fallo de lectura: error dicho y anotado, nunca «no tiene corpus»", async () => {
    for (const tabla of ["corpus_identidad", "corpus_perfiles", "corpus_temporadas"]) {
      const bd = base();
      bd.ausentes.add(tabla);
      const r = await paraAtleta(bd.cliente(), ANA);
      expect(r.ok, tabla).toBe(false);
      if (!r.ok) expect(r.error).not.toMatch(/migraci/i);
    }
    expect(console.error).toHaveBeenCalled();
    const bd = base();
    bd.fallar("athletes", "select", { code: "XX000", message: "boom" }, { despues: 1 }); // el roster para anonimizar
    expect((await paraAtleta(bd.cliente(), ANA)).ok).toBe(false);
  });

  it("PAGINA: con más de 1.000 temporadas en el corpus no se pierde ninguna", async () => {
    const bd = base();
    for (let i = 0; i < 1100; i++) {
      bd.tablas.corpus_perfiles.push({ id: `p-${String(i).padStart(4, "0")}`, coach_id: COACH });
      bd.tablas.corpus_temporadas.push(
        temporada({
          id: `t-${String(i).padStart(4, "0")}`,
          perfil_id: `p-${String(i).padStart(4, "0")}`,
          desde: "2024-07-01",
          hasta: "2025-06-30",
          resumen: { idea: `n${i}` },
          estado: "generado",
          modelo: "m",
          generado_at: "2026-10-14T11:00:00.000Z",
        }),
      );
    }
    const r = await paraAtleta(bd.cliente(), ANA);
    expect(r.ok && r.precedentes).toHaveLength(1101);
  });
});

describe("anonimizarTexto", () => {
  const nombres = palabrasDelRoster([
    { nombre: "María José", apellidos: "Núñez del Río" },
    { nombre: "Luis", apellidos: "García-Vela" },
  ]);

  it("los nombres del roster con la MISMA regla que el prompt (nombres-del-roster.test.ts), junto a fechas y emails", () => {
    expect(anonimizarTexto("Con maria jose NUÑEZ y luis garcia-vela el 2025-03-10 (luis@ejemplo.test)", nombres)).toBe(
      "Con [atleta] y [atleta] el 2025-03 ([email])",
    );
    // Palabra entera: «luisa» o «riojano» no son «luis» ni «rio»; «del» no es un nombre.
    expect(anonimizarTexto("luisa, riojano, bloque del mes", nombres)).toBe("luisa, riojano, bloque del mes");
  });

  it("las fechas al mes, en sus formas", () => {
    const n = new Set<string>();
    expect(anonimizarTexto("2025-03-10", n)).toBe("2025-03");
    expect(anonimizarTexto("2025-03-10T07:00:00+02:00 y 2025-03-11 07:00", n)).toBe("2025-03 y 2025-03");
    expect(anonimizarTexto("el 10/03/2025 y el 9-4-25", n)).toBe("el 03/2025 y el 4/25");
    expect(anonimizarTexto("el 3 de marzo, el 14 jun. y el 2 sept", n)).toBe("el marzo, el jun y el sept");
    expect(anonimizarTexto("el sábado 12 y el miércoles día 3", n)).toBe("el sábado y el miércoles");
  });

  it("lo que no es una fecha se queda: «1/2 maratón», «3x(6x200)», «2025-03»", () => {
    const n = new Set<string>();
    for (const t of ["1/2 maratón", "3x(6x200 r=20\")", "2025-03", "semana 3 de 4", "6 marchas"]) expect(anonimizarTexto(t, n)).toBe(t);
  });

  it("emails y UUID fuera", () => {
    expect(anonimizarTexto("escribe a ana.m+tri@ejemplo.test ya", new Set())).toBe("escribe a [email] ya");
    expect(anonimizarTexto(`id ${SESION_DE_BEA}.`, new Set())).toBe("id .");
  });
});

describe("anonimizarResumen", () => {
  it("quita las claves de identificador en cualquier nivel y lo que era solo un id", () => {
    expect(
      anonimizarResumen(
        { id: "x", sesion_id: "y", athleteId: "z", atleta: "Ana", perfil: { n: 1 }, email: "a@b.c", grupo_nombre: "G", lista: [SESION_DE_BEA, "ok"], n: 3, v: true, x: null },
        new Set(),
      ),
    ).toEqual({ lista: ["ok"], n: 3, v: true, x: null });
  });

  it("sin resumen: null", () => {
    expect(anonimizarResumen(null, new Set())).toBeNull();
    expect(anonimizarResumen(SESION_DE_BEA, new Set())).toBeNull();
  });
});

describe("quién NO puede recibir precedentes (§3.6.3)", () => {
  it("ningún fichero del borrador de mensajes al atleta (lib/ai/messages/) importa la puerta del corpus", () => {
    const dir = path.resolve(__dirname, "../ai/messages");
    const ficheros = fs.readdirSync(dir).filter((f) => /\.tsx?$/.test(f));
    expect(ficheros.length).toBeGreaterThan(0);
    for (const f of ficheros) {
      const texto = fs.readFileSync(path.join(dir, f), "utf8");
      expect(texto, f).not.toMatch(/corpus\/leer|from\s+["'][^"']*corpus["']|paraAtleta|precedente/i);
    }
  });
});
