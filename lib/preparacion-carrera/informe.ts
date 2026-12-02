/**
 * ORIGINAL desde el motor único (D9: nace en entrenos-online); `entrenos-atleta/
 * lib/preparacion-carrera/informe.ts` es su ESPEJO idéntico (`npm run
 * espejo:check` del atleta): Nexo lo necesita por sus formatos.
 *
 * DE UNA CARRERA DEL CATÁLOGO Y UNAS RESPUESTAS A LAS CIFRAS DEL INFORME
 * (`cifrasDelInforme`) y sus marcadores (`marcadoresDelPlan`). Puro: la fecha
 * de hoy, el clima y si es mayor de edad entran como datos. Todos los números
 * del informe salen de aquí; los textos (por reglas y de la IA) los escribe
 * ENCIMA el motor (`motor/redaccion.ts`) y no cambian ninguno.
 *
 * Lo llaman el motor (`motor/preparar.ts`) y la página del informe (los
 * formatos `fmt*`). Las cifras de los bloques del 28-nov (el día D por
 * horas, la luz y el material) salen de `dia-d.ts`, `luz.ts` y `material.ts`;
 * van en `cifras` y NO a la IA (`cifrasParaLaIA`, motor/redaccion.ts). Qué
 * cambió entre versiones es de `cambiosEntreVersiones` (motor/ciclo.ts).
 */

import { diaD } from "./dia-d";
import { luzDeLaCarrera } from "./luz";
import { lineasDelMapaDe } from "./mapa/plano";
import { decodificarTrazado } from "./mapa/trazado";
import { materialDelInforme } from "./material";
import type { CifrasDelInforme, ClimaDelInforme, EntradaDelCatalogo, RespuestasDelFormulario } from "./modelo";
import { CLAVES_DE_SECCION, tituloDe, type ClaveDeSeccion } from "./motor/secciones";
import { planDelInforme, type ClaveDeEvento, type PlanDelInforme } from "./plan";
import { fmtEntre, fmtReloj } from "./rango";
import type { ProductoDelPlan } from "./productos";
import {
  cargaConMiPeso,
  PARAMETROS_POR_DEFECTO,
  parametrosCon,
  PESO_DE_LA_CALCULADORA,
  type EntradaDeLasReglas,
  type Parametros,
  type ParametrosDelEntrenador,
  type ProductoDelPuesto,
  type Rango,
} from "./reglas";
import { numeroDeTomas } from "./tomas";

/* ── Formatos (un sitio: los usa también la página del informe) ──────────── */

const coma = (x: number, dec = 0) => x.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: dec });

/** {min: 30, max: 60} → «30–60 g/h»; lo que se escribe igual tras redondear, una vez («4 g/kg»): `fmtEntre`. */
export const fmtRango = (r: Rango, unidad: string, dec = 0) => fmtEntre(coma(r.min, dec), coma(r.max, dec), unidad);

/** 12 345 s → «3 h 25 min»; menos de una hora, «58 min». */
export function fmtDuracion(segundos: number): string {
  const min = Math.round(segundos / 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")} min`;
}

/** 312 s/km → «5:12 /km». */
export function fmtRitmo(s_km: number): string {
  const s = Math.round(s_km);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} /km`;
}

/** {rapido: 311, lento: 326} → «5:11–5:26 /km» (iguales, «5:11 /km»). */
export function fmtRangoDeRitmo(r: { rapido: number; lento: number }): string {
  return fmtEntre(fmtRitmo(r.rapido).replace(" /km", ""), fmtRitmo(r.lento).replace(" /km", ""), "/km");
}

/** La banda del plan, ± (s): «±1 min», «±30 s», «±1 min 30 s». */
export function fmtMargen(segundos: number): string {
  const t = Math.round(Math.abs(segundos));
  const [m, s] = [Math.floor(t / 60), t % 60];
  return `±${[m > 0 ? `${m} min` : "", s > 0 || m === 0 ? `${s} s` : ""].filter(Boolean).join(" ")}`;
}

/** Una hora de reloj: «1:05:30» o «45:10» (vive en `rango.ts`, que no importa nada; aquí, para los pintores de siempre). */
export { fmtReloj } from "./rango";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** «2027-02-21» → «domingo 21 de febrero de 2027». */
export function fmtFecha(iso: string | null, conAnio = true, conDia = true): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "fecha por confirmar";
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const dia = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${conDia ? `${DIAS_SEMANA[dia]} ` : ""}${d} de ${MESES[m - 1]}${conAnio ? ` de ${y}` : ""}`;
}

export const fmtDia = (dia: number) => (dia === 0 ? "D-0" : `D${dia}`);

/* ── Entrada de las reglas ───────────────────────────────────────────────── */

/** El tiempo TÍPICO del mes (catálogo) como clima del informe; null si no hay. */
export function climaTipicoDelInforme(e: Pick<EntradaDelCatalogo, "clima_tipico" | "fuentes">): ClimaDelInforme | null {
  const c = e.clima_tipico;
  if (!c || (c.aire_max_c === null && c.aire_min_c === null && c.agua_c === null)) return null;
  return {
    origen: "tipico",
    aire_max_c: c.aire_max_c ?? null,
    aire_min_c: c.aire_min_c ?? null,
    agua_c: c.agua_c ?? null,
    humedad_pct: c.humedad_pct ?? null,
    viento_kmh: c.viento_kmh ?? null,
    wbgt_c: null,
    consultado_at: null,
    fuente: e.fuentes["clima_tipico"] ?? c.nota ?? null,
  };
}

export interface DatosDelInforme {
  carrera: EntradaDelCatalogo;
  respuestas: RespuestasDelFormulario;
  /** La previsión (D-7) o null: entonces, lo típico del mes. */
  prevision: ClimaDelInforme | null;
  adulto: boolean | null;
  hoy: string;
  parametros?: ParametrosDelEntrenador | null;
  /** Lo que eligió la persona (`respuestas.productos`), resuelto contra el catálogo (lo resuelve el motor). */
  productos?: ProductoDelPlan[];
  /** Lo que da la carrera (`avituallamientos.productos_ref`), resuelto; va a los puestos cuyo `da` coincide. */
  productos_de_la_carrera?: ProductoDelPuesto[];
}

const mismoDa = (a: string, b: string) => a.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase() === b.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export function entradaDeLasReglas(d: DatosDelInforme): EntradaDeLasReglas {
  const c = d.carrera;
  return {
    distancia: c.distancia,
    deporte: c.deporte,
    fecha: c.fecha,
    hora_salida: c.hora_salida,
    metros: {
      natacion: c.recorrido.natacion?.distancia_m ?? null,
      bici: c.recorrido.bici?.distancia_m ?? null,
      carrera: c.recorrido.carrera?.distancia_m ?? null,
    },
    puntos: (c.avituallamientos?.puntos ?? []).map((x) => {
      const da = x.da ?? [];
      const productos = (d.productos_de_la_carrera ?? []).filter((p) => da.some((y) => mismoDa(y, p.ref.da)));
      return productos.length > 0 ? { tramo: x.tramo, km: x.km, da, productos } : { tramo: x.tramo, km: x.km, da };
    }),
    respuestas: d.respuestas,
    clima: d.prevision ?? climaTipicoDelInforme(c),
    adulto: d.adulto,
    hoy: d.hoy,
    parametros: d.parametros ?? null,
    ...(d.productos ? { productos: d.productos } : {}),
    oleadas: c.logistica?.cajones?.oleadas ?? [],
    recorrido_a_pie: recorridoAPie(c.extra),
  };
}

/** La carrera a pie del catálogo (la misma línea y perfil del mapa, `lineasDelMapaDe`) para el plan de ritmo. */
function recorridoAPie(extra: unknown): EntradaDeLasReglas["recorrido_a_pie"] {
  const l = lineasDelMapaDe(extra).carrera;
  if (!l) return null;
  return { perfil: l.perfil ?? [], trazado: decodificarTrazado(l.trazado), vueltas: l.vueltas };
}

/* ── Las cifras ──────────────────────────────────────────────────────────── */

export interface CifrasYPlan {
  cifras: CifrasDelInforme;
  plan: PlanDelInforme;
  clima: ClimaDelInforme | null;
}

export function cifrasDelInforme(d: DatosDelInforme): CifrasYPlan {
  const e = entradaDeLasReglas(d);
  const plan = planDelInforme(e, d.carrera.avituallamientos?.productos ?? null);
  const avisos: string[] = [...plan.avisos];
  if (d.carrera.lat === null || d.carrera.lon === null) avisos.push("sin_coordenadas");
  const c = d.carrera;
  const t = plan.ritmo.tiempo_s;
  const duracion = t ? { min: t.rapido / 60, max: t.lento / 60 } : plan.duracion.min ? { min: plan.duracion.min, max: plan.duracion.min } : null;
  const luz = luzDeLaCarrera({
    fecha: c.fecha,
    pais: c.pais,
    salida: c.logistica?.salida ?? null,
    sede: { lat: c.lat, lon: c.lon },
    // La llegada a meta, desde SU salida (la de su oleada).
    hora_salida: plan.salida?.hora ?? c.hora_salida,
    duracion_min: duracion,
  });
  return {
    clima: e.clima,
    plan,
    cifras: {
      duracion_estimada_min: plan.duracion.min,
      hidratos_g_h: plan.hidratos.g_h,
      hidratacion: { banda: plan.bebida.banda, motivo: plan.bebida.motivo },
      sodio: { banda: plan.sodio.banda, motivo: plan.sodio.motivo },
      clima: e.clima,
      avisos,
      plan,
      dia_d: diaD(plan, c),
      luz,
      material: materialDelInforme(c, plan, e.clima),
    },
  };
}

/* ── Los marcadores (los números que la IA no escribe: los pone el código) ── */

/**
 * Cada marcador `{{nombre}}` y su texto. La IA solo puede usar estos; el
 * validador rechaza cualquier otro y cualquier cifra suelta (CHECKLIST H-02).
 */
export function marcadoresDelPlan(plan: PlanDelInforme, carrera: Pick<EntradaDelCatalogo, "nombre" | "fecha" | "ciudad" | "hora_salida">): Record<string, string> {
  const m: Record<string, string> = {
    carrera: carrera.nombre,
    fecha: fmtFecha(carrera.fecha),
  };
  if (carrera.ciudad) m.sede = carrera.ciudad;
  // En el informe, {{hora_salida}} es SU salida (la de su oleada): nunca la primera oleada para todos.
  const suya = plan.salida?.hora ?? carrera.hora_salida;
  if (suya) m.hora_salida = suya;
  const o = plan.salida?.oleada;
  if (o) {
    m.oleada = String(o.n);
    m.marca_oleada = o.marca_desde && o.marca_hasta ? `${o.marca_desde}–${o.marca_hasta}` : o.marca_hasta ? `hasta ${o.marca_hasta}` : `desde ${o.marca_desde ?? ""}`.trim();
  }
  if (plan.salida?.oficial && plan.salida.oficial !== suya) m.hora_oficial = plan.salida.oficial;
  if (plan.duracion.min) m.duracion = fmtDuracion(plan.duracion.min * 60);
  if (plan.hidratos.g_h) m.hidratos = fmtRango(plan.hidratos.g_h, "g/h");
  if (plan.hidratos.por_tramo?.bici) m.hidratos_bici = fmtRango(plan.hidratos.por_tramo.bici, "g/h");
  if (plan.hidratos.por_tramo?.carrera) m.hidratos_carrera = fmtRango(plan.hidratos.por_tramo.carrera, "g/h");
  if (plan.bebida.banda) m.banda_bebida = plan.bebida.banda;
  if (plan.sodio.banda) m.banda_sodio = plan.sodio.banda;
  if (plan.intestino.aplica && plan.intestino.desde_dia !== null) m.dia_intestino = fmtDia(plan.intestino.desde_dia);
  if (plan.afinamiento.dias) m.dias_afinamiento = fmtRango(plan.afinamiento.dias, "días");
  m.recorte_volumen = `${plan.afinamiento.recorte_volumen_pct} %`;
  if (plan.carga.aplica) m.horas_carga = fmtRango(plan.carga.horas, "h");
  if (plan.ritmo.tiempo_s) m.tiempo_previsto = fmtEntre(fmtReloj(plan.ritmo.tiempo_s.rapido), fmtReloj(plan.ritmo.tiempo_s.lento));
  if (plan.ritmo.tramos[0]) m.ritmo = fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km);
  // EL MARGEN DEL PLAN (R7.banda_objetivo_s): la meta ± esto. No confundir con `incertidumbre` (QA 2-dic, el v8 de Carla).
  if (plan.ritmo.tiempo_s) {
    const banda = Math.round((plan.ritmo.tiempo_s.lento - plan.ritmo.tiempo_s.rapido) / 2);
    if (banda > 0) m.margen = fmtMargen(banda);
  }
  // Lo que falla CUALQUIER predicción de maratón (Vickers 2016): no es el margen del plan.
  if (plan.ritmo.incertidumbre_min) m.incertidumbre = `±${plan.ritmo.incertidumbre_min} min`;
  if (plan.calor.aplica && plan.calor.desde_dia !== null) m.dia_calor = fmtDia(plan.calor.desde_dia);
  // La de antes de la salida: lo que deja el tope de la carrera tras las tomas (P3 + P4).
  const antes = plan.cafeina.antes_mg_max ?? plan.cafeina.mg_max_toma;
  if (plan.cafeina.aplica && antes > 0) m.cafeina = `hasta ${antes} mg`;
  const t = plan.tomas;
  if (t?.estado === "plan") {
    m.tomas_n = String(numeroDeTomas(t));
    m.tomas_g_h = t.tramos.map((x) => `${x.conseguido_g_h} g/h`).join(" · ");
    if (t.cafeina.desde_km !== null) m.cafeina_desde_km = `km ${coma(t.cafeina.desde_km, 1)}`;
  }
  if (plan.clima.origen !== "prevision" && plan.dias_hasta_la_carrera !== null && plan.dias_hasta_la_carrera >= 7) m.dia_prevision = "7 días antes de la carrera";
  return m;
}

/* ── Los títulos (los pinta el informe de Nexo) ─────────────────────────── */

/**
 * El título de cada sección en el informe personal. NO es una lista propia:
 * sale de `SECCIONES` (motor/secciones.ts, el único sitio), para el pintor
 * del informe de Nexo hasta que pase a leer `tituloDe` directamente.
 */
export const TITULOS_DE_SECCION = Object.fromEntries(CLAVES_DE_SECCION.map((k) => [k, tituloDe(k, "personal")])) as Record<ClaveDeSeccion, string>;

/* ── El calendario, en palabras (las pinta el informe) ───────────────────── */

/** Lo que hay que hacer un día del calendario, por reglas. */
export function textoDelEvento(clave: ClaveDeEvento, plan: PlanDelInforme, carrera: Pick<EntradaDelCatalogo, "hora_salida">): string {
  switch (clave) {
    case "intestino_empieza":
      return `Empieza a practicar en tiradas largas los hidratos de carrera${plan.intestino.subir_hasta_gh ? `, subiendo hasta ${plan.intestino.subir_hasta_gh} g/h` : ""}; al menos ${plan.intestino.dias_min} días.`;
    case "calor_empieza":
      return `Si no entrenas ya con calor: sesiones de ${fmtRango(plan.calor.min_sesion, "min")} en las horas de calor, ${fmtEntre(String(plan.calor.dias.min), String(plan.calor.dias.ideal), "días")}.`;
    case "calor_termina":
      return "Última sesión con calor.";
    case "afinamiento_empieza":
      return plan.afinamiento.dias
        ? `Empieza el afinamiento (entre ${fmtDia(-plan.afinamiento.dias.max)} y ${fmtDia(-plan.afinamiento.dias.min)}): −${plan.afinamiento.recorte_volumen_pct} % de volumen, misma intensidad.`
        : "Empieza el afinamiento.";
    case "prevision":
      return "Tu informe se rehace con la previsión real del tiempo.";
    case "carga_empieza":
      return `Empieza la carga: ${textoDeLaCarga(plan.carga)}.`;
    case "carga_ultimo_dia":
      return "Último día de carga; cena temprana y conocida.";
    case "nada_nuevo":
      return "Nada nuevo: ni comida, ni bebida, ni material.";
    case "comida_previa": {
      const c = plan.comida_previa;
      return `Comida previa: ${c.g ? fmtRango(c.g, "g de hidratos") : "rica en hidratos"}${c.desde && c.hasta ? `, entre las ${c.desde} y las ${c.hasta}` : `, ${fmtRango(c.horas, "h")} antes`}.`;
    }
    case "cafeina":
      return `Cafeína, si la usas: hasta ${plan.cafeina.antes_mg_max ?? plan.cafeina.mg_max_toma} mg unos ${plan.cafeina.minutos_antes} min antes.`;
    case "carrera": {
      const h = plan.salida?.hora ?? carrera.hora_salida;
      const o = plan.salida?.oleada;
      return h ? `Carrera: salida a las ${h}${o ? ` (oleada ${o.n})` : ""}.` : "Carrera.";
    }
  }
}

/* ── La carga y la comida previa, sin peso (R3 y R4, pc-reglas-1.2) ──────── */

/** «en cada comida, 120–180 g de hidratos, y 2–3 tentempiés de 25–50 g»; un plan de antes, su g/kg. */
export function textoDeLaCarga(c: PlanDelInforme["carga"]): string {
  if (!c.g_por_comida || !c.tentempies || !c.g_por_tentempie) return fmtRango(c.gkg_dia, "g de hidratos por kilo y día");
  return `en cada comida, ${fmtRango(c.g_por_comida, "g de hidratos")}, y ${fmtEntre(String(c.tentempies.min), String(c.tentempies.max))} tentempiés de ${fmtRango(c.g_por_tentempie, "g")} entre horas`;
}

/** «un plátano mediano (≈ 25 g)». */
export const textoDeLaRacion = (r: { racion: string; g: number }): string => `${r.racion} (≈ ${r.g} g)`;

/**
 * Los ejemplos de un momento (`en`): el desayuno se SUMA («…, … y …»); la comida
 * y entre horas son alternativas («… o …»).
 */
export function ejemplosDeRaciones(raciones: ReadonlyArray<{ racion: string; g: number; en: readonly string[] }> | undefined, en: "comida" | "desayuno" | "tentempie", max = 4): string | null {
  const l = (raciones ?? []).filter((r) => r.en.includes(en)).slice(0, max).map(textoDeLaRacion);
  if (l.length === 0) return null;
  return l.length === 1 ? l[0]! : `${l.slice(0, -1).join(", ")} ${en === "desayuno" ? "y" : "o"} ${l.at(-1)}`;
}

/**
 * La comida previa y la carga como filas «qué · cuánto» (sin peso: gramos por comida
 * y raciones de ejemplo), para la tabla que maquetan el A4 y Nexo en «Hidratos, bebida
 * y sodio». Una versión de antes de pc-reglas-1.2 (sin `g` ni `g_por_comida`) no da
 * filas: la pinta su tabla por peso.
 */
export function filasDeLaCargaYLaComidaPrevia(plan: Pick<PlanDelInforme, "carga" | "comida_previa">): Array<{ que: string; valor: string }> {
  const fuera: Array<{ que: string; valor: string }> = [];
  const conMayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const c = plan.comida_previa;
  if (c.g) {
    const cuando = c.desde && c.hasta ? fmtEntre(c.desde, c.hasta) : `${fmtRango(c.horas, "h")} antes`;
    fuera.push({ que: `Comida previa · ${cuando}`, valor: fmtRango(c.g, "g de hidratos") });
    const ej = ejemplosDeRaciones(c.raciones, "desayuno");
    if (ej) fuera.push({ que: "Por ejemplo", valor: conMayuscula(ej) });
  }
  const k = plan.carga;
  if (k.aplica && k.g_por_comida) {
    fuera.push({ que: `Carga · las ${fmtRango(k.horas, "h")} previas`, valor: conMayuscula(textoDeLaCarga(k)) });
    const comida = ejemplosDeRaciones(k.raciones, "comida");
    if (comida) fuera.push({ que: "Una comida", valor: conMayuscula(comida) });
    const entre = ejemplosDeRaciones(k.raciones, "tentempie");
    if (entre) fuera.push({ que: "Entre horas", valor: conMayuscula(entre) });
  }
  return fuera;
}

/* ── Con SU peso: la calculadora de Nexo y la tabla general por kilos (VALIDACION-PESO, 30-nov) ── */

/**
 * ¿Consta en la versión aprobada que es mayor de edad? R11 lo deja dicho en el
 * plan: `motivo` «menor» = no; `solo_si_adulto` = no consta. Una versión que no lo
 * trae, no consta. Sin constar, ni calculadora ni tabla por kilos (VALIDACION-PESO §5).
 */
export function constaQueEsAdulto(plan: Pick<PlanDelInforme, "cafeina">): boolean {
  return plan.cafeina?.motivo !== "menor" && plan.cafeina?.solo_si_adulto === false;
}

/**
 * Lo ÚNICO que recibe la calculadora: las bandas por kilo de la versión aprobada
 * (R3 solo si hay carga; R4 siempre) y cuándo es la comida previa. Nunca el peso
 * de la ficha (`USAR_PESO_DEL_ATLETA` = false).
 */
export interface BandasDeLaCalculadora {
  r3: { gkg_dia: Rango; horas: Rango; tentempies: Rango; g_por_tentempie: Rango } | null;
  r4: { gkg: Rango; cuando: string };
}

/** Las bandas de una versión, o `null` si no consta que es adulto o la versión es de antes de pc-reglas-1.2. */
export function bandasDeLaCalculadora(plan: Pick<PlanDelInforme, "carga" | "comida_previa" | "cafeina">): BandasDeLaCalculadora | null {
  if (!constaQueEsAdulto(plan)) return null;
  const c = plan.comida_previa;
  if (!c?.g) return null;
  const k = plan.carga;
  return {
    r3: k.aplica && k.g_por_comida && k.tentempies && k.g_por_tentempie ? { gkg_dia: k.gkg_dia, horas: k.horas, tentempies: k.tentempies, g_por_tentempie: k.g_por_tentempie } : null,
    r4: { gkg: c.gkg, cuando: c.desde && c.hasta ? fmtEntre(c.desde, c.hasta) : `${fmtRango(c.horas, "h")} antes` },
  };
}

/** Las bandas aprobadas encima de los parámetros por defecto (los topes, `rango_editable`, son los de siempre). */
export function parametrosDeLasBandas(b: BandasDeLaCalculadora): Parametros {
  return parametrosCon({
    ...(b.r3 ? { R3: { banda_gkg_dia: b.r3.gkg_dia, tentempies: b.r3.tentempies, g_por_tentempie: b.r3.g_por_tentempie } } : {}),
    R4: { banda_gkg: b.r4.gkg },
  });
}

/** Lo que se dice junto a la calculadora y a la tabla por kilos (TEXTOS.md §4.5, un sitio). */
export const TEXTOS_DE_LA_CALCULADORA = {
  campo: "Tu peso (kg)",
  aviso: "Tu peso no sale de este dispositivo. La cuenta se hace aquí, con la regla general por kilo que aprobó tu entrenador; no se envía, no se guarda y nadie lo ve.",
  derivacion: "Es orientativo: si tienes una enfermedad o un trastorno de la alimentación, consulta antes a tu médico o a un dietista-nutricionista.",
  fuera: `Escribe un peso entre ${PESO_DE_LA_CALCULADORA.min} y ${PESO_DE_LA_CALCULADORA.max} kg.`,
  tope: "Con el tope del informe para cada comida.",
} as const;

/** «Regla general por kilo de tu entrenador: carga, 8–10 g por kilo y día (DGE 2020; Jones 2026); comida previa, 1–4 g por kilo (DGE 2020).» */
export function textoDeLaReglaPorKilo(b: BandasDeLaCalculadora): string {
  const P = PARAMETROS_POR_DEFECTO;
  const carga = b.r3 ? `carga, ${fmtRango(b.r3.gkg_dia, "g por kilo y día")} (${P.R3.banda_gkg_dia.fuente}); ` : "";
  return `Regla general por kilo de tu entrenador: ${carga}comida previa, ${fmtRango(b.r4.gkg, "g por kilo")} (${P.R4.banda_gkg.fuente}).`;
}

/**
 * Las filas «qué · cuánto» con un peso (la calculadora): `null` si el peso no
 * vale (fuera de 35–150 kg). Puro: lo llama el NAVEGADOR con lo que escribe la persona.
 */
export function filasConMiPeso(pesoKg: number, b: BandasDeLaCalculadora): { filas: Array<{ que: string; valor: string }>; recortado: boolean } | null {
  const c = cargaConMiPeso(pesoKg, parametrosDeLasBandas(b));
  if (!c) return null;
  const filas: Array<{ que: string; valor: string }> = [];
  if (b.r3) {
    filas.push({ que: `Carga · cada día de las ${fmtRango(b.r3.horas, "h")} previas`, valor: fmtRango(c.r3, "g de hidratos") });
    filas.push({
      que: "Carga · en cada comida",
      valor: `${fmtRango(c.r3_por_comida, "g")}, y ${fmtEntre(String(b.r3.tentempies.min), String(b.r3.tentempies.max))} tentempiés de ${fmtRango(b.r3.g_por_tentempie, "g")} entre horas`,
    });
  }
  filas.push({ que: `Comida previa · ${b.r4.cuando}`, valor: fmtRango(c.r4, "g de hidratos") });
  return { filas, recortado: (b.r3 !== null && c.recortado.r3) || c.recortado.r4 };
}

/** Los pesos de ejemplo de la tabla general del A4 (VALIDACION-PESO §8.4). */
export const PESOS_DE_EJEMPLO = [50, 60, 70, 80, 90] as const;

export interface FilaPorKilos {
  peso_kg: number;
  /** Sin carga (prueba corta), `null`. */
  dia: string | null;
  comida: string | null;
  previa: string;
}

/**
 * LA TABLA GENERAL POR KILOS del A4 (juicio 29-nov: el papel no remite a una tabla
 * que no tiene): la regla del entrenador con pesos de ejemplo, no con el suyo. La
 * pinta el código, nunca la IA. Vacía si no consta que es adulto o la versión es de antes.
 */
export function tablaGeneralPorKilos(plan: Pick<PlanDelInforme, "carga" | "comida_previa" | "cafeina">): FilaPorKilos[] {
  const b = bandasDeLaCalculadora(plan);
  if (!b) return [];
  const P = parametrosDeLasBandas(b);
  return PESOS_DE_EJEMPLO.map((peso) => {
    const c = cargaConMiPeso(peso, P)!;
    return { peso_kg: peso, dia: b.r3 ? fmtRango(c.r3, "g") : null, comida: b.r3 ? fmtRango(c.r3_por_comida, "g") : null, previa: fmtRango(c.r4, "g") };
  });
}

/**
 * Los identificadores que NO son un autor: «PMID 20466803» daba «PMID 2046» (los cuatro
 * primeros dígitos pasaban por un año; juicio 30-nov, «Fuentes» del PDF de Carla).
 */
const NO_ES_AUTOR = new Set(["PMID", "PMCID", "PMC", "DOI", "ISBN", "URL"]);

/**
 * Las citas «Autor año» de UNA fuente: el autor (o la entidad: «ACSM», «IOC REDs») y un
 * año de cuatro cifras (19xx o 20xx) que no sigue con más cifras. Lo que no es eso
 * (un PMID, un DOI, un número) no sale: cada cita lleva autor y año, o no sale.
 */
export function citasDeLaFuente(fuente: string): string[] {
  const fuera: string[] = [];
  for (const m of fuente.matchAll(/(?<![\p{L}\d])([A-Z][\p{L}-]+(?: REDs)?) ((?:19|20)\d{2})(?![\d.\/-])/gu)) {
    if (!NO_ES_AUTOR.has(m[1]!.toUpperCase())) fuera.push(`${m[1]} ${m[2]}`);
  }
  return fuera;
}

/** Las fuentes de los parámetros de las reglas, sin repetir (el pie del informe: «citados al final»). */
export function referenciasDeLasReglas(): string[] {
  const fuera = new Set<string>();
  for (const [regla, bloque] of Object.entries(PARAMETROS_POR_DEFECTO)) {
    if (regla === "duracion" || regla === "AV" || regla === "TM") continue;
    for (const p of Object.values(bloque) as Array<{ fuente: string }>) {
      for (const c of citasDeLaFuente(p.fuente)) fuera.add(c);
    }
  }
  return [...fuera].sort((a, b) => a.localeCompare(b, "es"));
}
