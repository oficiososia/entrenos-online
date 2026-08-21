import * as React from "react";

import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { disciplineLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  agruparPorDisciplina,
  formatearDureza,
  type CoordenadaSinCelda,
  type TrayectoriaDeCelda,
  type TrayectoriaDelPlan,
} from "@/lib/periodization/trayectoria-escalera";

/**
 * trayectoria-del-plan.tsx — LA PROGRESIÓN, A LO LARGO DEL PLAN.
 *
 * Una celda que sale ocho veces en el plan tiene un RECORRIDO: semana 1 →
 * peldaño 1, semana 3 → peldaño 2… El motor lo calculaba y no se veía en
 * ningún sitio. Esta vista lo pinta celda a celda, agrupado por disciplina
 * porque es ahí donde el patrón se lee de un vistazo ("la carrera progresa,
 * el nado y la bici no").
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EL CASO PLANO SE VE IGUAL DE BIEN QUE EL QUE PROGRESA
 * ─────────────────────────────────────────────────────────────────────────────
 * Una celda de un solo peldaño se pinta con sus MISMAS paradas (ocho chips
 * seguidos diciendo `p1` son la mejor prueba de que ahí no hay progresión), y
 * lleva su etiqueta de estado. Y hay tres etiquetas distintas, no una:
 *
 *   · "Un peldaño (por diseño)"  Z1/Z2 son rodajes — se definen por función y
 *                                la dosis la pone la semana. NO es una carencia
 *                                y no se pinta como tal.
 *   · "Sin escalera todavía"     de Z3 para arriba: la celda existe y es plana.
 *                                Se arregla añadiendo peldaños a esa celda.
 *   · "Sin celda"                la coordenada NO existe en tu biblioteca: el
 *                                motor tuvo que servir una zona vecina o
 *                                escribir la sesión. Se arregla creando la
 *                                celda. Es otro problema, y va en su propia
 *                                lista.
 *
 * Sin `"use client"`: es pintura pura y se renderiza en el servidor.
 */

function esDisciplina(code: string): code is DisciplineCode {
  return code === "natacion" || code === "ciclismo" || code === "carrera";
}

function esZona(code: string | null): code is ZoneCode {
  return (
    code === "Z1" ||
    code === "Z2" ||
    code === "Z3" ||
    code === "Z4" ||
    code === "Z5" ||
    code === "Z6" ||
    code === "Z7" ||
    code === "Z8"
  );
}

/* -------------------------------------------------------------------------- */
/* Etiqueta de estado                                                         */
/* -------------------------------------------------------------------------- */

const CHIP_BASE =
  "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-none";

/** Ámbar = "míralo", nunca rojo: es un hueco de biblioteca, no un fallo. */
const CHIP_ATENCION =
  "bg-amber-500/15 text-amber-700 dark:text-amber-300";
const CHIP_CALMA = "bg-muted text-muted-foreground";

function ChipDeEstado({ celda }: { celda: TrayectoriaDeCelda }) {
  if (celda.estado === "escalera") {
    return (
      <span className={cn(CHIP_BASE, CHIP_CALMA)}>
        {celda.peldanos.length} peldaños
        {celda.progresa ? " · progresa" : " · sin subir"}
      </span>
    );
  }
  if (celda.estado === "plana_por_diseno") {
    return (
      <span className={cn(CHIP_BASE, CHIP_CALMA)}>Un peldaño (por diseño)</span>
    );
  }
  return (
    <span className={cn(CHIP_BASE, CHIP_ATENCION)}>Sin escalera todavía</span>
  );
}

/* -------------------------------------------------------------------------- */
/* Las paradas                                                                */
/* -------------------------------------------------------------------------- */

/**
 * El recorrido: una parada por sesión, en su semana. Se pintan TODAS —también
 * las repetidas— porque ver ocho `p1` seguidos es exactamente lo que hace
 * visible que esa celda no sube.
 */
function Paradas({ celda }: { celda: TrayectoriaDeCelda }) {
  return (
    <ol
      className="flex flex-wrap items-stretch gap-1"
      data-testid="trayectoria-paradas"
    >
      {celda.paradas.map((p) => (
        <li
          key={p.assignmentId + ":" + p.workoutId}
          className="flex min-w-11 flex-col items-center gap-0.5 rounded-md border border-border bg-card px-1.5 py-1"
          title={`${p.scheduledDate}${p.esCopiaPropia ? " · tu copia" : ""}`}
        >
          <span className="font-mono text-[10px] leading-none text-muted-foreground">
            S{p.semana}
          </span>
          <span className="font-mono text-xs font-semibold leading-none tabular-nums text-foreground">
            {p.peldano != null ? `p${p.peldano}` : "—"}
          </span>
          <span className="font-mono text-[10px] leading-none tabular-nums text-muted-foreground">
            {formatearDureza(p.hardness)}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* -------------------------------------------------------------------------- */
/* Una celda                                                                  */
/* -------------------------------------------------------------------------- */

function pieDeCelda(celda: TrayectoriaDeCelda): string {
  const sesiones = `${celda.paradas.length} ${celda.paradas.length === 1 ? "sesión" : "sesiones"}`;
  if (celda.estado === "escalera") {
    return `${sesiones} · usa ${celda.peldanosUsados} de sus ${celda.peldanos.length} peldaños`;
  }
  if (celda.estado === "plana_por_diseno") {
    return `${sesiones} · Z1 y Z2 no llevan escalera: son rodajes, la dosis la pone la semana`;
  }
  return `${sesiones} · un único peldaño, así que el atleta repite la misma forma`;
}

function CeldaDeTrayectoria({ celda }: { celda: TrayectoriaDeCelda }) {
  return (
    <li
      className="flex flex-col gap-2 rounded-md border border-border bg-card p-3"
      data-testid="trayectoria-celda"
      data-estado={celda.estado}
      data-zona={celda.zona ?? ""}
    >
      <div className="flex flex-wrap items-center gap-2">
        {esZona(celda.zona) ? <ZoneBadge code={celda.zona} size="sm" /> : null}
        {celda.nivelN != null ? (
          <LevelBadge n={celda.nivelN} size="sm" />
        ) : null}
        {celda.objetivo ? (
          <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {celda.objetivo}
          </span>
        ) : null}
        <ChipDeEstado celda={celda} />
      </div>
      <Paradas celda={celda} />
      <p className="text-xs text-muted-foreground">{pieDeCelda(celda)}</p>
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/* Coordenadas sin celda                                                      */
/* -------------------------------------------------------------------------- */

function SinCelda({ coordenada }: { coordenada: CoordenadaSinCelda }) {
  const semanas = coordenada.semanas.map((s) => `S${s}`).join(", ");
  return (
    <li
      className="flex flex-col gap-1.5 rounded-md border border-dashed border-border bg-card p-3"
      data-testid="trayectoria-sin-celda"
      data-zona={coordenada.zona ?? ""}
      data-motivo={coordenada.motivo}
    >
      <div className="flex flex-wrap items-center gap-2">
        {esZona(coordenada.zona) ? (
          <ZoneBadge code={coordenada.zona} size="sm" />
        ) : (
          <span className="font-mono text-xs text-muted-foreground">
            zona sin identificar
          </span>
        )}
        <span className={cn(CHIP_BASE, CHIP_ATENCION)}>Sin celda</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {coordenada.motivo === "generada"
          ? "Tu biblioteca no tiene esta coordenada: el motor escribió la sesión en la zona correcta y está pendiente de que la valides."
          : "Tu biblioteca no tiene esta coordenada: el motor sirvió un entreno de la zona vecina."}{" "}
        {coordenada.sesiones}{" "}
        {coordenada.sesiones === 1 ? "sesión" : "sesiones"} ({semanas}).
      </p>
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/* La vista                                                                   */
/* -------------------------------------------------------------------------- */

function resumenDeGrupo(g: {
  conEscalera: number;
  planasPorCarencia: number;
  planasPorDiseno: number;
  sinCelda: CoordenadaSinCelda[];
}): string {
  const partes: string[] = [];
  if (g.conEscalera > 0) partes.push(`${g.conEscalera} con escalera`);
  if (g.planasPorCarencia > 0)
    partes.push(`${g.planasPorCarencia} sin escalera todavía`);
  if (g.planasPorDiseno > 0)
    partes.push(`${g.planasPorDiseno} de un peldaño por diseño`);
  if (g.sinCelda.length > 0)
    partes.push(`${g.sinCelda.length} sin celda en tu biblioteca`);
  return partes.join(" · ");
}

export function TrayectoriaDelPlanView({
  trayectoria,
}: {
  trayectoria: TrayectoriaDelPlan;
}) {
  const grupos = agruparPorDisciplina(trayectoria);

  if (grupos.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Todavía no hay entrenos asignados de los que enseñar la progresión.
        Rellena la foto y genera el calendario.
      </p>
    );
  }

  return (
    <section
      aria-labelledby="trayectoria-heading"
      className="flex flex-col gap-4"
      data-testid="trayectoria-del-plan"
    >
      <div className="flex flex-col gap-1">
        <h2
          id="trayectoria-heading"
          className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
        >
          Progresión por celda
        </h2>
        <p className="text-sm text-muted-foreground">
          Cada celda de tu biblioteca que sale varias veces en el plan, con el
          peldaño que le toca cada semana y su dureza (escala 1-10). Las que no
          suben también salen: verlas es el punto.
        </p>
      </div>

      {grupos.map((g) => (
        <section key={g.disciplina} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {esDisciplina(g.disciplina) ? (
              <DisciplineBadge code={g.disciplina} size="sm" />
            ) : null}
            <h3 className="text-sm font-medium text-foreground">
              {disciplineLabel(g.disciplina)}
            </h3>
            <span className="text-xs text-muted-foreground">
              {resumenDeGrupo(g)}
            </span>
          </div>
          <ul className="flex flex-col gap-2">
            {g.celdas.map((c) => (
              <CeldaDeTrayectoria key={c.blockId} celda={c} />
            ))}
            {g.sinCelda.map((s) => (
              <SinCelda key={`${s.zona}-${s.motivo}`} coordenada={s} />
            ))}
          </ul>
        </section>
      ))}

      <p className="text-xs text-muted-foreground">
        <span className={cn(CHIP_BASE, CHIP_CALMA, "mr-1.5 align-middle")}>
          Cómo se lee
        </span>
        <span className="font-mono">S3 · p2</span> = en la semana 3 del plan le
        toca el peldaño 2 de esa celda; debajo, su dureza. «Sin escalera
        todavía» es una celda que existe y solo tiene un peldaño — se arregla
        añadiéndole peldaños. «Sin celda» es una coordenada que tu biblioteca no
        tiene — se arregla creándola.
      </p>
    </section>
  );
}
