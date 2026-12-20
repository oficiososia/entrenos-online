"use client";

/**
 * tarjetas.tsx — LAS TARJETAS de la semana abierta de la Temporada: la de una
 * sesión del atleta (`TarjetaDeLaSemana`, con su color de cumplimiento) y la
 * de una sesión del grupo (`TarjetaDelGrupoBoton`, con lo que choca). Las dos
 * de dos líneas (disciplina; medida · zona) y una tercera con su etiqueta.
 * Una sesión OPCIONAL (decisión 15) va con borde discontinuo y «Opcional» en
 * la etiqueta.
 *
 * Las pintan `semana-del-atleta.tsx` y `semana-del-grupo.tsx`, con lo que
 * calculan `lib/temporada/semana.ts` y `lib/temporada/semana-del-grupo.ts`.
 * Las prueba `tarjetas.test.tsx`.
 */

import { cn } from "@/lib/utils";
import type { EstadoDeCumplimiento } from "@/lib/temporada/cumplimiento";
import type { TarjetaDeSesion } from "@/lib/temporada/semana";
import type { TarjetaDelGrupo } from "@/lib/temporada/semana-del-grupo";

const BORDE_POR_ESTADO: Record<EstadoDeCumplimiento, string> = {
  hecha: "border-green-500/60",
  parcial: "border-amber-400/80",
  no_hecha: "border-destructive/60",
  hoy: "border-foreground/60",
  prevista: "border-border",
  opcional: "border-dashed border-border",
};

const TEXTO_POR_ESTADO: Record<EstadoDeCumplimiento, string> = {
  hecha: "text-green-700 dark:text-green-400",
  parcial: "text-amber-700 dark:text-amber-300",
  no_hecha: "text-destructive",
  hoy: "text-foreground",
  prevista: "text-muted-foreground",
  opcional: "text-muted-foreground",
};

const PUNTO: Record<string, string> = {
  natacion: "bg-discipline-natacion",
  ciclismo: "bg-discipline-ciclismo",
  carrera: "bg-discipline-carrera",
};

const BASE = "flex min-w-0 flex-col gap-0.5 rounded-lg border bg-card px-2 py-1.5 text-left hover:bg-muted/60 foco";

function Cabeza({ disciplina, titulo }: { disciplina: string | null; titulo: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className={cn("size-2 shrink-0 rounded-full", (disciplina && PUNTO[disciplina]) || "bg-muted-foreground/60")} aria-hidden="true" />
      <span className="truncate text-xs font-semibold">{titulo}</span>
    </span>
  );
}

/** Una sesión del atleta en su semana. */
export function TarjetaDeLaSemana({ sesion: s, onAbrir }: { sesion: TarjetaDeSesion; onAbrir: () => void }) {
  const estado = s.cumplimiento.estado;
  const etiquetas = [s.etiqueta, s.delGrupo ? "Del grupo" : ""].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={onAbrir}
      data-estado={estado}
      data-opcional={s.opcional || undefined}
      className={cn(BASE, BORDE_POR_ESTADO[estado], s.opcional && "border-dashed")}
    >
      <Cabeza disciplina={s.disciplina} titulo={s.titulo} />
      {s.detalle ? <span className="truncate font-mono text-[11px] text-muted-foreground">{s.detalle}</span> : null}
      {etiquetas ? <span className={cn("text-[11px]", TEXTO_POR_ESTADO[estado])}>{etiquetas}</span> : null}
    </button>
  );
}

/** Una sesión del grupo en su semana (o la que recibe un atleta, con «Ver como»). */
export function TarjetaDelGrupoBoton({ sesion: s, onAbrir }: { sesion: TarjetaDelGrupo; onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      title={s.texto}
      data-choca={s.choca || undefined}
      data-opcional={s.opcional || undefined}
      className={cn(BASE, s.choca ? "border-amber-500/70" : "border-border", s.opcional && "border-dashed", s.noLeLlega && "opacity-50")}
    >
      <Cabeza disciplina={s.disciplina} titulo={s.titulo} />
      {s.detalle ? <span className="truncate font-mono text-[11px] text-muted-foreground">{s.detalle}</span> : null}
      {s.etiqueta ? (
        <span className={cn("truncate text-[11px]", s.choca ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>{s.etiqueta}</span>
      ) : null}
    </button>
  );
}
