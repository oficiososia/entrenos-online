"use client";

/**
 * La pestaña «Transición» de la ventana «Meter un entreno» (fase 9, 20-dic):
 * calentamiento, uno o varios bricks que se repiten (cada uno con sus tramos
 * por disciplina, sus vueltas y su descanso entre vueltas) y vuelta a la calma.
 * Debajo, lo que suma cada disciplina (contado una vez) y la transición partida
 * por tramos para los destinos sin multideporte. Guarda con `guardarTransicion`.
 * Lo pinta `ventana-de-entreno.tsx`.
 */

import * as React from "react";
import { Copy, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { deshacerGuardarTransicion, guardarTransicion } from "@/app/(app)/library/transiciones-actions";
import {
  NOMBRE_DISCIPLINA,
  queFaltaParaGuardar,
  resumenDelVolumen,
  tramosParaExportar,
  volumenDeLaTransicion,
  type BrickDeTransicion,
  type Transicion,
  type TramoDeTransicion,
} from "@/lib/library/transiciones/multitransicion";
import { notacionDeVolumen } from "@/lib/workouts/grano";
import type { DisciplineCode } from "@/lib/workouts/parser";

const DISCIPLINAS: DisciplineCode[] = ["natacion", "ciclismo", "carrera"];

const brickNuevo = (): BrickDeTransicion => ({
  vueltas: 1,
  descansoS: 0,
  tramos: [
    { disciplina: "ciclismo", texto: "" },
    { disciplina: "carrera", texto: "" },
  ],
});

/** Lo que se guarda: sin tramos vacíos. */
export function limpia(tr: Transicion): Transicion {
  const lleno = (t: TramoDeTransicion | null) => (t && t.texto.trim() ? t : null);
  return {
    calentamiento: lleno(tr.calentamiento),
    bricks: tr.bricks
      .map((b) => ({ ...b, tramos: b.tramos.filter((t) => t.texto.trim()) }))
      .filter((b) => b.tramos.length > 0),
    vuelta: lleno(tr.vuelta),
  };
}

function FilaDeTramo({
  etiqueta,
  tramo,
  onCambio,
  onQuitar,
}: {
  etiqueta: string;
  tramo: TramoDeTransicion;
  onCambio: (t: TramoDeTransicion) => void;
  onQuitar?: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label={`Disciplina · ${etiqueta}`}
        value={tramo.disciplina}
        onChange={(e) => onCambio({ ...tramo, disciplina: e.target.value as DisciplineCode })}
        className="min-h-11 rounded-md border bg-background px-2 text-sm"
      >
        {DISCIPLINAS.map((d) => (
          <option key={d} value={d}>
            {NOMBRE_DISCIPLINA[d]}
          </option>
        ))}
      </select>
      <input
        aria-label={etiqueta}
        value={tramo.texto}
        onChange={(e) => onCambio({ ...tramo, texto: e.target.value })}
        className="min-h-11 flex-1 rounded-md border bg-background px-3 font-mono text-sm"
      />
      {onQuitar ? (
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Quitar ${etiqueta}`} onClick={onQuitar}>
          <X className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}

export function TransicionEnLaVentana({ onGuardado }: { onGuardado?: () => void }) {
  const [tr, setTr] = React.useState<Transicion>({
    calentamiento: { disciplina: "ciclismo", texto: "" },
    bricks: [brickNuevo()],
    vuelta: { disciplina: "carrera", texto: "" },
  });
  const [guardando, setGuardando] = React.useState(false);

  const limpia_ = limpia(tr);
  const motivos = queFaltaParaGuardar(limpia_);
  const volumen = volumenDeLaTransicion(limpia_);
  const porTramos = motivos.length === 0 ? tramosParaExportar(limpia_) : [];

  const cambiaBrick = (i: number, b: Partial<BrickDeTransicion>) =>
    setTr((x) => ({ ...x, bricks: x.bricks.map((y, j) => (j === i ? { ...y, ...b } : y)) }));

  async function guardar() {
    setGuardando(true);
    const r = await guardarTransicion(limpia_);
    setGuardando(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success(`Guardada «${r.data.nombre}»`, {
      action: {
        label: "Deshacer",
        onClick: async () => {
          // Con su fila en «Últimos cambios»: un segundo clic no deshace dos veces.
          const d = await deshacerGuardarTransicion({ session_id: r.data.session_id }, r.data.cambio_id);
          if (d.ok) toast.success("Deshecho");
          else toast.error(d.error);
        },
      },
    });
    onGuardado?.();
  }

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h3 className="text-sm font-medium">Calentamiento</h3>
        <FilaDeTramo
          etiqueta="Calentamiento"
          tramo={tr.calentamiento ?? { disciplina: "ciclismo", texto: "" }}
          onCambio={(t) => setTr((x) => ({ ...x, calentamiento: t }))}
        />
      </section>

      {tr.bricks.map((b, i) => (
        <section key={i} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium">Brick {i + 1}</h3>
            <label className="flex items-center gap-1 text-sm">
              <input
                type="number"
                min={1}
                max={30}
                aria-label={`Vueltas del brick ${i + 1}`}
                value={b.vueltas}
                onChange={(e) => cambiaBrick(i, { vueltas: Math.max(1, Number(e.target.value) || 1) })}
                className="min-h-11 w-16 rounded-md border bg-background px-2 text-sm"
              />
              vueltas
            </label>
            <label className="flex items-center gap-1 text-sm">
              <input
                type="number"
                min={0}
                max={60}
                aria-label={`Descanso entre vueltas del brick ${i + 1} (min)`}
                value={Math.round(b.descansoS / 60)}
                onChange={(e) => cambiaBrick(i, { descansoS: Math.max(0, Number(e.target.value) || 0) * 60 })}
                className="min-h-11 w-16 rounded-md border bg-background px-2 text-sm"
              />
              min entre vueltas
            </label>
            {tr.bricks.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto min-h-11"
                onClick={() => setTr((x) => ({ ...x, bricks: x.bricks.filter((_, j) => j !== i) }))}
              >
                Quitar brick
              </Button>
            ) : null}
          </div>
          {b.tramos.map((t, k) => (
            <FilaDeTramo
              key={k}
              etiqueta={`Brick ${i + 1} · tramo ${k + 1}`}
              tramo={t}
              onCambio={(nt) => cambiaBrick(i, { tramos: b.tramos.map((y, j) => (j === k ? nt : y)) })}
              onQuitar={b.tramos.length > 2 ? () => cambiaBrick(i, { tramos: b.tramos.filter((_, j) => j !== k) }) : undefined}
            />
          ))}
          {b.tramos.length < 6 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => cambiaBrick(i, { tramos: [...b.tramos, { disciplina: "carrera", texto: "" }] })}
            >
              <Plus className="size-4" /> Tramo
            </Button>
          ) : null}
        </section>
      ))}
      {tr.bricks.length < 5 ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => setTr((x) => ({ ...x, bricks: [...x.bricks, brickNuevo()] }))}
        >
          <Plus className="size-4" /> Otro brick
        </Button>
      ) : null}

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Vuelta a la calma</h3>
        <FilaDeTramo
          etiqueta="Vuelta a la calma"
          tramo={tr.vuelta ?? { disciplina: "carrera", texto: "" }}
          onCambio={(t) => setTr((x) => ({ ...x, vuelta: t }))}
        />
      </section>

      <section className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm" aria-label="Volumen de la transición">
        <p>
          {resumenDelVolumen(volumen) || "—"}
          {volumen.descansoS > 0 ? ` · descanso ${notacionDeVolumen(volumen.descansoS, "s")}` : ""}
        </p>
        {volumen.sinMedir.length > 0 ? (
          <p className="text-amber-700 dark:text-amber-400">
            Sin medir: {volumen.sinMedir.map((t) => `«${t.texto}»`).join(", ")}
          </p>
        ) : null}
      </section>

      {porTramos.length > 0 ? (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2">Por tramos ({porTramos.length})</summary>
          <ol className="space-y-1">
            {porTramos.map((e) => (
              <li key={e.nombre} className="flex items-center gap-2">
                <span className="w-36 shrink-0 text-muted-foreground">{e.nombre}</span>
                <code className="flex-1 truncate">{e.texto}</code>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={`Copiar ${e.nombre}`}
                  onClick={() => void navigator.clipboard?.writeText(e.texto)}
                >
                  <Copy className="size-4" />
                </Button>
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      <div className="flex items-center justify-end gap-3">
        {motivos.length > 0 ? <p className="text-sm text-muted-foreground">{motivos[0]}</p> : null}
        <Button type="button" className="min-h-11" disabled={motivos.length > 0 || guardando} onClick={guardar}>
          {guardando ? <Loader2 className="size-4 animate-spin" /> : null}
          Guardar transición
        </Button>
      </div>
    </div>
  );
}
