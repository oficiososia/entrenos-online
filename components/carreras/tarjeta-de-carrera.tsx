"use client";

/**
 * tarjeta-de-carrera.tsx — UNA carrera del calendario: cuándo y dónde, su
 * enlace, QUIÉN VA (los grupos apuntados y cada atleta con su prioridad y por
 * qué va: «del grupo» o «apuntado»), quién NO va y por qué (baja, no hereda),
 * y sus días de afinamiento y transición. Todo a la vista y con las acciones
 * a un toque (iPad, sin hover). La monta `calendario-de-carreras.tsx`.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, MoreHorizontal, Pencil, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GrupoChip } from "@/components/grupos/grupo-chip";
import { cn } from "@/lib/utils";
import { dominioDe, textoDeFechas } from "@/lib/carreras/carrera";
import type { AtletaDelCalendario, CarreraDelCalendario, GrupoDelCalendario, ParticipacionVista } from "@/lib/carreras/carreras-queries";
import { distanceLabel } from "@/lib/periodization/distance-options";
import { etiquetaDeporteEvento } from "@/lib/periodization/vocabulario-modalidad";
import type { GoalDistance } from "@/lib/periodization/goal-events-queries";
import {
  apuntarAction,
  cambiarPrioridadAction,
  darDeBajaAction,
  fijarDiasDeCarreraAction,
  quitarParticipacionAction,
} from "@/app/(app)/carreras/actions";
import { DiasDeCarrera } from "./dias-de-carrera";

const PRIORIDAD_CLASE: Record<"A" | "B" | "C", string> = {
  A: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  B: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  C: "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300",
};

const MESES_LARGOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

type Resultado = { ok: boolean; error?: string };

export function TarjetaDeCarrera({
  carrera,
  atletas,
  grupos,
  soloLectura,
  hoy,
  onEditar,
  onApuntar,
  onBorrar,
  onDiasDe,
}: {
  carrera: CarreraDelCalendario;
  atletas: ReadonlyMap<string, AtletaDelCalendario>;
  grupos: ReadonlyMap<string, GrupoDelCalendario>;
  soloLectura: boolean;
  hoy: string;
  onEditar: () => void;
  onApuntar: () => void;
  onBorrar: () => void;
  /** Abre los días de UN participante (va con otra intención). */
  onDiasDe: (p: ParticipacionVista, nombre: string) => void;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const pasada = (carrera.fecha_fin ?? carrera.fecha) < hoy;
  const [, mes, dia] = carrera.fecha.split("-").map(Number);

  function hacer(accion: () => Promise<Resultado>, ok: string) {
    startTransition(async () => {
      const r = await accion();
      if (!r.ok) {
        toast.error(r.error ?? "No se pudo guardar.");
        return;
      }
      toast.success(ok);
      router.refresh();
    });
  }

  const porId = new Map(carrera.participaciones.map((p) => [p.id, p] as const));
  const gruposApuntados = carrera.participaciones.filter((p) => p.group_id && p.participa !== false);
  const van = [...carrera.subgrupo.van].sort((a, b) =>
    (atletas.get(a.athleteId)?.nombre ?? "").localeCompare(atletas.get(b.athleteId)?.nombre ?? "", "es"),
  );
  const nombre = (id: string) => atletas.get(id)?.nombre ?? "Atleta";
  const af = carrera.dias_afinamiento;
  const tr = carrera.dias_transicion;

  return (
    <article
      data-carrera={carrera.id}
      className={cn("flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:p-4", pasada && "opacity-70")}
    >
      <div className="flex items-start gap-3">
        <div className="flex w-12 shrink-0 flex-col items-center rounded-md border border-border bg-muted/40 py-1">
          <span className="font-mono text-lg font-semibold leading-none tabular-nums">{dia}</span>
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{MESES_LARGOS[mes - 1]}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-sm font-semibold leading-snug text-foreground">{carrera.nombre}</h3>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono tabular-nums">{textoDeFechas(carrera.fecha, carrera.fecha_fin)}</span>
            {carrera.lugar ? ` · ${carrera.lugar}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-1">
            {carrera.deporte ? <Badge variant="outline">{etiquetaDeporteEvento(carrera.deporte)}</Badge> : null}
            {carrera.distancia ? (
              <Badge variant="outline">
                {carrera.distancia_oficial
                  ? `${carrera.distancia_oficial} (${distanceLabel(carrera.distancia as GoalDistance)} para el motor)`
                  : distanceLabel(carrera.distancia as GoalDistance)}
              </Badge>
            ) : null}
            {carrera.por_equipos ? <Badge variant="outline">Por equipos / relevos</Badge> : null}
            {carrera.categorias.map((c) => (
              <Badge key={c} variant="secondary">
                {c}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {carrera.enlace ? (
            <Button
              variant="outline"
              size="sm"
              render={<a href={carrera.enlace} target="_blank" rel="noopener noreferrer" />}
              className="pointer-coarse:min-h-11"
              aria-label={`Abrir la página de ${carrera.nombre} (${dominioDe(carrera.enlace)})`}
            >
              <ExternalLink aria-hidden="true" />
              <span className="hidden sm:inline">{dominioDe(carrera.enlace)}</span>
            </Button>
          ) : null}
          {soloLectura ? null : (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="touch-target flex size-8 items-center justify-center rounded-md text-muted-foreground pointer-coarse:size-11 hover:bg-muted hover:text-foreground"
                    aria-label={`Acciones de ${carrera.nombre}`}
                    disabled={pendiente}
                  />
                }
              >
                {pendiente ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <MoreHorizontal className="size-4" aria-hidden="true" />}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={onApuntar}>
                  <UserPlus aria-hidden="true" />
                  Apuntar grupo o atletas…
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onEditar}>
                  <Pencil aria-hidden="true" />
                  Editar carrera
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={onBorrar}>
                  <Trash2 aria-hidden="true" />
                  Borrar del calendario
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* Quién va */}
      <section aria-label={`Quién va a ${carrera.nombre}`} className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Users className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span className="text-xs font-medium text-foreground">
            {van.length === 0 ? "No va nadie todavía" : `Van ${van.length}`}
          </span>
          {gruposApuntados.map((g) => {
            const grupo = grupos.get(g.group_id!);
            return (
              <MenuDeParticipante
                key={g.id}
                participacion={g}
                soloLectura={soloLectura}
                pendiente={pendiente}
                etiqueta={
                  <span className="inline-flex items-center gap-1">
                    <GrupoChip nombre={grupo?.nombre ?? "Grupo"} color={grupo?.color ?? "gris"} />
                    <PrioridadBadge p={g.priority} />
                  </span>
                }
                titulo={`Grupo ${grupo?.nombre ?? ""}`}
                hacer={hacer}
                onDias={() => onDiasDe(g, `el grupo ${grupo?.nombre ?? ""}`)}
                verEnlace={grupo ? `/athletes/grupos/${grupo.id}` : null}
              />
            );
          })}
          {!soloLectura && van.length === 0 ? (
            <Button variant="outline" size="sm" onClick={onApuntar} className="pointer-coarse:min-h-11">
              <UserPlus aria-hidden="true" />
              Apuntar
            </Button>
          ) : null}
        </div>
        {van.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Atletas que van">
            {van.map((v) => {
              const propia = v.via === "propia" ? porId.get(v.participacionId) ?? null : null;
              const etiqueta = (
                <span className="inline-flex items-center gap-1">
                  <span className="font-medium text-foreground">{nombre(v.athleteId)}</span>
                  <PrioridadBadge p={v.prioridad} />
                  <span className="text-[11px] text-muted-foreground">{v.via === "grupo" ? "del grupo" : "apuntado"}</span>
                  {propia && (propia.dias_afinamiento != null || propia.dias_transicion != null) ? (
                    <span className="text-[11px] text-violet-700 dark:text-violet-300">· días propios</span>
                  ) : null}
                </span>
              );
              return (
                <li key={v.athleteId}>
                  {propia ? (
                    <MenuDeParticipante
                      participacion={propia}
                      soloLectura={soloLectura}
                      pendiente={pendiente}
                      etiqueta={etiqueta}
                      titulo={nombre(v.athleteId)}
                      hacer={hacer}
                      onDias={() => onDiasDe(propia, nombre(v.athleteId))}
                      verEnlace={`/athletes/${v.athleteId}`}
                      bajaSiSale={
                        // Si su grupo también va, quitarle no basta: seguiría heredándola.
                        v.grupoId != null && carrera.subgrupo.grupos.includes(v.grupoId)
                          ? () => darDeBajaAction(carrera.id, v.athleteId)
                          : null
                      }
                    />
                  ) : (
                    <MenuDeHeredado
                      etiqueta={etiqueta}
                      titulo={nombre(v.athleteId)}
                      soloLectura={soloLectura}
                      pendiente={pendiente}
                      onBaja={() => hacer(() => darDeBajaAction(carrera.id, v.athleteId), `${nombre(v.athleteId)} no va a esta carrera`)}
                      onPrioridadPropia={(p) =>
                        hacer(
                          () => apuntarAction(carrera.id, [{ athleteId: v.athleteId }], p),
                          `${nombre(v.athleteId)}: prioridad ${p} solo para él`,
                        )
                      }
                      prioridadDelGrupo={v.prioridad}
                      verEnlace={`/athletes/${v.athleteId}`}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
        {carrera.subgrupo.noVan.length > 0 ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>No van:</span>
            {carrera.subgrupo.noVan.map((n) => (
              <span key={n.athleteId} className="inline-flex items-center gap-1">
                <span className="text-foreground">{nombre(n.athleteId)}</span>
                <span>({n.motivo === "baja" ? "baja" : "no hereda las del grupo"})</span>
                {n.motivo === "baja" && n.participacionId && !soloLectura ? (
                  <button
                    type="button"
                    className="rounded px-1.5 text-xs underline underline-offset-2 pointer-coarse:min-h-11 hover:text-foreground"
                    disabled={pendiente}
                    onClick={() =>
                      hacer(() => quitarParticipacionAction(n.participacionId!), `${nombre(n.athleteId)} vuelve a ir con su grupo`)
                    }
                  >
                    Volver a apuntar
                  </button>
                ) : null}
              </span>
            ))}
          </p>
        ) : null}
      </section>

      {/* Afinamiento y transición: carrera a carrera */}
      <section aria-label="Afinamiento y transición" className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-2">
        <DiasDeCarrera
          etiqueta="Afinamiento antes"
          valor={af ?? carrera.porDefecto.afinamiento}
          porDefecto={carrera.porDefecto.afinamiento}
          fijado={af != null}
          max={42}
          disabled={soloLectura || pendiente}
          textoDefecto={`Por defecto (${carrera.porDefecto.prioridad}${carrera.distancia ? `, ${distanceLabel(carrera.distancia as GoalDistance)}` : ""})`}
          onCambiar={(d) => hacer(() => fijarDiasDeCarreraAction(carrera.id, { dias_afinamiento: d }), d == null ? "Afinamiento por defecto" : `Afinamiento: ${d} días`)}
        />
        <DiasDeCarrera
          etiqueta="Transición después"
          valor={tr ?? carrera.porDefecto.transicion}
          porDefecto={carrera.porDefecto.transicion}
          fijado={tr != null}
          max={60}
          disabled={soloLectura || pendiente}
          textoDefecto={`Por defecto (${carrera.porDefecto.prioridad}${carrera.distancia ? `, ${distanceLabel(carrera.distancia as GoalDistance)}` : ""})`}
          onCambiar={(d) => hacer(() => fijarDiasDeCarreraAction(carrera.id, { dias_transicion: d }), d == null ? "Transición por defecto" : `Transición: ${d} días`)}
        />
      </section>

      {carrera.notas || carrera.fuente ? (
        <p className="text-[11px] text-muted-foreground">
          {carrera.notas ? <span className="text-foreground/80">{carrera.notas}</span> : null}
          {carrera.notas && carrera.fuente ? " · " : null}
          {carrera.fuente ? (
            <>
              Fuente:{" "}
              {/^https?:\/\//.test(carrera.fuente) ? (
                <a
                  href={carrera.fuente}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
                >
                  {dominioDe(carrera.fuente)}
                </a>
              ) : (
                carrera.fuente
              )}
            </>
          ) : null}
        </p>
      ) : null}
    </article>
  );
}

function PrioridadBadge({ p }: { p: string }) {
  const k = p === "A" || p === "B" ? p : "C";
  return (
    <Badge variant="outline" className={cn("px-1.5 font-mono text-[11px]", PRIORIDAD_CLASE[k])}>
      {k}
    </Badge>
  );
}

function MenuDeParticipante({
  participacion,
  etiqueta,
  titulo,
  soloLectura,
  pendiente,
  hacer,
  onDias,
  verEnlace,
  bajaSiSale = null,
}: {
  participacion: ParticipacionVista;
  etiqueta: React.ReactNode;
  titulo: string;
  soloLectura: boolean;
  pendiente: boolean;
  hacer: (a: () => Promise<Resultado>, ok: string) => void;
  onDias: () => void;
  verEnlace: string | null;
  /** Si al quitarle seguiría heredándola por su grupo: la baja. */
  bajaSiSale?: (() => Promise<Resultado>) | null;
}) {
  if (soloLectura) return <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-xs">{etiqueta}</span>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            disabled={pendiente}
            className="inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-xs pointer-coarse:min-h-11 hover:bg-muted"
            aria-label={`${titulo}: cambiar prioridad, días o quitar`}
          />
        }
      >
        {etiqueta}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{titulo}</DropdownMenuLabel>
        </DropdownMenuGroup>
        {(["A", "B", "C"] as const).map((p) =>
          p === participacion.priority ? null : (
            <DropdownMenuItem key={p} onClick={() => hacer(() => cambiarPrioridadAction(participacion.id, p), `${titulo}: prioridad ${p}`)}>
              Prioridad {p}
            </DropdownMenuItem>
          ),
        )}
        <DropdownMenuItem onClick={onDias}>Afinamiento y transición propios…</DropdownMenuItem>
        {verEnlace ? <DropdownMenuItem render={<Link href={verEnlace} />}>Ver ficha</DropdownMenuItem> : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() =>
            hacer(
              bajaSiSale ?? (() => quitarParticipacionAction(participacion.id)),
              bajaSiSale ? `${titulo} ya no va (baja frente a su grupo)` : `${titulo} quitado de la carrera`,
            )
          }
        >
          <Trash2 aria-hidden="true" />
          Quitar de la carrera
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuDeHeredado({
  etiqueta,
  titulo,
  soloLectura,
  pendiente,
  onBaja,
  onPrioridadPropia,
  prioridadDelGrupo,
  verEnlace,
}: {
  etiqueta: React.ReactNode;
  titulo: string;
  soloLectura: boolean;
  pendiente: boolean;
  onBaja: () => void;
  /** Apuntarle él con su propia prioridad (la suya manda sobre la del grupo). */
  onPrioridadPropia: (p: "A" | "B" | "C") => void;
  prioridadDelGrupo: string;
  verEnlace: string;
}) {
  if (soloLectura) return <span className="inline-flex items-center rounded-full border border-dashed border-border px-2 py-0.5 text-xs">{etiqueta}</span>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            disabled={pendiente}
            className="inline-flex items-center rounded-full border border-dashed border-border bg-background px-2 py-0.5 text-xs pointer-coarse:min-h-11 hover:bg-muted"
            aria-label={`${titulo}: va con su grupo`}
          />
        }
      >
        {etiqueta}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{titulo} · va con su grupo</DropdownMenuLabel>
        </DropdownMenuGroup>
        {(["A", "B", "C"] as const).map((p) =>
          p === prioridadDelGrupo ? null : (
            <DropdownMenuItem key={p} onClick={() => onPrioridadPropia(p)}>
              Para él, prioridad {p}
            </DropdownMenuItem>
          ),
        )}
        <DropdownMenuItem render={<Link href={verEnlace} />}>Ver ficha</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onBaja}>
          No va a esta carrera
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
