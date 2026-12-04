/**
 * EL CICLO DE VIDA de un informe de «Preparar carrera» (docs/specs/
 * preparar-carrera/MOTOR-UNICO.md §3): los estados de una versión, la FASE de la bandeja (derivada, no se guarda), qué
 * cambió entre la versión entregada y la nueva, y la decisión de la D-7.
 *
 *   · Tres cosas con estado: el expediente (`informes_carrera.estado`:
 *     `pendiente` = nada aprobado, `listo` = hay aprobado), la versión
 *     (`ESTADOS_DE_VERSION`) y la fase de la bandeja (`faseDeLaBandeja`).
 *     «Editado» no es un estado: es que la versión tiene enmiendas vigentes.
 *   · LA D-7 (D1 + P-1 del dueño, 29-nov): al aprobar, el entrenador elige el
 *     modo; la hoja trae marcado `revisar` (`MODO_D7_POR_DEFECTO`). Con
 *     `sola_si_no_cambia` (marcado a mano), la versión de D-7 se aprueba y se
 *     entrega SOLA solo con el texto YA APROBADO: no llama a la IA y copia su
 *     prosa (`conLaProsaAprobada`). Si cambia algo MATERIAL (`cambioMaterial`,
 *     el único sitio que lo dice; una prosa nueva de la IA y las tomas lo son),
 *     se queda «D-7 por revisar» y no sale nada. Una «por revisar» que nadie
 *     aprueba no sale nunca sola: la persona conserva la entregada
 *     (docs/legal/preparar-carrera/VALIDACION-DATOS.md §1).
 *
 * Puro. Lo usan `motor/servidor.ts` (el cron de D-7, aprobar) y
 * `motor/queries.ts` (la bandeja).
 */

import type { CifrasDelInforme, EntradasDelInforme, SeccionDelInforme } from "../modelo";
import type { ClaveDeAviso } from "../plan";
import { ritmoPorKm } from "../plan-de-ritmo";
import { resumenMaterialDeLasTomas } from "../tomas";
import type { Alcance } from "./secciones";

/* ── Los estados ─────────────────────────────────────────────────────────── */

/** El CHECK de `informes_carrera_versiones.estado`. */
export const ESTADOS_DE_VERSION = ["generando", "borrador", "en_revision", "aprobada", "entregada", "sustituida", "descartada", "error"] as const;
export type EstadoDeVersion = (typeof ESTADOS_DE_VERSION)[number];

/** El CHECK de `informes_carrera_versiones.motivo`. */
export const MOTIVOS_DE_VERSION = ["solicitud", "regenerar", "respuestas", "parametros", "d7"] as const;
export type MotivoDeVersion = (typeof MOTIVOS_DE_VERSION)[number];

/** El CHECK de `informes_carrera.d7_modo` (§3.5). */
export const MODOS_D7 = ["sola_si_no_cambia", "revisar", "sin_d7"] as const;
export type ModoD7 = (typeof MODOS_D7)[number];

/**
 * El modo que propone la hoja de aprobar. En el personal, `revisar` (P-1 del
 * dueño, 29-nov; privacidad por defecto, art. 25.2 RGPD): «sola si no cambia»
 * se marca a mano. La guía genérica no se rehace a D-7. La base dice lo mismo
 * (`d7_modo default 'revisar'` y `informe_aprobar` sin modo: migración
 * 20261129140000).
 */
export const MODO_D7_POR_DEFECTO: Record<Alcance, ModoD7> = { personal: "revisar", generico: "sin_d7" };

/*
 * Qué transiciones valen (§3.2) NO se repite aquí: lo dice, en un solo sitio,
 * el disparador de la base (`private.informes_versiones_al_cambiar`, migración
 * 20261128160000; `error → sustituida` desde la 34). El servidor nunca mueve
 * un estado a mano: llama a la RPC y la base se niega si no vale.
 */

/** Las versiones que el entrenador todavía puede tocar (enmendar, aprobar, descartar). */
export const esEditable = (estado: EstadoDeVersion): boolean => estado === "borrador" || estado === "en_revision";

/* ── La generación que no acaba (30-nov) ─────────────────────────────────── */

/**
 * Los minutos tras los que una versión que sigue `generando` se da por
 * PERDIDA: cuenta como fallida y se puede reintentar (`informe_version_dar_por_fallida`,
 * migración 20261130110000, que no admite menos de 5). Una generación normal
 * tarda menos de 2 minutos (la IA, 60 s y un reintento); la función de Vercel
 * muere a los 5 (`maxDuration = 300`). `informe_version_abrir` la da por
 * perdida a los 15 por su cuenta (la red de debajo).
 */
export const MINUTOS_PARA_DAR_POR_PERDIDA = 10;

/** ¿Lleva `generando` más de `minutos`? Entonces la generación murió (la función cayó a medias): cuenta como fallida. */
export function estaColgada(v: { estado: EstadoDeVersion; creada_at?: string | null }, ahora: Date, minutos: number = MINUTOS_PARA_DAR_POR_PERDIDA): boolean {
  if (v.estado !== "generando" || !v.creada_at) return false;
  const t = Date.parse(v.creada_at);
  return Number.isFinite(t) && ahora.getTime() - t > minutos * 60_000;
}

/**
 * El motivo de una versión fallida (`error_mensaje`: un CÓDIGO, nunca un texto
 * de nadie, G-01) → lo que lee el entrenador. Los ponen `generarVersion`
 * (motor/servidor.ts) y la base (`abandonada`).
 */
const TEXTO_DEL_FALLO: Record<string, string> = {
  sin_carrera_del_catalogo: "La carrera ya no está en el catálogo.",
  sin_productos_del_catalogo: "No se pudieron leer los productos del catálogo.",
  fallo_del_motor: "El motor falló al prepararla.",
  abandonada: "Se quedó a medias (la generación se cortó).",
  colgada: "Lleva demasiado generándose: se dio por perdida.",
  no_se_pudo_guardar: "No se pudo guardar en la base.",
};

export function textoDelFallo(codigo: string | null | undefined): string {
  const c = (codigo ?? "").trim();
  if (!c) return "Falló sin motivo apuntado.";
  if (TEXTO_DEL_FALLO[c]) return TEXTO_DEL_FALLO[c];
  // `demasiado_grande:<columna>:<bytes>:<tope>` (lo mide `generarVersion` antes de gastar en la IA).
  const grande = /^demasiado_grande:([a-z_]+):(\d+):(\d+)$/.exec(c);
  if (grande) return `El informe no cabe en la base: «${grande[1]}» ocupa ${Math.ceil(Number(grande[2]) / 1024)} KB y el tope es ${Math.round(Number(grande[3]) / 1024)} KB.`;
  // `guardar:<motivo>` (la RPC o un CHECK de la tabla dijeron que no).
  const guardar = /^guardar:(.+)$/.exec(c);
  if (guardar) return `La base no la guardó (${guardar[1]}).`;
  return `Falló (${c}).`;
}

/* ── La fase de la bandeja (derivada) ────────────────────────────────────── */

/**
 * §3.1, más «salió sola» (entregada con visto bueno previo), «rechazado» (D12)
 * y «sin revisar» (migración 52: la entregó el sistema al recibir la petición
 * pública, con el interruptor del entrenador; le toca revisarla) y
 * «programada» (migración 55: generada y validada sola, se ENTREGA a su hora
 * si él no la detiene; la da `conLasProgramadas`, no las columnas de siempre).
 */
export const FASES_DE_LA_BANDEJA = [
  "solicitado",
  "generando",
  "borrador",
  "programada",
  "en_revision",
  "d7_por_revisar",
  "aprobado",
  "entregado",
  "salio_sola",
  "sin_revisar",
  "rechazado",
  "error",
] as const;
export type FaseDeLaBandeja = (typeof FASES_DE_LA_BANDEJA)[number];

/** Lo que mira la fase del expediente (columnas de `informes_carrera`). */
export interface ExpedienteParaLaFase {
  estado: "pendiente" | "listo" | "error";
  version_borrador: number | null;
  solicitado_at: string | null;
  entregado_at: string | null;
  aprobado_at: string | null;
  rechazado_at: string | null;
}

/** Lo que mira la fase de cada versión. */
export interface VersionParaLaFase {
  n: number;
  estado: EstadoDeVersion;
  motivo: MotivoDeVersion;
  aprobacion: "manual" | "previa" | null;
  aprobada_at?: string | null;
  /** Para dar por perdida la que sigue `generando` (`estaColgada`); sin ella, no se da. */
  creada_at?: string | null;
}

/**
 * (52) ¿La APROBÓ Y ENTREGÓ EL SISTEMA, sin que la revisara el entrenador?
 * «Generar y entregar al recibir» (`informe_auto_entregar`) es el único camino
 * que deja una versión que no es la de D-7 aprobada `previa` (la base lo ata con
 * el CHECK `informes_carrera_versiones_automatica`). Se deriva de columnas de
 * siempre: la bandeja no depende de que la 52 esté pegada.
 */
export const entregadaSinRevisar = (v: Pick<VersionParaLaFase, "motivo" | "aprobacion">): boolean => v.motivo !== "d7" && v.aprobacion === "previa";

/** (52) ¿La abrió el SISTEMA al recibir la petición pública? Sin autor y no es la D-7 (la única otra sin autor). */
export const generadaAlRecibir = (v: { motivo: MotivoDeVersion; creada_por: string | null }): boolean => v.creada_por === null && v.motivo !== "d7";

const ABIERTAS: readonly EstadoDeVersion[] = ["generando", "borrador", "en_revision", "error"];

/**
 * ¿Sigue abierta? Generando, borrador y en revisión, sí. Una en `error`, solo
 * si es la ÚLTIMA: si después se abrió otra, el error ya no es lo que le toca
 * al entrenador (la base la pasa a `sustituida` al abrir la nueva desde la 34;
 * antes se quedaba en `error` para siempre).
 */
function sigueAbierta(v: VersionParaLaFase, ultima: number): boolean {
  if (!ABIERTAS.includes(v.estado)) return false;
  return v.estado !== "error" || v.n === ultima;
}

/** La versión abierta: la de `version_borrador` o, si no está, la última sin cerrar. */
export function versionAbierta<V extends VersionParaLaFase>(e: Pick<ExpedienteParaLaFase, "version_borrador">, versiones: readonly V[]): V | null {
  const ultima = versiones.reduce((m, v) => Math.max(m, v.n), 0);
  if (e.version_borrador !== null) {
    const v = versiones.find((x) => x.n === e.version_borrador);
    if (v && sigueAbierta(v, ultima)) return v;
  }
  return [...versiones].sort((a, b) => b.n - a.n).find((v) => sigueAbierta(v, ultima)) ?? null;
}

/** La última versión que la persona ve o va a ver (entregada o aprobada). */
export function versionVigente<V extends VersionParaLaFase>(versiones: readonly V[]): V | null {
  return [...versiones].sort((a, b) => b.n - a.n).find((v) => v.estado === "entregada" || v.estado === "aprobada") ?? null;
}

/** Las que no tienen contenido: la que se está generando y la que falló (`estructuraDe` da null). */
const SIN_CONTENIDO: readonly EstadoDeVersion[] = ["generando", "error"];

/**
 * La última versión ANTERIOR a `n` con contenido: la base del arrastre y de
 * las respuestas al generar la `n`. No es `n - 1`, que puede ser una en
 * `error` (o la que aún se genera).
 */
export function ultimaConContenido<V extends Pick<VersionParaLaFase, "n" | "estado">>(versiones: readonly V[], n: number): V | null {
  return [...versiones].sort((a, b) => b.n - a.n).find((v) => v.n < n && !SIN_CONTENIDO.includes(v.estado)) ?? null;
}

/**
 * ¿Qué le toca al entrenador con este expediente? Lo abierto manda (y la de
 * D-7 abierta es «D-7 por revisar»); si no, una petición posterior a lo
 * entregado (D6: la entregada sigue a la vista y la petición entra como
 * solicitada) o un rechazo posterior a la petición (D12); si no, lo vigente.
 */
export function faseDeLaBandeja(e: ExpedienteParaLaFase, versiones: readonly VersionParaLaFase[], ahora?: Date): FaseDeLaBandeja {
  const abierta = versionAbierta(e, versiones);
  if (abierta) {
    // Con reloj: la que lleva demasiado generándose cuenta como fallida (se puede reintentar).
    if (abierta.estado === "generando") return ahora && estaColgada(abierta, ahora) ? "error" : "generando";
    if (abierta.estado === "error") return "error";
    if (abierta.motivo === "d7") return "d7_por_revisar";
    return abierta.estado === "en_revision" ? "en_revision" : "borrador";
  }
  const pedido = e.solicitado_at;
  if (e.rechazado_at && (!pedido || e.rechazado_at >= pedido)) return "rechazado";
  const vigente = versionVigente(versiones);
  const cerrado = [e.entregado_at, e.aprobado_at, vigente?.aprobada_at].filter((x): x is string => !!x).sort().at(-1) ?? null;
  if (pedido && (!cerrado || pedido > cerrado)) return "solicitado";
  if (vigente) {
    if (vigente.estado === "aprobada") return "aprobado";
    if (entregadaSinRevisar(vigente)) return "sin_revisar";
    return vigente.aprobacion === "previa" ? "salio_sola" : "entregado";
  }
  if (e.estado === "listo") return "entregado";
  return "solicitado";
}

/* ── Qué cambió entre la versión ENTREGADA y la nueva (§1.1 #12) ─────────── */

/** `cambios` de una versión: sin texto libre, solo claves y valores de las cifras. */
export interface CambiosEntreVersiones {
  /** El origen del tiempo de la nueva. */
  clima: "tipico" | "prevision" | null;
  hidratos_g_h?: { antes: unknown; ahora: unknown };
  hidratacion?: { antes: unknown; ahora: unknown };
  sodio?: { antes: unknown; ahora: unknown };
  ritmo_s?: { antes: unknown; ahora: unknown };
  neopreno?: { antes: unknown; ahora: unknown };
  /** Lo material de las tomas (`resumenMaterialDeLasTomas`): cuántas, qué se lleva, la cafeína, si llega, lo de la carrera. */
  tomas?: { antes: unknown; ahora: unknown };
  /** Los avisos que tiene la nueva y no la entregada. */
  avisos_nuevos?: string[];
  /** ¿Cambió algo que publica la organización? Y qué. */
  carrera_cambio: boolean;
  carrera_campos?: string[];
  /** El aviso de la clave de `material` (la lista: qué llevar), solo informativo. */
  material_nuevo?: string[];
  /**
   * Las secciones (solo sus CLAVES, sin texto) cuya prosa de la IA no es la
   * aprobada (`prosaNueva`): material (P-1). Solo si las dos versiones traen secciones.
   */
  prosa_nueva?: string[];
}

type VersionParaComparar = { entradas: EntradasDelInforme; cifras: CifrasDelInforme | null; secciones?: readonly SeccionConOrigen[] | null };

const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * El ritmo que se compara entre versiones: la meta (los dos extremos) y, con el plan de
 * ritmo (pc-reglas-1.3), el ritmo de cada km (`ritmoPorKm`): el viento nuevo lo mueve
 * aunque la meta (su objetivo) no se mueva.
 */
function ritmoParaComparar(plan: CifrasDelInforme["plan"] | null | undefined): { rapido: number; lento: number; s_km_por_km?: number[] } | null {
  const t = plan?.ritmo.tiempo_s;
  if (!t) return null;
  const r = plan?.ritmo_por_tramos;
  return r?.aplica ? { rapido: t.rapido, lento: t.lento, s_km_por_km: ritmoPorKm(r) } : { rapido: t.rapido, lento: t.lento };
}

const clavesDelMaterial = (c: CifrasDelInforme | null): string[] => (c?.material?.grupos ?? []).flatMap((g) => g.items as string[]);

/**
 * Lo que cambió de la versión ENTREGADA (`antes`) a la nueva (`ahora`): las
 * cifras que mueve el tiempo y lo que publica la organización. Compara con lo
 * que la persona tiene delante, no con lo típico recalculado.
 */
export function cambiosEntreVersiones(antes: VersionParaComparar, ahora: VersionParaComparar): CambiosEntreVersiones {
  const a = antes.cifras;
  const b = ahora.cifras;
  const fuera: CambiosEntreVersiones = { clima: b?.clima?.origen ?? ahora.entradas.clima?.origen ?? null, carrera_cambio: false };
  if (!igual(a?.hidratos_g_h, b?.hidratos_g_h)) fuera.hidratos_g_h = { antes: a?.hidratos_g_h ?? null, ahora: b?.hidratos_g_h ?? null };
  if (!igual(a?.hidratacion?.banda, b?.hidratacion?.banda)) fuera.hidratacion = { antes: a?.hidratacion?.banda ?? null, ahora: b?.hidratacion?.banda ?? null };
  if (!igual(a?.sodio?.banda, b?.sodio?.banda)) fuera.sodio = { antes: a?.sodio?.banda ?? null, ahora: b?.sodio?.banda ?? null };
  const ra = ritmoParaComparar(a?.plan);
  const rb = ritmoParaComparar(b?.plan);
  if (!igual(ra, rb)) fuera.ritmo_s = { antes: ra, ahora: rb };
  if (!igual(a?.material?.neopreno?.estado, b?.material?.neopreno?.estado)) {
    fuera.neopreno = { antes: a?.material?.neopreno?.estado ?? null, ahora: b?.material?.neopreno?.estado ?? null };
  }
  // Las tomas (NUTRICION-TOMAS §8). Una entregada de antes del 29-nov no las trae: solo cambia
  // si la nueva SÍ reparte o da cafeína (el entrenador aún no lo ha visto).
  const ta = resumenMaterialDeLasTomas(a?.plan?.tomas);
  const tb = resumenMaterialDeLasTomas(b?.plan?.tomas);
  const sinTomasAntes = !!a?.plan && a.plan.tomas === undefined;
  if (sinTomasAntes ? tb !== null && (tb.estado === "plan" || tb.cafeina.aplica) : !igual(ta, tb)) fuera.tomas = { antes: ta, ahora: tb };
  const nuevos = (b?.avisos ?? []).filter((x) => !(a?.avisos ?? []).includes(x));
  if (nuevos.length > 0) fuera.avisos_nuevos = nuevos;
  const material = clavesDelMaterial(b).filter((k) => !clavesDelMaterial(a).includes(k));
  if (material.length > 0) fuera.material_nuevo = material;
  const c = antes.entradas.carrera;
  const n = ahora.entradas.carrera;
  if (c && n) {
    const campos: string[] = [];
    if (c.fecha !== n.fecha) campos.push("fecha");
    if (c.hora_salida !== n.hora_salida) campos.push("hora_salida");
    if (!igual(c.avituallamientos, n.avituallamientos)) campos.push("avituallamientos");
    if (!igual(c.cortes, n.cortes)) campos.push("cortes");
    // Una foto de antes del 28-nov no trae `logistica`: eso no es un cambio de la organización.
    if (c.logistica !== undefined && !igual(c.logistica, n.logistica)) campos.push("logistica");
    fuera.carrera_cambio = campos.length > 0;
    if (campos.length > 0) fuera.carrera_campos = campos;
  }
  if (antes.secciones && ahora.secciones) {
    const prosa = prosaNueva(antes.secciones, ahora.secciones);
    if (prosa.length > 0) fuera.prosa_nueva = prosa;
  }
  return fuera;
}

/* ── La prosa aprobada (P-1) ─────────────────────────────────────────────── */

type SeccionConOrigen = Pick<SeccionDelInforme, "clave" | "texto" | "visible" | "origen">;

/**
 * Las secciones que cambian SOLAS con el tiempo de la D-7 (lo que el entrenador
 * delegó: típico → previsión; VALIDACION-DATOS §1, «riesgo que queda»): su
 * texto va por reglas y no cuenta como prosa nueva aunque antes fuera de la IA.
 */
export const SECCIONES_DEL_TIEMPO: readonly string[] = ["tiempo"];

const textoPlano = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/**
 * Las claves cuya PROSA DE LA IA no es la aprobada: es de la IA ahora y su
 * texto no es el entregado, o era de la IA y ahora dice otra cosa (salvo las
 * del tiempo). Lo de las reglas o del entrenador no cuenta. Material (P-1).
 */
export function prosaNueva(antes: readonly SeccionConOrigen[], ahora: readonly SeccionConOrigen[]): string[] {
  const fuera: string[] = [];
  for (const b of ahora) {
    if (b.visible === false) continue;
    const a = antes.find((x) => x.clave === b.clave);
    if (a && textoPlano(a.texto) === textoPlano(b.texto)) continue;
    const deLaIaAhora = b.origen === "ia" && textoPlano(b.texto) !== "";
    const deLaIaAntes = a?.origen === "ia" && !SECCIONES_DEL_TIEMPO.includes(b.clave);
    if (deLaIaAhora || deLaIaAntes) fuera.push(b.clave);
  }
  return fuera;
}

/**
 * LA D-7 QUE SALE SOLA no llama a la IA (P-1): sobre la estructura por reglas
 * (`nueva`), cada sección que en lo ENTREGADO era de la IA vuelve con SU texto
 * aprobado si los marcadores que usó valen lo mismo (`antes` / `ahora`: los de
 * `marcadoresDe`). Si alguno cambió, esa prosa ya no vale: se queda la de las
 * reglas y `prosaNueva` lo cuenta (la D-7 pasa a revisión). Las del tiempo no
 * se copian: van por reglas.
 */
export function conLaProsaAprobada(
  nueva: readonly SeccionDelInforme[],
  entregada: readonly SeccionDelInforme[],
  antes: Record<string, string>,
  ahora: Record<string, string>,
): SeccionDelInforme[] {
  return nueva.map((s) => {
    if (SECCIONES_DEL_TIEMPO.includes(s.clave)) return s;
    const a = entregada.find((x) => x.clave === s.clave);
    if (!a || a.origen !== "ia") return s;
    const siguen = (a.marcadores ?? []).every((k) => antes[k] !== undefined && antes[k] === ahora[k]);
    return siguen ? { ...s, texto: a.texto, origen: "ia", marcadores: a.marcadores ?? [], fuentes: a.fuentes } : s;
  });
}

/*
 * ── Lo que ve la persona: los TEXTOS y las cifras pintadas (QA 29-nov) ───
 * `cambios` (arriba) solo guarda claves de las cifras que deciden la D-7: con
 * los mismos números, una guía con otra prosa salía «Cambios frente a v1:
 * ninguno». Esto compara, al LEER (con la entregada que haya hoy, no con la
 * de cuando se generó), lo que la persona tiene delante: el texto de cada
 * sección (con las enmiendas ya puestas: lo aprobado `final` contra lo que se
 * ve) y los bloques de cifras que se pintan. Esto no decide la D-7 (se
 * enseña); lo que la frena, si es prosa nueva de la IA, es `prosaNueva` (P-1). Lo usa `app/(app)/competiciones/[id]`.
 */

export type CambioDeTexto = "texto" | "oculta" | "mostrada" | "nueva" | "quitada";

export interface TextoCambiado {
  clave: string;
  titulo: string;
  cambio: CambioDeTexto;
}

type SeccionParaComparar = Pick<SeccionDelInforme, "clave" | "titulo" | "texto" | "visible">;

const sinEspacios = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
const seVe = (s: SeccionParaComparar) => s.visible !== false;

/** Las secciones cuyo texto (o si se ve) cambió de la entregada (`antes`) a la que se ve (`ahora`), en el orden de `ahora`. */
export function textosCambiados(antes: readonly SeccionParaComparar[], ahora: readonly SeccionParaComparar[]): TextoCambiado[] {
  const fuera: TextoCambiado[] = [];
  for (const b of ahora) {
    const a = antes.find((x) => x.clave === b.clave);
    if (!a) {
      if (seVe(b) && sinEspacios(b.texto)) fuera.push({ clave: b.clave, titulo: b.titulo, cambio: "nueva" });
      continue;
    }
    if (seVe(a) && !seVe(b)) fuera.push({ clave: b.clave, titulo: b.titulo, cambio: "oculta" });
    else if (!seVe(a) && seVe(b)) fuera.push({ clave: b.clave, titulo: b.titulo, cambio: "mostrada" });
    else if (seVe(b) && sinEspacios(a.texto) !== sinEspacios(b.texto)) fuera.push({ clave: b.clave, titulo: b.titulo, cambio: "texto" });
  }
  for (const a of antes) if (!ahora.some((x) => x.clave === a.clave) && seVe(a) && sinEspacios(a.texto)) fuera.push({ clave: a.clave, titulo: a.titulo, cambio: "quitada" });
  return fuera;
}

/**
 * Los bloques de cifras que se pintan y no están ya en `cambios` (las bandas,
 * los hidratos, el ritmo y el neopreno sí lo están): el tiempo (sin cuándo se
 * consultó), la luz, el día D por horas, los puestos y la lista de material.
 */
export const BLOQUES_DE_CIFRAS = ["clima", "luz", "dia_d", "avituallamientos", "material"] as const;
export type BloqueDeCifras = (typeof BLOQUES_DE_CIFRAS)[number];

const delBloque = (c: CifrasDelInforme | null, b: BloqueDeCifras): unknown => {
  if (b !== "clima") return c?.[b] ?? null;
  const x = c?.clima;
  return x ? { ...x, consultado_at: null, fuente: null } : null;
};

export function bloquesCambiados(antes: CifrasDelInforme | null, ahora: CifrasDelInforme | null): BloqueDeCifras[] {
  return BLOQUES_DE_CIFRAS.filter((b) => !igual(delBloque(antes, b), delBloque(ahora, b)));
}

export interface ComparacionConLaEntregada {
  cifras: CambiosEntreVersiones;
  bloques: BloqueDeCifras[];
  textos: TextoCambiado[];
}

/** Todo lo que cambió de la entregada a la que se ve: cifras (`cambiosEntreVersiones`), bloques pintados y textos. */
export function comparacionConLaEntregada(
  entregada: VersionParaComparar & { secciones: readonly SeccionParaComparar[] },
  ahora: VersionParaComparar & { secciones: readonly SeccionParaComparar[] },
): ComparacionConLaEntregada {
  return { cifras: cambiosEntreVersiones(entregada, ahora), bloques: bloquesCambiados(entregada.cifras, ahora.cifras), textos: textosCambiados(entregada.secciones, ahora.secciones) };
}

/* ── ¿Es material? (D1, un solo sitio) ───────────────────────────────────── */

/**
 * Los avisos nuevos que SÍ son materiales: el calor (cambia la bebida, el
 * ritmo y la aclimatación) y que los puestos no cubran lo que toca (hay que
 * llevar hidratos propios o la organización quitó los puestos). Los que salen
 * solos con el paso del tiempo («faltan menos de 28 días», «la fecha pasó») o
 * hablan de las respuestas no lo son: si no, ninguna D-7 saldría nunca sola.
 */
export const AVISOS_MATERIALES: readonly ClaveDeAviso[] = ["calor_previsto", "calor_tipico", "llevar_hidratos_propios", "sin_puestos_publicados"];

/**
 * Lo MATERIAL en la D-7 (D1). Material = lo que cambia lo que la persona
 * HACE el día de la carrera, o lo que el entrenador aún no ha visto:
 *   · `hidratos_g_h`, `hidratacion`, `sodio`: lo que come y bebe;
 *   · `ritmo_s`: el tiempo previsto (la previsión de calor lo frena);
 *   · `neopreno`: si puede, debe o no puede nadar con él;
 *   · `tomas`: cuántas de cada producto, lo que se lleva, la cafeína (si
 *     aplica y su total), si llega a la banda y el producto o la certeza de
 *     lo que da la carrera (NUTRICION-TOMAS §8). Que se muevan los minutos
 *     por la previsión NO;
 *   · un aviso nuevo de `AVISOS_MATERIALES` (calor, puestos);
 *   · `carrera_cambio`: la organización cambió la fecha, la hora de salida
 *     (mueve todo el día D), los avituallamientos, los cortes o la logística;
 *   · `prosa_nueva`: una sección de la IA cuyo texto no es el aprobado (P-1
 *     del dueño, 29-nov: sale sola SOLO con el texto ya aprobado);
 *   · una enmienda en conflicto o un texto que no pasa el validador: nadie lo
 *     ha revisado, no puede salir solo.
 * NO es material: que el tiempo pase de típico a previsión con las mismas
 * bandas (con el texto del tiempo por reglas), un texto nuevo de las reglas, la
 * luz, o que la lista de material gane una prenda (`material_nuevo`, se enseña
 * pero no para la entrega).
 */
export const CAMBIOS_MATERIALES = [
  "hidratos_g_h",
  "hidratacion",
  "sodio",
  "ritmo_s",
  "neopreno",
  "tomas",
  "avisos_nuevos",
  "carrera_cambio",
  "prosa_nueva",
  "conflictos",
  "rechazos",
] as const;
export type CambioMaterial = (typeof CAMBIOS_MATERIALES)[number];

export function cambioMaterial(cambios: CambiosEntreVersiones, validacion: { conflictos?: number; rechazos?: number } = {}): { material: boolean; motivos: CambioMaterial[] } {
  const motivos: CambioMaterial[] = [];
  for (const k of ["hidratos_g_h", "hidratacion", "sodio", "ritmo_s", "neopreno", "tomas"] as const) if (cambios[k]) motivos.push(k);
  if ((cambios.avisos_nuevos ?? []).some((a) => (AVISOS_MATERIALES as readonly string[]).includes(a))) motivos.push("avisos_nuevos");
  if (cambios.carrera_cambio) motivos.push("carrera_cambio");
  if ((cambios.prosa_nueva ?? []).length > 0) motivos.push("prosa_nueva");
  if ((validacion.conflictos ?? 0) > 0) motivos.push("conflictos");
  if ((validacion.rechazos ?? 0) > 0) motivos.push("rechazos");
  return { material: motivos.length > 0, motivos };
}

/** Qué hace el cron con la versión nueva de D-7 según el modo que eligió el entrenador al aprobar (§3.5). */
export type DecisionDeLaD7 = "no_rehacer" | "salir_sola" | "por_revisar";

/**
 * Lo que, aparte de lo material, impide que la D-7 salga sola (lo dice
 * `informe_d7_contexto`): el entrenador tocó alguna enmienda DESPUÉS de
 * aprobar lo entregado (las vigentes ya no son las que aprobó), o hay algo
 * PENDIENTE posterior a lo entregado (`pendiente_posterior`, migración 34:
 * p. ej. el atleta volvió a pedirlo, D6). En los dos casos, por revisar.
 */
export interface FrenosDeLaD7 {
  editadasDespues?: boolean;
  pendientePosterior?: boolean;
}

export function decisionDeLaD7(modo: ModoD7, material: boolean, frenos: FrenosDeLaD7 = {}): DecisionDeLaD7 {
  if (modo === "sin_d7") return "no_rehacer";
  if (frenos.editadasDespues || frenos.pendientePosterior) return "por_revisar";
  return modo === "sola_si_no_cambia" && !material ? "salir_sola" : "por_revisar";
}
