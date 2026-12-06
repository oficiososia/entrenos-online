import { describe, expect, it } from "vitest";

import { diaD } from "./dia-d";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { planDelInforme } from "./plan";
import type { ProductoDeLaCarrera, ProductoDelPlan, TipoDeProducto } from "./productos";
import type { EntradaDeLasReglas, ParametrosDelEntrenador, ProductoDelPuesto } from "./reglas";
import { marcasDeLasTomas, numeroDeTomas, resumenMaterialDeLasTomas, tomasParaLaIA, type TomasDelPlan } from "./tomas";

// El caso de la D-7 (lo material de las tomas) vive en `motor/ciclo.test.ts`: Nexo no tiene el ciclo.

/*
 * La batería del reparto en tomas (NUTRICION-TOMAS.md §3 y §10). Las cifras de
 * los productos son DE PRUEBA (no las del catálogo): lo que se fija es el
 * algoritmo, no el envase.
 */

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function delCatalogo(n: number, tipo: TipoDeProducto, hidratos_g: number | null, cafeina_mg: number | null, extra: Partial<ProductoDelPlan> = {}): ProductoDelPlan {
  return {
    origen: "catalogo",
    producto_id: ID(n),
    marca: "Enervit",
    nombre: `Producto ${n}`,
    tipo,
    unidad_ml: tipo === "gel" ? 60 : null,
    unidad_g: null,
    hidratos_g,
    cafeina_mg,
    sodio_mg: 3,
    sodio_origen: "derivado_de_sal",
    verificado: true,
    fuente_url: "https://ejemplo.org/ficha",
    verificado_at: "2026-11-29",
    certeza: null,
    ...extra,
  };
}

function libre(tipo: TipoDeProducto, hidratos_g: number, cafeina_mg: number | null = 0, nombre: string | null = null): ProductoDelPlan {
  return {
    origen: "libre",
    producto_id: null,
    marca: null,
    nombre,
    tipo,
    unidad_ml: null,
    unidad_g: null,
    hidratos_g,
    cafeina_mg,
    sodio_mg: null,
    sodio_origen: "sin_dato",
    verificado: true,
    fuente_url: null,
    verificado_at: null,
    certeza: null,
  };
}

/** Los dos geles de Valencia 2026 (cifras de prueba). */
const NARANJA = delCatalogo(1, "gel", 30, 0, { nombre: "Liquid Gel Orange" });
const CAFE_25 = delCatalogo(2, "gel", 30, 25, { nombre: "Liquid Gel Competition caffeine Citrus" });

const SI = { cafeina_quiere: "si", cafeina_probada: "si" } as const;

function entrada(cambios: Partial<EntradaDeLasReglas> = {}): EntradaDeLasReglas {
  return {
    distancia: "marathon",
    deporte: "run",
    fecha: "2026-12-06",
    hora_salida: "08:15",
    metros: { natacion: null, bici: null, carrera: null },
    puntos: [],
    respuestas: {},
    clima: null,
    adulto: true,
    hoy: "2026-11-29",
    ...cambios,
  };
}

/** Lo que da la carrera en sus puestos de geles (Valencia 2026: km 16,2 · 25,8 · 34). */
function refDe(da: string, texto: string, id: number | null, certeza: "confirmado" | "probable", cafeina: boolean | null): ProductoDeLaCarrera {
  return { da, texto_oficial: texto, producto_id: id === null ? null : ID(id), certeza, cafeina, fuente_url: "https://www.valenciaciudaddelrunning.com/en/marathon/race-guide/", verificado_at: "2026-11-29" };
}

function valencia(certeza: "confirmado" | "probable", productosDeLaCarrera: ProductoDelPuesto[] | null = null): EntradaDeLasReglas["puntos"] {
  const geles: ProductoDelPuesto[] = productosDeLaCarrera ?? [
    { ref: refDe("geles", "gel de naranja sin cafeína", 1, certeza, false), producto: { ...NARANJA, certeza } },
    { ref: refDe("geles con cafeína", "gel cítrico con cafeína", 2, certeza, true), producto: { ...CAFE_25, certeza } },
  ];
  return [
    { tramo: "carrera", km: "5,5; 10; 14,5; 18,7; 23; 28,3; 33,1; 37,1; 40,4", da: ["agua", "isotónica"] },
    { tramo: "carrera", km: "desde el 23 (mismos puestos)", da: ["plátano", "orejones"] },
    { tramo: "carrera", km: "16,2; 25,8; 34 (puntos de geles)", da: ["geles", "geles con cafeína"], productos: geles },
    { tramo: "carrera", km: "meta", da: ["agua", "isotónica"] },
  ];
}

/**
 * Carla: su objetivo para Valencia 2026, 4 h (240 min). SUPUESTO del trabajo B:
 * no hay su objetivo escrito en el repo; sale de su 5 km de prueba (24:50 →
 * Riegel ≈ 3:58). Si su objetivo es otro, se cambia aquí y nada más.
 */
const CARLA = { objetivo: "terminar", tiempo_objetivo_min: 240 } as const;

const tomas = (e: EntradaDeLasReglas): TomasDelPlan => planDelInforme(e).tomas;
const todas = (t: TomasDelPlan) => t.tramos.flatMap((x) => x.tomas);

/** Las invariantes del reparto: primera ≥ 20 min, huecos en [15, 45] salvo aviso, nada en los últimos 15, unidades enteras, techo de R1. */
function invariantes(t: TomasDelPlan, T: number) {
  for (const tr of t.tramos) {
    expect(tr.conseguido_g_h).toBeLessThanOrEqual(tr.banda_g_h.max);
    for (const x of tr.tomas) expect(x.g).toBe(t.productos[x.producto]!.hidratos_g);
    if (tr.tramo === "carrera" && t.tramos.length === 1) {
      const mins = tr.tomas.map((x) => (x.min.min + x.min.max) / 2);
      expect(mins[0]).toBeGreaterThanOrEqual(20 - 5);
      expect(Math.max(...mins)).toBeLessThanOrEqual(T - 15 + 5);
      for (let i = 1; i < mins.length; i++) {
        expect(mins[i]! - mins[i - 1]!).toBeGreaterThanOrEqual(15 - 5);
        if (!t.avisos.includes("hueco_largo")) expect(mins[i]! - mins[i - 1]!).toBeLessThanOrEqual(45 + 5);
      }
    }
  }
}

describe("Valencia 2026 con el objetivo de Carla (4 h, banda 30–60 g/h)", () => {
  it("1 · su gel de naranja y el de la carrera «probable»: reparte solo con lo suyo, dentro de la banda", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [NARANJA], puntos: valencia("probable") }));
    expect(t.estado).toBe("plan");
    expect(t.regla).toBe("TM");
    const [tr] = t.tramos;
    expect(tr!.banda_g_h).toEqual({ min: 30, max: 60 });
    expect(tr!.ritmo_objetivo_g_h).toBe(45);
    expect(tr!.objetivo_g).toEqual({ min: 120, max: 240 });
    expect(tr!.tomas.every((x) => x.de === "propio" && x.producto === 0)).toBe(true);
    // 6-dic (D3): la previa, 10 min antes de la salida, cuenta en la banda; luego 5 en carrera.
    expect(t.previa).toEqual({ min_antes: 10, producto: 0, g: 30, cafeina_mg: 0 });
    expect(tr!.tomas).toHaveLength(5);
    expect(numeroDeTomas(t)).toBe(6);
    expect(tr!.conseguido_g_h).toBe(45);
    // F1: todas junto al agua (antes, la primera en el km 3,5, lejos).
    expect(tr!.tomas[0]).toMatchObject({ min: { min: 55, max: 55 }, km: 10, km_publicado: "10" });
    expect(tr!.tomas.every((x) => x.agua?.km === x.km)).toBe(true);
    expect(t.llevar).toEqual([{ producto: 0, unidades: 7 }]);
    invariantes(t, 240);
  });

  it("2 · lo que da la carrera, con su certeza: «es el tuyo» pero probable no cuenta; el de cafeína, sin respuestas, «no la tomes»", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [NARANJA], puntos: valencia("probable") }));
    expect(t.carrera).toEqual([
      expect.objectContaining({ km: [16.2, 25.8, 34], texto_oficial: "gel de naranja sin cafeína", certeza: "probable", estado: "es_el_tuyo", frente_a: 0, cuenta: false }),
      expect.objectContaining({ km: [16.2, 25.8, 34], texto_oficial: "gel cítrico con cafeína", estado: "con_cafeina_no", cuenta: false }),
    ]);
    // La foto lleva los suyos y, detrás, los de la carrera.
    expect(t.productos.map((p) => p.nombre)).toEqual(["Liquid Gel Orange", "Liquid Gel Orange", "Liquid Gel Competition caffeine Citrus"]);
    expect(t.productos[1]!.certeza).toBe("probable");
  });

  it("3 · el gel de la carrera confirmado y suyo: la toma va EN el km publicado, y esas no se llevan", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [NARANJA], puntos: valencia("confirmado") }));
    const deLaCarrera = todas(t).filter((x) => x.de === "carrera");
    // 20 · 60 min suyos; el de las 1:40 se adelanta al puesto del km 16,2. Los del 25,8 y el 34
    // quedarían a más de 45 min de la anterior (el hueco largo): ahí, el suyo.
    expect(deLaCarrera.map((x) => x.km_publicado)).toEqual(["16,2"]);
    expect(deLaCarrera[0]).toMatchObject({ km: 16.2, producto: 1, g: 30, min: { min: 90, max: 95 } });
    // pc-reglas-1.2: las suyas, al puesto de agua más cercano (sin perder hidratos); 6-dic: tras la previa, 10 · 23 · 28,3 · 37,1.
    expect(todas(t).map((x) => x.km)).toEqual([10, 16.2, 23, 28.3, 37.1]);
    expect(todas(t).filter((x) => x.de === "propio").every((x) => x.agua?.km === x.km)).toBe(true);
    const propias = todas(t).filter((x) => x.de === "propio").length + (t.previa ? 1 : 0);
    expect(t.llevar).toEqual([{ producto: 0, unidades: propias + 1 }]);
    expect(t.carrera[0]).toMatchObject({ estado: "es_el_tuyo", cuenta: true });
    invariantes(t, 240);
  });

  it("4 · el gel de la carrera que NO es el suyo nunca cuenta (P2), aunque dé lo mismo o más", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [libre("gel", 25, 0, "Mi gel")], puntos: valencia("confirmado") }));
    expect(todas(t).every((x) => x.de === "propio")).toBe(true);
    expect(t.carrera[0]).toMatchObject({ estado: "da_lo_mismo_o_mas", frente_a: 0, cuenta: false });
  });

  it("5 · el de la carrera da menos que el suyo: «da menos»", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [libre("gel", 40)], puntos: valencia("confirmado") }));
    expect(t.carrera[0]!.estado).toBe("da_menos");
  });

  it("6 · la organización no dice cuál: sin cifras y sin producto en la foto", () => {
    const sinCual: ProductoDelPuesto[] = [{ ref: refDe("geles", "gel de naranja", null, "probable", null), producto: null }];
    const t = tomas(entrada({ respuestas: CARLA, productos: [NARANJA], puntos: valencia("probable", sinCual) }));
    expect(t.carrera).toEqual([expect.objectContaining({ producto: null, estado: "sin_cifras", cuenta: false })]);
    expect(t.productos).toHaveLength(1);
  });

  it("7 · con cafeína (sí + sí, adulta): desde el 45 % del tiempo (6-dic), y lo de antes de la salida es lo que deja el tope", () => {
    const e = entrada({ respuestas: { ...CARLA, ...SI }, productos: [NARANJA, CAFE_25], puntos: valencia("probable") });
    const plan = planDelInforme(e);
    const t = plan.tomas;
    expect(t.cafeina).toMatchObject({ aplica: true, motivo: null, desde_min: 110, desde_km: 19.5 });
    const conCafe = todas(t).filter((x) => x.cafeina_mg > 0);
    expect(conCafe.length).toBeGreaterThan(0);
    // D1: entre el 45 % del tiempo y 45 min antes de la meta (240 − 45 = 195).
    for (const x of conCafe) expect(x.min.min).toBeGreaterThanOrEqual(105);
    for (const x of conCafe) expect(x.min.max).toBeLessThanOrEqual(195);
    expect(todas(t).filter((x) => x.min.max < 105).every((x) => x.cafeina_mg === 0)).toBe(true);
    expect(t.previa?.cafeina_mg).toBe(0);
    expect(t.cafeina.total_mg).toBe(conCafe.reduce((n, x) => n + x.cafeina_mg, 0));
    expect(plan.cafeina.antes_mg_max).toBe(200 - t.cafeina.total_mg);
    expect(plan.calendario.flatMap((d) => d.eventos.map((x) => x.clave))).toContain("cafeina");
    // Los dos de la carrera son los suyos: «es el tuyo» (la cafeína la pinta la ficha del producto).
    expect(t.carrera.map((c) => c.estado)).toEqual(["es_el_tuyo", "es_el_tuyo"]);
    // El de cafeína de la carrera que NO es suyo: «solo en la segunda mitad».
    const otro = tomas({ ...e, productos: [NARANJA] });
    expect(otro.carrera[1]!.estado).toBe("con_cafeina_segunda_mitad");
  });

  /*
   * P13 (decisión del dueño, juicio de calidad 29-nov): si la QUIERE y ya la PROBÓ, su gel
   * con cafeína va PRIMERO en la segunda mitad, antes que su gel sin cafeína y que el gel del
   * puesto (aunque sea el suyo), dentro del techo de R1 y del tope de 200 mg de toda la
   * carrera (lo de antes de la salida es lo que quede: aquí, nada).
   */
  it("7b · Maurten Gel 100 + Gel 100 CAF 100, sí + sí: el de cafeína primero en la segunda mitad, hasta el tope", () => {
    const GEL_100 = delCatalogo(10, "gel", 25, 0, { marca: "Maurten", nombre: "Gel 100" });
    const CAF_100 = delCatalogo(11, "gel", 25, 100, { marca: "Maurten", nombre: "Gel 100 CAF 100" });
    const e = entrada({ respuestas: { ...CARLA, ...SI }, productos: [GEL_100, CAF_100], puntos: valencia("confirmado") });
    const plan = planDelInforme(e);
    const t = plan.tomas;
    const desde = t.cafeina.desde_min!;
    expect(desde).toBe(110);
    const primera = todas(t).filter((x) => x.min.max < desde - 5);
    const segunda = todas(t).filter((x) => x.min.min >= desde - 5);
    // En la primera mitad, nunca cafeína; las dos primeras de la segunda, las de cafeína (100 + 100 = el tope).
    expect(primera.every((x) => x.producto === 0)).toBe(true);
    expect(segunda.slice(0, 2).map((x) => [x.producto, x.cafeina_mg])).toEqual([
      [1, 100],
      [1, 100],
    ]);
    expect(segunda.slice(2).every((x) => x.cafeina_mg === 0)).toBe(true);
    expect(t.cafeina.total_mg).toBe(200);
    expect(plan.cafeina.antes_mg_max).toBe(0);
    expect(diaD(plan, { hora_salida: "08:15", logistica: null, fuentes: {} })!.filas.map((f) => f.clave)).not.toContain("cafeina");
    expect(t.llevar).toEqual(expect.arrayContaining([{ producto: 1, unidades: 3 }]));
    for (const tr of t.tramos) expect(tr.conseguido_g_h).toBeGreaterThanOrEqual(tr.banda_g_h.min);
    invariantes(t, 240);

    // Con el gel del puesto, que es el suyo (Gel 100 confirmado): el de cafeína le gana el hueco en la segunda mitad.
    const suyo: ProductoDelPuesto[] = [{ ref: refDe("geles", "gel Maurten", 10, "confirmado", false), producto: { ...GEL_100, certeza: "confirmado" } }];
    const conPuesto = tomas({ ...e, puntos: valencia("confirmado", suyo) });
    const segundaConPuesto = todas(conPuesto).filter((x) => x.min.min >= desde - 5);
    expect(segundaConPuesto.slice(0, 2).map((x) => [x.de, x.cafeina_mg])).toEqual([
      ["propio", 100],
      ["propio", 100],
    ]);
    expect(todas(conPuesto).some((x) => x.de === "carrera")).toBe(true);
    expect(conPuesto.cafeina.total_mg).toBe(200);
    invariantes(conPuesto, 240);

    // Sin haberla probado: ni un miligramo, y su gel de cafeína a «también llevas».
    const sinProbar = tomas({ ...e, respuestas: { ...CARLA, cafeina_quiere: "si", cafeina_probada: "no" } });
    expect(todas(sinProbar).every((x) => x.cafeina_mg === 0)).toBe(true);
    expect(sinProbar.tambien_llevas).toEqual([1]);
  });
});

describe("ritmos distintos sobre el mismo maratón", () => {
  it("8 · lenta (5 h 30): más tomas, dentro de la banda, ninguna en los últimos 15 min", () => {
    const t = tomas(entrada({ respuestas: { tiempo_objetivo_min: 330 }, productos: [NARANJA] }));
    expect(t.estado).toBe("plan");
    expect(numeroDeTomas(t)).toBe(8);
    expect(t.tramos[0]!.conseguido_g_h).toBeGreaterThanOrEqual(30);
    invariantes(t, 330);
  });

  it("9 · rápida (2 h 50): menos tomas, el mismo ritmo de hidratos", () => {
    const t = tomas(entrada({ respuestas: { tiempo_objetivo_min: 170 }, productos: [NARANJA] }));
    expect(numeroDeTomas(t)).toBe(4);
    expect(t.tramos[0]!.ritmo_objetivo_g_h).toBe(45);
    expect(t.tramos[0]!.conseguido_g_h).toBeGreaterThanOrEqual(30);
    invariantes(t, 170);
  });

  it("10 · media rápida (1 h 25): banda media, pocas tomas y ninguna en los últimos 15 min", () => {
    const t = tomas(entrada({ distancia: "half_marathon", respuestas: { tiempo_objetivo_min: 85 }, productos: [NARANJA] }));
    expect(t.estado).toBe("plan");
    expect(numeroDeTomas(t)).toBe(2);
    invariantes(t, 85);
  });

  it("11 · el minuto en rango por la banda de la meta (marca reciente) y el km a 0,5", () => {
    // Con la banda de 1 min por defecto el rango de una toma cabe en sus 5 min; con 10 min, se ve.
    const t = tomas(entrada({ respuestas: { marca_distancia: "media", marca_s: 6300 }, productos: [NARANJA], parametros: { R7: { banda_objetivo_s: 600 } } }));
    for (const x of todas(t)) {
      expect(x.min.max).toBeGreaterThanOrEqual(x.min.min);
      expect(x.min.min % 5).toBe(0);
      expect((x.km! * 2) % 1).toBe(0);
    }
    expect(todas(t).some((x) => x.min.max > x.min.min)).toBe(true);
  });
});

describe("la puerta: sin tomas", () => {
  it("12 · menos de 45 min: «nada»; de 45 a 75: «poco»; sin tiempo: «sin_tiempo»; sin productos: «sin_productos»", () => {
    expect(tomas(entrada({ distancia: "10k", respuestas: { tiempo_objetivo_min: 40 }, productos: [NARANJA] })).estado).toBe("nada");
    expect(tomas(entrada({ distancia: "10k", respuestas: { tiempo_objetivo_min: 60 }, productos: [NARANJA] })).estado).toBe("poco");
    expect(tomas(entrada({ distancia: null, productos: [NARANJA] })).estado).toBe("sin_tiempo");
    const sin = tomas(entrada({ respuestas: CARLA }));
    expect(sin).toMatchObject({ estado: "sin_productos", tramos: [], llevar: [] });
  });

  it("13 · sin tomas, lo que da la carrera se pinta igual", () => {
    const puntos = [{ tramo: "carrera" as const, km: "5 (geles)", da: ["geles"], productos: [{ ref: refDe("geles", "gel de naranja", 1, "confirmado", false), producto: NARANJA }] }];
    const t = tomas(entrada({ distancia: "10k", respuestas: { tiempo_objetivo_min: 60 }, productos: [NARANJA], puntos }));
    expect(t.estado).toBe("poco");
    expect(t.carrera.length).toBeGreaterThan(0);
  });
});

describe("la cafeína (decisión del dueño 29-nov: sí/no + probada, segunda mitad, tope 200 mg en toda la carrera)", () => {
  const base = { respuestas: CARLA, productos: [NARANJA, CAFE_25] };

  it("14 · sin cafeína («no»): el gel con cafeína no se usa y va a «también llevas», con su aviso y su motivo", () => {
    const e = entrada({ ...base, respuestas: { ...CARLA, cafeina_quiere: "no", cafeina_probada: "si" } });
    const plan = planDelInforme(e);
    expect(todas(plan.tomas).every((x) => x.cafeina_mg === 0)).toBe(true);
    expect(plan.tomas.cafeina).toMatchObject({ aplica: false, motivo: "no_quiere", desde_min: null, total_mg: 0 });
    expect(plan.tomas.tambien_llevas).toEqual([1]);
    expect(plan.tomas.avisos).toContain("producto_con_cafeina_sin_permiso");
    expect(plan.cafeina.aplica).toBe(false);
    expect(plan.calendario.flatMap((d) => d.eventos.map((x) => x.clave))).not.toContain("cafeina");
  });

  it("15 · la quiere pero no la ha probado: no hay cafeína en ningún sitio", () => {
    const plan = planDelInforme(entrada({ ...base, respuestas: { ...CARLA, cafeina_quiere: "si", cafeina_probada: "no" } }));
    expect(plan.tomas.cafeina.motivo).toBe("no_probada");
    expect(todas(plan.tomas).every((x) => x.cafeina_mg === 0)).toBe(true);
    expect(diaD(plan, { hora_salida: "08:15", logistica: null, fuentes: {} })!.filas.map((f) => f.clave)).not.toContain("cafeina");
  });

  it("16 · menor de edad, aunque diga sí y sí: sin cafeína", () => {
    const plan = planDelInforme(entrada({ ...base, respuestas: { ...CARLA, ...SI }, adulto: false }));
    expect(plan.tomas.cafeina).toMatchObject({ aplica: false, motivo: "menor" });
    expect(todas(plan.tomas).every((x) => x.cafeina_mg === 0)).toBe(true);
  });

  it("17 · sin las respuestas: «sin_respuesta», y la toma de antes de la salida tampoco", () => {
    const plan = planDelInforme(entrada(base));
    expect(plan.tomas.cafeina.motivo).toBe("sin_respuesta");
    expect(plan.cafeina.antes_mg_max).toBe(0);
  });

  it("18 · el tope de 200 mg es de toda la carrera: con geles de 100 mg, dos como mucho y nada antes de la salida", () => {
    const fuerte = delCatalogo(3, "gel", 25, 100);
    const plan = planDelInforme(entrada({ respuestas: { tiempo_objetivo_min: 330, ...SI }, productos: [fuerte, NARANJA] }));
    expect(plan.tomas.cafeina.total_mg).toBeLessThanOrEqual(200);
    expect(todas(plan.tomas).filter((x) => x.producto === 0).length).toBeLessThanOrEqual(2);
    expect(plan.cafeina.antes_mg_max).toBe(200 - plan.tomas.cafeina.total_mg);
    if (plan.tomas.cafeina.total_mg === 200) {
      expect(plan.calendario.flatMap((d) => d.eventos.map((x) => x.clave))).not.toContain("cafeina");
      expect(diaD(plan, { hora_salida: "08:15", logistica: null, fuentes: {} })!.filas.map((f) => f.clave)).not.toContain("cafeina");
    }
  });

  it("19 · un producto con más de 200 mg nunca sale; uno con la cafeína sin dato, tampoco (no se sabe cuánta lleva)", () => {
    const t = tomas(entrada({ respuestas: { ...CARLA, ...SI }, productos: [libre("gel", 30, 250), delCatalogo(4, "gel", 30, null), NARANJA] }));
    expect(todas(t).every((x) => x.producto === 2)).toBe(true);
    expect(t.avisos).toEqual(expect.arrayContaining(["cafeina_por_encima_del_tope", "cafeina_sin_dato"]));
    expect(t.tambien_llevas).toEqual([0, 1]);
  });

  it("20 · el tope lo cambia el entrenador (R11.mg_max_toma) y el inicio también (TM.cafeina_desde_fraccion)", () => {
    const parametros: ParametrosDelEntrenador = { R11: { mg_max_toma: 50 }, TM: { cafeina_desde_fraccion: 0.75 } };
    const plan = planDelInforme(entrada({ ...base, respuestas: { ...CARLA, ...SI }, parametros }));
    expect(plan.tomas.cafeina.total_mg).toBeLessThanOrEqual(50);
    expect(plan.tomas.cafeina.desde_min).toBe(180);
    for (const x of todas(plan.tomas).filter((y) => y.cafeina_mg > 0)) expect(x.min.min).toBeGreaterThanOrEqual(175);
  });
});

describe("lo que no cuenta, y lo que no llega", () => {
  it("21 · la bebida propia no entra en el reparto (P1): se lista con su aviso y no se lleva por el plan", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [libre("bebida", 30, 0, "Mi isotónica"), NARANJA] }));
    expect(t.tambien_llevas).toEqual([0]);
    expect(t.avisos).toContain("bebida_no_cuenta");
    expect(todas(t).every((x) => x.producto === 1)).toBe(true);
    expect(t.llevar.map((l) => l.producto)).toEqual([1]);
  });

  it("22 · un producto del catálogo sin verificar no cuenta: «escribe las cifras de tu paquete»", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [delCatalogo(5, "gel", 30, 0, { verificado: false })] }));
    expect(t.estado).toBe("sin_productos");
    expect(t.avisos).toContain("producto_sin_verificar");
    expect(t.tambien_llevas).toEqual([0]);
  });

  it("23 · productos que no llegan: «no_llega» con las dos cifras, sin añadir ningún producto", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [libre("gominola", 6)] }));
    expect(t.estado).toBe("plan");
    expect(t.avisos).toContain("no_llega");
    expect(t.tramos[0]!.conseguido_g_h).toBeLessThan(t.tramos[0]!.banda_g_h.min);
    expect(t.productos).toHaveLength(1);
    expect(todas(t).every((x) => x.producto === 0 && x.g === 6)).toBe(true);
  });

  it("24 · un solo producto, con cafeína: nada en la primera mitad, y no llega", () => {
    const t = tomas(entrada({ respuestas: { ...CARLA, ...SI }, productos: [CAFE_25] }));
    expect(todas(t).every((x) => x.min.min >= 105)).toBe(true);
    // La previa es un gel SIN cafeína: con solo el de cafeína, no hay.
    expect(t.previa).toBeNull();
    expect(t.avisos).toContain("no_llega");
    expect(t.cafeina.total_mg).toBeLessThanOrEqual(200);
  });

  it("25 · un solo producto sin cafeína: todas las tomas con él y una sola línea en «llevar»", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [libre("gel", 22)] }));
    expect(new Set(todas(t).map((x) => x.producto))).toEqual(new Set([0]));
    expect(t.llevar).toEqual([{ producto: 0, unidades: numeroDeTomas(t) + 1 }]);
  });

  it("26 · dos geles sin cafeína: en rotación, por el orden en que los eligió (la previa, la primera)", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [NARANJA, libre("gel", 30)] }));
    expect([t.previa!.producto, ...todas(t).map((x) => x.producto)].slice(0, 4)).toEqual([0, 1, 0, 1]);
  });

  it("27 · manda el techo de R1: un producto grande espera (aviso «hueco_largo») y nunca pasa del máximo", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [libre("gel", 50)] }));
    expect(t.avisos).toContain("hueco_largo");
    expect(t.tramos[0]!.conseguido_g_h).toBeLessThanOrEqual(60);
  });

  it("28 · la barrita en la carrera a pie no se reparte (P10): «también llevas»", () => {
    const t = tomas(entrada({ respuestas: CARLA, productos: [libre("barrita", 40), NARANJA] }));
    expect(t.tambien_llevas).toEqual([0]);
    expect(todas(t).every((x) => x.producto === 1)).toBe(true);
  });

  it("29 · los parámetros de TM los cambia el entrenador: primera toma, punto de la banda, reserva", () => {
    const parametros: ParametrosDelEntrenador = { TM: { primera_toma_min: 30, punto_de_la_banda: 0, reserva_unidades: 0 } };
    const t = tomas(entrada({ respuestas: CARLA, productos: [NARANJA], parametros }));
    expect(todas(t)[0]!.min.min).toBeGreaterThanOrEqual(30);
    expect(t.tramos[0]!.ritmo_objetivo_g_h).toBe(30);
    expect(t.llevar[0]!.unidades).toBe(numeroDeTomas(t));
  });
});

/*
 * EL CASO DE LA MEDIA DE SEVILLA (dueño, 6-dic): 3 h, agua en los km 5 · 10 · 15 · 18,5, cuatro geles
 * de 50 g (dos con 80 mg), sí + sí y la banda alta (60–90 g/h). Antes salían 20 · 60 · 100 · 140 min,
 * todas lejos del agua, la cafeína a la 1:40 y la 2:20 y 40 mg sueltos antes de la salida.
 */
describe("la Media de Sevilla (6-dic): previa, junto al agua y la cafeína a tiempo", () => {
  const GEL = (n: number, mg: number) => delCatalogo(20 + n, "gel", 50, mg, { marca: "Marca", nombre: `Gel ${n}` });
  const sevilla = (cambios: Partial<EntradaDeLasReglas> = {}) =>
    entrada({
      distancia: "half_marathon",
      fecha: "2026-12-13",
      hora_salida: "09:00",
      hoy: "2026-12-06",
      respuestas: { tiempo_objetivo_min: 180, hidratos_entreno_g_h: "mas_de_60", ...SI } as EntradaDeLasReglas["respuestas"],
      productos: [GEL(1, 0), GEL(2, 0), GEL(3, 80), GEL(4, 80)],
      puntos: [{ tramo: "carrera", km: "5; 10; 15; 18,5", da: ["agua"] }],
      ...cambios,
    });

  it("gel a −10′; luego en los km 5, 10 y 15, todos junto al agua, con la cafeína en el 10 y el 15 (160 mg)", () => {
    const plan = planDelInforme(sevilla());
    const t = plan.tomas;
    const [tr] = t.tramos;
    expect(tr!.banda_g_h).toEqual({ min: 60, max: 90 });
    expect(t.previa).toEqual({ min_antes: 10, producto: 0, g: 50, cafeina_mg: 0 });
    expect(tr!.tomas.map((x) => [x.km, x.cafeina_mg, x.agua?.km ?? null])).toEqual([
      [5, 0, 5],
      [10, 80, 10],
      [15, 80, 15],
    ]);
    expect(t.cafeina.total_mg).toBe(160);
    // La previa cuenta en la banda: 4 × 50 g en 3 h ≈ 67 g/h, sin pasar del máximo.
    expect(tr!.conseguido_g_h).toBeGreaterThanOrEqual(63);
    expect(tr!.conseguido_g_h).toBeLessThanOrEqual(67);
    expect(t.avisos).toEqual([]);
    // D5: quedan 40 mg y su gel con cafeína más pequeño es de 80: sin fila de cafeína antes de la salida.
    expect(plan.cafeina.antes_mg_max).toBe(0);
    expect(diaD(plan, { hora_salida: "09:00", logistica: null, fuentes: {} })!.filas.map((f) => f.clave)).not.toContain("cafeina");
    invariantes(t, 180);
  });

  it("F1 sin la previa: las cuatro tomas junto al agua, sin perder gramos", () => {
    const t = tomas(sevilla({ parametros: { TM: { toma_previa_min: 0 } } }));
    expect(t.previa).toBeNull();
    const [tr] = t.tramos;
    expect(tr!.tomas).toHaveLength(4);
    expect(tr!.tomas.every((x) => !!x.agua)).toBe(true);
    expect(tr!.conseguido_g_h).toBe(67);
    // D1: ninguna cafeína a menos de 45 min de la meta.
    for (const x of tr!.tomas.filter((m) => m.cafeina_mg > 0)) expect(x.min.max).toBeLessThanOrEqual(180 - 45);
  });

  it("la isotónica también es un puesto de agua (un criterio: `daAgua`)", () => {
    const t = tomas(sevilla({ puntos: [{ tramo: "carrera", km: "5; 10; 15; 18,5", da: ["isotónica"] }] }));
    expect(t.tramos[0]!.tomas.every((x) => !!x.agua)).toBe(true);
  });

  it("D5: si lo que queda llega a su gel con cafeína más pequeño, la fila se queda", () => {
    const plan = planDelInforme(sevilla({ productos: [GEL(1, 0), GEL(2, 0), GEL(3, 80), GEL(4, 80), GEL(5, 25)] }));
    expect(plan.cafeina.antes_mg_max).toBe(200 - plan.tomas.cafeina.total_mg);
    expect(plan.cafeina.antes_mg_max).toBeGreaterThanOrEqual(25);
  });

  it("la toma previa solo desde `TM.toma_previa_desde_duracion_min` de carrera", () => {
    const corta = tomas(sevilla({ respuestas: { tiempo_objetivo_min: 85, ...SI } as EntradaDeLasReglas["respuestas"] }));
    expect(corta.previa ?? null).toBeNull();
  });
});

describe("triatlón (70.3): bici en minutos, carrera a pie en km", () => {
  const e = entrada({
    distancia: "70.3",
    deporte: "triathlon",
    metros: { natacion: 1900, bici: 90000, carrera: 21100 },
    respuestas: { tiempo_objetivo_min: 360, hidratos_entreno_g_h: "mas_de_60" },
    productos: [libre("barrita", 40, 0, "Mi barrita"), NARANJA],
  });

  it("30 · dos tramos; la barrita solo en la bici; las propias de la bici sin km y en minutos de bici", () => {
    const t = tomas(e);
    expect(t.tramos.map((x) => x.tramo)).toEqual(["bici", "carrera"]);
    const [bici, carrera] = t.tramos;
    expect(bici!.banda_g_h).toEqual({ min: 60, max: 90 });
    expect(carrera!.banda_g_h).toEqual({ min: 30, max: 60 });
    expect(bici!.tomas.every((x) => x.km === null)).toBe(true);
    expect(bici!.tomas[0]!.min.min).toBe(20);
    expect(bici!.tomas.some((x) => x.producto === 0)).toBe(true);
    expect(carrera!.tomas.every((x) => x.producto === 1 && x.km !== null)).toBe(true);
    expect(t.tambien_llevas).toEqual([]);
    for (const tr of t.tramos) expect(tr.conseguido_g_h).toBeLessThanOrEqual(tr.banda_g_h.max);
  });

  it("31 · determinista: la misma entrada da la misma salida", () => {
    expect(tomas(e)).toEqual(tomas(e));
    const v = entrada({ respuestas: { ...CARLA, ...SI }, productos: [NARANJA, CAFE_25], puntos: valencia("confirmado") });
    expect(planDelInforme(v)).toEqual(planDelInforme(v));
  });
});

describe("lo que sale de las tomas hacia el validador y la IA", () => {
  const t = tomas(entrada({ respuestas: CARLA, productos: [NARANJA, libre("gel", 25, 0, "Gel de Juan 666555444")], puntos: valencia("confirmado") }));

  it("32 · marcas permitidas: solo las de los datos; la prosa de la IA y de las reglas, ninguna", () => {
    const marcas = marcasDeLasTomas(t);
    expect(marcas).toEqual(["Enervit"]);
    const ctx = { hayCarga: true, hayPrevision: false };
    expect(buscarFrasesProhibidas("Toma tu gel de Enervit en el km 25,8.", ctx).map((r) => r.clave)).toContain("marca_comercial");
    expect(buscarFrasesProhibidas("Toma tu gel de Enervit en el km 25,8.", { ...ctx, marcasPermitidas: marcas })).toEqual([]);
    expect(buscarFrasesProhibidas("Mejor Enervit que Maurten.", { ...ctx, marcasPermitidas: marcas }).map((r) => r.fragmento)).toEqual(["maurten"]);
  });

  it("33 · la IA no ve nombres, marcas, la entrada libre ni el texto oficial", () => {
    const ia = JSON.stringify(tomasParaLaIA(t));
    for (const x of ["Enervit", "Liquid Gel", "Juan", "666555444", "naranja", "https://"]) expect(ia).not.toContain(x);
    expect(tomasParaLaIA(t).tramos).toEqual(t.tramos);
    // Tampoco el producto ni el sabor de la variante (migración 20261129160000).
    const conVariante = { ...t, productos: t.productos.map((p) => ({ ...p, producto: "Carbo Gel Secreto", sabor: "mandarina" })) };
    const ia2 = JSON.stringify(tomasParaLaIA(conVariante));
    expect(ia2).not.toContain("Carbo Gel Secreto");
    expect(ia2).not.toContain("mandarina");
  });

  it("34 · lo material de las tomas no depende del orden ni de los minutos; los productos, sí", () => {
    expect(resumenMaterialDeLasTomas(t)).toEqual(resumenMaterialDeLasTomas(structuredClone(t)));
    const movidas = { ...t, tramos: t.tramos.map((x) => ({ ...x, tomas: x.tomas.map((m) => ({ ...m, min: { min: m.min.min + 5, max: m.min.max + 5 } })) })) };
    expect(resumenMaterialDeLasTomas(movidas)).toEqual(resumenMaterialDeLasTomas(t));
    const otra = tomas(entrada({ respuestas: CARLA, productos: [libre("gel", 22)] }));
    expect(resumenMaterialDeLasTomas(otra)).not.toEqual(resumenMaterialDeLasTomas(t));
    expect(resumenMaterialDeLasTomas(undefined)).toBeNull();
  });
});
