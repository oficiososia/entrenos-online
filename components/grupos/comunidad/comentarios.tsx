"use client";

/**
 * comentarios.tsx — los comentarios de un ítem del feed, abiertos bajo su fila:
 * la lista (con «Borrar» en cada uno: moderación del entrenador) y una caja
 * para que él también comente. Carga al abrirse; cada escritura devuelve la
 * lista releída. Borrar pide un segundo toque («¿Borrar?»).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FilaComentario, ItemTipo } from "@/lib/grupo-social/contrato";
import { COMENTARIO_MAX, formatearMomento } from "@/lib/grupo-social/comunidad";
import {
  borrarComentarioAction,
  cargarComentariosAction,
  comentarAction,
} from "@/app/(app)/athletes/grupos/comunidad-actions";

type Estado = { estado: "cargando" } | { estado: "ok"; filas: FilaComentario[] } | { estado: "error"; mensaje: string };

export function Comentarios({
  tipo,
  itemId,
  tituloItem,
  alCambiar,
}: {
  tipo: ItemTipo;
  itemId: string;
  /** El título de la fila del feed, para el aviso al dueño («Comentó tu …»). */
  tituloItem: string;
  /** Cuántos quedan vivos, para el contador de la fila. */
  alCambiar: (n: number) => void;
}) {
  const [estado, setEstado] = React.useState<Estado>({ estado: "cargando" });
  const [texto, setTexto] = React.useState("");
  const [enviando, setEnviando] = React.useState(false);
  const [confirmar, setConfirmar] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelado = false;
    void cargarComentariosAction(tipo, itemId).then((s) => {
      if (cancelado) return;
      setEstado(s.estado === "ok" ? { estado: "ok", filas: s.datos } : s.estado === "error" ? s : { estado: "error", mensaje: "Pendiente de activar" });
    });
    return () => {
      cancelado = true;
    };
  }, [tipo, itemId]);

  function poner(filas: FilaComentario[] | null) {
    if (!filas) return;
    setEstado({ estado: "ok", filas });
    alCambiar(filas.length);
  }

  async function enviar() {
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    const r = await comentarAction(tipo, itemId, t, tituloItem);
    setEnviando(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    setTexto("");
    poner(r.datos);
  }

  async function borrar(c: FilaComentario) {
    if (confirmar !== c.id) {
      setConfirmar(c.id);
      return;
    }
    setConfirmar(null);
    setOcupado(c.id);
    const r = await borrarComentarioAction(tipo, itemId, c.id);
    setOcupado(null);
    if (!r.ok) toast.error(r.error);
    else poner(r.datos);
  }

  return (
    <div className="flex flex-col gap-2 py-1">
      {estado.estado === "cargando" ? (
        <Loader2 aria-label="Cargando" className="size-4 animate-spin text-muted-foreground" />
      ) : estado.estado === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          {estado.mensaje}
        </p>
      ) : estado.filas.length === 0 ? null : (
        <ul className="flex flex-col gap-1">
          {estado.filas.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{c.autor_nombre}</span>
                {c.autor_es_entrenador ? (
                  <Badge variant="outline" className="ml-1 text-[11px]">
                    Entrenador
                  </Badge>
                ) : null}
                <span className="ml-2 text-xs text-muted-foreground tabular-nums">{formatearMomento(c.creado_en)}</span>
                <p className="break-words whitespace-pre-wrap">{c.cuerpo}</p>
              </div>
              {c.puedo_borrar ? (
                <Button
                  type="button"
                  variant={confirmar === c.id ? "destructive" : "ghost"}
                  className="min-h-11 shrink-0"
                  onClick={() => borrar(c)}
                  onBlur={() => setConfirmar((x) => (x === c.id ? null : x))}
                  disabled={ocupado === c.id}
                >
                  {confirmar === c.id ? "¿Borrar?" : "Borrar"}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <Input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={COMENTARIO_MAX}
          placeholder="Comenta…"
          aria-label="Tu comentario"
          className="min-h-11"
        />
        <Button type="submit" className="min-h-11" disabled={enviando || texto.trim() === ""}>
          {enviando ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          Comentar
        </Button>
      </form>
    </div>
  );
}
