"use client";

import { useState, useSyncExternalStore } from "react";

/**
 * LA LISTA DE MATERIAL PARA TACHAR del informe personal (mejora 9, 4-dic). Cada cosa con su
 * casilla: al tocarla se tacha, y lo tachado se queda EN ESTE APARATO (`localStorage`, por
 * informe). No se envía nada, ni se guarda en la base, ni lo ve el entrenador: es la lista de
 * la mochila de la persona.
 *
 *  · Sin `id` (el A4 sin informe guardado) o sin almacenamiento (modo privado, bloqueado,
 *    lleno): funciona igual, solo en memoria. Cada acceso va en `try/catch`.
 *  · Se lee con `useSyncExternalStore` (en el servidor y en `renderToStaticMarkup`, nada
 *    tachado: el HTML no depende del aparato) y se escucha `storage`: otra pestaña con el mismo
 *    plan se entera.
 *  · Al imprimir (el PDF del entrenador), casillas VACÍAS y nada tachado: el papel es para
 *    marcar a mano.
 *  · Sin hover (el iPad es el dispositivo principal): la fila entera es el objetivo táctil.
 *
 * NACE AQUÍ (6-dic, pintor único): la pinta `informe-carrera.tsx` (estática en el PDF, viva en
 * la app del atleta, que copia ambos tal cual). Sin CSS propio: sus clases planas (`material`,
 * `grupo`, `casilla`, `material-…`) están en `informe-carrera.css`, dentro de `@scope (.informe)`.
 * Los textos llegan ya escritos (`TEXTO_DE_MATERIAL`, material.ts): aquí no se escribe ninguno
 * salvo la línea de dónde se guarda. Gancho: `data-bloque="material"`.
 */

export interface CosaParaTachar {
  clave: string;
  texto: string;
  detalle?: string | null;
}

export interface GrupoParaTachar {
  clave: string;
  titulo: string;
  cosas: readonly CosaParaTachar[];
}

/** La clave del aparato: una lista por informe. */
export const claveDelAparato = (id: string) => `nexo:material:${id}`;

/** Lo que dice el aparato → las claves tachadas; algo que no es una lista de textos, nada. */
export function tachadasDe(guardado: string | null): Set<string> {
  if (!guardado) return new Set();
  try {
    const v: unknown = JSON.parse(guardado);
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** Aviso entre pestañas de esta misma página (el evento `storage` solo llega a las OTRAS). */
const CAMBIO = "nexo:material";

function leer(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(CAMBIO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(CAMBIO, avisar);
  };
}

export const TEXTO_DEL_APARATO = "Lo que taches se queda en este aparato: no se envía a nadie.";

export function MaterialParaTachar({ id = null, grupos }: { id?: string | null; grupos: readonly GrupoParaTachar[] }) {
  const clave = id ? claveDelAparato(id) : null;
  const guardado = useSyncExternalStore(
    suscribir,
    () => (clave ? leer(clave) : null),
    () => null,
  );
  // Sin almacenamiento, la lista vive solo en memoria mientras la página está abierta.
  const [enMemoria, setEnMemoria] = useState<string | null>(null);
  const tachadas = tachadasDe(guardado ?? enMemoria);

  const cambiar = (cosa: string) => {
    const siguiente = new Set(tachadas);
    if (siguiente.has(cosa)) siguiente.delete(cosa);
    else siguiente.add(cosa);
    const texto = JSON.stringify([...siguiente]);
    setEnMemoria(texto);
    if (!clave) return;
    try {
      window.localStorage.setItem(clave, texto);
      window.dispatchEvent(new Event(CAMBIO));
    } catch {
      // Sin almacenamiento: se queda en memoria (arriba).
    }
  };

  return (
    <>
      <div className="material material-tachar" data-bloque="material">
        {grupos.map((g) => (
          <div key={g.clave} className="grupo" data-grupo={g.clave}>
            <h3>{g.titulo}</h3>
            <ul className="material-cosas">
              {g.cosas.map((x) => {
                const hecha = tachadas.has(x.clave);
                return (
                  <li key={x.clave} className="material-cosa">
                    <label className="material-fila" data-tachada={hecha ? "" : undefined}>
                      <input type="checkbox" className="material-marca" checked={hecha} onChange={() => cambiar(x.clave)} />
                      <span className="casilla" aria-hidden="true">
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3.5 8.5l3 3 6-7" />
                        </svg>
                      </span>
                      <span className="material-texto">
                        {x.texto}
                        {x.detalle ? <span className="material-llevas">{x.detalle}</span> : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {clave ? <p className="material-aparato">{TEXTO_DEL_APARATO}</p> : null}
    </>
  );
}
