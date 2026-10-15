"use client";

/**
 * panel-hueco-grupo.tsx — el «＋» de un día del PLAN DEL GRUPO: qué poner.
 * El MISMO panel que el «＋» de la semana de un atleta (`panel-del-hueco.tsx`),
 * sin velo (la semana sigue a la vista) y con sus mismas piezas:
 *   · las sugerencias por reglas de su biblioteca, cada una con su entreno
 *     ENTERO antes de ponerla (`SugerenciasDeDisciplina` /
 *     `TarjetaDeSugerencia`); aquí salen del sugeridor del grupo
 *     (lib/grupos/sugeridor-del-grupo.ts), al nivel de referencia del grupo
 *     (la mediana de sus atletas);
 *   · el buscador de su biblioteca (`BuscadorDeBiblioteca`, el mismo);
 *   · texto libre (fuerza, «test en pista»): el mismo para todos.
 * Lo que cambia es qué escribe «Poner»: un HUECO (la escalera y el peldaño
 * del entreno elegido), con «Deshacer»; a cada atleta le llegará el de su
 * nivel al «Aplicar». Lo monta `plan-del-grupo.tsx`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { BuscadorDeBiblioteca } from "@/components/periodization/buscador-de-biblioteca";
import { SugerenciasDeDisciplina } from "@/components/periodization/panel-del-hueco";
import { formatLongDate } from "@/lib/periodization/utils";
import type { SugerenciaParaPantalla } from "@/lib/periodization/sugeridor-de-huecos-datos";
import type { SugerenciasDelGrupo } from "@/lib/grupos/sugeridor-del-grupo";
import {
  ponerHuecoAction,
  quitarHuecoAction,
  sugerenciasParaHuecoDelGrupoAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import type { HuecoAbiertoDelGrupo } from "./semanas-del-grupo";

type DisciplinaDelHueco = "natacion" | "ciclismo" | "carrera" | "gimnasio";
const NOMBRE: Record<DisciplinaDelHueco, string> = { natacion: "Natación", carrera: "Carrera", ciclismo: "Bici", gimnasio: "Fuerza" };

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

  React.useEffect(() => {
    let vivo = true;
    sugerenciasParaHuecoDelGrupoAction({ grupoId, planId, microcycleId: hueco.microcycleId, dia: hueco.dia })
      .then((r) => vivo && setRespuesta(r.ok ? { tipo: "ok", data: r.data } : { tipo: "error", error: r.error }))
      .catch(() => vivo && setRespuesta({ tipo: "error", error: "No he podido calcular las sugerencias." }));
    return () => {
      vivo = false;
    };
  }, [grupoId, planId, hueco.microcycleId, hueco.dia]);

  /** Pone el hueco; `true` si quedó puesto. «Deshacer» lo quita (y llama a `alDeshacer`). */
  async function poner(
    entrada: { workoutId?: number | null; titulo?: string | null; disciplina?: DisciplinaDelHueco | null },
    alDeshacer?: () => void,
  ): Promise<boolean> {
    const r = await ponerHuecoAction({ grupoId, planId, microcycleId: hueco.microcycleId, dia: hueco.dia, ...entrada });
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    // La misma frase que el panel del atleta («Puesto el …»).
    toast.success(`Puesto el ${formatLongDate(hueco.fecha)}.`, {
      description: "Pendiente de aplicar",
      duration: 15_000,
      action: {
        label: "Deshacer",
        onClick: () =>
          void quitarHuecoAction(grupoId, r.data.id).then((d) => {
            if (!d.ok) toast.error(d.error);
            alDeshacer?.();
            router.refresh();
          }),
      },
    });
    router.refresh();
    return true;
  }

  const datos = respuesta.tipo === "ok" ? respuesta.data : null;
  const niveles = React.useMemo(() => datos?.niveles ?? {}, [datos]);

  /** Una sugerencia del grupo como hueco: su entreno, o lo copiado de la semana pasada. */
  function ponerSugerencia(s: SugerenciaParaPantalla, alDeshacer: () => void): Promise<boolean> {
    const copiado = s.copiarDe ? (datos?.copiables[s.copiarDe] ?? null) : null;
    const workoutId = s.workoutId ?? copiado?.workoutId ?? null;
    if (workoutId != null) return poner({ workoutId }, alDeshacer);
    if (copiado?.titulo) {
      return poner({ titulo: copiado.titulo, disciplina: copiado.disciplina as DisciplinaDelHueco }, alDeshacer);
    }
    toast.error("Esa sugerencia no tiene entreno que poner.");
    return Promise.resolve(false);
  }

  return (
    <>
      <SheetHeader className="border-b border-border">
        <SheetTitle>Nueva sesión · {formatLongDate(hueco.fecha)}</SheetTitle>
        <SheetDescription>
          {hueco.etiquetaSemana}
          {datos
            ? ` · ${datos.semana.fase} · ${
                datos.semana.deload
                  ? "semana de descarga"
                  : `semana ${datos.semana.weekInBlock} de ${datos.semana.loadWeeksInBlock} de carga`
              }`
            : null}
        </SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <section aria-labelledby="sug-grupo" className="flex flex-col gap-3">
          <h3 id="sug-grupo" className="text-sm font-semibold text-foreground">
            De tu biblioteca, para este hueco
          </h3>
          {respuesta.tipo === "cargando" ? (
            <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Buscando en tu biblioteca…
            </div>
          ) : respuesta.tipo === "error" ? (
            <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">{respuesta.error}</p>
          ) : (
            respuesta.data.porDisciplina
              .filter((d) => d.disciplina !== "fuerza")
              .map((d) => (
                <SugerenciasDeDisciplina
                  key={d.disciplina}
                  disciplina={d.disciplina}
                  sugerencias={d.sugerencias}
                  nota={d.nota}
                  nivel={niveles[d.disciplina] ?? null}
                  alPoner={ponerSugerencia}
                />
              ))
          )}
        </section>

        <Separator />

        <section aria-labelledby="buscar-grupo" className="flex flex-col gap-2">
          <h3 id="buscar-grupo" className="text-sm font-semibold text-foreground">
            Buscar en tu biblioteca
          </h3>
          <BuscadorDeBiblioteca
            microcycleId={hueco.microcycleId}
            date={hueco.fecha}
            periodizationId={null}
            athleteLevels={niveles}
            alElegir={async (w) => {
              await poner({ workoutId: w.id });
            }}
          />
        </section>

        <Separator />

        <TextoLibre onPoner={(titulo, disciplina) => poner({ titulo, disciplina })} />
      </div>
    </>
  );
}

function TextoLibre({ onPoner }: { onPoner: (titulo: string, disciplina: DisciplinaDelHueco) => Promise<boolean> }) {
  const [titulo, setTitulo] = React.useState("");
  const [disciplina, setDisciplina] = React.useState<DisciplinaDelHueco>("gimnasio");
  const [pendiente, startTransition] = React.useTransition();
  return (
    <section aria-labelledby="libre-grupo" className="flex flex-col gap-2">
      <h3 id="libre-grupo" className="text-sm font-semibold text-foreground">
        Texto libre
      </h3>
      <div className="flex flex-wrap gap-1.5">
        {(["gimnasio", "carrera", "ciclismo", "natacion"] as const).map((d) => (
          <Button
            key={d}
            size="sm"
            className="pointer-coarse:min-h-11"
            variant={disciplina === d ? "default" : "outline"}
            onClick={() => setDisciplina(d)}
            aria-pressed={disciplina === d}
          >
            {NOMBRE[d]}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={200}
          placeholder="Fuerza A · Test de 3 km en pista…"
          aria-label="Qué es"
          className="pointer-coarse:h-11"
        />
        <Button
          size="sm"
          className="pointer-coarse:min-h-11"
          disabled={pendiente || titulo.trim().length === 0}
          onClick={() =>
            startTransition(async () => {
              if (await onPoner(titulo.trim(), disciplina)) setTitulo("");
            })
          }
        >
          {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          Poner
        </Button>
      </div>
    </section>
  );
}
