"use client";

/**
 * «CÓMO LO HE LEÍDO» — la columna derecha de la ventana «Meter un entreno».
 *
 * Enseña lo leído parte por parte y deja que él lo corrija (su decisión 7 del
 * 20-dic): cambiar el papel de cada parte, elegir la principal (la que va al
 * peldaño), separar una serie de varios bloques y unir partes seguidas. Una
 * principal de varios bloques se pinta con sus bloques y el suave ENTRE ellos
 * (el caso de los 900 m). La lógica vive en `lib/library/ventana-entreno/
 * trozos.ts`; esto solo pinta y avisa de los cambios.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ETIQUETA_ROL, mainZoneOf, type RolSegmento } from "@/lib/workouts/segmentar-sesion";
import type { DisciplineCode } from "@/lib/workouts/parser";
import {
  cambiarPapel,
  elegirPrincipal,
  filasDeLaSerie,
  medir,
  separar,
  unirConElSiguiente,
  type Trozo,
  type Trozos,
} from "@/lib/library/ventana-entreno/trozos";

const PAPELES: RolSegmento[] = ["main", "preparation", "activation", "cooldown"];

const CHIP = "rounded-full border bg-background px-2.5 py-0.5 text-xs tabular-nums";

export function ComoLoHeLeido({
  trozos,
  disciplina,
  zona,
  notas,
  hayTexto,
  leyendoIA,
  onCambio,
  onQueLoLeaLaIA,
  suavesGuardados,
}: {
  /** Los suaves entre bloques que el peldaño ya tiene como pieza (hueco → texto): se pintan desde ahí. */
  suavesGuardados?: ReadonlyMap<number, string>;
  trozos: Trozos;
  disciplina: DisciplineCode;
  zona: string | null;
  notas: string[];
  hayTexto: boolean;
  leyendoIA: boolean;
  onCambio: (t: Trozos) => void;
  onQueLoLeaLaIA: () => void;
}) {
  const principal = trozos.principal !== null ? trozos.trozos[trozos.principal] : null;
  const medida = principal ? medir(principal.texto, disciplina, zona) : null;
  const seguidas = principalesSeguidas(trozos);

  return (
    <section
      aria-label="Cómo lo he leído"
      className="flex min-h-0 flex-col gap-3 overflow-y-auto bg-muted/30 p-5"
      data-testid="lectura-entreno"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-muted-foreground">Cómo lo he leído</span>
        {zona ? <span className={CHIP}>{zona}</span> : null}
        {medida?.enZona ? <span className={CHIP}>{medida.enZona} en zona</span> : null}
        {medida?.suave ? <span className={CHIP}>{medida.suave} suave</span> : null}
        {hayTexto ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="ml-auto h-auto min-h-11 px-0 text-sm"
            onClick={onQueLoLeaLaIA}
            disabled={leyendoIA}
          >
            {leyendoIA ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            {leyendoIA ? "Leyendo…" : "No lo ha leído bien (que lo lea la IA, ≈ 0,001 $)"}
          </Button>
        ) : null}
      </div>

      {!hayTexto ? (
        <p className="text-sm text-muted-foreground">Escribe o pega a la izquierda y aquí lo verás leído.</p>
      ) : null}

      <ol className="flex flex-col gap-2" aria-live="polite">
        {trozos.trozos.map((t, i) => (
          <li key={`${i}-${t.texto}`}>
            <TarjetaDeTrozo
              trozo={t}
              indice={i}
              esPrincipal={i === trozos.principal}
              disciplina={disciplina}
              suavesGuardados={suavesGuardados}
              siguienteUnible={i + 1 < trozos.trozos.length}
              onPapel={(p) => onCambio(cambiarPapel(trozos, i, p))}
              onPrincipal={() => onCambio(elegirPrincipal(trozos, i))}
              onSeparar={() => onCambio(separar(trozos, i, disciplina))}
              onUnir={() => onCambio(unirConElSiguiente(trozos, i, disciplina))}
            />
          </li>
        ))}
      </ol>

      {seguidas ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-900 dark:text-amber-200">
          <span>
            {seguidas.cuantos} bloques en {seguidas.zona} seguidos: suelen ser una sola serie.
          </span>
          <Button
            type="button"
            size="sm"
            className="ml-auto min-h-11"
            onClick={() => {
              let t = trozos;
              for (let k = 1; k < seguidas.cuantos; k++) t = unirConElSiguiente(t, seguidas.desde, disciplina);
              onCambio(t);
            }}
          >
            Unir en una serie
          </Button>
        </div>
      ) : null}

      {notas.map((n) => (
        <p key={n} className="text-sm leading-snug text-muted-foreground">
          {n}
        </p>
      ))}
    </section>
  );
}

function TarjetaDeTrozo({
  trozo,
  indice,
  esPrincipal,
  disciplina,
  suavesGuardados,
  siguienteUnible,
  onPapel,
  onPrincipal,
  onSeparar,
  onUnir,
}: {
  trozo: Trozo;
  indice: number;
  esPrincipal: boolean;
  disciplina: DisciplineCode;
  suavesGuardados?: ReadonlyMap<number, string>;
  siguienteUnible: boolean;
  onPapel: (p: RolSegmento) => void;
  onPrincipal: () => void;
  onSeparar: () => void;
  onUnir: () => void;
}) {
  const filas = esPrincipal ? filasDeLaSerie(trozo, disciplina, suavesGuardados) : [];
  const medida = medir(trozo.texto, disciplina);
  const sobra = trozo.papel === "main" && !esPrincipal;
  return (
    <article
      className={cn(
        "flex flex-col gap-2 rounded-xl border bg-background px-3.5 py-3",
        esPrincipal ? "border-foreground" : "border-border",
      )}
      data-principal={esPrincipal || undefined}
    >
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={`Papel de la parte ${indice + 1}`}
          className="h-9 rounded-lg border bg-background px-2 text-sm pointer-coarse:min-h-11"
          value={trozo.papel ?? ""}
          onChange={(e) => onPapel(e.target.value as RolSegmento)}
        >
          {trozo.papel === null ? (
            <option value="" disabled>
              Sin papel
            </option>
          ) : null}
          {PAPELES.map((p) => (
            <option key={p} value={p}>
              {ETIQUETA_ROL[p]}
            </option>
          ))}
        </select>
        {esPrincipal ? (
          <span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs text-background">Va al peldaño</span>
        ) : null}
        {sobra ? (
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs text-amber-900 dark:text-amber-200">
            No se guarda
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-1.5">
          {sobra ? (
            <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={onPrincipal}>
              Que vaya al peldaño
            </Button>
          ) : null}
          {filas.length > 0 ? (
            <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={onSeparar}>
              Separar bloques
            </Button>
          ) : null}
          {siguienteUnible ? (
            <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={onUnir}>
              Unir con la siguiente
            </Button>
          ) : null}
        </div>
      </div>

      {filas.length > 0 ? (
        <div className="flex flex-col gap-0.5">
          {filas.map((f, k) => (
            <div
              key={k}
              className={cn(
                "flex items-center gap-3 rounded-lg px-2.5",
                f.tipo === "bloque" ? "bg-amber-500/5 py-2" : "py-1 text-muted-foreground",
              )}
            >
              <span className="w-36 shrink-0 text-xs text-muted-foreground" data-pieza={f.pieza || undefined}>
                {f.etiqueta}
                {f.pieza ? " · pieza" : ""}
              </span>
              <code className="min-w-0 break-words font-mono text-sm">{f.texto}</code>
              {f.cantidad ? (
                <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{f.cantidad}</span>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-baseline gap-3">
          <code className="min-w-0 break-words font-mono text-sm">{trozo.texto}</code>
          {medida.enZona ?? medida.suave ? (
            <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
              {medida.enZona ?? medida.suave}
            </span>
          ) : null}
        </div>
      )}

      {trozo.entendida !== "entera" ? (
        <span className="text-sm leading-snug text-amber-700 dark:text-amber-500" data-ambar>
          {trozo.atascoEn ? (
            <>
              No entiendo «<span className="font-mono">{trozo.atascoEn}</span>»
            </>
          ) : (
            "Solo se ha podido leer una parte"
          )}
        </span>
      ) : null}
    </article>
  );
}

/**
 * La primera racha de series principales SEGUIDAS de la misma zona (dos o
 * más): suelen ser una sola serie y se ofrece unirlas. `null` si no hay.
 */
function principalesSeguidas(t: Trozos): { desde: number; cuantos: number; zona: string } | null {
  const zonaDe = (x: Trozo) => (x.papel === "main" ? zonaPrincipal(x.texto) : null);
  for (let i = 0; i < t.trozos.length - 1; i++) {
    const z = zonaDe(t.trozos[i]);
    if (!z) continue;
    let j = i;
    while (j + 1 < t.trozos.length && zonaDe(t.trozos[j + 1]) === z) j++;
    if (j > i) return { desde: i, cuantos: j - i + 1, zona: z };
  }
  return null;
}

/** La zona de una serie (`Z6`) por la regla del segmentador; `null` si no dice zona. */
export function zonaPrincipal(texto: string): string | null {
  const z = mainZoneOf(texto);
  return z && /^Z[1-8]$/.test(z) ? z : null;
}
