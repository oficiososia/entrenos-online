"use client";

/**
 * estado-del-reloj.tsx — EL RELOJ EN LA CABECERA de la Temporada del atleta
 * (fase 9, decisión 20): «En el reloj hasta el 3 ene» · «Semanas por
 * delante» (1–8, `periodizations.horizonte_semanas`) · «Enviar ahora» cuando
 * falta algo del horizonte.
 *
 * El estado se pide al montar (`leerElReloj`, que lee intervals.icu): no
 * frena la pantalla. Lo automático lo manda el cron cada mañana; «Al reloj»
 * de la semana sigue siendo el botón para mandar UNA semana ya.
 *
 * Lo monta la cabecera de `app/(app)/temporada/atleta/[id]/page.tsx`.
 */

import * as React from "react";
import { Loader2, Watch } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  enviarElRelojAhora,
  guardarSemanasDelReloj,
  leerElReloj,
  type EstadoDelRelojResult,
} from "@/app/(app)/temporada/reloj-actions";
import { SEMANAS_MAX, SEMANAS_MIN } from "@/lib/temporada/reloj";
import { Selector } from "@/components/ui/selector";

const OPCIONES = Array.from({ length: SEMANAS_MAX - SEMANAS_MIN + 1 }, (_, i) => SEMANAS_MIN + i);

export function EstadoDelReloj({ periodizationId }: { periodizationId: string }) {
  const [estado, setEstado] = React.useState<EstadoDelRelojResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  React.useEffect(() => {
    let vivo = true;
    leerElReloj(periodizationId)
      .then((r) => vivo && setEstado(r))
      .catch(() => vivo && setEstado({ ok: false, message: "No se pudo leer el reloj." }));
    return () => {
      vivo = false;
    };
  }, [periodizationId]);

  function enviar() {
    startTransition(async () => {
      const r = await enviarElRelojAhora(periodizationId);
      setEstado(r);
      if (!r.ok) toast.error(r.message);
      else toast.success(r.enviadas === 1 ? "1 sesión enviada al reloj." : `${r.enviadas} sesiones enviadas al reloj.`);
    });
  }

  function cambiarSemanas(n: number) {
    startTransition(async () => {
      const g = await guardarSemanasDelReloj(periodizationId, n);
      if (!g.ok) {
        toast.error(g.message);
        return;
      }
      setEstado(await leerElReloj(periodizationId));
    });
  }

  // Mientras lee: «Reloj» y el icono girando, corto y entero. «Mirando el
  // reloj…» con sus puntos parecía un texto cortado (pulido 3, 21-dic-2026).
  const frase = !estado ? "Reloj" : estado.ok ? estado.frase : estado.message;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="estado-del-reloj">
      <span
        role="status"
        aria-busy={!estado}
        className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm text-pretty text-muted-foreground"
      >
        {estado ? (
          <Watch className="size-4 shrink-0" aria-hidden="true" />
        ) : (
          <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
        )}
        {frase}
        {estado ? null : <span className="sr-only">: leyendo</span>}
      </span>
      {estado?.ok && estado.ajustable ? (
        <label className="inline-flex min-h-11 items-center gap-1.5 text-sm">
          Semanas por delante
          <Selector

            value={estado.semanas}
            disabled={pending}
            onChange={(e) => cambiarSemanas(Number(e.target.value))}
          >
            {OPCIONES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Selector>
        </label>
      ) : null}
      {estado?.ok && estado.conectado && estado.porEnviar > 0 ? (
        <Button type="button" variant="outline" className="min-h-11" onClick={enviar} disabled={pending}>
          {pending ? "Enviando…" : `Enviar ahora (${estado.porEnviar})`}
        </Button>
      ) : null}
    </div>
  );
}
