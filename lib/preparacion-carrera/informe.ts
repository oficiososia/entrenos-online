/**
 * NACE EN NEXO y se copia aquí idéntico (`npm run espejo:check` del atleta):
 * `entrenos-atleta/lib/preparacion-carrera/informe.ts`.
 *
 * DE UNA CARRERA DEL CATÁLOGO Y UNAS RESPUESTAS A LAS CIFRAS DEL INFORME, y
 * los TEXTOS POR REGLAS de cada sección (los que van si no hay IA o si la IA
 * no pasa el validador). Puro: la fecha de hoy, el clima y si es mayor de edad
 * entran como datos. Todos los números del informe salen de aquí; la prosa de
 * la IA (`prosa.ts`) se escribe ENCIMA con marcadores y no cambia ninguno.
 *
 * Lo llaman `generar.ts` (las dos apps), el cron de D-7 y la página del informe
 * (los formatos `fmt*`). Las cifras de los bloques del 28-nov (el día D por
 * horas, la luz y el material) salen de `dia-d.ts`, `luz.ts` y `material.ts`;
 * van en `cifras` y NO a la IA (`cifrasParaLaIA`, prosa.ts).
 */

import { diaD } from "./dia-d";
import { luzDeLaCarrera } from "./luz";
import { materialDelInforme } from "./material";
import {
  CLAVES_DE_SECCION_CON_PROSA,
  type CifrasDelInforme,
  type ClaveDeSeccion,
  type ClaveDeSeccionConProsa,
  type ClimaDelInforme,
  type EntradaDelCatalogo,
  type EntradasDelInforme,
  type RespuestasDelFormulario,
  type SeccionDelInforme,
} from "./modelo";
import { planDelInforme, type ClaveDeEvento, type PlanDelInforme } from "./plan";
import { PARAMETROS_POR_DEFECTO, type EntradaDeLasReglas, type ParametrosDelEntrenador, type Rango } from "./reglas";

/* ── Formatos (un sitio: los usa también la página del informe) ──────────── */

const coma = (x: number, dec = 0) => x.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: dec });

export const fmtRango = (r: Rango, unidad: string, dec = 0) =>
  r.min === r.max ? `${coma(r.min, dec)} ${unidad}` : `${coma(r.min, dec)}–${coma(r.max, dec)} ${unidad}`;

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

/** {rapido: 311, lento: 326} → «5:11–5:26 /km». */
export function fmtRangoDeRitmo(r: { rapido: number; lento: number }): string {
  return `${fmtRitmo(r.rapido).replace(" /km", "")}–${fmtRitmo(r.lento)}`;
}

/** Una hora de reloj: «1:05:30» o «45:10». */
export function fmtReloj(segundos: number): string {
  const s = Math.round(segundos);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
}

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
}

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
    puntos: (c.avituallamientos?.puntos ?? []).map((x) => ({ tramo: x.tramo, km: x.km, da: x.da ?? [] })),
    respuestas: d.respuestas,
    clima: d.prevision ?? climaTipicoDelInforme(c),
    adulto: d.adulto,
    hoy: d.hoy,
    parametros: d.parametros ?? null,
  };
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
    hora_salida: c.hora_salida,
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
  if (carrera.hora_salida) m.hora_salida = carrera.hora_salida;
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
  if (plan.ritmo.tiempo_s) m.tiempo_previsto = `${fmtReloj(plan.ritmo.tiempo_s.rapido)}–${fmtReloj(plan.ritmo.tiempo_s.lento)}`;
  if (plan.ritmo.tramos[0]) m.ritmo = fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km);
  if (plan.ritmo.incertidumbre_min) m.incertidumbre = `±${plan.ritmo.incertidumbre_min} min`;
  if (plan.calor.aplica && plan.calor.desde_dia !== null) m.dia_calor = fmtDia(plan.calor.desde_dia);
  if (plan.cafeina.aplica) m.cafeina = `hasta ${plan.cafeina.mg_max_toma} mg`;
  if (plan.clima.origen !== "prevision" && plan.dias_hasta_la_carrera !== null && plan.dias_hasta_la_carrera >= 7) m.dia_prevision = "7 días antes de la carrera";
  return m;
}

/* ── Los textos por reglas (sin IA) ──────────────────────────────────────── */

export const TITULOS_DE_SECCION: Record<ClaveDeSeccion, string> = {
  resumen: "En corto",
  prueba: "La prueba",
  avituallamientos: "Avituallamientos",
  nutricion: "Comer y beber",
  dias_previos: "Los días previos",
  gestion: "Gestión de la carrera",
  tiempo: "El tiempo y la luz",
  logistica: "Logística oficial",
  dia_d: "El día de la carrera",
  material: "Material y normativa",
  entorno: "Alrededor de la salida",
};

const BEBIDA: Record<string, string> = {
  baja: "Bebida: banda baja. Bebe según la sed en los puestos; no hace falta más.",
  moderada: "Bebida: banda moderada. Bebe según la sed en cada puesto y no te saltes los primeros.",
  alta: "Bebida: banda alta. Bebe según la sed en cada puesto y refréscate por fuera; beber de más no protege del calor.",
};

const SODIO: Record<string, string> = {
  baja: "Sodio: al gusto; no hace falta tomarlo aparte.",
  moderada: "Sodio: banda moderada; la bebida isotónica de los puestos basta, al gusto.",
  alta: "Sodio: banda alta; usa la isotónica de los puestos, al gusto, sin nada que no hayas probado.",
};

/** Los textos de cada sección calculados por reglas: van si no hay IA o si la IA no pasa el validador. */
export function textosPorReglas(plan: PlanDelInforme, carrera: Pick<EntradaDelCatalogo, "nombre" | "fecha" | "ciudad" | "hora_salida" | "fuentes" | "normativa_url">): SeccionDelInforme[] {
  const m = marcadoresDelPlan(plan, carrera);
  const t: Record<ClaveDeSeccionConProsa, string[]> = {
    resumen: [],
    prueba: [],
    avituallamientos: [],
    nutricion: [],
    dias_previos: [],
    gestion: [],
    tiempo: [],
  };

  // Resumen
  if (m.duracion) t.resumen.push(`Para unas ${m.duracion} de prueba${plan.duracion.origen === "tipica" ? " (estimación genérica: con tu objetivo afina)" : ""}.`);
  if (m.hidratos) t.resumen.push(`Hidratos en carrera: ${m.hidratos}, ensayados antes en entrenos.`);
  if (m.ritmo) t.resumen.push(`Ritmo: entre ${m.ritmo}, nunca más rápido en la primera mitad.`);

  // La prueba
  t.prueba.push("Manda el reglamento oficial de la organización: revisa cortes, material y reglas antes de la salida.");

  // Avituallamientos
  const av = plan.avituallamientos;
  if (!av.publicados) t.avituallamientos.push("La organización aún no ha publicado dónde están los puestos: lleva lo que vayas a tomar y revisa la guía del atleta.");
  for (const tr of av.tramos) {
    if (tr.puestos.length === 0) continue;
    const largo = tr.hueco_mas_largo;
    const donde = tr.tramo === "bici" ? "en la bici" : "a pie";
    t.avituallamientos.push(
      `${tr.puestos.length} puestos ${donde}${largo ? `; el hueco más largo, del km ${coma(largo.desde_km, 1)} al ${coma(largo.hasta_km, 1)}${largo.min ? ` (${fmtRango(largo.min, "min")})` : ""}` : ""}.`,
    );
  }
  t.avituallamientos.push("Agua: según la sed en cada puesto.");
  if (av.llevar_propio) t.avituallamientos.push("Lleva tus propios hidratos (los que ya probaste): los puestos no cubren todo lo que toca.");

  // Comer y beber
  const h = plan.hidratos;
  if (h.tipo === "nada") t.nutricion.push("En una prueba tan corta no hace falta tomar hidratos.");
  if (h.tipo === "poco") t.nutricion.push("Con esta duración bastan pequeñas cantidades o enjuagarte la boca con bebida con hidratos; sin objetivo en gramos.");
  if (h.tipo === "gramos" && m.hidratos) {
    t.nutricion.push(
      h.por_tramo && m.hidratos_bici && m.hidratos_carrera
        ? `Hidratos: ${m.hidratos_bici} en la bici y ${m.hidratos_carrera} a pie, en tomas pequeñas desde el principio.`
        : `Hidratos: ${m.hidratos}, en tomas pequeñas desde el principio.`,
    );
    if (h.dos_fuentes && h.ratio_fructosa_glucosa) t.nutricion.push(`Por encima de 60 g/h, mezcla glucosa y fructosa (${h.ratio_fructosa_glucosa}).`);
    if (h.recortado_por === "intestino") t.nutricion.push("Sin haber entrenado el estómago a más de 60 g/h, no pases de esa cifra.");
  }
  if (plan.bebida.banda) t.nutricion.push(BEBIDA[plan.bebida.banda]!);
  else if (plan.bebida.motivo === "menos_de_60_min") t.nutricion.push("En una prueba de esta duración no hace falta un plan de bebida: bebe si tienes sed.");
  if (plan.sodio.banda) t.nutricion.push(SODIO[plan.sodio.banda]!);
  const c = plan.comida_previa;
  t.nutricion.push(
    `Comida previa: ${fmtRango(c.gkg, "g de hidratos por kilo")}, ${fmtRango(c.horas, "h")} antes${c.desde && c.hasta ? ` (entre las ${c.desde} y las ${c.hasta})` : ""}, baja en grasa, proteína y fibra.`,
  );
  if (c.sin_comer_antes_de_nadar_min) t.nutricion.push(`Nada de comer en los ${c.sin_comer_antes_de_nadar_min} min antes de nadar.`);
  if (plan.carga.aplica) {
    t.nutricion.push(`Carga: ${fmtRango(plan.carga.gkg_dia, "g por kilo y día")} las ${fmtRango(plan.carga.horas, "h")} previas; es hidrato dentro de lo que comes, no recortes el resto.`);
  } else {
    t.nutricion.push("Sin carga de hidratos: en una prueba de esta duración basta tu comida normal, rica en hidratos.");
  }
  if (plan.cafeina.aplica) {
    t.nutricion.push(
      `Cafeína, opcional: ${m.cafeina} por toma, unos ${plan.cafeina.minutos_antes} min antes y solo si ya la probaste en entrenos${plan.cafeina.solo_si_adulto ? " y eres mayor de edad" : ""}. Nunca en embarazo o lactancia, ni con una afección cardiaca o de ansiedad.`,
    );
  }

  // Los días previos
  const af = plan.afinamiento;
  if (af.dias) {
    t.dias_previos.push(
      `Afinamiento: ${m.dias_afinamiento} antes${af.ya_dentro ? " (ya estás dentro)" : ""}; baja el volumen un ${af.recorte_volumen_pct} % (entre ${af.recorte_volumen_rango_pct.min} y ${af.recorte_volumen_rango_pct.max} %), mantén la intensidad y no quites más del ${af.recorte_frecuencia_max_pct} % de las sesiones. Los días por distancia son una extrapolación.`,
    );
  }
  if (plan.intestino.aplica && m.dia_intestino) {
    t.dias_previos.push(
      `Desde ${m.dia_intestino}: practica en tiradas largas y a ritmo de carrera la cantidad de hidratos que tomarás${plan.intestino.subir_hasta_gh ? `, subiendo hasta ${plan.intestino.subir_hasta_gh} g/h` : ""}, al menos ${plan.intestino.dias_min} días${plan.intestino.tarde ? " (si aún no lo haces, empieza ya)" : ""}.`,
    );
  }
  if (plan.calor.aplica && plan.calor.motivo === "calor_tipico" && m.dia_calor) {
    t.dias_previos.push(
      `Calor típico en esa fecha: si no entrenas ya con calor parecido, haz ${plan.calor.dias.min}–${plan.calor.dias.ideal} días de sesiones de ${fmtRango(plan.calor.min_sesion, "min")} en las horas de calor desde ${m.dia_calor}${plan.calor.tarde ? " (si aún no has empezado, empieza ya)" : ""}.`,
    );
  }
  if (plan.calor.aplica && plan.calor.motivo === "calor_previsto_tarde") {
    t.dias_previos.push("Viene calor y queda una semana: algunas sesiones suaves en las horas de calor ayudan, la mayor parte de la adaptación llega en la primera semana.");
  }
  t.dias_previos.push("Nada nuevo la última semana: ni comida, ni bebida, ni material.");

  // Gestión de la carrera
  const r = plan.ritmo;
  if (r.aplica && m.ritmo && m.tiempo_previsto) {
    t.gestion.push(`${r.origen === "marca" ? "Por tu marca reciente" : "Por tu objetivo"}: ${m.tiempo_previsto} (${m.ritmo}).${r.incertidumbre_min ? ` En maratón cualquier predicción falla ${m.incertidumbre} o más.` : ""}`);
    t.gestion.push("Primera mitad no más rápida que el rango; reparte parejo.");
    if (r.frenazo_tipico_pct) t.gestion.push(`En maratón popular la segunda mitad suele salir un ${coma(r.frenazo_tipico_pct.min, 1)}–${coma(r.frenazo_tipico_pct.max, 1)} % más lenta: salir rápido lo agrava.`);
    if (r.objetivo_mas_rapido_que_la_marca) t.gestion.push("Tu objetivo es más rápido que lo que da tu marca: háblalo con tu entrenador antes de salir a por él.");
    if (r.ajuste_calor) t.gestion.push(`Calor previsto: el rango ya va ${fmtRango(r.ajuste_calor.pct, "%", 1)} más lento; en populares puede ser más.`);
  } else if (r.motivo === "sin_marca_ni_objetivo") {
    t.gestion.push("Sin marca reciente ni objetivo no damos ritmo: con una marca de los últimos dos meses te damos un rango.");
  }
  if (plan.bici.aplica) {
    t.gestion.push(
      plan.bici.pct_ftp
        ? `Bici: ${fmtRango(plan.bici.pct_ftp, "% de tu FTP")} de potencia normalizada, con un índice de variabilidad hasta ${coma(plan.bici.iv_max ?? 0, 2)}.`
        : "Bici: el ritmo lo acuerdas con tu entrenador; no hay un porcentaje de FTP que diga la ciencia.",
    );
    t.gestion.push(`Al bajar de la bici, el primer kilómetro un ${plan.bici.primer_km_mas_lento_pct} % más lento de lo que pretendes correr.`);
  }

  // El tiempo
  if (plan.clima.origen === "prevision") t.tiempo.push("Previsión para el día de la carrera: puede cambiar todavía; sigue las banderas de la organización.");
  else if (plan.clima.origen === "tipico")
    t.tiempo.push(`Lo típico del mes en la sede, no una previsión${plan.clima.dias_hasta_la_prevision ? `: el informe se rehace con la previsión real a D-7` : ""}.`);
  else t.tiempo.push("No tenemos el tiempo típico de esta sede; el informe se rehace con la previsión real a D-7.");

  return CLAVES_DE_SECCION_CON_PROSA.map((clave) => ({
    clave,
    titulo: TITULOS_DE_SECCION[clave],
    texto: t[clave].join(" "),
    fuentes: fuentesDeSeccion(clave, carrera),
    origen: "reglas" as const,
  })).filter((s) => s.texto !== "");
}

function fuentesDeSeccion(clave: ClaveDeSeccion, c: Pick<EntradaDelCatalogo, "fuentes" | "normativa_url">): string[] {
  const f = c.fuentes;
  const de = (...ks: string[]) => [...new Set(ks.map((k) => f[k]).filter((x): x is string => typeof x === "string"))];
  if (clave === "prueba") return [...new Set([...(c.normativa_url ? [c.normativa_url] : []), ...de("fecha", "salida_hora", "cortes", "recorrido.bici.perfil")])];
  if (clave === "avituallamientos") return de("avituallamientos");
  if (clave === "tiempo") return de("clima_tipico", "natacion.temperatura_agua_tipica_c", "recorrido.natacion.temperatura_agua_c");
  return [];
}

/* ── Qué cambió en la regeneración de D-7 (`informes_carrera.cambios`) ───── */

/**
 * Lo que cambió entre el informe con lo típico del mes y el de la previsión:
 * las cifras que se recalculan con el tiempo y si la organización cambió algo
 * de la carrera (fecha, hora, avituallamientos, cortes). Sin texto libre.
 */
export function cambiosEntre(
  antes: EntradasDelInforme | null,
  ahora: EntradasDelInforme,
  cifras: CifrasDelInforme,
  datos: DatosDelInforme,
): Record<string, unknown> {
  const previas = cifrasDelInforme({ ...datos, prevision: null }).cifras;
  const fuera: Record<string, unknown> = { clima: ahora.clima?.origen ?? null };
  const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  if (!igual(previas.hidratos_g_h, cifras.hidratos_g_h)) fuera.hidratos_g_h = { antes: previas.hidratos_g_h, ahora: cifras.hidratos_g_h };
  if (!igual(previas.hidratacion.banda, cifras.hidratacion.banda)) fuera.hidratacion = { antes: previas.hidratacion.banda, ahora: cifras.hidratacion.banda };
  if (!igual(previas.sodio.banda, cifras.sodio.banda)) fuera.sodio = { antes: previas.sodio.banda, ahora: cifras.sodio.banda };
  if (!igual(previas.plan?.ritmo.tiempo_s, cifras.plan?.ritmo.tiempo_s)) fuera.ritmo_s = { antes: previas.plan?.ritmo.tiempo_s ?? null, ahora: cifras.plan?.ritmo.tiempo_s ?? null };
  const nuevos = cifras.avisos.filter((x) => !previas.avisos.includes(x));
  if (nuevos.length > 0) fuera.avisos_nuevos = nuevos;
  // El neopreno cambia con el agua de la previsión.
  if (!igual(previas.material?.neopreno?.estado, cifras.material?.neopreno?.estado)) {
    fuera.neopreno = { antes: previas.material?.neopreno?.estado ?? null, ahora: cifras.material?.neopreno?.estado ?? null };
  }
  const c = antes?.carrera;
  const n = ahora.carrera;
  fuera.carrera_cambio =
    !!c &&
    !!n &&
    (c.fecha !== n.fecha ||
      c.hora_salida !== n.hora_salida ||
      !igual(c.avituallamientos, n.avituallamientos) ||
      !igual(c.cortes, n.cortes) ||
      // Una foto de antes del 28-nov no trae `logistica`: eso no es un cambio de la organización.
      (c.logistica !== undefined && !igual(c.logistica, n.logistica)));
  return fuera;
}

/* ── El calendario, en palabras (las pinta el informe) ───────────────────── */

/** Lo que hay que hacer un día del calendario, por reglas. */
export function textoDelEvento(clave: ClaveDeEvento, plan: PlanDelInforme, carrera: Pick<EntradaDelCatalogo, "hora_salida">): string {
  switch (clave) {
    case "intestino_empieza":
      return `Empieza a practicar en tiradas largas los hidratos de carrera${plan.intestino.subir_hasta_gh ? `, subiendo hasta ${plan.intestino.subir_hasta_gh} g/h` : ""}; al menos ${plan.intestino.dias_min} días.`;
    case "calor_empieza":
      return `Si no entrenas ya con calor: sesiones de ${fmtRango(plan.calor.min_sesion, "min")} en las horas de calor, ${plan.calor.dias.min}–${plan.calor.dias.ideal} días.`;
    case "calor_termina":
      return "Última sesión con calor.";
    case "afinamiento_empieza":
      return plan.afinamiento.dias
        ? `Empieza el afinamiento (entre ${fmtDia(-plan.afinamiento.dias.max)} y ${fmtDia(-plan.afinamiento.dias.min)}): −${plan.afinamiento.recorte_volumen_pct} % de volumen, misma intensidad.`
        : "Empieza el afinamiento.";
    case "prevision":
      return "Tu informe se rehace con la previsión real del tiempo.";
    case "carga_empieza":
      return `Empieza la carga: ${fmtRango(plan.carga.gkg_dia, "g de hidratos por kilo y día")} (busca tu fila en la tabla).`;
    case "carga_ultimo_dia":
      return "Último día de carga; cena temprana y conocida.";
    case "nada_nuevo":
      return "Nada nuevo: ni comida, ni bebida, ni material.";
    case "comida_previa": {
      const c = plan.comida_previa;
      return `Comida previa: ${fmtRango(c.gkg, "g de hidratos por kilo")}${c.desde && c.hasta ? `, entre las ${c.desde} y las ${c.hasta}` : `, ${fmtRango(c.horas, "h")} antes`}.`;
    }
    case "cafeina":
      return `Cafeína, si la usas: hasta ${plan.cafeina.mg_max_toma} mg unos ${plan.cafeina.minutos_antes} min antes.`;
    case "carrera":
      return carrera.hora_salida ? `Carrera: salida a las ${carrera.hora_salida}.` : "Carrera.";
  }
}

/** Las fuentes de los parámetros de las reglas, sin repetir (el pie del informe: «citados al final»). */
export function referenciasDeLasReglas(): string[] {
  const fuera = new Set<string>();
  for (const [regla, bloque] of Object.entries(PARAMETROS_POR_DEFECTO)) {
    if (regla === "duracion" || regla === "AV") continue;
    for (const p of Object.values(bloque) as Array<{ fuente: string }>) {
      for (const m of p.fuente.matchAll(/([A-Z][\p{L}-]+(?: REDs)?) (\d{4})/gu)) fuera.add(`${m[1]} ${m[2]}`);
    }
  }
  return [...fuera].sort((a, b) => a.localeCompare(b, "es"));
}
