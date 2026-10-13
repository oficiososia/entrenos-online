"use client";

/**
 * panel-hueco-grupo.tsx — el «＋» de un día del PLAN DEL GRUPO: qué poner.
 * El mismo panel lateral que el plan de un atleta (sin velo: la semana sigue
 * a la vista), con:
 *   · las sugerencias del MISMO sugeridor por reglas (sin IA), al nivel de
 *     referencia del grupo (la mediana de sus atletas);
 *   · el buscador de su biblioteca (`/api/library/workouts`, la misma fuente);
 *   · texto libre (fuerza, «test en pista»): el mismo para todos.
 * «Poner» crea el HUECO (la escalera y el peldaño del entreno elegido); a cada
 * atleta le llegará el de su nivel al «Aplicar». Lo monta `plan-del-grupo.tsx`.
 */

import * as React from "react";
import { Loader2, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";
import type { SuggestedWorkout } from "@/lib/periodization/queries";
import type { SugerenciasDelGrupo } from "@/lib/grupos/sugeridor-del-grupo";
import {
  ponerHuecoAction,
  quitarHuecoAction,
  sugerenciasParaHuecoDelGrupoAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import type { HuecoAbiertoDelGrupo } from "./semanas-del-grupo";

const NOMBRE: Record<string, string> = { natacion: "Natación", carrera: "Carrera", ciclismo: "Bici", fuerza: "Fuerza" };
const DISCIPLINAS = [
  { code: "carrera", label: "Carrera" },
  { code: "ciclismo", label: "Bici" },
  { code: "natacion", label: "Natación" },
] as const;

export function PanelHuecoDelGrupo({
  hueco,
  onClose,
  grupoId,
  planId,
}: {
  hueco: HuecoAbiertoDelGrupo | null;
  onClose: () => void;
  grupoId: string;
  planId: string;
}) {
  return (
    <Sheet open={hueco != null} modal={false} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <SheetContent side="right" overlay={false} className="flex w-full flex-col gap-0 border-l shadow-2xl data-[side=right]:w-full sm:max-w-md">
        {hueco ? (
          <Contenido key={`${hueco.microcycleId}|${hueco.dia}`} hueco={hueco} grupoId={grupoId} planId={planId} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function Contenido({ hueco, grupoId, planId }: { hueco: HuecoAbiertoDelGrupo; grupoId: string; planId: string }) {
  const router = useRouter();
  const [respuesta, setRespuesta] = React.useState<
    { tipo: "cargando" } | { tipo: "ok"; data: SugerenciasDelGrupo } | { tipo: "error"; error: string }
  >({ tipo: "cargando" });
  const [pendiente, startTransition] = React.useTransition();

  React.useEffect(() => {
    let vivo = true;
    sugerenciasParaHuecoDelGrupoAction({ grupoId, planId, microcycleId: hueco.microcycleId, dia: hueco.dia })
      .then((r) => vivo && setRespuesta(r.ok ? { tipo: "ok", data: r.data } : { tipo: "error", error: r.error }))
      .catch(() => vivo && setRespuesta({ tipo: "error", error: "No he podido calcular las sugerencias." }));
    return () => {
      vivo = false;
    };
  }, [grupoId, planId, hueco.microcycleId, hueco.dia]);

  function poner(entrada: { workoutId?: number | null; titulo?: string | null; disciplina?: "natacion" | "ciclismo" | "carrera" | "gimnasio" | null }) {
    startTransition(async () => {
      const r = await ponerHuecoAction({ grupoId, planId, microcycleId: hueco.microcycleId, dia: hueco.dia, ...entrada });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Hueco puesto", {
        description: "Llega a cada atleta, a su nivel, al pulsar «Aplicar».",
        action: {
          label: "Deshacer",
          onClick: () => void quitarHuecoAction(grupoId, r.data.id).then(() => router.refresh()),
        },
      });
      router.refresh();
    });
  }

  const niveles = respuesta.tipo === "ok" ? respuesta.data.niveles : {};

  return (
    <>
      <SheetHeader className="border-b border-border">
        <SheetTitle>Nuevo hueco del grupo</SheetTitle>
        <SheetDescription>
          {hueco.etiquetaSemana}
          {respuesta.tipo === "ok"
            ? ` · ${respuesta.data.semana.fase} · ${
                respuesta.data.semana.deload
                  ? "semana de descarga"
                  : `semana ${respuesta.data.semana.weekInBlock} de ${respuesta.data.semana.loadWeeksInBlock} de carga`
              }`
            : null}
        </SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="rounded-md bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground">
          El hueco guarda la ESCALERA y el PELDAÑO del entreno que pongas. Cada atleta recibirá el mismo peldaño de esa
          escalera a su nivel. Las sugerencias usan el nivel de referencia del grupo (la mediana de sus atletas).
        </p>

        <section aria-labelledby="sug-grupo" className="flex flex-col gap-3">
          <h3 id="sug-grupo" className="text-sm font-semibold">
            De tu biblioteca, para este hueco
          </h3>
          {respuesta.tipo === "cargando" ? (
            <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Buscando en tu biblioteca…
            </div>
          ) : respuesta.tipo === "error" ? (
            <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
              {respuesta.error} El buscador de abajo sigue funcionando.
            </p>
          ) : (
            respuesta.data.porDisciplina
              .filter((d) => d.disciplina !== "fuerza")
              .map((d) => (
                <div key={d.disciplina} className="flex flex-col gap-1.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {NOMBRE[d.disciplina]}
                    {niveles[d.disciplina] ? ` · referencia N${niveles[d.disciplina]}` : ""}
                  </h4>
                  {d.sugerencias.length === 0 && d.nota ? <p className="text-xs text-muted-foreground">{d.nota}</p> : null}
                  {d.sugerencias.map((s) => {
                    const copiado = s.copiarDe ? respuesta.data.copiables[s.copiarDe] : null;
                    const workoutId = s.workoutId ?? copiado?.workoutId ?? null;
                    return (
                      <div key={s.clave} className="flex items-start gap-2 rounded-md border border-border p-2">
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-1">
                            {isDisciplineCode(s.disciplina) ? <DisciplineBadge code={s.disciplina} size="sm" showLabel={false} /> : null}
                            {s.zona && isZoneCode(s.zona) ? <ZoneBadge code={s.zona} size="sm" /> : null}
                            {s.nivel != null ? <LevelBadge n={s.nivel} size="sm" /> : null}
                          </div>
                          <p className="text-sm leading-snug">{s.descripcion || "Entreno"}</p>
                          <p className="text-xs text-muted-foreground">{s.porque}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={pendiente || (workoutId == null && !copiado?.titulo)}
                          onClick={() =>
                            poner(
                              workoutId != null
                                ? { workoutId }
                                : { titulo: copiado?.titulo ?? null, disciplina: copiado?.disciplina as "gimnasio" },
                            )
                          }
                        >
                          <Plus aria-hidden="true" />
                          Poner
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ))
          )}
        </section>

        <Buscador niveles={niveles} pendiente={pendiente} onPoner={(workoutId) => poner({ workoutId })} />
        <TextoLibre pendiente={pendiente} onPoner={(titulo, disciplina) => poner({ titulo, disciplina })} />
      </div>
    </>
  );
}

function Buscador({
  niveles,
  pendiente,
  onPoner,
}: {
  niveles: Record<string, number>;
  pendiente: boolean;
  onPoner: (workoutId: number) => void;
}) {
  const [disciplina, setDisciplina] = React.useState<"carrera" | "ciclismo" | "natacion">("carrera");
  const [q, setQ] = React.useState("");
  const [resultados, setResultados] = React.useState<SuggestedWorkout[] | null>(null);
  const [cargando, setCargando] = React.useState(false);

  React.useEffect(() => {
    const t = window.setTimeout(async () => {
      setCargando(true);
      try {
        const params = new URLSearchParams({ limit: "15", discipline: disciplina });
        if (niveles[disciplina]) params.set("level", String(niveles[disciplina]));
        if (q.trim()) params.set("q", q.trim());
        const res = await fetch(`/api/library/workouts?${params.toString()}`);
        const data = res.ok ? ((await res.json()) as { workouts?: SuggestedWorkout[] }) : { workouts: [] };
        setResultados(data.workouts ?? []);
      } catch {
        setResultados([]);
      } finally {
        setCargando(false);
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [disciplina, q, niveles]);

  return (
    <section aria-labelledby="buscar-grupo" className="flex flex-col gap-2">
      <h3 id="buscar-grupo" className="text-sm font-semibold">
        Buscar en tu biblioteca
      </h3>
      <div className="flex flex-wrap gap-1.5">
        {DISCIPLINAS.map((d) => (
          <Button
            key={d.code}
            size="sm"
            variant={disciplina === d.code ? "default" : "outline"}
            onClick={() => setDisciplina(d.code)}
            aria-pressed={disciplina === d.code}
          >
            {d.label}
          </Button>
        ))}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Series, umbral, 400…" className="pl-8" aria-label="Buscar entreno" />
      </div>
      {cargando && resultados == null ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
      <ul className="flex flex-col gap-1.5">
        {(resultados ?? []).map((w) => (
          <li key={w.id} className={cn("flex items-start gap-2 rounded-md border border-border p-2", cargando && "opacity-60")}>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex items-center gap-1">
                {isZoneCode(w.zone_code) ? <ZoneBadge code={w.zone_code} size="sm" /> : null}
                <LevelBadge n={w.level_n} size="sm" />
                <span className="text-xs text-muted-foreground">peldaño {w.variation_index}</span>
              </div>
              <p className="text-sm leading-snug">{w.description}</p>
            </div>
            <Button size="sm" variant="outline" disabled={pendiente} onClick={() => onPoner(w.id)}>
              <Plus aria-hidden="true" />
              Poner
            </Button>
          </li>
        ))}
        {resultados != null && resultados.length === 0 && !cargando ? (
          <li className="text-xs text-muted-foreground">Nada con esa búsqueda.</li>
        ) : null}
      </ul>
    </section>
  );
}

function TextoLibre({
  pendiente,
  onPoner,
}: {
  pendiente: boolean;
  onPoner: (titulo: string, disciplina: "natacion" | "ciclismo" | "carrera" | "gimnasio") => void;
}) {
  const [titulo, setTitulo] = React.useState("");
  const [disciplina, setDisciplina] = React.useState<"natacion" | "ciclismo" | "carrera" | "gimnasio">("gimnasio");
  return (
    <section aria-labelledby="libre-grupo" className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 id="libre-grupo" className="text-sm font-semibold">
        Texto libre (el mismo para todos)
      </h3>
      <div className="flex flex-wrap gap-1.5">
        {(["gimnasio", "carrera", "ciclismo", "natacion"] as const).map((d) => (
          <Button key={d} size="sm" variant={disciplina === d ? "default" : "outline"} onClick={() => setDisciplina(d)} aria-pressed={disciplina === d}>
            {d === "gimnasio" ? "Fuerza" : NOMBRE[d]}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} placeholder="Fuerza A · Test de 3 km en pista…" aria-label="Qué es" />
        <Button size="sm" disabled={pendiente || titulo.trim().length === 0} onClick={() => onPoner(titulo.trim(), disciplina)}>
          Poner
        </Button>
      </div>
    </section>
  );
}
