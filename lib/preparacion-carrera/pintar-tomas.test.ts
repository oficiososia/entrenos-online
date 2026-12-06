import { describe, expect, it } from "vitest";

import type { EntornoDelInforme, LugarDelEntorno } from "./entorno-del-informe";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { prepararPorReglas } from "./motor/preparar";
import { CATALOGO_DE_MUESTRA, carreraConGeles, ID_BEBIDA, ID_GEL, ID_NARANJA_CARRERA, ID_SIN_VERIFICAR, RESPUESTAS_CON_TOMAS } from "./motor/tomas-de-muestra";
import {
  avisosDeNoLlega,
  cabeceraDeLasTomas,
  fechaDeLasCifras,
  filasDeLaCarrera,
  filasDeLasTomas,
  fmtMinutos,
  hayTomasQuePintar,
  loQueLleva,
  nombreDelProducto,
  supermercadosParaComprar,
  tambienLleva,
  TEXTOS_DE_LAS_TOMAS,
  avisosDeLaCafeina,
  cifrasFrenteALasTuyas,
  nombraMarcas,
  textoDeLasCifras,
  textoDeLoQueLleva,
  textoDeNoLlega,
} from "./pintar-tomas";
import type { RespuestasDelFormulario } from "./modelo";
import type { ProductoDeLaCarrera, ProductoDelPlan } from "./productos";

function tomasDe(respuestas: RespuestasDelFormulario = RESPUESTAS_CON_TOMAS, ref: (x: ProductoDeLaCarrera) => ProductoDeLaCarrera = (x) => x) {
  const carrera = carreraConGeles();
  const av = carrera.avituallamientos!;
  const conRef = { ...carrera, avituallamientos: { ...av, productos_ref: (av.productos_ref ?? []).map(ref) } };
  return prepararPorReglas({ carrera: conRef, alcance: "personal", respuestas, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA }).cifras.plan!.tomas;
}

describe("las filas de las tomas (lo que pintan el A4 y el denso)", () => {
  const t = tomasDe();

  it("una fila por toma, con km, hora de carrera en h:mm, producto con su marca, hidratos y cafeína solo si lleva", () => {
    const filas = filasDeLasTomas(t);
    // La primera, la toma de antes de la salida (6-dic): km 0, «−0:10», con agua que lleve.
    expect(filas.length).toBe(t.tramos[0]!.tomas.length + 1);
    expect(filas[0]).toMatchObject({ tramo: "carrera", km: "0", hora: "−0:10", que: "Tu gel · Maurten · Gel 100", hidratos: "25 g", cafeina: null, donde: "tuyo", agua: "Antes de la salida, con agua que lleves." });
    expect(filas.some((f) => f.cafeina === "100 mg")).toBe(true);
    expect(filas.slice(1).every((f) => /^\d+:\d{2}(–\d+:\d{2})?$/.test(f.hora))).toBe(true);
  });

  it("la cabecera: la banda y lo que sale con lo que lleva", () => {
    expect(cabeceraDeLasTomas(t)[0]).toMatch(/^tu banda, \d+–\d+ gramos de hidratos por hora · con lo que llevas ≈ \d+ g\/h$/);
  });

  it("llevas: las tomas propias más la reserva (TM.reserva_unidades = 1)", () => {
    const l = loQueLleva(t);
    expect(l.every((x) => x.reserva === 1)).toBe(true);
    expect(textoDeLoQueLleva(l[0]!)).toMatch(/^\d+ × Maurten · Gel 100 \(1 de reserva\)$/);
  });

  it("lo que da la carrera, para la PERSONA: el texto literal de la organización, sin la marca probable ni sus cifras; el motivo, que no es lo suyo", () => {
    const c = filasDeLaCarrera(t);
    expect(c[0]).toEqual({
      km: "16,2 · 25,8 · 34",
      dice: "«gel de naranja sin cafeína»",
      cuenta: false,
      porque: "No cuenta en tu plan: no lo has probado en tus entrenos → sigue con el tuyo",
      info: null,
    });
    expect(c[1]!.dice).toBe("«gel cítrico con cafeína»");
    expect(c[1]!.porque).toBe("No cuenta en tu plan: no lo has probado en tus entrenos → sigue con el tuyo");
    expect(c.every((x) => !/mitad|Da \d/.test(x.porque))).toBe(true);
  });

  it("para el ENTRENADOR, la marca probable y sus cifras (solo él la ve)", () => {
    const c = filasDeLaCarrera(t, "entrenador");
    expect(c[0]!.dice).toBe("«gel de naranja sin cafeína»; probablemente es Enervit · Liquid Gel Orange (naranja)");
    expect(c[0]!.info).toBe("Da 30 g; el tuyo, 25 g");
    expect(c[1]!.dice).toContain("(25 mg de cafeína)");
    expect(c[0]!.porque).toBe(filasDeLaCarrera(t)[0]!.porque);
  });

  it("con cafeína y sin haberla probado (o sin quererla), lo dice también", () => {
    const sinProbar = filasDeLaCarrera(tomasDe({ ...RESPUESTAS_CON_TOMAS, cafeina_probada: "no" }));
    expect(sinProbar[1]!.porque).toBe("No cuenta en tu plan: no lo has probado en tus entrenos y lleva cafeína, que no has probado → sigue con el tuyo");
    expect(sinProbar[0]!.porque).toBe("No cuenta en tu plan: no lo has probado en tus entrenos → sigue con el tuyo");
    const noQuiere = filasDeLaCarrera(tomasDe({ ...RESPUESTAS_CON_TOMAS, cafeina_quiere: "no" }));
    expect(noQuiere[1]!.porque).toBe("No cuenta en tu plan: no lo has probado en tus entrenos y lleva cafeína, que no quieres tomar → sigue con el tuyo");
  });

  it("su producto: con la organización confirmándolo, «Es el que usas: cuenta como toma» y con su marca; si no lo confirma, no cuenta y lo dice", () => {
    const probable = filasDeLaCarrera(tomasDe({ ...RESPUESTAS_CON_TOMAS, productos: [{ ref: ID_NARANJA_CARRERA }] }));
    expect(probable[0]).toMatchObject({ cuenta: false, dice: "«gel de naranja sin cafeína»", porque: "No cuenta en tu plan: la organización no confirma qué producto es → sigue con el tuyo" });
    const confirmado = tomasDe({ ...RESPUESTAS_CON_TOMAS, productos: [{ ref: ID_NARANJA_CARRERA }] }, (x) => (x.da === "geles" ? { ...x, certeza: "confirmado" } : x));
    expect(filasDeLaCarrera(confirmado)[0]).toMatchObject({ cuenta: true, dice: "«gel de naranja sin cafeína» · Enervit · Liquid Gel Orange (naranja)", porque: "Es el que usas: cuenta como toma" });
    expect(filasDeLasTomas(confirmado).some((f) => f.donde === "puesto")).toBe(true);
  });

  it("nunca «te sirve», «no te sirve» ni «probablemente» en lo de la persona", () => {
    for (const r of [RESPUESTAS_CON_TOMAS, { ...RESPUESTAS_CON_TOMAS, cafeina_probada: "no" as const }, { ...RESPUESTAS_CON_TOMAS, productos: [{ ref: ID_NARANJA_CARRERA }] }]) {
      const texto = JSON.stringify(filasDeLaCarrera(tomasDe(r)));
      expect(texto).not.toMatch(/te sirve|probablemente/i);
    }
  });

  it("los avisos de la cafeína: el café del desayuno siempre; el calor y la tarde, cuando tocan; sin cafeína, nada", () => {
    expect(avisosDeLaCafeina({ aplica: true, tope_mg: 200, calor: false, hora_salida: "08:15" })).toEqual(["Los 200 mg son de todo el día de la carrera: el café o la bebida con cafeína del desayuno cuentan dentro."]);
    const todos = avisosDeLaCafeina({ aplica: true, tope_mg: 200, calor: true, hora_salida: "18:30" });
    expect(todos).toContain("Con calor, su seguridad no está estudiada: confírmalo con tu entrenador.");
    expect(todos).toContain("Con la salida por la tarde o por la noche, la cafeína puede quitarte el sueño.");
    expect(avisosDeLaCafeina({ aplica: false, tope_mg: 200, calor: true, hora_salida: "18:30" })).toEqual([]);
  });

  it("el pie de las marcas, solo si se nombra alguna", () => {
    expect(nombraMarcas(t)).toBe(true);
    const libre = tomasDe({ ...RESPUESTAS_CON_TOMAS, productos: [{ libre: { tipo: "gel", nombre: null, hidratos_g: 25, cafeina_mg: 0, sodio_mg: null } }] });
    expect(nombraMarcas(libre)).toBe(false);
  });

  it("las cifras como información", () => {
    const g = (n: number) => ({ hidratos_g: n, verificado: true }) as ProductoDelPlan;
    expect(cifrasFrenteALasTuyas(g(20), g(25))).toBe("Da 20 g; el tuyo, 25 g");
    expect(cifrasFrenteALasTuyas(g(30), null)).toBe("Da 30 g");
    expect(cifrasFrenteALasTuyas(null, g(25))).toBe("Sin cifras confirmadas");
    expect(cifrasFrenteALasTuyas({ ...g(30), verificado: false }, g(25))).toBe("Sin cifras confirmadas");
  });

  it("la fecha de las cifras: la ficha más antigua usada; solo con lo escrito por la persona, sin fecha", () => {
    expect(fechaDeLasCifras(t)).toBe("2026-11-29");
    expect(textoDeLasCifras("29 de noviembre de 2026")).toBe("Las cifras de cada producto son las de su envase o su fabricante a 29 de noviembre de 2026. Comprueba la etiqueta del tuyo y sus ingredientes.");
    expect(textoDeLasCifras(null)).not.toContain(" a ");
  });

  it("lo que no entra: la bebida (bebe según la sed) y el sin verificar (escribe las cifras de tu paquete)", () => {
    const fuera = tambienLleva(tomasDe({ ...RESPUESTAS_CON_TOMAS, productos: [{ ref: ID_GEL }, { ref: ID_BEBIDA }, { ref: ID_SIN_VERIFICAR }] }));
    expect(fuera).toEqual([
      `PowerBar · Isoactive (33 g en 500 ml) (29 g por botella). ${TEXTOS_DE_LAS_TOMAS.bebida}`,
      `HSN · EvoEnergy Gel sin cafeína. ${TEXTOS_DE_LAS_TOMAS.sin_verificar}`,
    ]);
  });

  it("no_llega: la frase con las dos cifras", () => {
    expect(textoDeNoLlega(22, { min: 30, max: 60 })).toBe("Con lo que llevas no llegas a tu banda: ≈22 g/h de 30–60. Háblalo con tu entrenador.");
    expect(avisosDeNoLlega({ tramos: [{ ...t.tramos[0]!, conseguido_g_h: 10 }] })).toHaveLength(1);
    expect(avisosDeNoLlega(t)).toEqual([]);
  });

  it("los nombres: el del catálogo con la marca; lo escrito, su nombre o «tu gel (escrito por ti)»", () => {
    expect(nombreDelProducto(t.productos[0]!)).toBe("Maurten · Gel 100");
    expect(nombreDelProducto({ ...t.productos[0]!, origen: "libre", marca: null, nombre: null })).toBe("tu gel (escrito por ti)");
    expect(fmtMinutos(125)).toBe("2:05");
  });

  it("con la variante (marca → producto → sabor): «marca · producto · sabor», y el dibujo de cada toma en el color de su sabor", () => {
    const cola = { ...t.productos[0]!, marca: "Crown", nombre: "Energy Gel (cola)", producto: "Energy Gel", sabor: "cola", color: null };
    expect(nombreDelProducto(cola)).toBe("Crown · Energy Gel · cola");
    const filas = filasDeLasTomas({ ...t, productos: [cola, ...t.productos.slice(1)] });
    expect(filas[0]!.que).toBe("Tu gel · Crown · Energy Gel · cola");
    expect(filas[0]!.dibujo).toEqual({ tipo: "gel", color: "#5b3a29" });
    // Lo escrito de su envase: el dibujo neutro.
    expect(filasDeLasTomas({ ...t, productos: [{ ...t.productos[0]!, origen: "libre" }, ...t.productos.slice(1)] })[0]!.dibujo).toEqual({ tipo: "gel", color: "#9aa3ad" });
  });

  it("la prosa no las escribe: el validador sigue rechazando las marcas en un texto, y estas filas son del código", () => {
    expect(buscarFrasesProhibidas("Tómate un Maurten en el km 20.", { hayCarga: false, hayPrevision: false }).map((r) => r.clave)).toContain("marca_comercial");
  });

  it("¿hay algo que pintar? sin tomas ni nada de la carrera, no", () => {
    expect(hayTomasQuePintar(t)).toBe(true);
    expect(hayTomasQuePintar(null)).toBe(false);
    expect(hayTomasQuePintar({ ...t, estado: "nada", tramos: [], carrera: [], tambien_llevas: [] })).toBe(false);
  });
});

describe("para comprar lo que te falta: los supermercados del entorno", () => {
  const lugar = (nombre: string, distancia_m: number, horario?: string): LugarDelEntorno => ({
    tipo: "supermercado",
    nombre,
    lat: 39.4,
    lon: -0.3,
    distancia_m,
    subtipo: null,
    referencia: "salida",
    osm: "node/1",
    datos: horario ? { horario } : {},
  });
  // La carrera es el domingo 6-dic-2026: la víspera, sábado.
  const entorno: EntornoDelInforme = {
    fecha: "2026-12-06",
    referencia: "salida",
    lugares: [
      lugar("Cerrado el sábado", 100, "Mo-Fr 09:00-21:00"),
      lugar("Sin horario", 150),
      lugar("Abre el sábado", 400, "Mo-Sa 09:00-21:30"),
      lugar("Lejos y abierto", 2500, "Mo-Su 08:00-22:00"),
      { ...lugar("Hotel", 50), tipo: "hotel" },
    ],
  };

  it("los que abren la víspera primero, luego los de horario desconocido; nunca los cerrados; hasta 3", () => {
    const s = supermercadosParaComprar(entorno, "2026-12-06");
    expect(s.map((x) => x.nombre)).toEqual(["Abre el sábado", "Lejos y abierto", "Sin horario"]);
    expect(s[0]).toMatchObject({ vispera: "09:00–21:30", dia_d: "cerrado" });
    expect(s[2]).toMatchObject({ vispera: "sin horario en OSM" });
  });

  it("sin entorno, nada", () => {
    expect(supermercadosParaComprar(null, "2026-12-06")).toEqual([]);
  });
});
