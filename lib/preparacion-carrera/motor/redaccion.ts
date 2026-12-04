/**
 * LA REDACCIÓN DEL MOTOR ÚNICO (docs/specs/preparar-carrera/MOTOR-UNICO.md
 * §2.2, capas 3 y 4): el texto de cada sección, en UN sitio para el informe
 * personal y la guía genérica.
 *
 *   · Capa 3, TEXTO POR REGLAS (`textosPorReglas`): una pieza por sección del
 *     alcance (`SECCIONES`, motor/secciones.ts). En el personal, las del
 *     informe (eran `textosPorReglas` de informe.ts: las cifras ya puestas); en
 *     el genérico, y para la logística, el día D y los alrededores del personal,
 *     las plantillas de la guía (eran `textosPorPlantilla` de guia-textos.ts),
 *     elegidas por los RASGOS de la carrera y una huella estable de su clave: la
 *     misma carrera da siempre el mismo texto.
 *   · Capa 4, LA IA OPCIONAL: UNA llamada por versión (`peticionDeLaRedaccion`),
 *     con un sistema y un esquema que salen de las secciones con IA del alcance
 *     (`clavesConIa`). Absorbe la prosa del informe (era prosa.ts) y la IA de la
 *     guía (eran `SISTEMA_DE_LA_GUIA`, `ESQUEMA_DE_TEXTOS` y `RedactorDeLaGuia`).
 *     La IA ve SOLO `entradas_ia` (sin identidad, H-01) y los rasgos; no
 *     escribe cifras, las pide con `{{marcador}}` (H-02); lo que no pasa
 *     `validarTextoDeIa` (H-03) o su tope se queda en reglas (`origen`).
 *   · LOS MARCADORES: `marcadoresDe(estructura)`, un solo conjunto (los del
 *     plan y los públicos de la carrera). No se guardan: salen siempre de las
 *     cifras, así no pueden desincronizarse.
 *
 * Puro: la IA va inyectada (`Redactor`; en entrenos-online, `redactar-con-ia.ts`
 * con Claude; en las pruebas, uno de mentira). No registra textos (G-01): solo
 * claves de rechazo. Lo llaman `motor/preparar.ts` y `motor/enmiendas.ts`; la
 * guía (`guia-carrera.ts`) solo usa sus lectores de la foto (distancia,
 * disciplina, nota de la salida), no redacta.
 */

import { z } from "zod";

import { textoDelCalentamiento } from "../calentamiento";
import { recuentoDePuestos, type RecuentoDePuestos, type TramoDeAvituallamientos } from "../estrategia-avituallamientos";
import { textoDelPlanB } from "../estrategia-de-ritmo";
import { ponerMarcadores, validarTextoDeIa, MARCADOR, type ContextoDelValidador } from "../frases-prohibidas";
import { esLlana, terrenoDeLaCarrera } from "../guia-terreno";
import { MAX_FRASES, type TextosDeLaGuia } from "../guia-textos";
import { fmtDuracion, fmtFecha, fmtRango, fmtRangoDeRitmo, marcadoresDelPlan } from "../informe";
import { fmtDistanciaOficial } from "../rango";
import type { LuzDeLaCarrera } from "../luz";
import type {
  CifrasDelInforme,
  ClimaDelInforme,
  DisciplinaDeLaGuia,
  EntradaDelCatalogo,
  EntradasDelInforme,
  EntradasParaLaIA,
  FotoDeLaCarrera,
  RasgosDeLaCarrera,
  Recorrido,
  SeccionDelInforme,
} from "../modelo";
import { altimetriaDe } from "../perfil/altimetria";
import type { PlanDelInforme } from "../plan";
import { distanciaDelMotor, ES_TRIATLON, METROS_DE_CARRERA } from "../reglas";
import { tomasParaLaIA } from "../tomas";
import { clavesConIa, definicionDe, seccionesDelAlcance, SEPARADOR_DE_PIEZAS, tituloDe, type Alcance, type ClaveDeSeccion } from "./secciones";

/* ── La IA, inyectada (independiente del proveedor) ──────────────────────── */

export interface UsoDeLaIa {
  modelo: string;
  entrada: number;
  salida: number;
  /** Tokens de entrada servidos de caché (más baratos). */
  cache: number;
}

/** Un texto por sección con IA del alcance. Sin `.min()`: un mínimo en un campo ya dejó atascado a un modelo. */
export type EsquemaDeLaRedaccion = z.ZodObject<Record<string, z.ZodString>>;

export interface PeticionDeRedaccion {
  sistema: string;
  prompt: string;
  /** Para la salida estructurada del proveedor; el motor vuelve a validar lo que llegue. */
  esquema: EsquemaDeLaRedaccion;
}

export interface RespuestaDelRedactor {
  /** Lo que devolvió el modelo (el objeto del esquema), o `null` si no contestó o no terminó. */
  textos: unknown;
  uso: UsoDeLaIa | null;
}

/** La llamada al modelo. No debería lanzar (si lanza, todo va por reglas). */
export type Redactor = (peticion: PeticionDeRedaccion) => Promise<RespuestaDelRedactor>;

/* ── Lo que necesita la redacción: la estructura sin textos ──────────────── */

export interface BaseDeLaRedaccion {
  entradas: EntradasDelInforme;
  cifras: CifrasDelInforme;
}

export const alcanceDeLasEntradas = (e: Pick<EntradasDelInforme, "alcance">): Alcance => e.alcance ?? "personal";

/** El contexto del validador de frases (frases-prohibidas.ts) para estas cifras. */
export function contextoDelValidador(c: Pick<CifrasDelInforme, "plan" | "clima">): ContextoDelValidador {
  return { hayCarga: c.plan?.carga.aplica === true, hayPrevision: c.clima?.origen === "prevision" };
}

/**
 * Las cifras que ve la IA: sin las tablas por peso ni las fechas del calendario
 * (las pinta el código; a la IA solo le cuestan tokens), SIN los bloques del
 * 28-nov (día D, luz, material: llevan horas de la logística oficial) y sin la
 * tabla por km de los avituallamientos (ya va la de la organización en la foto).
 *
 * Y SIN LA EDAD (REGISTRO §2.3: a la IA no va nunca; auditoría legal 29-nov,
 * M-3): el motivo «menor» de la cafeína se queda en `null` (sin cafeína, sin
 * decir por qué). Lo vigila `minimizacion-ia.test.ts`.
 */
export function cifrasParaLaIA(cifras: CifrasDelInforme): CifrasDelInforme {
  const { dia_d: _d, luz: _l, material: _m, avituallamientos: _a, ...sinBloques } = cifras;
  void [_d, _l, _m, _a];
  const plan = sinBloques.plan;
  if (!plan) return sinBloques;
  const sinEdad = <T extends { motivo: string | null }>(c: T): T => (c.motivo === "menor" ? { ...c, motivo: null } : c);
  const tomas = plan.tomas ? tomasParaLaIA(plan.tomas) : null;
  // SU salida y las horas de los pasos salen de la logística oficial (las oleadas): como el día D, no van a la IA (P4).
  const { salida: _s, ...sinSalida } = plan;
  void _s;
  return {
    ...sinBloques,
    plan: {
      ...sinSalida,
      ...(plan.pasos ? { pasos: plan.pasos.map((p) => ({ ...p, hora: null })) } : {}),
      cafeina: sinEdad(plan.cafeina),
      // El reparto comida a comida y sus ejemplos los pinta el código (VALIDACION-PLAN-COMIDAS C6): a la IA, ni las horas ni los alimentos.
      carga: { ...plan.carga, tabla: [], comidas: [], inicio: null, ejemplos_generales: null },
      comida_previa: { ...plan.comida_previa, tabla: [], ejemplos: [] },
      avituallamientos: { ...plan.avituallamientos, productos: null },
      // Ni nombres, ni marcas, ni la entrada libre (NUTRICION-TOMAS §6); una versión de antes del 29-nov no trae tomas.
      ...(tomas ? { tomas: { ...tomas, cafeina: sinEdad(tomas.cafeina) } } : {}),
      calendario: plan.calendario.map((d) => ({ ...d, fecha: "" })),
    },
  };
}

/* ── La carrera: disciplina, distancia, rasgos ───────────────────────────── */

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const coma = (x: number, dec = 0) => x.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: dec });

export function disciplinaDe(e: Pick<EntradaDelCatalogo, "distancia" | "deporte">): DisciplinaDeLaGuia {
  const d = distanciaDelMotor(e.distancia);
  if (d === "marathon") return "maraton";
  if (d === "half_marathon") return "media";
  if (d === "10k") return "10k";
  if (d === "5k") return "5k";
  if (d && ES_TRIATLON[d]) return "triatlon";
  return e.deporte === "triathlon" ? "triatlon" : "otra";
}

/** «42,195 km», «21,1 km» (la media, sin precisión falsa: `fmtDistanciaOficial`); en triatlón, «3,8 + 180 + 42,2 km». */
export function distanciaDeLaCarrera(e: Pick<EntradaDelCatalogo, "distancia" | "recorrido" | "deporte">): { texto: string | null; km: number | null } {
  const d = distanciaDelMotor(e.distancia);
  const r = e.recorrido;
  if (d && ES_TRIATLON[d]) {
    const partes = [r.natacion?.distancia_m, r.bici?.distancia_m, r.carrera?.distancia_m];
    if (partes.every((x) => typeof x === "number" && x > 0)) {
      return { texto: `${partes.map((x) => coma(x! / 1000, 1)).join(" + ")} km`, km: partes.reduce((a, b) => a! + b!, 0)! / 1000 };
    }
    return { texto: null, km: null };
  }
  const m = r.carrera?.distancia_m ?? (d ? METROS_DE_CARRERA[d] : null) ?? null;
  return m ? { texto: fmtDistanciaOficial(m), km: m / 1000 } : { texto: null, km: null };
}

/** Las vueltas al circuito, si la organización publica 2 o más. */
export const vueltasDe = (r: Recorrido): number | null => (typeof r.carrera?.vueltas === "number" && r.carrera.vueltas >= 2 ? r.carrera.vueltas : null);

/** Lo que la ficha dice de la salida además de la hora («08:15 (oleada 1; …)»), de sus `notas`. */
export const notaDeSalida = (notas: readonly string[]): string | null => notas.find((n) => /^Salida: /.test(n))?.replace(/^Salida: /, "") ?? null;

/** «19 y 20 de febrero»; «3, 4 y 5 de diciembre»; meses distintos, cada uno con el suyo. */
export function diasEnTexto(fechas: readonly string[]): string | null {
  const v = fechas.filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f)).sort();
  if (v.length === 0) return null;
  const mismoMes = v.every((f) => f.slice(0, 7) === v[0]!.slice(0, 7));
  if (mismoMes) {
    const dias = v.map((f) => String(Number(f.slice(8, 10))));
    const lista = dias.length === 1 ? dias[0]! : `${dias.slice(0, -1).join(", ")} y ${dias.at(-1)}`;
    return `${lista} de ${fmtFecha(v[0]!, false, false).replace(/^\d+ de /, "")}`;
  }
  const t = v.map((f) => fmtFecha(f, false, false));
  return t.length === 1 ? t[0]! : `${t.slice(0, -1).join(", ")} y ${t.at(-1)}`;
}

export interface DatosDeLosRasgos {
  clima: ClimaDelInforme | null;
  luz: LuzDeLaCarrera | null;
  avituallamientos: readonly TramoDeAvituallamientos[];
  /** El perfil del GPX OFICIAL, si lo hay (la guía): un desnivel bajo también es «llano». */
  perfil?: { subida_m: number; distancia_km: number } | null;
}

/**
 * DÓNDE ESTÁ EL MAR, para no decir más de lo que se sabe (QA 29-nov: en el
 * 70.3 de Mallorca, «el mar está cerca de todo el recorrido» con una bici que
 * sube a la Tramuntana):
 *   · `todo`: la ficha dice que el recorrido ENTERO va junto al mar (solo una
 *     carrera a pie: en triatlón la ficha no lo puede decir de la bici);
 *   · `natacion`: se nada en el mar;
 *   · `cerca`: la salida, la meta o el circuito nombran el mar o la playa.
 * Va con los rasgos (`cifras.rasgos`) pero no en `RasgosDeLaCarrera` (modelo.ts,
 * espejo con Nexo, que no lo usa): unos rasgos guardados antes no lo traen y
 * entonces solo se dice que el mar está cerca.
 */
export type MarDeLaCarrera = "todo" | "natacion" | "cerca";
export type RasgosDeLaRedaccion = RasgosDeLaCarrera & { mar_en?: MarDeLaCarrera | null };

const TODO_JUNTO_AL_MAR =
  /\b(todo el recorrido|recorrido entero|integramente|siempre)\b[^.]{0,40}\b(mar|costa|playa|paseo maritimo|litoral)\b|\bcircuito (costero|litoral)\b|\bentirely along the (sea|coast|seafront|beach)\b/;

/** Los rasgos que eligen los textos por reglas (y que ve la IA). Se guardan en `cifras.rasgos`. */
export function rasgosDeLaCarrera(
  e: Pick<EntradaDelCatalogo, "distancia" | "deporte" | "recorrido" | "logistica" | "notas" | "participantes_aprox"> & { extra?: Record<string, unknown> | null },
  o: DatosDeLosRasgos,
): RasgosDeLaRedaccion {
  const l = e.logistica;
  const notas = [...e.notas, e.recorrido.carrera?.circuito ?? ""].join(" ");
  const textoDelRecorrido = sinTildes([e.recorrido.carrera?.circuito, e.recorrido.carrera?.tipo_circuito, l?.salida?.lugar, l?.meta?.lugar].filter(Boolean).join(" "));
  const puestos = o.avituallamientos.flatMap((t) => t.puestos);
  const nadaEnElMar = sinTildes(e.recorrido.natacion?.agua ?? "") === "mar";
  const cercaDelMar = /\bplaya\b|\bmaritim|\bmar\b|malecon/.test(textoDelRecorrido);
  const todoJuntoAlMar = disciplinaDe(e) !== "triatlon" && TODO_JUNTO_AL_MAR.test(sinTildes([e.recorrido.carrera?.circuito, e.recorrido.carrera?.tipo_circuito, notas].filter(Boolean).join(" ")));
  // «Llano» solo si TODOS los tramos con perfil lo son, cada uno por sus cifras (guia-terreno.ts; QA 29-nov, Mallorca).
  const terreno = terrenoDeLaCarrera({
    recorrido: e.recorrido,
    triatlon: disciplinaDe(e) === "triatlon",
    altimetria: altimetriaDe(e.extra),
    km_de_la_carrera: distanciaDeLaCarrera(e).km,
    medido: o.perfil ?? null,
    notas,
  });
  return {
    disciplina: disciplinaDe(e),
    ciudad: /urban|urbano|ciudad|calle|avenida|plaza|paseo/.test(textoDelRecorrido),
    llano: esLlana(terreno),
    mar: nadaEnElMar || cercaDelMar,
    mar_en: todoJuntoAlMar ? "todo" : nadaEnElMar ? "natacion" : cercaDelMar ? "cerca" : null,
    calor: (o.clima?.aire_max_c ?? -99) >= 22,
    frio: (o.clima?.aire_min_c ?? 99) <= 8,
    vueltas: vueltasDe(e.recorrido),
    multitud: (e.participantes_aprox ?? 0) >= 10_000,
    madrugada: o.luz?.salida_antes_del_amanecer === true,
    noche: o.luz?.llegada_despues_de_la_puesta === true,
    oleadas: (l?.cajones?.oleadas?.length ?? 0) > 1 || /oleada/i.test(`${notaDeSalida(e.notas) ?? ""} ${notas}`),
    geles: puestos.some((p) => p.clases.includes("gel")),
    prevision: o.clima?.origen === "prevision",
  };
}

/* ── Los marcadores: UN conjunto ─────────────────────────────────────────── */

type CarreraDeLosMarcadores = Pick<FotoDeLaCarrera, "nombre" | "fecha" | "ciudad" | "hora_salida" | "cortes" | "logistica" | "distancia" | "deporte" | "recorrido"> & {
  participantes_aprox?: number | null;
};

/**
 * Los marcadores PÚBLICOS de una carrera (los de la guía): lo que publica la
 * organización y lo que es igual para todos. Ni `dias_que_faltan` (cambia cada
 * día) ni `entrenador` (es de la marca): esos los pone el pintado.
 */
export function marcadoresDeLaCarrera(
  c: CarreraDeLosMarcadores,
  o: { clima: ClimaDelInforme | null; luz: LuzDeLaCarrera | null; avituallamientos: readonly TramoDeAvituallamientos[] },
): Record<string, string> {
  const dist = distanciaDeLaCarrera(c);
  const l = c.logistica;
  const puestos = o.avituallamientos.flatMap((t) => t.puestos);
  const m: Record<string, string> = { carrera: c.nombre, fecha: fmtFecha(c.fecha, true, false) };
  if (c.fecha) m.dia_semana = fmtFecha(c.fecha).split(" ")[0]!;
  if (c.ciudad) m.sede = c.ciudad;
  if (dist.texto) m.distancia = dist.texto;
  if (c.hora_salida) m.hora_salida = c.hora_salida;
  if (c.participantes_aprox) m.corredores = `unos ${c.participantes_aprox.toLocaleString("es-ES")}`;
  // POR TIPO (juicio de calidad 29-nov: «12 puestos con agua» eran 9 de agua y 3 de geles).
  const r = recuentoDePuestos(puestos);
  if (r.agua > 0) {
    m.puestos_de_agua = String(r.agua);
    m.primer_puesto = `el km ${coma(r.km_agua[0]!, 1)}`;
  } else if (puestos.length > 0) m.primer_puesto = `el km ${coma(puestos[0]!.km, 1)}`;
  if (r.geles > 0) {
    m.puntos_de_geles = String(r.geles);
    m.puestos_con_geles = `km ${listaDeKm(r.km_geles)}`;
  }
  if (r.solido > 0) m.puestos_con_solido = kmDelSolido(r);
  const oleadas = l?.cajones?.oleadas ?? [];
  if (oleadas.length > 1) {
    const orden = [...oleadas].sort((a, b) => a.hora.localeCompare(b.hora));
    m.primera_oleada = orden[0]!.hora;
    m.ultima_oleada = orden.at(-1)!.hora;
    m.oleadas_n = String(orden.length);
  }
  if (c.cortes?.resumen) m.corte = c.cortes.resumen.replace(/[.;]\s*$/, "");
  if (l?.salida?.lugar) m.lugar_salida = l.salida.lugar;
  if (l?.meta?.lugar) m.lugar_meta = l.meta.lugar;
  if (o.luz?.amanecer) m.amanecer = o.luz.amanecer;
  if (o.luz?.puesta) m.puesta = o.luz.puesta;
  if (l?.dorsal?.lugar) m.dorsal_lugar = l.dorsal.lugar;
  const diasDorsal = diasEnTexto(l?.dorsal?.dias.map((d) => d.fecha) ?? []);
  if (diasDorsal) m.dorsal_dias = diasDorsal;
  const vueltas = vueltasDe(c.recorrido);
  if (vueltas) m.vueltas = String(vueltas);
  const clima = o.clima;
  if (clima && clima.aire_min_c !== null && clima.aire_max_c !== null) m.aire = `entre ${coma(clima.aire_min_c, 0)} y ${coma(clima.aire_max_c, 0)} °C`;
  if (clima?.agua_c != null) m.agua = `${coma(clima.agua_c, 1)} °C`;
  return m;
}

/** «16,2, 25,8 y 34». */
export function listaDeKm(kms: readonly number[]): string {
  const t = kms.map((k) => coma(k, 1));
  return t.length <= 1 ? (t[0] ?? "") : `${t.slice(0, -1).join(", ")} y ${t.at(-1)}`;
}

/** Lo sólido: «desde el km 23» si lo dan todos los puestos de agua desde ahí; si no, «en el km 23 y 33,1». */
export function kmDelSolido(r: RecuentoDePuestos): string {
  const desde = r.km_solido[0]!;
  const siguientes = r.km_agua.filter((k) => k >= desde - 1e-9);
  const todos = r.km_solido.length > 1 && siguientes.length === r.km_solido.length && siguientes.every((k, i) => Math.abs(k - r.km_solido[i]!) < 1e-9);
  return todos ? `desde el km ${coma(desde, 1)}` : `en el km ${listaDeKm(r.km_solido)}`;
}

/**
 * TODOS los marcadores de una estructura: los públicos de la carrera y, en el
 * personal, los del plan (`marcadoresDelPlan`, informe.ts), que mandan si
 * coinciden (la `fecha` del informe lleva el día de la semana).
 */
export function marcadoresDe(e: { entradas: Pick<EntradasDelInforme, "carrera">; cifras: CifrasDelInforme | null }): Record<string, string> {
  const foto = e.entradas.carrera;
  if (!foto) return {};
  const c = e.cifras;
  const publicos = marcadoresDeLaCarrera(foto, { clima: c?.clima ?? null, luz: c?.luz ?? null, avituallamientos: c?.avituallamientos ?? [] });
  return c?.plan ? { ...publicos, ...marcadoresDelPlan(c.plan, foto) } : publicos;
}

/**
 * Los marcadores que salen de la logística oficial o de la luz (sus horas):
 * la IA del informe PERSONAL no los ve (DISENO-chatbot-y-entorno.md §3, P4).
 * La de la guía sí: allí todo es público e igual para todos.
 */
const FUERA_DE_LA_IA_PERSONAL: readonly string[] = [
  "lugar_salida",
  "lugar_meta",
  "dorsal_lugar",
  "dorsal_dias",
  "amanecer",
  "puesta",
  "oleada",
  "marca_oleada",
  "hora_oficial",
  "primera_oleada",
  "ultima_oleada",
  "oleadas_n",
];

/** Los marcadores que puede usar la IA en esta estructura (los de `marcadoresDe`, salvo P4 en el personal). */
export function marcadoresParaLaIA(e: { entradas: Pick<EntradasDelInforme, "carrera" | "alcance">; cifras: CifrasDelInforme | null }): Record<string, string> {
  const m = marcadoresDe(e);
  if (alcanceDeLasEntradas(e.entradas) === "generico") return m;
  return Object.fromEntries(Object.entries(m).filter(([k]) => !FUERA_DE_LA_IA_PERSONAL.includes(k)));
}

/** Los nombres de los `{{marcadores}}` que usa un texto (los que existen), sin repetir. */
export function marcadoresUsados(texto: string, marcadores: Record<string, string>): string[] {
  return [...new Set([...texto.matchAll(MARCADOR)].map((m) => m[1]!).filter((k) => k in marcadores))];
}

/** Un texto de varias piezas, limpio: cada pieza en una línea, separadas por una línea en blanco. */
export function normalizarTexto(texto: string): string {
  return texto
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(SEPARADOR_DE_PIEZAS);
}

/* ── Lo de una sección oculta no sale por otra ───────────────────────────── */

/**
 * Las cifras PROPIAS de una sección que se puede ocultar: los marcadores que
 * solo dice ella (el resumen, la IA o las reglas de otra pueden repetirlos).
 * Si el entrenador la oculta, ninguna otra sección puede decirlos
 * (`sinCifrasDeOcultas`). Lo público de la carrera (hora de salida, distancia)
 * no es de nadie: ocultar «El día D» no quita la hora de salida de «La carrera».
 */
export const MARCADORES_PROPIOS: Readonly<Partial<Record<ClaveDeSeccion, readonly string[]>>> = {
  gestion: ["ritmo", "tiempo_previsto", "incertidumbre"],
  dias_previos: ["dias_afinamiento", "dia_intestino", "dia_calor", "recorte_volumen"],
  logistica: ["dorsal_lugar", "dorsal_dias", "lugar_salida", "lugar_meta"],
};

/** Las cifras (valor puesto) de las secciones `ocultas` que no puede decir ninguna otra. */
export function cifrasDeOcultas(ocultas: Iterable<ClaveDeSeccion>, m: Record<string, string>): Array<{ marcador: string; valor: string }> {
  return [...new Set(ocultas)].flatMap((k) => (MARCADORES_PROPIOS[k] ?? []).flatMap((x) => (m[x] && m[x].trim().length >= 3 ? [{ marcador: x, valor: m[x] }] : [])));
}

/** Las frases de una pieza (sin partir números con decimales ni horas). */
const frasesDe = (pieza: string): string[] => pieza.split(/(?<=[.!?…])\s+(?=\S)/);

/**
 * Las secciones VISIBLES del motor (reglas o IA) sin las frases que dicen una
 * cifra propia de una sección oculta (`MARCADORES_PROPIOS`): por su valor
 * puesto o por su `{{marcador}}`. Es lo que pasa con el resumen por reglas
 * («Ritmo: entre 5:11–5:26 /km») cuando se oculta «Ritmo y estrategia». Lo
 * que escribió el entrenador NO se toca (lo marca `aplicarEnmiendas` como
 * conflicto). `ocultas`: por defecto, las que vienen con `visible: false`.
 * Devuelve también las claves de las secciones que cambiaron.
 */
export function sinCifrasDeOcultas(
  secciones: readonly SeccionDelInforme[],
  m: Record<string, string>,
  ocultas: Iterable<ClaveDeSeccion> = secciones.filter((s) => s.visible === false).map((s) => s.clave),
): { secciones: SeccionDelInforme[]; cambiadas: ClaveDeSeccion[] } {
  const fuera = new Set(ocultas);
  const prohibidas = cifrasDeOcultas(fuera, m);
  if (prohibidas.length === 0) return { secciones: [...secciones], cambiadas: [] };
  const dice = (frase: string) => prohibidas.some((p) => frase.includes(p.valor) || frase.includes(`{{${p.marcador}}}`));
  const cambiadas: ClaveDeSeccion[] = [];
  const limpias = secciones.map((s) => {
    if (fuera.has(s.clave) || s.visible === false || s.origen === "entrenador" || !s.texto || !dice(s.texto)) return s;
    cambiadas.push(s.clave);
    const texto = s.texto
      .split(SEPARADOR_DE_PIEZAS)
      .map((pieza) => frasesDe(pieza).filter((f) => !dice(f)).join(" "))
      .filter((pieza) => pieza.trim() !== "")
      .join(SEPARADOR_DE_PIEZAS);
    const quitados = new Set(prohibidas.map((p) => p.marcador));
    return { ...s, texto, marcadores: (s.marcadores ?? []).filter((x) => !quitados.has(x)) };
  });
  return { secciones: limpias, cambiadas };
}

/* ── Capa 3: el texto por reglas ─────────────────────────────────────────── */

/** Las secciones con prosa del informe personal (las piezas de `piezasDelInforme`). */
type PiezaDelInforme = "resumen" | "prueba" | "avituallamientos" | "nutricion" | "dias_previos" | "gestion" | "tiempo";

type CarreraDeLasPiezas = Pick<FotoDeLaCarrera, "nombre" | "fecha" | "ciudad" | "hora_salida" | "fuentes" | "normativa_url">;

/** Las piezas de la guía (`TextosDeLaGuia`) por la clave de su sección (SIN los marcadores puestos). */
function piezasDeLaGuia(t: TextosDeLaGuia): Partial<Record<ClaveDeSeccion, string>> {
  return {
    portada: [t.portada.titular, t.portada.subtitular].filter(Boolean).join(SEPARADOR_DE_PIEZAS),
    prueba: [t.carrera.entradilla, ...t.carrera.parrafos].filter(Boolean).join(SEPARADOR_DE_PIEZAS),
    recorrido: t.recorrido,
    logistica: t.logistica,
    dia_d: t.dia_d,
    avituallamientos: t.avituallamientos,
    nutricion: t.comer_y_beber,
    tiempo: t.tiempo,
    entorno: t.alrededores,
    frase: t.frases.join(SEPARADOR_DE_PIEZAS),
    cierre: t.cierre,
  };
}

/** Las de la guía que también lleva el informe personal (frases públicas, sin cifras personales). */
const DE_LA_GUIA_EN_EL_PERSONAL: readonly ClaveDeSeccion[] = ["logistica", "dia_d", "entorno"];

/** Los textos de partida por reglas, con los `{{marcadores}}` SIN poner (lo que se le da a la IA). */
function textosDePartida(b: BaseDeLaRedaccion, m: Record<string, string>): Partial<Record<ClaveDeSeccion, string>> {
  const foto = b.entradas.carrera;
  if (!foto) return {};
  const guia = b.cifras.rasgos ? piezasDeLaGuia(textosPorPlantilla(b.cifras.rasgos, m, foto.clave)) : {};
  if (alcanceDeLasEntradas(b.entradas) === "generico") return guia;
  const fuera: Partial<Record<ClaveDeSeccion, string>> = b.cifras.plan ? { ...piezasDelInforme(b.cifras.plan, foto) } : {};
  for (const k of DE_LA_GUIA_EN_EL_PERSONAL) if (guia[k]) fuera[k] = guia[k];
  // El día D del informe cuenta desde SU oleada (juicio de calidad 29-nov, bloqueante 1): nunca «muévelo tú».
  if (b.cifras.plan?.salida?.oleada && hay(m, "oleada", "hora_salida", "marca_oleada")) fuera.dia_d = DIA_D_DE_SU_OLEADA;
  return fuera;
}

const DIA_D_DE_SU_OLEADA =
  "Sales en la oleada {{oleada}}, a las {{hora_salida}}: es la de {{marca_oleada}}. Todas estas horas cuentan desde ahí; si acreditaste otra marca, manda la oleada de tu dorsal.";

function seccionDe(clave: ClaveDeSeccion, alcance: Alcance, crudo: string, m: Record<string, string>, foto: CarreraDeLasPiezas | undefined, origen: "ia" | "reglas"): SeccionDelInforme {
  return {
    clave,
    titulo: tituloDe(clave, alcance),
    texto: ponerMarcadores(crudo, m),
    fuentes: foto ? fuentesDeSeccion(clave, foto) : [],
    origen,
    visible: true,
    marcadores: marcadoresUsados(crudo, m),
  };
}

/**
 * Capa 3: una sección por cada una del alcance (salvo la nota, que solo la
 * pone el entrenador), en el orden de `SECCIONES`, con su texto por reglas y
 * los marcadores ya puestos. Las tablas van con el texto vacío (las pinta el
 * código desde `cifras`): están para poder ocultarlas.
 */
export function textosPorReglas(b: BaseDeLaRedaccion): SeccionDelInforme[] {
  const alcance = alcanceDeLasEntradas(b.entradas);
  const m = marcadoresDe(b);
  const partida = textosDePartida(b, m);
  return seccionesDelAlcance(alcance)
    .filter((d) => d.clave !== "nota")
    .map((d) => seccionDe(d.clave, alcance, d.redacta[alcance] === "ninguno" ? "" : (partida[d.clave] ?? ""), m, b.entradas.carrera, "reglas"));
}

/* ── Capa 4: la IA (una llamada por versión) ─────────────────────────────── */

/** El esquema de lo que devuelve la IA: un texto por sección con IA del alcance. */
export function esquemaDeLaRedaccion(alcance: Alcance): EsquemaDeLaRedaccion {
  return z.object(Object.fromEntries(clavesConIa(alcance).map((k) => [k, z.string()])) as Record<string, z.ZodString>);
}

const INTRO: Record<Alcance, string> = {
  personal:
    "Redactas en español de España, tuteando, los párrafos de un informe para preparar una carrera de resistencia (carrera a pie o triatlón). Recibes un JSON con la carrera (datos públicos de la organización), los tramos que contestó la persona y las cifras YA calculadas por reglas basadas en consensos científicos.",
  generico:
    "Redactas en español de España, tuteando, los textos de una guía de carrera igual para todos los corredores (no es un plan personal). Recibes un JSON con datos públicos de la carrera, sus rasgos y lo que es igual para todos, los marcadores disponibles y unos textos de partida.",
};

const NO_CAMBIES: Record<Alcance, string> = {
  personal: "No añadas consejos, productos, alimentos ni cantidades que no estén en las cifras. No cambies ninguna recomendación.",
  generico:
    "Nada de consejo médico, dosis, cantidades de comida o bebida ni ritmos: esta guía no da plan de nutrición ni de ritmo. No copies frases de la organización: escribe con tus palabras, claro y cercano.",
};

const PROHIBIDO =
  "Prohibido: litros por hora, sodio por hora, «bebe todo lo que puedas» o «adelántate a la sed», que el sodio o los electrolitos protejan de la hiponatremia o de los calambres, que beber prevenga el golpe de calor, porcentajes de deshidratación, perder peso o comer menos, dietas, suplementos, medicamentos, sauna o baños calientes, diagnósticos, horas de sueño, «la ciencia dice» o «está demostrado», correr la segunda mitad más rápido como regla, ritmo umbral, marcas comerciales.";

const CLIMA_TIPICO: Record<Alcance, string> = {
  personal:
    'Si el tiempo es lo típico del mes (clima.origen = "tipico"), no digas que hará calor: di que es lo típico y que el informe se rehace con la previsión {{dia_prevision}} (si ese marcador existe).',
  generico: 'Si el tiempo no es una previsión (cifras.rasgos.prevision = false), no digas que hará calor ni frío: di que es lo típico del mes.',
};

const BREVEDAD: Record<Alcance, string> = {
  personal: "Como mucho dos frases por sección, sin saludos, sin relleno y sin repetir lo de otra sección.",
  generico: "Titular breve y subtitular de una línea; entradilla de dos frases y párrafos de dos o tres frases; el resto, una o dos frases. Frases propias, sin citas de nadie, sin saludos ni relleno.",
};

/** Qué se pide en cada sección con IA (solo para el sistema; las claves y su orden son de `SECCIONES`). */
const QUE_PIDE: Record<Alcance, Partial<Record<ClaveDeSeccion, string>>> = {
  personal: {
    // Mejora 8 (4-dic): arriba van TRES cifras (`cifrasDelResumen`); la frase dice lo que ellas no dicen, o nada.
    resumen: "una sola frase con lo esencial que NO dicen las tres cifras de arriba (el tiempo con su ritmo, los hidratos por hora y la hora de salida)",
    prueba: "el recorrido y lo que pide la organización, en castellano",
    avituallamientos: "los puestos y qué llevar",
    nutricion: "comer y beber",
    dias_previos: "los días previos",
    gestion: "ritmo y reparto",
    tiempo: "el tiempo y la luz",
  },
  generico: {
    portada: "titular y subtitular, en dos piezas",
    prueba: "entradilla y de uno a cuatro párrafos, cada uno en su pieza",
    recorrido: "salida, meta y qué espera en cada tramo",
    logistica: "dorsal, consigna y cómo llegar",
    dia_d: "el día por horas",
    avituallamientos: "los puestos tal como los publica la organización",
    nutricion: "la entradilla de comer y beber, sin cantidades",
    tiempo: "el tiempo y la luz",
    entorno: "lo que hay cerca de la salida",
  },
};

/** El sistema de la redacción: el mismo esqueleto para los dos alcances, con sus secciones. */
export function sistemaDeLaRedaccion(alcance: Alcance): string {
  const secciones = clavesConIa(alcance)
    .map((k) => `${k} (${QUE_PIDE[alcance][k] ?? tituloDe(k, alcance).toLowerCase()})`)
    .join(", ");
  return `${INTRO[alcance]}

Reglas, sin excepción:
1. NO escribas ninguna cifra: ni dígitos ni números en letras («sesenta gramos», «una hora», «media hora»). Cuando haga falta un número o un dato, escribe EXACTAMENTE uno de los marcadores que se te dan, como {{hora_salida}}. No inventes marcadores ni datos.
2. ${NO_CAMBIES[alcance]}
3. ${PROHIBIDO}
4. ${CLIMA_TIPICO[alcance]}
5. ${BREVEDAD[alcance]} Si no hay nada útil que añadir, deja la sección vacía ("").
6. Secciones (las piezas de una misma sección, separadas por una línea en blanco): ${secciones}.`;
}

/**
 * Lo que es un marcador cuando su texto solo no lo dice y se puede confundir
 * con otro (QA 2-dic, el v8 de Carla: la IA escribió «un margen de
 * {{incertidumbre}} sobre el tiempo previsto», ±15 min con un plan de ±1 min).
 * Va junto a su texto en la lista de la petición.
 */
export const QUE_ES_EL_MARCADOR: Readonly<Record<string, string>> = {
  tiempo_previsto: "tu meta, un rango que YA lleva el margen de tu plan: no le añadas ningún margen ni «±»",
  incertidumbre: "lo que falla cualquier predicción de una maratón; NO es el margen de tu plan: úsalo solo para decir eso",
};

/**
 * LA PETICIÓN (una por versión): el sistema, los marcadores con su texto, lo
 * que ve la IA (`entradas_ia`, ya minimizado) y, en el genérico, los textos de
 * partida (las plantillas, SIN cifras). Nada de nadie.
 */
export function peticionDeLaRedaccion(b: BaseDeLaRedaccion, entradas_ia: EntradasParaLaIA): PeticionDeRedaccion {
  const alcance = alcanceDeLasEntradas(b.entradas);
  const lista = Object.entries(marcadoresParaLaIA(b))
    .map(([k, v]) => `{{${k}}} = ${v}${QUE_ES_EL_MARCADOR[k] ? ` (${QUE_ES_EL_MARCADOR[k]})` : ""}`)
    .join("\n");
  // Los rasgos van dentro de las cifras (`cifrasParaLaIA` los deja).
  const partes = [`Marcadores (úsalos tal cual; su texto lo pone el código):\n${lista}`, `Datos (JSON):\n${JSON.stringify(entradas_ia)}`];
  if (alcance === "generico") {
    const partida = textosDePartida(b, marcadoresDe(b));
    const conIa = Object.fromEntries(clavesConIa(alcance).map((k) => [k, partida[k] ?? ""]));
    partes.push(`Textos de partida (JSON, mejóralos sin cifras):\n${JSON.stringify(conIa)}`);
  }
  return { sistema: sistemaDeLaRedaccion(alcance), prompt: partes.join("\n\n"), esquema: esquemaDeLaRedaccion(alcance) };
}

/** «margen de ±15 min», «±90 s», «horquilla de 5 minutos»: un margen de tiempo y su valor. */
const MARGEN_DE_TIEMPO =
  /(?:±|\+\/-|más o menos|margen|banda|horquilla|tolerancia)\s*(?:de\s+)?(?:unos\s+)?±?\s*(\d+(?:[.,]\d+)?)\s*(h(?:oras?)?|min(?:utos?)?|s(?:eg(?:undos?)?)?)(?!\p{L})/giu;

/** Una frase que habla de lo que falla una PREDICCIÓN (ahí vale la incertidumbre de R7, no el margen del plan). */
const DE_LA_PREDICCION = /predic|pronóstic|pronostic|estimaci|\bfalla\b|\berror\b/i;

/**
 * EL MARGEN QUE DICE UN TEXTO tiene que ser el del plan (QA 2-dic, el v8 de
 * Carla: «un margen de ±15 min sobre el tiempo previsto» con un plan de ±1 min):
 * cada «margen/banda/horquilla/± N h/min/s» del texto, YA con los marcadores
 * puestos, vale la banda del plan (`tiempo_s`: la meta ± `R7.banda_objetivo_s`)
 * o, en una frase sobre lo que falla una predicción, la incertidumbre de R7.
 * Devuelve el primero que no (su fragmento), o null. Lo usa `aplicarRedaccion`
 * (la prosa de la IA): la cifra está en las cifras, pero no es ese margen.
 */
export function margenSinFuente(texto: string, cifras: Pick<CifrasDelInforme, "plan"> | null): string | null {
  const r = cifras?.plan?.ritmo;
  const banda = r?.tiempo_s ? Math.round((r.tiempo_s.lento - r.tiempo_s.rapido) / 2) : null;
  const error = r?.incertidumbre_min ? r.incertidumbre_min * 60 : null;
  for (const frase of texto.split(/(?<=[.!?…])\s+/)) {
    for (const x of frase.matchAll(MARGEN_DE_TIEMPO)) {
      const n = Number(x[1]!.replace(",", "."));
      const u = x[2]!.toLowerCase();
      const s = Math.round(u.startsWith("h") ? n * 3600 : u.startsWith("m") ? n * 60 : n);
      if (s === banda) continue;
      if (s === error && DE_LA_PREDICCION.test(frase)) continue;
      return x[0];
    }
  }
  return null;
}

/** Por sección, por qué no pasó la IA (solo claves, nunca el texto: G-01). */
export type RechazosDeLaRedaccion = Partial<Record<ClaveDeSeccion, string[]>>;

/**
 * Pone ENCIMA de las secciones por reglas lo que devolvió la IA y pase el
 * validador y su tope; lo vacío, ausente o rechazado se queda en reglas.
 * `leida`: si la respuesta tenía la forma del esquema.
 */
export function aplicarRedaccion(
  secciones: readonly SeccionDelInforme[],
  respuesta: unknown,
  b: BaseDeLaRedaccion,
): { secciones: SeccionDelInforme[]; rechazos: RechazosDeLaRedaccion; leida: boolean } {
  const alcance = alcanceDeLasEntradas(b.entradas);
  const leida = esquemaDeLaRedaccion(alcance).partial().safeParse(respuesta);
  if (!leida.success) return { secciones: [...secciones], rechazos: {}, leida: false };
  const conIa = new Set(clavesConIa(alcance));
  const m = marcadoresParaLaIA(b);
  const ctx = contextoDelValidador(b.cifras);
  const rechazos: RechazosDeLaRedaccion = {};
  const fuera = secciones.map((s) => {
    if (!conIa.has(s.clave)) return s;
    const texto = normalizarTexto((leida.data as Record<string, string | undefined>)[s.clave] ?? "");
    if (texto === "") return s;
    const no = validarTextoDeIa(texto, m, ctx).map((x) => x.clave);
    if (margenSinFuente(ponerMarcadores(texto, m), b.cifras) !== null) no.push("margen_sin_fuente");
    if (ponerMarcadores(texto, m).length > definicionDe(s.clave).tope_ia[alcance]) no.push("demasiado_largo");
    if (no.length > 0) {
      rechazos[s.clave] = [...new Set(no)];
      return s;
    }
    return seccionDe(s.clave, alcance, texto, m, b.entradas.carrera, "ia");
  });
  return { secciones: fuera, rechazos, leida: true };
}

export interface Redaccion {
  secciones: SeccionDelInforme[];
  uso: UsoDeLaIa | null;
  rechazos: RechazosDeLaRedaccion;
  /** ¿Se llegó a llamar a la IA y contestó con la forma del esquema? */
  conIa: boolean;
}

/** Capas 3 y 4: las reglas y, si hay redactor, la IA encima. Nunca lanza por la IA. */
export async function redactar(b: BaseDeLaRedaccion, entradas_ia: EntradasParaLaIA, redactor: Redactor | null): Promise<Redaccion> {
  const base = textosPorReglas(b);
  if (!redactor || clavesConIa(alcanceDeLasEntradas(b.entradas)).length === 0) return { secciones: base, uso: null, rechazos: {}, conIa: false };
  let r: RespuestaDelRedactor;
  try {
    r = await redactor(peticionDeLaRedaccion(b, entradas_ia));
  } catch {
    return { secciones: base, uso: null, rechazos: {}, conIa: false };
  }
  if (r.textos === null || r.textos === undefined) return { secciones: base, uso: r.uso, rechazos: {}, conIa: false };
  const a = aplicarRedaccion(base, r.textos, b);
  return { secciones: a.secciones, uso: r.uso, rechazos: a.rechazos, conIa: a.leida };
}

/* ── Las piezas del informe personal ─────────────────────────────────────── */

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

/**
 * Las piezas del informe PERSONAL por reglas (era `textosPorReglas`, informe.ts):
 * un texto por sección con prosa, con las cifras ya puestas (son del código).
 */
/**
 * R1 + R2 (pc-reglas-1.5): lo que ya toma, lo más que toma ese día y, si da tiempo, a dónde
 * llega entrenándolo. «Has entrenado hasta 30 g/h: el día de la carrera, como mucho 45. Si
 * quieres llegar a 60, entrénalo 2 semanas.» Rendimiento, no salud: ni síntomas ni consejo médico.
 */
export function lineaDeLoTolerado(t: NonNullable<PlanDelInforme["hidratos"]["segun_lo_tolerado"]>, r2: PlanDelInforme["intestino"]): string {
  const ya = t.tolerado_gh > 0 ? `Has entrenado hasta ${t.tolerado_gh} g/h` : "Aún no tomas hidratos en tus entrenos";
  const subir =
    r2.llegar_a_gh && r2.semanas_para_llegar
      ? ` Si quieres llegar a ${r2.llegar_a_gh} g/h, entrénalo ${r2.semanas_para_llegar} ${r2.semanas_para_llegar === 1 ? "semana" : "semanas"} en tus sesiones largas.`
      : r2.da_tiempo === false
        ? " Para subir más ya no da tiempo antes de la carrera."
        : "";
  return `${ya}: el día de la carrera, como mucho ${t.techo_gh} g/h.${subir}`;
}

/**
 * R8 (pc-reglas-1.5): su sesión más larga se queda corta para el tiempo previsto. Solo el
 * aviso y salir en la mitad lenta de su rango (de la meta al extremo lento); el plan no se mueve.
 */
export function lineaDeLaTiradaLarga(t: NonNullable<PlanDelInforme["tirada_larga"]>, r: PlanDelInforme["ritmo"]): string {
  const s = r.tramos[0]?.s_km;
  const lenta = s ? ` (${fmtRangoDeRitmo({ rapido: Math.round((s.rapido + s.lento) / 2), lento: s.lento })})` : "";
  const larga = t.sesion_larga_max_min ? fmtDuracion(t.sesion_larga_max_min * 60) : null;
  const carrera = t.duracion_min ? fmtDuracion(t.duracion_min * 60) : null;
  const cuanto = larga && carrera ? `: no pasa de ${larga} y prevés unas ${carrera} de carrera` : "";
  return `Tu sesión más larga se queda corta para el tiempo que prevés${cuanto}. Sal en la mitad lenta de tu rango${lenta} y guarda fuerzas para el final.`;
}

function piezasDelInforme(plan: PlanDelInforme, carrera: CarreraDeLasPiezas): Record<PiezaDelInforme, string> {
  const m = marcadoresDelPlan(plan, carrera);
  const t: Record<PiezaDelInforme, string[]> = {
    resumen: [],
    prueba: [],
    avituallamientos: [],
    nutricion: [],
    dias_previos: [],
    gestion: [],
    tiempo: [],
  };

  // Resumen: lo que NO dicen las cifras grandes de encima (el tiempo, el ritmo y los hidratos por hora,
  // `cifrasDelResumen`; QA del dueño, 3-dic): sin repetir sus cifras. Ni un ritmo distinto del del plan:
  // el ritmo es el de la cifra grande (`m.ritmo`), y si «Ritmo y estrategia» está oculta, tampoco aquí.
  if (plan.duracion.origen === "tipica") t.resumen.push("El tiempo es una estimación genérica: con tu objetivo o una marca, lo afino.");
  if (m.hidratos) t.resumen.push("Los hidratos de carrera, ensayados antes en entrenos.");
  if (m.ritmo) t.resumen.push("Al ritmo del plan, nunca más rápido en la primera mitad.");

  // La prueba
  t.prueba.push("Manda el reglamento oficial de la organización: revisa cortes, material y reglas antes de la salida.");

  // Avituallamientos: POR TIPO (juicio de calidad 29-nov) y, si lleva lo suyo, por su causa real.
  const av = plan.avituallamientos;
  if (!av.publicados) t.avituallamientos.push("La organización aún no ha publicado dónde están los puestos: lleva lo que vayas a tomar y revisa la guía del atleta.");
  for (const tr of av.tramos) {
    if (tr.puestos.length === 0) continue;
    const r = tr.recuento ?? recuentoDePuestos(tr.puestos);
    const donde = tr.tramo === "bici" ? "en la bici" : "a pie";
    const partes: string[] = [];
    if (r.agua > 0) partes.push(`${r.agua} ${r.agua === 1 ? "puesto" : "puestos"} de agua ${donde}, el primero en el km ${coma(r.km_agua[0]!, 1)}`);
    else partes.push(`${r.total} ${r.total === 1 ? "puesto" : "puestos"} ${donde}, sin agua publicada`);
    if (r.geles > 0) partes.push(`geles en ${r.geles === 1 ? "el km" : "los km"} ${listaDeKm(r.km_geles)}`);
    if (r.solido > 0) partes.push(`algo sólido ${kmDelSolido(r)}`);
    t.avituallamientos.push(`${partes.join("; ")}.`.replace(/^./, (x) => x.toUpperCase()));
    const largo = tr.hueco_mas_largo;
    if (largo) t.avituallamientos.push(`El tramo más largo sin puesto va del km ${coma(largo.desde_km, 1)} al ${coma(largo.hasta_km, 1)}${largo.min ? ` (${fmtRango(largo.min, "min")})` : ""}.`);
  }
  t.avituallamientos.push("Agua: según la sed en cada puesto.");
  const tomasPropias = plan.tomas?.estado === "plan" && plan.tomas.tramos.some((x) => x.tomas.some((y) => y.de === "propio"));
  if (tomasPropias) {
    t.avituallamientos.push(
      `Los geles de tu plan los llevas tú: son los que has probado en tus entrenos${(plan.tomas?.carrera ?? []).some((c) => !c.cuenta) ? "; los de la carrera no cuentan si no los has probado" : ""}.`,
    );
  } else if (av.llevar_propio) {
    const por = av.llevar_propio_por;
    t.avituallamientos.push(
      por === "hueco_largo"
        ? "Hay un tramo largo sin puesto: lleva tus propios hidratos, los que ya probaste."
        : por === "sin_hidratos"
          ? "Los puestos no dan hidratos: lleva los tuyos, los que ya probaste."
          : "Lleva tus propios hidratos, los que ya probaste: los puestos no cubren lo que toca.",
    );
  }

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
    if (h.segun_lo_tolerado) t.nutricion.push(lineaDeLoTolerado(h.segun_lo_tolerado, plan.intestino));
    else if (h.segun_entreno && h.segun_entreno !== "mas_de_60") t.nutricion.push("La banda va con lo que ya tomas en tus entrenos: si quieres más, súbelo antes en tiradas largas, no el día de la carrera.");
    else if (h.recortado_por === "intestino") t.nutricion.push("Sin haber entrenado el estómago a más de 60 g/h, no pases de esa cifra.");
  }
  if (plan.bebida.banda) t.nutricion.push(BEBIDA[plan.bebida.banda]!);
  else if (plan.bebida.motivo === "menos_de_60_min") t.nutricion.push("En una prueba de esta duración no hace falta un plan de bebida: bebe si tienes sed.");
  if (plan.sodio.banda) t.nutricion.push(SODIO[plan.sodio.banda]!);
  // La carga y el desayuno del día D (R3 y R4) NO van en la prosa: los pinta el código, con sus
  // líneas fijas, en «Tu carga de hidratos, comida a comida» (`seccionDeLaCarga`, informe.ts; C6).
  const cafeTomas = plan.tomas?.cafeina.total_mg ?? 0;
  const condiciones = `solo si ya la probaste en entrenos${plan.cafeina.solo_si_adulto ? " y eres mayor de edad" : ""}. Nunca en embarazo o lactancia, ni con una afección cardiaca o de ansiedad.`;
  if (plan.cafeina.aplica && m.cafeina) {
    // R11 + P3/P4 (29-nov): la de antes de la salida, con lo que deja el tope de toda la carrera tras las tomas.
    t.nutricion.push(`Cafeína, opcional: ${m.cafeina} unos ${plan.cafeina.minutos_antes} min antes de la salida${cafeTomas > 0 ? ", y la de tus tomas solo en la segunda mitad" : ""}, ${condiciones}`);
  } else if (plan.cafeina.aplica && cafeTomas > 0) {
    // Las tomas ya llegan al tope (juicio de calidad 29-nov): ese día no hay más cafeína que la de los geles.
    t.nutricion.push(`Cafeína: la de tus geles, solo en la segunda mitad (${cafeTomas} mg, el tope de todo el día): ese día, el café del desayuno, descafeinado; ${condiciones}`);
    // Los avisos de §2.3 (VALIDACION-SALUD-CONSUMO) NO van en la prosa: son frases fijas que los dos pintores
    // ponen junto a la cafeína (`avisosDeLaCafeina`); aquí saldrían dos veces en la misma hoja.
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
    t.gestion.push(
      plan.ritmo_por_tramos?.aplica && !plan.ritmo_por_tramos.llano
        ? "Reparte el esfuerzo parejo, no el ritmo: tu plan de ritmo va más lento donde sube o el viento pega de cara y más rápido donde baja o empuja."
        : "Primera mitad no más rápida que tu ritmo; reparte parejo.",
    );
    if (r.frenazo_tipico_pct) t.gestion.push(`En maratón popular la segunda mitad suele salir un ${coma(r.frenazo_tipico_pct.min, 1)}–${coma(r.frenazo_tipico_pct.max, 1)} % más lenta: salir rápido lo agrava.`);
    if (r.objetivo_mas_rapido_que_la_marca) t.gestion.push("Tu objetivo es más rápido que lo que da tu marca: háblalo con tu entrenador antes de salir a por él.");
    if (r.objetivo_mas_lento_que_la_marca) t.gestion.push("Tu objetivo es más lento de lo que indica tu marca reciente: el plan va a tu objetivo.");
    if (plan.tirada_larga?.corta) t.gestion.push(lineaDeLaTiradaLarga(plan.tirada_larga, r));
    if (r.ajuste_calor)
      t.gestion.push(
        r.origen === "objetivo"
          ? `Calor previsto: lo esperable es ir un ${fmtRango(r.ajuste_calor.pct, "%", 1)} más lento que tu objetivo; en populares puede ser más. Si aprieta, el plan B.`
          : `Calor previsto: tu meta ya va un ${fmtRango(r.ajuste_calor.pct, "%", 1)} más lenta; en populares puede ser más.`,
      );
    const cada = plan.pasos?.find((p) => p.tipo === "km")?.km;
    if ((plan.pasos?.length ?? 0) > 1) t.gestion.push(`Lleva tus pasos${cada ? ` de cada ${coma(cada, 1)} km` : ""} y de la media: mira el reloj en cada uno, no en cada zancada.`);
    // El plan B (R8): una frase por clave, un sitio (`textoDelPlanB`).
    if (plan.plan_b) for (const k of plan.plan_b.claves) t.gestion.push(textoDelPlanB(k, plan.plan_b));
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
  // El calentamiento (CA): una frase, la de `textoDelCalentamiento`.
  if (plan.calentamiento) t.gestion.push(textoDelCalentamiento(plan.calentamiento));

  // El tiempo
  if (plan.clima.origen === "prevision") t.tiempo.push("Previsión para el día de la carrera: puede cambiar todavía; sigue las banderas de la organización.");
  else if (plan.clima.origen === "tipico")
    t.tiempo.push(`Lo típico del mes en la sede, no una previsión${plan.clima.dias_hasta_la_prevision ? `: el informe se rehace con la previsión real a D-7` : ""}.`);
  else t.tiempo.push("No tenemos el tiempo típico de esta sede; el informe se rehace con la previsión real a D-7.");

  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.join(" ")])) as Record<PiezaDelInforme, string>;
}

/** Las URL de las que sale cada sección (las de la ficha). */
function fuentesDeSeccion(clave: ClaveDeSeccion, c: Pick<FotoDeLaCarrera, "fuentes" | "normativa_url">): string[] {
  const f = c.fuentes;
  const de = (...ks: string[]) => [...new Set(ks.map((k) => f[k]).filter((x): x is string => typeof x === "string"))];
  if (clave === "prueba") return [...new Set([...(c.normativa_url ? [c.normativa_url] : []), ...de("fecha", "salida_hora", "cortes", "recorrido.bici.perfil")])];
  if (clave === "avituallamientos") return de("avituallamientos");
  if (clave === "logistica" || clave === "dia_d") return de("logistica", "salida_hora");
  if (clave === "tiempo") return de("clima_tipico", "natacion.temperatura_agua_tipica_c", "recorrido.natacion.temperatura_agua_c");
  return [];
}

/* ── Las plantillas de la guía (el genérico, y frases públicas del personal) ── */

/** FNV-1a de 32 bits: la misma clave da siempre la misma elección. */
export function huella(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const elegir = <T>(lista: readonly T[], semilla: string): T => lista[huella(semilla) % lista.length]!;

/** Plantillas que valen para estos rasgos; si ninguna lleva condición que se cumpla, las generales. */
interface Plantilla {
  si?: (r: RasgosDeLaRedaccion, m: Record<string, string>) => boolean;
  texto: string;
}

function una(lista: readonly Plantilla[], r: RasgosDeLaRedaccion, m: Record<string, string>, semilla: string): string {
  const condicionadas = lista.filter((p) => p.si && p.si(r, m));
  const generales = lista.filter((p) => !p.si);
  const pool = condicionadas.length > 0 ? condicionadas : generales;
  return pool.length > 0 ? elegir(pool, semilla).texto : "";
}

const hay = (m: Record<string, string>, ...k: string[]) => k.every((x) => x in m);

/* ── Las plantillas ──────────────────────────────────────────────────────── */

const TITULARES: readonly Plantilla[] = [
  { si: (r) => r.disciplina === "maraton" && r.llano, texto: "Llano, rápido y tuyo" },
  { si: (r) => r.disciplina === "maraton" && r.ciudad, texto: "La ciudad entera, a tu paso" },
  { si: (r) => r.disciplina === "media" && r.ciudad, texto: "Media ciudad, una sola meta" },
  { si: (r) => r.disciplina === "triatlon" && r.mar, texto: "Mar, asfalto y meta" },
  { si: (r) => r.disciplina === "triatlon", texto: "Nadar, pedalear y correr: un solo día" },
  { si: (r) => r.multitud, texto: "Miles de historias, una línea de salida" },
  { texto: "Todo lo que necesitas saber antes de salir" },
  { texto: "Tu carrera, sin sorpresas" },
  { texto: "Llega con todo resuelto" },
];

const SUBTITULARES: readonly Plantilla[] = [
  { si: (_r, m) => hay(m, "sede", "dia_semana"), texto: "{{sede}}, {{dia_semana}} {{fecha}}. La guía para llegar a la salida con todo resuelto." },
  { si: (_r, m) => hay(m, "sede"), texto: "{{sede}}, {{fecha}}. Recorrido, logística, el día por horas y lo que hay cerca." },
  { texto: "{{fecha}}. Recorrido, logística, el día por horas y lo que hay cerca." },
];

const ENTRADILLAS: readonly Plantilla[] = [
  {
    si: (r, m) => r.ciudad && r.llano && hay(m, "sede"),
    texto: "{{carrera}} recorre {{sede}} por un trazado que la organización da por llano: de los que invitan a ir cómodo desde el principio y a guardar fuerzas para el final.",
  },
  {
    si: (r, m) => r.ciudad && hay(m, "sede"),
    texto: "{{carrera}} convierte las calles de {{sede}} en un circuito para {{distancia}}. Esta guía junta en un solo sitio lo que la organización publica, para que llegues sin buscar nada.",
  },
  {
    si: (r, m) => r.disciplina === "triatlon" && hay(m, "sede"),
    texto: "{{carrera}} se disputa en {{sede}}: nadar, pedalear y correr el mismo día, con transiciones que también cuentan. Aquí está lo que necesitas tener claro antes de la salida.",
  },
  {
    si: (_r, m) => hay(m, "sede"),
    texto: "{{carrera}} se corre en {{sede}} el {{dia_semana}} {{fecha}}. Esta guía reúne lo que publica la organización y lo que hay alrededor, contado claro.",
  },
  { texto: "{{carrera}}, {{fecha}}. Esta guía reúne lo que publica la organización y lo que hay alrededor, contado claro." },
];

const PARRAFO_RECORRIDO: readonly Plantilla[] = [
  {
    si: (_r, m) => hay(m, "lugar_salida", "lugar_meta"),
    texto: "La salida está en {{lugar_salida}} y la meta en {{lugar_meta}}. Llega con margen: el acceso a la salida se llena antes de lo que parece.",
  },
  {
    si: (r, m) => hay(m, "lugar_salida") && r.vueltas !== null,
    texto: "Se sale desde {{lugar_salida}} y el circuito se repite {{vueltas}} veces: la segunda vuelta ya la conoces, úsalo a tu favor.",
  },
  { si: (_r, m) => hay(m, "lugar_salida"), texto: "La salida está en {{lugar_salida}}. Llega con margen: el acceso a los cajones se llena antes de lo que parece." },
  { texto: "El recorrido completo, con sus planos, está en la web oficial: mira dónde están la salida y la meta antes del día de la carrera." },
];

const PARRAFO_AMBIENTE: readonly Plantilla[] = [
  {
    si: (r, m) => r.multitud && hay(m, "corredores"),
    texto: "Seréis {{corredores}} corredores: los primeros metros van apretados, así que no gastes energía en adelantar; el sitio aparece solo.",
  },
  { si: (r) => r.oleadas, texto: "La salida va por oleadas: la tuya depende del tiempo que acreditaste. Mira a qué hora sale la tuya y cuenta con ella para todo lo demás." },
  { si: (r) => r.mar_en === "todo", texto: "El mar está cerca de todo el recorrido: mira la bandera y la previsión, porque el viento puede cambiar mucho la carrera." },
  { si: (r) => r.mar_en === "natacion", texto: "La natación es en el mar: mira la bandera y la previsión, porque el viento y el oleaje pueden cambiarla mucho." },
  { si: (r) => r.mar && (r.mar_en === "cerca" || r.mar_en == null), texto: "El mar está cerca: mira la previsión, porque el viento puede cambiar mucho la carrera." },
  { si: (r) => r.llano, texto: "Llano no significa fácil: sin cuestas que marquen el ritmo, lo difícil es no salir más rápido de lo que toca." },
  { texto: "Lee esta guía con calma unos días antes y otra vez la víspera: así el día de la carrera solo tendrás que correr." },
];

const PARRAFO_CORTE: readonly Plantilla[] = [
  { si: (_r, m) => hay(m, "corte"), texto: "El tiempo límite lo marca la organización: {{corte}}. Si vas justo, tenlo presente desde la salida." },
  { texto: "Consulta en el reglamento si hay tiempos de paso o de cierre: es lo único que no se puede recuperar en carrera." },
];

const TIEMPO: readonly Plantilla[] = [
  {
    si: (r, m) => r.prevision && hay(m, "aire"),
    texto: "Es la previsión para las horas de carrera, no lo típico del mes: {{aire}}. Vuelve a mirarla la víspera, porque a pocos días todavía cambia.",
  },
  {
    si: (r, m) => !r.prevision && hay(m, "aire"),
    texto: "Esto es lo típico del mes en la sede, no una previsión: {{aire}}. La previsión real llega cuando falten pocos días; pide entonces la guía de nuevo.",
  },
  { texto: "La ficha de la carrera no trae el clima típico del mes. La previsión real llega cuando falten pocos días; pide entonces la guía de nuevo." },
];

const RECORRIDO: readonly Plantilla[] = [
  { si: (r) => r.ciudad && r.llano, texto: "Un circuito urbano y llano: los avituallamientos y los cortes, sobre la regla de kilómetros." },
  { si: (r) => r.ciudad, texto: "Un circuito por la ciudad: dónde se sale, dónde se llega y qué te espera en cada tramo." },
  { texto: "Dónde se sale, dónde se llega y qué te espera en cada tramo." },
];

const AVITUALLAMIENTOS: readonly Plantilla[] = [
  {
    si: (r, m) => r.geles && hay(m, "puestos_de_agua", "primer_puesto", "puntos_de_geles", "puestos_con_geles"),
    texto: "Hay {{puestos_de_agua}} puestos de agua, el primero en {{primer_puesto}}, y {{puntos_de_geles}} de geles ({{puestos_con_geles}}). Si vas a tomar los de la carrera, que sean como los que ya probaste.",
  },
  {
    si: (_r, m) => hay(m, "puestos_de_agua", "primer_puesto"),
    texto: "Hay {{puestos_de_agua}} puestos de agua; el primero está en {{primer_puesto}}. En carrera, nada que no hayas probado antes en un entreno.",
  },
  { texto: "Tal como los publica la organización. En carrera, nada que no hayas probado antes en un entreno." },
];

const COMER_Y_BEBER: readonly Plantilla[] = [
  {
    si: (r, m) => r.geles && hay(m, "puestos_con_geles"),
    texto: "Lo que da la organización y cuándo: hay geles en {{puestos_con_geles}}. Lo que vayas a tomar ese día, que lo hayas probado antes en tus entrenos.",
  },
  { texto: "Lo que da la organización y cuándo comer antes de salir. Lo que vayas a tomar ese día, que lo hayas probado antes en tus entrenos." },
];

const LOGISTICA: readonly Plantilla[] = [
  { si: (_r, m) => hay(m, "dorsal_lugar", "dorsal_dias"), texto: "El dorsal se recoge en {{dorsal_lugar}} ({{dorsal_dias}}). Llévalo resuelto antes de la víspera: ese día, mejor descansar." },
  { si: (_r, m) => hay(m, "dorsal_lugar"), texto: "El dorsal se recoge en {{dorsal_lugar}}. Llévalo resuelto antes de la víspera: ese día, mejor descansar." },
  { texto: "Lo que publica la organización sobre el dorsal, la feria, la consigna y cómo llegar." },
];

const DIA_D: readonly Plantilla[] = [
  {
    si: (r, m) => r.oleadas && hay(m, "primera_oleada", "ultima_oleada"),
    texto: "La salida va por oleadas, de las {{primera_oleada}} a las {{ultima_oleada}}: la tuya es la de la marca que acreditaste. Las horas de abajo cuentan desde la salida de tu oleada.",
  },
  {
    si: (r, m) => r.oleadas && !hay(m, "primera_oleada"),
    texto: "La salida va por oleadas: la tuya depende de la marca que acreditaste. Las horas de abajo cuentan desde la salida de tu oleada.",
  },
  { si: (r) => r.madrugada && !r.oleadas, texto: "Se sale antes de que amanezca: prepara la ropa y la bolsa la noche anterior y deja el despertador puesto con margen." },
  { si: (r, m) => !r.oleadas && hay(m, "hora_salida"), texto: "Todo cuenta hacia atrás desde la salida, a las {{hora_salida}}. Las horas de la organización mandan; las demás son una guía general." },
  { texto: "Las horas de la organización mandan; las demás son una guía general." },
];

const ALREDEDORES: readonly Plantilla[] = [
  { texto: "Lo que hay cerca de la salida, según OpenStreetMap. Los horarios cambian en festivos y días de carrera: confírmalos antes de ir." },
  { texto: "Alojamiento, compra y salud cerca de la salida, según OpenStreetMap. Confirma los horarios antes de ir: en días de carrera cambian." },
];

// El cierre habla el ENTRENADOR, en primera persona (el dueño, 30-nov): lo firma debajo con su nombre.
const CIERRE: readonly Plantilla[] = [
  { texto: "Esta guía es igual para todos. Lo tuyo no cabe en ella: qué tomar y cuándo, a qué ritmo ir y cómo llegar fresco. Eso lo preparo contigo." },
];

/* ── Las frases motivadoras (banco PROPIO: nada de citas de famosos) ─────── */

type EtiquetaDeFrase = "general" | DisciplinaDeLaGuia | "ciudad" | "llano" | "mar" | "calor" | "frio" | "madrugada" | "multitud" | "vueltas";

export const FRASES: ReadonlyArray<{ de: EtiquetaDeFrase; texto: string }> = [
  { de: "general", texto: "La parte difícil ya la hiciste: fueron los entrenos." },
  { de: "general", texto: "No tienes que ganar a nadie. Solo llegar a tu meta." },
  { de: "general", texto: "Sal con la cabeza, termina con el corazón." },
  { de: "general", texto: "Cada kilómetro que dejas atrás ya es tuyo." },
  { de: "general", texto: "Hoy no se entrena. Hoy se disfruta lo entrenado." },
  { de: "general", texto: "El plan es sencillo: empezar tranquilo, seguir firme, acabar entero." },
  { de: "general", texto: "Cuando dude la cabeza, que respondan las piernas que entrenaste." },
  { de: "general", texto: "La línea de salida es el premio por todo lo anterior." },
  { de: "maraton", texto: "La maratón empieza de verdad cuando el resto se para a pensarlo." },
  { de: "maraton", texto: "Paciencia al principio, valentía al final." },
  { de: "maraton", texto: "No corres una maratón: corres el kilómetro que tienes delante, muchas veces." },
  { de: "media", texto: "Ni tan corta para regalarla, ni tan larga para temerla." },
  { de: "media", texto: "La primera mitad se corre con la cabeza; la segunda, con las ganas." },
  { de: "triatlon", texto: "Agua, bici y asfalto: capítulos de la misma historia." },
  { de: "triatlon", texto: "Las transiciones también se entrenan; hoy se cobran." },
  { de: "ciudad", texto: "Hoy la ciudad es tuya: sus calles, su ruido y su meta." },
  { de: "ciudad", texto: "Cada esquina con gente es un empujón que no se ve." },
  { de: "llano", texto: "En llano no hay excusas ni cuestas: solo tu cabeza y tu paso." },
  { de: "mar", texto: "El mar al lado y la meta delante. No hace falta más." },
  { de: "calor", texto: "Con calor gana quien sabe esperar." },
  { de: "frio", texto: "Frío en la salida, calor en la meta." },
  { de: "madrugada", texto: "Mientras la ciudad duerme, tú ya estás en marcha." },
  { de: "multitud", texto: "Miles de dorsales, y cada uno con su propia historia." },
  { de: "vueltas", texto: "La siguiente vuelta ya la conoces: úsala." },
];

/** Tres frases para la guía: primero las de sus rasgos, luego las generales; estable por la clave. */
export function frasesDeLaGuia(r: RasgosDeLaCarrera, clave: string): string[] {
  const etiquetas = new Set<EtiquetaDeFrase>(["general", r.disciplina]);
  if (r.ciudad) etiquetas.add("ciudad");
  if (r.llano) etiquetas.add("llano");
  if (r.mar) etiquetas.add("mar");
  if (r.calor) etiquetas.add("calor");
  if (r.frio) etiquetas.add("frio");
  if (r.madrugada) etiquetas.add("madrugada");
  if (r.multitud) etiquetas.add("multitud");
  if (r.vueltas) etiquetas.add("vueltas");
  const propias = FRASES.filter((f) => f.de !== "general" && etiquetas.has(f.de));
  const generales = FRASES.filter((f) => f.de === "general");
  const ordenar = (l: typeof FRASES) => [...l].sort((a, b) => huella(clave + a.texto) - huella(clave + b.texto));
  const fuera: string[] = [];
  for (const f of [...ordenar(propias).slice(0, 2), ...ordenar(generales)]) {
    if (fuera.length >= MAX_FRASES) break;
    if (!fuera.includes(f.texto)) fuera.push(f.texto);
  }
  return fuera;
}

/* ── Los textos por plantilla (SIN marcadores puestos) ───────────────────── */

/**
 * Las piezas de la GUÍA por reglas (plantillas por rasgos y huella), SIN los
 * marcadores puestos. Las usa el motor (`textosPorReglas`, alcance genérico) y,
 * hasta que pinte la versión aprobada (fase 3), `guiaDeLaCarrera`.
 */
export function textosPorPlantilla(r: RasgosDeLaRedaccion, m: Record<string, string>, clave: string): TextosDeLaGuia {
  const s = (pieza: string) => `${clave}:${pieza}`;
  const parrafos = [una(PARRAFO_RECORRIDO, r, m, s("p1")), una(PARRAFO_AMBIENTE, r, m, s("p2")), una(PARRAFO_CORTE, r, m, s("p3"))].filter(Boolean);
  return {
    portada: { titular: una(TITULARES, r, m, s("titular")), subtitular: una(SUBTITULARES, r, m, s("sub")) },
    carrera: { entradilla: una(ENTRADILLAS, r, m, s("entradilla")), parrafos },
    tiempo: una(TIEMPO, r, m, s("tiempo")),
    recorrido: una(RECORRIDO, r, m, s("recorrido")),
    avituallamientos: una(AVITUALLAMIENTOS, r, m, s("avituallamientos")),
    comer_y_beber: una(COMER_Y_BEBER, r, m, s("comer_y_beber")),
    logistica: una(LOGISTICA, r, m, s("logistica")),
    dia_d: una(DIA_D, r, m, s("dia_d")),
    alrededores: una(ALREDEDORES, r, m, s("alrededores")),
    frases: frasesDeLaGuia(r, clave),
    cierre: una(CIERRE, r, m, s("cierre")),
  };
}

/** Todas las plantillas (para la prueba: cada una tiene que pasar el validador con todos los marcadores). */
export const TODAS_LAS_PLANTILLAS: readonly string[] = [
  ...[TITULARES, SUBTITULARES, ENTRADILLAS, PARRAFO_RECORRIDO, PARRAFO_AMBIENTE, PARRAFO_CORTE, TIEMPO, RECORRIDO, AVITUALLAMIENTOS, COMER_Y_BEBER, LOGISTICA, DIA_D, ALREDEDORES, CIERRE]
    .flat()
    .map((p) => p.texto),
  DIA_D_DE_SU_OLEADA,
  ...FRASES.map((f) => f.texto),
];

