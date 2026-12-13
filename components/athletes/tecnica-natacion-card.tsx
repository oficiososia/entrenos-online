"use client";

/**
 * tecnica-natacion-card.tsx — Los problemas de técnica de natación de un
 * ATLETA (su ficha) o lo que se trabaja en técnica en un GRUPO (pestaña
 * Grupo): chips con las carencias del repertorio de Swim Pro
 * (`SWIM_CARENCIAS`, lib/ai/swim/technique-drills.ts) y una nota libre. Se
 * guarda al momento (cada chip al tocarlo, la nota al salir de
 * ella). El modelo, en `lib/athletes/tecnica-natacion.ts`.
 *
 * Y LA PISCINA (17-oct, «hay que tener en cuenta para qué piscina se
 * planifica, de 25 o 50»): dos chips, 25 y 50, que se guardan al tocarlos
 * (tocar el marcado lo quita: sin piscina, 25). Modelo en
 * `lib/athletes/piscina-natacion.ts`; la usan «Pide un entreno» y Swim Pro.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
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
  /**
   * Solo en la ficha de un ATLETA de un grupo: la técnica que rige hoy en su
   * grupo. Sin carencias suyas recibe esas (`carenciasParaElAtleta`,
   * lib/grupos/tecnica-por-atleta.ts), así que se enseñan, en suave y con
   * «Del grupo». El primer toque parte de ellas: lo que se ve es lo que queda.
   */
  delGrupo?: { nombre: string; carencias: readonly SwimCarenciaCode[] } | null;
  /** Nombre del grupo cuya técnica NO se pudo leer: se dice, no se pinta como «sin carencias del grupo». */
  errorDelGrupo?: string | null;
}

const CHIP =
  "inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium transition-colors outline-none foco";
const CHIP_ACTIVO = "border-foreground/30 bg-foreground text-background";
const CHIP_INACTIVO = "border-border bg-background text-muted-foreground hover:text-foreground";
/** Heredada del grupo: se ve marcada, pero en suave (no es suya). */
const CHIP_DEL_GRUPO = "border-dashed border-foreground/40 bg-foreground/10 text-foreground";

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
  delGrupo = null,
  errorDelGrupo = null,
}: TecnicaNatacionCardProps) {
  const [carencias, setCarencias] = React.useState<SwimCarenciaCode[]>(inicial?.carencias ?? []);
  const [nota, setNota] = React.useState(inicial?.nota ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [guardando, setGuardando] = React.useState(false);
  const idNota = `tecnica-nota-${destino.tipo}-${destino.id}`;
  const bloqueado = pendiente || errorDeLectura;

  // Se guarda al momento (19-oct, «cada toque se guarda al momento»): cada chip
  // al tocarlo, la nota al salir de ella y, si se deja la tarjeta con la nota
  // a medias (otro chip de mesociclo), al desmontarla. Las escrituras van de
  // una en una y siempre con lo último; lo que falla se queda sin guardar.
  const ultimo = React.useRef({ carencias, nota });
  const guardado = React.useRef(JSON.stringify({ carencias, nota }));
  const enVuelo = React.useRef(false);
  const fallo = React.useRef(false);
  const vivo = React.useRef(true);
  const props = React.useRef({ destino, alGuardar, onGuardada, bloqueado });
  // Se refresca tras pintar (no durante el render): las lecturas son siempre
  // de eventos y efectos, que ven ya lo último.
  React.useLayoutEffect(() => {
    props.current = { destino, alGuardar, onGuardada, bloqueado };
  });

  const guardar = React.useCallback(async () => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    try {
      while (!props.current.bloqueado && JSON.stringify(ultimo.current) !== guardado.current) {
        const entrada = ultimo.current;
        const { destino: d, alGuardar: otro } = props.current;
        if (vivo.current) setGuardando(true);
        const r = otro
          ? await otro(entrada)
          : d.tipo === "atleta"
            ? await guardarTecnicaDelAtletaAction(d.id, entrada)
            : await guardarTecnicaDelGrupoAction(d.id, entrada);
        if (!r.ok) {
          fallo.current = true;
          if (vivo.current) setError(r.error);
          toast.error(r.error);
          return;
        }
        fallo.current = false;
        guardado.current = JSON.stringify(entrada);
        if (vivo.current) setError(null);
        props.current.onGuardada?.(r.tecnica);
        toast.success("Técnica guardada");
      }
    } finally {
      enVuelo.current = false;
      if (vivo.current) setGuardando(false);
    }
  }, []);

  React.useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      if (!fallo.current) void guardar();
    };
  }, [guardar]);

  // Sin carencias suyas rigen las del grupo: se ven y el toque parte de ellas.
  const heredada = carencias.length === 0 && delGrupo != null && delGrupo.carencias.length > 0;
  const vistas: readonly SwimCarenciaCode[] = heredada ? delGrupo.carencias : carencias;

  function alternar(c: SwimCarenciaCode) {
    const nuevas = vistas.includes(c) ? vistas.filter((x) => x !== c) : SWIM_CARENCIA_CODES.filter((x) => x === c || vistas.includes(x));
    setCarencias(nuevas);
    ultimo.current = { carencias: nuevas, nota };
    fallo.current = false;
    void guardar();
  }

  function cambiarNota(v: string) {
    setNota(v);
    ultimo.current = { carencias, nota: v };
    fallo.current = false;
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
      {errorDelGrupo ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudo leer la técnica del grupo {errorDelGrupo}.
        </p>
      ) : null}
      {heredada ? (
        <Badge variant="outline" className="self-start">
          Del grupo {delGrupo.nombre}
        </Badge>
      ) : null}
      <div role="group" aria-label="Carencias de técnica" className="flex flex-wrap gap-1.5">
        {SWIM_CARENCIA_CODES.map((c) => {
          const activa = vistas.includes(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={activa}
              disabled={bloqueado}
              onClick={() => alternar(c)}
              className={cn(
                CHIP,
                activa ? (heredada ? CHIP_DEL_GRUPO : CHIP_ACTIVO) : CHIP_INACTIVO,
                bloqueado && "cursor-not-allowed opacity-50",
              )}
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
          onChange={(e) => cambiarNota(e.target.value)}
          onBlur={() => void guardar()}
          disabled={bloqueado}
          className="min-h-16 resize-y text-sm"
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {guardando ? (
        <p role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Guardando
        </p>
      ) : null}
    </div>
  );
}
