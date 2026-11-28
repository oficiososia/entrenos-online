import { describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import ENTORNO from "./entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "./entorno-del-informe";
import { claseDe } from "./estrategia-avituallamientos";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import {
  enlaceDeCorreo,
  enlaceDeWhatsapp,
  estructuraAprobadaDe,
  guiaDeLaCarrera,
  marcaDelEntrenador,
  perfilDeLaRuta,
  type EstructuraDeLaGuia,
  type ExpedienteDeLaGuia,
  type LectorDeHorario,
  type OpcionesDeLaGuia,
  type VersionDeLaGuia,
} from "./guia-carrera";
import { entradaDelCatalogoDeFila, type ClimaDelInforme, type EntradaDelCatalogo } from "./modelo";
import { prepararPorReglas, usaPrevision } from "./motor/preparar";
import { diasEnTexto } from "./motor/redaccion";

/*
 * LA GUÍA PINTA LA ESTRUCTURA DEL MOTOR (MOTOR-UNICO.md §2.5, D7): aquí la
 * estructura la hace el motor POR REGLAS con los datos de muestra (Sevilla
 * 2027: catálogo y logística reales, lugares inventados), como la haría
 * Competiciones, y el expediente es simulado (sin base). Las plantillas, los
 * rasgos y los marcadores se prueban en `motor/redaccion.test.ts`.
 */

function sevilla(): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
}
const lugares = (): LugarDelEntorno[] => (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);

const HOY = "2026-11-28";
const estructura = (o: { hoy?: string; prevision?: ClimaDelInforme | null; entorno?: LugarDelEntorno[] } = {}): EstructuraDeLaGuia =>
  prepararPorReglas({ carrera: sevilla(), alcance: "generico", respuestas: {}, adulto: null, prevision: o.prevision ?? null, entorno: o.entorno ?? lugares(), hoy: o.hoy ?? HOY });

/** Un lector de horarios de mentira: abre los sábados y cierra los domingos. */
const lector: LectorDeHorario = (_t, fecha) =>
  new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0
    ? { estado: "cerrado", franjas: [], salvoFestivo: false }
    : { estado: "abierto", franjas: ["09:00–21:30"], salvoFestivo: false };

const OPCIONES: OpcionesDeLaGuia = {
  hoy: HOY,
  ruta: null,
  abiertoEn: lector,
  entrenador: { nombre: "Club de Prueba", whatsapp: "+34 600 000 000", correo: "hola@ejemplo.es" },
};

describe("guiaDeLaCarrera: pinta la estructura genérica del motor (Sevilla 2027)", () => {
  const s = estructura();
  const g = guiaDeLaCarrera(s, OPCIONES);

  it("la portada sale de la foto de la carrera; «faltan» cuenta desde el día en que se pinta", () => {
    expect(g.carrera.nombre).toBe("Zurich Maratón de Sevilla");
    expect(g.carrera.distancia_texto).toBe("42,195 km");
    expect(g.portada.map((d) => d.icono)).toEqual(["distancia", "reloj", "avituallamiento", "corredores"]);
    expect(g.dias_que_faltan).toBe(85);
    expect(guiaDeLaCarrera(s, { ...OPCIONES, hoy: "2027-02-14" }).dias_que_faltan).toBe(7);
  });

  it("sin cifras personales: ni hidratos, ni bandas, ni cafeína en el día D", () => {
    expect(s.cifras.hidratos_g_h).toBeNull();
    expect(s.cifras.plan).toBeNull();
    expect(g.dia_d?.filas.some((f) => f.clave === "cafeina")).toBe(false);
    expect(g.dia_d?.filas.map((f) => f.clave)).toContain("salida");
    expect(JSON.stringify({ textos: g.textos, comer: g.comer_y_beber, dia: g.dia_d })).not.toMatch(/g\/h|g\/kg|mg\b|banda/);
  });

  it("los textos son los de las secciones, con las cifras ya puestas y sin frases prohibidas", () => {
    const prueba = s.secciones.find((x) => x.clave === "prueba")!.texto;
    expect(prueba.startsWith(g.textos.carrera.entradilla)).toBe(true);
    expect(g.textos.carrera.parrafos.length).toBeGreaterThan(0);
    expect(g.textos.frases).toHaveLength(3);
    expect(JSON.stringify(g.textos)).not.toMatch(/\{\{|\}\}/);
    for (const t of [g.textos.portada.titular, g.textos.carrera.entradilla, ...g.textos.carrera.parrafos, g.textos.tiempo, g.textos.cierre]) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false })).toEqual([]);
    }
  });

  it("el tiempo: lo típico a más de 7 días (D8); la previsión, solo si la estructura la trae, «a N días» de cuando se consultó", () => {
    expect(usaPrevision("2027-02-21", HOY)).toBe(false);
    expect(g.tiempo.origen).not.toBe("prevision");
    const clima: ClimaDelInforme = { origen: "prevision", aire_max_c: 19, aire_min_c: 9, agua_c: null, humedad_pct: 60, viento_kmh: 10, wbgt_c: 15, consultado_at: "2027-02-16T07:00:00Z", fuente: null };
    const conPrevision = guiaDeLaCarrera(estructura({ hoy: "2027-02-16", prevision: clima }), { ...OPCIONES, hoy: "2027-02-18" });
    expect(conPrevision.tiempo.origen).toBe("prevision");
    expect(conPrevision.tiempo.dias_hasta).toBe(5);
    expect(conPrevision.dias_que_faltan).toBe(3);
  });

  it("avituallamientos por km, con lo que da cada uno y dónde hay geles", () => {
    const puestos = g.avituallamientos[0]!.puestos;
    expect(puestos[0]!.km).toBe(5);
    expect(puestos.find((p) => p.km === 20)!.clases).toEqual(expect.arrayContaining(["agua", "gel", "solido"]));
    expect(g.comer_y_beber.geles_km).toContain(20);
  });

  it("comer y beber: la ventana del desayuno sale del día D (R4: una hora, no una cantidad)", () => {
    expect(g.comer_y_beber.desayuno).toEqual({ desde: "05:30", hasta: "06:30" });
    expect(g.comer_y_beber.corta).toBe(false);
  });

  it("alrededores del entorno GUARDADO en la versión, numerados, con apertura del día antes y del día D", () => {
    expect(g.alrededores?.supermercados[0]).toMatchObject({ dia_antes: "09:00–21:30", dia_d: "cerrado" });
    expect(g.mapa[0]!.clase).toBe("salida");
    expect(g.mapa.filter((p) => p.n !== null).map((p) => p.n)).toEqual(g.mapa.filter((p) => p.n !== null).map((_, i) => i + 1));
    expect(guiaDeLaCarrera(s, { ...OPCIONES, abiertoEn: null }).alrededores?.supermercados[0]!.dia_d).toBe("sin horario en OSM");
    expect(guiaDeLaCarrera(estructura({ entorno: [] }), OPCIONES).alrededores).toBeNull();
  });

  it("la marca es del pintado: dos marcas, la misma estructura", () => {
    const otra = guiaDeLaCarrera(s, { ...OPCIONES, entrenador: { nombre: "Otro Club", whatsapp: null, correo: null } });
    expect(otra.textos).toEqual(g.textos);
    expect(otra.contacto).toMatchObject({ entrenador: "Otro Club", whatsapp_url: null, correo_url: null });
    expect(g.contacto.whatsapp_url).toMatch(/^https:\/\/wa\.me\/34600000000\?text=/);
    expect(g.contacto.correo_url).toMatch(/^mailto:hola@ejemplo\.es\?subject=/);
  });

  it("sin ocultas ni nota: todas las hojas con su número, sin huecos", () => {
    expect(g.ocultas).toEqual([]);
    expect(g.nota).toBeNull();
    expect(Object.values(g.numeros)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe("guiaDeLaCarrera: lo que cambió el entrenador (enmiendas ya aplicadas en el `final`)", () => {
  const base = estructura();
  const editada: EstructuraDeLaGuia = {
    ...base,
    secciones: [
      { clave: "nota", titulo: "Nota de tu entrenador", texto: "Nos vemos en la salida.", fuentes: [], origen: "entrenador", visible: true },
      ...base.secciones.map((x) =>
        x.clave === "logistica" || x.clave === "material" ? { ...x, visible: false } : x.clave === "prueba" ? { ...x, texto: "Una entradilla del entrenador.\n\nSu párrafo.", origen: "entrenador" as const } : x,
      ),
    ],
  };
  const g = guiaDeLaCarrera(editada, OPCIONES);

  it("su texto manda, partido en las piezas de la hoja", () => {
    expect(g.textos.carrera).toEqual({ entradilla: "Una entradilla del entrenador.", parrafos: ["Su párrafo."] });
  });

  it("la nota sale; lo oculto no (la logística se va; el material deja la normativa y su hoja)", () => {
    expect(g.nota).toBe("Nos vemos en la salida.");
    expect(g.ocultas).toEqual(["logistica", "material"]);
    expect(g.textos.logistica).toBe("");
    expect(g.numeros.logistica).toBe(0);
    expect(g.numeros.dia_d).toBe(6);
    expect(g.numeros.material).toBe(7);
    expect(g.normativa.length).toBeGreaterThan(0);
  });

  it("una nota oculta no sale", () => {
    const sinNota = guiaDeLaCarrera({ ...editada, secciones: editada.secciones.map((x) => (x.clave === "nota" ? { ...x, visible: false } : x)) }, OPCIONES);
    expect(sinNota.nota).toBeNull();
  });

  it("si la foto trae las notas y el sello, la ficha los usa", () => {
    const foto = { ...base.entradas.carrera!, notas: ["Salida: 08:30 (oleada 1)"], sello: "World Athletics Elite Label (2026)" };
    const con = guiaDeLaCarrera({ ...base, entradas: { ...base.entradas, carrera: foto } }, OPCIONES);
    expect(con.carrera.nota_salida).toBe("08:30 (oleada 1)");
    expect(con.carrera.sello).toBe("World Athletics Elite Label (2026)");
    expect(g.carrera.nota_salida).toBeNull();
  });
});

describe("estructuraAprobadaDe: qué se pinta de un expediente simulado (D7: solo lo aprobado)", () => {
  const s = estructura();
  const final = { ...s, entradas_ia: {}, cambios: null } as unknown as Record<string, unknown>;
  const conTitular = (t: string) => ({ ...final, secciones: s.secciones.map((x) => (x.clave === "portada" ? { ...x, texto: t } : x)) });
  const guia: ExpedienteDeLaGuia = { tipo: "guia", estado: "pendiente", version: 0, entradas: null, cifras: null, secciones: null };
  const v = (n: number, estado: string, f: Record<string, unknown> | null): VersionDeLaGuia => ({ n, estado, final: f });

  it("la última aprobada (sin entregar) manda sobre la entregada; un borrador nunca", () => {
    const r = estructuraAprobadaDe({ ...guia, estado: "listo" }, [v(1, "entregada", conTitular("Vieja")), v(2, "aprobada", conTitular("Nueva")), v(3, "borrador", null)]);
    expect(r).toMatchObject({ ok: true, n: 2, de: "version", entregada: false });
    if (r.ok) expect(guiaDeLaCarrera(r.estructura, OPCIONES).textos.portada.titular).toBe("Nueva");
  });

  it("solo la entregada: esa", () => {
    expect(estructuraAprobadaDe({ ...guia, estado: "listo" }, [v(1, "entregada", final), v(2, "descartada", null)])).toMatchObject({ ok: true, n: 1, entregada: true });
  });

  it("sin versiones con `final` pero entregada en la fila: la fila", () => {
    const fila: ExpedienteDeLaGuia = { tipo: "guia", estado: "listo", version: 4, entradas: s.entradas, cifras: s.cifras, secciones: s.secciones };
    expect(estructuraAprobadaDe(fila, [])).toMatchObject({ ok: true, n: 4, de: "fila", entregada: true });
  });

  it("nada aprobado, un informe personal o un final que no es genérico: no se pinta", () => {
    expect(estructuraAprobadaDe(guia, [v(1, "borrador", null), v(2, "en_revision", null)])).toEqual({ ok: false, motivo: "sin_aprobar" });
    expect(estructuraAprobadaDe({ ...guia, tipo: "personal" }, [v(1, "aprobada", final)])).toEqual({ ok: false, motivo: "no_es_guia" });
    const personal = { ...final, entradas: { ...s.entradas, alcance: "personal" } };
    expect(estructuraAprobadaDe(guia, [v(1, "aprobada", personal)])).toEqual({ ok: false, motivo: "no_es_generica" });
    expect(estructuraAprobadaDe(guia, [v(1, "aprobada", { entradas: {} })])).toEqual({ ok: false, motivo: "sin_aprobar" });
  });
});

describe("marcaDelEntrenador", () => {
  const args = { nombre: "Club de los argumentos", whatsapp: " +34600000000 ", correo: "" };
  it("el nombre de su perfil si lo tiene; si no, el de los argumentos; el contacto, de los argumentos", () => {
    expect(marcaDelEntrenador({ display_name: "Borja" }, args)).toEqual({ nombre: "Borja", whatsapp: "+34600000000", correo: null });
    expect(marcaDelEntrenador({ display_name: "  " }, args).nombre).toBe("Club de los argumentos");
    expect(marcaDelEntrenador(null, { nombre: null, whatsapp: null, correo: null })).toEqual({ nombre: null, whatsapp: null, correo: null });
  });
});

describe("piezas", () => {
  it("claseDe", () => {
    expect(["agua", "isotónica", "geles con cafeína", "plátano", "orejones", "esponjas"].map(claseDe)).toEqual(["agua", "isotonica", "gel", "solido", "solido", "otro"]);
  });

  it("diasEnTexto", () => {
    expect(diasEnTexto(["2027-02-20", "2027-02-19"])).toBe("19 y 20 de febrero");
    expect(diasEnTexto(["2027-02-28", "2027-03-01"])).toBe("28 de febrero y 1 de marzo");
    expect(diasEnTexto([])).toBeNull();
  });

  it("enlaces: números y correos mal escritos no dan botón", () => {
    expect(enlaceDeWhatsapp("123", "X")).toBeNull();
    expect(enlaceDeCorreo("no-es-correo", "X")).toBeNull();
  });

  it("perfil del GPX con el método de Mis rutas", () => {
    const ruta = Array.from({ length: 400 }, (_, i) => ({ lat: 37 + i * 0.0001, lon: -6, ele: 10 + 20 * Math.sin(i / 40) }));
    const { perfil, linea } = perfilDeLaRuta(ruta);
    expect(perfil!.distancia_km).toBeGreaterThan(4);
    expect(perfil!.subida_m).toBeGreaterThan(20);
    expect(linea!.length).toBeGreaterThan(10);
    expect(perfilDeLaRuta(null)).toEqual({ perfil: null, linea: null });
  });
});
