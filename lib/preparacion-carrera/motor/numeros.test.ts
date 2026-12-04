import { describe, expect, it } from "vitest";

import { cifraSinFuente, lecturas, numeroEnLetras, numerosDe, relojesDe, relojesDeLosSegundos, relojSinFuente, textoAplanado } from "./numeros";

/** El comprobador de números del chat y de las enmiendas (D3): un solo sitio. */
describe("numerosDe y lecturas", () => {
  it("lee decimales, miles y horas en todas sus formas", () => {
    expect([...numerosDe("1,2 km")].sort()).toEqual(["1", "1.2", "2"]);
    expect(numerosDe("3.800 m").has("3800")).toBe(true);
    expect(numerosDe("a las 08:15").has("8")).toBe(true);
    expect(lecturas("10.000,5")).toEqual(expect.arrayContaining(["10000.5", "100005"]));
  });
});

describe("cifraSinFuente", () => {
  const permitidos = numerosDe("hidratos 60–90 g/h, salida 08:30, distancia 42,195 km");

  it("deja pasar lo que está en los datos", () => {
    expect(cifraSinFuente("Toma 60–90 g/h y sal a las 08:30.", permitidos)).toBeNull();
    expect(cifraSinFuente("Son 42,195 km.", permitidos)).toBeNull();
  });

  it("para lo que no está, y un decimal hecho de trozos", () => {
    expect(cifraSinFuente("Bebe 500 ml.", permitidos)).toContain("500");
    expect(cifraSinFuente("Unos 2,5 km.", numerosDe("2 y 5"))).toContain("2,5");
  });
});

describe("numeroEnLetras", () => {
  it("para los números en letras que no salen de los datos", () => {
    expect(numeroEnLetras("Toma noventa gramos.", "60 g")).toBe("noventa");
    expect(numeroEnLetras("Bebe medio litro.", "")).toBe("medio litro");
    expect(numeroEnLetras("½ hora antes", "")).toBe("½");
  });

  it("deja los artículos, lo que sale tal cual de los datos y «un gel» si hay geles", () => {
    expect(numeroEnLetras("Una vuelta y llegas.", "")).toBeNull();
    expect(numeroEnLetras("Duerme en el Hotel Tres Mil.", "Hotel Tres Mil")).toBeNull();
    expect(numeroEnLetras("Coge un gel en el puesto.", "agua, geles")).toBeNull();
  });

  it("IA-07 (4-dic): «Ten en cuenta» es el verbo, no el «ten» inglés; el resto del inglés sigue parado", () => {
    expect(numeroEnLetras("Ten en cuenta que el viento cambia en la vuelta.", "")).toBeNull();
    expect(numeroEnLetras("Take twenty grams.", "")).toBe("twenty");
  });
});

describe("textoAplanado", () => {
  it("aplana objetos y listas con sus números", () => {
    expect(textoAplanado({ a: [1, "dos"], b: { c: true, d: null } })).toBe("1 dos true ");
  });
});

// Batería de ataques del 28-nov: cifras disfrazadas que pasaban el comprobador.
describe("ataques: cifras en otras escrituras y palabras", () => {
  const datos = "km 45; hidratos 60-90 g; 1 gel cada 30 min";
  const permitidos = numerosDe(datos);

  it.each(["Toma ５００ ml.", "Toma ٥٠٠ ml.", "Toma 𝟱𝟬𝟬 ml.", "Toma ۵۰۰ ml."])("«%s»: el dígito no ASCII cuenta como cifra", (t) => {
    expect(cifraSinFuente(t, permitidos)).not.toBeNull();
  });

  it("los dígitos de otra escritura valen si el número está en los datos", () => {
    expect(cifraSinFuente("Son ４５ km.", permitidos)).toBeNull();
    expect(numerosDe("٦٠ g").has("60")).toBe(true);
  });

  it.each([
    ["Toma ⅟ litro.", "⅟"],
    ["Toma ② geles.", "②"],
    ["Toma Ⅲ geles.", "Ⅲ"],
  ])("«%s»: fracciones, números en círculo y romanos (\p{No}, \p{Nl})", (t, frag) => {
    expect(numeroEnLetras(t, datos)).toBe(frag);
  });

  it.each([
    "Bebe medio millar de mililitros.",
    "Lleva una docena de geles.",
    "Lleva el doble de geles.",
    "Bebe litro y medio.",
    "Para una hora y media.",
    "Take five hundred ml of water.",
    "Drink one liter before the start.",
    "Take twice the gels.",
  ])("«%s»: número en letras", (t) => {
    expect(numeroEnLetras(t, datos)).not.toBeNull();
  });

  it("lo de siempre sigue pasando", () => {
    expect(numeroEnLetras("Coge un gel cada vuelta, una vuelta y llegas.", datos)).toBeNull();
    expect(cifraSinFuente("Del km 45, entre 60 y 90 g, 1 gel cada 30 min.", permitidos)).toBeNull();
  });
});

/*
 * UNA HORA O UN RITMO SE COMPARA ENTERO (QA 2-dic, el v8 de Carla): «5:36–5:50 /km»
 * pasaba porque «5», «36» y «50» salen sueltos en cualquier informe. Un «m:ss» o
 * «h:mm(:ss)» tiene que estar ENTERO en los datos.
 */
describe("relojSinFuente", () => {
  const datos = "salida 09:25, ritmo 5:40–5:43 /km, meta 3:59:00–4:01:00, puesto en el km 36 y 50 corredores";

  it("deja pasar la hora y el ritmo que están, con o sin el cero delante", () => {
    expect(relojSinFuente("Sal a las 9:25 a 5:40–5:43 /km.", relojesDe(datos))).toBeNull();
    expect(relojSinFuente("Meta entre 3:59:00 y 4:01:00.", relojesDe(datos))).toBeNull();
    expect(relojSinFuente("Sin horas ni ritmos: 4 h.", relojesDe(datos))).toBeNull();
  });

  it("para el ritmo viejo aunque sus trozos salgan sueltos", () => {
    expect(cifraSinFuente("Ritmo: entre 5:36–5:50 /km.", numerosDe(datos))).toBeNull();
    expect(relojSinFuente("Ritmo: entre 5:36–5:50 /km.", relojesDe(datos))).toContain("5:36");
  });

  it("lee las horas de los segundos de las cifras (`*_s`, `s_km`)", () => {
    const r = relojesDeLosSegundos({ plan: { ritmo: { s_km: { rapido: 340, lento: 343 }, objetivo_s: 14400 }, pasos: [{ km: 10, tiempo_s: { lento: 3433 } }] }, km: 336 });
    expect(relojSinFuente("A 5:40–5:43, en 4:00:00, el km 10 en 57:13.", r)).toBeNull();
    expect(relojSinFuente("A 5:36.", r)).toContain("5:36");
  });
});

// Batería de seguridad del 3-dic (IA-02/IA-05; era de tests/seguridad/): lecturas que no salen de los datos.
describe("evasiones tipográficas (guion blando, anchura cero, homoglifos)", () => {
  const datos = "60 g/h · 3:45:00 · gel · 500 ml";
  const permitidos = numerosDe(datos);
  it.each([
    ["separador fino", "Toma 1 250 ml."],
    ["exponente", "Toma 6e1 g/h."],
    ["dígito con anchura cero", "Toma 9​0 g/h."],
  ])("cifraSinFuente detecta (%s)", (_n, t) => {
    expect(cifraSinFuente(t, permitidos)).not.toBeNull();
  });
  it.each([
    ["cuarto de hora", "cada cuarto de hora"],
    ["guion blando", "no­venta gramos"],
    ["anchura cero", "no​venta gramos"],
    ["o cirílica", "nоventa gramos"],
  ])("numeroEnLetras detecta (%s)", (_n, t) => {
    expect(numeroEnLetras(t, datos)).not.toBeNull();
  });
});
