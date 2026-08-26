"use client";

/**
 * gym-coverage-grid.tsx — «Dónde llega tu catálogo y dónde no».
 *
 * Cada fase compone su sesión cogiendo UN ejercicio por patrón, en un orden
 * fijo (`PHASE_SHAPES`, lib/strength/session-plan.ts). Esta rejilla cuenta, por
 * casilla, cuántos ejercicios hay que el motor pueda elegir por su cuenta.
 *
 * La distinción que hace toda la pantalla: un 0 donde la fase PIDE el patrón es
 * un hueco (la sesión sale corta y en silencio); un 0 donde la fase no lo pide
 * no es nada. Hoy conversión pide 4 patrones y solo llena 3 — ningún ejercicio
 * de core declara esa fase — y no lo dice nadie.
 *
 * Todos los números salen de las filas leídas, no de literales.
 */

import * as React from "react";

import {
  STRENGTH_PATTERNS,
  STRENGTH_PATTERN_LABELS,
  STRENGTH_PHASES,
  STRENGTH_PHASE_LABELS,
  type StrengthPattern,
  type StrengthPhase,
} from "@/lib/strength/catalog";
import {
  calcularCobertura,
  componerVistaGimnasio,
  type GymExerciseRowLike,
} from "@/lib/strength/gym-screen";

export function GymCoverageGrid({ rows }: { rows: readonly GymExerciseRowLike[] }) {
  const cobertura = React.useMemo(() => calcularCobertura(rows), [rows]);
  const conMancuernas = React.useMemo(() => calcularCobertura(rows, ["mancuernas"]), [rows]);

  // Lo que el motor produce de verdad hoy, fase a fase.
  const salidas = React.useMemo(
    () =>
      STRENGTH_PHASES.map((phase) => {
        const v = componerVistaGimnasio(rows, { phase, stepIndex: 2 });
        return { phase, sale: v.sesion.length, pide: v.patronesDeLaFase.length, sinLlenar: v.patronesSinLlenar };
      }),
    [rows],
  );

  const casilla = (pattern: StrengthPattern, phase: StrengthPhase) =>
    cobertura.casillas.find((c) => c.pattern === pattern && c.phase === phase)!;

  const patronesSinNadie = cobertura.patronesQueNadieColoca;

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Cada fase compone su sesión cogiendo{" "}
        <span className="text-foreground">un ejercicio por patrón</span>, en un orden fijo. Esta
        rejilla cuenta, para cada casilla,{" "}
        <span className="text-foreground">cuántos ejercicios tienes que el motor pueda elegir por su cuenta</span>{" "}
        (los que llevan esa fase y no son accesorios). Sobre las {rows.length} filas del catálogo,
        contadas ahora.
      </p>

      {/* ── La rejilla ────────────────────────────────────────────────── */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="w-44 border-b px-2 pb-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Patrón
              </th>
              {STRENGTH_PHASES.map((p) => (
                <th
                  key={p}
                  className="border-b px-2 pb-2 text-center text-xs font-medium text-muted-foreground"
                >
                  {STRENGTH_PHASE_LABELS[p]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {STRENGTH_PATTERNS.filter((pat) => rows.some((r) => r.pattern === pat)).map((pat) => (
              <tr key={pat}>
                <th className="border-b px-2 py-2 text-left text-xs font-normal text-foreground">
                  {STRENGTH_PATTERN_LABELS[pat]}
                </th>
                {STRENGTH_PHASES.map((ph) => {
                  const c = casilla(pat, ph);
                  return (
                    <td key={ph} className="border-b px-2 py-1.5 text-center">
                      <span
                        className={[
                          "inline-flex h-8 min-w-14 items-center justify-center gap-1 rounded-md px-2 text-sm tabular-nums",
                          c.hueco
                            ? "border border-amber-500/55 bg-amber-500/12 font-medium text-amber-600 dark:text-amber-400"
                            : c.laFaseLoPide
                              ? "bg-primary/12 font-medium text-foreground ring-1 ring-inset ring-primary/35"
                              : "text-muted-foreground",
                        ].join(" ")}
                        title={
                          c.hueco
                            ? `${STRENGTH_PHASE_LABELS[ph]} pide ${STRENGTH_PATTERN_LABELS[pat].toLowerCase()} y no hay ninguno que el motor pueda elegir.`
                            : c.laFaseLoPide
                              ? `${STRENGTH_PHASE_LABELS[ph]} coge uno de aquí. ${c.elegibles} elegibles de ${c.llevanLaFase} que llevan la fase.`
                              : `${c.elegibles} elegibles, pero ${STRENGTH_PHASE_LABELS[ph].toLowerCase()} no llena este patrón: no coloca ninguno.`
                        }
                      >
                        {c.elegibles}
                        {c.llevanLaFase !== c.elegibles ? (
                          <span className="text-[11px] text-muted-foreground">/{c.llevanLaFase}</span>
                        ) : null}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm bg-primary/25 ring-1 ring-inset ring-primary/35" />
          la fase coge uno de aquí
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm border border-amber-500/55 bg-amber-500/15" />
          la fase lo pide y no hay ninguno: hueco
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm border border-border" />
          los tienes, pero esta fase no los coloca
        </span>
        <span>
          <span className="tabular-nums">n</span>/<span className="tabular-nums">m</span> = el motor
          puede elegir n, y m llevan la fase contando los accesorios
        </span>
      </div>

      {/* ── Lectura ───────────────────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Huecos reales */}
        <section className="rounded-lg border border-amber-500/40 bg-amber-500/[0.07] p-4">
          <h3 className="mb-1.5 text-sm font-medium">
            {Object.values(cobertura.porFase).every((f) => f.sinLlenar.length === 0)
              ? "Ninguna fase se queda con un patrón sin llenar"
              : "Fases que piden un patrón y no lo pueden llenar"}
          </h3>
          {STRENGTH_PHASES.filter((p) => cobertura.porFase[p].sinLlenar.length > 0).map((p) => (
            <p key={p} className="text-sm leading-relaxed text-muted-foreground">
              <span className="text-foreground">{STRENGTH_PHASE_LABELS[p]}</span> pide{" "}
              {cobertura.porFase[p].pide} patrones y solo puede llenar {cobertura.porFase[p].llena}
              : ningún ejercicio de{" "}
              {cobertura.porFase[p].sinLlenar
                .map((x) => STRENGTH_PATTERN_LABELS[x].toLowerCase())
                .join(" ni de ")}{" "}
              declara esta fase. La sesión sale corta y en silencio.
            </p>
          ))}
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Tiene dos arreglos posibles y los dos son <span className="text-foreground">suyos</span>:
            darle esa fase a algún ejercicio de ese patrón, o aceptar que la fase va sin él. Ninguno
            de los dos se decide aquí.
          </p>
        </section>

        {/* Lo que sale hoy, contado */}
        <section className="rounded-lg border p-4">
          <h3 className="mb-2 text-sm font-medium">Lo que sale hoy, contado</h3>
          <ul className="flex flex-col gap-1.5">
            {salidas.map((s) => (
              <li key={s.phase} className="flex items-baseline gap-2 text-sm">
                <span
                  className={`w-14 shrink-0 tabular-nums ${
                    s.sale < s.pide ? "text-amber-600 dark:text-amber-400" : "text-foreground"
                  }`}
                >
                  {s.sale}/{s.pide}
                </span>
                <span className="text-muted-foreground">
                  {STRENGTH_PHASE_LABELS[s.phase].toLowerCase()}
                  {s.sale < s.pide
                    ? ` — falta ${s.sinLlenar.map((x) => STRENGTH_PATTERN_LABELS[x].toLowerCase()).join(", ")}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Ejercicios que coloca la sesión / patrones que la fase pide. Ejecutando el motor, con el
            catálogo entero y sin restricción de material.
          </p>
        </section>

        {/* Los que nadie coloca nunca */}
        {patronesSinNadie.length > 0 ? (
          <section className="rounded-lg border p-4">
            <h3 className="mb-1.5 text-sm font-medium">
              {patronesSinNadie.length === 1
                ? "Un patrón que no coloca nadie"
                : `${patronesSinNadie.length} patrones que no coloca nadie`}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Los{" "}
              {rows.filter((r) => (patronesSinNadie as string[]).includes(r.pattern)).length} de{" "}
              {patronesSinNadie.map((p) => STRENGTH_PATTERN_LABELS[p].toLowerCase()).join(" y ")} —{" "}
              <span className="text-foreground">
                {rows
                  .filter((r) => (patronesSinNadie as string[]).includes(r.pattern))
                  .map((r) => r.name)
                  .join(", ")}
              </span>{" "}
              — están en el catálogo y ninguna fase llena su patrón. Solo entran si los pones tú, uno
              a uno, en el día.
            </p>
          </section>
        ) : null}

        {/* El efecto del material */}
        <section className="rounded-lg border p-4">
          <h3 className="mb-1.5 text-sm font-medium">Y si el atleta solo tiene mancuernas</h3>
          <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
            {STRENGTH_PHASES.map((p) => {
              const antes = cobertura.porFase[p];
              const despues = conMancuernas.porFase[p];
              if (antes.llena === despues.llena) return null;
              return (
                <li key={p}>
                  <span className="text-foreground">{STRENGTH_PHASE_LABELS[p]}</span> baja de{" "}
                  <span className="tabular-nums text-foreground">{antes.llena}</span> patrones a{" "}
                  <span className="tabular-nums text-foreground">{despues.llena}</span>.
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            La sesión sigue saliendo, más corta, y hoy nada avisa de que se ha quedado a la mitad.
            Cambia el material en la barra de arriba para verlo con cualquier otra combinación.
          </p>
        </section>
      </div>
    </div>
  );
}
