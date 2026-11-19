/**
 * EL PERFIL DE UN SEGMENTO en su ficha: su altitud contra la distancia (las
 * `alturas` guardadas con su forma), sin texto dentro; debajo, de qué altitud
 * a cuál y su largo. Sin altitud no se pinta. El trazo es el de
 * `lib/segmentos/perfil.ts` (el mismo de la pantalla de crear).
 */
import { distanciaM } from "@/lib/actividades/traza";
import { formatNumber } from "@/lib/format";
import { distanciasDe, trazoDelPerfil } from "@/lib/segmentos/perfil";
import { largoCorto } from "@/lib/segmentos/resumen";
import type { SegmentoConForma } from "@/lib/segmentos/segmento";

const ANCHO = 600;
const ALTO = 112;

export function PerfilDelSegmento({ segmento }: { segmento: Pick<SegmentoConForma, "puntos" | "alturas"> }) {
  if (!segmento.alturas) return null;
  const d = distanciasDe(segmento.puntos, distanciaM);
  const total = d[d.length - 1];
  const trazo = trazoDelPerfil(d, segmento.alturas, [0, total], ANCHO, ALTO);
  if (!trazo) return null;
  return (
    <div className="rounded-md border border-border bg-card px-3 py-2.5">
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        preserveAspectRatio="none"
        className="block h-24 w-full rounded-sm bg-muted"
        role="img"
        aria-label={`Perfil: de ${trazo.min} a ${trazo.max} m de altitud en ${largoCorto(total)}`}
      >
        <path d={trazo.area} className="fill-foreground/10" />
        <path d={trazo.linea} className="fill-none stroke-foreground/70" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1.5 flex justify-between font-mono text-xs tabular-nums text-muted-foreground" aria-hidden>
        <span>
          {formatNumber(trazo.min)}–{formatNumber(trazo.max)} m
        </span>
        <span>{largoCorto(total)}</span>
      </div>
    </div>
  );
}
