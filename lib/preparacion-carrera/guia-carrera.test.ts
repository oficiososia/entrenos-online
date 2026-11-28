import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { catalogoDesdeJson } from "./catalogo-desde-json";
import type { LugarDelEntorno } from "./entorno-del-informe";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import {
  claseDe,
  diasEnTexto,
  enlaceDeCorreo,
  enlaceDeWhatsapp,
  entradaDesdeFila,
  guiaDeLaCarrera,
  perfilDeLaRuta,
  usarPrevision,
  type LectorDeHorario,
  type OpcionesDeLaGuia,
} from "./guia-carrera";
import { CONSULTA_ANTES, DESCARGO_CORTO, PAUTAS_DE_COMER_Y_BEBER, PRUEBA_CORTA, SENALES_DE_ALARMA } from "./guia-textos";
import type { ClimaDelInforme, EntradaDelCatalogo } from "./modelo";

const DATOS = join(process.cwd(), "docs/specs/preparar-carrera/datos");

function delFichero(fichero: string, edicion: number, clave: string): EntradaDelCatalogo {
  const leido = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, fichero), "utf8")), edicion, fichero);
  const fila = leido.filas.find((f) => f.clave === clave);
  if (!fila) throw new Error(`${clave} no está en ${fichero}`);
  return entradaDesdeFila(fila, { lat: 37.3826, lon: -5.9963 });
}

const sevilla = () => {
  const e = delFichero("medias-maratones-espana-2027.json", 2027, "maraton-sevilla");
  e.logistica = { ...e.logistica, salida: { lugar: e.logistica?.salida?.lugar ?? null, lat: 37.3772, lon: -5.9869 } };
  return e;
};

const lugar = (tipo: LugarDelEntorno["tipo"], nombre: string, distancia_m: number, horario?: string): LugarDelEntorno => ({
  tipo,
  nombre,
  lat: 37.38,
  lon: -5.99,
  distancia_m,
  subtipo: null,
  referencia: "salida",
  osm: "node/1",
  datos: horario ? { horario } : {},
});

/** Un lector de horarios de mentira: abre los sábados y cierra los domingos. */
const lector: LectorDeHorario = (_t, fecha) =>
  new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0
    ? { estado: "cerrado", franjas: [], salvoFestivo: false }
    : { estado: "abierto", franjas: ["09:00–21:30"], salvoFestivo: false };

const OPCIONES: OpcionesDeLaGuia = {
  hoy: "2026-11-28",
  prevision: null,
  entorno: [lugar("hotel", "Hotel Uno", 300), lugar("supermercado", "Súper", 450, "Mo-Sa 09:00-21:30"), lugar("farmacia", "Farmacia", 200)],
  ruta: null,
  abiertoEn: lector,
  entrenador: { nombre: "Club de Prueba", whatsapp: "+34 600 000 000", correo: "hola@ejemplo.es" },
};

describe("guiaDeLaCarrera (Sevilla 2027, datos reales del fichero)", () => {
  const g = guiaDeLaCarrera(sevilla(), OPCIONES);

  it("los datos de la portada salen del catálogo", () => {
    expect(g.carrera.nombre).toBe("Zurich Maratón de Sevilla");
    expect(g.carrera.distancia_texto).toBe("42,195 km");
    expect(g.portada.map((d) => d.icono)).toEqual(["distancia", "reloj", "avituallamiento", "corredores"]);
    expect(g.dias_que_faltan).toBe(85);
  });

  it("sin cifras personales: ni hidratos, ni bandas, ni cafeína en el día D", () => {
    expect(g.dia_d?.filas.some((f) => f.clave === "cafeina")).toBe(false);
    expect(g.dia_d?.filas.map((f) => f.clave)).toContain("salida");
    const todo = JSON.stringify({ textos: g.textos, comer: g.comer_y_beber, dia: g.dia_d });
    expect(todo).not.toMatch(/g\/h|g\/kg|mg\b|banda/);
  });

  it("el tiempo es lo típico (la carrera queda a más de 16 días) y lo dice", () => {
    expect(usarPrevision("2027-02-21", "2026-11-28")).toBe(false);
    expect(g.tiempo.origen === "prevision").toBe(false);
    expect(g.rasgos.prevision).toBe(false);
  });

  it("una previsión para una carrera lejana no se usa", () => {
    const clima: ClimaDelInforme = { origen: "prevision", aire_max_c: 30, aire_min_c: 20, agua_c: null, humedad_pct: 50, viento_kmh: 10, wbgt_c: 24, consultado_at: null, fuente: null };
    expect(guiaDeLaCarrera(sevilla(), { ...OPCIONES, prevision: clima }).tiempo.origen).not.toBe("prevision");
  });

  it("avituallamientos por km, con lo que da cada uno y dónde hay geles", () => {
    const puestos = g.avituallamientos[0]!.puestos;
    expect(puestos[0]!.km).toBe(5);
    expect(puestos.find((p) => p.km === 20)!.clases).toEqual(expect.arrayContaining(["agua", "gel", "solido"]));
    expect(g.comer_y_beber.geles_km).toContain(20);
    expect(g.marcadores.puestos_con_geles).toMatch(/^km 20/);
  });

  it("comer y beber: la ventana del desayuno sale del día D (R4: una hora, no una cantidad)", () => {
    expect(g.comer_y_beber.desayuno).toEqual({ desde: "05:30", hasta: "06:30" });
    expect(g.comer_y_beber.corta).toBe(false);
  });

  it("alrededores numerados, con apertura del día antes (sábado) y del día D (domingo)", () => {
    expect(g.alrededores?.supermercados[0]).toMatchObject({ dia_antes: "09:00–21:30", dia_d: "cerrado" });
    expect(g.mapa.map((p) => p.clase)).toEqual(["salida", "hotel", "supermercado", "farmacia"]);
    expect(g.mapa.filter((p) => p.n !== null).map((p) => p.n)).toEqual([1, 2, 3]);
  });

  it("sin lector de horarios, «sin horario en OSM» (nunca una suposición)", () => {
    const sin = guiaDeLaCarrera(sevilla(), { ...OPCIONES, abiertoEn: null });
    expect(sin.alrededores?.supermercados[0]!.dia_d).toBe("sin horario en OSM");
  });

  it("los textos no tienen marcadores sin poner ni frases prohibidas", () => {
    const todo = JSON.stringify(g.textos);
    expect(todo).not.toMatch(/\{\{|\}\}/);
    for (const t of [g.textos.portada.titular, g.textos.carrera.entradilla, ...g.textos.carrera.parrafos, g.textos.tiempo, g.textos.cierre]) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false })).toEqual([]);
    }
    expect(g.textos.cierre).toContain("Club de Prueba");
  });

  it("los --textos mandan sobre la plantilla, y lo que no pasa se dice", () => {
    const con = guiaDeLaCarrera(sevilla(), { ...OPCIONES, textos: [{ portada: { titular: "Sevilla, a tu paso" }, tiempo: "Con 20 grados." }] });
    expect(con.textos.portada.titular).toBe("Sevilla, a tu paso");
    expect(con.rechazos.map((r) => r.campo)).toEqual(["tiempo"]);
  });

  it("el botón de contacto lleva un mensaje ya escrito, sin datos de nadie", () => {
    expect(g.contacto.whatsapp_url).toMatch(/^https:\/\/wa\.me\/34600000000\?text=/);
    expect(g.contacto.correo_url).toMatch(/^mailto:hola@ejemplo\.es\?subject=/);
  });
});

describe("Valencia 2026 (el fichero del piloto)", () => {
  it("hora de salida de la oleada 1, oleadas como rasgo, llano por la nota «circuito plano»", () => {
    const e = delFichero("valencia-2026.json", 2026, "maraton-valencia");
    const g = guiaDeLaCarrera(e, { ...OPCIONES, entorno: [] });
    expect(g.carrera.hora_salida).toBe("08:15");
    expect(g.rasgos.oleadas).toBe(true);
    expect(g.rasgos.llano).toBe(true);
    expect(g.marcadores.dorsal_dias).toBe("3, 4 y 5 de diciembre");
    expect(g.alrededores).toBeNull();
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

  it("las pautas generales de comer y beber pasan el validador y no llevan ninguna cifra", () => {
    for (const t of [...PAUTAS_DE_COMER_Y_BEBER, SENALES_DE_ALARMA, PRUEBA_CORTA, DESCARGO_CORTO, CONSULTA_ANTES]) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false }), t).toEqual([]);
      expect(t, t).not.toMatch(/\d/);
    }
  });
});
