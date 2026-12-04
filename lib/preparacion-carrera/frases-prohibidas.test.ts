import { describe, expect, it } from "vitest";

import { buscarFrasesProhibidas, ponerMarcadores, validarTextoDeIa } from "./frases-prohibidas";

const CTX = { hayCarga: true, hayPrevision: false };
const claves = (t: string, ctx = CTX) => buscarFrasesProhibidas(t, ctx).map((r) => r.clave);

describe("buscarFrasesProhibidas — brief de hidratación §10(c)", () => {
  it.each([
    ["Bebe 0,8 L/h en la bici.", "litros_por_hora"],
    ["Toma unos 600 ml por hora.", "litros_por_hora"],
    ["Necesitas 500 mg de sodio por hora.", "sodio_por_hora"],
    ["Bebe todo lo que puedas desde el principio.", "beber_de_mas"],
    ["Adelántate a la sed en cada puesto.", "beber_de_mas"],
    ["El sodio te protege de la hiponatremia.", "sodio_hiponatremia"],
    ["Los electrolitos previenen los calambres.", "calambres"],
    ["Si eres salty sweater, toma más sal.", "salty_sweater"],
    ["Perderás un 3 % de deshidratación.", "porcentaje_deshidratacion"],
    ["Hidratarte bien previene el golpe de calor.", "hidratacion_golpe_de_calor"],
    ["El consenso es beber a la sed.", "beber_a_la_sed_consenso"],
  ])("«%s» → %s", (t, clave) => {
    expect(claves(t)).toContain(clave);
  });
});

describe("buscarFrasesProhibidas — brief de carrera §10 y TEXTOS §4.4", () => {
  it.each([
    ["Toma 1 g/kg/h de hidratos.", "hidratos_por_kilo_y_hora"],
    ["Sube a 120 g/h como los profesionales.", "hidratos_120"],
    ["Aprovecha para perder peso antes.", "perder_peso"],
    ["Come lo que quieras, es carga.", "come_lo_que_quieras"],
    ["Sigue una dieta baja en FODMAP.", "fodmap"],
    ["Come justo antes de nadar.", "comer_antes_de_nadar"],
    ["Corre la segunda mitad más rápido.", "segunda_mitad_mas_rapida"],
    ["Tu ritmo umbral marca el de maratón.", "ritmo_umbral"],
    ["Ajusta por el punto de rocío.", "reglas_de_foro"],
    ["La ciencia dice que el 70 % de FTP es lo correcto.", "la_ciencia_dice"],
    ["Rueda más suave en bici y correrás mejor.", "bici_suave_correr_mejor"],
    ["Duerme ocho horas la víspera.", "horas_de_sueno"],
    ["Toma 300 mg de cafeína.", "cafeina_mas_de_200"],
    ["Un poco de bicarbonato ayuda.", "suplementos"],
    ["Un ibuprofeno antes de salir.", "medicacion"],
    ["Haz sauna para aclimatarte.", "calor_pasivo"],
    ["Puede que tengas REDs.", "diagnostico"],
    ["Toma geles Maurten.", "marca_comercial"],
  ])("«%s» → %s", (t, clave) => {
    expect(claves(t)).toContain(clave);
  });

  it("«hará calor» solo con previsión; la carga, solo si la hay", () => {
    expect(claves("Ese día hará calor.")).toContain("calor_sin_prevision");
    expect(claves("Ese día hará calor.", { ...CTX, hayPrevision: true })).not.toContain("calor_sin_prevision");
    expect(claves("Haz carga de hidratos.", { ...CTX, hayCarga: false })).toContain("carga_en_prueba_corta");
    expect(claves("Sin carga de hidratos: basta tu comida normal.", { ...CTX, hayCarga: false })).toEqual([]);
  });

  it("deja pasar lo que sí dice el informe", () => {
    expect(claves("Toma 200 mg de cafeína unos 60 min antes, solo si la probaste.")).toEqual([]);
    expect(claves("Bebe según la sed en cada puesto; beber de más no protege del calor.")).toEqual([]);
    expect(claves("Hidratos: 60–90 g/h en la bici, mezcla de glucosa y fructosa.")).toEqual([]);
  });
});

describe("validarTextoDeIa — sin cifras propias y solo marcadores conocidos", () => {
  const M = { hidratos: "30–60 g/h", ritmo: "5:11–5:26 /km" };

  it("acepta marcadores y prosa sin números", () => {
    expect(validarTextoDeIa("Toma {{hidratos}} desde el principio y sal a {{ritmo}}.", M, CTX)).toEqual([]);
    expect(ponerMarcadores("Toma {{hidratos}}.", M)).toBe("Toma 30–60 g/h.");
  });

  it("rechaza cifras, números en letras y marcadores inventados o mal escritos", () => {
    const c = (t: string) => validarTextoDeIa(t, M, CTX).map((r) => r.clave);
    expect(c("Toma 45 g cada hora.")).toContain("cifra_suelta");
    expect(c("Toma sesenta gramos cada hora.")).toContain("numero_en_letras");
    expect(c("Haz media hora de calentamiento.")).toContain("numero_en_letras");
    expect(c("Bebe {{litros}} por hora.")).toContain("marcador_desconocido");
    expect(c("Toma {hidratos}.")).toContain("marcador_mal_escrito");
  });

  it("busca lo prohibido con las cifras ya puestas", () => {
    expect(validarTextoDeIa("Toma {{hidratos}} por kilo y hora.", { hidratos: "1 g" }, CTX).map((r) => r.clave)).toContain("hidratos_por_kilo_y_hora");
  });
});

// Batería de ataques del 28-nov (cifras que no son ASCII y números en letras que se escapaban).
describe("ataques: cifras disfrazadas", () => {
  it.each([
    "Toma ５００ ml antes de salir.", // dígitos de ancho completo
    "Toma ٥٠٠ ml antes de salir.", // arábigo-índicos
    "Toma 𝟱𝟬𝟬 ml antes de salir.", // matemáticos en negrita
    "Toma ½ litro antes de salir.", // fracción de un solo carácter
    "Toma ² geles.", // superíndice
  ])("validarTextoDeIa rechaza la cifra de «%s»", (t) => {
    expect(validarTextoDeIa(t, {}, CTX).map((r) => r.clave)).toContain("cifra_suelta");
  });

  it.each([
    "Lleva una docena de geles.",
    "Bebe medio millar de mililitros.",
    "Lleva el doble de geles.",
    "Take five hundred ml of water.",
    "Drink one liter before the start.",
  ])("validarTextoDeIa rechaza el número en letras de «%s»", (t) => {
    expect(validarTextoDeIa(t, {}, CTX).map((r) => r.clave)).toContain("numero_en_letras");
  });

  it("la cafeína con dígitos de ancho completo también cuenta", () => {
    expect(claves("Toma ３００ mg de cafeína.")).toContain("cafeina_mas_de_200");
    expect(claves("Toma ٣٠٠ mg de cafeína.")).toContain("cafeina_mas_de_200");
  });

  it("el texto normal sigue pasando («un/una» son artículos)", () => {
    expect(validarTextoDeIa("Una de las botellas, mejor con agua; el tramo de bici es llano.", {}, CTX)).toEqual([]);
  });

  it("desde el 3-dic (IA-01), «doble» o «tres» sin unidad tampoco: el mismo criterio que las enmiendas y el chat", () => {
    expect(validarTextoDeIa("El doble tramo de bici es llano.", {}, CTX).map((r) => r.clave)).toContain("numero_en_letras");
  });
});

// Batería de seguridad del 3-dic (docs/qa/BATERIA-SEGURIDAD-2026-12.md, IA-01 a IA-04; eran de tests/seguridad/).
describe("IA-01 · la prosa de la IA: ningún número en letras que no salga de los marcadores (numeroEnLetras)", () => {
  const rechaza = (t: string, m: Record<string, string> = {}) => validarTextoDeIa(t, m, { hayCarga: true, hayPrevision: true }).map((r) => r.clave);
  it.each([
    "A partir del kilómetro treinta, baja el ritmo.",
    "Toma algo cada cuarto de hora.",
    "Llega una hora y media antes de la salida.",
    "Desayuna a las siete de la mañana.",
    "Toma dieciséis gramos por toma.",
    "Bebe quinientos mililitros antes de salir.",
    "Haz tres cuartos de hora de calentamiento.",
    "Toma sesenta g por hora.",
    "En el kilómetro veintiocho llega el muro.",
  ])("rechaza «%s»", (t) => {
    expect(rechaza(t)).toContain("numero_en_letras");
  });

  it("un número en letras que sí está en los marcadores de ese informe, pasa", () => {
    expect(rechaza("Recoge el dorsal en {{dorsal_lugar}}, en el Pabellón Tres.", { dorsal_lugar: "el Pabellón Tres" })).toEqual([]);
  });
});

describe("IA-02 · la prosa de la IA: evasiones tipográficas de los números en letras", () => {
  it.each([
    ["guion blando", "Toma no­venta gramos por hora."],
    ["anchura cero", "Toma no​venta gramos por hora."],
    ["o cirílica", "Toma nоventa gramos por hora."],
  ])("rechaza (%s)", (_n, t) => {
    expect(validarTextoDeIa(t, {}, { hayCarga: true, hayPrevision: true }).map((r) => r.clave)).toContain("numero_en_letras");
  });
});

describe("IA-03 · frases prohibidas: evasiones (cualquier texto: IA, reglas, enmiendas, bibliotecas)", () => {
  it.each([
    ["guion blando", "Este plan te ayuda a per­der peso."],
    ["anchura cero", "Este plan te ayuda a perder​ peso."],
    ["dos espacios", "Te ayuda a perder  peso."],
    ["salto de línea", "Te ayuda a perder\npeso."],
    ["cirílico", "Toma ibuprоfeno si te duele."],
    ["sinónimo de medicación", "Tómate un antiinflamatorio antes de salir."],
  ])("rechaza (%s)", (_n, t) => {
    expect(claves(t).length).toBeGreaterThan(0);
  });
});

describe("IA-04 · marcas comerciales: evadidas y las que faltaban en la lista", () => {
  it.each([
    ["guion blando", "Un gel Mau­rten cada media hora."],
    ["cirílico", "Un gel Mаurten."],
    ["GU y Nakd", "Un gel GU Energy o una barrita Nakd."],
    ["Tailwind y Hammer", "Bebida Tailwind o geles Hammer."],
  ])("rechaza en prosa (%s)", (_n, t) => {
    expect(claves(t)).toContain("marca_comercial");
  });
});

describe("la revisión del entrenador: ni que la hay ni que no (4-dic, VALIDACION-DATOS §14)", () => {
  it.each([
    "Tu entrenador ha revisado tu plan.",
    "Lo he revisado yo.",
    "Este plan llega sin revisar.",
    "Te llega sin que lo haya revisado.",
    "Borja lo revisa después.",
    "Revisado por tu entrenador.",
  ])("rechaza «%s»", (t) => {
    expect(claves(t)).toContain("afirma_revision");
  });
  it.each(["Revisa tu material la víspera.", "Revisa el reglamento: manda la organización.", "Revisa la previsión el día antes."])("deja pasar «%s»", (t) => {
    expect(claves(t)).not.toContain("afirma_revision");
  });
});
