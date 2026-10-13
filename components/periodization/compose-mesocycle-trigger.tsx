"use client";

/**
 * compose-mesocycle-trigger.tsx — «componer un bloque entero» desde el editor
 * de mesociclos, sin pasar por el chat.
 *
 * QUÉ COMPONE: la rejilla ENTERA de un bloque nuevo — la ondulación de carga
 * semana a semana (CARGA/IMPACTO/REC/AJUSTE con su factor de volumen) MÁS el
 * reparto por zona de cada semana — a partir de un brief: cuántas semanas, qué
 * carácter y para qué distancia. La cuenta es `composeMesocycle`
 * (lib/periodization/compose-mesocycle.ts), determinista y ya existente.
 *
 * POR QUÉ AQUÍ Y NO EN EL CHAT: el motor llevaba meses construido, pero su
 * única puerta era pedírselo al copiloto — y encima la card del chat solo podía
 * ofrecer «Aceptar» si el modelo se acordaba de arrastrar el id del plan, el
 * código de fase y el lunes de arranque desde el contexto. Desde aquí los tres
 * se saben con certeza, así que el botón siempre puede materializar.
 *
 * QUÉ HACE EXACTAMENTE, dicho sin adornos: AÑADE un bloque nuevo AL FINAL del
 * plan. No reescribe el bloque que estás mirando — de ese solo toma la fase y
 * el modo como punto de partida. La pantalla lo dice con esas palabras: un
 * botón que dijera «componer este bloque» estaría mintiendo.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { LayoutGrid } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ComposeMesocycleProposalCard } from "@/components/periodization/compose-mesocycle-proposal-card";
import {
  composeMesocycle,
  compositionToProposal,
  zoneRowsToRecord,
  type BlockMode,
} from "@/lib/periodization/compose-mesocycle";

/* -------------------------------------------------------------------------- */
/* Vocabulario                                                                 */
/* -------------------------------------------------------------------------- */

const MODOS: Array<{ valor: BlockMode; etiqueta: string; ayuda: string }> = [
  {
    valor: "base",
    etiqueta: "Base",
    ayuda: "Más volumen aeróbico. Acumulación larga, 4 semanas y descarga.",
  },
  {
    valor: "calidad",
    etiqueta: "Calidad",
    ayuda: "La calidad propia de la distancia. Bloque de 3 semanas y descarga.",
  },
  {
    valor: "descarga",
    etiqueta: "Descarga",
    ayuda: "Recuperación de verdad: todas las semanas suaves y con menos volumen.",
  },
  {
    valor: "afinamiento",
    etiqueta: "Afinamiento",
    ayuda: "Taper: recorta el volumen hacia la competición y mantiene la calidad.",
  },
];

const BANDAS: Array<{ valor: "all" | "long" | "short"; etiqueta: string; ayuda: string }> = [
  { valor: "all", etiqueta: "Genérica", ayuda: "Sin especificidad de distancia." },
  {
    valor: "long",
    etiqueta: "Larga (IM, 70.3, maratón)",
    ayuda: "La calidad se juega en Z3-Z4: ritmo y umbral.",
  },
  {
    valor: "short",
    etiqueta: "Corta (sprint, olímpico)",
    ayuda: "La calidad se juega en Z5 y por encima: VO₂.",
  },
];

const TIPO_ETIQUETA: Record<string, string> = {
  CARGA: "Carga",
  IMPACTO: "Impacto",
  REC: "Recuperación",
  RECU: "Recuperación profunda",
  AJUSTE: "Ajuste",
};

/* -------------------------------------------------------------------------- */
/* Fechas                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Lunes ISO en el que arrancaría el bloque nuevo: el lunes siguiente al final
 * del plan. El materializador deriva de aquí los lunes de cada semana
 * (`startDate + i*7`), así que tiene que ser lunes de verdad.
 */
export function lunesDespuesDe(ultimaFecha: string | null): string {
  const base = ultimaFecha ? new Date(`${ultimaFecha}T00:00:00Z`) : new Date();
  if (Number.isNaN(base.getTime())) return proximoLunes(new Date());
  // El día siguiente al último día del plan, y de ahí al lunes >= esa fecha.
  base.setUTCDate(base.getUTCDate() + 1);
  return proximoLunes(base);
}

function proximoLunes(d: Date): string {
  const copia = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  // getUTCDay(): 0=domingo … 1=lunes. Cuántos días faltan hasta el próximo lunes.
  const faltan = (8 - copia.getUTCDay()) % 7;
  copia.setUTCDate(copia.getUTCDate() + faltan);
  return copia.toISOString().slice(0, 10);
}

function formatearFechaCorta(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

export interface ComposeMesocycleTriggerProps {
  periodizationId: string;
  /** Código real de fase del bloque de referencia (training_phases.code). */
  phaseCode: string | null | undefined;
  /** Nombre legible de esa fase, para decirle al coach qué va a heredar. */
  phaseName: string;
  /** Modo del bloque de referencia, si el coach ya lo fijó. */
  modoDeReferencia: BlockMode | null;
  /** Fecha de fin del plan (la del último bloque). El nuevo arranca después. */
  finDelPlan: string | null;
  /** Se llama tras materializar, para que el padre recargue su lista. */
  onCompuesto?: () => void;
}

export function ComposeMesocycleTrigger({
  periodizationId,
  phaseCode,
  phaseName,
  modoDeReferencia,
  finDelPlan,
  onCompuesto,
}: ComposeMesocycleTriggerProps) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [semanas, setSemanas] = React.useState(4);
  const [modo, setModo] = React.useState<BlockMode>(modoDeReferencia ?? "base");
  const [banda, setBanda] = React.useState<"all" | "long" | "short">("all");

  const arranque = React.useMemo(() => lunesDespuesDe(finDelPlan), [finDelPlan]);

  /**
   * La composición es PURA y determinista: se calcula en el navegador según
   * mueves los controles, sin ir al servidor y sin escribir nada. Lo único que
   * toca la base es «Aceptar», dentro de la card.
   */
  const composicion = React.useMemo(
    () => composeMesocycle({ weeks: semanas, mode: modo, distanceBand: banda }),
    [semanas, modo, banda],
  );

  const propuesta = React.useMemo(() => {
    if (!phaseCode) return null;
    return compositionToProposal(composicion, {
      periodizationId,
      phaseCode,
      startDate: arranque,
      rationale: `Bloque de ${semanas} semanas compuesto desde el editor de mesociclos: carácter ${
        MODOS.find((m) => m.valor === modo)?.etiqueta.toLowerCase() ?? modo
      }, fase ${phaseName.toLowerCase()}.`,
    });
  }, [composicion, phaseCode, periodizationId, arranque, semanas, modo, phaseName]);

  const salida = React.useMemo(
    () => ({
      kind: "compose_mesocycle" as const,
      proposal: propuesta,
      weeks: composicion.weeks,
      objective: "",
      mode: composicion.mode,
      mode_source: "explicit",
      discipline: null,
      distance_band: composicion.distanceBand,
      hours_multiplier: composicion.hoursMultiplier,
      block_zone_targets: zoneRowsToRecord(composicion.blockZoneTargets),
      proposed: composicion.microcycles.map((w) => ({
        week_index: w.weekIndex,
        type: w.type,
        is_deload: w.isDeload,
        load_factor: w.loadFactor,
        relative_volume: w.relativeVolume,
        targets: zoneRowsToRecord(w.zoneTargets),
      })),
      summary: composicion.microcycles
        .map((w) => `S${w.weekIndex} ${TIPO_ETIQUETA[w.type] ?? w.type}`)
        .join(" · "),
      rationale: propuesta?.rationale ?? "",
      caveats: [
        "Las magnitudes (multiplicador de horas del modo, fuerza del sesgo de calidad, rampa de carga) son de ingeniería; la dirección está anclada a la doctrina de especificidad por distancia y a la teoría del taper.",
        "Los % de zona parten de una plantilla base genérica; al materializar, la plantilla real de la metodología del atleta sustituye esa base.",
        "El bloque se AÑADE al final del plan: no reemplaza ni toca los que ya existen.",
      ],
    }),
    [composicion, propuesta],
  );

  const cerrar = (v: boolean) => {
    setAbierto(v);
    if (!v) {
      router.refresh();
      onCompuesto?.();
    }
  };

  // Sin código de fase no se puede materializar nada. En vez de un botón que
  // solo falla al pulsarlo, se dice con una frase.
  if (!phaseCode) {
    return (
      <p className="text-xs text-muted-foreground">
        Para componer un bloque nuevo hace falta saber la fase de este: este bloque no
        tiene una fase reconocida.
      </p>
    );
  }

  return (
    <Dialog open={abierto} onOpenChange={cerrar}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs">
            <LayoutGrid className="size-3.5" aria-hidden="true" />
            Componer un bloque nuevo
          </Button>
        }
      />
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 p-0 pointer-coarse:overflow-visible">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-base font-semibold leading-snug">
            Componer un bloque nuevo
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
            Dices cuántas semanas y con qué carácter, y el motor te propone la ondulación
            de carga y el reparto por zona de cada semana. Se{" "}
            <strong className="font-medium text-foreground">añade al final del plan</strong>,
            en fase {phaseName.toLowerCase()}, arrancando el{" "}
            {formatearFechaCorta(arranque)}. Los bloques que ya tienes no se tocan.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="comp-semanas" className="text-xs font-semibold">
                Cuántas semanas
              </Label>
              <input
                id="comp-semanas"
                type="number"
                min={1}
                max={12}
                value={semanas}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setSemanas(Number.isFinite(n) ? Math.max(1, Math.min(12, Math.round(n))) : 4);
                }}
                className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="comp-modo" className="text-xs font-semibold">
                Qué carácter
              </Label>
              <Select value={modo} onValueChange={(v) => setModo(v as BlockMode)}>
                <SelectTrigger id="comp-modo" size="sm" className="w-full">
                  <SelectValue>{MODOS.find((m) => m.valor === modo)?.etiqueta}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {MODOS.map((m) => (
                    <SelectItem key={m.valor} value={m.valor}>
                      {m.etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="comp-banda" className="text-xs font-semibold">
                Para qué distancia
              </Label>
              <Select value={banda} onValueChange={(v) => setBanda(v as "all")}>
                <SelectTrigger id="comp-banda" size="sm" className="w-full">
                  <SelectValue>{BANDAS.find((b) => b.valor === banda)?.etiqueta}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {BANDAS.map((b) => (
                    <SelectItem key={b.valor} value={b.valor}>
                      {b.etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            {MODOS.find((m) => m.valor === modo)?.ayuda}{" "}
            {BANDAS.find((b) => b.valor === banda)?.ayuda}
          </p>

          <ComposeMesocycleProposalCard output={salida} />

          <p className="text-xs text-muted-foreground">
            Nada se ha escrito todavía. Si lo aceptas se crea el bloque con sus{" "}
            {semanas === 1 ? "1 semana" : `${semanas} semanas`}; para deshacerlo tendrías
            que borrar el bloque desde el menú del calendario.
          </p>
        </div>

        <DialogFooter className="border-t px-6 py-3">
          <DialogClose render={<Button variant="ghost" size="sm" />}>Cerrar</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
