"use client";

/**
 * marco-del-entreno.tsx — EL ENTRENO ESCRITO CON SU MARCO, por bloques:
 * calentamiento encima de la principal, la recuperación entre series y la
 * vuelta a la calma debajo, como filas editables (minutos o metros y zona)
 * dentro del maquetado por bloques (`VistaPorBloques`). Su decisión del
 * 25-oct-2026: «Que nuestro editor lo pida».
 *
 * Cuando lo leído no llega a lo planificado, el marco sale PROPUESTO (borde
 * discontinuo) con «Aceptar» y «Quitar»; cambiar una cifra o una zona también
 * lo acepta. Aceptado, cada fila se quita con ✕ y «Proponer» vuelve a la
 * propuesta. Quitado entero, queda «sin marco» (decidido) y «Marco» lo vuelve a
 * proponer. La cuenta es de `lib/workouts/marco-del-entreno.ts`; aquí solo se
 * pinta y se avisa al editor de cada cambio con el marco y el total (la
 * duración del entreno es la suma), que es quien lo guarda.
 *
 * Lo montan el modal del hueco del grupo (`modal-del-hueco.tsx`, en un hueco de
 * texto) y el panel planificado | hecho del atleta (`planificado-y-hecho.tsx`,
 * en un Libre): los dos con la misma regla y el mismo componente.
 */

import * as React from "react";
import { Check, Plus, RotateCcw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { VistaPorBloques } from "@/components/workouts/entreno-por-bloques";
import { cn } from "@/lib/utils";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { entrenoPorBloques, tiempoCorto } from "@/lib/workouts/entreno-por-bloques";
import { mismoMarco, type MarcoEditado } from "@/lib/workouts/marco-editado";
import {
  MARCO_VACIO,
  cantidadEnTexto,
  leerCantidadDelMarco,
  leerPrincipal,
  marcoAGuardar,
  marcoDeLoGuardado,
  principalConMarco,
  proponerMarco,
  totalConMarco,
  type FilaDelMarco,
  type MarcoDelEntreno as Marco,
  type RecuperacionDelMarco,
  type ZonaDelMarco,
} from "@/lib/workouts/marco-del-entreno";
import type { ZoneCode } from "@/lib/workouts/codigos";

const ZONAS: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];
const ZONAS_DE_FILA: ZonaDelMarco[] = ["progresivo", ...ZONAS];
const BORDE: Record<string, string> = {
  progresivo: "border-l-zone-z1",
  Z1: "border-l-zone-z1",
  Z2: "border-l-zone-z2",
  Z3: "border-l-zone-z3",
  Z4: "border-l-zone-z4",
  Z5: "border-l-zone-z5",
  Z6: "border-l-zone-z6",
  Z7: "border-l-zone-z7",
  Z8: "border-l-zone-z8",
};
const PAPEL: Record<FilaDelMarco["papel"] | "recuperacion", string> = {
  calentamiento: "Calentamiento",
  recuperacion: "Recuperación",
  vuelta: "Vuelta a la calma",
};

function nombreDeZona(z: ZonaDelMarco): string {
  return z === "progresivo" ? "Z1→Z2" : z;
}

function totalEnTexto(v: number | null, unidad: "s" | "m"): string | null {
  if (v == null || !(v > 0)) return null;
  return unidad === "m" ? `${Math.round(v)} m` : tiempoCorto(v);
}

export interface EntrenoConMarcoProps {
  /** Lo escrito: la principal (con o sin la cabecera del Libre). */
  texto: string;
  disciplina: string;
  /** La zona del entreno (la del hueco), si la tiene. */
  zona?: string | null;
  nivel?: number | null;
  /** Lo planificado en su unidad: segundos (bici, carrera) o metros (agua). */
  planificado: number | null;
  /** El marco del borrador: `null` = sin decidir (se propone); vacío = sin marco. */
  marco: MarcoEditado | null;
  /** Cada cambio: el marco nuevo y el total (segundos o metros) con él. */
  onMarco: (marco: MarcoEditado | null, total: number | null) => void;
  className?: string;
}

/** El entreno escrito por bloques, con su marco propuesto o aceptado. */
export function EntrenoConMarco({ texto: escrito, disciplina, zona, nivel, planificado, marco, onMarco, className }: EntrenoConMarcoProps) {
  const disc = isDisciplineCode(disciplina) ? disciplina : null;
  // Sin la cabecera del Libre («Ciclismo · …»): lo escrito es el cuerpo.
  const texto = React.useMemo(() => partirLibre(escrito).cuerpo, [escrito]);
  const principal = React.useMemo(() => (disc ? leerPrincipal(texto, disc) : null), [texto, disc]);
  const propuesta = React.useMemo(
    () => (disc ? proponerMarco({ disciplina: disc, texto, planificado, zona, nivel }) : null),
    [disc, texto, planificado, zona, nivel],
  );
  // Lo planificado al abrir: con el marco quitado la duración es lo leído, y
  // «Marco» vuelve a proponer contra lo que había.
  const [planAlAbrir] = React.useState(planificado);
  const propuestaAlAbrir = React.useMemo(
    () => (disc ? proponerMarco({ disciplina: disc, texto, planificado: planAlAbrir, zona, nivel }) : null),
    [disc, texto, planAlAbrir, zona, nivel],
  );
  const reproponer = propuesta ?? propuestaAlAbrir;
  const guardado = React.useMemo(() => (disc && marco ? marcoDeLoGuardado(marco, disc) : null), [disc, marco]);
  const vista: Marco | null = guardado ?? propuesta;
  const propuesto = marco == null && propuesta != null;
  const vacio = marco != null && marco.antes.length === 0 && marco.despues.length === 0 && !marco.recuperacion;

  const textoConRec = React.useMemo(
    () => (disc && vista?.recuperacion ? principalConMarco(texto, marcoAGuardar(vista), disc) : texto),
    [disc, texto, vista],
  );
  const bloques = React.useMemo(() => (disc && textoConRec.trim() ? entrenoPorBloques(textoConRec, disc) : null), [disc, textoConRec]);

  if (!disc || !principal) return bloques ? <VistaPorBloques entreno={bloques} className={className} /> : null;
  const unidad = principal.unidad;

  /** Avisa con el marco nuevo (filas) y su total. */
  function cambiar(m: Marco | null) {
    if (!principal) return;
    if (m == null) {
      onMarco(null, totalConMarco(principal, reproponer));
      return;
    }
    onMarco(marcoAGuardar(m), totalConMarco(principal, m));
  }
  const base: Marco = vista ?? { unidad, antes: [], recuperacion: null, despues: [] };
  const conFila = (lado: "antes" | "despues", i: number, f: FilaDelMarco | null): Marco => {
    const filas = [...base[lado]];
    if (f) filas[i] = f;
    else filas.splice(i, 1);
    return { ...base, [lado]: filas };
  };
  const total = totalConMarco(principal, vacio ? null : vista);
  const hayMarco = !vacio && vista != null && (vista.antes.length > 0 || vista.despues.length > 0 || vista.recuperacion != null);

  return (
    <div
      data-testid="entreno-con-marco"
      data-estado={propuesto ? "propuesto" : vacio ? "sin-marco" : marco ? "aceptado" : "sin-propuesta"}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      {hayMarco || vacio ? (
        <div className="flex flex-wrap items-center gap-1.5" data-ayuda={propuesto ? "hueco-marco" : undefined}>
          {propuesto ? (
            <>
              <Button type="button" className="min-h-11" onClick={() => cambiar(propuesta)}>
                <Check aria-hidden="true" />
                Aceptar
              </Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => onMarco(MARCO_VACIO, principal.cantidad)}>
                <X aria-hidden="true" />
                Quitar
              </Button>
            </>
          ) : vacio ? (
            reproponer ? (
              <Button type="button" variant="outline" className="min-h-11" onClick={() => cambiar(null)}>
                <Plus aria-hidden="true" />
                Marco
              </Button>
            ) : null
          ) : (
            <>
              {propuesta ? (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => cambiar(null)}>
                  <RotateCcw aria-hidden="true" />
                  Proponer
                </Button>
              ) : null}
              <Button type="button" variant="outline" className="min-h-11" onClick={() => onMarco(MARCO_VACIO, principal.cantidad)}>
                <X aria-hidden="true" />
                Quitar
              </Button>
            </>
          )}
        </div>
      ) : null}

      {!vacio && vista
        ? vista.antes.map((f, i) => (
            <FilaEditable
              key={`a${i}`}
              papel={PAPEL[f.papel]}
              cantidad={f.cantidad}
              zona={f.zona}
              zonas={ZONAS_DE_FILA}
              unidad={unidad}
              propuesta={propuesto}
              onCambia={(c, z) => cambiar(conFila("antes", i, { ...f, cantidad: c, zona: z }))}
              onQuita={() => cambiar(conFila("antes", i, null))}
            />
          ))
        : null}
      {!vacio && vista?.otrasAntes?.map((l, i) => <FilaFija key={`oa${i}`} texto={l} />)}

      {bloques ? (
        <div className={cn(hayMarco && "rounded-md border border-border p-1.5")}>
          <VistaPorBloques entreno={bloques} sinTotal={hayMarco} />
        </div>
      ) : null}

      {!vacio && vista?.recuperacion ? (
        <FilaEditable
          papel={`${PAPEL.recuperacion} ×${principal.huecos}`}
          cantidad={vista.recuperacion.cantidad}
          zona={vista.recuperacion.zona}
          zonas={ZONAS.slice(0, 3)}
          unidad={unidad}
          propuesta={propuesto}
          onCambia={(c, z) => cambiar({ ...base, recuperacion: { cantidad: c, zona: z as RecuperacionDelMarco["zona"] } })}
          onQuita={() => cambiar({ ...base, recuperacion: null })}
        />
      ) : null}

      {!vacio && vista?.otrasDespues?.map((l, i) => <FilaFija key={`od${i}`} texto={l} />)}
      {!vacio && vista
        ? vista.despues.map((f, i) => (
            <FilaEditable
              key={`d${i}`}
              papel={PAPEL[f.papel]}
              cantidad={f.cantidad}
              zona={f.zona}
              zonas={ZONAS_DE_FILA}
              unidad={unidad}
              propuesta={propuesto}
              onCambia={(c, z) => cambiar(conFila("despues", i, { ...f, cantidad: c, zona: z }))}
              onQuita={() => cambiar(conFila("despues", i, null))}
            />
          ))
        : null}

      {hayMarco && total != null ? (
        <div data-testid="total-con-marco" className="flex justify-end border-t border-border pt-1.5 font-mono font-semibold tabular-nums text-foreground">
          {totalEnTexto(total, unidad)}
        </div>
      ) : null}
    </div>
  );
}

function FilaFija({ texto }: { texto: string }) {
  return (
    <div className="flex min-h-11 items-center rounded-sm border-l-4 border-l-border bg-muted/30 px-2 font-mono text-sm text-foreground">{texto}</div>
  );
}

/** Una fila del marco: su papel, la cifra (minutos o metros), la zona y ✕. */
function FilaEditable({
  papel,
  cantidad,
  zona,
  zonas,
  unidad,
  propuesta,
  onCambia,
  onQuita,
}: {
  papel: string;
  cantidad: number;
  zona: ZonaDelMarco;
  zonas: readonly ZonaDelMarco[];
  unidad: "s" | "m";
  propuesta: boolean;
  onCambia: (cantidad: number, zona: ZonaDelMarco) => void;
  onQuita: () => void;
}) {
  const [txt, setTxt] = React.useState(() => cantidadEnTexto(cantidad, unidad));
  // Lo que llega de fuera (Proponer, otro total) manda sobre lo tecleado.
  const [vista, setVista] = React.useState(cantidad);
  if (vista !== cantidad) {
    setVista(cantidad);
    if (leerCantidadDelMarco(txt, unidad) !== cantidad) setTxt(cantidadEnTexto(cantidad, unidad));
  }
  const leido = leerCantidadDelMarco(txt, unidad);
  return (
    <div
      data-fila-marco={papel}
      className={cn(
        "grid min-h-11 min-w-0 grid-cols-[minmax(0,1fr)_5rem_6rem_2.75rem] items-center gap-1.5 rounded-sm border-l-4 bg-muted/30 pl-2",
        BORDE[zona] ?? "border-l-border",
        propuesta && "border-y border-r border-dashed border-y-border border-r-border bg-transparent",
      )}
    >
      <span className="min-w-0 break-words text-sm font-medium leading-tight text-foreground">{papel}</span>
      <Input
        aria-label={`${papel}: ${unidad === "m" ? "metros" : "minutos"}`}
        inputMode={unidad === "m" ? "numeric" : "decimal"}
        className="h-11 text-right font-mono tabular-nums"
        aria-invalid={leido === false || undefined}
        value={txt}
        onChange={(e) => {
          setTxt(e.target.value);
          const v = leerCantidadDelMarco(e.target.value, unidad);
          if (typeof v === "number" && v > 0) onCambia(v, zona);
        }}
      />
      <Select value={zona} onValueChange={(v: string | null) => v && onCambia(typeof leido === "number" && leido > 0 ? leido : cantidad, v as ZonaDelMarco)}>
        <SelectTrigger aria-label={`${papel}: zona`} className="w-full data-[size=default]:h-11">
          <SelectValue>{nombreDeZona(zona)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {zonas.map((z) => (
            <SelectItem key={z} value={z} className="min-h-11">
              {nombreDeZona(z)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="button" variant="ghost" className="size-11" aria-label={`Quitar ${papel.toLowerCase()}`} onClick={onQuita}>
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * El marco en el borrador de un editor: el guardado, el del borrador y si
 * cambió (para «Guardar»). Lo usan el modal del hueco y el panel del atleta.
 */
export function useMarcoDelEditor(inicial: MarcoEditado | null) {
  const [guardado, setGuardado] = React.useState<MarcoEditado | null>(inicial);
  const [marco, setMarco] = React.useState<MarcoEditado | null>(inicial);
  return {
    marco,
    setMarco,
    cambiado: !mismoMarco(marco, guardado),
    alGuardar: () => setGuardado(marco),
    deshacer: () => setMarco(guardado),
  };
}
