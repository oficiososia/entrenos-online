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
import { fmtEntre, fmtTiempoFinal } from "./rango";
import type { ProductoDelPlan } from "./productos";
import { ATRIBUCION_USDA, cargaConMiPeso, PESO_DE_LA_CALCULADORA, type BandasDeLaCalculadora } from "./carga-de-hidratos";
import {
  PARAMETROS_POR_DEFECTO,
  parametrosCon,
  type ComidaDelDia,
  type DespuesDeMeta,
  type EntradaDeLasReglas,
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

/** Una hora de reloj: «1:05:30» o «45:10»; y el tiempo final, «2:59–3:01» (viven en `rango.ts`, que no importa nada; aquí, para los pintores de siempre). */
export { fmtReloj, fmtTiempoFinal } from "./rango";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** «2026-12-13» → «diciembre»; null sin fecha legible. */
export function mesDeLaFecha(iso: string | null | undefined): string | null {
  const m = iso && /^\d{4}-(\d{2})-\d{2}$/.exec(iso);
  return m ? (MESES[Number(m[1]) - 1] ?? null) : null;
}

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

/**
 * El tiempo TÍPICO del mes (catálogo) como clima del informe; null si no hay. Solo el
 * del MES DE LA CARRERA (3-dic: la media de Sevilla pasó de febrero al 13-dic): un
 * típico guardado para otra fecha es el de otra estación, y entonces no hay típico.
 */
export function climaTipicoDelInforme(e: Pick<EntradaDelCatalogo, "clima_tipico" | "fuentes" | "fecha">): ClimaDelInforme | null {
  const c = e.clima_tipico;
  if (!c || (c.aire_max_c === null && c.aire_min_c === null && c.agua_c === null)) return null;
  const mes = mesDeLaFecha(e.fecha);
  if (mes && c.mes && c.mes.trim().toLowerCase() !== mes) return null;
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
  if (plan.carga.aplica) m.horas_carga = plan.carga.horas_de_carga ? `${plan.carga.horas_de_carga} h` : fmtRango(plan.carga.horas, "h");
  // La meta CON el margen del plan (R7.banda_objetivo_s) ya dentro: el rango es la única forma de
  // decirlo (QA 4-dic: «2:59:00–3:01:00 ±1 min»). No hay un `{{margen}}` aparte que lo repita.
  if (plan.ritmo.tiempo_s) m.tiempo_previsto = fmtTiempoFinal(plan.ritmo.tiempo_s);
  if (plan.ritmo.tramos[0]) m.ritmo = fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km);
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
        ? `Empieza a soltar (el «afinamiento», entre ${fmtDia(-plan.afinamiento.dias.max)} y ${fmtDia(-plan.afinamiento.dias.min)}): un ${plan.afinamiento.recorte_volumen_pct} % menos de kilómetros, a la misma intensidad.`
        : "Empieza a soltar: menos kilómetros, la misma intensidad (el «afinamiento»).";
    case "prevision":
      return "Tu informe se rehace con la previsión real del tiempo.";
    case "carga_empieza":
      return plan.carga.horas_de_carga ? `Empieza la carga de hidratos: ${textoDeLaCarga(plan.carga)}.` : `Empieza la carga: ${textoDeLaCarga(plan.carga)}.`;
    case "carga_ultimo_dia":
      return plan.carga.cena_adelantada ? `Último día de carga; cena conocida, a las ${plan.carga.cena_adelantada}.` : "Último día de carga; cena temprana y conocida.";
    case "nada_nuevo":
      return "Nada nuevo: ni comida, ni bebida, ni material.";
    case "comida_previa": {
      const c = plan.comida_previa;
      if (c.nombre !== undefined) {
        // pc-reglas-1.4: el desayuno a su hora y sus gramos; en una prueba corta, sin cifra.
        if (!c.g) return "Desayuno: lo de siempre, ligero, 2 o 3 horas antes.";
        return `${c.nombre === "desayuno" ? "Desayuno" : `Comida previa (${c.nombre === "media_manana" ? "media mañana" : c.nombre})`}${c.desde ? ` a las ${c.desde}` : ", unas 3 h antes"}: unos ${fmtRango(c.g, "g de hidratos")}.`;
      }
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

/* ── La carga y el desayuno del día D (R3 y R4, pc-reglas-1.4) ──────────── */

/*
 * LA SECCIÓN «TU CARGA DE HIDRATOS, COMIDA A COMIDA» (docs/investigacion/carga-de-hidratos-
 * decisiones.md §7): sus cifras salen de `carga-de-hidratos.ts` y sus textos, de aquí, UN sitio
 * para el informe personal (informe-carrera.tsx: el A4, Nexo y la revisión del entrenador), la
 * calculadora de Nexo y el chat. Voz de Borja, en primera persona. La IA no la redacta ni
 * cambia sus cifras (VALIDACION-PLAN-COMIDAS C6). Palabras: «carga de hidratos», «reparto
 * orientativo», «ejemplos»; nunca «dieta», «menú» ni «plan nutricional» (C9).
 */

/** Las líneas fijas (decisiones §7.3 y §7.4, con las palabras del dueño del 3-dic). Las ⚖ las pide la validación legal. */
export const TEXTOS_DE_LA_CARGA = {
  titulo: "Tu carga de hidratos, comida a comida",
  titulo_sin_carga: "La víspera y el desayuno de la carrera",
  /** La columna de las ideas de cada comida (mejora 5, 4-dic): lo que son esos gramos en la cocina. Un sitio: el A4, Nexo, la calculadora y el chat. */
  columna_ejemplos: "Equivale, por ejemplo, a",
  /** ⚖ C3. */
  ejemplos: "Son ejemplos para llegar a los gramos: cámbialos por lo que te siente bien. Los gramos son aproximados; manda la etiqueta.",
  /** ⚖ C2 (y neutra en sexo: «come más, no cambies solo unos alimentos por otros»). */
  suma: "Come más, no cambies solo unos alimentos por otros: estos hidratos van además de lo que ya comes. El resto de cada comida, como siempre.",
  fibra: {
    toda_la_carga:
      "Estos días, lo blanco y refinado: arroz y pasta blancos, pan blanco, patata sin piel. Deja para después de la carrera las legumbres, lo integral, los frutos secos, la fruta desecada y la fruta con piel.",
    d1_y_desayuno:
      "El día antes y en el desayuno, lo blanco y refinado: arroz y pasta blancos, pan blanco, patata sin piel. Deja para después de la carrera las legumbres, lo integral, los frutos secos, la fruta desecada y la fruta con piel.",
  } as Partial<Record<string, string>>,
  beber: "Si no llegas comiendo, bébelo: zumo, bebida isotónica o un batido.",
  /** Sin cifra de kilos (decisión del dueño; C13). No va a menores. */
  bascula: "Puede que la báscula suba un poco estos días: es combustible con su agua, no grasa. No hace falta pesarse.",
  nada_nuevo: "Nada nuevo: lo que comas estos días, pruébalo antes de una tirada larga.",
  /** ⚖ LCD 5.1.a y 7.1: qué es y qué no es (TEXTOS §4.7, palabra por palabra), junto a la tabla y en el A4. */
  que_es:
    "El reparto de la carga es una guía orientativa con reglas generales que aprueba tu entrenador, a partir de tu hora de salida y de lo que nos contaste de tus entrenos. No es una consulta de nutrición.",
  /** ⚖ C12: junto a la tabla, también en el A4. */
  derivacion:
    "Es un reparto orientativo para una persona sana. Si tienes diabetes, una enfermedad digestiva o renal, una alergia o intolerancia a algún alimento, o un trastorno de la conducta alimentaria, no lo sigas sin hablarlo antes con tu médico o con un dietista-nutricionista.",
  nivel: {
    primera_vez: "Es tu primera vez en esta distancia: te dejo la parte baja. Ensaya un día así antes de una tirada larga.",
    sin_hidratos_en_entrenos: "Te dejo la parte baja: aún no tomas hidratos en tus entrenos largos.",
    sin_respuestas: "Te dejo la parte baja de la carga.",
    poco_volumen: "Te dejo la parte baja de la carga.",
    repite_y_toma_hidratos: "Ya tomas hidratos en tus entrenos y repites distancia: te pongo la parte alta.",
    fijado: null,
  } as Record<string, string | null>,
  liquido: "Queda poco margen: mejor líquido o casi.",
  nervios: "Si los nervios no te dejan comer, tómatelo en batido o zumo.",
  corta: "Desayuna lo de siempre, ligero, 2 o 3 horas antes.",
  primera_oleada: "Cuento con la primera oleada; si la tuya es más tarde, retrásalo lo mismo.",
} as const;

const NOMBRE_DE_LA_COMIDA: Record<ComidaDelDia, string> = { desayuno: "Desayuno", media_manana: "Media mañana", comida: "Comida", merienda: "Merienda", cena: "Cena" };
const VERBO_DE_LA_COMIDA: Record<ComidaDelDia, string> = { desayuno: "Desayuna", media_manana: "Come algo", comida: "Come", merienda: "Merienda", cena: "Cena" };
const LA_COMIDA: Record<ComidaDelDia, string> = { desayuno: "el desayuno", media_manana: "la media mañana", comida: "la comida", merienda: "la merienda", cena: "la cena" };

/** ¿Es una versión con la carga comida a comida (pc-reglas-1.4 o después)? */
export const cargaComidaAComida = (plan: Pick<PlanDelInforme, "carga">): boolean => plan.carga.nivel !== undefined;

/** El día de la semana de la carrera + `dia` («viernes»), o null sin fecha. */
function diaDeLaSemana(fecha: string | null | undefined, dia: number): string | null {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const [y, m, d] = fecha.split("-").map(Number) as [number, number, number];
  return DIAS_SEMANA[new Date(Date.UTC(y, m - 1, d + dia)).getUTCDay()]!;
}

/** «Viernes (D-2)»; sin fecha, «D-2». */
export function etiquetaDelDia(fecha: string | null | undefined, dia: number): string {
  const nombre = diaDeLaSemana(fecha, dia);
  return nombre ? `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} (${fmtDia(dia)})` : fmtDia(dia);
}

/** «media hora» o «45 min». */
const fmtMinutos = (min: number) => (min === 30 ? "media hora" : fmtDuracion(min * 60));

/** Una fila de la tabla de la carga (y del desayuno del día D, la última). */
export interface FilaDeLaSeccionDeLaCarga {
  dia: string;
  hora: string;
  comida: string;
  g: string;
  /** Los dos ejemplos (se pintan uno debajo del otro, el segundo con «o»). */
  ejemplos: string[];
}

export interface SeccionDeLaCarga {
  titulo: string;
  /** La línea de decisión y la del nivel (o la de «sin carga»). */
  decision: string[];
  /** Solo adultos (C10): las comidas de la carga y, la última, el desayuno del día D. */
  filas: FilaDeLaSeccionDeLaCarga[];
  /** Sin tabla (menores, o sin carga): el total y ejemplos, o el desayuno, como «qué · cuánto». */
  generales: Array<{ que: string; valor: string }>;
  /** Las líneas del desayuno del día D (§7.4). */
  desayuno: string[];
  /** Las líneas fijas debajo (§7.3), en su orden. */
  lineas: string[];
  /** La atribución de USDA, si hay raciones. */
  atribucion: string | null;
}

const ejemplosEnUno = (l: readonly string[] | undefined) => (l ?? []).join(" o ");

/**
 * Las líneas del desayuno del día D (§7.4). `sinGramos`: con la calculadora de Nexo, los gramos
 * del desayuno van en SU fila de la tabla (que se ajusta con su peso): la línea no repite una cifra
 * que se quedaría quieta.
 */
function lineasDelDesayuno(plan: Pick<PlanDelInforme, "comida_previa" | "salida">, sinGramos = false): string[] {
  const c = plan.comida_previa;
  const fuera: string[] = [];
  if (!c.g) {
    fuera.push(TEXTOS_DE_LA_CARGA.corta);
  } else {
    const nombre = c.nombre ?? "desayuno";
    const cuando = c.desde && c.margen_min ? `a las ${c.desde}, ${fmtDuracion(c.margen_min * 60)} antes de tu salida` : "unas 3 h antes de tu salida";
    fuera.push(sinGramos ? `${VERBO_DE_LA_COMIDA[nombre]} ${cuando}, con poca grasa y poca fibra.` : `${VERBO_DE_LA_COMIDA[nombre]} ${cuando}: unos ${fmtRango(c.g, "g")} de hidratos, con poca grasa y poca fibra.`);
    if (c.liquido) fuera.push(TEXTOS_DE_LA_CARGA.liquido);
    if (c.hora_minima) fuera.push(`No te pongo el despertador antes de las ${c.hora_minima}: por eso el desayuno es más pequeño.`);
    fuera.push(TEXTOS_DE_LA_CARGA.nervios);
  }
  if (c.nada_solido_desde && c.sin_comer_antes_de_nadar_min) fuera.push(`Nada sólido desde las ${c.nada_solido_desde}: ${fmtMinutos(c.sin_comer_antes_de_nadar_min)} antes de tu salida al agua.`);
  if (plan.salida && plan.salida.oleadas.length > 1 && !plan.salida.oleada) fuera.push(TEXTOS_DE_LA_CARGA.primera_oleada);
  return fuera;
}

/**
 * LA SECCIÓN para pintar (A4, revisión del entrenador): la decisión, la tabla comida a comida
 * (solo adultos), las líneas del desayuno y las fijas. `null` en una versión de antes de
 * pc-reglas-1.4 (la pinta `filasDeUnaVersionAnterior`). `fecha`, la de la carrera (los días).
 * `conCalculadora` (Nexo): los gramos del desayuno no se repiten en su línea (están en la tabla).
 */
export function seccionDeLaCarga(
  plan: Pick<PlanDelInforme, "carga" | "comida_previa" | "duracion" | "salida">,
  fecha: string | null | undefined,
  { conCalculadora = false }: { conCalculadora?: boolean } = {},
): SeccionDeLaCarga | null {
  if (!cargaComidaAComida(plan)) return null;
  const k = plan.carga;
  const c = plan.comida_previa;
  const T = plan.duracion.min;
  const decision: string[] = [];
  const filas: FilaDeLaSeccionDeLaCarga[] = [];
  const generales: Array<{ que: string; valor: string }> = [];
  const lineas: string[] = [];
  const conEjemplos = (k.aplica && ((k.comidas?.length ?? 0) > 0 || !!k.ejemplos_generales)) || (c.ejemplos?.length ?? 0) > 0;

  if (k.aplica && k.horas_de_carga) {
    const duracion = T ? `Tu carrera dura ${T >= 120 ? "unas" : "alrededor de"} ${fmtDuracion(T * 60)}` : "Tu carrera es larga";
    const desde = k.inicio ? `, desde ${LA_COMIDA[k.inicio.comida]} del ${diaDeLaSemana(fecha, k.inicio.dia) ?? fmtDia(k.inicio.dia)}${k.inicio.hora ? `, a las ${k.inicio.hora}` : ""}` : "";
    decision.push(`${duracion}: carga hidratos las ${k.horas_de_carga} h antes de la salida${desde}.`);
    const nivel = TEXTOS_DE_LA_CARGA.nivel[k.motivo_nivel ?? ""] ?? null;
    if (nivel) decision.push(nivel);
  } else {
    const umbral = PARAMETROS_POR_DEFECTO.R3.umbral_min.valor;
    decision.push(
      `Tu carrera dura menos de ${umbral === 90 ? "hora y media" : fmtDuracion(umbral * 60)}: no hace falta cargar. El día antes, come como un día de entreno, con hidratos en cada comida, y en la cena no estrenes nada.`,
    );
  }

  const desayunoEnLaTabla = k.aplica && k.reparto === true && (k.comidas?.length ?? 0) > 0;
  if (desayunoEnLaTabla) {
    for (const f of k.comidas!) {
      filas.push({ dia: etiquetaDelDia(fecha, f.dia), hora: f.hora ?? "—", comida: NOMBRE_DE_LA_COMIDA[f.comida], g: fmtRango(f.g, "g"), ejemplos: [...(f.ejemplos ?? [])] });
    }
    if (c.g) filas.push({ dia: etiquetaDelDia(fecha, 0), hora: c.desde ?? "—", comida: NOMBRE_DE_LA_COMIDA[c.nombre ?? "desayuno"], g: fmtRango(c.g, "g"), ejemplos: [...(c.ejemplos ?? [])] });
  } else {
    if (k.aplica && k.g_dia) {
      generales.push({ que: `Cada día de carga · las ${k.horas_de_carga} h previas`, valor: `Unos ${fmtRango(k.g_dia, "g")} de hidratos, repartidos entre tus comidas y algo entre horas` });
      if (k.ejemplos_generales?.comida.length) generales.push({ que: "En una comida, por ejemplo", valor: ejemplosEnUno(k.ejemplos_generales.comida) });
      if (k.ejemplos_generales?.entre_horas.length) generales.push({ que: "Entre horas, por ejemplo", valor: ejemplosEnUno(k.ejemplos_generales.entre_horas) });
    }
    if (c.g) generales.push({ que: `${NOMBRE_DE_LA_COMIDA[c.nombre ?? "desayuno"]} del día de la carrera${c.desde ? ` · ${c.desde}` : ""}`, valor: `${fmtRango(c.g, "g")}: ${ejemplosEnUno(c.ejemplos)}` });
  }

  if (conEjemplos) lineas.push(TEXTOS_DE_LA_CARGA.ejemplos);
  if (k.aplica) {
    lineas.push(TEXTOS_DE_LA_CARGA.suma);
    const fibra = TEXTOS_DE_LA_CARGA.fibra[k.poca_fibra ?? "toda_la_carga"];
    if (fibra) lineas.push(fibra);
    lineas.push(TEXTOS_DE_LA_CARGA.beber);
    // La báscula, no a un menor (EIPD R-02: nada de foco en el peso).
    if (k.reparto) lineas.push(TEXTOS_DE_LA_CARGA.bascula);
    lineas.push(TEXTOS_DE_LA_CARGA.nada_nuevo);
  }
  if (conEjemplos) lineas.push(TEXTOS_DE_LA_CARGA.que_es, TEXTOS_DE_LA_CARGA.derivacion);

  return {
    titulo: k.aplica ? TEXTOS_DE_LA_CARGA.titulo : TEXTOS_DE_LA_CARGA.titulo_sin_carga,
    decision,
    filas,
    generales,
    desayuno: lineasDelDesayuno(plan, conCalculadora && !!c.g),
    lineas,
    atribucion: conEjemplos ? `Raciones: ${ATRIBUCION_USDA}.` : null,
  };
}

/* ── Después de meta (R13, A7) ──────────────────────────────────────────── */

/*
 * LA SECCIÓN «DESPUÉS DE META» (docs/investigacion/despues-de-meta-evidencia.md; legal:
 * VALIDACION-BIBLIOTECAS §9, CB12; texto: TEXTOS §4.6). Voz de Borja. La pinta el código, nunca
 * la IA (C6): una línea general y las ideas de la biblioteca, sin cantidades, sin proteína, sin
 * cifras por kilo ni de bebida. A un menor o sin constar adulto, nada (X9).
 */
export interface SeccionDespuesDeMeta {
  titulo: string;
  lineas: string[];
}

const IDEAS_EN_LETRA: Record<number, string> = { 1: "una idea", 2: "dos ideas" };

/** «En la primera hora después de meta, come algo con hidratos y bebe según la sed. Si vuelves…». */
export function lineaDeDespuesDeMeta(d: Pick<DespuesDeMeta, "ventana_min" | "horas_recarga_rapida">): string {
  const cuando = d.ventana_min === 60 ? "En la primera hora" : `En los primeros ${fmtDuracion(d.ventana_min * 60)}`;
  return `${cuando} después de meta, come algo con hidratos y bebe según la sed. Si vuelves a entrenar o a competir en menos de ${d.horas_recarga_rapida} horas, que no se te pase; si no, con tus comidas de siempre basta.`;
}

/** La sección para pintar (A4 y Nexo). `null` a un menor, sin constar adulto o en una versión de antes. */
export function seccionDespuesDeMeta(plan: Pick<PlanDelInforme, "despues_de_meta">): SeccionDespuesDeMeta | null {
  const d = plan.despues_de_meta;
  if (!d?.aplica) return null;
  const lineas = [lineaDeDespuesDeMeta(d)];
  const ideas = d.ideas.filter((t) => t.trim() !== "");
  if (ideas.length > 0) lineas.push(`Te dejo ${IDEAS_EN_LETRA[ideas.length] ?? `${ideas.length} ideas`}: ${ideas.join("; o ")}.`);
  return { titulo: tituloDe("despues_de_meta", "personal"), lineas };
}

/** El texto del calendario y del chat: «desde la cena de las 21:00, las 36 h antes de tu salida, unos 420–550 g de hidratos al día». */
export function textoDeLaCarga(c: PlanDelInforme["carga"]): string {
  if (c.horas_de_carga) {
    const partes: string[] = [];
    if (c.inicio) partes.push(`desde ${LA_COMIDA[c.inicio.comida]}${c.inicio.hora ? ` de las ${c.inicio.hora}` : ""}`);
    partes.push(`las ${c.horas_de_carga} h antes de tu salida`);
    if (c.g_dia) partes.push(`unos ${fmtRango(c.g_dia, "g de hidratos")} al día`);
    return partes.join(", ");
  }
  // Las versiones de antes de pc-reglas-1.4.
  if (!c.g_por_comida || !c.tentempies || !c.g_por_tentempie) return fmtRango(c.gkg_dia, "g de hidratos por kilo y día");
  return `en cada comida, ${fmtRango(c.g_por_comida, "g de hidratos")}, y ${fmtEntre(String(c.tentempies.min), String(c.tentempies.max))} tentempiés de ${fmtRango(c.g_por_tentempie, "g")} entre horas`;
}

/**
 * @deprecated Solo para pintar una versión de ANTES de pc-reglas-1.4 (gramos por comida y
 * raciones sueltas): lo nuevo es `seccionDeLaCarga`. Una de antes de 1.2 no da filas.
 */
export function filasDeUnaVersionAnterior(plan: Pick<PlanDelInforme, "carga" | "comida_previa">): Array<{ que: string; valor: string }> {
  const fuera: Array<{ que: string; valor: string }> = [];
  const conMayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const ejemplos = (raciones: ReadonlyArray<{ racion: string; g: number; en: readonly string[] }> | undefined, en: string) => {
    const l = (raciones ?? []).filter((r) => r.en.includes(en)).slice(0, 4).map((r) => `${r.racion} (≈ ${r.g} g)`);
    return l.length === 0 ? null : l.length === 1 ? l[0]! : `${l.slice(0, -1).join(", ")} ${en === "desayuno" ? "y" : "o"} ${l.at(-1)}`;
  };
  const c = plan.comida_previa;
  if (c.g) {
    const cuando = c.desde && c.hasta ? fmtEntre(c.desde, c.hasta) : `${fmtRango(c.horas, "h")} antes`;
    fuera.push({ que: `Comida previa · ${cuando}`, valor: fmtRango(c.g, "g de hidratos") });
    const ej = ejemplos(c.raciones, "desayuno");
    if (ej) fuera.push({ que: "Por ejemplo", valor: conMayuscula(ej) });
  }
  const k = plan.carga;
  if (k.aplica && k.g_por_comida) {
    fuera.push({ que: `Carga · las ${fmtRango(k.horas, "h")} previas`, valor: conMayuscula(textoDeLaCarga(k)) });
    const comida = ejemplos(k.raciones, "comida");
    if (comida) fuera.push({ que: "Una comida", valor: conMayuscula(comida) });
    const entre = ejemplos(k.raciones, "tentempie");
    if (entre) fuera.push({ que: "Entre horas", valor: conMayuscula(entre) });
  }
  return fuera;
}

/* ── Con SU peso: la calculadora de Nexo y la tabla general por kilos (VALIDACION-PESO; C8) ── */

/**
 * ¿Consta en la versión aprobada que es mayor de edad? R11 lo deja dicho en el
 * plan: `motivo` «menor» = no; `solo_si_adulto` = no consta. Una versión que no lo
 * trae, no consta. Sin constar, ni calculadora ni tabla por kilos (VALIDACION-PESO §5).
 */
export function constaQueEsAdulto(plan: Pick<PlanDelInforme, "cafeina">): boolean {
  return plan.cafeina?.motivo !== "menor" && plan.cafeina?.solo_si_adulto === false;
}

/**
 * Lo ÚNICO que recibe la calculadora (`BandasDeLaCalculadora`, carga-de-hidratos.ts): la banda
 * por kilo de su nivel, sus comidas (día, hora y parte, sin gramos), el desayuno del día D y,
 * si la versión trae su biblioteca (`parametros`, la copia de `entradas.parametros`), sus ideas:
 * los ejemplos de la calculadora salen de la misma biblioteca que los de su tabla (mejora 5).
 * Nunca el peso de la ficha. `null` si no consta adulto, sin reparto o en una versión de antes
 * de pc-reglas-1.4.
 */
export function bandasDeLaCalculadora(plan: Pick<PlanDelInforme, "carga" | "comida_previa" | "cafeina">, parametros?: ParametrosDelEntrenador | null): BandasDeLaCalculadora | null {
  if (!constaQueEsAdulto(plan) || !cargaComidaAComida(plan)) return null;
  const k = plan.carga;
  const c = plan.comida_previa;
  if (k.aplica && k.reparto === false) return null;
  const carga = k.aplica && k.gkg_nivel && k.comidas?.length ? { gkg: k.gkg_nivel, filas: k.comidas.map(({ dia, comida, hora, pct, tope_g }) => ({ dia, comida, hora, pct, tope_g })) } : null;
  const desayuno = c.g && c.gkg_tramo ? { gkg: c.gkg_tramo, tope_g: c.tope_g ?? null, liquido: !!c.liquido, nombre: c.nombre ?? "desayuno", desde: c.desde } : null;
  if (!carga && !desayuno) return null;
  if (!parametros?.R3?.raciones && !parametros?.R3?.plantillas) return { carga, desayuno };
  const R3 = parametrosCon(parametros).R3;
  return { carga, desayuno, ideas: { raciones: R3.raciones.valor, plantillas: R3.plantillas.valor } };
}

/**
 * SIN SU PESO, las cifras de la tabla son las de la versión aprobada: `R3.g_dia_por_nivel` y
 * `R4.g_por_margen`, que el motor fija en gramos «para 50–75 kg» (su `fuente` en `reglas.ts`; lo
 * vigila `carga-con-mi-peso.test.ts`). No hay UN peso de referencia: es esa franja. La calculadora la dice.
 */
export const PESOS_SIN_TU_PESO: Rango = { min: 50, max: 75 };

/** Lo que se dice junto a la calculadora y a la tabla por kilos (TEXTOS.md §4.5, un sitio). */
export const TEXTOS_DE_LA_CALCULADORA = {
  campo: "Tu peso (kg)",
  /** La marca de la tabla sin peso (Nexo): «Para 50–75 kg». */
  sin_peso: `Para ${PESOS_SIN_TU_PESO.min}–${PESOS_SIN_TU_PESO.max} kg`,
  aviso: "Tu peso no sale de este dispositivo. La cuenta se hace aquí, con la regla general por kilo que aprobó tu entrenador; no se envía, no se guarda y nadie lo ve.",
  derivacion: TEXTOS_DE_LA_CARGA.derivacion,
  fuera: `Escribe un peso entre ${PESO_DE_LA_CALCULADORA.min} y ${PESO_DE_LA_CALCULADORA.max} kg.`,
  tope: "Con el tope del informe para cada comida.",
} as const;

/**
 * LA TABLA DE LA CALCULADORA SIN PESO (Nexo): las filas de la versión aprobada (las de
 * `seccionDeLaCarga`) y, sin carga (prueba corta), la del desayuno del día D; y los gramos de un día
 * de carga. Con su peso, la calculadora pinta `filasConMiPeso` en el MISMO sitio: una sola tabla.
 */
export function filasSinTuPeso(
  plan: Pick<PlanDelInforme, "carga" | "comida_previa" | "duracion" | "salida">,
  fecha: string | null | undefined,
): { filas: FilaDeLaSeccionDeLaCarga[]; dia: string | null } {
  const seccion = seccionDeLaCarga(plan, fecha);
  const c = plan.comida_previa;
  const filas = seccion?.filas.length
    ? seccion.filas
    : c.g
      ? [{ dia: etiquetaDelDia(fecha, 0), hora: c.desde ?? "—", comida: NOMBRE_DE_LA_COMIDA[c.nombre ?? "desayuno"], g: fmtRango(c.g, "g"), ejemplos: [...(c.ejemplos ?? [])] }]
      : [];
  return { filas, dia: plan.carga.aplica && plan.carga.g_dia ? fmtRango(plan.carga.g_dia, "g") : null };
}

/** «Regla general por kilo de tu entrenador: carga, 8–9 g por kilo y día (…); desayuno, 2–2,5 g por kilo (…).» */
export function textoDeLaReglaPorKilo(b: BandasDeLaCalculadora): string {
  const P = PARAMETROS_POR_DEFECTO;
  const carga = b.carga ? `carga, ${fmtRango(b.carga.gkg, "g por kilo y día", 1)} (${P.R3.banda_gkg_dia.fuente}); ` : "";
  const desayuno = b.desayuno ? `${LA_COMIDA[b.desayuno.nombre].replace(/^(el|la) /, "")} del día de la carrera, ${fmtRango(b.desayuno.gkg, "g por kilo", 1)} (${P.R4.banda_gkg.fuente})` : "";
  return `Regla general por kilo de tu entrenador: ${carga}${desayuno}`.replace(/; $/, "") + ".";
}

/**
 * La tabla entera con un peso (la calculadora), ya para pintar: `null` si el peso no vale
 * (fuera de 35–150 kg). Puro: lo llama el NAVEGADOR con lo que escribe la persona. `fecha`,
 * la de la carrera (los días).
 */
export function filasConMiPeso(pesoKg: number, b: BandasDeLaCalculadora, fecha?: string | null): { filas: FilaDeLaSeccionDeLaCarga[]; dia: string | null; recortado: boolean } | null {
  const c = cargaConMiPeso(pesoKg, b);
  if (!c) return null;
  const filas: FilaDeLaSeccionDeLaCarga[] = c.filas.map((f) => ({ dia: etiquetaDelDia(fecha, f.dia), hora: f.hora ?? "—", comida: NOMBRE_DE_LA_COMIDA[f.comida], g: fmtRango(f.g, "g"), ejemplos: [...f.ejemplos] }));
  if (c.desayuno && b.desayuno) {
    filas.push({ dia: etiquetaDelDia(fecha, 0), hora: b.desayuno.desde ?? "—", comida: NOMBRE_DE_LA_COMIDA[b.desayuno.nombre], g: fmtRango(c.desayuno.g, "g"), ejemplos: [...c.desayuno.ejemplos] });
  }
  return { filas, dia: c.dia ? fmtRango(c.dia, "g") : null, recortado: c.recortado };
}

/** Los pesos de ejemplo de la tabla general del A4 (VALIDACION-PESO §8.4). */
export const PESOS_DE_EJEMPLO = [50, 60, 70, 80, 90] as const;

export interface FilaPorKilos {
  peso_kg: number;
  /** Un día de carga; sin carga (prueba corta), `null`. */
  dia: string | null;
  /** El desayuno del día D; sin cifra, `null`. */
  previa: string | null;
}

/**
 * LA TABLA GENERAL POR KILOS del A4: la regla del entrenador con pesos de ejemplo, no con el
 * suyo (un día de carga y el desayuno del día D). La pinta el código, nunca la IA. Vacía si no
 * consta que es adulto o la versión es de antes de pc-reglas-1.4.
 */
export function tablaGeneralPorKilos(plan: Pick<PlanDelInforme, "carga" | "comida_previa" | "cafeina">): FilaPorKilos[] {
  const b = bandasDeLaCalculadora(plan);
  if (!b) return [];
  return PESOS_DE_EJEMPLO.map((peso) => {
    const c = cargaConMiPeso(peso, b)!;
    return { peso_kg: peso, dia: c.dia ? fmtRango(c.dia, "g") : null, previa: c.desayuno ? fmtRango(c.desayuno.g, "g") : null };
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
