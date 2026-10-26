"use client";

/**
 * Botón "Publicar semana en intervals.icu" — la lleva al calendario del atleta
 * y de ahí a su reloj. Se llama «Al reloj» y no lleva `title`: en el iPad no
 * hay hover, y lo que haya que decir lo dice el toast del resultado.
 *
 * Es idempotente por diseño (ver `lib/publish/icu-payload.ts`): darle dos veces
 * actualiza, no duplica. Por eso NO pide confirmación — la acción no es
 * destructiva y pedirla solo añadiría un clic a algo que el entrenador va a
 * hacer cada semana.
 */

import * as React from "react";
import { Watch } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { publishWeekToIntervalsIcu } from "@/app/(app)/periodization/publish-icu-actions";
import { usePonerEstadoIcu } from "@/components/publish/estado-icu";

interface PublishWeekButtonProps {
  periodizationId: string;
  microcycleId: string;
  label?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
  /** Su `data-ayuda`, si un paso a paso lo señala (`lib/ayuda/`). */
  ayuda?: string;
}

export function PublishWeekButton({
  periodizationId,
  microcycleId,
  label = "Al reloj",
  variant = "ghost",
  size = "sm",
  className,
  ayuda,
}: PublishWeekButtonProps) {
  const [pending, startTransition] = React.useTransition();
  // El estado de cada sesión que devuelve la publicación, a sus tarjetas.
  const ponerEstado = usePonerEstadoIcu();

  function handleClick() {
    startTransition(async () => {
      const result = await publishWeekToIntervalsIcu(periodizationId, microcycleId);
      if (result.sesiones) ponerEstado?.(result.sesiones);
      // El mensaje de error viene ya redactado desde la acción: el 403 de
      // "el atleta no te ha aceptado como coach" es accionable y el
      // entrenador tiene que verlo tal cual, no como un "algo ha fallado".
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={handleClick}
      disabled={pending}
      data-ayuda={ayuda}
    >
      <Watch aria-hidden="true" />
      {pending ? "Publicando…" : label}
    </Button>
  );
}
