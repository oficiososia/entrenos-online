/**
 * EL ALTA EN BLOQUE — paso 1 del importador: lo que el entrenador pega (una
 * línea por atleta) convertido en líneas con su estado, ANTES de crear nada.
 *
 * Lo llaman la pantalla de importación (para pintar el paso 1) y
 * `aplicar-core.ts` (que vuelve a leer el texto contra el roster de ESE
 * momento: el servidor no se fía de los estados que le manda el navegador).
 *
 * ## El formato
 *
 * Una línea por atleta; columnas separadas por TABULADOR (lo que sale de
 * copiar celdas de una hoja) o por `;`: **Nombre · Apellidos · Email · Grupo**.
 * Email y grupo son opcionales. La primera línea puede ser la cabecera
 * («Nombre;Apellidos;…»): se detecta y se salta. NO hay columna de peso: el
 * peso se pone a mano en la ficha (decisión A, 14-oct).
 *
 * ## El estado de cada línea
 *
 *   · **nueva** — se creará. Si su grupo no existe, `crearGrupo: true`.
 *   · **ya_existe** — ya hay una ficha con ese email (y el nombre es el
 *     mismo) o con ese mismo nombre completo normalizado: no se duplica y no
 *     se toca (tampoco se mueve de grupo). Lleva `existenteId`.
 *   · **error** — con su `motivo`: `sin_nombre`, `email_invalido`,
 *     `email_repetido_en_la_lista` (todas las líneas que lo repiten: no se
 *     adivina cuál es la buena), `email_usado_por_otra_ficha`, `grupo_invalido`.
 *
 * ### «Mismo email» frente a «otra ficha»
 *
 * El email es la puerta del atleta a su app: al registrarse con él, la base lo
 * enlaza con la ficha que lo lleva. Por eso no puede estar en dos fichas. Si
 * la línea trae el email de una ficha que existe:
 *   · y el nombre es el de esa misma persona (el mismo criterio de
 *     `emparejar.ts`) → **ya_existe**;
 *   · y el nombre es otro (un padre que da su email para dos hijos) →
 *     **error** `email_usado_por_otra_ficha`. Un índice único lo impide de
 *     todos modos (`20261014130000_atletas_email_unico.sql`).
 *
 * Puro: recibe el roster y los grupos ya leídos.
 */

import { athleteCreateSchema } from "@/lib/schemas";
import { validarNombreGrupo } from "@/lib/grupos/grupos";
import { leerNombreDelZip } from "./nombre-del-fichero";
import { emparejar } from "./emparejar";
import { nombreCompletoNormalizado, palabrasDe, palabrasSignificativas } from "./nombres";

export interface AtletaDelRoster {
  id: string;
  nombre: string;
  apellidos: string;
  email: string | null;
}

export interface GrupoExistente {
  id: string;
  nombre: string;
}

export type EstadoDeLinea = "nueva" | "ya_existe" | "error";

export type MotivoDeError =
  | "sin_nombre"
  | "email_invalido"
  | "email_repetido_en_la_lista"
  | "email_usado_por_otra_ficha"
  | "grupo_invalido";

export interface LineaAlta {
  /** Número de línea del texto pegado (empieza en 1; cuenta las vacías y la cabecera). */
  numero: number;
  nombre: string;
  apellidos: string;
  email: string | null;
  /** El grupo tal como lo escribió (limpio de espacios), o null. */
  grupo: string | null;
  estado: EstadoDeLinea;
  motivo?: MotivoDeError;
  /** Qué decirle al entrenador sobre esta línea (siempre presente si no es «nueva»). */
  mensaje?: string;
  /** Con `ya_existe`: la ficha que ya hay. */
  existenteId?: string;
  /** Solo en líneas «nueva» con grupo: el id del grupo si ya existe. */
  grupoId: string | null;
  /** Solo en líneas «nueva» con grupo: el grupo no existe y hay que crearlo. */
  crearGrupo: boolean;
}

export interface ContextoDelAlta {
  roster: readonly AtletaDelRoster[];
  grupos: readonly GrupoExistente[];
  /**
   * El grupo que se da a las líneas que no traen uno (la pantalla lo pone al
   * llegar desde «Importar atletas a este grupo»). Una línea con grupo propio
   * conserva el suyo.
   */
  grupoPorDefecto?: string | null;
  /**
   * Los grupos nuevos (por `claveDeGrupo`) que el entrenador ha desmarcado en
   * «crear el grupo X»: sus atletas se crean SIN grupo, y el grupo no nace.
   */
  gruposQueNoSeCrean?: readonly string[];
}

const NOMBRES_DE_CABECERA = new Set(["nombre", "nombres", "name", "first name", "firstname"]);

const sinCabecera = (celda: string | undefined) => palabrasDe(celda ?? "").join(" ");

/** ¿La línea es la fila de títulos (Nombre · Apellidos…) y no un atleta? */
function esCabecera(celdas: string[]): boolean {
  if (celdas.length < 2) return false;
  const [c0, c1] = [sinCabecera(celdas[0]), sinCabecera(celdas[1])];
  return NOMBRES_DE_CABECERA.has(c0) && (c1.startsWith("apellido") || c1 === "surname" || c1 === "last name" || c1 === "lastname");
}

function celdasDe(linea: string): string[] {
  const trozos = linea.includes("\t") ? linea.split("\t") : linea.split(";");
  // Una hoja entrecomilla las celdas con comas o saltos: se quitan las comillas de los extremos.
  return trozos.map((c) => c.trim().replace(/^"([\s\S]*)"$/, "$1").trim());
}

const emailValido = (e: string) => athleteCreateSchema.shape.email.safeParse(e).success;

/** La clave con que se comparan los nombres de grupo: sin mayúsculas, tildes ni espacios de más. */
export const claveDeGrupo = (nombre: string) => palabrasDe(nombre).join(" ");

/**
 * Lee el texto pegado y devuelve una línea por atleta (las vacías y la
 * cabecera no cuentan), cada una con su estado.
 */
export function leerAlta(texto: string, contexto: ContextoDelAlta): LineaAlta[] {
  const crudas: Array<{ numero: number; celdas: string[] }> = [];
  let primera = true;
  texto.replace(/^﻿/, "").split(/\r?\n/).forEach((linea, i) => {
    if (linea.trim() === "") return;
    const celdas = celdasDe(linea);
    if (primera) {
      primera = false;
      if (esCabecera(celdas)) return;
    }
    crudas.push({ numero: i + 1, celdas });
  });

  // 1 · Lo que se ve en la línea sola: nombre, email y grupo bien escritos.
  const base: LineaAlta[] = crudas.map(({ numero, celdas }) => {
    const nombre = celdas[0] ?? "";
    const apellidos = celdas[1] ?? "";
    const email = (celdas[2] ?? "") === "" ? null : celdas[2];
    const grupoCrudo = (celdas[3] ?? "") !== "" ? celdas[3] : (contexto.grupoPorDefecto ?? "");
    const linea: LineaAlta = {
      numero,
      nombre,
      apellidos,
      email,
      grupo: null,
      estado: "nueva",
      grupoId: null,
      crearGrupo: false,
    };
    const error = (motivo: MotivoDeError, mensaje: string): LineaAlta => ({ ...linea, estado: "error", motivo, mensaje });

    if (nombre === "" || apellidos === "") {
      return error("sin_nombre", "Falta el nombre o los apellidos. Sepáralos con un tabulador o con «;».");
    }
    if (email !== null && !emailValido(email)) {
      return error("email_invalido", `«${email}» no es un email válido.`);
    }
    if (grupoCrudo !== "") {
      const g = validarNombreGrupo(grupoCrudo);
      if (!g.ok) return error("grupo_invalido", g.error);
      linea.grupo = g.nombre;
    }
    return linea;
  });

  // 2 · Un email repetido en la lista: todas las líneas que lo repiten.
  const porEmail = new Map<string, LineaAlta[]>();
  for (const l of base) {
    if (l.estado !== "nueva" || l.email === null) continue;
    const k = l.email.toLowerCase();
    porEmail.set(k, [...(porEmail.get(k) ?? []), l]);
  }
  const repetidos = new Set<LineaAlta>();
  for (const grupo of porEmail.values()) if (grupo.length > 1) grupo.forEach((l) => repetidos.add(l));

  const rosterPorEmail = new Map<string, AtletaDelRoster>();
  for (const a of contexto.roster) {
    const e = a.email?.trim().toLowerCase();
    if (e) rosterPorEmail.set(e, a);
  }
  const rosterPorNombre = new Map<string, AtletaDelRoster>();
  for (const a of contexto.roster) {
    const k = nombreCompletoNormalizado(a.nombre, a.apellidos);
    if (k && !rosterPorNombre.has(k)) rosterPorNombre.set(k, a);
  }
  const gruposPorClave = new Map(contexto.grupos.map((g) => [claveDeGrupo(g.nombre), g]));
  const noSeCrean = new Set(contexto.gruposQueNoSeCrean ?? []);

  return base.map((l): LineaAlta => {
    if (l.estado !== "nueva") return l;
    const error = (motivo: MotivoDeError, mensaje: string): LineaAlta => ({ ...l, estado: "error", motivo, mensaje });

    if (repetidos.has(l)) {
      return error(
        "email_repetido_en_la_lista",
        "Este email sale más de una vez en la lista. Cada atleta entra a su app con el suyo: deja solo el que corresponda.",
      );
    }

    // 3 · Contra las fichas que ya hay.
    const existentePorEmail = l.email ? rosterPorEmail.get(l.email.toLowerCase()) : undefined;
    if (existentePorEmail) {
      const mismaPersona = emparejar(
        [l.nombre, l.apellidos],
        [{ ref: existentePorEmail.id, origen: "atleta", nombre: existentePorEmail.nombre, apellidos: existentePorEmail.apellidos }],
      ).propuesto;
      if (!mismaPersona) {
        return error(
          "email_usado_por_otra_ficha",
          `Este email ya lo usa otra ficha (${existentePorEmail.nombre} ${existentePorEmail.apellidos}). Cada atleta entra a su app con el suyo.`,
        );
      }
      return {
        ...l,
        estado: "ya_existe",
        existenteId: existentePorEmail.id,
        mensaje: "Ya está en tu lista (mismo email): no se vuelve a crear.",
      };
    }
    const existentePorNombre = rosterPorNombre.get(nombreCompletoNormalizado(l.nombre, l.apellidos));
    if (existentePorNombre) {
      return {
        ...l,
        estado: "ya_existe",
        existenteId: existentePorNombre.id,
        mensaje: "Ya está en tu lista (mismo nombre): no se vuelve a crear.",
      };
    }

    // 4 · Es nueva: ¿su grupo existe?
    if (l.grupo === null) return l;
    const existente = gruposPorClave.get(claveDeGrupo(l.grupo));
    if (existente) return { ...l, grupoId: existente.id, crearGrupo: false };
    if (noSeCrean.has(claveDeGrupo(l.grupo))) {
      return {
        ...l,
        grupoId: null,
        crearGrupo: false,
        mensaje: `No has marcado crear el grupo «${l.grupo}»: este atleta se creará sin grupo.`,
      };
    }
    return { ...l, grupoId: null, crearGrupo: true };
  });
}

/**
 * Las líneas «nueva» cuyo nombre completo ya lo escribió otra línea «nueva»
 * anterior: número de la línea → número de la primera que lo escribió.
 *
 * No es un error (dos personas pueden llamarse igual y se distinguen por el
 * email), pero pegar la lista dos veces o pulsar «Rellenar con los nombres de
 * los ZIP» sobre una lista ya escrita crearía dos fichas de la misma persona;
 * la pantalla lo avisa para que decida el entrenador.
 */
export function repetidasPorNombre(lineas: readonly LineaAlta[]): Map<number, number> {
  const primera = new Map<string, number>();
  const repetidas = new Map<number, number>();
  for (const l of lineas) {
    if (l.estado !== "nueva") continue;
    const k = nombreCompletoNormalizado(l.nombre, l.apellidos);
    const antes = primera.get(k);
    if (antes === undefined) primera.set(k, l.numero);
    else repetidas.set(l.numero, antes);
  }
  return repetidas;
}

/**
 * Los grupos que hay que crear para las líneas «nueva», cada uno una vez (aunque
 * dos líneas lo escriban con otras mayúsculas), con la escritura de la primera.
 */
export function gruposACrear(lineas: readonly LineaAlta[]): string[] {
  const vistos = new Map<string, string>();
  for (const l of lineas) {
    if (l.estado !== "nueva" || !l.crearGrupo || l.grupo === null) continue;
    const k = claveDeGrupo(l.grupo);
    if (!vistos.has(k)) vistos.set(k, l.grupo);
  }
  return [...vistos.values()];
}

/* -------------------------------------------------------------------------- */
/* «Rellenar con los nombres de los ZIP»                                       */
/* -------------------------------------------------------------------------- */

export interface LineaPropuesta {
  nombre: string;
  apellidos: string;
  email: string;
  grupo: string;
}

/**
 * Propone una línea por atleta a partir de los NOMBRES de los ficheros que el
 * entrenador ya ha subido. TrainingPeaks los llama `<Apellido>-<Nombre>-…`, así
 * que la última palabra se propone como nombre y las anteriores como
 * apellidos. Es solo una PROPUESTA: con nombres compuestos («María José»)
 * acierta menos, y el entrenador la corrige en el cuadro antes de seguir.
 *
 * Una línea por persona aunque haya varios ZIP suyos (o copias «(1)»); los
 * ficheros que no son de TP o no llevan nombre no producen línea. Email y
 * grupo salen vacíos: los pone él.
 */
export function lineasDesdeZips(nombresDeFichero: readonly string[]): LineaPropuesta[] {
  const vistas = new Set<string>();
  const out: LineaPropuesta[] = [];
  for (const fichero of nombresDeFichero) {
    const leido = leerNombreDelZip(fichero);
    if (!leido || leido.palabras.length === 0) continue;
    const clave = [...palabrasSignificativas(leido.palabras.join(" "))].sort().join(" ");
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    const nombre = leido.palabras[leido.palabras.length - 1];
    const apellidos = leido.palabras.slice(0, -1).join(" ");
    out.push({ nombre, apellidos, email: "", grupo: "" });
  }
  return out;
}

/**
 * Las líneas propuestas como el texto que se pega en el cuadro (por defecto
 * separado por tabuladores; la pantalla usa «;», que se ve y se completa mejor
 * a mano). `leerAlta` entiende cada línea por separado.
 */
export function textoDeLineas(lineas: readonly LineaPropuesta[], separador: "\t" | ";" = "\t"): string {
  return lineas.map((l) => [l.nombre, l.apellidos, l.email, l.grupo].join(separador)).join("\n");
}
