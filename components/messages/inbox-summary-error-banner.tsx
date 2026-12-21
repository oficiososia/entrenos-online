"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { Aviso } from "@/components/ui/aviso";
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
    <Aviso
      tono="error"
      rol="alert"
      className="mb-3"
      titulo="No se pudo leer quién te ha escrito"
      acciones={
        <Button
          size="sm"
          variant="outline"
          className="pointer-coarse:min-h-11"
          onClick={() => startTransition(() => router.refresh())}
          disabled={isPending}
        >
          {isPending ? "Reintentando…" : "Reintentar"}
        </Button>
      }
    >
      Ha fallado la lectura del resumen de conversaciones (suele ser un
      timeout transitorio). <strong>No significa que nadie te haya
      escrito</strong> — no se pudo confirmar. Abre un atleta de la lista
      para ver su conversación directamente, o reintenta.
    </Aviso>
  );
}
