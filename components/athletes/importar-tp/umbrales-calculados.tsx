"use client";

/**
 * LOS UMBRALES QUE SE CALCULAN AL TERMINAR — después de las sesiones, la
 * potencia y las competiciones, una línea por atleta: cuántas temporadas de
 * umbrales salieron de su histórico y a cuántas sesiones se les recalculó el
 * TSS. Si el cálculo falla, la línea lo dice (la importación sigue siendo buena)
 * y manda al botón «Calcular» de la ficha. Nada se traga.
 *
 * Lo pinta `resultado-de-crear.tsx` (en su hueco `ademas`). Presentación pura:
 * el estado lo lleva `importar-tp.tsx`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import type { ResultadoUmbralesDelImportado } from "@/lib/importacion-tp/umbrales-core";
import { plural } from "./formato";

export interface UmbralesDeAtleta {
  atletaId: string;
  nombre: string;
  resultado: ResultadoUmbralesDelImportado;
}

export interface EstadoDeUmbrales {
  fase: "trabajando" | "terminado";
  /** El atleta en curso mientras trabaja. */
  enCurso: string | null;
  porAtleta: UmbralesDeAtleta[];
}

/** La línea de un atleta, y si es un aviso (algo no salió). */
export function lineaDeUmbrales(r: ResultadoUmbralesDelImportado): { texto: string; aviso: boolean } {
  if (!r.ok) {
    return {
      texto: `No he podido calcular sus umbrales (${r.error.replace(/[.\s]+$/, "")}). Las sesiones están guardadas; calcúlalos con «Calcular» en su ficha, pestaña Zonas.`,
      aviso: true,
    };
  }
  const temporadas = plural(r.temporadas, "temporada", "temporadas");
  const t = r.tss;
  if (t.estado === "fallido") {
    return {
      texto: `Umbrales de ${temporadas} calculados, pero el TSS no se pudo recalcular (${t.motivo}): pulsa «Recalcular TSS» en su ficha.`,
      aviso: true,
    };
  }
  if (t.estado === "sin_cambio") {
    return { texto: `Umbrales de ${temporadas} calculados · el TSS no cambia (${t.motivo})`, aviso: false };
  }
  const sinBase = t.sinBase > 0 ? ` · ${plural(t.sinBase, "sesión sin base para calcularlo", "sesiones sin base para calcularlo")}` : "";
  if (t.bloqueadas > 0) {
    return {
      texto: `Umbrales de ${temporadas} calculados · TSS de ${plural(t.actualizadas, "sesión", "sesiones")}${sinBase}; ${plural(t.bloqueadas, "no se dejó recalcular", "no se dejaron recalcular")} (permisos)`,
      aviso: true,
    };
  }
  return {
    texto: `Umbrales de ${temporadas} calculados de su histórico · TSS recalculado en ${plural(t.actualizadas, "sesión", "sesiones")}${sinBase}`,
    aviso: false,
  };
}

export function UmbralesCalculados({ estado }: { estado: EstadoDeUmbrales }) {
  return (
    <div className="flex flex-col gap-1" data-testid="umbrales-calculados" data-fase={estado.fase}>
      {estado.fase === "trabajando" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Calculando los umbrales de {estado.enCurso ?? "su histórico"}…
        </p>
      ) : null}
      {estado.porAtleta.map((a) => {
        const l = lineaDeUmbrales(a.resultado);
        return (
          <p
            key={a.atletaId}
            className={l.aviso ? "text-sm text-amber-700 dark:text-amber-400" : "text-sm text-muted-foreground"}
            data-testid="umbrales-de-atleta"
            role={l.aviso ? "alert" : undefined}
          >
            <span className="font-medium text-foreground">{a.nombre}</span> · {l.texto}
          </p>
        );
      })}
    </div>
  );
}
