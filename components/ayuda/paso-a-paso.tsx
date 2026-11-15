"use client";

/**
 * paso-a-paso.tsx — EL MOTOR del paso a paso sobre la app real. Para el paso
 * en curso busca el elemento `[data-ayuda="<donde>"]` (el primero visible),
 * lo recorta en un foco con el resto oscurecido y pone al lado una tarjeta
 * con la frase, «Salir» y «Siguiente». Avanza al tocar el elemento (si el
 * paso es de toque) o con «Siguiente». Si el elemento aún no está (la página
 * cargando, un diálogo abriéndose), espera; si no llega a salir, un paso
 * `opcional` se salta solo y uno normal lo dice y deja seguir.
 *
 * Sin hover: el foco y la tarjeta se ven siempre, el dedo del iPad no tiene que
 * pasar por encima de nada.
 *
 * Los diálogos de la app (base-ui) se cierran al tocar FUERA de ellos, y la
 * tarjeta está fuera: por eso sus toques se cortan en la captura de `window`
 * (antes de que el diálogo los oiga) y sus botones se resuelven aquí mismo por
 * `data-accion`, no con `onClick` de React.
 *
 * Lo monta `proveedor-de-ayuda.tsx`; las tareas son datos de `lib/ayuda/`.
 */

import * as React from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";

import type { TareaDeAyuda } from "@/lib/ayuda/tipos";

interface Caja {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Margen del foco alrededor del elemento. */
const HOLGURA = 6;
/** Sin cambios en la página durante este rato, la página «ya ha cargado». */
const QUIETO_MS = 1200;
/** Un paso opcional que no sale tras la página quieta se salta. */
const MINIMO_ANTES_DE_RENDIRSE_MS = 1500;
/** Pase lo que pase, a los 8 s se deja de esperar. */
const ESPERA_MAXIMA_MS = 8000;

function esVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const estilo = window.getComputedStyle(el);
  return estilo.visibility !== "hidden" && estilo.display !== "none";
}

/**
 * El primero visible; si hay un diálogo abierto, los de fuera llevan
 * `aria-hidden` y se prefieren los de dentro.
 */
function buscarElemento(donde: string): HTMLElement | null {
  const todos = Array.from(document.querySelectorAll<HTMLElement>(`[data-ayuda="${CSS.escape(donde)}"]`)).filter(esVisible);
  return todos.find((el) => el.closest('[aria-hidden="true"]') == null) ?? todos[0] ?? null;
}

function mismaCaja(a: Caja | null, b: Caja | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;
}

export function PasoAPaso({
  tarea,
  indice,
  onIndice,
  onSalir,
}: {
  tarea: TareaDeAyuda;
  indice: number;
  onIndice: (siguiente: number) => void;
  onSalir: () => void;
}) {
  const ruta = usePathname();
  const paso = tarea.pasos[indice];
  const ultimo = indice >= tarea.pasos.length - 1;

  const [caja, setCaja] = React.useState<Caja | null>(null);
  const [perdido, setPerdido] = React.useState(false);
  const [viewport, setViewport] = React.useState({ w: 0, h: 0 });
  const elementoRef = React.useRef<HTMLElement | null>(null);
  const tarjetaRef = React.useRef<HTMLDivElement | null>(null);
  // «Ya en el cliente» (para el portal): falso en el servidor, verdadero al hidratar.
  const montado = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  // Al cambiar de paso o de pantalla se vuelve a esperar desde cero: caja y
  // «perdido» se reinician durante el render (no en un efecto).
  const [vista, setVista] = React.useState({ paso, ruta });
  if (vista.paso !== paso || vista.ruta !== ruta) {
    setVista({ paso, ruta });
    setPerdido(false);
    setCaja(null);
  }

  const avanzar = React.useCallback(() => {
    if (ultimo) onSalir();
    else onIndice(indice + 1);
  }, [ultimo, onSalir, onIndice, indice]);

  // Los toques de la tarjeta, cortados antes de que los oiga un diálogo
  // abierto (que se cerraría). Los botones van por `data-accion`.
  const acciones = React.useRef({ avanzar, onSalir, atras: () => onIndice(Math.max(0, indice - 1)) });
  React.useLayoutEffect(() => {
    acciones.current = { avanzar, onSalir, atras: () => onIndice(Math.max(0, indice - 1)) };
  });
  React.useEffect(() => {
    const dentro = (e: Event) => {
      const t = e.target;
      return t instanceof Node && tarjetaRef.current?.contains(t) === true;
    };
    const cortar = (e: Event) => {
      if (!dentro(e)) return;
      e.stopPropagation();
      if (e.type === "mousedown") e.preventDefault();
    };
    const alTocar = (e: MouseEvent) => {
      if (!dentro(e)) return;
      e.stopPropagation();
      e.preventDefault();
      const boton = (e.target as Element).closest<HTMLElement>("[data-accion]");
      const accion = boton?.dataset.accion;
      if (accion === "siguiente") acciones.current.avanzar();
      else if (accion === "salir") acciones.current.onSalir();
      else if (accion === "atras") acciones.current.atras();
    };
    const tipos = ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "touchstart", "touchend"] as const;
    for (const t of tipos) window.addEventListener(t, cortar, true);
    window.addEventListener("click", alTocar, true);
    return () => {
      for (const t of tipos) window.removeEventListener(t, cortar, true);
      window.removeEventListener("click", alTocar, true);
    };
  }, []);

  // Tocar el elemento resaltado avanza (si el paso es de toque). En captura:
  // así lo vemos aunque el elemento pare la propagación. Vale también otro con
  // el MISMO `data-ayuda` («toca un entreno»: el que él elija, no solo el
  // resaltado).
  React.useEffect(() => {
    if (!paso || paso.avanza === "siguiente") return;
    const alTocar = (e: MouseEvent) => {
      const el = elementoRef.current;
      const otro = e.target instanceof Element ? e.target.closest(`[data-ayuda="${CSS.escape(paso.donde)}"]`) : null;
      if ((el && e.target instanceof Node && el.contains(e.target)) || otro) {
        window.setTimeout(() => acciones.current.avanzar(), 60);
      }
    };
    window.addEventListener("click", alTocar, true);
    return () => window.removeEventListener("click", alTocar, true);
  }, [paso]);

  // Buscar el elemento y seguirle la pista, fotograma a fotograma.
  React.useEffect(() => {
    if (!paso) return;
    let vivo = true;
    let marco = 0;
    const inicio = performance.now();
    let ultimoCambio = performance.now();
    let haSalido = false;
    let desplazado = false;
    const observador = new MutationObserver(() => {
      ultimoCambio = performance.now();
    });
    observador.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    elementoRef.current = null;

    const vuelta = () => {
      if (!vivo) return;
      const ahora = performance.now();
      const el = buscarElemento(paso.donde);
      elementoRef.current = el;
      setViewport((v) => (v.w === window.innerWidth && v.h === window.innerHeight ? v : { w: window.innerWidth, h: window.innerHeight }));
      if (el) {
        haSalido = true;
        setPerdido(false);
        const r = el.getBoundingClientRect();
        if (!desplazado) {
          desplazado = true;
          if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: "center", behavior: "smooth" });
        }
        const nueva = { top: r.top, left: r.left, width: r.width, height: r.height };
        setCaja((c) => (mismaCaja(c, nueva) ? c : nueva));
      } else {
        setCaja(null);
        const quieto = ahora - ultimoCambio > QUIETO_MS && ahora - inicio > MINIMO_ANTES_DE_RENDIRSE_MS;
        const rendido = !haSalido && (quieto || ahora - inicio > ESPERA_MAXIMA_MS);
        if (rendido && paso.opcional) {
          vivo = false;
          acciones.current.avanzar();
          return;
        }
        setPerdido(rendido);
      }
      marco = requestAnimationFrame(vuelta);
    };
    marco = requestAnimationFrame(vuelta);
    return () => {
      vivo = false;
      cancelAnimationFrame(marco);
      observador.disconnect();
    };
    // `ruta`: al cambiar de pantalla se vuelve a esperar desde cero.
  }, [paso, ruta]);

  if (!montado || !paso) return null;

  // La tarjeta: debajo del elemento si cabe, si no encima; sin elemento, abajo.
  const ancho = Math.min(380, viewport.w - 32);
  const ALTO_ESTIMADO = 170;
  let posicion: React.CSSProperties = { left: 16, bottom: 16 };
  if (caja) {
    const left = Math.min(Math.max(16, caja.left), Math.max(16, viewport.w - ancho - 16));
    if (viewport.h - (caja.top + caja.height) > ALTO_ESTIMADO + 24) posicion = { left, top: caja.top + caja.height + HOLGURA + 10 };
    else if (caja.top > ALTO_ESTIMADO + 24) posicion = { left, bottom: viewport.h - caja.top + HOLGURA + 10 };
  } else {
    posicion = { left: Math.max(16, (viewport.w - ancho) / 2), bottom: 16 };
  }

  return createPortal(
    <div data-paso-a-paso="" className="pointer-events-none fixed inset-0 z-[1000]">
      {caja ? (
        <div
          aria-hidden="true"
          className="absolute rounded-lg transition-[top,left,width,height] duration-150"
          style={{
            top: caja.top - HOLGURA,
            left: caja.left - HOLGURA,
            width: caja.width + HOLGURA * 2,
            height: caja.height + HOLGURA * 2,
            // El anillo (con un filo claro, que en oscuro se vea) y el resto
            // oscurecido, en UNA sombra: una clase `ring-*` la pisaría.
            boxShadow: "0 0 0 3px var(--primary), 0 0 0 5px rgb(255 255 255 / 0.85), 0 0 0 9999px rgb(0 0 0 / 0.5)",
          }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-black/30" />
      )}

      <div
        ref={tarjetaRef}
        role="dialog"
        aria-label={tarea.titulo}
        aria-live="polite"
        className="pointer-events-auto absolute flex flex-col gap-3 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-xl"
        style={{ ...posicion, width: ancho }}
      >
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{tarea.titulo}</span> · {indice + 1}/{tarea.pasos.length}
        </p>
        <p className="text-base font-medium leading-snug">{paso.frase}</p>
        {perdido ? <p className="text-sm text-muted-foreground">No está en esta pantalla.</p> : null}
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-accion="salir"
            className="min-h-11 rounded-lg px-3 text-sm font-medium text-muted-foreground active:bg-muted"
          >
            Salir
          </button>
          {indice > 0 ? (
            <button
              type="button"
              data-accion="atras"
              className="ml-auto min-h-11 rounded-lg border border-input bg-background px-3 text-sm font-medium active:bg-muted"
            >
              Atrás
            </button>
          ) : null}
          <button
            type="button"
            data-accion="siguiente"
            className={`${indice > 0 ? "" : "ml-auto "}min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground active:opacity-90`}
          >
            {ultimo ? "Hecho" : "Siguiente"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
