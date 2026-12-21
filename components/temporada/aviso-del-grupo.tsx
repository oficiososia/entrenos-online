"use client";

/**
 * aviso-del-grupo.tsx — EL AVISO de la Temporada del atleta cuando el plan de
 * su grupo le cambió sesiones solo (fase 4, decisión 6): «El grupo cambió 3
 * sesiones el 20-dic», con «Ver» (qué entra, cambia o sale, por fecha) y
 * «Entendido» (lo marca visto: `entendidoAvisoDelGrupoAction`). Un aviso por
 * día. Lo puro en `lib/temporada/aviso-del-grupo.ts`; lo lee
 * `lib/temporada/aviso-del-grupo-queries.ts`. Lo monta la página de la
 * Temporada del atleta.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { formatShortDate } from "@/lib/periodization/utils";
import { ETIQUETA_DEL_CAMBIO, type AvisoDelGrupo } from "@/lib/temporada/aviso-del-grupo";
import { entendidoAvisoDelGrupoAction } from "@/app/(app)/temporada/aviso-del-grupo-actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface AvisoDelGrupoProps {
  athleteId: string;
  avisos: readonly AvisoDelGrupo[];
}

export function AvisosDelGrupo({ athleteId, avisos }: AvisoDelGrupoProps) {
  const [vistos, setVistos] = React.useState<ReadonlySet<string>>(new Set());
  const quedan = avisos.filter((a) => !vistos.has(a.dia));
  if (quedan.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {quedan.map((a) => (
        <UnAviso key={a.dia} athleteId={athleteId} aviso={a} alVerlo={() => setVistos((s) => new Set([...s, a.dia]))} />
      ))}
    </div>
  );
}

function UnAviso({ athleteId, aviso, alVerlo }: { athleteId: string; aviso: AvisoDelGrupo; alVerlo: () => void }) {
  const [abierto, setAbierto] = React.useState(false);
  const [pendiente, empezar] = React.useTransition();
  const idLista = React.useId();

  const entendido = () =>
    empezar(async () => {
      const r = await entendidoAvisoDelGrupoAction(athleteId, aviso.aplicaciones);
      if (r.ok) alVerlo();
      else toast.error(r.error);
    });

  return (
    <section role="status" aria-label="Cambios del grupo" className="relative flex flex-col gap-2 overflow-hidden rounded-[18px] bg-card py-3 pr-3 pl-4 shadow-tarjeta before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-[var(--tono-info)]">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium">{aviso.frase}</p>
        {aviso.cambios.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            aria-expanded={abierto}
            aria-controls={idLista}
            onClick={() => setAbierto((v) => !v)}
          >
            {abierto ? "Ocultar" : "Ver"}
          </Button>
        ) : null}
        <Button type="button" className="min-h-11" disabled={pendiente} onClick={entendido}>
          {pendiente ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Entendido
        </Button>
      </div>
      {abierto ? (
        <ul id={idLista} className="flex flex-col divide-y divide-border text-sm">
          {aviso.cambios.map((c) => (
            <li key={`${c.huecoId}:${c.fecha}`} className="flex min-w-0 items-center gap-3 py-1.5">
              <span
                className={cn(
                  "w-14 shrink-0 text-xs font-semibold",
                  c.tipo === "entra" && "text-emerald-700 dark:text-emerald-300",
                  c.tipo === "cambia" && "text-sky-700 dark:text-sky-300",
                  c.tipo === "sale" && "text-muted-foreground",
                )}
              >
                {ETIQUETA_DEL_CAMBIO[c.tipo]}
              </span>
              <span className="w-14 shrink-0 tabular-nums text-muted-foreground">{formatShortDate(c.fecha)}</span>
              <span className={cn("min-w-0 truncate", c.tipo === "sale" && "line-through text-muted-foreground")}>{c.titulo ?? "Sesión"}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
