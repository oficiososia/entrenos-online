"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * inbox-summary-error-banner.tsx — aviso cuando el RESUMEN de la bandeja
 * (`fetchInboxSummary`, lib/messages/queries.ts — quién ha hablado, cuándo y
 * cuánto queda sin leer) falló por un motivo REAL (57014, conexión…), no por
 * "el RPC/la tabla aún no está desplegada" (deploy-gated esperado, sigue sin
 * avisar).
 *
 * El ROSTER de `/mensajes` viene de una lectura APARTE
 * (`fetchCoachAthleteOptions`) y sigue pintándose: lo que puede faltar es
 * quién te ha escrito y cuánto queda sin leer, no la lista de atletas. Sin
 * este aviso, el coach abre la bandeja tras un timeout transitorio y no ve
 * ninguna conversación — indistinguible de "nadie te ha escrito todavía".
 * Ver audit/errores-tragados-como-vacio (engram, proyecto entrenos-online).
 */
export function InboxSummaryErrorBanner() {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  return (
    <div className="mb-3 w-full rounded-xl border border-red-300/60 bg-red-50 p-3 dark:border-red-700/50 dark:bg-red-950/30">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-red-800 dark:text-red-300">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        No se pudo leer quién te ha escrito
      </div>
      <p className="text-[13px] leading-snug text-red-800/90 dark:text-red-200/90">
        Ha fallado la lectura del resumen de conversaciones (suele ser un
        timeout transitorio). <strong>No significa que nadie te haya
        escrito</strong> — no se pudo confirmar. Abre un atleta de la lista
        para ver su conversación directamente, o reintenta.
      </p>
      <div className="mt-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => startTransition(() => router.refresh())}
          disabled={isPending}
        >
          {isPending ? "Reintentando…" : "Reintentar"}
        </Button>
      </div>
    </div>
  );
}
