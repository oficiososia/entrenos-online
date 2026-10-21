"use client";

import * as React from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PicosDePotencia } from "@/components/strava/picos-de-potencia";
import { PicosDeRitmo } from "@/components/strava/picos-de-ritmo";
import { SelectorPeriodoPicos } from "@/components/strava/selector-periodo-picos";
import type { PicosDeUnPeriodo } from "@/lib/strava/coach-queries";
import {
  hrefDePicos,
  leerPeriodosDePicos,
  leyendaDePicos,
  NOMBRE_DE_PICOS,
  PARAMS_PICOS,
  type PresetPicos,
} from "@/lib/strava/periodo-picos";

type ParametrosUrl = Record<string, string | string[] | undefined>;

/**
 * LOS PICOS DE LA PESTAÑA «CARGA» — el selector de periodos y las dos
 * tarjetas (potencia de bici y ritmo de carrera). El servidor manda las curvas
 * de TODOS los periodos ya calculadas (`fetchPicosDeTodosLosPeriodos`), así que
 * cambiar de «Periodo» o de «Comparar con» es instantáneo: no vuelve al
 * servidor ni repinta el resto de la página. Antes cada botón era una página
 * entera nueva (~70 consultas; 2-7 s medidos el 21-oct, y con el histórico
 * grande la navegación a veces ni llegaba).
 *
 * La URL sigue mandando (`?picos=…&picosvs=…`): se actualiza con
 * `history.pushState` (Next la sincroniza sin pedir nada al servidor), el
 * enlace se comparte, recargar pinta lo mismo y «atrás» vuelve al periodo
 * anterior.
 *
 * Lo pinta `app/(app)/athletes/[id]/analysis/page.tsx`.
 */
export function PicosDeLaCarga({
  base,
  sp,
  hoy,
  porPeriodo,
}: {
  /** La ruta de la página (`/athletes/<id>/analysis`). */
  base: string;
  /** Los parámetros de la URL al pintar en el servidor. */
  sp: ParametrosUrl;
  /** El «hoy» con que el servidor calculó los periodos. */
  hoy: string;
  porPeriodo: Record<PresetPicos, PicosDeUnPeriodo>;
}) {
  const [sel, setSel] = React.useState(() => {
    const p = leerPeriodosDePicos(sp, hoy);
    return { principal: p.principal.preset, comparado: p.comparado?.preset ?? null };
  });

  // «Atrás» / «adelante» entre periodos: la URL manda.
  React.useEffect(() => {
    const alVolver = () => {
      const p = leerPeriodosDePicos(Object.fromEntries(new URLSearchParams(window.location.search)), hoy);
      setSel({ principal: p.principal.preset, comparado: p.comparado?.preset ?? null });
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, [hoy]);

  // Los mismos periodos que leería el servidor con esa URL (el comparado igual
  // al principal se descarta ahí).
  const spActual: ParametrosUrl = {
    ...sp,
    [PARAMS_PICOS.principal]: sel.principal,
    [PARAMS_PICOS.comparado]: sel.comparado ?? undefined,
  };
  const periodos = leerPeriodosDePicos(spActual, hoy);

  const elegir = (principal: PresetPicos, comparado: PresetPicos | null) => {
    setSel({ principal, comparado });
    const actuales = Object.fromEntries(new URLSearchParams(window.location.search));
    window.history.pushState(null, "", hrefDePicos(base, actuales, principal, comparado));
  };

  const principal = porPeriodo[periodos.principal.preset];
  const comparado = periodos.comparado ? porPeriodo[periodos.comparado.preset] : null;
  const nombres = {
    principal: NOMBRE_DE_PICOS[periodos.principal.preset].corto,
    comparado: periodos.comparado ? NOMBRE_DE_PICOS[periodos.comparado.preset].corto : null,
  };
  const leyendas = (c: (x: PicosDeUnPeriodo) => { primera: string | null }) => ({
    principal: leyendaDePicos(periodos.principal, c(principal).primera),
    comparado: periodos.comparado && comparado ? leyendaDePicos(periodos.comparado, c(comparado).primera) : null,
  });

  return (
    <>
      <SelectorPeriodoPicos base={base} sp={spActual} periodos={periodos} alElegir={elegir} />
      <Card>
        <CardHeader>
          <CardTitle>Picos de potencia · Bici</CardTitle>
        </CardHeader>
        <CardContent>
          <PicosDePotencia
            principal={principal.potencia}
            comparado={comparado?.potencia ?? null}
            nombres={nombres}
            leyendas={leyendas((x) => x.potencia)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Picos de ritmo · Carrera</CardTitle>
        </CardHeader>
        <CardContent>
          <PicosDeRitmo
            principal={principal.ritmo}
            comparado={comparado?.ritmo ?? null}
            nombres={nombres}
            leyendas={leyendas((x) => x.ritmo)}
          />
        </CardContent>
      </Card>
    </>
  );
}
