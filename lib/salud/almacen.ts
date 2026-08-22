/**
 * DÓNDE SE GUARDAN LAS PASADAS — y por qué en un fichero del repo y no en una
 * tabla.
 *
 * Tres razones, por orden de peso:
 *
 *  1. **Cero escrituras en producción.** La regla es dura y esta es la única
 *     forma de cumplirla sin excepciones: la medida no toca la base ni para
 *     guardarse. Lo que lee, lo lee; lo que escribe, lo escribe aquí.
 *  2. **La línea base queda versionada gratis.** «Avisa del cambio, no del
 *     valor» necesita una línea base en la que se pueda confiar. Un fichero
 *     commiteado la ata a un commit: se ve QUIÉN la movió y CUÁNDO, sin
 *     inventar una tabla de historial.
 *  3. **No bloquea en una migración.** Una tabla nueva exigiría una migración
 *     `PROPUESTA_NO_APLICADA_*` sin aplicar, y hasta que él la aplicara el
 *     motor entero estaría muerto. Así mide desde hoy.
 *
 * Lo que se pierde: la pantalla desplegada solo ve los números tras un
 * despliegue (la tarea programada commitea → Vercel despliega). Ese retraso de
 * un par de minutos está documentado en `scripts/eval/_diseno-salud.md`.
 *
 * Módulo de NODO (usa `fs`): lo importan el guion y el lado servidor de la
 * pantalla, nunca un componente de cliente.
 */
import * as fs from "node:fs";
import * as path from "node:path";

import type { Historial, Pasada } from "./tipos";

/** Carpeta del histórico, relativa a la raíz del repo. */
export const CARPETA = "docs/salud";

/** El histórico legible por máquina. Es lo que lee la pantalla. */
export const FICHERO_PASADAS = `${CARPETA}/pasadas.json`;

/** El mismo contenido para leerlo con los ojos, como `docs/biblioteca/INVENTARIO.md`. */
export const FICHERO_MD = `${CARPETA}/SALUD.md`;

/**
 * Cuántas pasadas se conservan.
 *
 * 60 con una pasada diaria son dos meses: bastante para ver una deriva lenta
 * (la aritmética del descanso llevaba MESES mal) sin que el fichero crezca sin
 * fin dentro del repo.
 */
export const PASADAS_QUE_SE_GUARDAN = 60;

const VACIO: Historial = { version: 1, pasadas: [] };

/**
 * Lee el histórico.
 *
 * Si el fichero no existe devuelve uno vacío — es el primer día, no un fallo.
 * Si existe y NO se puede leer, LANZA: un histórico corrupto leído como vacío
 * borraría la línea base en silencio y la siguiente pasada saldría toda
 * «nueva», que es justo el fallo que este módulo existe para no cometer.
 */
export function leerHistorial(raiz: string): Historial {
  const destino = path.join(raiz, FICHERO_PASADAS);
  if (!fs.existsSync(destino)) return { ...VACIO, pasadas: [] };
  const bruto = fs.readFileSync(destino, "utf8");
  let leido: unknown;
  try {
    leido = JSON.parse(bruto);
  } catch (e) {
    throw new Error(
      `${FICHERO_PASADAS} no es JSON válido (${(e as Error).message}). ` +
        `No se sigue: leerlo como vacío borraría la línea base sin avisar.`,
    );
  }
  const h = leido as Partial<Historial>;
  if (h?.version !== 1 || !Array.isArray(h.pasadas)) {
    throw new Error(`${FICHERO_PASADAS} no tiene el formato esperado (version 1 + pasadas[]).`);
  }
  return { version: 1, pasadas: h.pasadas };
}

/** La pasada anterior, que es LA LÍNEA BASE. `null` el primer día. */
export function lineaBase(h: Historial): Pasada | null {
  return h.pasadas[0] ?? null;
}

/**
 * La última pasada que midió una comprobación concreta.
 *
 * Hace falta porque las tres clases NO corren juntas: la de código corre a
 * diario y la del modelo puede llevar semanas sin correr. Comparar la del
 * modelo contra «la pasada anterior» a secas la daría por nueva cada vez.
 */
export function ultimaConLaClave(h: Historial, clave: string, saltar = 0): Pasada | null {
  let vistas = 0;
  for (const p of h.pasadas) {
    if (!p.resultados.some((r) => r.clave === clave)) continue;
    if (vistas++ < saltar) continue;
    return p;
  }
  return null;
}

/**
 * Construye la línea base para comparar una pasada: para cada comprobación de
 * `nueva`, coge su resultado más reciente ANTERIOR a esta pasada, venga de la
 * pasada que venga.
 */
export function baseParaComparar(h: Historial, nueva: Pasada): Pasada | null {
  const resultados = [];
  for (const r of nueva.resultados) {
    const previa = h.pasadas.find(
      (p) => p.cuando !== nueva.cuando && p.resultados.some((x) => x.clave === r.clave),
    );
    const prev = previa?.resultados.find((x) => x.clave === r.clave);
    if (prev) resultados.push(prev);
  }
  if (resultados.length === 0) return null;
  const cuando = h.pasadas.find((p) => p.cuando !== nueva.cuando)?.cuando ?? nueva.cuando;
  return { cuando, commit: null, donde: "linea-base", resultados };
}

/**
 * Añade una pasada al histórico y lo escribe. Devuelve el histórico resultante.
 *
 * Las pasadas van de la más nueva a la más vieja, para que leer la línea base
 * sea `pasadas[0]` y no una búsqueda.
 */
export function guardarPasada(raiz: string, pasada: Pasada): Historial {
  const h = leerHistorial(raiz);
  const nuevo: Historial = {
    version: 1,
    pasadas: [pasada, ...h.pasadas].slice(0, PASADAS_QUE_SE_GUARDAN),
  };
  const destino = path.join(raiz, FICHERO_PASADAS);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, JSON.stringify(nuevo, null, 2) + "\n", "utf8");
  return nuevo;
}

/** Escribe el informe legible. Separado de `guardarPasada` para poder probar cada uno. */
export function guardarMd(raiz: string, md: string): void {
  const destino = path.join(raiz, FICHERO_MD);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, md, "utf8");
}
