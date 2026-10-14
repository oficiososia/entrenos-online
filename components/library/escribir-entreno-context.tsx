"use client";

/**
 * QUIÉN ABRE EL PANEL «ESCRIBIR UN ENTRENO» — y desde dónde.
 *
 * El panel es UNO y vive aquí, montado en el layout de la biblioteca
 * (`app/(app)/library/layout.tsx`) por encima de la barra (+ Nuevo), de las
 * pantallas y del copiloto, que son sus cuatro puertas:
 *   · tocar una casilla de la rejilla [su «celda»] (`cell-matrix-panel.tsx`);
 *   · el botón «Escribir un entreno» del nivel (`cell-levels-screen.tsx`);
 *   · «+ Nuevo › Entreno» (`library-new-cta.tsx`), sin coordenada;
 *   · la tarjeta del copiloto cuando le piden «créame esto»
 *     (`components/chat/escribir-entreno-card.tsx`), ya relleno.
 * Cada una pide `abrir(...)` con lo que sabe; el panel completa el resto.
 */

import * as React from "react";

import {
  EscribirEntrenoPanel,
  type PeticionDeEscribir,
} from "@/components/library/escribir-entreno-panel";

interface EscribirEntrenoApi {
  abrir: (peticion: PeticionDeEscribir) => void;
}

const Ctx = React.createContext<EscribirEntrenoApi | null>(null);

/** `null` fuera de la biblioteca: quien lo use tiene que poder no pintar nada. */
export function useEscribirEntreno(): EscribirEntrenoApi | null {
  return React.useContext(Ctx);
}

export function EscribirEntrenoProvider({ children }: { children: React.ReactNode }) {
  // La petición abierta, con un contador para que abrir dos veces la MISMA
  // casilla monte el panel limpio (la clave lo remonta).
  const [abierta, setAbierta] = React.useState<{ n: number; peticion: PeticionDeEscribir } | null>(
    null,
  );
  const contador = React.useRef(0);

  const api = React.useMemo<EscribirEntrenoApi>(
    () => ({
      abrir: (peticion) => {
        contador.current += 1;
        setAbierta({ n: contador.current, peticion });
      },
    }),
    [],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      {abierta ? (
        <EscribirEntrenoPanel
          key={abierta.n}
          peticion={abierta.peticion}
          onCerrar={() => setAbierta(null)}
        />
      ) : null}
    </Ctx.Provider>
  );
}
