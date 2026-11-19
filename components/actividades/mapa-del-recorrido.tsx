"use client";

/**
 * EL MAPA DEL RECORRIDO de una actividad: su traza (la polilínea simplificada
 * de `lib/actividades/traza.ts`) sobre el mapa de la app (`MapaBase`: MapLibre
 * con el dibujo de OpenFreeMap; la atribución la pinta él).
 *
 * Lo pinta el detalle de una actividad del atleta
 * (`app/(app)/athletes/[id]/actividades/[actividadId]/page.tsx`) ARRIBA, tras
 * la cabecera y antes de las cifras —como intervals.icu—, y solo si hay traza:
 * una actividad sin GPS (rodillo, piscina) no deja hueco. Su gemelo en la app
 * del atleta es `entrenos-atleta/components/actividades/mapa-del-recorrido.tsx`
 * (misma pieza de mapa, `components/mapa/mapa-base.tsx`, que es ESPEJO).
 *
 * DOS MODOS, según el puntero, decididos al montar:
 *  · Táctil (`pointer: coarse`, el iPad): el mapa es una VISTA, sin gestos,
 *    para que el dedo que pasa por encima siga desplazando la página. «Ampliar»
 *    abre el mismo mapa a pantalla completa con todo el gesto y el botón «3D».
 *  · Ratón: se arrastra en el sitio y lleva «3D»; la rueda sola NO hace zoom
 *    (es para bajar por la página): Ctrl + rueda o los botones.
 *
 * El color de la traza es el de la disciplina (`--color-discipline-*`), con
 * una funda del color del fondo para que se lea sobre las calles.
 */
import { useMemo, useState, useSyncExternalStore } from "react";
import { Maximize2 } from "lucide-react";

import { decodificarPolilinea } from "@/lib/actividades/traza";
import { cajaDe, coleccionDelMapa, lineaDelMapa, puntoDelMapa } from "@/lib/mapa/geometria";
import { MapaBase, type CapaDelMapa, type ControlesDelMapa } from "@/components/mapa/mapa-base";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const COLOR_DE_DISCIPLINA: Record<string, string> = {
  natacion: "var(--color-discipline-natacion)",
  ciclismo: "var(--color-discipline-ciclismo)",
  carrera: "var(--color-discipline-carrera)",
};

// La caja: `isolate` encierra los z-index del mapa (sus controles van por
// encima del lienzo) para que no se pinten encima de la cabecera pegada o de un menú.
const LIENZO = "relative isolate overflow-hidden rounded-md border border-border bg-muted";

const CONSULTA_TACTIL = "(pointer: coarse)";

function suscribirPuntero(avisar: () => void) {
  const mq = window.matchMedia(CONSULTA_TACTIL);
  mq.addEventListener("change", avisar);
  return () => mq.removeEventListener("change", avisar);
}

/** ¿Puntero táctil? En el servidor se supone que sí: el modo quieto es el seguro. */
function useEsTactil(): boolean {
  return useSyncExternalStore(
    suscribirPuntero,
    () => window.matchMedia(CONSULTA_TACTIL).matches,
    () => true,
  );
}

/** «3D»: enciende y apaga el relieve (apagado por defecto). Sin WebGL2 no hay mapa y no sale. Lo usan también los mapas de `components/segmentos/`. */
export function Boton3d({ c }: { c: ControlesDelMapa }) {
  if (c.sinMapa) return null;
  return (
    <button
      type="button"
      onClick={c.alternar3d}
      disabled={!c.listo}
      aria-pressed={c.tresD}
      aria-label="Relieve en 3D"
      className={cn(
        "absolute top-2 left-2 z-[2] inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3.5 text-xs font-semibold shadow-sm disabled:opacity-60",
        c.tresD ? "border-foreground bg-foreground text-background" : "border-border bg-background text-foreground",
      )}
    >
      3D
    </button>
  );
}

export function MapaDelRecorrido({
  traza,
  disciplina,
  className,
}: {
  traza: string;
  /** `natacion`, `ciclismo`, `carrera` o `null` (la traza va en el color de marca). */
  disciplina: string | null;
  className?: string;
}) {
  const puntos = useMemo(() => decodificarPolilinea(traza), [traza]);
  const encuadre = useMemo(() => cajaDe(puntos), [puntos]);
  const capas = useMemo<CapaDelMapa[]>(() => {
    if (puntos.length < 2) return [];
    const color = (disciplina && COLOR_DE_DISCIPLINA[disciplina]) || "var(--color-brand)";
    return [
      { tipo: "linea", id: "recorrido", datos: lineaDelMapa(puntos), color, ancho: 3.5, funda: "var(--color-background)" },
      {
        tipo: "puntos",
        id: "llegada",
        datos: coleccionDelMapa([puntoDelMapa(puntos[puntos.length - 1])]),
        color: "var(--color-foreground)",
        borde: "var(--color-background)",
        radio: 5,
      },
      { tipo: "puntos", id: "salida", datos: coleccionDelMapa([puntoDelMapa(puntos[0])]), color: "var(--color-background)", borde: color, radio: 5 },
    ];
  }, [puntos, disciplina]);
  const tactil = useEsTactil();
  const [ampliado, setAmpliado] = useState(false);
  if (!encuadre || capas.length === 0) return null;
  return (
    <div className={className} data-testid="mapa-del-recorrido">
      {/* Alto pensado para el iPad: cabe el mapa y asoman las cifras debajo. */}
      <div className={cn(LIENZO, "h-64 sm:h-80 lg:h-[26rem]")}>
        <MapaBase
          encuadre={encuadre}
          capas={capas}
          interactivo={!tactil}
          con3d={!tactil}
          etiqueta="Mapa del recorrido"
          className="absolute inset-0"
          controles={tactil ? undefined : Boton3d}
        />
        {tactil && (
          <button
            type="button"
            onClick={() => setAmpliado(true)}
            className="absolute top-2 right-2 z-[2] inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground shadow-sm"
          >
            <Maximize2 className="size-3.5" aria-hidden />
            Ampliar
          </button>
        )}
      </div>
      {/* Pantalla completa (casi): el mapa con todo el gesto. */}
      <Dialog open={ampliado} onOpenChange={setAmpliado}>
        <DialogContent className="flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-3 p-3 sm:max-w-none">
          <DialogTitle className="pr-10 text-sm">Recorrido</DialogTitle>
          <div className={cn(LIENZO, "min-h-0 flex-1")}>
            {ampliado && (
              <MapaBase
                encuadre={encuadre}
                capas={capas}
                llenaLaPantalla
                con3d
                etiqueta="Mapa del recorrido, ampliado"
                className="absolute inset-0"
                controles={Boton3d}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
