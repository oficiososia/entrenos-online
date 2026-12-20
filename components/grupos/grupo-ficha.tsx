"use client";

/**
 * grupo-ficha.tsx — Las piezas de la ficha de un GRUPO, una por pestaña
 * (`grupo-pestanas.tsx`): la cabecera (nombre, cuántos y «Renombrar»), la
 * pestaña GRUPO —lo que decide (ciclo de recuperación, días y horas de
 * referencia), su semana tipo (`semana-tipo-card.tsx`) y quién está con qué
 * excepciones— y la pestaña CARRERAS —las
 * del grupo (con el MISMO formulario que las de un atleta,
 * `AthleteGoalEventsCard`) y las de sus subgrupos—. La TEMPORADA es el mapa
 * (`plan-del-grupo/plan-del-grupo.tsx`). Las monta
 * `app/(app)/athletes/grupos/[id]/page.tsx`.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Pencil } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DayToggles, OptionButton } from "@/components/athletes/athlete-fields";
import { EditorDeHoras, errorDeHoras, valoresDeHoras, type ValoresDeHoras } from "@/components/athletes/editor-de-horas";
import { AthleteGoalEventsCard, type GoalEventLike } from "@/components/athletes/athlete-goal-events-card";
import { PuntoDeGrupo } from "@/components/grupos/grupo-chip";
import { CabeceraDeMarca, claseBotonTextoDeCabecera } from "@/components/layout/cabecera-de-marca";
import { GrupoDialogo } from "@/components/grupos/grupo-dialogo";
import { TecnicaDelGrupoCard } from "@/components/grupos/tecnica-del-grupo-card";
import { SemanaTipoCard } from "@/components/grupos/semana-tipo-card";
import { EquipmentEditor } from "@/components/athletes/athlete-equipment-card";
import { MIGRACION_MATERIAL_DEL_GRUPO, type leerMaterialDelGrupo } from "@/lib/grupos/material-del-grupo-queries";
import { useAvisoSinGuardar } from "@/lib/use-aviso-sin-guardar";
import type { SemanaTipoDelGrupoLeida } from "@/lib/grupos/semana-tipo-del-grupo-queries";
import type { TecnicaLeida } from "@/lib/athletes/tecnica-natacion-queries";
import type { MesociclosLeidos } from "@/lib/grupos/por-mesociclo-queries";
import type { PiscinaLeida } from "@/lib/athletes/piscina-natacion-queries";
import { CICLOS_DE_GRUPO, textoCiclo } from "@/lib/grupos/grupos";
import { formatShortDate } from "@/lib/periodization/utils";
import type { MiembroDeGrupo } from "@/lib/grupos/grupos-queries";
import {
  actualizarCarreraDeGrupoAction,
  borrarCarreraDeGrupoAction,
  crearCarreraDeGrupoAction,
  guardarHerenciaDelGrupoAction,
  guardarMaterialDelGrupoAction,
} from "@/app/(app)/athletes/grupos-actions";

export interface GrupoDeLaFicha {
  id: string;
  nombre: string;
  color: string;
  recovery_cycle_weeks: number | null;
  available_days: number[] | null;
  /** Horas/semana: referencia, mínimo y máximo — la misma forma que la ficha del atleta. */
  weekly_hours_target: number | null;
  min_weekly_hours: number | null;
  max_weekly_hours: number | null;
}

/** Nombre, cuántos atletas y «Renombrar o color»: en la fila de las pestañas. */
export function CabeceraDelGrupo({ grupo, atletas }: { grupo: GrupoDeLaFicha; atletas: number }) {
  const [editando, setEditando] = React.useState(false);
  return (
    <>
      <CabeceraDeMarca
        comoH1
        idTitulo="titulo-del-grupo"
        titulo={<span className="block truncate">{grupo.nombre}</span>}
        detalle={
          <span className="inline-flex items-center gap-1.5 text-[15px]">
            <span className="inline-flex rounded-full bg-white p-0.5">
              <PuntoDeGrupo color={grupo.color} />
            </span>
            {`${atletas} atleta${atletas === 1 ? "" : "s"}`}
          </span>
        }
        acciones={
          <button type="button" className={claseBotonTextoDeCabecera} onClick={() => setEditando(true)}>
            <Pencil className="size-4" aria-hidden="true" />
            Renombrar o color
          </button>
        }
      />
      <GrupoDialogo abierto={editando} onCerrar={() => setEditando(false)} grupo={grupo} />
    </>
  );
}

/** Pestaña GRUPO: lo que decide, lo que se trabaja en técnica y sus atletas. */
export function PestanaGrupo({
  grupo,
  miembros,
  tecnica,
  piscina,
  semanaTipo,
  mesociclos,
  material,
}: {
  grupo: GrupoDeLaFicha;
  miembros: MiembroDeGrupo[];
  /** Su material y entorno (`athlete_groups.equipment_profile`); lo heredan sus atletas por apartado. */
  material?: Awaited<ReturnType<typeof leerMaterialDelGrupo>>;
  /** La semana tipo del plan del grupo (larga y calidad por deporte). */
  semanaTipo?: SemanaTipoDelGrupoLeida;
  /** Los mesociclos del plan del grupo, con su técnica propia (18-oct-2026). */
  mesociclos?: MesociclosLeidos;
  /** Lo que se trabaja en técnica de natación (`athlete_groups.tecnica_natacion`). */
  tecnica?: TecnicaLeida;
  /** Su piscina, 25 o 50 (`athlete_groups.pool_length_m`). */
  piscina?: PiscinaLeida;
}) {
  return (
    <div className="flex flex-col gap-4">
      <Button render={<Link href={`/athletes/importar?grupo=${grupo.id}`} />} className="min-h-11 self-start rounded-full px-4">
        Importar atletas a este grupo
      </Button>
      {tecnica || semanaTipo ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {tecnica ? (
            <Card data-ayuda="grupo-tecnica">
              <CardHeader>
                <CardTitle>Técnica de natación</CardTitle>
              </CardHeader>
              <CardContent>
                <TecnicaDelGrupoCard
                  grupoId={grupo.id}
                  planId={semanaTipo?.estado === "ok" ? semanaTipo.planId : null}
                  mesociclos={mesociclos?.estado === "ok" ? mesociclos.mesos : []}
                  mesosNoLeidos={mesociclos?.estado === "error"}
                  inicial={tecnica.estado === "ok" ? tecnica.tecnica : null}
                  pendiente={tecnica.estado === "pendiente"}
                  errorDeLectura={tecnica.estado === "error"}
                  piscina={
                    piscina
                      ? {
                          inicial: piscina.estado === "ok" ? piscina.piscina : null,
                          pendiente: piscina.estado === "pendiente",
                          errorDeLectura: piscina.estado === "error",
                        }
                      : null
                  }
                />
              </CardContent>
            </Card>
          ) : null}
          {semanaTipo ? <SemanaTipoCard grupoId={grupo.id} leida={semanaTipo} /> : null}
        </div>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <LoQueDecide grupo={grupo} miembros={miembros.map((m) => m.athleteId)} />
        <Miembros grupo={grupo} miembros={miembros} />
      </div>
      {material ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Card data-ayuda="grupo-material">
            <CardHeader>
              <CardTitle>Material y entorno</CardTitle>
            </CardHeader>
            <CardContent>
              {material.estado === "ok" ? (
                <EquipmentEditor
                  profile={material.material}
                  alGuardar={(entrada) => guardarMaterialDelGrupoAction(grupo.id, entrada)}
                />
              ) : material.estado === "pendiente" ? (
                <p role="status" className="text-xs text-amber-700 dark:text-amber-400">
                  Falta aplicar la migración <code className="font-mono">{MIGRACION_MATERIAL_DEL_GRUPO}</code>.
                </p>
              ) : (
                <p role="alert" className="text-xs text-destructive">
                  No se pudo leer el material del grupo. Recarga la página para reintentar.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

/** Una carrera de un SUBGRUPO del grupo (van algunos de sus atletas, no todos). */
export interface CarreraDeSubgrupo {
  clave: string;
  nombre: string;
  fecha: string;
  van: Array<{ athleteId: string; nombre: string; prioridad: string }>;
}

/** Pestaña CARRERAS: las del grupo (editables aquí) y las de sus subgrupos. */
export function PestanaCarreras({
  grupo,
  carreras,
  carrerasError,
  subgrupos,
}: {
  grupo: GrupoDeLaFicha;
  carreras: GoalEventLike[];
  carrerasError: boolean;
  /** `null` = no se pudieron leer. */
  subgrupos: CarreraDeSubgrupo[] | null;
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Carreras del grupo</CardTitle>
          <CardAction>
            <Link href="/competiciones/carreras" className="text-xs underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
              Calendario de carreras
            </Link>
          </CardAction>
        </CardHeader>
        <CardContent>
          {carrerasError ? (
            <p role="alert" className="mb-3 text-xs text-destructive">
              No se pudieron leer las carreras del grupo: la lista de abajo puede estar incompleta.
            </p>
          ) : null}
          <AthleteGoalEventsCard
            athleteId=""
            events={carreras}
            avisoDelDialogo="Carrera del grupo"
            acciones={{
              crear: (fd) => crearCarreraDeGrupoAction(grupo.id, fd),
              actualizar: (id, fd) => actualizarCarreraDeGrupoAction(grupo.id, id, fd),
              borrar: (id) => borrarCarreraDeGrupoAction(grupo.id, id),
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Carreras de los subgrupos</CardTitle>
          <CardAction>
            <Link href="/competiciones/carreras" className="text-xs underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
              Apuntar
            </Link>
          </CardAction>
        </CardHeader>
        <CardContent>
          {subgrupos == null ? (
            <p role="alert" className="text-xs text-destructive">
              No se pudieron leer las carreras de los subgrupos.
            </p>
          ) : subgrupos.length === 0 ? (
            <p className="text-sm text-muted-foreground">—</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Fecha</th>
                  <th className="py-1.5 pr-3 font-medium">Carrera</th>
                  <th className="py-1.5 font-medium">Van</th>
                </tr>
              </thead>
              <tbody>
                {subgrupos.map((c) => (
                  <tr key={c.clave} className="border-b border-border align-top last:border-0">
                    <td className="py-2 pr-3 font-mono text-xs tabular-nums whitespace-nowrap">
                      {formatShortDate(c.fecha)} {c.fecha.slice(0, 4)}
                    </td>
                    <td className="py-2 pr-3 font-medium">{c.nombre}</td>
                    <td className="py-2">
                      <span className="flex flex-wrap gap-1">
                        {c.van.map((v) => (
                          <Badge key={v.athleteId} variant="outline" className="text-[11px]">
                            <b className="mr-1">{v.prioridad}</b>
                            {v.nombre}
                          </Badge>
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function LoQueDecide({ grupo, miembros }: { grupo: GrupoDeLaFicha; miembros: string[] }) {
  const router = useRouter();
  const [ciclo, setCiclo] = React.useState<number | null>(grupo.recovery_cycle_weeks);
  const [diasActivos, setDiasActivos] = React.useState(grupo.available_days != null);
  const [dias, setDias] = React.useState<number[]>(grupo.available_days ?? [1, 2, 3, 4, 5, 6]);
  const [horas, setHoras] = React.useState<ValoresDeHoras>(() => valoresDeHoras(grupo));
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();
  // Lo último guardado de las horas: al salir de ellas solo se guarda si cambiaron.
  const [horasGuardadas, setHorasGuardadas] = React.useState(() => JSON.stringify(valoresDeHoras(grupo)));
  // Horas escritas y aún sin salir de ellas: avisa si se abandona la página.
  useAvisoSinGuardar(JSON.stringify(horas) !== horasGuardadas);

  /**
   * Autoguardado, como la técnica y la semana tipo de al lado (15-nov-2026):
   * cada toque guarda al momento; las horas, al salir de los tres campos (la
   * regla mínimo ≤ horas ≤ máximo se mira con los tres, no a mitad de escribir).
   * Si falla, vuelve a lo de antes y lo dice.
   */
  function guardar(
    siguiente: { ciclo: number | null; diasActivos: boolean; dias: number[]; horas: ValoresDeHoras },
    deshacer: () => void,
  ) {
    setError(null);
    startTransition(async () => {
      const r = await guardarHerenciaDelGrupoAction(
        grupo.id,
        {
          recovery_cycle_weeks: siguiente.ciclo,
          available_days: siguiente.diasActivos ? siguiente.dias : null,
          ...siguiente.horas,
        },
        miembros,
      );
      if (!r.ok) {
        deshacer();
        setError(r.error);
        toast.error(r.error);
        return;
      }
      setHorasGuardadas(JSON.stringify(siguiente.horas));
      toast.success("Guardado");
      router.refresh();
    });
  }

  // Un toque guarda también las horas escritas si son válidas: así nunca pisa
  // con las viejas lo que el salir de las horas está guardando a la vez.
  function horasParaUnToque(): ValoresDeHoras {
    return errorDeHoras(horas) == null ? horas : (JSON.parse(horasGuardadas) as ValoresDeHoras);
  }

  function cambiarCiclo(n: number | null) {
    if (n === ciclo) return;
    const antes = ciclo;
    setCiclo(n);
    guardar({ ciclo: n, diasActivos, dias, horas: horasParaUnToque() }, () => setCiclo(antes));
  }

  function cambiarDiasActivos(activos: boolean) {
    setDiasActivos(activos);
    guardar({ ciclo, diasActivos: activos, dias, horas: horasParaUnToque() }, () =>
      setDiasActivos(!activos),
    );
  }

  function alternarDia(d: number) {
    const antes = dias;
    const siguientes = dias.includes(d) ? dias.filter((x) => x !== d) : [...dias, d].sort();
    setDias(siguientes);
    guardar({ ciclo, diasActivos, dias: siguientes, horas: horasParaUnToque() }, () => setDias(antes));
  }

  function alSalirDeLasHoras(e: React.FocusEvent<HTMLDivElement>) {
    // Entre los tres campos no se guarda: solo al salir del conjunto.
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    if (JSON.stringify(horas) === horasGuardadas || errorDeHoras(horas) != null) return;
    guardar({ ciclo, diasActivos, dias, horas }, () => undefined);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lo que decide el grupo</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4" aria-busy={isPending}>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Ciclo de recuperación</span>
          <div role="radiogroup" aria-label="Ciclo de recuperación del grupo" className="flex flex-wrap gap-1.5" data-ayuda="grupo-ciclo">
            <OptionButton selected={ciclo == null} disabled={isPending} onClick={() => cambiarCiclo(null)} className="py-1">
              Sin fijar
            </OptionButton>
            {CICLOS_DE_GRUPO.map((n) => (
              <OptionButton
                key={n}
                selected={ciclo === n}
                disabled={isPending}
                onClick={() => cambiarCiclo(n)}
                className="py-1 font-mono tabular-nums"
              >
                {textoCiclo(n)}
              </OptionButton>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4"
              checked={diasActivos}
              onChange={(e) => cambiarDiasActivos(e.target.checked)}
              disabled={isPending}
            />
            Días de referencia del grupo
          </label>
          {diasActivos ? (
            <DayToggles
              days={dias}
              onToggle={alternarDia}
              disabled={isPending}
              ariaLabel="Días de referencia del grupo"
              size="sm"
            />
          ) : null}
        </div>

        {/* Sin `disabled` mientras guarda: pasar de un campo a otro no debe perder el foco. */}
        <div onBlur={alSalirDeLasHoras} data-ayuda="grupo-horas">
          <EditorDeHoras
            idBase="grupo-horas"
            valores={horas}
            onCambio={(campo, valor) => setHoras((h) => ({ ...h, [campo]: valor }))}
            className="max-w-md"
          />
        </div>

        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Miembros({ grupo, miembros }: { grupo: GrupoDeLaFicha; miembros: MiembroDeGrupo[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Atletas del grupo</CardTitle>
      </CardHeader>
      <CardContent>
        {miembros.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Sin atletas ·{" "}
            <Link href="/athletes" className="underline underline-offset-2">
              Lista de atletas
            </Link>
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {miembros.map((m) => {
              const excepciones = [
                m.excepciones.ciclo ? `ciclo propio (${textoCiclo(m.recovery_cycle_weeks)})` : null,
                m.excepciones.diasHoras ? "días/horas propios" : null,
              ].filter(Boolean) as string[];
              return (
                <li key={m.athleteId} className="flex min-h-12 flex-wrap items-center gap-2 py-1.5">
                  <Link href={`/athletes/${m.athleteId}`} className="flex min-h-11 flex-1 items-center text-[15px] font-medium hover:underline foco">
                    {m.nombre}
                  </Link>
                  {excepciones.length > 0 ? (
                    <span className="flex flex-wrap gap-1">
                      {excepciones.map((e) => (
                        <Badge key={e} variant="outline" className="text-[11px]">
                          Excepción: {e}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    <span className="text-[13px] text-texto-terciario">
                      {grupo.recovery_cycle_weeks != null
                        ? `Manda el grupo (${textoCiclo(grupo.recovery_cycle_weeks)})`
                        : "Sin excepciones"}
                    </span>
                  )}
                  <ChevronRight className="size-4 shrink-0 text-texto-terciario" aria-hidden="true" />
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
