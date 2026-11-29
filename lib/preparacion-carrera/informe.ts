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
import { materialDelInforme } from "./material";
import type { CifrasDelInforme, ClimaDelInforme, EntradaDelCatalogo, RespuestasDelFormulario } from "./modelo";
import { CLAVES_DE_SECCION, tituloDe, type ClaveDeSeccion } from "./motor/secciones";
import { planDelInforme, type ClaveDeEvento, type PlanDelInforme } from "./plan";
import { fmtEntre } from "./rango";
import type { ProductoDelPlan } from "./productos";
import { PARAMETROS_POR_DEFECTO, type EntradaDeLasReglas, type ParametrosDelEntrenador, type ProductoDelPuesto, type Rango } from "./reglas";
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
  if (plan.ritmo.tiempo_s) m.tiempo_previsto = fmtEntre(fmtReloj(plan.ritmo.tiempo_s.rapido), fmtReloj(plan.ritmo.tiempo_s.lento));
  if (plan.ritmo.tramos[0]) m.ritmo = fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km);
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
      return `Cafeína, si la usas: hasta ${plan.cafeina.antes_mg_max ?? plan.cafeina.mg_max_toma} mg unos ${plan.cafeina.minutos_antes} min antes.`;
    case "carrera":
      return carrera.hora_salida ? `Carrera: salida a las ${carrera.hora_salida}.` : "Carrera.";
  }
}

/** Las fuentes de los parámetros de las reglas, sin repetir (el pie del informe: «citados al final»). */
export function referenciasDeLasReglas(): string[] {
  const fuera = new Set<string>();
  for (const [regla, bloque] of Object.entries(PARAMETROS_POR_DEFECTO)) {
    if (regla === "duracion" || regla === "AV" || regla === "TM") continue;
    for (const p of Object.values(bloque) as Array<{ fuente: string }>) {
      for (const m of p.fuente.matchAll(/([A-Z][\p{L}-]+(?: REDs)?) (\d{4})/gu)) fuera.add(`${m[1]} ${m[2]}`);
    }
  }
  return [...fuera].sort((a, b) => a.localeCompare(b, "es"));
}
