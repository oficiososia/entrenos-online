"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Botón "Reintentar" para los estados de error del chat. Usa
 * `router.refresh()`, que re-ejecuta los Server Components de la ruta actual
 * (y por tanto la consulta a Supabase que falló) sin recargar toda la página.
 * Es la forma idiomática de reintentar una lectura fallida en el App Router.
 */
export function ChatRetryButton({ label = "Reintentar" }: { label?: string }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  return (
    <Button
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
    >
      <RotateCw className={pending ? "animate-spin" : undefined} aria-hidden />
      {label}
    </Button>
  );
}
