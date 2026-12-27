/**
 * Ajustes › Integraciones: cómo va la importación de intervals.icu de cada
 * atleta, con su última actividad recibida y, si algo no va, qué hacer. Lo que
 * dice cada fila sale de `filaDeEstado` (`lib/intervals/estado-de-la-traida.ts`).
 * Aquí sale TODO, también lo que no merece un aviso en Inicio.
 */
import Link from "next/link";

import { Aviso } from "@/components/ui/aviso";
import { Badge } from "@/components/ui/badge";
import { ListaAgrupada } from "@/components/ui/lista-agrupada";
import { filaDeEstado, listaDeNombres, type FilaDeEstado } from "@/lib/intervals/estado-de-la-traida";
import type { ImportacionDeMisAtletas } from "@/lib/intervals/estado-de-la-traida-queries";

const CHIP: Record<FilaDeEstado["tono"], "exito" | "aviso" | "destructive" | "secondary"> = {
  exito: "exito",
  aviso: "aviso",
  error: "destructive",
  neutro: "secondary",
};

export function EstadoDeLaImportacion({ importacion, hoy }: { importacion: ImportacionDeMisAtletas | null; hoy: string }) {
  if (!importacion) {
    return (
      <Aviso tono="error" rol="status" titulo="No se pudo leer el estado de tus atletas">
        Recarga la página: suele ser un corte pasajero.
      </Aviso>
    );
  }
  const { estados, sinEnlazar, registroHecho } = importacion;
  const sinEllos = sinEnlazar.length > 0 ? `Sin intervals.icu enlazado: ${listaDeNombres(sinEnlazar)}.` : null;

  if (estados.length === 0) {
    return (
      <ListaAgrupada titulo="Actividades de tus atletas" pie={sinEllos}>
        <p className="m-0 px-4 py-3 text-[15px] text-muted-foreground">Ningún atleta tiene intervals.icu enlazado todavía.</p>
      </ListaAgrupada>
    );
  }

  return (
    <ListaAgrupada
      titulo="Actividades de tus atletas"
      pie={
        <>
          Se importan cada noche, mirando 7 días atrás. Si un atleta ha estado más tiempo sin conexión, pulsa «Traer actividades» en su ficha.
          {sinEllos ? ` ${sinEllos}` : null}
        </>
      }
    >
      {estados.map((e) => {
        const fila = filaDeEstado(e, registroHecho, hoy);
        return (
          <Link
            key={e.athleteId}
            href={`/athletes/${e.athleteId}`}
            className="foco flex min-h-[50px] items-start justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] leading-snug break-words text-foreground">{e.nombre}</span>
              <span className="text-[13px] leading-snug break-words text-muted-foreground">{fila.detalle}</span>
            </span>
            <Badge variant={CHIP[fila.tono]} className="mt-0.5">{fila.etiqueta}</Badge>
          </Link>
        );
      })}
    </ListaAgrupada>
  );
}
