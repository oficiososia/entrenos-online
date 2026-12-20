"use client";

/**
 * semana-del-grupo.tsx — LA SEMANA ABIERTA de la Temporada de un grupo, con
 * las MISMAS tarjetas que la del atleta (mockup «Grupo»): siete días, «＋» en
 * cada uno, «Duplicar semana», «Rellenar la semana», «Ver como…» (lo que
 * recibe un atleta a su nivel, con lo que choca marcado) y «Por revisar»: la
 * lista de todos los choques grupo/atleta con «Mantener el suyo» / «Volver a
 * lo del grupo». Nada se resuelve solo (decisiones 7 y 8).
 *
 * Las escrituras son las de siempre: el «＋» abre `PanelHuecoDelGrupo`, tocar
 * una sesión abre `ModalDelHueco`, duplicar es `DuplicarSemanaDelGrupo` y
 * los choques van a `mantenerElMioAction` / `volverALoDelGrupoAction`.
 * Lo pinta `lib/temporada/semana-del-grupo.ts` (puro). Lo monta
 * `app/(app)/temporada/grupo/[id]/page.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type { PlanDelGrupoLeido } from "@/lib/grupos/plan-del-grupo-queries";
import { diasDeLaSemanaDelGrupo, porRevisar, type PorRevisar, type TarjetaDelGrupo } from "@/lib/temporada/semana-del-grupo";
import { rotuloDeLaSemana, textoDeHorasLargo } from "@/lib/temporada/mapa";
import { mantenerElMioAction, volverALoDelGrupoAction } from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import { Button } from "@/components/ui/button";
import { type HuecoAbiertoDelGrupo } from "@/components/grupos/plan-del-grupo/semanas-del-grupo";
import { PanelHuecoDelGrupo } from "@/components/grupos/plan-del-grupo/panel-hueco-grupo";
import { DuplicarSemanaDelGrupo } from "@/components/grupos/plan-del-grupo/duplicar-semana-del-grupo";
import { ModalDelHueco } from "@/components/grupos/plan-del-grupo/modal-del-hueco";

type Activo = Extract<PlanDelGrupoLeido, { estado: "activo" }>;

const PUNTO: Record<string, string> = {
  natacion: "bg-discipline-natacion",
  ciclismo: "bg-discipline-ciclismo",
  carrera: "bg-discipline-carrera",
};

export function SemanaDelGrupo({
  grupoId,
  plan,
  lunes,
  numero,
  bloque,
  horasPrevistas,
  hoy,
  rellenar,
}: {
  grupoId: string;
  plan: Activo;
  lunes: string;
  numero: number | null;
  bloque: { id: string; nombre: string; etiqueta: string } | null;
  /** Las horas que el mapa prevé para esta semana. */
  horasPrevistas: number | null;
  hoy: string;
  /** El botón «Rellenar la semana» (lo monta la página con sus orígenes). */
  rellenar?: React.ReactNode;
}) {
  const [hueco, setHueco] = React.useState<HuecoAbiertoDelGrupo | null>(null);
  const [verComo, setVerComo] = React.useState<string | null>(null);
  const [enModal, setEnModal] = React.useState<string | null>(null);
  const semana = plan.semanas.find((s) => s.weekStart === lunes) ?? null;
  const cambiosDe = React.useMemo(
    () => new Map(plan.cambios.filter((c) => c.athleteId === verComo).map((c) => [c.slotId, c] as const)),
    [plan.cambios, verComo],
  );
  const dias = semana
    ? diasDeLaSemanaDelGrupo({
        lunes,
        microcycleId: semana.id,
        huecos: plan.huecos,
        recibe: verComo ? (plan.recibe[verComo] ?? {}) : null,
        cambiosDe,
        hoy,
      })
    : [];
  const deLaSemana = semana ? plan.huecos.filter((h) => h.microcycleId === semana.id && !h.borrado) : [];
  const revisar = porRevisar(plan.cambios);
  const huecoDelModal = enModal ? (plan.huecos.find((h) => h.id === enModal) ?? null) : null;
  const semanasDelModal = React.useMemo(() => plan.semanas.map((s) => ({ id: s.id, weekStart: s.weekStart })), [plan.semanas]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <section aria-label="Semana abierta" className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold">{rotuloDeLaSemana(lunes, numero)}</h2>
          {bloque ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{bloque.etiqueta}</span> : null}
          {horasPrevistas != null ? (
            <span className="text-sm text-muted-foreground">{textoDeHorasLargo(horasPrevistas)} previstas</span>
          ) : null}
          {semana ? (
            <div className="ml-auto flex flex-wrap gap-2">
              <DuplicarSemanaDelGrupo
                grupoId={grupoId}
                planId={plan.plan.id}
                semana={{ id: semana.id, numero: semana.numero, weekStart: semana.weekStart }}
                huecos={deLaSemana.length}
                huecosDeOrigen={deLaSemana}
              />
              {rellenar}
            </div>
          ) : null}
        </div>

        {plan.miembros.length > 0 ? (
          <div role="radiogroup" aria-label="Ver como" className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="mr-1 text-muted-foreground">Ver como</span>
            {[{ athleteId: null as string | null, nombre: "El grupo" }, ...plan.miembros].map((m) => {
              const activo = m.athleteId === verComo;
              return (
                <button
                  key={m.athleteId ?? "grupo"}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  onClick={() => setVerComo(m.athleteId)}
                  className={cn(
                    "min-h-8 rounded-full border px-2.5 pointer-coarse:min-h-11 foco",
                    activo ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:bg-muted",
                  )}
                >
                  {m.nombre}
                </button>
              );
            })}
          </div>
        ) : null}

        {semana ? (
          <ol className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-7">
            {dias.map((d) => (
              <li
                key={d.fecha}
                className={cn("flex min-h-36 min-w-0 flex-col gap-1.5 rounded-xl bg-muted/40 p-2", d.esHoy && "ring-1 ring-foreground/40")}
              >
                <span className="text-xs text-muted-foreground">
                  {d.rotulo}
                  {d.esHoy ? <span className="ml-1 font-semibold text-foreground">hoy</span> : null}
                </span>
                {d.sesiones.map((s) => (
                  <TarjetaDelGrupoBoton key={s.id} sesion={s} onAbrir={() => setEnModal(s.id)} />
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setHueco({ microcycleId: semana.id, dia: d.dia, fecha: d.fecha, etiquetaSemana: rotuloDeLaSemana(lunes, numero) })
                  }
                  aria-label={`Añadir sesión el ${d.rotulo}`}
                  className="mt-auto flex h-8 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:min-h-11 foco"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">Esta semana aún no existe en la temporada.</p>
        )}
      </section>

      {revisar.length > 0 ? <ListaPorRevisar items={revisar} /> : null}

      <PanelHuecoDelGrupo hueco={hueco} onClose={() => setHueco(null)} grupoId={grupoId} planId={plan.plan.id} />
      <ModalDelHueco
        grupoId={grupoId}
        hueco={huecoDelModal}
        semanas={semanasDelModal}
        carreras={plan.carrerasDelPlan}
        verComo={verComo}
        onCerrar={() => setEnModal(null)}
      />
    </div>
  );
}

function TarjetaDelGrupoBoton({ sesion: s, onAbrir }: { sesion: TarjetaDelGrupo; onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      title={s.texto}
      data-choca={s.choca || undefined}
      className={cn(
        "flex min-w-0 flex-col gap-0.5 rounded-lg border bg-card px-2 py-1.5 text-left hover:bg-muted/60 foco",
        s.choca ? "border-amber-500/70" : "border-border",
        s.noLeLlega && "opacity-50",
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className={cn("size-2 shrink-0 rounded-full", (s.disciplina && PUNTO[s.disciplina]) || "bg-muted-foreground/60")} aria-hidden="true" />
        <span className="truncate text-xs font-semibold">{s.titulo}</span>
      </span>
      {s.detalle ? <span className="truncate font-mono text-[11px] text-muted-foreground">{s.detalle}</span> : null}
      {s.etiqueta ? (
        <span className={cn("truncate text-[11px]", s.choca ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>{s.etiqueta}</span>
      ) : null}
    </button>
  );
}

function ListaPorRevisar({ items }: { items: PorRevisar[] }) {
  return (
    <section aria-label="Por revisar" className="flex flex-col gap-2 rounded-2xl border border-amber-500/40 bg-card p-3.5">
      <h2 className="text-base font-semibold">
        Por revisar <span className="font-normal text-muted-foreground">· {items.length}</span>
      </h2>
      <ul className="flex flex-col gap-1.5">
        {items.map((c) => (
          <FilaPorRevisar key={`${c.athleteId}:${c.slotId}`} item={c} />
        ))}
      </ul>
    </section>
  );
}

function FilaPorRevisar({ item: c }: { item: PorRevisar }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const correr = (accion: () => Promise<{ ok: boolean; error?: string }>, hecho: string) =>
    startTransition(async () => {
      const r = await accion();
      if (!r.ok) toast.error(r.error ?? "No se pudo");
      else {
        toast.success(`${c.nombre}: ${hecho}`);
        router.refresh();
      }
    });
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-2.5 py-2 text-sm">
      <span className="w-14 shrink-0 text-muted-foreground">{formatShortDate(c.fecha)}</span>
      <span className="min-w-0 flex-1">
        <span className="font-medium">{c.nombre}</span> · {c.frase}
      </span>
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="outline"
          className="pointer-coarse:min-h-11"
          disabled={pendiente}
          onClick={() => correr(() => mantenerElMioAction(c.athleteId, c.slotId), "se queda su cambio")}
        >
          {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          Mantener el suyo
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="pointer-coarse:min-h-11"
          disabled={pendiente}
          onClick={() => correr(() => volverALoDelGrupoAction(c.athleteId, c.slotId), "vuelve a lo del grupo")}
        >
          Volver a lo del grupo
        </Button>
      </div>
    </li>
  );
}
