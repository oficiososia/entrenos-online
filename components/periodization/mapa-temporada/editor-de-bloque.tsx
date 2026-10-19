"use client";

/**
 * editor-de-bloque.tsx — Los pop-ups pequeños de la tabla del mapa de
 * temporada (`tabla-del-mapa.tsx`), anclados a la celda que se toca:
 *   · `EditorDeCasilla`: la celda de UN deporte en UN bloque — tipo de
 *     bloque, zona de foco (una o VARIAS: cada zona se pone y se quita por
 *     separado, `alternarZonaDeFoco`), «sin carga», «no entra» y nota. Elegir
 *     algo ya lo deja puesto; tocar otra vez lo elegido lo quita; «Vaciar» la
 *     deja en blanco. Los tres estados del modelo (`TiposDeBloque`) se deducen.
 *     Si la casilla está en blanco y lo puesto en el bloque deja deducir su
 *     zona (`casilla-deducida.ts`), esa zona sale PROPUESTA (borde de
 *     puntos): tocarla la pone como cualquier otra.
 *   · `EditorDeBloque`: la celda de la fila «Bloque» — semanas (mueve el
 *     límite), DESCARGA (sin descarga, 2+1, 3+1, 4+1 o la del grupo:
 *     `descargas.ts`) y su PORCENTAJE (las horas de la descarga respecto a la
 *     media de las de carga: 60-90 %, con el de su ciclo marcado por defecto;
 *     tocar el elegido vuelve al defecto, `factor-de-descarga.ts`), nombre,
 *     horas por semana, dividir, unir y la fase sugerida;
 *   · `EditorDeHorasDeSemana`: la celda «Horas» de UNA semana — sus horas a
 *     mano (`ponerHorasDeSemana`, `horas-a-mano.ts`); vacío = lo calculado.
 *
 * Cada cambio es un gesto del borrador (`borrador.ts`): nada se guarda aquí.
 * Los textos se confirman al salir del campo, con Intro o al cerrar el pop-up.
 */

import * as React from "react";
import { Merge, Minus, Plus, Scissors } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";
import { TRAINING_PHASE_CODES, type TrainingPhaseCode } from "@/lib/periodization/phase-map";
import { STRENGTH_PHASES, STRENGTH_PHASE_LABELS, type StrengthPhase } from "@/lib/strength/catalog";
import { VALID_ZONE_CODES, type ZoneCode } from "@/lib/library/types";
import {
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
  ponerHoras,
  ponerFactorDescarga,
  ponerObjetivo,
  ponerPatron,
  alternarSemana,
  textoDeTramo,
  unirConSiguiente,
  usarFaseSugerida,
  type BorradorDelMapa,
  type DeporteDelMapa,
  type Resultado,
} from "@/lib/periodization/mapa-temporada/borrador";
import { PATRONES_EN_PANTALLA, esSemanaDeDescarga, textoDelPatron } from "@/lib/periodization/mapa-temporada/descargas";
import {
  PORCENTAJES_DE_DESCARGA,
  factorDeDescargaPorDefecto,
  porcentajeDeFactor,
} from "@/lib/periodization/factor-de-descarga";
import { microcycleTypeLabel } from "@/lib/periodization/microcycle-type-label";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";
import { CLASE_TIPO_DE_SEMANA, LETRA_TIPO_DE_SEMANA } from "../estilo-tabla-de-semanas";
import type { CasillaDeFuerza, CasillaDeResistencia } from "@/lib/periodization/mapa-temporada/tipos";
import { alternarZonaDeFoco, zonasDeFoco, type ZonasDeFoco } from "@/lib/periodization/mapa-temporada/zonas-de-foco";

export function Chip({
  activo,
  onClick,
  children,
  etiqueta,
  className,
  propuesta = false,
}: {
  activo: boolean;
  onClick: () => void;
  children: React.ReactNode;
  etiqueta?: string;
  className?: string;
  /** Propuesta (lo deducido de lo puesto), aún no elegida. */
  propuesta?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      aria-label={etiqueta}
      data-propuesta={propuesta && !activo ? "" : undefined}
      className={cn(
        "inline-flex min-h-8 items-center rounded border px-2 text-xs font-medium pointer-coarse:min-h-11 pointer-coarse:px-2.5",
        activo
          ? "border-primary bg-primary/10 text-primary"
          : propuesta
            ? "border-dashed border-primary/70 bg-background italic text-primary hover:bg-muted"
            : "border-border bg-background hover:bg-muted",
        className,
      )}
    >
      {children}
    </button>
  );
}

/**
 * Un texto que se confirma al salir del campo, con Intro o al desmontarse (el
 * pop-up se cierra tocando fuera): nunca se pierde lo escrito.
 */
export function useTextoConfirmable(inicial: string, confirmar: (v: string) => void) {
  const [valor, setValor] = React.useState(inicial);
  /** Lo escrito y aún no confirmado (null = nada pendiente). Solo se toca en eventos y efectos. */
  const pendiente = React.useRef<string | null>(null);
  const confirmarRef = React.useRef(confirmar);
  React.useLayoutEffect(() => {
    confirmarRef.current = confirmar;
  });
  const escribir = (v: string) => {
    setValor(v);
    pendiente.current = v !== inicial ? v : null;
  };
  const confirmarYa = React.useCallback(() => {
    const v = pendiente.current;
    if (v == null) return;
    pendiente.current = null;
    confirmarRef.current(v);
  }, []);
  /** Deja el campo en `v` sin confirmar nada (cuando otro gesto ya lo cambió). */
  const reiniciar = React.useCallback((v: string) => {
    pendiente.current = null;
    setValor(v);
  }, []);
  React.useEffect(() => () => confirmarYa(), [confirmarYa]);
  return { valor, setValor: escribir, confirmarYa, reiniciar };
}

const FILA = "flex flex-col gap-1";
const ETIQUETA = "text-[11px] font-medium uppercase tracking-wider text-foreground/70";

/** La casilla de cualquier deporte, para el formulario (la fase es de resistencia o de fuerza según el deporte). */
type CasillaSuelta = {
  fase?: TrainingPhaseCode | StrengthPhase | null;
  zona_foco?: ZonasDeFoco | null;
  carga?: CasillaDeResistencia["carga"];
  nota?: string | null;
};

export function EditorDeCasilla({
  deporte,
  titulo,
  casilla,
  onCambio,
  casillasCompletas,
  zonaPropuesta = null,
  derivada = null,
  onAbrirMiniSemana,
}: {
  deporte: DeporteDelMapa;
  /** El bloque: «Base 1 · 3 nov – 30 nov». */
  titulo: string;
  casilla: CasillaDeResistencia | CasillaDeFuerza | null | undefined;
  onCambio: (c: CasillaDeResistencia | CasillaDeFuerza | null | undefined) => void;
  casillasCompletas: boolean;
  /** La zona (o zonas) deducida de lo puesto, para una casilla en blanco (`casilla-deducida.ts`). */
  zonaPropuesta?: readonly ZoneCode[] | null;
  /**
   * La zona de foco y «sin carga» DERIVADAS de la mini semana del bloque
   * (`mini-semana-del-mapa.ts`): la casilla las pinta sin gesto, y tocarlas abre
   * la mini semana (`onAbrirMiniSemana`). `null` = el bloque no la tiene (o el
   * deporte no tiene sesiones en ella): la zona se edita aquí, como siempre.
   */
  derivada?: { zonas: readonly ZoneCode[]; sinCarga: boolean } | null;
  onAbrirMiniSemana?: () => void;
}) {
  const tipos = { [deporte]: casilla } as Parameters<typeof estadoDeCasilla>[0];
  const estado = estadoDeCasilla(tipos, deporte);
  const fuerza = deporte === "gimnasio";
  const c = (casilla ?? {}) as CasillaSuelta;
  const zonas = zonasDeFoco(c.zona_foco);
  const cambiar = (parcial: Partial<CasillaSuelta>) => onCambio({ ...c, ...parcial } as CasillaDeResistencia | CasillaDeFuerza);
  const nota = useTextoConfirmable(c.nota ?? "", (v) => cambiar({ nota: v }));

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{NOMBRE_DEL_DEPORTE[deporte]}</span>
        <span className="truncate text-xs text-muted-foreground">{titulo}</span>
      </div>
      <div className={FILA}>
        <span className={ETIQUETA}>Tipo</span>
        <div className="flex flex-wrap gap-1">
          {fuerza
            ? STRENGTH_PHASES.map((f: StrengthPhase) => (
                <Chip key={f} activo={c.fase === f} onClick={() => cambiar({ fase: c.fase === f ? null : f })}>
                  {STRENGTH_PHASE_LABELS[f]}
                </Chip>
              ))
            : TRAINING_PHASE_CODES.map((f) => (
                <Chip key={f} activo={c.fase === f} onClick={() => cambiar({ fase: c.fase === f ? null : f })}>
                  {nombreDeFase(deporte, f)}
                </Chip>
              ))}
        </div>
      </div>
      {!fuerza && derivada ? (
        derivada.zonas.length > 0 || derivada.sinCarga ? (
          <div className={FILA}>
            <span className={ETIQUETA}>Zona</span>
            <div className="flex flex-wrap gap-1" data-derivada="">
              {derivada.zonas.map((z) => (
                <Chip
                  key={z}
                  activo
                  etiqueta={`${z} ${NOMBRE_DEL_DEPORTE[deporte].toLowerCase()}`}
                  className="justify-center pointer-coarse:min-w-11"
                  onClick={() => onAbrirMiniSemana?.()}
                >
                  {z}
                </Chip>
              ))}
              {derivada.sinCarga ? (
                <Chip activo onClick={() => onAbrirMiniSemana?.()}>
                  Sin carga
                </Chip>
              ) : null}
            </div>
          </div>
        ) : null
      ) : null}
      {!fuerza && !derivada ? (
        <>
          <div className={FILA}>
            <span className={ETIQUETA}>Zona</span>
            <div className="flex flex-wrap gap-1">
              {VALID_ZONE_CODES.map((z: ZoneCode) => (
                <Chip
                  key={z}
                  activo={zonas.includes(z)}
                  propuesta={estado === "en_blanco" && (zonaPropuesta?.includes(z) ?? false)}
                  etiqueta={`${z} ${NOMBRE_DEL_DEPORTE[deporte].toLowerCase()}`}
                  className="justify-center pointer-coarse:min-w-11"
                  onClick={() => cambiar({ zona_foco: alternarZonaDeFoco(c.zona_foco, z) })}
                >
                  {z}
                </Chip>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            <Chip activo={c.carga === "sin_carga"} onClick={() => cambiar({ carga: c.carga === "sin_carga" ? null : "sin_carga" })}>
              Sin carga
            </Chip>
          </div>
        </>
      ) : null}
      <label className={FILA}>
        <span className={ETIQUETA}>Nota</span>
        <Textarea
          value={nota.valor}
          maxLength={NOTA_MAX}
          rows={2}
          className="min-h-11 text-sm"
          onChange={(e) => nota.setValor(e.target.value)}
          onBlur={nota.confirmarYa}
        />
      </label>
      <div className="flex flex-wrap gap-1.5 border-t border-border pt-2">
        <Chip
          activo={estado === "no_entra"}
          onClick={() => {
            nota.reiniciar("");
            onCambio(estado === "no_entra" ? undefined : null);
          }}
        >
          No entra
        </Chip>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto pointer-coarse:min-h-11"
          disabled={estado === "en_blanco" && !c.nota && !nota.valor}
          onClick={() => {
            nota.reiniciar("");
            onCambio(undefined);
          }}
        >
          Vaciar
        </Button>
      </div>
      {!casillasCompletas ? (
        <p role="status" className="text-xs text-amber-800 dark:text-amber-200">
          Falta la migración 20261014163000: al guardar no se guarda esta casilla.
        </p>
      ) : null}
    </div>
  );
}

export function EditorDeBloque({
  borrador,
  indice,
  horasDeReferencia,
  cicloPorDefecto,
  semanas,
  avisos,
  onCambio,
  onElegir,
}: {
  borrador: BorradorDelMapa;
  indice: number;
  horasDeReferencia: number | null;
  /** N del ciclo del dueño (N+1: el del grupo, o el del atleta); null = la cadencia por fase de siempre. */
  cicloPorDefecto: number | null;
  /** Sus semanas con el tipo que sale ahora (C/I/D…) y si están puestas a mano. */
  semanas: ReadonlyArray<{ lunes: string; tipo: MicrocycleType | null; aMano: boolean }>;
  avisos: string[];
  onCambio: (r: Resultado<BorradorDelMapa>) => boolean;
  /** Tras unir con el anterior, el pop-up pasa al bloque que queda. */
  onElegir: (bloque: number) => void;
}) {
  const b = borrador.bloques[indice];
  const [primerTrozo, setPrimerTrozo] = React.useState(() => Math.max(1, Math.floor((b?.semanas ?? 2) / 2)));
  const objetivo = useTextoConfirmable(b?.objetivo ?? "", (v) => onCambio(ponerObjetivo(borrador, indice, v)));
  const horas = useTextoConfirmable(b?.horas_semana != null ? String(b.horas_semana) : "", (v) => {
    const t = v.trim().replace(",", ".");
    const n = t === "" ? null : Number(t);
    if (n !== null && !Number.isFinite(n)) return;
    onCambio(ponerHoras(borrador, indice, n));
  });
  if (!b) return null;
  const total = borrador.bloques.length;
  // Las cargas del primer ciclo del bloque (las semanas antes de su primera
  // descarga): deciden el porcentaje por defecto. Sin descarga, no hay qué ajustar.
  const primeraDescarga = semanas.findIndex((s) => esSemanaDeDescarga(s.tipo));
  const pctPorDefecto = primeraDescarga >= 0 ? porcentajeDeFactor(factorDeDescargaPorDefecto(primeraDescarga)) : null;
  const pctElegido = b.factor_descarga != null ? porcentajeDeFactor(b.factor_descarga) : null;
  const pctActivo = pctElegido ?? pctPorDefecto;
  const intro = (confirmar: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") confirmar();
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col">
        <span className="font-medium">{nombreDeBloque(borrador, indice)}</span>
        <span className="text-xs text-muted-foreground">{textoDeTramo(inicioDeBloque(borrador, indice), finDeBloque(borrador, indice), b.semanas)}</span>
      </div>

      <div>
        <div className={FILA}>
          <span className={ETIQUETA}>Semanas</span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Una semana menos" disabled={b.semanas <= 1} onClick={() => onCambio(cambiarSemanas(borrador, indice, b.semanas - 1))}>
              <Minus aria-hidden="true" />
            </Button>
            <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums">{b.semanas}</span>
            <Button variant="outline" size="icon" aria-label="Una semana más" onClick={() => onCambio(cambiarSemanas(borrador, indice, b.semanas + 1))}>
              <Plus aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <div className={FILA}>
        <span className={ETIQUETA}>Descarga</span>
        <div role="radiogroup" aria-label="Descarga" className="flex flex-wrap gap-1">
          <Chip activo={b.patron == null} onClick={() => onCambio(ponerPatron(borrador, indice, null))}>
            {cicloPorDefecto != null ? `Ciclo ${cicloPorDefecto}+1` : "Por fase"}
          </Chip>
          {[...PATRONES_EN_PANTALLA, ...(b.patron && !PATRONES_EN_PANTALLA.includes(b.patron) ? [b.patron] : [])].map((p) => (
            <Chip key={p} activo={b.patron === p} onClick={() => onCambio(ponerPatron(borrador, indice, b.patron === p ? null : p))}>
              {textoDelPatron(p)}
            </Chip>
          ))}
        </div>
      </div>

      {pctPorDefecto != null ? (
        <div className={FILA}>
          <span className={ETIQUETA}>% descarga</span>
          <div role="radiogroup" aria-label="Porcentaje de la descarga" className="flex flex-wrap gap-1">
            {[...PORCENTAJES_DE_DESCARGA, ...(pctActivo != null && !(PORCENTAJES_DE_DESCARGA as readonly number[]).includes(pctActivo) ? [pctActivo] : [])].map((p) => (
              <Chip
                key={p}
                activo={pctActivo === p}
                etiqueta={`Descarga al ${p} %${p === pctPorDefecto ? " (por defecto)" : ""}`}
                className={cn("justify-center min-w-11 min-h-11 tabular-nums", p === pctPorDefecto && "font-semibold")}
                onClick={() =>
                  onCambio(ponerFactorDescarga(borrador, indice, pctActivo === p || p === pctPorDefecto ? null : p / 100))
                }
              >
                {p}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}

      <div className={FILA}>
        <span className={ETIQUETA}>Tipo de semana</span>
        <div className="flex flex-wrap gap-1">
          {semanas.map((s) => (
            <button
              key={s.lunes}
              type="button"
              disabled={!s.tipo}
              aria-label={`Semana del ${formatShortDate(s.lunes)}: ${(microcycleTypeLabel(s.tipo) ?? "—").toLowerCase()}`}
              onClick={() => onCambio(alternarSemana(borrador, s.lunes, esSemanaDeDescarga(s.tipo)))}
              className={cn(
                "flex min-h-8 min-w-11 flex-col items-center justify-center rounded border border-border px-1 font-mono text-[10px] leading-tight pointer-coarse:min-h-11",
                s.tipo ? CLASE_TIPO_DE_SEMANA[s.tipo] : "text-muted-foreground",
                s.aMano && "underline decoration-2 underline-offset-2",
              )}
            >
              <span className="text-xs font-semibold">{s.tipo ? LETRA_TIPO_DE_SEMANA[s.tipo] : "·"}</span>
              <span>{Number(s.lunes.slice(8))}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2">
        <label className={FILA}>
          <span className={ETIQUETA}>Nombre</span>
          <Input
            value={objetivo.valor}
            maxLength={OBJETIVO_MAX}
            placeholder={`Bloque ${indice + 1}`}
            onChange={(e) => objetivo.setValor(e.target.value)}
            onBlur={objetivo.confirmarYa}
            onKeyDown={intro(objetivo.confirmarYa)}
          />
        </label>
        <label className={FILA}>
          <span className={ETIQUETA}>Horas/sem</span>
          <Input
            inputMode="decimal"
            value={horas.valor}
            placeholder={horasDeReferencia != null ? formatNumber(horasDeReferencia, 1) : ""}
            onChange={(e) => horas.setValor(e.target.value)}
            onBlur={horas.confirmarYa}
            onKeyDown={intro(horas.confirmarYa)}
          />
        </label>
      </div>

      <div className={FILA}>
        <span className={ETIQUETA}>Dividir</span>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Primer trozo más corto" disabled={primerTrozo <= 1} onClick={() => setPrimerTrozo((k) => Math.max(1, k - 1))}>
            <Minus aria-hidden="true" />
          </Button>
          <span className="min-w-16 text-center font-mono text-xs tabular-nums">
            {primerTrozo} + {Math.max(0, b.semanas - primerTrozo)}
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
          <Button variant="outline" className="ml-auto" disabled={b.semanas < 2} onClick={() => onCambio(dividirBloque(borrador, indice, primerTrozo))}>
            <Scissors aria-hidden="true" />
            Dividir
          </Button>
        </div>
      </div>

      <div className={FILA}>
        <span className={ETIQUETA}>Unir</span>
        <div className="flex gap-1">
          <Button
            variant="outline"
            className="flex-1"
            disabled={indice === 0}
            onClick={() => {
              if (onCambio(unirConSiguiente(borrador, indice - 1))) onElegir(indice - 1);
            }}
          >
            <Merge aria-hidden="true" />
            Anterior
          </Button>
          <Button variant="outline" className="flex-1" disabled={indice >= total - 1} onClick={() => onCambio(unirConSiguiente(borrador, indice))}>
            <Merge aria-hidden="true" />
            Siguiente
          </Button>
        </div>
      </div>

      {b.fase_sugerida ? (
        <div className="flex items-center gap-2 border-t border-border pt-2 text-sm">
          <span className="mr-auto">
            Fase sugerida: <b>{nombreDeFase("natacion", b.fase_sugerida)}</b>
          </span>
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => onCambio(usarFaseSugerida(borrador, indice))}>
            Usarla
          </Button>
        </div>
      ) : null}

      {avisos.length > 0 ? (
        <ul className="flex flex-col gap-1 border-t border-border pt-2 text-xs text-amber-900 dark:text-amber-100">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Las horas de UNA semana (la celda «Horas»): un campo numérico que se
 * confirma al salir, con Intro (y cierra) o al cerrar el pop-up. Vacío = lo
 * calculado (`onCambio(null)`).
 */
export function EditorDeHorasDeSemana({
  lunes,
  horas,
  calculadas,
  onCambio,
  onCerrar,
}: {
  lunes: string;
  /** Las puestas a mano (null = ninguna). */
  horas: number | null;
  /** Lo que sale ahora en la celda: va de pista en el campo vacío. */
  calculadas: number | null;
  onCambio: (horas: number | null) => void;
  onCerrar?: () => void;
}) {
  const campo = useTextoConfirmable(horas != null ? String(horas).replace(".", ",") : "", (v) => {
    const t = v.trim().replace(",", ".");
    const n = t === "" ? null : Number(t);
    if (n !== null && !Number.isFinite(n)) return;
    onCambio(n);
  });
  return (
    <label className={FILA}>
      <span className={ETIQUETA}>Horas · {formatShortDate(lunes)}</span>
      <Input
        autoFocus
        inputMode="decimal"
        aria-label={`Horas de la semana del ${formatShortDate(lunes)}`}
        className="min-h-11 font-mono tabular-nums"
        value={campo.valor}
        placeholder={calculadas != null ? formatNumber(calculadas, 1) : ""}
        onChange={(e) => campo.setValor(e.target.value)}
        onBlur={campo.confirmarYa}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          campo.confirmarYa();
          onCerrar?.();
        }}
      />
    </label>
  );
}
