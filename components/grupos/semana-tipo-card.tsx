"use client";

/**
 * semana-tipo-card.tsx — «Semana tipo» del grupo, en la pestaña Grupo
 * (decisión del entrenador, 18-oct-2026): por deporte, el día de la LARGA
 * (normalmente uno, hasta `MAX_LONG_PINS_PER_DISCIPLINE`) y los de CALIDAD (hasta
 * `MAX_QUALITY_PINS_PER_DISCIPLINE`), con chips
 * L M X J V S D de 44 px y sin textos explicativos. Guarda en
 * `periodization_day_preferences` del plan del grupo
 * (`cambiarDiaDeLaSemanaTipoAction` → lib/grupos/semana-tipo-del-grupo-queries.ts),
 * y de ahí la lee el «＋» del calendario del grupo (sugeridor de huecos).
 *
 * Estados: sin plan (se dice, no se guarda nada), error de lectura (se dice,
 * nunca «vacío»), y las preferencias. Si el plan no tiene las suyas, arranca
 * con la semana tipo del entrenador marcada «Propuesta»: el primer toque la
 * guarda entera junto con el cambio; nunca pisa una suya. El gesto es optimista
 * y se revierte si falla. La lógica del gesto es pura (`alternarDia`).
 *
 * POR MESOCICLO (18-oct-2026): arriba, «Temporada» (lo de siempre, la base) y
 * un chip por mesociclo del plan del grupo (`SelectorDeMesociclo`). Un
 * mesociclo sin la suya enseña la de la temporada; el primer toque en él copia
 * la de la temporada y aplica el cambio sobre la copia (la base y los otros
 * mesociclos no se tocan: `primerToqueDeLaSemanaTipo`,
 * lib/grupos/por-mesociclo.ts); con la suya, «Usar la de la temporada» la
 * quita. El «＋» del calendario del grupo lee la del mesociclo del día.
 *
 * La monta `PestanaGrupo` (components/grupos/grupo-ficha.tsx).
 */

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { WEEKDAY_LABELS, WEEKDAYS, disciplineLabel } from "@/lib/format";
import { maxPinsPorTipo, type DayPreferenceItem, type SlotKind } from "@/lib/periodization/day-preferences";
import { DEPORTES_DE_LA_SEMANA_TIPO, alternarDia, diasMarcados } from "@/lib/grupos/semana-tipo-del-grupo";
import type { SemanaTipoDelGrupoLeida } from "@/lib/grupos/semana-tipo-del-grupo-queries";
import { primerToqueDeLaSemanaTipo, semanaTipoQueRige, type MesocicloDelGrupo } from "@/lib/grupos/por-mesociclo";
import type { MesociclosLeidos } from "@/lib/grupos/por-mesociclo-queries";
import {
  cambiarDiaDeLaSemanaTipoAction,
  cambiarDiaDeLaSemanaTipoDelMesocicloAction,
  usarLaSemanaTipoDeLaTemporadaAction,
} from "@/app/(app)/athletes/grupos/semana-tipo-actions";
import { SelectorDeMesociclo, type Seleccion } from "./selector-de-mesociclo";

const NOMBRE_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;
const TIPOS: Array<{ tipo: SlotKind; nombre: string }> = [
  { tipo: "larga", nombre: "Larga" },
  { tipo: "calidad", nombre: "Calidad" },
];

export function SemanaTipoCard({
  grupoId,
  leida,
  mesociclos,
}: {
  grupoId: string;
  leida: SemanaTipoDelGrupoLeida;
  /** Los mesociclos del plan del grupo, con su semana tipo propia si la tienen. */
  mesociclos?: MesociclosLeidos;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Semana tipo</CardTitle>
      </CardHeader>
      <CardContent>
        {leida.estado === "sin_plan" ? (
          <p role="status" className="text-sm text-muted-foreground">
            El grupo aún no tiene plan ·{" "}
            <Link
              href={`/athletes/grupos/${grupoId}?tab=temporada`}
              className="underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
            >
              Temporada
            </Link>
          </p>
        ) : leida.estado === "error" ? (
          <p role="alert" className="text-sm text-destructive">
            No se pudo leer la semana tipo del grupo. Recarga la página para reintentar.
          </p>
        ) : (
          <Editor
            grupoId={grupoId}
            planId={leida.planId}
            inicial={leida.prefs}
            esPropuesta={leida.propuesta}
            propuestaNoLeida={leida.propuestaNoLeida}
            mesosIniciales={mesociclos?.estado === "ok" ? mesociclos.mesos : []}
            mesosNoLeidos={mesociclos?.estado === "error"}
          />
        )}
      </CardContent>
    </Card>
  );
}

function Editor({
  grupoId,
  planId,
  inicial,
  esPropuesta,
  propuestaNoLeida,
  mesosIniciales,
  mesosNoLeidos,
}: {
  grupoId: string;
  planId: string;
  inicial: DayPreferenceItem[];
  esPropuesta: boolean;
  propuestaNoLeida: boolean;
  mesosIniciales: MesocicloDelGrupo[];
  mesosNoLeidos: boolean;
}) {
  // `prefs` es SIEMPRE la de la temporada (la base); la de cada mesociclo va en `mesos`.
  const [prefs, setPrefs] = React.useState<DayPreferenceItem[]>(inicial);
  const [propuesta, setPropuesta] = React.useState(esPropuesta);
  const [mesos, setMesos] = React.useState<MesocicloDelGrupo[]>(mesosIniciales);
  const [seleccion, setSeleccion] = React.useState<Seleccion>("temporada");
  const [guardando, setGuardando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const meso = seleccion === "temporada" ? null : (mesos.find((m) => m.id === seleccion) ?? null);
  const visibles = meso ? semanaTipoQueRige(prefs, meso).prefs : prefs;

  function cambiarMeso(id: string, cambio: Partial<MesocicloDelGrupo>) {
    setMesos((cur) => cur.map((m) => (m.id === id ? { ...m, ...cambio } : m)));
  }

  async function tocarEnMeso(m: MesocicloDelGrupo, disciplina: string, tipo: SlotKind, dia: number) {
    const gesto = primerToqueDeLaSemanaTipo(prefs, m, { disciplina, tipo, dia });
    if (!gesto.ok) return;
    const antes = { semanaTipoPropia: m.semanaTipoPropia, prefs: m.prefs };
    cambiarMeso(m.id, { semanaTipoPropia: true, prefs: gesto.prefs });
    setGuardando(true);
    setError(null);
    const r = await cambiarDiaDeLaSemanaTipoDelMesocicloAction({
      grupoId,
      planId,
      mesocicloId: m.id,
      disciplina,
      tipo,
      dia,
      activar: gesto.activar,
    });
    setGuardando(false);
    if (!r.ok) {
      cambiarMeso(m.id, antes);
      setError(r.error);
      toast.error(r.error);
      return;
    }
    cambiarMeso(m.id, { semanaTipoPropia: true, prefs: r.prefs });
  }

  async function usarLaDeLaTemporada(m: MesocicloDelGrupo) {
    if (guardando) return;
    const antes = { semanaTipoPropia: m.semanaTipoPropia, prefs: m.prefs };
    cambiarMeso(m.id, { semanaTipoPropia: false, prefs: [] });
    setGuardando(true);
    setError(null);
    const r = await usarLaSemanaTipoDeLaTemporadaAction({ grupoId, planId, mesocicloId: m.id });
    setGuardando(false);
    if (!r.ok) {
      cambiarMeso(m.id, antes);
      setError(r.error);
      toast.error(r.error);
    }
  }

  async function tocar(disciplina: string, tipo: SlotKind, dia: number) {
    // Un gesto a la vez: el siguiente espera a que el anterior se guarde.
    if (guardando) return;
    if (meso) return tocarEnMeso(meso, disciplina, tipo, dia);
    const gesto = alternarDia(prefs, { disciplina, tipo, dia });
    if (!gesto.ok) return;
    const antes = prefs;
    setPrefs(gesto.prefs);
    setGuardando(true);
    setError(null);
    const r = await cambiarDiaDeLaSemanaTipoAction({
      grupoId,
      planId,
      disciplina,
      tipo,
      dia,
      activar: gesto.activar,
      // La propuesta del entrenador viaja SOLO hasta el primer guardado.
      propuesta: propuesta ? antes : null,
    });
    setGuardando(false);
    if (!r.ok) {
      setPrefs(antes);
      setError(r.error);
      toast.error(r.error);
      return;
    }
    setPrefs(r.prefs);
    setPropuesta(false);
  }

  return (
    <div className="flex flex-col gap-2" aria-busy={guardando}>
      {mesos.length > 0 ? (
        <SelectorDeMesociclo
          etiqueta="Semana tipo de"
          mesos={mesos}
          valor={seleccion}
          onCambiar={(s) => {
            setSeleccion(s);
            setError(null);
          }}
          propio={(m) => m.semanaTipoPropia}
        />
      ) : null}
      {mesosNoLeidos ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudieron leer los mesociclos.
        </p>
      ) : null}
      {propuestaNoLeida ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudo leer tu semana tipo.
        </p>
      ) : null}
      {propuesta && (!meso || !meso.semanaTipoPropia) ? (
        <Badge variant="outline" className="self-start">
          Propuesta
        </Badge>
      ) : null}
      {meso?.semanaTipoPropia ? (
        <Button
          variant="outline"
          size="sm"
          className="min-h-11 self-start"
          disabled={guardando}
          onClick={() => usarLaDeLaTemporada(meso)}
        >
          Usar la de la temporada
        </Button>
      ) : null}
      {/* Compacta: el deporte a la izquierda abarca sus dos filas (larga y calidad). */}
      <div className="grid grid-cols-[auto_auto_1fr] items-center gap-x-2 gap-y-1">
        {DEPORTES_DE_LA_SEMANA_TIPO.map((disciplina, i) => (
          <div key={disciplina} role="group" aria-label={disciplineLabel(disciplina)} className="contents">
            <span className={cn("row-span-2 text-sm font-medium", i > 0 && "pt-2")}>{disciplineLabel(disciplina)}</span>
            {TIPOS.map(({ tipo, nombre }, j) => {
              const marcados = diasMarcados(visibles, disciplina, tipo);
              const lleno = marcados.length >= maxPinsPorTipo(tipo);
              const separa = i > 0 && j === 0;
              return (
                <React.Fragment key={tipo}>
                  <span className={cn("text-xs text-muted-foreground", separa && "pt-2")}>{nombre}</span>
                  <div className={cn("flex flex-wrap gap-1", separa && "pt-2")}>
                    {WEEKDAYS.map((dia) => {
                      const activo = marcados.includes(dia);
                      return (
                        <button
                          key={dia}
                          type="button"
                          aria-pressed={activo}
                          aria-label={`${nombre} de ${disciplineLabel(disciplina)}, ${NOMBRE_DIA[dia - 1]}`}
                          disabled={lleno && !activo}
                          onClick={() => tocar(disciplina, tipo, dia)}
                          className={cn(
                            // Diana de 44 px: el iPad del entrenador.
                            "inline-flex size-11 cursor-pointer items-center justify-center border text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
                            // Color Y forma: larga redonda, calidad cuadrada.
                            tipo === "larga" ? "rounded-full" : "rounded-md",
                            activo
                              ? tipo === "larga"
                                ? "border-sky-500/50 bg-sky-500/20 text-sky-800 dark:text-sky-200"
                                : "border-amber-500/50 bg-amber-500/20 text-amber-800 dark:text-amber-200"
                              : "border-border bg-background text-muted-foreground hover:text-foreground",
                            "disabled:cursor-not-allowed disabled:opacity-50",
                          )}
                        >
                          {WEEKDAY_LABELS[dia - 1]}
                        </button>
                      );
                    })}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
