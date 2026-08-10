import * as React from "react";
import { Bot, BookOpen, CalendarRange, Waves, type LucideIcon } from "lucide-react";

import type { AgentIconKey, AgentIdentity } from "@/lib/ai/agent-identity";
import { cn } from "@/lib/utils";

/**
 * Cara del agente: el ÚNICO sitio donde la identidad se convierte en píxeles.
 *
 * No recibe un `agentId` ni ramifica por él: recibe la identidad ya resuelta
 * (`resolveAgentIdentity`), así un agente nuevo se pinta solo. Sin componente
 * de servidor/cliente marcado a propósito — es puro y lo usan las dos orillas
 * (`/agentes` es servidor, el hilo del chat es cliente).
 *
 * La ÚNICA pieza que sigue siendo de UI es el mapa clave → icono de lucide:
 * el registro guarda una clave (`"olas"`), no un componente, para no meter
 * React en un módulo que también importa el servidor.
 */
export const AGENT_ICONS: Record<AgentIconKey, LucideIcon> = {
  libro: BookOpen,
  olas: Waves,
  calendario: CalendarRange,
};

/** Reserva para los agentes que no declaran icono (uno nuevo, uno retirado). */
export const AGENT_ICON_FALLBACK: LucideIcon = Bot;

/**
 * Icono de un agente. Se resuelve con una EXPRESIÓN, no llamando a una
 * función: `react-hooks/static-components` no puede demostrar que una llamada
 * devuelva siempre el mismo componente y lo trata como "componente creado en
 * el render" (error de lint). Mismo patrón que `discipline-badge.tsx`.
 */
export function pickAgentIcon(identity: AgentIdentity): LucideIcon {
  return identity.icon ? AGENT_ICONS[identity.icon] : AGENT_ICON_FALLBACK;
}

type AvatarSize = "sm" | "md" | "lg";

const SIZE_CLASSES: Record<AvatarSize, { box: string; icon: string; text: string }> = {
  sm: { box: "size-6", icon: "size-3", text: "text-[10px]" },
  md: { box: "size-8", icon: "size-4", text: "text-[11px]" },
  lg: { box: "size-10", icon: "size-5", text: "text-xs" },
};

interface AgentAvatarProps extends React.HTMLAttributes<HTMLSpanElement> {
  identity: AgentIdentity;
  size?: AvatarSize;
  /**
   * Halo de "está trabajando ahora". Es un aro que late; se apaga solo con
   * `prefers-reduced-motion` (ver `motion-reduce:animate-none`).
   */
  pulsing?: boolean;
}

/**
 * Avatar del agente: disco tintado con su color + icono (o iniciales).
 *
 * CONTRASTE: el icono va en `accent.ink` sobre `accent.tint`, que es ese mismo
 * color al 15 %. Es un objeto gráfico → 3:1 (WCAG 1.4.11), medido y anotado en
 * `app/globals.css`. Las iniciales, que SÍ son texto, van en `text-foreground`.
 *
 * El color nunca es la única señal: el icono y el nombre al lado dicen lo mismo.
 */
export function AgentAvatar({
  identity,
  size = "md",
  pulsing = false,
  className,
  ...props
}: AgentAvatarProps) {
  const Icon = identity.icon ? AGENT_ICONS[identity.icon] : AGENT_ICON_FALLBACK;
  const s = SIZE_CLASSES[size];
  const hasIcon = identity.icon !== null;

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full ring-1",
        s.box,
        identity.accent.tint,
        identity.accent.ring,
        className,
      )}
      {...props}
    >
      {hasIcon ? (
        <Icon className={cn(s.icon, identity.accent.ink)} aria-hidden="true" />
      ) : (
        <span className={cn("font-semibold text-foreground", s.text)} aria-hidden="true">
          {identity.initials}
        </span>
      )}
      {pulsing ? (
        <span
          className={cn(
            "absolute inset-0 animate-ping rounded-full opacity-40 motion-reduce:animate-none",
            identity.accent.tint,
          )}
          aria-hidden="true"
        />
      ) : null}
      <span className="sr-only">{identity.name}</span>
    </span>
  );
}

interface AgentNameProps {
  identity: AgentIdentity;
  /** Sufijo tenue tras el nombre (p. ej. "pensando…"). */
  suffix?: React.ReactNode;
  className?: string;
}

/**
 * Nombre del agente para la firma de un mensaje.
 *
 * `text-foreground` a propósito, NO el color del agente: el hue de un agente
 * a 12 px no llega a 4.5:1 en claro (medido: el cyan de natación da 3.68:1
 * sobre blanco). El color lo lleva el avatar, que es un objeto gráfico y con
 * 3:1 cumple. Aquí manda la legibilidad.
 */
export function AgentName({ identity, suffix, className }: AgentNameProps) {
  return (
    <span className={cn("flex min-w-0 items-baseline gap-1.5", className)}>
      <span className="truncate text-xs font-semibold text-foreground">
        {identity.shortName}
      </span>
      {suffix ? (
        <span className="truncate text-[11px] text-muted-foreground">{suffix}</span>
      ) : null}
    </span>
  );
}
