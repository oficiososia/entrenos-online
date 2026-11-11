"use client";

/**
 * mensaje-del-grupo.tsx — una línea del chat del grupo en la app del
 * entrenador: el mensaje (con su autor, su cita, su foto y «leído por N de M»
 * en los suyos) o la pastilla de un aviso del sistema. La moderación va en el
 * menú «⋯» (y con el botón derecho): responder, fijar, borrar y, sobre el
 * autor, silenciar. El menú está SIEMPRE a mano en táctil: en iPad no hay
 * hover (`pointer-coarse`).
 *
 * Presentacional: las acciones las hace `chat-del-grupo.tsx`.
 */

import * as React from "react";
import { AlertTriangle, Bell, CalendarClock, CalendarX, Eye, Medal, MoreHorizontal, PauseCircle, Pin, Reply, Trash2, UserRound } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ClaveSistema, MensajeDelChat } from "@/lib/grupo-chat/contrato";
import { cn } from "@/lib/utils";

export type Silencio = "1h" | "24h" | "7d" | "siempre";

const ICONO: Record<ClaveSistema, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  recordatorio: Bell,
  cita_nueva: CalendarClock,
  cita_cambiada: CalendarClock,
  cita_cancelada: CalendarX,
  tiempo_adverso: AlertTriangle,
  logro_insignia: Medal,
  logro_meta: Medal,
  silencio: PauseCircle,
};

const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });

export function PastillaDelSistema({ m }: { m: MensajeDelChat }) {
  const clave = m.sistemaClave ?? "recordatorio";
  const Icono = ICONO[clave];
  return (
    <li className="flex justify-center px-2" data-clave={clave}>
      <span
        className={cn(
          "inline-flex max-w-[min(92%,640px)] items-start gap-2 rounded-2xl border bg-background px-3 py-1.5 text-[13px] leading-snug text-muted-foreground",
          clave === "cita_cancelada" && "border-destructive/40",
          clave === "tiempo_adverso" && "border-amber-500/50",
          (clave === "logro_insignia" || clave === "logro_meta") && "border-laton",
          !["cita_cancelada", "tiempo_adverso", "logro_insignia", "logro_meta"].includes(clave) && "border-border",
        )}
      >
        <Icono
          aria-hidden
          className={cn(
            "mt-0.5 size-4 shrink-0",
            clave === "cita_cancelada" && "text-destructive",
            clave === "tiempo_adverso" && "text-amber-700 dark:text-amber-400",
            (clave === "logro_insignia" || clave === "logro_meta") && "text-laton",
          )}
        />
        <span className="text-foreground/90">{m.cuerpo}</span>
        <time className="shrink-0 pt-px text-xs tabular-nums" dateTime={m.creadoEn}>
          {hora(m.creadoEn)}
        </time>
      </span>
    </li>
  );
}

export interface AccionesDelMensaje {
  responder: (m: MensajeDelChat) => void;
  fijar: (m: MensajeDelChat, fijado: boolean) => void;
  borrar: (m: MensajeDelChat) => void;
  silenciar: (athleteId: string, nombre: string, hasta: Silencio | "quitar") => void;
}

interface PropsDelMensaje {
  m: MensajeDelChat;
  foto: string | null;
  leidoPor: { leidos: number; total: number } | null;
  acciones: AccionesDelMensaje;
}

export function MensajeDelGrupo(props: PropsDelMensaje) {
  return props.m.tipo === "sistema" ? <PastillaDelSistema m={props.m} /> : <MensajeDeTexto {...props} />;
}

function MensajeDeTexto({ m, foto, leidoPor, acciones }: PropsDelMensaje) {
  const borrado = m.borradoEn !== null;
  const autor = m.esMio ? "Tú" : (m.autorNombre ?? "Miembro");
  const [menuAbierto, setMenuAbierto] = React.useState(false);

  return (
    <li
      className={cn("group/msj relative flex max-w-[85%] flex-col gap-0.5", m.esMio ? "items-end self-end" : "items-start self-start")}
      onContextMenu={(e) => {
        if (borrado) return;
        e.preventDefault();
        setMenuAbierto(true);
      }}
    >
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className={cn("font-medium", m.autorEsEntrenador ? "text-foreground" : "text-foreground/80")}>{autor}</span>
        {m.autorEsEntrenador && !m.esMio ? <span className="rounded bg-muted px-1 text-[11px]">Entrenador</span> : null}
        <time dateTime={m.creadoEn} className="tabular-nums">
          {hora(m.creadoEn)}
        </time>
        {m.fijadoEn && !borrado ? (
          <span className="flex items-center gap-0.5 text-laton-ink">
            <Pin aria-hidden="true" className="size-3" />
            Fijado
          </span>
        ) : null}
      </span>

      <div className="flex items-start gap-1">
        <div
          className={cn(
            "min-w-0 rounded-[10px] px-3 py-2",
            borrado
              ? "border border-dashed border-border text-muted-foreground"
              : m.esMio
                ? "bg-primary/10 text-foreground"
                : "border border-border bg-muted/40 text-foreground",
          )}
        >
          {borrado ? (
            <p className="text-sm italic">{m.borradoPorEntrenador ? "Mensaje borrado por el entrenador" : "Mensaje borrado"}</p>
          ) : (
            <>
              {m.respuestaA ? (
                <div className="mb-1.5 flex flex-col gap-0.5 border-l-2 border-laton pl-2">
                  <span className="truncate text-xs font-medium text-foreground">{m.respuestaAutor ?? "Mensaje"}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">{m.respuestaExtracto || "Mensaje borrado"}</span>
                </div>
              ) : null}
              {m.adjuntoPath ? (
                foto ? (
                  <a href={foto} target="_blank" rel="noreferrer" className="mb-1.5 block">
                    {/* URL firmada de Storage, de vida corta: next/image no la optimizaría. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={foto} alt="Foto" className="max-h-72 max-w-full rounded-md object-cover" loading="lazy" />
                  </a>
                ) : (
                  <p className="mb-1 text-xs text-muted-foreground">Foto no disponible</p>
                )
              ) : m.fotoCaducada ? (
                <p className="mb-1 text-xs text-muted-foreground">Foto caducada</p>
              ) : null}
              {m.cuerpo !== "" ? <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.cuerpo}</p> : null}
            </>
          )}
        </div>

        {!borrado ? (
          <DropdownMenu open={menuAbierto} onOpenChange={setMenuAbierto}>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label={`Acciones del mensaje de ${autor}`}
                  className="touch-target flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover/msj:opacity-100 aria-expanded:opacity-100 pointer-coarse:size-11 pointer-coarse:opacity-100"
                />
              }
            >
              <MoreHorizontal aria-hidden="true" className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align={m.esMio ? "end" : "start"} className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => acciones.responder(m)}>
                  <Reply aria-hidden="true" />
                  Responder
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => acciones.fijar(m, m.fijadoEn === null)}>
                  <Pin aria-hidden="true" />
                  {m.fijadoEn ? "Soltar el anuncio" : "Fijar arriba"}
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => acciones.borrar(m)}>
                  <Trash2 aria-hidden="true" />
                  Borrar mensaje
                </DropdownMenuItem>
              </DropdownMenuGroup>
              {m.autorAthleteId && !m.esMio ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>{autor}</DropdownMenuLabel>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <PauseCircle aria-hidden="true" />
                        Silenciar…
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {(
                          [
                            ["1h", "1 hora"],
                            ["24h", "24 horas"],
                            ["7d", "7 días"],
                            ["siempre", "Hasta que lo quite"],
                            ["quitar", "Quitar el silencio"],
                          ] as const
                        ).map(([v, t]) => (
                          <DropdownMenuItem key={v} onClick={() => acciones.silenciar(m.autorAthleteId!, autor, v)}>
                            {t}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem render={<a href={`/athletes/${m.autorAthleteId}`} />}>
                      <UserRound aria-hidden="true" />
                      Ver ficha
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      {m.esMio && leidoPor && leidoPor.total > 0 && !borrado ? (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Eye aria-hidden="true" className="size-3" />
          Leído por <span className="tabular-nums">{leidoPor.leidos} de {leidoPor.total}</span>
        </span>
      ) : null}
    </li>
  );
}
