"use client";

/**
 * EL ENCARGO DEL TRATAMIENTO en Ajustes › Cuenta (art. 28 RGPD;
 * `lib/consentimientos/encargo.ts`): el texto entero, la casilla SIN marcar y
 * «Aceptar». Aceptado, la versión y la fecha. Sin él no se lanzan informes de
 * «Preparar carrera» (la base lo exige). La monta `app/(app)/settings/page.tsx`.
 */

import * as React from "react";
import { toast } from "sonner";

import { aceptarEncargoAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { CASILLA_ENCARGO, CLAUSULAS_ENCARGO, TITULO_ENCARGO, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";

const fecha = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
};

export function EncargoCard({ aceptadoAt, noSePudoLeer = false }: { aceptadoAt: string | null; noSePudoLeer?: boolean }) {
  const [marcada, setMarcada] = React.useState(false);
  const [hecho, setHecho] = React.useState<string | null>(aceptadoAt);
  const [pendiente, startTransition] = React.useTransition();

  function aceptar() {
    startTransition(async () => {
      const r = await aceptarEncargoAction(marcada);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setHecho(new Date().toISOString());
      toast.success("Encargo aceptado");
    });
  }

  return (
    <section id="encargo" aria-labelledby="encargo-titulo" className="flex flex-col gap-3">
      <h2 id="encargo-titulo" className="text-base font-semibold text-foreground">
        {TITULO_ENCARGO}
      </h2>
      <div className="max-h-80 overflow-y-auto rounded-md border border-border p-3 text-sm leading-relaxed text-foreground">
        {CLAUSULAS_ENCARGO.map((c) => (
          <p key={c.slice(0, 24)} className="mb-2 last:mb-0">
            {c}
          </p>
        ))}
      </div>
      {hecho ? (
        <p className="text-sm text-foreground">
          Aceptado el {fecha(hecho)} · <span className="tabular-nums text-muted-foreground">{VERSION_ENCARGO}</span>
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {noSePudoLeer ? (
            <p role="alert" className="text-sm text-destructive">
              No se pudo comprobar si ya lo aceptaste.
            </p>
          ) : null}
          <label className="flex min-h-11 items-start gap-3 text-sm text-foreground">
            <input type="checkbox" className="mt-1 size-5 shrink-0" checked={marcada} disabled={pendiente} onChange={(e) => setMarcada(e.target.checked)} />
            <span>{CASILLA_ENCARGO}</span>
          </label>
          <div>
            <Button size="lg" className="min-h-11 px-5" disabled={!marcada || pendiente} onClick={aceptar}>
              {pendiente ? "Guardando…" : "Aceptar"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
