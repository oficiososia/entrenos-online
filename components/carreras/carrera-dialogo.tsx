"use client";

/**
 * carrera-dialogo.tsx — Dar de alta o editar UNA carrera del calendario:
 * nombre, fechas (inicio y fin), lugar, deporte y distancia (la del motor y
 * la oficial), por equipos, categorías, ENLACE a su página, fuente y notas.
 * Editarla la cambia para todos los que van (se dice). Lo monta
 * `calendario-de-carreras.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OptionButton } from "@/components/athletes/athlete-fields";
import { LIMITES, type Carrera } from "@/lib/carreras/carrera";
import { getDistanceOptions } from "@/lib/periodization/distance-options";
import { OPCIONES_DEPORTE_EVENTO } from "@/lib/periodization/vocabulario-modalidad";
import type { GoalSport } from "@/lib/periodization/goal-events-queries";
import { actualizarCarreraAction, crearCarreraAction } from "@/app/(app)/carreras/actions";

const SELECT =
  "h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm pointer-coarse:h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export function CarreraDialogo({
  abierto,
  onCerrar,
  carrera,
  participantes,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Con carrera: editar. Sin ella: alta. */
  carrera?: Carrera | null;
  /** Cuántos van (para avisar de que editar cambia la de todos). */
  participantes?: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [f, setF] = React.useState(() => desde(carrera));
  const [ultimoAbierto, setUltimoAbierto] = React.useState(abierto);
  if (abierto !== ultimoAbierto) {
    setUltimoAbierto(abierto);
    if (abierto) {
      setF(desde(carrera));
      setError(null);
    }
  }
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const distancias = getDistanceOptions((f.deporte || "") as GoalSport | "");

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const entrada = {
      nombre: f.nombre,
      fecha: f.fecha,
      fecha_fin: f.fecha_fin || null,
      lugar: f.lugar,
      deporte: f.deporte || null,
      distancia: f.distancia || null,
      distancia_oficial: f.distancia_oficial,
      por_equipos: f.por_equipos,
      categorias: f.categorias.split(","),
      enlace: f.enlace,
      fuente: f.fuente,
      notas: f.notas,
      dias_afinamiento: carrera?.dias_afinamiento ?? null,
      dias_transicion: carrera?.dias_transicion ?? null,
      tipo_transicion: carrera?.tipo_transicion ?? null,
    };
    startTransition(async () => {
      const r = carrera ? await actualizarCarreraAction(carrera.id, entrada) : await crearCarreraAction(entrada);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast.success(carrera ? "Carrera guardada" : `«${f.nombre.trim()}» en tu calendario`, {
        description: carrera ? undefined : "Ahora apunta a quién va.",
      });
      onCerrar();
      router.refresh();
    });
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{carrera ? "Editar carrera" : "Nueva carrera"}</DialogTitle>
          <DialogDescription>
            {carrera && (participantes ?? 0) > 1
              ? `La cambias para los ${participantes} que van: es la misma carrera para todos.`
              : "Una carrera de tu calendario. Después apuntas a quién va, con la prioridad de cada uno."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="carrera-nombre">Nombre</Label>
            <Input
              id="carrera-nombre"
              value={f.nombre}
              maxLength={LIMITES.nombre}
              onChange={(e) => set("nombre", e.target.value)}
              placeholder="p. ej. Campeonato de España de Duatlón"
              disabled={isPending}
              autoFocus={!carrera}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carrera-fecha">Primer día</Label>
              <Input id="carrera-fecha" type="date" value={f.fecha} onChange={(e) => set("fecha", e.target.value)} disabled={isPending} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carrera-fin">Último día (si dura más)</Label>
              <Input
                id="carrera-fin"
                type="date"
                value={f.fecha_fin}
                min={f.fecha || undefined}
                onChange={(e) => set("fecha_fin", e.target.value)}
                disabled={isPending}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carrera-lugar">Lugar</Label>
              <Input
                id="carrera-lugar"
                value={f.lugar}
                maxLength={LIMITES.lugar}
                onChange={(e) => set("lugar", e.target.value)}
                placeholder="Avilés"
                disabled={isPending}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carrera-deporte">Deporte</Label>
              <select
                id="carrera-deporte"
                className={SELECT}
                value={f.deporte}
                onChange={(e) => {
                  const dep = e.target.value;
                  setF((cur) => ({
                    ...cur,
                    deporte: dep,
                    distancia: getDistanceOptions((dep || "") as GoalSport | "").some((o) => o.value === cur.distancia)
                      ? cur.distancia
                      : "",
                  }));
                }}
                disabled={isPending}
              >
                <option value="">Sin indicar</option>
                {OPCIONES_DEPORTE_EVENTO.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carrera-distancia">Distancia (para el motor)</Label>
              <select
                id="carrera-distancia"
                className={SELECT}
                value={f.distancia}
                onChange={(e) => set("distancia", e.target.value)}
                disabled={isPending}
              >
                <option value="">Sin indicar</option>
                {distancias.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carrera-oficial">Distancia oficial</Label>
              <Input
                id="carrera-oficial"
                value={f.distancia_oficial}
                maxLength={LIMITES.distanciaOficial}
                onChange={(e) => set("distancia_oficial", e.target.value)}
                placeholder="supersprint"
                disabled={isPending}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Formato</span>
              <div role="radiogroup" aria-label="Formato" className="flex gap-1.5">
                <OptionButton selected={!f.por_equipos} onClick={() => set("por_equipos", false)} disabled={isPending}>
                  Individual
                </OptionButton>
                <OptionButton selected={f.por_equipos} onClick={() => set("por_equipos", true)} disabled={isPending}>
                  Por equipos / relevos
                </OptionButton>
              </div>
            </div>
            <div className="flex min-w-48 flex-1 flex-col gap-1.5">
              <Label htmlFor="carrera-categorias">Categorías (separadas por comas)</Label>
              <Input
                id="carrera-categorias"
                value={f.categorias}
                onChange={(e) => set("categorias", e.target.value)}
                placeholder="cadete, juvenil, júnior"
                disabled={isPending}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carrera-enlace">Página de la carrera</Label>
              <Input
                id="carrera-enlace"
                type="url"
                inputMode="url"
                value={f.enlace}
                maxLength={LIMITES.enlace}
                onChange={(e) => set("enlace", e.target.value)}
                placeholder="https://…"
                disabled={isPending}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carrera-fuente">Fuente de los datos</Label>
              <Input
                id="carrera-fuente"
                value={f.fuente}
                maxLength={LIMITES.fuente}
                onChange={(e) => set("fuente", e.target.value)}
                placeholder="Calendario FETRI 2027"
                disabled={isPending}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="carrera-notas">Notas de la carrera</Label>
            <Textarea
              id="carrera-notas"
              rows={2}
              value={f.notas}
              maxLength={LIMITES.notas}
              onChange={(e) => set("notas", e.target.value)}
              disabled={isPending}
            />
          </div>
          {error ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {carrera ? "Guardar" : "Dar de alta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function desde(c: Carrera | null | undefined) {
  return {
    nombre: c?.nombre ?? "",
    fecha: c?.fecha ?? "",
    fecha_fin: c?.fecha_fin ?? "",
    lugar: c?.lugar ?? "",
    deporte: (c?.deporte as string | null) ?? "",
    distancia: (c?.distancia as string | null) ?? "",
    distancia_oficial: c?.distancia_oficial ?? "",
    por_equipos: c?.por_equipos ?? false,
    categorias: (c?.categorias ?? []).join(", "),
    enlace: c?.enlace ?? "",
    fuente: c?.fuente ?? "",
    notas: c?.notas ?? "",
  };
}
