"use client";

/**
 * editor-de-bloque.tsx — El panel del BLOQUE elegido en el mapa de
 * temporada, siempre a la vista debajo de la rejilla (nada plegado ni en un
 * menú):
 *   · sus límites: semanas (− / +), dividir en dos (eligiendo el primer
 *     trozo), unir con el anterior o el siguiente;
 *   · su nombre u objetivo y sus horas/semana (vacío = hereda);
 *   · la fase sugerida (la guardada o la del motor) como PISTA, con «usarla»;
 *   · la CASILLA de cada deporte con sus palabras: entra / no entra, tipo de
 *     bloque, zona de foco, «sin carga, solo rodajes» y nota; vaciar = en blanco.
 *
 * Cada cambio es un gesto del borrador (`borrador.ts`): nada se guarda aquí.
 */

import * as React from "react";
import { ChevronLeft, ChevronRight, Merge, Minus, Plus, Scissors, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { TRAINING_PHASE_CODES, type TrainingPhaseCode } from "@/lib/periodization/phase-map";
import { STRENGTH_PHASES, STRENGTH_PHASE_LABELS, type StrengthPhase } from "@/lib/strength/catalog";
import { VALID_ZONE_CODES, type ZoneCode } from "@/lib/library/types";
import {
  DEPORTES_DEL_MAPA,
  NOMBRE_DEL_DEPORTE,
  NOTA_MAX,
  OBJETIVO_MAX,
  cambiarSemanas,
  dividirBloque,
  estadoDeCasilla,
  finDeBloque,
  inicioDeBloque,
  nombreDeBloque,
  nombreDeFase,
  ponerCasilla,
  ponerHoras,
  ponerObjetivo,
  textoDeTramo,
  unirConSiguiente,
  usarFaseSugerida,
  type BorradorDelMapa,
  type DeporteDelMapa,
  type Resultado,
} from "@/lib/periodization/mapa-temporada/borrador";
import type { CasillaDeFuerza, CasillaDeResistencia, MapaTemporada } from "@/lib/periodization/mapa-temporada/tipos";

function Chip({
  activo,
  onClick,
  children,
  etiqueta,
}: {
  activo: boolean;
  onClick: () => void;
  children: React.ReactNode;
  etiqueta?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      aria-label={etiqueta}
      className={cn(
        "touch-target inline-flex min-h-8 items-center rounded-full border px-2.5 text-xs font-medium pointer-coarse:min-h-11 pointer-coarse:px-3",
        activo ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

export function EditorDeBloque({
  borrador,
  indice,
  deporte,
  mapa,
  horasDeReferencia,
  onCambio,
  onCerrar,
  onElegir,
  casillasCompletas,
}: {
  borrador: BorradorDelMapa;
  indice: number;
  deporte: DeporteDelMapa | null;
  mapa: MapaTemporada;
  horasDeReferencia: number | null;
  onCambio: (r: Resultado<BorradorDelMapa>) => boolean;
  onCerrar: () => void;
  onElegir: (bloque: number, deporte: DeporteDelMapa | null) => void;
  casillasCompletas: boolean;
}) {
  const b = borrador.bloques[indice];
  // Los campos se reinician al cambiar de bloque (o al deshacer): quien lo
  // pinta le pone `key` con el bloque y sus valores.
  const [primerTrozo, setPrimerTrozo] = React.useState(() => Math.max(1, Math.floor((b?.semanas ?? 2) / 2)));
  const [objetivo, setObjetivo] = React.useState(b?.objetivo ?? "");
  const [horas, setHoras] = React.useState(b?.horas_semana != null ? String(b.horas_semana) : "");
  if (!b) return null;

  const total = borrador.bloques.length;
  const avisosDelBloque = mapa.avisos.filter((a) => a.bloque === indice);

  return (
    <section aria-label={`Bloque ${indice + 1}`} className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-card p-3">
      <header className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Bloque anterior" disabled={indice === 0} onClick={() => onElegir(indice - 1, deporte)}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        <div className="mr-auto flex min-w-0 flex-col">
          <span className="font-medium">
            Bloque {indice + 1} de {total} · {nombreDeBloque(borrador, indice)}
          </span>
          <span className="text-xs text-muted-foreground">{textoDeTramo(inicioDeBloque(borrador, indice), finDeBloque(borrador, indice), b.semanas)}</span>
        </div>
        <Button variant="outline" size="icon" aria-label="Bloque siguiente" disabled={indice >= total - 1} onClick={() => onElegir(indice + 1, deporte)}>
          <ChevronRight aria-hidden="true" />
        </Button>
        <Button variant="ghost" onClick={onCerrar}>
          <X aria-hidden="true" />
          Cerrar
        </Button>
      </header>

      {/* Límites */}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium">Semanas</span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Una semana menos" disabled={b.semanas <= 1} onClick={() => onCambio(cambiarSemanas(borrador, indice, b.semanas - 1))}>
              <Minus aria-hidden="true" />
            </Button>
            <span className="w-10 text-center text-base font-semibold tabular-nums">{b.semanas}</span>
            <Button variant="outline" size="icon" aria-label="Una semana más" onClick={() => onCambio(cambiarSemanas(borrador, indice, b.semanas + 1))}>
              <Plus aria-hidden="true" />
            </Button>
          </div>
          <span className="text-[11px] text-muted-foreground">
            {indice < total - 1 ? "mueve el límite con el siguiente" : "alarga o acorta el plan"}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium">Dividir en dos</span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Primer trozo más corto" disabled={primerTrozo <= 1} onClick={() => setPrimerTrozo((k) => Math.max(1, k - 1))}>
              <Minus aria-hidden="true" />
            </Button>
            <span className="min-w-24 text-center text-sm tabular-nums">
              {primerTrozo} + {Math.max(0, b.semanas - primerTrozo)} sem
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Primer trozo más largo"
              disabled={primerTrozo >= b.semanas - 1}
              onClick={() => setPrimerTrozo((k) => Math.min(b.semanas - 1, k + 1))}
            >
              <Plus aria-hidden="true" />
            </Button>
            <Button variant="outline" disabled={b.semanas < 2} onClick={() => onCambio(dividirBloque(borrador, indice, primerTrozo))}>
              <Scissors aria-hidden="true" />
              Dividir
            </Button>
          </div>
          <span className="text-[11px] text-muted-foreground">el segundo trozo copia las casillas</span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium">Unir</span>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              variant="outline"
              disabled={indice === 0}
              onClick={() => {
                if (onCambio(unirConSiguiente(borrador, indice - 1))) onElegir(indice - 1, deporte);
              }}
            >
              <Merge aria-hidden="true" />
              Con el anterior
            </Button>
            <Button variant="outline" disabled={indice >= total - 1} onClick={() => onCambio(unirConSiguiente(borrador, indice))}>
              <Merge aria-hidden="true" />
              Con el siguiente
            </Button>
          </div>
          <span className="text-[11px] text-muted-foreground">se queda el nombre y las casillas del primero</span>
        </div>
      </div>

      {/* Nombre y horas */}
      <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs font-medium">Nombre u objetivo del bloque</span>
          <Input
            value={objetivo}
            maxLength={OBJETIVO_MAX}
            placeholder={`p. ej. «Duatlón», «Base 1» — vacío: Bloque ${indice + 1}`}
            onChange={(e) => setObjetivo(e.target.value)}
            onBlur={() => {
              if ((b.objetivo ?? "") !== objetivo.trim()) onCambio(ponerObjetivo(borrador, indice, objetivo));
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs font-medium">Horas por semana del bloque</span>
          <Input
            inputMode="decimal"
            value={horas}
            placeholder={horasDeReferencia != null ? `vacío: ${formatNumber(horasDeReferencia, 1)} h (las de siempre)` : "vacío: las de siempre"}
            onChange={(e) => setHoras(e.target.value)}
            onBlur={() => {
              const t = horas.trim().replace(",", ".");
              const v = t === "" ? null : Number(t);
              if (v !== null && !Number.isFinite(v)) {
                setHoras(b.horas_semana != null ? String(b.horas_semana) : "");
                return;
              }
              if (v !== b.horas_semana) onCambio(ponerHoras(borrador, indice, v));
            }}
          />
        </label>
      </div>

      {b.fase_sugerida ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm">
          <span className="mr-auto">
            Fase sugerida para este bloque: <b>{nombreDeFase("natacion", b.fase_sugerida)}</b>
            {b.id ? " (la que tiene guardada; la eligió el motor)" : " (propuesta del motor)"}. Es solo una pista: no está en
            ninguna casilla.
          </span>
          <Button variant="outline" onClick={() => onCambio(usarFaseSugerida(borrador, indice))}>
            Usarla en natación, bici y carrera
          </Button>
        </div>
      ) : null}

      {!casillasCompletas ? (
        <p role="status" className="rounded-md border border-dashed border-amber-500/50 bg-amber-500/5 px-3 py-2 text-xs">
          Falta aplicar un cambio en la base de datos (20261014163000_mapa_temporada_casillas): puedes rellenar las casillas y
          ver la forma, pero al guardar solo se guardarán los bloques, no el tipo, la zona ni «sin carga» de cada deporte.
        </p>
      ) : null}

      {/* Casillas */}
      <div className="grid gap-3 md:grid-cols-2">
        {DEPORTES_DEL_MAPA.map((d) => (
          <EditorDeCasilla
            key={`${d}|${b.clave}|${b.tipos[d]?.nota ?? ""}`}
            deporte={d}
            resaltada={deporte === d}
            casilla={b.tipos[d]}
            onCambio={(c) => onCambio(ponerCasilla(borrador, indice, d, c))}
          />
        ))}
      </div>

      {avisosDelBloque.length > 0 ? (
        <ul className="flex flex-col gap-1 text-xs">
          {avisosDelBloque.map((a, k) => (
            <li key={`${a.codigo}-${k}`} className="rounded bg-amber-500/10 px-2 py-1 text-amber-900 dark:text-amber-100">
              {a.texto}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

const FASES_RESISTENCIA: readonly TrainingPhaseCode[] = TRAINING_PHASE_CODES;

/** La casilla de cualquier deporte, para el formulario (la fase es de resistencia o de fuerza según el deporte). */
type CasillaSuelta = {
  fase?: TrainingPhaseCode | StrengthPhase | null;
  zona_foco?: ZoneCode | null;
  carga?: CasillaDeResistencia["carga"];
  nota?: string | null;
};

function EditorDeCasilla({
  deporte,
  casilla,
  resaltada,
  onCambio,
}: {
  deporte: DeporteDelMapa;
  casilla: CasillaDeResistencia | CasillaDeFuerza | null | undefined;
  resaltada: boolean;
  onCambio: (c: CasillaDeResistencia | CasillaDeFuerza | null | undefined) => void;
}) {
  const tipos = { [deporte]: casilla } as Parameters<typeof estadoDeCasilla>[0];
  const estado = estadoDeCasilla(tipos, deporte);
  const fuerza = deporte === "gimnasio";
  const c = (casilla ?? {}) as CasillaSuelta;
  const [nota, setNota] = React.useState(c.nota ?? "");
  const ref = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (resaltada) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [resaltada]);

  const cambiar = (parcial: Partial<CasillaSuelta>) => onCambio({ ...c, ...parcial } as CasillaDeResistencia | CasillaDeFuerza);

  return (
    <div
      ref={ref}
      className={cn(
        "flex flex-col gap-2 rounded-md border p-2.5",
        resaltada ? "border-primary ring-2 ring-primary/30" : "border-border",
        estado === "no_entra" && "bg-muted/40",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto font-medium">{NOMBRE_DEL_DEPORTE[deporte]}</span>
        <span className="text-xs text-muted-foreground">
          {estado === "no_entra" ? "no entra" : estado === "en_blanco" ? "en blanco (carga aproximada)" : "a mano"}
        </span>
      </div>
      <div role="group" aria-label={`${NOMBRE_DEL_DEPORTE[deporte]}: ¿entra?`} className="flex flex-wrap gap-1.5">
        <Chip activo={estado === "en_blanco"} onClick={() => onCambio(undefined)}>
          En blanco
        </Chip>
        <Chip activo={estado === "a_mano"} onClick={() => (estado === "no_entra" ? onCambio(undefined) : undefined)}>
          A mano
        </Chip>
        <Chip activo={estado === "no_entra"} onClick={() => onCambio(null)}>
          No entra
        </Chip>
      </div>

      {estado !== "no_entra" ? (
        <>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium">Tipo de bloque</span>
            <div className="flex flex-wrap gap-1.5">
              {fuerza
                ? STRENGTH_PHASES.map((f: StrengthPhase) => (
                    <Chip key={f} activo={c.fase === f} onClick={() => cambiar({ fase: c.fase === f ? null : f })}>
                      {STRENGTH_PHASE_LABELS[f]}
                    </Chip>
                  ))
                : FASES_RESISTENCIA.map((f) => (
                    <Chip key={f} activo={c.fase === f} onClick={() => cambiar({ fase: c.fase === f ? null : f })}>
                      {nombreDeFase(deporte, f)}
                    </Chip>
                  ))}
            </div>
          </div>
          {!fuerza ? (
            <>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium">Zona de foco</span>
                <div className="flex flex-wrap gap-1.5">
                  {VALID_ZONE_CODES.map((z: ZoneCode) => (
                    <Chip
                      key={z}
                      activo={c.zona_foco === z}
                      etiqueta={`${z} ${NOMBRE_DEL_DEPORTE[deporte].toLowerCase()}`}
                      onClick={() => cambiar({ zona_foco: c.zona_foco === z ? null : z })}
                    >
                      {z}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Chip activo={c.carga === "sin_carga"} onClick={() => cambiar({ carga: c.carga === "sin_carga" ? null : "sin_carga" })}>
                  Sin carga, solo rodajes
                </Chip>
              </div>
            </>
          ) : null}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium">Nota</span>
            <Textarea
              value={nota}
              maxLength={NOTA_MAX}
              rows={2}
              className="min-h-11"
              placeholder={fuerza ? "p. ej. «2 días, lejos de las series»" : "p. ej. «técnica de viraje», «series en cuesta»"}
              onChange={(e) => setNota(e.target.value)}
              onBlur={() => {
                if ((c.nota ?? "") !== nota.trim()) cambiar({ nota });
              }}
            />
          </label>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          {fuerza
            ? "La fuerza no entra en este bloque."
            : `${NOMBRE_DEL_DEPORTE[deporte]} no entra en este bloque: sus horas pasan a los deportes que sí entran.`}
        </p>
      )}
    </div>
  );
}
