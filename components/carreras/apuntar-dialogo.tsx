"use client";

/**
 * apuntar-dialogo.tsx — Apuntar a una carrera un GRUPO entero o ATLETAS
 * sueltos (el subgrupo de un campeonato), con la prioridad que tendrá para
 * ellos. Los que ya van se ven marcados; los que tienen baja «vuelven». Lo
 * monta `calendario-de-carreras.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OptionButton } from "@/components/athletes/athlete-fields";
import { PuntoDeGrupo } from "@/components/grupos/grupo-chip";
import { cn } from "@/lib/utils";
import type { AtletaDelCalendario, CarreraDelCalendario, GrupoDelCalendario } from "@/lib/carreras/carreras-queries";
import type { Participante } from "@/lib/carreras/carreras-escritura";
import { apuntarAction } from "@/app/(app)/carreras/actions";

export function ApuntarDialogo({
  carrera,
  onCerrar,
  atletas,
  grupos,
}: {
  carrera: CarreraDelCalendario | null;
  onCerrar: () => void;
  atletas: AtletaDelCalendario[];
  grupos: GrupoDelCalendario[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [prioridad, setPrioridad] = React.useState<"A" | "B" | "C">("A");
  const [elegidos, setElegidos] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [ultima, setUltima] = React.useState<string | null>(null);
  if ((carrera?.id ?? null) !== ultima) {
    setUltima(carrera?.id ?? null);
    setElegidos([]);
    setError(null);
    setPrioridad("A");
  }

  const vanYa = new Set(carrera?.subgrupo.van.map((v) => v.athleteId) ?? []);
  const gruposYa = new Set(carrera?.subgrupo.grupos ?? []);
  const alternar = (clave: string) =>
    setElegidos((cur) => (cur.includes(clave) ? cur.filter((x) => x !== clave) : [...cur, clave]));

  function guardar() {
    if (!carrera) return;
    setError(null);
    const participantes: Participante[] = elegidos.map((k) =>
      k.startsWith("g:") ? { groupId: k.slice(2) } : { athleteId: k.slice(2) },
    );
    startTransition(async () => {
      const r = await apuntarAction(carrera.id, participantes, prioridad);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const fallos = r.data.filter((x) => x.estado === "error");
      const nuevos = r.data.filter((x) => x.estado === "apuntado" || x.estado === "vuelve").length;
      if (fallos.length > 0) {
        setError(fallos.map((x) => x.error).join(" · "));
        if (nuevos > 0) router.refresh();
        return;
      }
      toast.success(`${nuevos} ${nuevos === 1 ? "apuntado" : "apuntados"} a «${carrera.nombre}» (${prioridad})`);
      onCerrar();
      router.refresh();
    });
  }

  return (
    <Dialog open={carrera != null} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Apuntar a {carrera?.nombre ?? "la carrera"}</DialogTitle>
          <DialogDescription>
            Un grupo entero (la heredan todos sus atletas salvo los que no heredan o tengan baja) o atletas sueltos: los
            que comparten una carrera forman su subgrupo y pueden recibir el mismo entreno desde el plan del grupo.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Prioridad para ellos</span>
            <div role="radiogroup" aria-label="Prioridad" className="flex gap-1.5">
              {(["A", "B", "C"] as const).map((p) => (
                <OptionButton key={p} selected={prioridad === p} onClick={() => setPrioridad(p)} disabled={isPending} className="font-mono">
                  {p}
                </OptionButton>
              ))}
            </div>
          </div>

          {grupos.length > 0 ? (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-sm font-medium">Grupos</legend>
              <div className="flex flex-wrap gap-1.5">
                {grupos.map((g) => {
                  const ya = gruposYa.has(g.id);
                  const sel = elegidos.includes(`g:${g.id}`);
                  return (
                    <Casilla
                      key={g.id}
                      seleccionada={sel || ya}
                      deshabilitada={ya || isPending}
                      onClick={() => alternar(`g:${g.id}`)}
                    >
                      <PuntoDeGrupo color={g.color} />
                      {g.nombre}
                      <span className="text-muted-foreground">· {g.miembros.length}</span>
                      {ya ? <span className="text-muted-foreground">(ya va)</span> : null}
                    </Casilla>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium">Atletas</legend>
            <div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto">
              {atletas.map((a) => {
                const ya = vanYa.has(a.id);
                const sel = elegidos.includes(`a:${a.id}`);
                return (
                  <Casilla key={a.id} seleccionada={sel || ya} deshabilitada={ya || isPending} onClick={() => alternar(`a:${a.id}`)}>
                    {a.nombre}
                    {a.esPrueba ? <span className="text-muted-foreground">(prueba)</span> : null}
                    {ya ? <span className="text-muted-foreground">(ya va)</span> : null}
                  </Casilla>
                );
              })}
            </div>
          </fieldset>

          {error ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCerrar} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="button" onClick={guardar} disabled={isPending || elegidos.length === 0}>
            {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            Apuntar {elegidos.length > 0 ? `(${elegidos.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Casilla({
  seleccionada,
  deshabilitada,
  onClick,
  children,
}: {
  seleccionada: boolean;
  deshabilitada: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={seleccionada}
      disabled={deshabilitada}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-11",
        seleccionada ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground",
        deshabilitada && "cursor-not-allowed opacity-60",
      )}
    >
      {seleccionada ? <Check className="size-3" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
