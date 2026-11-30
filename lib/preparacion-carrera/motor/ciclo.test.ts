import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { entradaDelCatalogoDeFila, type CifrasDelInforme, type ClimaDelInforme, type EntradaDelCatalogo, type EntradasDelInforme, type SeccionDelInforme } from "../modelo";
import {
  cambioMaterial,
  cambiosEntreVersiones,
  comparacionConLaEntregada,
  conLaProsaAprobada,
  prosaNueva,
  decisionDeLaD7,
  textosCambiados,
  estaColgada,
  faseDeLaBandeja,
  MINUTOS_PARA_DAR_POR_PERDIDA,
  MODO_D7_POR_DEFECTO,
  textoDelFallo,
  versionAbierta,
  type ExpedienteParaLaFase,
  type VersionParaLaFase,
} from "./ciclo";
import { planDelInforme, type PlanDelInforme } from "../plan";
import type { ProductoDelPlan } from "../productos";
import type { EntradaDeLasReglas } from "../reglas";
import { prepararPorReglas, type EntradasDelMotor } from "./preparar";

/** El ciclo: estados, transiciones, la fase de la bandeja y la D-7 (MOTOR-UNICO §3). */

function carrera(): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({
    id: "cat-sevilla",
    ...fila,
    lat: m.sede.lat,
    lon: m.sede.lon,
    logistica: m.logistica,
    clima_tipico: { mes: "febrero", aire_max_c: 18, aire_min_c: 8, aire_medio_c: 13, agua_c: null, viento_kmh: 10, humedad_pct: 60, nota: null },
  });
}
const entradas = (o: Partial<EntradasDelMotor> = {}): EntradasDelMotor => ({
  carrera: carrera(),
  alcance: "personal",
  respuestas: { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300, hidratos_entreno_g_h: "30_a_60" },
  adulto: true,
  prevision: null,
  entorno: [],
  hoy: "2027-01-10",
  ...o,
});
const clima = (aire_max_c: number, wbgt_c: number): ClimaDelInforme => ({
  origen: "prevision",
  aire_max_c,
  aire_min_c: 8,
  agua_c: null,
  humedad_pct: 60,
  viento_kmh: 10,
  wbgt_c,
  consultado_at: null,
  fuente: "Open-Meteo",
});

describe("estados", () => {
  it("P-1 (29-nov): el personal propone «revisar» (la sola se marca a mano); la guía, sin D-7", () => {
    expect(MODO_D7_POR_DEFECTO).toEqual({ personal: "revisar", generico: "sin_d7" });
    // Lo mismo que la base cuando el entrenador no elige (la 39, `informe_aprobar`).
    const sql = readFileSync(path.resolve(__dirname, "../../../supabase/migrations/20261129150000_d7_revisar.sql"), "utf8");
    expect(sql).toMatch(/else 'revisar' end\), 'informe_aprobar'\)/);
    expect(sql).toMatch(/alter column d7_modo set default 'revisar'/);
  });
});

describe("faseDeLaBandeja (derivada)", () => {
  const exp = (o: Partial<ExpedienteParaLaFase> = {}): ExpedienteParaLaFase => ({
    estado: "pendiente",
    version_borrador: null,
    solicitado_at: "2026-11-30T21:14:00Z",
    entregado_at: null,
    aprobado_at: null,
    rechazado_at: null,
    ...o,
  });
  const v = (n: number, estado: VersionParaLaFase["estado"], o: Partial<VersionParaLaFase> = {}): VersionParaLaFase => ({ n, estado, motivo: "solicitud", aprobacion: null, ...o });

  it("del pedido a la entrega", () => {
    expect(faseDeLaBandeja(exp(), [])).toBe("solicitado");
    expect(faseDeLaBandeja(exp({ version_borrador: 1 }), [v(1, "generando")])).toBe("generando");
    expect(faseDeLaBandeja(exp({ version_borrador: 1 }), [v(1, "borrador")])).toBe("borrador");
    expect(faseDeLaBandeja(exp({ version_borrador: 1 }), [v(1, "en_revision")])).toBe("en_revision");
    expect(faseDeLaBandeja(exp({ estado: "listo", aprobado_at: "2026-12-02T18:40:00Z" }), [v(1, "aprobada", { aprobacion: "manual" })])).toBe("aprobado");
    expect(faseDeLaBandeja(exp({ estado: "listo", entregado_at: "2026-12-02T18:40:00Z" }), [v(1, "entregada", { aprobacion: "manual" })])).toBe("entregado");
  });

  it("la D-7: por revisar, o «salió sola» con visto bueno previo", () => {
    const entregado = exp({ estado: "listo", entregado_at: "2026-12-02T18:40:00Z" });
    expect(faseDeLaBandeja({ ...entregado, version_borrador: 2 }, [v(1, "sustituida"), v(2, "borrador", { motivo: "d7" })])).toBe("d7_por_revisar");
    expect(faseDeLaBandeja(entregado, [v(1, "sustituida"), v(2, "entregada", { motivo: "d7", aprobacion: "previa" })])).toBe("salio_sola");
  });

  it("D6: una petición nueva sobre lo entregado vuelve a «solicitado»; D12: el rechazo", () => {
    expect(faseDeLaBandeja(exp({ estado: "listo", entregado_at: "2026-12-02T18:40:00Z", solicitado_at: "2026-12-10T09:00:00Z" }), [v(1, "entregada")])).toBe("solicitado");
    expect(faseDeLaBandeja(exp({ rechazado_at: "2026-12-01T09:00:00Z" }), [])).toBe("rechazado");
    expect(faseDeLaBandeja(exp({ version_borrador: 1 }), [v(1, "error")])).toBe("error");
  });

  it("una versión en error no deja el expediente en «Error» si hay otra más nueva", () => {
    // v2 falló y v3 salió bien (y se entregó): aunque `version_borrador` siga en la 2, no hay error.
    const entregado = exp({ estado: "listo", entregado_at: "2026-12-03T10:00:00Z", aprobado_at: "2026-12-03T10:00:00Z", version_borrador: 2 });
    const vs = [v(1, "sustituida"), v(2, "error"), v(3, "entregada", { aprobacion: "manual" })];
    expect(versionAbierta(entregado, vs)).toBeNull();
    expect(faseDeLaBandeja(entregado, vs)).toBe("entregado");
    // …ni si la nueva es un borrador: manda el borrador.
    expect(faseDeLaBandeja(exp({ version_borrador: 2 }), [v(2, "error"), v(3, "borrador")])).toBe("borrador");
    expect(versionAbierta(exp({ version_borrador: 2 }), [v(2, "error"), v(3, "borrador")])?.n).toBe(3);
    // La última en error, sí.
    expect(faseDeLaBandeja(exp(), [v(1, "entregada"), v(2, "error")])).toBe("error");
  });
});

describe("cambiosEntreVersiones y cambioMaterial (D1)", () => {
  const entregada = prepararPorReglas(entradas());

  it("contra la ENTREGADA: lo mismo no cambia nada material", () => {
    const igual = prepararPorReglas(entradas({ hoy: "2027-02-14" }));
    const c = cambiosEntreVersiones(entregada, igual);
    expect(c.carrera_cambio).toBe(false);
    expect(cambioMaterial(c)).toEqual({ material: false, motivos: [] });
    expect(decisionDeLaD7("sola_si_no_cambia", false)).toBe("salir_sola");
  });

  it("la previsión fresca con las mismas bandas no es material; con calor, sí", () => {
    const fresca = prepararPorReglas(entradas({ hoy: "2027-02-14", prevision: clima(15, 12) }));
    const c1 = cambiosEntreVersiones(entregada, fresca);
    expect(c1.clima).toBe("prevision");
    expect(cambioMaterial(c1).material).toBe(false);
    const calor = prepararPorReglas(entradas({ hoy: "2027-02-14", prevision: clima(30, 26) }));
    const c2 = cambiosEntreVersiones(entregada, calor);
    const m = cambioMaterial(c2);
    expect(m.material).toBe(true);
    expect(m.motivos).toEqual(expect.arrayContaining(["hidratacion"]));
    expect(decisionDeLaD7("sola_si_no_cambia", m.material)).toBe("por_revisar");
  });

  it("la organización cambia la hora de salida o los avituallamientos: material", () => {
    const otra = { ...carrera(), hora_salida: "09:00" };
    const c = cambiosEntreVersiones(entregada, prepararPorReglas(entradas({ carrera: otra, hoy: "2027-02-14" })));
    expect(c).toMatchObject({ carrera_cambio: true, carrera_campos: ["hora_salida"] });
    expect(cambioMaterial(c).motivos).toContain("carrera_cambio");
  });

  it("los avisos que salen solos con el tiempo no son materiales; un conflicto, sí", () => {
    const c = { clima: "tipico" as const, carrera_cambio: false, avisos_nuevos: ["carrera_en_menos_de_28_dias"] };
    expect(cambioMaterial(c).material).toBe(false);
    expect(cambioMaterial(c, { conflictos: 1 }).motivos).toEqual(["conflictos"]);
    expect(cambioMaterial({ ...c, avisos_nuevos: ["calor_previsto"] }).motivos).toEqual(["avisos_nuevos"]);
  });

  it("los modos: revisar siempre revisa; sin D-7 no se rehace", () => {
    expect(decisionDeLaD7("revisar", false)).toBe("por_revisar");
    expect(decisionDeLaD7("sin_d7", true)).toBe("no_rehacer");
  });

  it("con algo pendiente posterior a lo entregado, o enmiendas tocadas después, no sale sola", () => {
    expect(decisionDeLaD7("sola_si_no_cambia", false, { pendientePosterior: true })).toBe("por_revisar");
    expect(decisionDeLaD7("sola_si_no_cambia", false, { editadasDespues: true })).toBe("por_revisar");
    expect(decisionDeLaD7("sola_si_no_cambia", false, { editadasDespues: false, pendientePosterior: false })).toBe("salir_sola");
    expect(decisionDeLaD7("sin_d7", false, { pendientePosterior: true })).toBe("no_rehacer");
  });
});

/*
 * QA 29-nov (guía de Mallorca): v1 entregada con un texto, v2 con otro y las
 * mismas cifras; la revisión decía «Cambios frente a v1: ninguno» porque solo
 * miraba `cambios` (claves de cifras). Ahora se comparan los TEXTOS de cada
 * sección y los bloques de cifras pintados.
 */
describe("comparacionConLaEntregada: los textos de cada sección y las cifras", () => {
  const entregada = prepararPorReglas(entradas({ alcance: "generico" }));
  const conTexto = (clave: string, texto: string) => entregada.secciones.map((s) => (s.clave === clave ? { ...s, texto } : s));

  it("misma estructura: ni textos ni cifras", () => {
    const c = comparacionConLaEntregada(entregada, entregada);
    expect(c.textos).toEqual([]);
    expect(c.bloques).toEqual([]);
  });

  it("otra prosa con las mismas cifras: dice QUÉ secciones cambiaron de texto (lo que antes salía «ninguno»)", () => {
    const prueba = entregada.secciones.find((s) => s.clave === "prueba")!;
    const ahora = { ...entregada, secciones: conTexto("prueba", `${prueba.texto}

La natación es en el mar.`) };
    const c = comparacionConLaEntregada(entregada, ahora);
    expect(c.textos).toEqual([{ clave: "prueba", titulo: prueba.titulo, cambio: "texto" }]);
    expect(c.bloques).toEqual([]);
    expect(cambioMaterial(c.cifras).material).toBe(false); // una prosa nueva no frena la D-7 (D1)
  });

  it("solo espacios distintos no es un cambio de texto; ocultar o mostrar, sí", () => {
    const prueba = entregada.secciones.find((s) => s.clave === "prueba")!;
    expect(textosCambiados(entregada.secciones, conTexto("prueba", `  ${prueba.texto.replace(/ /g, "  ")}
`))).toEqual([]);
    const oculta = entregada.secciones.map((s) => (s.clave === "entorno" ? { ...s, visible: false } : s));
    expect(textosCambiados(entregada.secciones, oculta)).toEqual([expect.objectContaining({ clave: "entorno", cambio: "oculta" })]);
    expect(textosCambiados(oculta, entregada.secciones)).toEqual([expect.objectContaining({ clave: "entorno", cambio: "mostrada" })]);
  });

  it("las cifras pintadas: el tiempo de la previsión cuenta, cuándo se consultó no", () => {
    const fresca = prepararPorReglas(entradas({ alcance: "generico", hoy: "2027-02-14", prevision: clima(15, 12) }));
    expect(comparacionConLaEntregada(entregada, fresca).bloques).toContain("clima");
    const misma = { ...fresca, cifras: { ...fresca.cifras, clima: { ...fresca.cifras.clima!, consultado_at: "2027-02-15T08:00:00Z" } } };
    expect(comparacionConLaEntregada(fresca, misma).bloques).not.toContain("clima");
  });
});

describe("las tomas en la D-7 (NUTRICION-TOMAS §8)", () => {
  const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const gel = (n: number | null, hidratos_g: number): ProductoDelPlan => ({
    origen: n === null ? "libre" : "catalogo",
    producto_id: n === null ? null : ID(n),
    marca: n === null ? null : "Enervit",
    nombre: n === null ? null : `Gel ${n}`,
    tipo: "gel",
    unidad_ml: null,
    unidad_g: null,
    hidratos_g,
    cafeina_mg: 0,
    sodio_mg: null,
    sodio_origen: "sin_dato",
    verificado: true,
    fuente_url: null,
    verificado_at: null,
    certeza: null,
  });
  const entrada = (productos: ProductoDelPlan[]): EntradaDeLasReglas => ({
    distancia: "marathon",
    deporte: "run",
    fecha: "2026-12-06",
    hora_salida: "08:15",
    metros: { natacion: null, bici: null, carrera: null },
    puntos: [],
    respuestas: { tiempo_objetivo_min: 240 },
    clima: null,
    adulto: true,
    hoy: "2026-11-29",
    productos,
  });
  const version = (plan: PlanDelInforme | Omit<PlanDelInforme, "tomas">) => ({
    entradas: { clima: null } as unknown as EntradasDelInforme,
    cifras: { plan, avisos: [] } as unknown as CifrasDelInforme,
  });
  const conGel = planDelInforme(entrada([gel(1, 30)]));
  const otroGel = planDelInforme(entrada([gel(null, 22)]));
  const sinProductos = planDelInforme(entrada([]));
  const { tomas: _t, ...deAntes } = sinProductos;
  void _t;

  it("cambiar los productos es material; la misma entrada, no", () => {
    expect(cambioMaterial(cambiosEntreVersiones(version(conGel), version(conGel))).motivos).not.toContain("tomas");
    expect(cambioMaterial(cambiosEntreVersiones(version(conGel), version(otroGel))).motivos).toContain("tomas");
  });

  it("una entregada de antes del 29-nov (sin tomas): solo es material si la nueva reparte o da cafeína", () => {
    expect(cambioMaterial(cambiosEntreVersiones(version(deAntes), version(sinProductos))).motivos).not.toContain("tomas");
    expect(cambioMaterial(cambiosEntreVersiones(version(deAntes), version(conGel))).motivos).toContain("tomas");
  });
});

/* ── P-1 (29-nov): la D-7 sale sola SOLO con el texto aprobado ─────────────── */

type Sec = SeccionDelInforme;
const sec = (clave: Sec["clave"], texto: string, origen: Sec["origen"], marcadores: string[] = []): Sec => ({ clave, titulo: clave, texto, fuentes: [], origen, visible: true, marcadores });

describe("prosaNueva: la prosa de la IA que no es la aprobada es material", () => {
  it("una sección de la IA con otro texto, o una que era de la IA y ya no dice lo mismo; las reglas y el entrenador no", () => {
    const antes = [sec("resumen", "Aprobado.", "ia"), sec("gestion", "Por reglas.", "reglas"), sec("nutricion", "Del entrenador.", "entrenador"), sec("prueba", "La IA.", "ia")];
    expect(prosaNueva(antes, antes)).toEqual([]);
    expect(prosaNueva(antes, [sec("resumen", "Otro de la IA.", "ia"), sec("gestion", "Otro por reglas.", "reglas"), sec("nutricion", "Del entrenador.", "entrenador"), sec("prueba", "Ahora reglas.", "reglas")])).toEqual([
      "resumen",
      "prueba",
    ]);
  });

  it("el tiempo cambia solo con la previsión (lo delegado): de la IA a reglas no cuenta; una oculta tampoco", () => {
    expect(prosaNueva([sec("tiempo", "Lo típico, dijo la IA.", "ia")], [sec("tiempo", "Previsión por reglas.", "reglas")])).toEqual([]);
    expect(prosaNueva([sec("resumen", "A.", "ia")], [{ ...sec("resumen", "B.", "ia"), visible: false }])).toEqual([]);
  });

  it("entra en `cambios` y en `cambioMaterial` (motivo `prosa_nueva`), solo si las dos traen secciones", () => {
    const v = { entradas: { respuestas: {} } as EntradasDelInforme, cifras: null };
    const c = cambiosEntreVersiones({ ...v, secciones: [sec("resumen", "A.", "ia")] }, { ...v, secciones: [sec("resumen", "B.", "ia")] });
    expect(c.prosa_nueva).toEqual(["resumen"]);
    expect(cambioMaterial(c)).toMatchObject({ material: true, motivos: ["prosa_nueva"] });
    expect(cambiosEntreVersiones(v, { ...v, secciones: [sec("resumen", "B.", "ia")] }).prosa_nueva).toBeUndefined();
    expect(decisionDeLaD7("sola_si_no_cambia", cambioMaterial(c).material)).toBe("por_revisar");
  });
});

describe("conLaProsaAprobada: sin IA, con el texto aprobado", () => {
  const entregada = [sec("resumen", "Aprobado: {{x}} puesto.", "ia", ["ritmo"]), sec("prueba", "Sin cifras, aprobado.", "ia"), sec("tiempo", "Lo típico.", "ia"), sec("gestion", "Reglas viejas.", "reglas")];
  const porReglas = [sec("resumen", "Reglas nuevas.", "reglas", ["ritmo"]), sec("prueba", "Reglas.", "reglas"), sec("tiempo", "Previsión.", "reglas"), sec("gestion", "Reglas nuevas.", "reglas")];

  it("copia lo de la IA si sus marcadores valen lo mismo; el tiempo y lo de las reglas se quedan por reglas", () => {
    const m = { ritmo: "5:00–5:10 /km" };
    const fuera = conLaProsaAprobada(porReglas, entregada, m, m);
    expect(fuera.map((s) => [s.clave, s.texto, s.origen])).toEqual([
      ["resumen", "Aprobado: {{x}} puesto.", "ia"],
      ["prueba", "Sin cifras, aprobado.", "ia"],
      ["tiempo", "Previsión.", "reglas"],
      ["gestion", "Reglas nuevas.", "reglas"],
    ]);
    expect(prosaNueva(entregada, fuera)).toEqual([]);
  });

  it("si cambió un marcador que usó, no la copia: queda por reglas y `prosaNueva` lo cuenta (a revisión)", () => {
    const fuera = conLaProsaAprobada(porReglas, entregada, { ritmo: "5:00–5:10 /km" }, { ritmo: "5:05–5:15 /km" });
    expect(fuera[0]).toMatchObject({ texto: "Reglas nuevas.", origen: "reglas" });
    expect(prosaNueva(entregada, fuera)).toEqual(["resumen"]);
  });
});

describe("la generación que no acaba (30-nov)", () => {
  const ahora = new Date("2026-11-30T17:45:00Z");
  const g = (creada_at: string | null, estado: "generando" | "error" = "generando") => ({ estado, creada_at });

  it("colgada: generando más de N minutos (10 por defecto); sin fecha o en otro estado, no", () => {
    expect(MINUTOS_PARA_DAR_POR_PERDIDA).toBe(10);
    expect(estaColgada(g("2026-11-30T17:20:12Z"), ahora)).toBe(true);
    expect(estaColgada(g("2026-11-30T17:40:00Z"), ahora)).toBe(false);
    expect(estaColgada(g("2026-11-30T17:40:00Z"), ahora, 3)).toBe(true);
    expect(estaColgada(g(null), ahora)).toBe(false);
    expect(estaColgada(g("2026-11-30T17:20:12Z", "error"), ahora)).toBe(false);
  });

  it("la bandeja, con reloj, la cuenta como fallida («error»); sin reloj, como siempre", () => {
    const e = { estado: "listo" as const, version_borrador: 4, solicitado_at: "2026-11-30T17:20:00Z", entregado_at: "2026-11-29T19:00:00Z", aprobado_at: null, rechazado_at: null };
    const vs = [{ n: 4, estado: "generando" as const, motivo: "solicitud" as const, aprobacion: null, creada_at: "2026-11-30T17:20:12Z" }];
    expect(faseDeLaBandeja(e, vs)).toBe("generando");
    expect(faseDeLaBandeja(e, vs, ahora)).toBe("error");
    expect(faseDeLaBandeja(e, vs, new Date("2026-11-30T17:22:00Z"))).toBe("generando");
  });

  it("el motivo de la fallida, en llano (los códigos de generarVersion y de la base)", () => {
    expect(textoDelFallo("abandonada")).toMatch(/a medias/);
    expect(textoDelFallo("demasiado_grande:cifras:17210:16384")).toBe("El informe no cabe en la base: «cifras» ocupa 17 KB y el tope es 16 KB.");
    expect(textoDelFallo("guardar:informes_carrera_versiones_cifras_check")).toBe("La base no la guardó (informes_carrera_versiones_cifras_check).");
    expect(textoDelFallo("sin_productos_del_catalogo")).toBe("No se pudieron leer los productos del catálogo.");
    expect(textoDelFallo(null)).toBe("Falló sin motivo apuntado.");
    expect(textoDelFallo("otra_cosa")).toBe("Falló (otra_cosa).");
  });
});
