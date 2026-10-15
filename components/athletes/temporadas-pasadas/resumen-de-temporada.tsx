"use client";

/**
 * El resumen de UNA temporada como tablas: bloques, competiciones, calendario
 * del club y progresiones, cada fila con su número de evidencias, que se
 * despliega a las semanas y a las filas de TrainingPeaks que la sostienen
 * (fecha y título). Sin texto que explique la pantalla: el dueño quiere
 * tablas, no prosa.
 *
 * Lo pinta `tabla-temporadas-pasadas.tsx` al abrir una temporada.
 */

import * as React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Citas, ResumenTemporada } from "@/lib/ai/resumen-temporada-historica";
import { formatShortDate } from "@/lib/periodization/utils";
import {
  ETIQUETA_CIERRE,
  ETIQUETA_DISCIPLINA,
  ETIQUETA_FASE,
  ETIQUETA_SENAL,
  tramo,
} from "./formato";

type Citadas = Record<string, { dia: string; titulo: string }>;

const TH = "px-2 py-1.5 text-left text-xs font-medium text-muted-foreground";
const TD = "px-2 py-1.5 align-top text-xs";

/** El botón «n» que despliega las evidencias de una fila. ≥44 px en el iPad. */
function BotonEvidencias({
  citas,
  abierto,
  onToggle,
}: {
  citas: Citas;
  abierto: boolean;
  onToggle: () => void;
}) {
  const n = citas.semanas.length + citas.sesiones.length;
  const Icono = abierto ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={abierto}
      aria-label={`${n} evidencias`}
      className="inline-flex h-7 min-w-10 items-center justify-end gap-0.5 rounded-md px-1.5 font-mono text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:min-w-11"
    >
      {n}
      <Icono className="size-3.5 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

/** Las semanas y las filas que sostienen una afirmación. */
function Evidencias({ citas, citadas }: { citas: Citas; citadas: Citadas }) {
  return (
    <div className="flex flex-col gap-1.5 py-1">
      {citas.semanas.length > 0 ? (
        <ul className="flex flex-wrap gap-1" aria-label="Semanas">
          {citas.semanas.map((l) => (
            <li key={l} className="rounded border px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
              sem. {formatShortDate(l)}
            </li>
          ))}
        </ul>
      ) : null}
      {citas.sesiones.length > 0 ? (
        <ul className="flex flex-col gap-0.5" aria-label="Sesiones">
          {citas.sesiones.map((id) => {
            const s = citadas[id];
            return (
              <li key={id} className="flex gap-2 text-xs">
                <span className="w-12 shrink-0 font-mono tabular-nums text-muted-foreground">
                  {s ? formatShortDate(s.dia) : "—"}
                </span>
                <span className="min-w-0 break-words">{s ? s.titulo || "—" : "—"}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/** Una fila con sus celdas y, debajo, sus evidencias si están abiertas. */
function FilaConEvidencias({
  celdas,
  citas,
  citadas,
  abierto,
  onToggle,
}: {
  celdas: React.ReactNode[];
  citas: Citas;
  citadas: Citadas;
  abierto: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr className={cn("border-t", abierto && "bg-muted/40")}>
        {celdas.map((c, i) => (
          <td key={i} className={TD}>
            {c}
          </td>
        ))}
        <td className={cn(TD, "text-right")}>
          <BotonEvidencias citas={citas} abierto={abierto} onToggle={onToggle} />
        </td>
      </tr>
      {abierto ? (
        <tr className="bg-muted/40">
          <td colSpan={celdas.length + 1} className="px-2 pb-2">
            <Evidencias citas={citas} citadas={citadas} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Tabla({ titulo, cabeceras, children }: { titulo: string; cabeceras: string[]; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-xs font-semibold text-foreground">{titulo}</h4>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-muted/30">
              {cabeceras.map((c) => (
                <th key={c} className={TH}>
                  {c}
                </th>
              ))}
              <th className={cn(TH, "text-right")}>Evid.</th>
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}

export function ResumenDeTemporada({ resumen, citadas }: { resumen: ResumenTemporada; citadas: Citadas }) {
  const [abierta, setAbierta] = React.useState<string | null>(null);
  const toggle = (clave: string) => () => setAbierta((a) => (a === clave ? null : clave));
  const club = resumen.calendario_club;

  return (
    <div className="flex flex-col gap-3">
      {resumen.idea ? (
        <Tabla titulo="Idea" cabeceras={[""]}>
          <FilaConEvidencias
            celdas={[<span key="t" className="text-sm leading-snug">{resumen.idea.texto}</span>]}
            citas={resumen.idea.citas}
            citadas={citadas}
            abierto={abierta === "idea"}
            onToggle={toggle("idea")}
          />
        </Tabla>
      ) : null}

      <Tabla titulo="Bloques" cabeceras={["Desde – hasta", "Fase", "Foco", "Cierre"]}>
        {resumen.bloques.map((b, i) => (
          <FilaConEvidencias
            key={`b${i}`}
            celdas={[
              <span key="r" className="whitespace-nowrap font-mono tabular-nums">{tramo(b.desde, b.hasta)}</span>,
              b.fase ? ETIQUETA_FASE[b.fase] : "—",
              b.foco,
              b.cierre ? ETIQUETA_CIERRE[b.cierre] : "—",
            ]}
            citas={b.citas}
            citadas={citadas}
            abierto={abierta === `b${i}`}
            onToggle={toggle(`b${i}`)}
          />
        ))}
      </Tabla>

      {resumen.competiciones.length > 0 ? (
        <Tabla titulo="Competiciones" cabeceras={["Fecha", "Prueba", "Señales"]}>
          {resumen.competiciones.map((c, i) => (
            <FilaConEvidencias
              key={`c${i}`}
              celdas={[
                <span key="f" className="whitespace-nowrap font-mono tabular-nums">{formatShortDate(c.fecha)}</span>,
                c.prueba ?? "—",
                c.senales.map((s) => ETIQUETA_SENAL[s]).join(" · ") || "—",
              ]}
              citas={c.citas}
              citadas={citadas}
              abierto={abierta === `c${i}`}
              onToggle={toggle(`c${i}`)}
            />
          ))}
        </Tabla>
      ) : null}

      {club ? (
        <Tabla titulo="Calendario del club" cabeceras={["Desde – hasta", "Nota"]}>
          <FilaConEvidencias
            celdas={[
              <span key="r" className="whitespace-nowrap font-mono tabular-nums">{tramo(club.desde, club.hasta)}</span>,
              club.nota || "—",
            ]}
            citas={club.citas}
            citadas={citadas}
            abierto={abierta === "club"}
            onToggle={toggle("club")}
          />
        </Tabla>
      ) : null}

      {resumen.progresiones.length > 0 ? (
        <Tabla titulo="Progresiones" cabeceras={["Disciplina", "Zona", "Peldaños", "Desde – hasta"]}>
          {resumen.progresiones.map((p, i) => (
            <FilaConEvidencias
              key={`p${i}`}
              celdas={[
                ETIQUETA_DISCIPLINA[p.disciplina],
                p.zona ?? "—",
                <span key="p" className="font-mono">{p.peldanos}</span>,
                <span key="r" className="whitespace-nowrap font-mono tabular-nums">{tramo(p.desde, p.hasta)}</span>,
              ]}
              citas={p.citas}
              citadas={citadas}
              abierto={abierta === `p${i}`}
              onToggle={toggle(`p${i}`)}
            />
          ))}
        </Tabla>
      ) : null}
    </div>
  );
}
