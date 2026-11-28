import { describe, expect, it } from "vitest";

import { buscarFrasesProhibidas, validarTextoDeIa } from "./frases-prohibidas";
import {
  aplicarTextos,
  EJEMPLO_DE_TEXTOS,
  frasesDeLaGuia,
  huella,
  leerTextosDeFichero,
  textosDeLaIa,
  textosPorPlantilla,
  TODAS_LAS_PLANTILLAS,
  type RasgosDeLaCarrera,
  type RedactorDeLaGuia,
} from "./guia-textos";

const RASGOS: RasgosDeLaCarrera = {
  disciplina: "maraton",
  ciudad: true,
  llano: true,
  mar: false,
  calor: false,
  frio: false,
  vueltas: null,
  multitud: true,
  madrugada: false,
  noche: false,
  oleadas: false,
  geles: true,
  prevision: false,
};

/** Todos los marcadores que puede dar una guía, con un texto de muestra. */
const TODOS: Record<string, string> = {
  carrera: "Maratón de Prueba",
  fecha: "21 de febrero de 2027",
  dia_semana: "domingo",
  sede: "Sevilla",
  distancia: "42,195 km",
  hora_salida: "08:30",
  corredores: "unos 20.000",
  avituallamientos: "16",
  primer_puesto: "el km 5",
  puestos_con_geles: "km 20, 25",
  corte: "6 h desde la salida",
  lugar_salida: "Avenida de María Luisa",
  lugar_meta: "Paseo de las Delicias",
  amanecer: "08:05",
  puesta: "19:10",
  dorsal_lugar: "FIBES",
  dorsal_dias: "19 y 20 de febrero",
  vueltas: "2",
  aire: "entre 8 y 19 °C",
  agua: "17 °C",
  dias_que_faltan: "85",
  entrenador: "Club de Prueba",
};

const CTX = { hayCarga: false, hayPrevision: false };

describe("plantillas", () => {
  it("todas pasan el validador del informe con todos los marcadores (sin cifras ni frases prohibidas)", () => {
    for (const t of TODAS_LAS_PLANTILLAS) {
      expect(validarTextoDeIa(t, TODOS, CTX), t).toEqual([]);
      expect(validarTextoDeIa(t, TODOS, { hayCarga: false, hayPrevision: true }), t).toEqual([]);
    }
  });

  it("solo usan marcadores que existen", () => {
    for (const t of TODAS_LAS_PLANTILLAS) for (const m of t.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)) expect(TODOS, t).toHaveProperty(m[1]!);
  });

  it("con los marcadores justos de una carrera, ninguna plantilla elegida deja un marcador sin dato", () => {
    const pocos = { carrera: "X", fecha: "1 de marzo de 2027" };
    const t = textosPorPlantilla({ ...RASGOS, ciudad: false, llano: false, multitud: false, geles: false }, pocos, "x");
    const todo = JSON.stringify(t);
    for (const m of todo.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)) expect(pocos).toHaveProperty(m[1]!);
  });

  it("es estable para la misma clave y cambia entre claves", () => {
    expect(textosPorPlantilla(RASGOS, TODOS, "maraton-sevilla")).toEqual(textosPorPlantilla(RASGOS, TODOS, "maraton-sevilla"));
    const distintas = new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => JSON.stringify(textosPorPlantilla(RASGOS, TODOS, k))));
    expect(distintas.size).toBeGreaterThan(1);
    expect(huella("abc")).toBe(huella("abc"));
  });

  it("elige por rasgos: triatlón con mar no habla de una maratón", () => {
    const t = textosPorPlantilla({ ...RASGOS, disciplina: "triatlon", mar: true, ciudad: false, llano: false, multitud: false }, TODOS, "im-x");
    expect(t.portada.titular).toMatch(/Mar|deportes/);
  });

  it("tres frases motivadoras propias, sin repetir, primero las de sus rasgos", () => {
    const f = frasesDeLaGuia(RASGOS, "maraton-sevilla");
    expect(f).toHaveLength(3);
    expect(new Set(f).size).toBe(3);
    for (const x of f) expect(buscarFrasesProhibidas(x, CTX)).toEqual([]);
  });
});

describe("aplicarTextos (--textos y la IA)", () => {
  const base = textosPorPlantilla(RASGOS, TODOS, "maraton-sevilla");

  it("pone encima lo válido y deja la plantilla en lo vacío", () => {
    const r = aplicarTextos(base, { portada: { titular: "Sevilla te espera" }, tiempo: "" }, TODOS, CTX);
    expect(r.textos.portada.titular).toBe("Sevilla te espera");
    expect(r.textos.tiempo).toBe(base.tiempo);
    expect(r.aplicados).toEqual(["portada.titular"]);
    expect(r.rechazos).toEqual([]);
  });

  it("rechaza las cifras sueltas, los números en letras con unidad, los marcadores inventados y las dosis", () => {
    const r = aplicarTextos(
      base,
      {
        portada: { titular: "Salida a las 8:30" },
        tiempo: "Saldrás con dos horas de margen.",
        recorrido: "El {{desnivel}} es mínimo.",
        dia_d: "Toma cafeína y un gel cada media hora con sales.",
      },
      TODOS,
      CTX,
    );
    const porCampo = Object.fromEntries(r.rechazos.map((x) => [x.campo, x.claves]));
    expect(porCampo["portada.titular"]).toContain("cifra_suelta");
    expect(porCampo.tiempo).toContain("numero_en_letras");
    expect(porCampo.recorrido).toContain("marcador_desconocido");
    expect(porCampo.dia_d).toBeDefined();
    expect(r.textos.portada.titular).toBe(base.portada.titular);
  });

  it("acepta las cifras por marcador", () => {
    const r = aplicarTextos(base, { dia_d: "Se sale a las {{hora_salida}}: cuenta hacia atrás desde ahí." }, TODOS, CTX);
    expect(r.rechazos).toEqual([]);
    expect(r.textos.dia_d).toContain("{{hora_salida}}");
  });

  it("los párrafos van juntos: uno malo deja los de la plantilla", () => {
    const r = aplicarTextos(base, { carrera: { parrafos: ["Bien escrito.", "Con 3 cifras."] } }, TODOS, CTX);
    expect(r.textos.carrera.parrafos).toEqual(base.carrera.parrafos);
    expect(r.rechazos[0]!.campo).toBe("carrera.parrafos[1]");
  });

  it("sin previsión no dice que hará calor", () => {
    const r = aplicarTextos(base, { tiempo: "Hará calor en {{sede}}." }, TODOS, CTX);
    expect(r.rechazos[0]!.claves).toContain("calor_sin_prevision");
  });

  it("rechaza lo demasiado largo", () => {
    const r = aplicarTextos(base, { portada: { titular: "Muy largo ".repeat(20) } }, TODOS, CTX);
    expect(r.rechazos[0]!.claves).toContain("demasiado_largo");
  });
});

describe("leerTextosDeFichero", () => {
  it("acepta el ejemplo vacío y comprueba que es de esta carrera", () => {
    expect(leerTextosDeFichero(EJEMPLO_DE_TEXTOS, { clave: "maraton-valencia", edicion: 2026 }).ok).toBe(true);
    expect(leerTextosDeFichero({ clave: "maraton-sevilla" }, { clave: "maraton-valencia", edicion: 2026 })).toMatchObject({ ok: false });
    expect(leerTextosDeFichero({ edicion: 2027 }, { clave: "maraton-valencia", edicion: 2026 })).toMatchObject({ ok: false });
    expect(leerTextosDeFichero({ tiempo: 3 }, { clave: "maraton-valencia", edicion: 2026 })).toMatchObject({ ok: false });
  });
});

describe("textosDeLaIa (modelo simulado, sin llamadas reales)", () => {
  const base = textosPorPlantilla(RASGOS, TODOS, "maraton-sevilla");

  it("pone lo que pasa y deja la plantilla en lo que no; la IA solo ve datos públicos y marcadores", async () => {
    let visto = "";
    const simulado: RedactorDeLaGuia = async (p) => {
      visto = p.sistema + p.prompt;
      return {
        textos: { portada: { titular: "Sevilla, a tu ritmo" }, tiempo: "Harás la carrera con 18 grados.", frases: ["Cada esquina empuja."] },
        uso: { modelo: "simulado", entrada: 10, salida: 5 },
      };
    };
    const r = await textosDeLaIa(simulado, { nombre: "Maratón de Prueba" }, RASGOS, TODOS, base, CTX);
    expect(r.conIa).toBe(true);
    expect(r.textos.portada.titular).toBe("Sevilla, a tu ritmo");
    expect(r.textos.tiempo).toBe(base.tiempo);
    expect(r.textos.frases[0]).toBe("Cada esquina empuja.");
    expect(r.rechazos.map((x) => x.campo)).toEqual(["tiempo"]);
    expect(visto).toContain("{{hora_salida}}");
    expect(visto).not.toMatch(/correo|telefono|@/);
  });

  it("sin redactor, o si falla o devuelve basura, la plantilla entera", async () => {
    expect((await textosDeLaIa(null, {}, RASGOS, TODOS, base, CTX)).textos).toEqual(base);
    const falla: RedactorDeLaGuia = async () => {
      throw new Error("red");
    };
    expect((await textosDeLaIa(falla, {}, RASGOS, TODOS, base, CTX)).conIa).toBe(false);
    const basura: RedactorDeLaGuia = async () => ({ textos: { portada: 7 }, uso: null });
    expect((await textosDeLaIa(basura, {}, RASGOS, TODOS, base, CTX)).textos).toEqual(base);
  });
});
