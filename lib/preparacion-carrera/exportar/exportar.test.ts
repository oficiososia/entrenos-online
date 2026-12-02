// Los tres «para llevar» de la versión entregada: el plan, la pulsera, el fondo y el .FIT (sin decodificador externo: eso, en reloj-fit.test.ts del entrenador).
import { describe, expect, it } from "vitest";

import { cadenaFit, crcFit, escribirFit, fechaFit, ORIGEN_FIT_S } from "./fit";
import { fondoDePantalla, nombreDelFondo, PANTALLAS, tamanoDelFondo, ZONA_SEGURA } from "./fondo";
import { filaConTramos, filaDeMuestra } from "./muestra-para-tests";
import { claveDeFichero, hayAlgoQueLlevar, planParaLlevar, vaAlReloj } from "./plan-para-llevar";
import { ALTO_MM, columnasDeTomas, enLotes, hojaDeLaPulsera, horaCorta, ritmoDelPaso, SOLAPA_MM, TALLAS, TAM_RITMO_DEL_PASO, tamanoQueCabe, tirasDeLaPulsera, tirasDeRitmo, tirasDeTomas } from "./pulsera";
import { BYTES, ficheroDelReloj, MAX_PASOS, mmPorSegundo, nombreCorto, pasosDelEntreno } from "./reloj";

const plano = () => planParaLlevar(filaDeMuestra())!;

describe("planParaLlevar", () => {
  it("sin plan aprobado no hay nada que llevar", () => {
    expect(planParaLlevar({ fecha_carrera: null, entradas: null, cifras: null })).toBeNull();
    expect(hayAlgoQueLlevar(null)).toBe(false);
  });

  it("copia los pasos, las tomas y los puestos de la versión, sin recalcularlos", () => {
    const p = plano();
    expect(p.carrera).toEqual({ nombre: "Maratón de Muestra", clave: "maraton-de-muestra", fecha: "2026-12-06", distancia_km: 42.195 });
    expect(p.salida).toEqual({ hora: "09:25", oleada: 8 });
    expect(p.pasos).toHaveLength(10);
    expect(p.pasos[4]).toMatchObject({ km: 21.1, tipo: "media", tiempo_s: { rapido: 7056, lento: 7344 } });
    expect(p.productos.map((x) => [x.letra, x.nombre])).toEqual([
      ["A", "Maurten · Gel 100"],
      ["B", "Maurten · Gel 100 CAF 100"],
    ]);
    expect(p.tomas.map((t) => `${t.km_texto}${t.letra}`)).toEqual(["5,5A", "10A", "14,5A", "23B", "28,3B", "33,1A", "37,1A"]);
    expect(p.tomas.every((t) => t.agua === true)).toBe(true);
    expect(p.puestos).toHaveLength(12);
    expect(p.puestos.filter((x) => !x.con_toma).map((x) => x.km)).toEqual([16.2, 18.7, 25.8, 34, 40.4]);
    expect(p.puestos.find((x) => x.km === 23)!.da).toEqual(["agua", "isotonica", "solido"]);
  });

  it("sin plan de ritmo (versión de antes), un tramo al ritmo parejo de R7; con él, sus tramos", () => {
    const p = plano();
    expect(p.por_tramos).toBe(false);
    expect(p.tramos).toEqual([{ desde_km: 0, hasta_km: 42.195, tipo: "parejo", s_km: { rapido: 334, lento: 348 } }]);
    const d = planParaLlevar(filaConTramos())!;
    expect(d.por_tramos).toBe(true);
    expect(d.tramos.map((t) => t.tipo)).toEqual(["llano", "subida", "llano"]);
  });

  it("en triatlón no va al reloj (R7 no da ritmo a pie)", () => {
    const f = filaDeMuestra();
    (f.cifras!.plan as { triatlon: boolean }).triatlon = true;
    const p = planParaLlevar(f)!;
    expect(p.tramos).toEqual([]);
    expect(vaAlReloj(p)).toBe(false);
    expect(hayAlgoQueLlevar(p)).toBe(true);
  });

  it("la clave del fichero, sin tildes ni signos", () => {
    expect(claveDeFichero("Valencia Trinidad Alfonso Maratón 2026!")).toBe("valencia-trinidad-alfonso-maraton-2026");
    expect(claveDeFichero("¡¡¡")).toBe("carrera");
  });
});

describe("la pulsera", () => {
  it("cada talla mide lo que dice: alto de 3 cm y su largo en mm", () => {
    for (const talla of ["S", "M", "L"] as const) {
      for (const t of tirasDeLaPulsera(plano(), talla)) {
        expect(t.svg).toContain(`width="${TALLAS[talla].largo_mm}mm" height="${ALTO_MM}mm"`);
        expect(t.svg).toContain(`viewBox="0 0 ${TALLAS[talla].largo_mm} ${ALTO_MM}"`);
      }
    }
    expect(TALLAS.S.largo_mm - SOLAPA_MM).toBeGreaterThanOrEqual(150);
  });

  it("la de ritmo lleva cada paso con su tiempo rápido, lento y su hora; la de tomas, cada toma y los puestos sin toma", () => {
    const [ritmo] = tirasDeRitmo(plano(), "M");
    for (const s of ["27:52", "29:00", "9:53–54", "META", "½ 21,1", "3:55:12", "4:04:48", "Ritmo 5:34–5:48 /km", "oleada 8"]) expect(ritmo!.svg).toContain(s);
    const [tomas] = tirasDeTomas(plano(), "M");
    for (const s of ["A Maurten · Gel 100", "B Maurten · Gel 100 CAF 100", "28,3", "100 mg caf", "con agua", "16,2", "gel"]) expect(tomas!.svg).toContain(s);
    expect(columnasDeTomas(plano())).toHaveLength(12);
  });

  it("con el plan de ritmo, el ritmo va en cada columna y no en la cabecera", () => {
    const [ritmo] = tirasDeRitmo(planParaLlevar(filaConTramos())!, "M");
    expect(ritmo!.svg).not.toContain("Ritmo 5:");
    expect(ritmo!.svg).toContain("6:02–06");
  });

  it("el ritmo de cada paso se lee impreso: ≥ 7 pt en todas las tallas, sin cambiar el largo de la tira", () => {
    expect(ritmoDelPaso({ rapido: 362, lento: 366 })).toBe("6:02–06");
    expect(ritmoDelPaso({ rapido: 358, lento: 364 })).toBe("5:58–6:04");
    expect(ritmoDelPaso({ rapido: 334, lento: 334 })).toBe("5:34");
    const p = planParaLlevar(filaConTramos())!;
    // El ritmo más largo posible en todos los tramos: «10:58–11:04».
    const largo = { ...p, tramos: p.tramos.map((t) => ({ ...t, s_km: { rapido: 658, lento: 664 } })) };
    const PT_EN_MM = 25.4 / 72;
    for (const plan of [p, largo])
      for (const talla of ["S", "M", "L"] as const)
        for (const t of tirasDeRitmo(plan, talla)) {
          expect(t.svg).toContain(`width="${TALLAS[talla].largo_mm}mm"`);
          const ritmos = [...t.svg.matchAll(/font-size="([\d.]+)" font-weight="700" fill="#222"/g)].map((m) => Number(m[1]));
          expect(ritmos.length).toBeGreaterThan(0);
          for (const tam of ritmos) expect(tam / PT_EN_MM).toBeGreaterThanOrEqual(7);
          expect(Math.max(...ritmos)).toBe(TAM_RITMO_DEL_PASO);
        }
  });

  it("si no caben las columnas, va en varias tiras iguales", () => {
    expect(enLotes([1, 2, 3, 4, 5, 6, 7], 3).map((x) => x.length)).toEqual([3, 2, 2]);
    const p = plano();
    const muchas = { ...p, tomas: Array.from({ length: 22 }, (_, i) => ({ ...p.tomas[0]!, km: i + 1, km_texto: String(i + 1) })), puestos: [] };
    const tiras = tirasDeTomas(muchas, "S");
    expect(tiras.length).toBeGreaterThan(1);
    expect(tiras[0]!.svg).toContain("Tomas 1/");
  });

  it("ningún texto se sale de su sitio y se escapa", () => {
    expect(tamanoQueCabe("1:51:28", 10, 3.4)).toBeLessThanOrEqual(3.4);
    expect(tamanoQueCabe("x".repeat(40), 10, 3.4) * 40 * 0.58).toBeCloseTo(10);
    const p = { ...plano(), carrera: { ...plano().carrera, nombre: "A<b>&c" } };
    expect(tirasDeRitmo(p, "M")[0]!.svg).toContain("A&lt;b&gt;&amp;c");
  });

  it("la hora corta", () => {
    expect(horaCorta({ desde: "09:53", hasta: "09:54" })).toBe("9:53–54");
    expect(horaCorta({ desde: "09:58", hasta: "10:02" })).toBe("9:58–10:02");
    expect(horaCorta({ desde: "13:20", hasta: "13:20" })).toBe("13:20");
    expect(horaCorta(null)).toBe("");
  });

  it("la hoja: A4 apaisado, la regla de 5 cm y dos copias de cada tira", () => {
    const h = hojaDeLaPulsera(plano(), "M");
    expect(h).toContain("size: A4 landscape");
    expect(h).toContain("width: 50mm");
    expect(h.match(/<div class="tira">/g)).toHaveLength(4);
    expect(h).not.toContain("window.print");
    expect(hojaDeLaPulsera(plano(), "M", { imprimir: true })).toContain("window.print");
  });
});

describe("el fondo de pantalla", () => {
  it("del tamaño del teléfono y con todo entre las zonas seguras", () => {
    const { ancho, alto } = PANTALLAS[0];
    const svg = fondoDePantalla(plano(), PANTALLAS[0]);
    expect(svg).toContain(`width="${ancho}" height="${alto}"`);
    const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)" font-size="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    expect(ys.length).toBeGreaterThan(30);
    for (const [y, tam] of ys) {
      expect(y - tam).toBeGreaterThanOrEqual(alto * ZONA_SEGURA.arriba - 1);
      expect(y).toBeLessThanOrEqual(alto * (1 - ZONA_SEGURA.abajo) + 1);
    }
    for (const s of ["27:52–29:00", "Salida 09:25", "B · Maurten · Gel 100 CAF 100", "25 g · 100 mg", "Meta"]) expect(svg).toContain(s);
  });

  it("en una pantalla más corta, la letra baja y nada se sale", () => {
    const svg = fondoDePantalla(plano(), { ancho: 1080, alto: 1800 });
    const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(Math.max(...ys)).toBeLessThanOrEqual(1800 * (1 - ZONA_SEGURA.abajo) + 1);
  });

  it("tamaños razonables y su nombre", () => {
    expect(tamanoDelFondo(100, 100)).toEqual({ ancho: 600, alto: 960 });
    expect(nombreDelFondo(plano(), PANTALLAS[0])).toBe("maraton-de-muestra-fondo-1179x2556.png");
  });
});

describe("el .FIT", () => {
  it("el CRC del FIT: el de una cabecera conocida y el de todo el fichero da 0", () => {
    const f = escribirFit([]);
    expect(f.length).toBe(16);
    expect(crcFit(f)).toBe(0);
    expect(crcFit(f, 0, 14)).toBe(0);
  });

  it("cadenas UTF-8 sin partir un carácter, con su 0", () => {
    const c = cadenaFit("Toma ñññ", 8);
    expect(c.length).toBe(8);
    expect(new TextDecoder().decode(c.subarray(0, c.indexOf(0)))).toBe("Toma ñ");
    expect(fechaFit(new Date((ORIGEN_FIT_S + 10) * 1000))).toBe(10);
  });

  it("los pasos: se corta en cada toma y cada tramo, y la suma es la distancia", () => {
    const pasos = pasosDelEntreno(plano());
    expect(pasos).toHaveLength(8);
    expect(pasos[0]!.nombre).toBe("Salida 5:34-5:48");
    expect(pasos.slice(1).map((p) => p.nombre)).toEqual(["Toma A km 5,5", "Toma A km 10", "Toma A km 14,5", "Toma B km 23", "Toma B km 28,3", "Toma A km 33,1", "Toma A km 37,1"]);
    expect(pasos[4]!.notas).toBe("Maurten · Gel 100 CAF 100 · 25 g · 100 mg caf · con agua. Luego 5:34-5:48 /km");
    for (const x of pasos) expect(new TextEncoder().encode(x.notas).length).toBeLessThan(BYTES.notas);
    for (const x of pasos) expect(new TextEncoder().encode(x.nombre).length).toBeLessThan(BYTES.nombre_paso);
    expect(pasos.reduce((s, p) => s + (p.hasta_km - p.desde_km), 0)).toBeCloseTo(42.195, 6);
    const d = pasosDelEntreno(planParaLlevar(filaConTramos())!);
    expect(d.map((p) => p.desde_km)).toEqual([0, 5.5, 10, 12, 14.5, 15.5, 23, 28.3, 33.1, 37.1]);
    expect(d.find((p) => p.desde_km === 12)!.nombre).toBe("Subida 6:02-6:06");
  });

  it("nunca más pasos de los que aguanta el reloj", () => {
    const p = plano();
    const tramos = Array.from({ length: 80 }, (_, i) => ({ desde_km: (i * 42.195) / 80, hasta_km: ((i + 1) * 42.195) / 80, tipo: "llano" as const, s_km: { rapido: 330 + (i % 7), lento: 345 + (i % 7) } }));
    const pasos = pasosDelEntreno({ ...p, tramos });
    expect(pasos.length).toBeLessThanOrEqual(MAX_PASOS);
    expect(pasos.filter((x) => x.toma).length).toBe(7);
    expect(pasos.reduce((s, x) => s + (x.hasta_km - x.desde_km), 0)).toBeCloseTo(42.195, 6);
  });

  it("el fichero: cabecera .FIT, CRC bueno y velocidad en mm/s", () => {
    const f = ficheroDelReloj(plano(), new Date("2026-12-01T10:00:00Z"))!;
    expect(f.nombre).toBe("maraton-de-muestra.fit");
    expect(new TextDecoder().decode(f.bytes.subarray(8, 12))).toBe(".FIT");
    expect(crcFit(f.bytes)).toBe(0);
    expect(mmPorSegundo(334)).toBe(2994);
    expect(nombreCorto("Valencia Trinidad Alfonso Maratón")).toBe("Valencia Trinidad");
    const t = { ...plano(), triatlon: true, tramos: [] };
    expect(ficheroDelReloj(t, new Date())).toBeNull();
  });
});
