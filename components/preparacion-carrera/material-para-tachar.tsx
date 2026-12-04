// ESPEJO de entrenos-atleta/components/preparacion-carrera/material-para-tachar.tsx — idéntico. Nace en Nexo; aquí lo pinta la pestaña «Nexo» de la revisión (por `BloqueMaterial`).
"use client";

import { useState, useSyncExternalStore } from "react";

import c from "./material-para-tachar.module.css";
import papel from "./informe-impreso.module.css";

/**
 * LA LISTA DE MATERIAL PARA TACHAR (mejora 9, 4-dic). Cada cosa con su casilla: al tocarla se
 * tacha, y lo tachado se queda EN ESTE APARATO (`localStorage`, por informe). No se envía nada,
 * ni se guarda en la base, ni lo ve el entrenador: es la lista de la mochila de la persona.
 *
 *  · Sin almacenamiento (modo privado, bloqueado, lleno): funciona igual, sin guardar. Cada
 *    acceso va en `try/catch`.
 *  · Se lee con `useSyncExternalStore` (en el servidor, nada tachado: el HTML no depende del
 *    aparato) y se escucha `storage`: otra pestaña con el mismo plan se entera.
 *  · Al imprimir (el PDF), casillas VACÍAS y nada tachado: el papel es para marcar a mano.
 *  · Sin hover (el iPad es el dispositivo principal): la fila entera es el objetivo táctil.
 *
 * Los textos llegan ya escritos (`TEXTO_DE_MATERIAL`, material.ts): aquí no se escribe ninguno
 * salvo la línea de dónde se guarda, que en el móvil va detrás de la «i» (es `.fuente`).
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

export function MaterialParaTachar({ id, grupos }: { id: string; grupos: readonly GrupoParaTachar[] }) {
  const clave = claveDelAparato(id);
  const guardado = useSyncExternalStore(
    suscribir,
    () => leer(clave),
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
    try {
      window.localStorage.setItem(clave, texto);
      window.dispatchEvent(new Event(CAMBIO));
    } catch {
      // Sin almacenamiento: se queda en memoria (arriba).
    }
  };

  return (
    <>
      <div className={papel.listas} data-bloque="material-para-tachar">
        {grupos.map((g) => (
          <div key={g.clave} className={c.grupo}>
            <h3 className={papel.h3}>{g.titulo}</h3>
            <ul className={c.cosas}>
              {g.cosas.map((x) => {
                const hecha = tachadas.has(x.clave);
                return (
                  <li key={x.clave} className={c.cosa}>
                    <label className={c.fila} data-tachada={hecha ? "" : undefined}>
                      <input type="checkbox" className={c.marca} checked={hecha} onChange={() => cambiar(x.clave)} />
                      <span className={c.casilla} aria-hidden="true">
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3.5 8.5l3 3 6-7" />
                        </svg>
                      </span>
                      <span className={c.texto}>
                        {x.texto}
                        {x.detalle ? <span className={papel.detalle}>{x.detalle}</span> : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <p className={`${papel.fuente} ${c.soloPantalla}`}>{TEXTO_DEL_APARATO}</p>
    </>
  );
}
