"use client";

/**
 * tecnica-natacion-card.tsx — Los problemas de técnica de natación de un
 * ATLETA (su ficha) o lo que se trabaja en técnica en un GRUPO (pestaña
 * Grupo): chips con las carencias del repertorio de Swim Pro
 * (`SWIM_CARENCIAS`, lib/ai/swim/technique-drills.ts) y una nota libre. Se
 * guarda sola. El modelo, en `lib/athletes/tecnica-natacion.ts`.
 *
 * Y LA PISCINA (17-oct, «hay que tener en cuenta para qué piscina se
 * planifica, de 25 o 50»): dos chips, 25 y 50, que se guardan al tocarlos
 * (tocar el marcado lo quita: sin piscina, 25). Modelo en
 * `lib/athletes/piscina-natacion.ts`; la usan «Pide un entreno» y Swim Pro.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { SWIM_CARENCIA_CODES, SWIM_CARENCIAS, type SwimCarenciaCode } from "@/lib/ai/swim/technique-drills";
import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { MIGRACION_PISCINA, PISCINAS, type Piscina } from "@/lib/athletes/piscina-natacion";
import {
  guardarPiscinaDelAtletaAction,
  guardarTecnicaDelAtletaAction,
} from "@/app/(app)/athletes/[id]/tecnica-natacion-actions";
import { guardarPiscinaDelGrupoAction, guardarTecnicaDelGrupoAction } from "@/app/(app)/athletes/grupos-actions";

export interface TecnicaNatacionCardProps {
  destino: { tipo: "atleta" | "grupo"; id: string };
  inicial: TecnicaNatacion | null;
  /** Falta la migración de la columna: se pinta el aviso y no se guarda. */
  pendiente?: boolean;
  /** No se pudo leer lo guardado. */
  errorDeLectura?: boolean;
  /** La piscina guardada (25 | 50 | null); sin esta prop no se pintan sus chips. */
  piscina?: { inicial: Piscina | null; pendiente?: boolean; errorDeLectura?: boolean } | null;
  /**
   * Guardar en otro sitio que la fila del destino: la técnica de un MESOCICLO
   * del plan del grupo (`components/grupos/tecnica-del-grupo-card.tsx`).
   */
  alGuardar?: (entrada: { carencias: string[]; nota: string }) => Promise<{ ok: true; tecnica: TecnicaNatacion | null } | { ok: false; error: string }>;
  /** Avisa de lo guardado (quien la monta lleva la cuenta de lo que rige). */
  onGuardada?: (tecnica: TecnicaNatacion | null) => void;
}

const CHIP =
  "inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CHIP_ACTIVO = "border-foreground/30 bg-foreground text-background";
const CHIP_INACTIVO = "border-border bg-background text-muted-foreground hover:text-foreground";

/** Los dos chips de la piscina: se guarda al tocar; tocar la marcada la quita. */
function ChipsDePiscina({
  destino,
  inicial,
  pendiente = false,
  errorDeLectura = false,
}: { destino: TecnicaNatacionCardProps["destino"] } & NonNullable<TecnicaNatacionCardProps["piscina"]>) {
  const [piscina, setPiscina] = React.useState<Piscina | null>(inicial);
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();
  const bloqueado = isPending || pendiente || errorDeLectura;

  function elegir(p: Piscina) {
    const antes = piscina;
    const nueva = piscina === p ? null : p;
    setPiscina(nueva);
    setError(null);
    startTransition(async () => {
      const r =
        destino.tipo === "atleta"
          ? await guardarPiscinaDelAtletaAction(destino.id, nueva)
          : await guardarPiscinaDelGrupoAction(destino.id, nueva);
      if (!r.ok) {
        setPiscina(antes);
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success(nueva ? `Piscina de ${nueva} m` : "Piscina sin decir (25 m)");
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">Piscina</span>
      {pendiente ? (
        <p role="status" className="text-xs text-amber-700 dark:text-amber-400">
          Falta aplicar la migración <code className="font-mono">{MIGRACION_PISCINA}</code>.
        </p>
      ) : null}
      {errorDeLectura ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudo leer la piscina guardada.
        </p>
      ) : null}
      <div role="group" aria-label="Piscina" className="flex flex-wrap gap-1.5">
        {PISCINAS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={piscina === p}
            aria-label={`Piscina de ${p} m`}
            disabled={bloqueado}
            onClick={() => elegir(p)}
            className={cn(CHIP, piscina === p ? CHIP_ACTIVO : CHIP_INACTIVO, bloqueado && "cursor-not-allowed opacity-50")}
          >
            {p}
          </button>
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

export function TecnicaNatacionCard({
  destino,
  inicial,
  pendiente = false,
  errorDeLectura = false,
  piscina = null,
  alGuardar,
  onGuardada,
}: TecnicaNatacionCardProps) {
  const [carencias, setCarencias] = React.useState<SwimCarenciaCode[]>(inicial?.carencias ?? []);
  const [nota, setNota] = React.useState(inicial?.nota ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();
  const idNota = `tecnica-nota-${destino.tipo}-${destino.id}`;
  const bloqueado = isPending || pendiente || errorDeLectura;

  function alternar(c: SwimCarenciaCode) {
    setCarencias((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : SWIM_CARENCIA_CODES.filter((x) => x === c || cur.includes(x))));
  }

  function guardar() {
    setError(null);
    startTransition(async () => {
      const entrada = { carencias, nota };
      const r = alGuardar
        ? await alGuardar(entrada)
        : destino.tipo === "atleta"
          ? await guardarTecnicaDelAtletaAction(destino.id, entrada)
          : await guardarTecnicaDelGrupoAction(destino.id, entrada);
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      onGuardada?.(r.tecnica);
      toast.success("Técnica guardada");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {piscina ? <ChipsDePiscina destino={destino} {...piscina} /> : null}
      {pendiente ? (
        <p role="status" className="text-xs text-amber-700 dark:text-amber-400">
          Falta aplicar la migración <code className="font-mono">20261017220000_tecnica_natacion</code>.
        </p>
      ) : null}
      {errorDeLectura ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudo leer la técnica guardada.
        </p>
      ) : null}
      <div role="group" aria-label="Carencias de técnica" className="flex flex-wrap gap-1.5">
        {SWIM_CARENCIA_CODES.map((c) => {
          const activa = carencias.includes(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={activa}
              disabled={bloqueado}
              onClick={() => alternar(c)}
              className={cn(CHIP, activa ? CHIP_ACTIVO : CHIP_INACTIVO, bloqueado && "cursor-not-allowed opacity-50")}
            >
              {SWIM_CARENCIAS[c].label}
            </button>
          );
        })}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={idNota} className="text-xs text-muted-foreground">
          Nota
        </label>
        <Textarea
          id={idNota}
          value={nota}
          maxLength={500}
          onChange={(e) => setNota(e.target.value)}
          disabled={bloqueado}
          className="min-h-16 resize-y text-sm"
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div>
        <Button onClick={guardar} disabled={bloqueado} className="min-h-11">
          {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Guardar técnica
        </Button>
      </div>
    </div>
  );
}
