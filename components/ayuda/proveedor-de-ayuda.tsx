"use client";

/**
 * proveedor-de-ayuda.tsx — El estado de la ayuda para toda la app del
 * entrenador: si el panel «¿Qué quieres hacer?» está abierto y qué paso a paso
 * va por dónde. Al empezar una tarea que arranca en otra pantalla, lleva allí
 * primero; si ya está en una de SUS pantallas (`pantallas`: la ficha del
 * grupo, la temporada de un atleta), se queda y empieza ahí (sus primeros
 * pasos, «abre su ficha», son opcionales y se saltan solos). El recorrido en curso se guarda en `sessionStorage` para seguir
 * tras una recarga (si el navegador no deja, se pierde y ya).
 *
 * Lo monta `components/layout/app-shell.tsx`; lo usan el botón de ayuda
 * (`boton-de-ayuda.tsx`), el panel y el motor (`paso-a-paso.tsx`).
 */

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { casaConPantalla, esDeEstaPantalla } from "@/lib/ayuda/buscar";
import { tareaPorId } from "@/lib/ayuda/tareas";
import { PanelDeAyuda } from "@/components/ayuda/panel-de-ayuda";
import { PasoAPaso } from "@/components/ayuda/paso-a-paso";

interface Recorrido {
  id: string;
  paso: number;
}

interface ContextoDeAyuda {
  abrirPanel: () => void;
  iniciar: (tareaId: string) => void;
}

const Contexto = React.createContext<ContextoDeAyuda | null>(null);

const CLAVE = "ayuda:recorrido";

function leerGuardado(): Recorrido | null {
  try {
    const crudo = window.sessionStorage.getItem(CLAVE);
    if (!crudo) return null;
    const r = JSON.parse(crudo) as Recorrido;
    return typeof r?.id === "string" && Number.isInteger(r.paso) && tareaPorId(r.id) ? r : null;
  } catch {
    return null;
  }
}

function guardar(r: Recorrido | null) {
  try {
    if (r) window.sessionStorage.setItem(CLAVE, JSON.stringify(r));
    else window.sessionStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: el recorrido no sobrevive a una recarga, nada más.
  }
}

export function ProveedorDeAyuda({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const ruta = usePathname();
  const [panelAbierto, setPanelAbierto] = React.useState(false);
  const [recorrido, setRecorridoEstado] = React.useState<Recorrido | null>(null);

  const setRecorrido = React.useCallback((r: Recorrido | null) => {
    setRecorridoEstado(r);
    guardar(r);
  }, []);

  // Tras una recarga, seguir donde iba.
  React.useEffect(() => {
    const g = leerGuardado();
    if (g) setRecorridoEstado(g);
  }, []);

  const iniciar = React.useCallback(
    (tareaId: string) => {
      const tarea = tareaPorId(tareaId);
      if (!tarea) return;
      setPanelAbierto(false);
      if (!casaConPantalla(tarea.empieza, ruta) && !esDeEstaPantalla(tarea, ruta)) router.push(tarea.empieza);
      setRecorrido({ id: tarea.id, paso: 0 });
    },
    [ruta, router, setRecorrido],
  );

  const valor = React.useMemo<ContextoDeAyuda>(
    () => ({ abrirPanel: () => setPanelAbierto(true), iniciar }),
    [iniciar],
  );

  const tarea = recorrido ? tareaPorId(recorrido.id) : null;

  return (
    <Contexto.Provider value={valor}>
      {children}
      <PanelDeAyuda abierto={panelAbierto} onAbierto={setPanelAbierto} onElegir={iniciar} />
      {tarea && recorrido ? (
        <PasoAPaso
          key={tarea.id}
          tarea={tarea}
          indice={Math.min(recorrido.paso, tarea.pasos.length - 1)}
          onIndice={(paso) => setRecorrido({ id: tarea.id, paso })}
          onSalir={() => setRecorrido(null)}
        />
      ) : null}
    </Contexto.Provider>
  );
}

export function useAyuda(): ContextoDeAyuda {
  const c = React.useContext(Contexto);
  if (!c) throw new Error("useAyuda fuera de ProveedorDeAyuda");
  return c;
}
