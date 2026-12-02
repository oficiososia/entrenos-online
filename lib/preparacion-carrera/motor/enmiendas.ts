/**
 * LAS ENMIENDAS DEL ENTRENADOR (docs/specs/preparar-carrera/MOTOR-UNICO.md
 * §2.2 capas 5 y 6, §3.3): lo que cambia encima de la estructura del motor, y
 * cómo se valida.
 *
 *   · Qué se enmienda (la `ruta`, la misma forma que el CHECK de
 *     `informes_carrera_enmiendas`): `texto.<clave>` (una sección con texto),
 *     `nota.cabecera` (la nota del entrenador), `ocultar.<clave>` (solo las
 *     «ocultable» de `SECCIONES`), `respuesta.<clave>` (una respuesta de la
 *     persona) y `parametro.<regla>.<clave>` (dentro de su `rango_editable`,
 *     reglas.ts). Una CIFRA suelta no se enmienda (D2): se cambia su respuesta o
 *     su parámetro y el motor recalcula; esas dos generan OTRA versión
 *     (`entradasConEnmiendas`), el texto, la nota y ocultar, no.
 *   · `validarTextoEditado`: frases prohibidas con el contexto de la versión,
 *     cada número ∈ la estructura (D3, `motor/numeros.ts`: el mismo comprobador
 *     que el chat; una hora o un ritmo, ENTERO) o como `{{marcador}}` existente, sin enlaces fuera de las
 *     fuentes, sin correo ni teléfono, y nada de plan de bebida si la prueba
 *     dura menos de una hora.
 *   · El ARRASTRE entre versiones: al regenerar, cada enmienda vigente se
 *     vuelve a aplicar y queda EN CONFLICTO si (a) cambió el valor de un
 *     marcador que usa su texto, (b) su texto ya no pasa el validador o (c) su
 *     sección ya no está en el alcance. Una enmienda en conflicto BLOQUEA la
 *     aprobación hasta que el entrenador la confirme (la vuelve a guardar) o la
 *     retire.
 *   · La validación FINAL al aprobar (`validacionFinal`): la estructura entera,
 *     sin conflictos y con `entradas_ia` limpia.
 *
 * Puro. Lo llama `motor/servidor.ts` (enmendar, regenerar y aprobar).
 */

import { buscarFrasesProhibidas, MARCADOR, ponerMarcadores, type Rechazo } from "../frases-prohibidas";
import { marcasDeLasTomas } from "../tomas";
import { CLAVES_DE_RESPUESTA, tieneClavesProhibidasParaLaIA, validarRespuestas, type RespuestasDelFormulario, type SeccionDelInforme } from "../modelo";
import { DISTANCIAS_DEL_MOTOR, PARAMETROS_POR_DEFECTO, type Parametro, type ParametrosDelEntrenador, type Rango } from "../reglas";
import { cifraSinFuente, numeroEnLetras, numerosDe, relojesDe, relojesDeLosSegundos, relojSinFuente, textoAplanado } from "./numeros";
import type { EstructuraDelInforme } from "./preparar";
import { alcanceDeLasEntradas, cifrasDeOcultas, contextoDelValidador, marcadoresDe, marcadoresUsados, normalizarTexto, sinCifrasDeOcultas } from "./redaccion";
import { esClaveDeSeccion, esOcultable, llevaTexto, tituloDe, type ClaveDeSeccion } from "./secciones";

/* ── Las rutas ───────────────────────────────────────────────────────────── */

export const TIPOS_DE_ENMIENDA = ["texto", "nota", "ocultar", "respuesta", "parametro"] as const;
export type TipoDeEnmienda = (typeof TIPOS_DE_ENMIENDA)[number];

/** La MISMA forma que el CHECK de `informes_carrera_enmiendas.ruta` (la migración del motor único). */
export const RUTA_DE_ENMIENDA = /^(texto|nota|ocultar|respuesta|parametro)\.[a-z0-9_.]{1,60}$/;

/** La única ruta de la nota (va en la cabecera del informe). */
export const RUTA_DE_LA_NOTA = "nota.cabecera";

/** Topes de lo que escribe el entrenador (§3.3), con los marcadores ya puestos. */
export const TOPES_DE_ENMIENDA = { texto: 1200, nota: 600 } as const;

export type RutaLeida =
  | { tipo: "texto"; clave: ClaveDeSeccion }
  | { tipo: "nota" }
  | { tipo: "ocultar"; clave: ClaveDeSeccion }
  | { tipo: "respuesta"; clave: string }
  | { tipo: "parametro"; regla: string; clave: string };

/** La ruta leída, o `null` si no tiene la forma (ni la de la base ni una clave que exista). */
export function leerRutaDeEnmienda(ruta: string): RutaLeida | null {
  if (!RUTA_DE_ENMIENDA.test(ruta)) return null;
  const [tipo, ...resto] = ruta.split(".");
  const cola = resto.join(".");
  if (tipo === "nota") return ruta === RUTA_DE_LA_NOTA ? { tipo: "nota" } : null;
  if (tipo === "texto" || tipo === "ocultar") {
    if (!esClaveDeSeccion(cola) || cola === "nota") return null;
    return tipo === "texto" ? { tipo: "texto", clave: cola } : { tipo: "ocultar", clave: cola };
  }
  if (tipo === "respuesta") return (CLAVES_DE_RESPUESTA as readonly string[]).includes(cola) ? { tipo, clave: cola } : null;
  if (tipo === "parametro") {
    if (resto.length !== 2) return null;
    const regla = resto[0]!.toUpperCase();
    return { tipo, regla, clave: resto[1]! };
  }
  return null;
}

/** Lo que el motor necesita de una fila de `informes_carrera_enmiendas` (la de `motor/queries.ts` lo cumple). */
export interface EnmiendaDelMotor {
  id: string;
  ruta: string;
  despues: unknown;
  /** La versión sobre la que se hizo. */
  version_n: number;
  creada_at: string;
  retirada_at?: string | null;
  /** La versión en la que entró en conflicto (la apunta el servidor al arrastrar); null = ninguno. */
  conflicto_en?: number | null;
}

export const esVigente = (e: Pick<EnmiendaDelMotor, "retirada_at">): boolean => !e.retirada_at;

/** Las vigentes, la última de cada ruta (por `creada_at`): la que manda. */
export function enmiendasQueMandan<E extends EnmiendaDelMotor>(enmiendas: readonly E[]): E[] {
  const ultimas = new Map<string, E>();
  for (const e of [...enmiendas].filter(esVigente).sort((a, b) => a.creada_at.localeCompare(b.creada_at))) ultimas.set(e.ruta, e);
  return [...ultimas.values()];
}

/* ── Los parámetros editables (el rango vive en reglas.ts) ───────────────── */

type BloqueDeParametros = Record<string, Parametro<unknown>>;

const parametroDe = (regla: string, clave: string): Parametro<unknown> | null =>
  ((PARAMETROS_POR_DEFECTO as unknown as Record<string, BloqueDeParametros>)[regla]?.[clave] as Parametro<unknown> | undefined) ?? null;

/** El rango que el entrenador puede poner en un parámetro y su valor por defecto; `null` = no se edita. */
export function rangoEditable(regla: string, clave: string): { rango: Rango; porDefecto: unknown } | null {
  const p = parametroDe(regla, clave);
  return p?.rango_editable ? { rango: p.rango_editable, porDefecto: p.valor } : null;
}

/**
 * ¿Vale `valor` para un parámetro cuyo valor por defecto es `forma`? Misma
 * forma (un número, un `{min, max}` o un objeto de esos por distancia, con
 * claves de las que existen en el de por defecto o, si este viene vacío, de
 * `DISTANCIAS_DEL_MOTOR`; vacío vale: quita el parámetro) y cada número
 * dentro de `rango`; un `{min, max}` con `min ≤ max`.
 */
export function valorEnRango(valor: unknown, forma: unknown, rango: Rango): boolean {
  const dentro = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= rango.min && n <= rango.max;
  const esRango = (v: unknown): v is Rango => v !== null && typeof v === "object" && !Array.isArray(v) && "min" in v && "max" in v;
  if (typeof forma === "number") return dentro(valor);
  if (esRango(forma)) return esRango(valor) && Object.keys(valor).length === 2 && dentro(valor.min) && dentro(valor.max) && valor.min <= valor.max;
  if (forma !== null && typeof forma === "object" && !Array.isArray(forma)) {
    if (valor === null || typeof valor !== "object" || Array.isArray(valor)) return false;
    // Un objeto por distancia: cada clave, una de las del de por defecto o, si viene vacío (R9.pct_ftp), una
    // distancia del motor; cada entrada, un `{min, max}` dentro del rango.
    const deForma = Object.keys(forma);
    const claves: readonly string[] = deForma.length > 0 ? deForma : DISTANCIAS_DEL_MOTOR;
    return Object.entries(valor as Record<string, unknown>).every(([k, v]) => claves.includes(k) && esRango(v) && dentro(v.min) && dentro(v.max) && v.min <= v.max);
  }
  return false;
}

/* ── Validar un texto del entrenador (D3) ────────────────────────────────── */

/**
 * Lo que un texto del entrenador no puede llevar (o solo hacia las fuentes):
 * un enlace, un correo, un teléfono. UN sitio: los usan también el motivo del
 * rechazo y la etiqueta del externo (`motor/servidor.ts`). `ENLACE` es global
 * (`matchAll`, `replace`, `search`): nunca `.test`, que guarda `lastIndex`.
 */
export const ENLACE = /\bhttps?:\/\/[^\s)]+|\bwww\.[^\s)]+/gi;
export const CORREO = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
/**
 * Un teléfono: nueve cifras o más, con un espacio, punto o guion como mucho
 * entre dos y un «+» delante. Copiada IDÉNTICA de la base
 * (`private.informe_texto_corto_valido`, migración 20261128210000): una fecha
 * (12-12-2026, ocho cifras) no cuenta.
 */
export const TELEFONO = /\+?[0-9](?:[ .-]?[0-9]){8,}/;

/**
 * EL TEXTO CORTO que el entrenador escribe FUERA del informe (el motivo del
 * rechazo, D12; la etiqueta del externo, D4): lo mismo que rechaza la base,
 * `private.informe_texto_corto_valido` (migración 20261128210000), regla a
 * regla: un carácter de control, cualquier «@», un enlace (`https?://` o
 * `www.`, sin mirar mayúsculas) y un teléfono (`TELEFONO`). Los topes de
 * longitud los pone quien llama. Lo usa `motor/servidor.ts`.
 */
export function rechazosDelTextoCorto(texto: string): Rechazo[] {
  const fuera: Rechazo[] = [];
  const control = /\p{Cc}/u.exec(texto);
  if (control) fuera.push({ clave: "control", fragmento: "" });
  const arroba = /[^\s@]*@[^\s@]*/.exec(texto);
  if (arroba) fuera.push({ clave: "correo", fragmento: arroba[0] });
  if (/(https?:\/\/|www\.)/i.test(texto)) fuera.push({ clave: "enlace", fragmento: "" });
  const tel = TELEFONO.exec(texto);
  if (tel) fuera.push({ clave: "telefono", fragmento: tel[0].trim() });
  return fuera;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Por debajo de una hora no se da plan de bebida (TEXTOS §4.3): ni bandas ni «plan de bebida» salvo para decir que no hace falta. */
const BEBIDA_EN_PRUEBA_CORTA = /(?<!no hace falta (?:un |una |el |la )?)(?:plan de bebida|banda (?:de )?(?:bebida|hidratacion)|bebida: banda)/;

/** Lo que puede citar un texto del entrenador (D3): las cifras, los marcadores, la carrera y los textos que puso el MOTOR (no los suyos). */
export function datosDeLaEstructura(e: Pick<EstructuraDelInforme, "entradas" | "cifras" | "secciones">): string {
  const foto = e.entradas.carrera;
  const delMotor = (e.secciones ?? []).filter((s) => s.origen !== "entrenador").map((s) => s.texto);
  const carrera = foto
    ? { nombre: foto.nombre, fecha: foto.fecha, hora: foto.hora_salida, ciudad: foto.ciudad, recorrido: foto.recorrido, avituallamientos: foto.avituallamientos, cortes: foto.cortes?.resumen, logistica: foto.logistica, clima: foto.clima_tipico, participantes: foto.participantes_aprox }
    : null;
  const entorno = (e.entradas.entorno?.lugares ?? []).map((l) => ({ nombre: l.nombre, distancia_m: l.distancia_m }));
  return [textoAplanado(e.cifras), ...Object.values(marcadoresDe(e)), textoAplanado(carrera), textoAplanado(e.entradas.clima), textoAplanado(entorno), ...delMotor]
    .join(" ")
    .replace(ENLACE, " ");
}

/** Las URL que puede enlazar un texto del entrenador: las fuentes de la estructura. */
function fuentesDeLaEstructura(e: Pick<EstructuraDelInforme, "entradas" | "secciones">): string[] {
  const f = e.entradas.carrera;
  return [
    ...(e.secciones ?? []).flatMap((s) => s.fuentes ?? []),
    ...Object.values(f?.fuentes ?? {}),
    ...[f?.web_oficial, f?.guia_atleta_url, f?.normativa_url, f?.normativa_general_url, f?.cortes?.url].filter((x): x is string => !!x),
  ];
}

/**
 * ¿Puede ir `texto` en la estructura? Devuelve los rechazos (vacío = vale),
 * con su clave y el fragmento (el fragmento no se registra: G-01). `tope`:
 * el de su ruta (`TOPES_DE_ENMIENDA`).
 */
export function validarTextoEditado(texto: string, e: Pick<EstructuraDelInforme, "entradas" | "cifras" | "secciones">, tope: number = TOPES_DE_ENMIENDA.texto): Rechazo[] {
  const fuera: Rechazo[] = [];
  const t = normalizarTexto(texto);
  if (t === "") return [{ clave: "vacio", fragmento: "" }];
  const m = marcadoresDe(e);
  for (const x of t.matchAll(MARCADOR)) if (!(x[1]! in m)) fuera.push({ clave: "marcador_desconocido", fragmento: x[0] });
  const puesto = ponerMarcadores(t, m);
  if (puesto.length > tope) fuera.push({ clave: "demasiado_largo", fragmento: String(puesto.length) });
  const sinMarcadores = t.replace(MARCADOR, " ");
  if (/[{}]/.test(sinMarcadores)) fuera.push({ clave: "marcador_mal_escrito", fragmento: sinMarcadores.slice(0, 40) });
  const fuentes = fuentesDeLaEstructura(e);
  for (const x of sinMarcadores.matchAll(ENLACE)) {
    if (!fuentes.some((f) => f.startsWith(x[0]) || x[0].startsWith(f))) fuera.push({ clave: "enlace_fuera_de_fuentes", fragmento: x[0] });
  }
  const correo = CORREO.exec(sinMarcadores);
  if (correo) fuera.push({ clave: "correo", fragmento: correo[0] });
  const sinEnlaces = sinMarcadores.replace(ENLACE, " ");
  const telefono = TELEFONO.exec(sinEnlaces);
  if (telefono) fuera.push({ clave: "telefono", fragmento: telefono[0].trim() });
  // D3: cada número sale de la estructura (el mismo comprobador que el chat).
  const datos = datosDeLaEstructura(e);
  const cifra = cifraSinFuente(sinEnlaces, numerosDe(datos));
  if (cifra !== null) fuera.push({ clave: "cifra_sin_fuente", fragmento: cifra.trim() });
  // Una hora o un ritmo, ENTERO (QA 2-dic: «5:36–5:50 /km» de una versión vieja pasaba por sus trozos).
  const reloj = cifra === null ? relojSinFuente(sinEnlaces, new Set([...relojesDe(datos), ...relojesDeLosSegundos(e.cifras)])) : null;
  if (reloj !== null) fuera.push({ clave: "cifra_sin_fuente", fragmento: reloj.trim() });
  const letras = numeroEnLetras(sinEnlaces, datos);
  if (letras) fuera.push({ clave: "numero_en_letras", fragmento: letras });
  // Lo prohibido, con las cifras puestas y el contexto de la versión. El texto del
  // entrenador puede nombrar las marcas que están en los datos (NUTRICION-TOMAS §7), ninguna más.
  fuera.push(...buscarFrasesProhibidas(puesto, { ...contextoDelValidador(e.cifras), marcasPermitidas: marcasDeLasTomas(e.cifras.plan?.tomas) }));
  if (e.cifras.hidratacion?.motivo === "menos_de_60_min") {
    const b = BEBIDA_EN_PRUEBA_CORTA.exec(sinTildes(puesto));
    if (b) fuera.push({ clave: "bebida_en_prueba_corta", fragmento: b[0] });
  }
  return fuera;
}

/* ── Validar una enmienda antes de guardarla ─────────────────────────────── */

export type VeredictoDeEnmienda = { ok: true; tipo: TipoDeEnmienda } | { ok: false; motivo: string; rechazos?: Rechazo[] };

/** ¿Se puede guardar esta enmienda sobre esta estructura? (la RPC solo comprueba la forma; esto, el fondo). */
export function validarEnmienda(ruta: string, despues: unknown, e: EstructuraDelInforme): VeredictoDeEnmienda {
  const r = leerRutaDeEnmienda(ruta);
  if (!r) return { ok: false, motivo: "ruta_no_valida" };
  const alcance = alcanceDeLasEntradas(e.entradas);
  const enLaEstructura = (k: ClaveDeSeccion) => e.secciones.some((s) => s.clave === k);
  switch (r.tipo) {
    case "texto": {
      if (!enLaEstructura(r.clave) || !llevaTexto(r.clave, alcance)) return { ok: false, motivo: "seccion_sin_texto" };
      if (typeof despues !== "string") return { ok: false, motivo: "no_es_texto" };
      const rechazos = validarTextoEditado(despues, e, TOPES_DE_ENMIENDA.texto);
      return rechazos.length > 0 ? { ok: false, motivo: "no_pasa_el_validador", rechazos } : { ok: true, tipo: r.tipo };
    }
    case "nota": {
      if (typeof despues !== "string") return { ok: false, motivo: "no_es_texto" };
      // Una nota vacía la quita.
      if (despues.trim() === "") return { ok: true, tipo: r.tipo };
      const rechazos = validarTextoEditado(despues, e, TOPES_DE_ENMIENDA.nota);
      return rechazos.length > 0 ? { ok: false, motivo: "no_pasa_el_validador", rechazos } : { ok: true, tipo: r.tipo };
    }
    case "ocultar":
      if (typeof despues !== "boolean") return { ok: false, motivo: "no_es_si_o_no" };
      if (!esOcultable(r.clave) || !enLaEstructura(r.clave)) return { ok: false, motivo: "no_ocultable" };
      return { ok: true, tipo: r.tipo };
    case "respuesta": {
      if (alcance === "generico") return { ok: false, motivo: "no_en_el_generico" };
      const juntas: Record<string, unknown> = { ...e.entradas.respuestas, [r.clave]: despues };
      return validarRespuestas(juntas) ? { ok: true, tipo: r.tipo } : { ok: false, motivo: "respuesta_no_valida" };
    }
    case "parametro": {
      const rango = rangoEditable(r.regla, r.clave);
      if (!rango) return { ok: false, motivo: "parametro_no_editable" };
      return valorEnRango(despues, rango.porDefecto, rango.rango) ? { ok: true, tipo: r.tipo } : { ok: false, motivo: "fuera_de_rango" };
    }
  }
}

/**
 * Las respuestas y los parámetros con los que se genera la versión nueva: los
 * de la base (la petición, o lo último usado) y, encima, las enmiendas vigentes
 * de respuesta y de parámetro, en orden. Lo que no pasa se ignora (no se pudo
 * guardar: `validarEnmienda` lo paró antes).
 */
export function entradasConEnmiendas(
  base: { respuestas: RespuestasDelFormulario; parametros: ParametrosDelEntrenador | null | undefined },
  enmiendas: readonly EnmiendaDelMotor[],
): { respuestas: RespuestasDelFormulario; parametros: ParametrosDelEntrenador | null } {
  let respuestas: Record<string, unknown> = { ...base.respuestas };
  const parametros: Record<string, Record<string, unknown>> = structuredClone((base.parametros ?? {}) as Record<string, Record<string, unknown>>);
  for (const e of enmiendasQueMandan(enmiendas)) {
    const r = leerRutaDeEnmienda(e.ruta);
    if (r?.tipo === "respuesta") {
      const nuevas = { ...respuestas, [r.clave]: e.despues };
      if (e.despues === null) delete nuevas[r.clave];
      if (validarRespuestas(nuevas)) respuestas = nuevas;
    } else if (r?.tipo === "parametro") {
      const rango = rangoEditable(r.regla, r.clave);
      if (rango && valorEnRango(e.despues, rango.porDefecto, rango.rango)) parametros[r.regla] = { ...(parametros[r.regla] ?? {}), [r.clave]: e.despues };
    }
  }
  return { respuestas: respuestas as RespuestasDelFormulario, parametros: Object.keys(parametros).length > 0 ? (parametros as ParametrosDelEntrenador) : null };
}

/** ¿Genera la enmienda otra versión? (la respuesta y el parámetro recalculan; el texto, la nota y ocultar, no). */
export function motivoDeVersionNueva(ruta: string): "respuestas" | "parametros" | null {
  const t = leerRutaDeEnmienda(ruta)?.tipo;
  return t === "respuesta" ? "respuestas" : t === "parametro" ? "parametros" : null;
}

/* ── Aplicar, arrastrar y los conflictos ─────────────────────────────────── */

/** Por qué una enmienda está en conflicto (§3.3): (a), (b), (c), o porque el servidor la marcó al arrastrar. */
export type MotivoDeConflicto = "marcador_cambiado" | "no_pasa_el_validador" | "seccion_fuera" | "no_ocultable" | "marcada" | "cifra_de_seccion_oculta";

export interface ConflictoDeEnmienda {
  id: string;
  ruta: string;
  motivo: MotivoDeConflicto;
  /** Las claves de rechazo (b), sin el texto. */
  claves?: string[];
}

/**
 * Las enmiendas vigentes de texto, nota y ocultar ENCIMA de la estructura. Lo
 * que no se puede aplicar (su sección no está, no se puede ocultar o su texto
 * no pasa) se queda fuera y sale como conflicto; una que el servidor marcó en
 * conflicto (`conflicto_en`) y no se ha vuelto a guardar se aplica si vale,
 * pero sigue en conflicto hasta que el entrenador la confirme o la retire.
 *
 * LO OCULTO NO SE CUELA POR OTRA SECCIÓN: con las visibilidades puestas, las
 * frases del motor (reglas o IA) que dicen una cifra propia de una sección
 * oculta se quitan (`sinCifrasDeOcultas`, motor/redaccion.ts); un texto del
 * entrenador que la diga no se toca: queda en conflicto
 * (`cifra_de_seccion_oculta`) hasta que lo cambie o lo retire.
 */
export function aplicarEnmiendas(e: EstructuraDelInforme, enmiendas: readonly EnmiendaDelMotor[]): { estructura: EstructuraDelInforme; conflictos: ConflictoDeEnmienda[] } {
  const alcance = alcanceDeLasEntradas(e.entradas);
  const m = marcadoresDe(e);
  const secciones: SeccionDelInforme[] = e.secciones.filter((s) => s.clave !== "nota").map((s) => ({ ...s, visible: s.visible !== false }));
  const conflictos: ConflictoDeEnmienda[] = [];
  let nota: SeccionDelInforme | null = null;
  for (const x of enmiendasQueMandan(enmiendas)) {
    const r = leerRutaDeEnmienda(x.ruta);
    if (!r || r.tipo === "respuesta" || r.tipo === "parametro") continue;
    const marcada = typeof x.conflicto_en === "number" && x.conflicto_en > x.version_n;
    if (r.tipo === "ocultar") {
      const s = secciones.find((y) => y.clave === r.clave);
      if (!s || !esOcultable(r.clave)) {
        if (x.despues === true) conflictos.push({ id: x.id, ruta: x.ruta, motivo: s ? "no_ocultable" : "seccion_fuera" });
        continue;
      }
      s.visible = x.despues !== true;
      continue;
    }
    const texto = typeof x.despues === "string" ? normalizarTexto(x.despues) : "";
    if (r.tipo === "nota" && texto === "") continue;
    const s = r.tipo === "texto" ? secciones.find((y) => y.clave === r.clave) : null;
    if (r.tipo === "texto" && (!s || !llevaTexto(r.clave, alcance))) {
      conflictos.push({ id: x.id, ruta: x.ruta, motivo: "seccion_fuera" });
      continue;
    }
    const rechazos = validarTextoEditado(texto, { ...e, secciones }, r.tipo === "nota" ? TOPES_DE_ENMIENDA.nota : TOPES_DE_ENMIENDA.texto);
    if (rechazos.length > 0) {
      conflictos.push({ id: x.id, ruta: x.ruta, motivo: "no_pasa_el_validador", claves: [...new Set(rechazos.map((y) => y.clave))] });
      continue;
    }
    if (marcada) conflictos.push({ id: x.id, ruta: x.ruta, motivo: "marcada" });
    const nueva: Partial<SeccionDelInforme> = { texto: ponerMarcadores(texto, m), origen: "entrenador", marcadores: marcadoresUsados(texto, m) };
    if (s) Object.assign(s, nueva);
    else nota = { clave: "nota", titulo: tituloDe("nota", alcance), fuentes: [], visible: true, texto: "", ...nueva };
  }
  const todas = nota ? [nota, ...secciones] : secciones;
  // Un texto del entrenador que dice una cifra de lo oculto: no se toca, queda en conflicto.
  const prohibidas = cifrasDeOcultas(
    todas.filter((s) => s.visible === false).map((s) => s.clave),
    m,
  );
  for (const x of enmiendasQueMandan(enmiendas)) {
    const r = leerRutaDeEnmienda(x.ruta);
    const crudo = typeof x.despues === "string" ? x.despues : null;
    if ((r?.tipo !== "texto" && r?.tipo !== "nota") || crudo === null || conflictos.some((c) => c.id === x.id)) continue;
    const s = todas.find((y) => y.clave === (r.tipo === "nota" ? "nota" : r.clave));
    if (!s || s.visible === false || s.origen !== "entrenador") continue;
    if (prohibidas.some((p) => s.texto.includes(p.valor) || crudo.includes(`{{${p.marcador}}}`))) conflictos.push({ id: x.id, ruta: x.ruta, motivo: "cifra_de_seccion_oculta" });
  }
  return { estructura: { ...e, secciones: sinCifrasDeOcultas(todas, m).secciones }, conflictos };
}

/**
 * La estructura que se GUARDA en una versión nueva, sin las cifras de las
 * secciones que el entrenador ya tiene ocultas (sus `ocultar.<clave>`
 * vigentes): así la versión nace como se aprobará y la estructura final
 * coincide con ella (`informe_aprobar` lo comprueba desde la 34). La usan
 * `motor/servidor.ts` y el cron de D-7.
 */
export function sinLoDeLasOcultas(e: EstructuraDelInforme, enmiendas: readonly EnmiendaDelMotor[]): EstructuraDelInforme {
  const ocultas = enmiendasQueMandan(enmiendas).flatMap((x) => {
    const r = leerRutaDeEnmienda(x.ruta);
    return r?.tipo === "ocultar" && x.despues === true && esOcultable(r.clave) ? [r.clave] : [];
  });
  if (ocultas.length === 0) return e;
  // La misma estructura si no cambia nada (quien llama compara por identidad).
  const limpias = sinCifrasDeOcultas(e.secciones, marcadoresDe(e), ocultas);
  return limpias.cambiadas.length === 0 ? e : { ...e, secciones: limpias.secciones };
}

/**
 * Los conflictos al ARRASTRAR las enmiendas vigentes de la versión `anterior`
 * a la `nueva` (§3.3): (a) cambió el valor de algún marcador que usa su texto,
 * (b) ya no pasa el validador con la estructura nueva, (c) su sección ya no
 * está en el alcance. El servidor apunta `conflicto_en = n` en cada una.
 */
export function conflictosAlArrastrar(enmiendas: readonly EnmiendaDelMotor[], anterior: EstructuraDelInforme, nueva: EstructuraDelInforme): ConflictoDeEnmienda[] {
  const antes = marcadoresDe(anterior);
  const ahora = marcadoresDe(nueva);
  const fuera: ConflictoDeEnmienda[] = [];
  const aplicadas = aplicarEnmiendas(nueva, enmiendas).conflictos.filter((c) => c.motivo !== "marcada");
  for (const x of enmiendasQueMandan(enmiendas)) {
    const r = leerRutaDeEnmienda(x.ruta);
    if (!r || r.tipo === "respuesta" || r.tipo === "parametro") continue;
    const propio = aplicadas.find((c) => c.id === x.id);
    if (propio) {
      fuera.push(propio);
      continue;
    }
    if ((r.tipo === "texto" || r.tipo === "nota") && typeof x.despues === "string") {
      const usados = marcadoresUsados(x.despues, { ...antes, ...ahora });
      if (usados.some((k) => antes[k] !== ahora[k])) fuera.push({ id: x.id, ruta: x.ruta, motivo: "marcador_cambiado" });
    }
  }
  return fuera;
}

/** Arrastrar: las enmiendas encima de la versión nueva y TODOS sus conflictos (los del arrastre y los de aplicar). */
export function arrastrar(
  enmiendas: readonly EnmiendaDelMotor[],
  anterior: EstructuraDelInforme,
  nueva: EstructuraDelInforme,
): { estructura: EstructuraDelInforme; conflictos: ConflictoDeEnmienda[] } {
  const { estructura, conflictos } = aplicarEnmiendas(nueva, enmiendas);
  const delArrastre = conflictosAlArrastrar(enmiendas, anterior, nueva);
  const todos = [...delArrastre, ...conflictos.filter((c) => !delArrastre.some((d) => d.id === c.id))];
  return { estructura, conflictos: todos };
}

/* ── La validación final (al aprobar) ────────────────────────────────────── */

export interface ValidacionFinal {
  ok: boolean;
  /** Por sección, las claves de rechazo (sin texto, G-01): es lo que guarda `versiones.validacion`. */
  rechazos: Partial<Record<ClaveDeSeccion, string[]>>;
  conflictos: ConflictoDeEnmienda[];
  /** ¿`entradas_ia` está libre de claves prohibidas (el CHECK de la base)? */
  entradasIaLimpias: boolean;
  /** Secciones que pasan / con texto (el «✓ 11 de 11» de la hoja de aprobar). */
  validas: number;
  conTexto: number;
}

/**
 * La estructura FINAL de una versión (las enmiendas encima) y su validación
 * entera: cada texto visible contra su validador (el del entrenador con D3;
 * los del motor, frases prohibidas y sin marcadores sin poner), ninguna
 * enmienda en conflicto y `entradas_ia` limpia. Solo con `ok` se aprueba.
 */
export function validacionFinal(e: EstructuraDelInforme, enmiendas: readonly EnmiendaDelMotor[]): { estructura: EstructuraDelInforme; validacion: ValidacionFinal } {
  const { estructura, conflictos } = aplicarEnmiendas(e, enmiendas);
  const ctx = contextoDelValidador(estructura.cifras);
  const rechazos: ValidacionFinal["rechazos"] = {};
  let conTexto = 0;
  for (const s of estructura.secciones) {
    if (s.visible === false || s.texto.trim() === "") continue;
    conTexto++;
    const no =
      s.origen === "entrenador"
        ? validarTextoEditado(s.texto, estructura, s.clave === "nota" ? TOPES_DE_ENMIENDA.nota : TOPES_DE_ENMIENDA.texto).map((x) => x.clave)
        : [...buscarFrasesProhibidas(s.texto, ctx).map((x) => x.clave), ...(/\{\{|\}\}/.test(s.texto) ? ["marcador_sin_poner"] : [])];
    if (!esClaveDeSeccion(s.clave)) no.push("seccion_desconocida");
    if (no.length > 0) rechazos[s.clave] = [...new Set(no)];
  }
  const entradasIaLimpias = !tieneClavesProhibidasParaLaIA(estructura.entradas_ia);
  const malas = Object.keys(rechazos).length;
  return {
    estructura,
    validacion: { ok: malas === 0 && conflictos.length === 0 && entradasIaLimpias, rechazos, conflictos, entradasIaLimpias, validas: conTexto - malas, conTexto },
  };
}

/**
 * La estructura como texto CANÓNICO (claves ordenadas, sin espacios): lo que
 * se resume con sha256 en `final_hash` (el servidor calcula la huella; esto
 * es puro y no depende de `crypto`).
 */
export function serializacionCanonica(e: EstructuraDelInforme): string {
  const ordenar = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(ordenar);
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(
        Object.keys(v as Record<string, unknown>)
          .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
          .sort()
          .map((k) => [k, ordenar((v as Record<string, unknown>)[k])]),
      );
    }
    return v;
  };
  return JSON.stringify(ordenar({ entradas: e.entradas, entradas_ia: e.entradas_ia, cifras: e.cifras, secciones: e.secciones }));
}
