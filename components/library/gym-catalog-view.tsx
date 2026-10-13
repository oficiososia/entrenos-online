"use client";

/**
 * GymCatalogView — Biblioteca > Gimnasio.
 *
 * ---------------------------------------------------------------------------
 * QUÉ CAMBIA RESPECTO A LA LISTA DE TARJETAS
 * ---------------------------------------------------------------------------
 * La pantalla de antes contestaba una sola pregunta: «¿cómo se llama este
 * ejercicio?». Un entrenador no abre el catálogo de gimnasio para eso. Abre
 * para: «para esta fase y con este material, ¿qué entra, qué no, y con qué
 * dosis?».
 *
 * Así que la lista de tarjetas se convierte en una TABLA QUE SE MIRA DESDE UNA
 * FASE Y UNA SEMANA, con dos columnas que no son invento:
 *
 *   · PAPEL      — Principal / Accesorio / Suplente / No entra. Es P1-P2-P3
 *                  traducido a lo que significa (quién elige) más el resultado
 *                  real de `pickForPattern`.
 *   · DOSIS      — `4 × 5 · 80 % 1RM · R 2m30`. Sale de `buildStrengthSession`,
 *                  que existe desde 2026-08-07 y no se veía en ninguna pantalla.
 *
 * Las cuatro fases pasan de 62 caracteres de texto repetidos 39 veces a cuatro
 * puntos bajo una cabecera de columna: las palabras aparecen UNA vez, arriba.
 *
 * ---------------------------------------------------------------------------
 * DOS POBLACIONES, Y SIEMPRE SE DICE CUÁL
 * ---------------------------------------------------------------------------
 * «Llevan la fase entre sus fases» no es lo mismo que «elegibles por el motor»
 * ni que «los que la sesión coloca». Los tres números se enseñan juntos en la
 * barra de filtros, porque enseñarlos por separado es exactamente cómo nace un
 * dato parcial servido como el dato.
 *
 * ---------------------------------------------------------------------------
 * LO QUE ESTA PANTALLA NO PROMETE
 * ---------------------------------------------------------------------------
 * · Ningún kilo: `pct_1rm` es un porcentaje de un 1RM que la app no guarda.
 * · Ninguna alta ni baja de ejercicios: el GRANT de columna de la base ya lo
 *   impide, y aquí se dice con palabras en vez de ofrecer un botón muerto.
 * · «La sesión que sale» NO escribe nada: es una lectura del motor. El botón
 *   que prescribe sigue estando en periodización.
 * · La única escritura de toda la pantalla es la de la ficha, y va detrás de un
 *   cartel que dice a quién afecta, qué se rompe (contado) y si se deshace.
 */

import * as React from "react";
import { Camera, Info, Search, SlidersHorizontal, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  STRENGTH_PATTERN_LABELS,
  STRENGTH_PHASES,
  STRENGTH_PHASE_LABELS,
  type StrengthEquipment,
  type StrengthPattern,
  type StrengthPhase,
} from "@/lib/strength/catalog";
import {
  componerVistaGimnasio,
  divergenciasConElCodigo,
  quienElige,
  resumirCatalogo,
  textoDelMotivo,
  codigosSoloEnElCodigo,
  codigosSoloEnLaBase,
  type FilaGimnasio,
  type GrupoGimnasio,
} from "@/lib/strength/gym-screen";
import { STRENGTH_LADDER } from "@/lib/periodization/strength-volume";
import { GYM_EQUIPMENT_FLAGS } from "@/lib/athletes/injuries";
import {
  GymExerciseSheet,
  GymMediaThumb,
  GYM_EQUIPMENT_LABEL,
} from "@/components/library/gym-exercise-sheet";
import { GymCoverageGrid } from "@/components/library/gym-coverage-grid";
import { GymSessionPreview } from "@/components/library/gym-session-preview";
import type {
  GymAtletaResumen,
  GymCatalogSnapshot,
  GymExerciseRow,
} from "@/app/(app)/library/gym-catalog-actions";

/* -------------------------------------------------------------------------- */

interface GymCatalogViewProps {
  snapshot: GymCatalogSnapshot;
}

export function GymCatalogView({ snapshot }: GymCatalogViewProps) {
  const [exercises, setExercises] = React.useState(snapshot.ejercicios);
  const [phase, setPhase] = React.useState<StrengthPhase>("mxs");
  const [stepIndex, setStepIndex] = React.useState(STRENGTH_LADDER.length - 1);
  const [sessionIndexInWeek, setSessionIndexInWeek] = React.useState(0);
  const [material, setMaterial] = React.useState<StrengthEquipment[] | null>(null);
  /** Atleta cuyo material se está mirando, si es que se eligió uno. */
  const [atletaId, setAtletaId] = React.useState<string | null>(null);
  const [patron, setPatron] = React.useState<string | null>(null);
  const [q, setQ] = React.useState("");
  const [soloSinFoto, setSoloSinFoto] = React.useState(false);
  const [soloPorConfirmar, setSoloPorConfirmar] = React.useState(false);
  const [abiertoId, setAbiertoId] = React.useState<number | null>(null);

  const patchExercise = React.useCallback((id: number, patch: Partial<GymExerciseRow>) => {
    setExercises((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }, []);

  const resumen = React.useMemo(() => resumirCatalogo(exercises), [exercises]);
  const divergencias = React.useMemo(() => divergenciasConElCodigo(exercises), [exercises]);
  const soloEnCodigo = React.useMemo(() => codigosSoloEnElCodigo(exercises), [exercises]);
  const soloEnBase = React.useMemo(() => codigosSoloEnLaBase(exercises), [exercises]);

  const vista = React.useMemo(
    () =>
      componerVistaGimnasio(exercises, {
        phase,
        stepIndex,
        sessionIndexInWeek,
        ...(material != null ? { availableEquipment: material } : {}),
      }),
    [exercises, phase, stepIndex, sessionIndexInWeek, material],
  );

  const hayFiltros =
    patron != null || q.trim() !== "" || soloSinFoto || soloPorConfirmar || material != null;

  const gruposFiltrados = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return vista.grupos
      .map((g) => ({
        ...g,
        filas: g.filas.filter((f) => {
          if (patron != null && g.pattern !== patron) return false;
          if (soloSinFoto && f.ex.media_url != null) return false;
          if (soloPorConfirmar && f.fotoPorConfirmar == null) return false;
          if (needle !== "") {
            const heno = `${f.ex.name} ${f.ex.note ?? ""} ${f.ex.code}`.toLowerCase();
            if (!heno.includes(needle)) return false;
          }
          return true;
        }),
      }))
      .filter((g) => g.filas.length > 0);
  }, [vista.grupos, patron, q, soloSinFoto, soloPorConfirmar]);

  const visibles = gruposFiltrados.reduce((n, g) => n + g.filas.length, 0);

  const filaAbierta =
    abiertoId == null
      ? null
      : (vista.grupos.flatMap((g) => g.filas).find((f) => f.ex.id === abiertoId) ?? null);

  const patronesConFilas = vista.grupos.map((g) => g.pattern);

  const atletaElegido =
    atletaId != null && snapshot.atletas.ok
      ? (snapshot.atletas.valor.gimnasio.find((a) => a.id === atletaId) ?? null)
      : null;

  // Cuántos podría elegir el motor SIN restricción de material, para poder decir
  // cuánto cuesta el material de esa persona en vez de solo lo que le queda.
  const elegiblesSinMaterial = React.useMemo(
    () => componerVistaGimnasio(exercises, { phase, stepIndex, sessionIndexInWeek }).poblaciones.elegibles,
    [exercises, phase, stepIndex, sessionIndexInWeek],
  );

  /* ── CATÁLOGO VACÍO DE VERDAD ─────────────────────────────────────── */
  if (exercises.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-muted/20 p-6">
        <h2 className="mb-1.5 flex items-center gap-2 text-base font-medium">
          <Info className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          El catálogo de gimnasio está vacío en esta base
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          La lectura ha ido bien y ha devuelto <span className="text-foreground">cero</span>{" "}
          ejercicios: esto no es un fallo, es que aquí no hay ninguno. Los ejercicios del catálogo
          se siembran por migración (<code>20260807065810_strength_exercise_catalog.sql</code>), no
          desde esta pantalla — si estás en un entorno nuevo, falta correrla.
        </p>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          En <code>lib/strength/catalog.ts</code> hay {soloEnCodigo.length} ejercicios esperando a
          ser sembrados.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ── CABECERA: el diagnóstico en una frase, con números contados ── */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Tienes <span className="tabular-nums text-foreground">{resumen.total}</span> ejercicios. De
          ellos, el motor puede elegir{" "}
          <span className="tabular-nums text-foreground">{resumen.autoPrescribibles}</span>; los
          otros <span className="tabular-nums text-foreground">{resumen.soloAMano}</span> solo entran
          si los pones tú.{" "}
          {snapshot.uso.ok ? (
            snapshot.uso.valor.total === 0 ? (
              <>
                Ahora mismo{" "}
                <span className="text-foreground">ninguno está prescrito en ningún plan</span>, así
                que cambiar cualquier cosa aquí no toca todavía el entreno de nadie.
              </>
            ) : (
              <>
                Hay{" "}
                <span className="tabular-nums text-foreground">{snapshot.uso.valor.total}</span>{" "}
                líneas de sesión de fuerza prescritas que citan este catálogo.
              </>
            )
          ) : (
            <span className="text-destructive">
              No hemos podido contar dónde se usan: {snapshot.uso.motivo} Trátalos como si
              estuvieran prescritos.
            </span>
          )}
        </p>

        <div className="flex shrink-0 flex-wrap gap-2">
          <Cifra n={`${resumen.conMedia}`} de={`/${resumen.total}`} label="con foto o vídeo" />
          {resumen.porConfirmar > 0 ? (
            <Cifra n={`${resumen.porConfirmar}`} label="fotos por confirmar" tono="aviso" />
          ) : null}
          <Cifra
            n={snapshot.uso.ok ? String(snapshot.uso.valor.total) : "?"}
            label={snapshot.uso.ok ? "prescritos hoy" : "sin poder contar"}
            tono={snapshot.uso.ok ? undefined : "error"}
          />
        </div>
      </div>

      {/* ── AVISOS DE ESTADO DEL CATÁLOGO ────────────────────────────── */}
      {divergencias.length > 0 || soloEnCodigo.length > 0 || soloEnBase.length > 0 ? (
        <DivergenciaBanner
          divergencias={divergencias}
          soloEnCodigo={soloEnCodigo}
          soloEnBase={soloEnBase}
        />
      ) : null}

      {/* ── BARRA DE CONTEXTO: se mira desde una fase y una semana ────── */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/25 px-3 py-2.5">
        <span className="text-xs text-muted-foreground">Míralo desde</span>
        <SegmentedGroup>
          {STRENGTH_PHASES.map((p) => (
            <SegmentedItem key={p} active={phase === p} onClick={() => setPhase(p)}>
              {STRENGTH_PHASE_LABELS[p]}
            </SegmentedItem>
          ))}
        </SegmentedGroup>

        <span className="h-5 w-px bg-border" aria-hidden="true" />
        <span className="text-xs text-muted-foreground">semana</span>
        <SegmentedGroup>
          {STRENGTH_LADDER.map((_, i) => (
            <SegmentedItem
              key={i}
              active={stepIndex === i}
              onClick={() => setStepIndex(i)}
              className="w-8 justify-center tabular-nums"
            >
              {i + 1}
            </SegmentedItem>
          ))}
        </SegmentedGroup>

        <span className="text-xs text-muted-foreground">
          → el peldaño de la escalera es{" "}
          <span className="font-mono tabular-nums text-foreground">{vista.peldano.texto}</span>
        </span>

        <span className="h-5 w-px bg-border" aria-hidden="true" />
        <span className="text-xs text-muted-foreground">sesión de la semana</span>
        <SegmentedGroup>
          {[0, 1].map((i) => (
            <SegmentedItem
              key={i}
              active={sessionIndexInWeek === i}
              onClick={() => setSessionIndexInWeek(i)}
              className="w-8 justify-center tabular-nums"
            >
              {i + 1}
            </SegmentedItem>
          ))}
        </SegmentedGroup>

        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar ejercicio…"
              className="h-7 w-52 pl-8 text-xs pointer-coarse:h-11"
              aria-label="Buscar ejercicio"
            />
          </div>
        </div>
      </div>

      <Tabs defaultValue="catalogo">
        <TabsList>
          <TabsTrigger value="catalogo">Catálogo</TabsTrigger>
          <TabsTrigger value="cobertura">Dónde llega</TabsTrigger>
          <TabsTrigger value="sesion">La sesión que sale</TabsTrigger>
        </TabsList>

        {/* ══════════════ CATÁLOGO ══════════════ */}
        <TabsContent value="catalogo" className="flex flex-col gap-3 pt-3">
          {/* Filtros */}
          <div className="flex flex-wrap items-center gap-2">
            <MaterialFilter
              value={material}
              onChange={(v) => {
                setMaterial(v);
                setAtletaId(null);
              }}
              atletas={snapshot.atletas.ok ? snapshot.atletas.valor.gimnasio : []}
              atletasMotivo={snapshot.atletas.ok ? null : snapshot.atletas.motivo}
              atletaId={atletaId}
              onAtleta={(a) => {
                setAtletaId(a.id);
                setMaterial((a.material ?? null) as StrengthEquipment[] | null);
              }}
            />

            <select
              value={patron ?? ""}
              onChange={(e) => setPatron(e.target.value === "" ? null : e.target.value)}
              className="h-7 rounded-md border bg-background px-2 text-xs pointer-coarse:h-11 pointer-coarse:text-base"
              aria-label="Filtrar por patrón"
            >
              <option value="">Patrón: todos</option>
              {patronesConFilas.map((p) => (
                <option key={p} value={p}>
                  {STRENGTH_PATTERN_LABELS[p as StrengthPattern] ?? p}
                </option>
              ))}
            </select>

            <FiltroChip
              active={soloSinFoto}
              onClick={() => setSoloSinFoto((v) => !v)}
              disabled={resumen.total - resumen.conMedia === 0}
            >
              Sin foto ({resumen.total - resumen.conMedia})
            </FiltroChip>

            <FiltroChip
              active={soloPorConfirmar}
              onClick={() => setSoloPorConfirmar((v) => !v)}
              tono="aviso"
              disabled={resumen.porConfirmar === 0}
            >
              Foto por confirmar ({resumen.porConfirmar})
            </FiltroChip>

            {hayFiltros ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs pointer-coarse:h-11"
                onClick={() => {
                  setPatron(null);
                  setQ("");
                  setSoloSinFoto(false);
                  setSoloPorConfirmar(false);
                  setMaterial(null);
                  setAtletaId(null);
                }}
              >
                <X className="size-3.5" aria-hidden="true" />
                Quitar todos los filtros
              </Button>
            ) : null}

            <p className="ml-auto text-xs text-muted-foreground">
              <span className="tabular-nums text-foreground">{vista.poblaciones.llevanLaFase}</span>{" "}
              de {resumen.total} llevan «{STRENGTH_PHASE_LABELS[phase].toLowerCase()}» entre sus
              fases ·{" "}
              <span className="tabular-nums text-foreground">{vista.poblaciones.elegibles}</span> son
              elegibles por el motor · la sesión coloca{" "}
              <span className="tabular-nums text-foreground">{vista.poblaciones.coloca}</span>
            </p>
          </div>

          {/* Qué cuesta el material de esa persona, contado */}
          {atletaElegido ? (
            <p className="rounded-md border border-primary/35 bg-primary/[0.07] px-3 py-2 text-xs leading-relaxed">
              Estás mirando el catálogo con el material de{" "}
              <span className="font-medium">{atletaElegido.nombre}</span>
              {atletaElegido.esDePrueba ? " (atleta de prueba)" : ""}.{" "}
              {atletaElegido.material == null ? (
                <>
                  No tiene material declarado, así que el motor le{" "}
                  <span className="text-foreground">asume gimnasio completo</span> — le prescribiría
                  barra sin saber si la tiene.
                </>
              ) : (
                <>
                  Con{" "}
                  {atletaElegido.material
                    .filter((m) => m !== "ninguno")
                    .map((m) => (GYM_EQUIPMENT_LABEL[m] ?? m).toLowerCase())
                    .join(", ")}{" "}
                  el motor puede elegir{" "}
                  <span className="tabular-nums text-foreground">{vista.poblaciones.elegibles}</span>{" "}
                  para {STRENGTH_PHASE_LABELS[phase].toLowerCase()} en vez de{" "}
                  <span className="tabular-nums text-foreground">{elegiblesSinMaterial}</span>, y la
                  sesión sale de{" "}
                  <span className="tabular-nums text-foreground">{vista.sesion.length}</span>{" "}
                  {vista.sesion.length === 1 ? "ejercicio" : "ejercicios"}
                  {vista.patronesSinLlenar.length > 0
                    ? `, sin ${vista.patronesSinLlenar.map((x) => (STRENGTH_PATTERN_LABELS[x] ?? x).toLowerCase()).join(", ")}`
                    : ""}
                  .
                </>
              )}{" "}
              <span className="text-muted-foreground">
                El material se cambia en su ficha, no aquí.
              </span>
            </p>
          ) : null}

          {/* Tabla */}
          {visibles === 0 ? (
            <SinResultados
              phase={phase}
              patron={patron}
              busqueda={q.trim()}
              material={material}
              onQuitarMaterial={() => {
                setMaterial(null);
                setAtletaId(null);
              }}
              onQuitarTodo={() => {
                setPatron(null);
                setQ("");
                setSoloSinFoto(false);
                setSoloPorConfirmar(false);
                setMaterial(null);
                setAtletaId(null);
              }}
              total={resumen.total}
            />
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[890px]">
                <CabeceraTabla phase={phase} />
                {gruposFiltrados.map((g) => (
                  <GrupoPatron
                    key={g.pattern}
                    grupo={g}
                    phase={phase}
                    onAbrir={setAbiertoId}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Pie: la lista es cerrada, y se dice */}
          <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
            <span className="text-foreground">No se pueden dar de alta ni de baja ejercicios</span>{" "}
            desde aquí, ni hay botón que lo intente: el GRANT de columna de la base solo deja
            escribir nombre, aviso, régimen y foto. Los {resumen.total} son una lista cerrada de
            doctrina que vive en <code>lib/strength/catalog.ts</code>. Si falta un movimiento —la
            cargada, por ejemplo— eso se dice, no se añade.
          </p>
        </TabsContent>

        {/* ══════════════ COBERTURA ══════════════ */}
        <TabsContent value="cobertura" className="pt-4">
          <GymCoverageGrid rows={exercises} />
        </TabsContent>

        {/* ══════════════ LA SESIÓN ══════════════ */}
        <TabsContent value="sesion" className="pt-4">
          <GymSessionPreview vista={vista} phase={phase} atletas={snapshot.atletas} />
        </TabsContent>
      </Tabs>

      <GymExerciseSheet
        fila={filaAbierta}
        faseLabel={STRENGTH_PHASE_LABELS[phase]}
        uso={snapshot.uso}
        divergencias={divergencias.filter((d) => d.code === filaAbierta?.ex.code)}
        onClose={() => setAbiertoId(null)}
        onSaved={patchExercise}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tabla                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Anchos MEDIDOS, no estimados: el área de contenido de la biblioteca a 1280 px
 * de ventana da 973 px útiles (medido en vivo el 2026-08-26 con la barra
 * lateral abierta). La rejilla suma 874 px + 16 de padding = 890, así que entra
 * sin scroll horizontal y le sobran ~83 px que se come la columna del nombre.
 * Por debajo de 890 el contenedor scrolla en horizontal él solo, sin arrastrar
 * la página.
 */
const GRID = "grid grid-cols-[40px_minmax(190px,1fr)_100px_168px_116px_200px] items-center gap-3";

/** Etiqueta de fase partida en dos líneas para la cabecera de la columna. */
const FASE_CABECERA: Record<StrengthPhase, [string, string]> = {
  aa: ["Adapt.", "anatóm."],
  mxs: ["Fuerza", "máxima"],
  conversion: ["Conver-", "sión"],
  mantenimiento: ["Mante-", "nimiento"],
};

function CabeceraTabla({ phase }: { phase: StrengthPhase }) {
  return (
    <div className={`${GRID} items-end border-b px-2 pb-2 pt-3`}>
      <div />
      <Th>Ejercicio</Th>
      <Th>Material</Th>
      <div>
        <Th className="mb-1.5 block">En qué fases entra</Th>
        <div className="grid grid-cols-4">
          {STRENGTH_PHASES.map((p) => (
            <span
              key={p}
              title={STRENGTH_PHASE_LABELS[p]}
              className={`text-center text-[10px] leading-tight ${
                p === phase ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              {FASE_CABECERA[p][0]}
              <br />
              {FASE_CABECERA[p][1]}
            </span>
          ))}
        </div>
      </div>
      <Th>Papel esta semana</Th>
      <Th>Dosis que saldría</Th>
    </div>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={`text-[11px] font-medium uppercase tracking-wider text-muted-foreground ${className ?? ""}`}
    >
      {children}
    </span>
  );
}

function GrupoPatron({
  grupo,
  phase,
  onAbrir,
}: {
  grupo: GrupoGimnasio;
  phase: StrengthPhase;
  onAbrir: (id: number) => void;
}) {
  const label = STRENGTH_PATTERN_LABELS[grupo.pattern as StrengthPattern] ?? grupo.pattern;
  return (
    <section>
      <div className="flex flex-wrap items-baseline gap-2 border-t px-2 pb-1.5 pt-4">
        <h3
          className={`text-xs font-semibold uppercase tracking-wider ${
            grupo.laFaseLoPide ? "" : "text-muted-foreground"
          }`}
        >
          {label}
        </h3>
        <span
          className={`text-xs ${grupo.laFaseLoPide ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400"}`}
        >
          {grupo.laFaseLoPide
            ? grupo.coloca > 0
              ? `${grupo.elegibles} ${grupo.elegibles === 1 ? "elegible" : "elegibles"} para esta fase · la sesión coge 1`
              : `${grupo.elegibles} elegibles y la sesión no coge ninguno: esta fase lo pide y no puede llenarlo`
            : `${grupo.elegibles} ${grupo.elegibles === 1 ? "lleva" : "llevan"} «${STRENGTH_PHASE_LABELS[phase].toLowerCase()}» entre sus fases, pero esta fase no llena ${label.toLowerCase()}: el motor no coloca ninguno.`}
        </span>
      </div>
      <ul>
        {grupo.filas.map((f) => (
          <FilaEjercicio key={f.ex.id} fila={f} phase={phase} label={label} onAbrir={onAbrir} />
        ))}
      </ul>
    </section>
  );
}

function FilaEjercicio({
  fila,
  phase,
  label,
  onAbrir,
}: {
  fila: FilaGimnasio;
  phase: StrengthPhase;
  label: string;
  onAbrir: (id: number) => void;
}) {
  const ex = fila.ex;
  const noEntra = fila.papel.kind === "no-entra";

  return (
    <li>
      <button
        type="button"
        onClick={() => onAbrir(ex.id)}
        className={[
          GRID,
          "w-full rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/50",
          "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
          fila.papel.kind === "principal"
            ? "bg-primary/12 shadow-[inset_2px_0_0_var(--color-primary)]"
            : fila.papel.kind === "accesorio"
              ? "bg-primary/[0.07]"
              : "",
          noEntra ? "opacity-65" : "",
        ].join(" ")}
        aria-label={`Abrir la ficha de ${ex.name}`}
      >
        <GymMediaThumb url={ex.media_url} name={ex.name} aviso={fila.fotoPorConfirmar != null} />

        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{ex.name}</span>
          <span className="block truncate text-[11.5px] text-muted-foreground">
            {ex.note ?? quienElige(ex.priority).largo}
          </span>
        </span>

        <span className="truncate text-xs text-muted-foreground">
          {GYM_EQUIPMENT_LABEL[ex.equipment] ?? ex.equipment}
        </span>

        <span className="grid grid-cols-4 justify-items-center">
          {STRENGTH_PHASES.map((p) => {
            const lleva = ex.phases.includes(p);
            const esLaMirada = p === phase;
            return (
              <span
                key={p}
                title={`${STRENGTH_PHASE_LABELS[p]}: ${lleva ? "sí entra" : "no entra"}`}
                className={[
                  "rounded-full",
                  esLaMirada ? "size-2.5" : "size-1.5",
                  lleva
                    ? esLaMirada
                      ? "bg-primary"
                      : "bg-muted-foreground"
                    : "border border-muted-foreground/45 bg-transparent",
                ].join(" ")}
              />
            );
          })}
        </span>

        <span>
          <PapelBadge fila={fila} phase={phase} label={label} />
        </span>

        <span className="flex min-w-0 items-center gap-1.5">
          {fila.dosis ? (
            <>
              <span
                className={`whitespace-nowrap font-mono text-xs tabular-nums ${
                  fila.dosis.esLaSuya ? "" : "text-muted-foreground"
                }`}
                title={
                  fila.dosis.esLaSuya
                    ? "La dosis que el motor le da a este ejercicio."
                    : "La dosis de la casilla que ocuparía. Misma casilla y mismo régimen que el elegido, así que es literalmente la misma — no una estimación."
                }
              >
                {fila.dosis.texto}
              </span>
              {fila.masPesadoQueElPrincipal ? (
                <span
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-black"
                  title="Más pesado que el principal de esta sesión"
                  aria-label="Más pesado que el principal de esta sesión"
                >
                  !
                </span>
              ) : null}
            </>
          ) : fila.dosisDistintaPorRegimen ? (
            <span className="text-[11.5px] leading-tight text-muted-foreground">
              Otra dosis: va por {ex.regimen}.
            </span>
          ) : (
            <span className="text-[11.5px] text-muted-foreground">
              {fila.papel.kind === "no-entra"
                ? textoDelMotivo(fila.papel.motivo, label, STRENGTH_PHASE_LABELS[phase])
                : "—"}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

function PapelBadge({
  fila,
  phase,
  label,
}: {
  fila: FilaGimnasio;
  phase: StrengthPhase;
  label: string;
}) {
  switch (fila.papel.kind) {
    case "principal":
      return <Badge>Principal</Badge>;
    case "accesorio":
      return <Badge variant="secondary">Accesorio</Badge>;
    case "suplente":
      return (
        <Badge variant="outline" className="text-muted-foreground">
          Suplente · {fila.papel.puesto}.ª
        </Badge>
      );
    case "no-entra":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/45 text-amber-600 dark:text-amber-400"
          title={textoDelMotivo(fila.papel.motivo, label, STRENGTH_PHASE_LABELS[phase])}
        >
          No entra
        </Badge>
      );
  }
}

/* -------------------------------------------------------------------------- */
/* Estados y piezas sueltas                                                    */
/* -------------------------------------------------------------------------- */

function SinResultados({
  phase,
  patron,
  busqueda,
  material,
  onQuitarMaterial,
  onQuitarTodo,
  total,
}: {
  phase: StrengthPhase;
  patron: string | null;
  busqueda: string;
  material: StrengthEquipment[] | null;
  onQuitarMaterial: () => void;
  onQuitarTodo: () => void;
  total: number;
}) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-6">
      <h3 className="mb-1.5 text-sm font-medium">
        Ninguno de los {total} cumple lo que has pedido
      </h3>
      <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
        La lectura fue bien y el catálogo sigue entero: son los filtros los que no dejan nada.
        Estás mirando{" "}
        {patron
          ? `«${(STRENGTH_PATTERN_LABELS[patron as StrengthPattern] ?? patron).toLowerCase()}»`
          : "todos los patrones"}{" "}
        en «{STRENGTH_PHASE_LABELS[phase].toLowerCase()}»
        {material != null
          ? material.length === 0
            ? " con solo peso corporal"
            : ` con solo ${material.map((m) => (GYM_EQUIPMENT_LABEL[m] ?? m).toLowerCase()).join(", ")}`
          : ""}
        {busqueda !== "" ? `, y buscando «${busqueda}»` : ""}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {material != null ? (
          <Button variant="outline" size="sm" onClick={onQuitarMaterial}>
            Quitar el filtro de material
          </Button>
        ) : null}
        <Button variant="outline" size="sm" onClick={onQuitarTodo}>
          Quitar todos los filtros
        </Button>
      </div>
    </div>
  );
}

function DivergenciaBanner({
  divergencias,
  soloEnCodigo,
  soloEnBase,
}: {
  divergencias: ReturnType<typeof divergenciasConElCodigo>;
  soloEnCodigo: string[];
  soloEnBase: string[];
}) {
  const [abierto, setAbierto] = React.useState(false);
  const porCampo = new Map<string, number>();
  for (const d of divergencias) porCampo.set(d.campo, (porCampo.get(d.campo) ?? 0) + 1);

  return (
    <div className="rounded-lg border border-border bg-muted/25 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Info className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Lo que hay en la base no es exactamente lo que dice{" "}
          <code>lib/strength/catalog.ts</code>:{" "}
          {[...porCampo.entries()].map(([campo, n], i) => (
            <React.Fragment key={campo}>
              {i > 0 ? ", " : ""}
              <span className="tabular-nums text-foreground">{n}</span> en {campo}
            </React.Fragment>
          ))}
          {soloEnCodigo.length > 0 ? (
            <>
              , <span className="tabular-nums text-foreground">{soloEnCodigo.length}</span> en el
              código y no en la base
            </>
          ) : null}
          {soloEnBase.length > 0 ? (
            <>
              , <span className="tabular-nums text-foreground">{soloEnBase.length}</span> en la base
              y no en el código
            </>
          ) : null}
          .
        </p>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto h-6 text-xs pointer-coarse:h-11"
          onClick={() => setAbierto((v) => !v)}
        >
          {abierto ? "Ocultar" : "Ver cuáles"}
        </Button>
      </div>
      {abierto ? (
        <div className="mt-2 border-t pt-2">
          <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
            Dos cosas distintas caen aquí: lo que tú editaste desde la pantalla (y el seed volvería
            a pisar) y lo que se corrigió en el código y todavía no está en la base. La corrección
            de las tildes está escrita como migración{" "}
            <code>PROPUESTA_NO_APLICADA_20260826120000_gimnasio_ortografia.sql</code> y{" "}
            <span className="text-foreground">no se ha aplicado</span>.
          </p>
          <ul className="max-h-48 space-y-0.5 overflow-y-auto text-xs">
            {divergencias.map((d, i) => (
              <li key={`${d.code}-${d.campo}-${i}`} className="text-muted-foreground">
                <code className="text-foreground">{d.code}</code> · {d.campo}: «{d.enLaBase}» → «
                {d.enElCodigo}»
              </li>
            ))}
            {soloEnCodigo.map((c) => (
              <li key={`sc-${c}`} className="text-muted-foreground">
                <code className="text-foreground">{c}</code> · está en el código y no en la base
              </li>
            ))}
            {soloEnBase.map((c) => (
              <li key={`sb-${c}`} className="text-muted-foreground">
                <code className="text-foreground">{c}</code> · está en la base y no en el código
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * El bucle que faltaba: el entrenador marca material en `/athletes/[id]` y hasta
 * hoy no veía NUNCA el efecto. Aquí elige a una persona y el catálogo entero se
 * recalcula con SU material — el mismo que usa `availableGymEquipment`.
 */
function MaterialFilter({
  value,
  onChange,
  atletas,
  atletasMotivo,
  atletaId,
  onAtleta,
}: {
  value: StrengthEquipment[] | null;
  onChange: (v: StrengthEquipment[] | null) => void;
  atletas: GymAtletaResumen[];
  atletasMotivo: string | null;
  atletaId: string | null;
  onAtleta: (a: GymAtletaResumen) => void;
}) {
  const atleta = atletas.find((a) => a.id === atletaId) ?? null;
  const etiqueta =
    atleta != null
      ? `Material de ${atleta.nombre.split(" ")[0]}`
      : value == null
        ? "Material: gimnasio completo"
        : value.length === 0
          ? "Material: solo peso corporal"
          : `Material: ${value.length} ${value.length === 1 ? "cosa" : "cosas"}`;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant={value == null ? "secondary" : "default"} size="sm" className="h-7 text-xs pointer-coarse:h-11" />
        }
      >
        <SlidersHorizontal className="size-3.5" aria-hidden="true" />
        {etiqueta}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
          Sin material declarado el motor{" "}
          <span className="text-foreground">asume gimnasio completo</span> y prescribe barra. Marca
          aquí lo que tenga, o mira el catálogo con el material de alguien.
        </p>

        {/* Con el material de un atleta de verdad */}
        <div className="mb-2 border-b pb-2">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Con el material de
          </p>
          {atletasMotivo != null ? (
            <p className="text-[11px] leading-relaxed text-destructive">
              No hemos podido leer la lista de atletas. {atletasMotivo}
            </p>
          ) : atletas.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Ningún atleta tiene el gimnasio activado, así que no hay material de nadie que mirar.
            </p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {atletas.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onAtleta(a)}
                    className={`w-full rounded-md px-1.5 py-1 text-left text-xs transition-colors pointer-coarse:min-h-11 hover:bg-muted ${
                      a.id === atletaId ? "bg-primary/15" : ""
                    }`}
                  >
                    <span className="block">
                      {a.nombre}
                      {a.esDePrueba ? (
                        <span className="ml-1.5 text-[10px] text-muted-foreground">(de prueba)</span>
                      ) : null}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {a.material == null
                        ? "sin material declarado → el motor le asume gimnasio completo"
                        : a.material
                            .filter((m) => m !== "ninguno")
                            .map((m) => (GYM_EQUIPMENT_LABEL[m] ?? m).toLowerCase())
                            .join(", ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          O a mano
        </p>
        <div className="flex flex-col gap-1">
          {GYM_EQUIPMENT_FLAGS.map((f) => {
            const marcado = value != null && value.includes(f.key);
            return (
              <label key={f.key} className="flex items-start gap-2 text-xs pointer-coarse:min-h-11 pointer-coarse:items-center">
                <input
                  type="checkbox"
                  className="mt-0.5 pointer-coarse:size-5"
                  checked={marcado}
                  onChange={(e) => {
                    const base = value ?? [];
                    onChange(
                      e.target.checked
                        ? [...base, f.key]
                        : base.filter((k) => k !== f.key),
                    );
                  }}
                />
                <span>
                  <span className="block">{f.label}</span>
                  <span className="block text-[11px] text-muted-foreground">{f.hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        <div className="mt-2 flex gap-2 border-t pt-2">
          <Button variant="outline" size="sm" className="h-7 text-xs pointer-coarse:h-11" onClick={() => onChange([])}>
            Solo peso corporal
          </Button>
          <Button variant="ghost" size="sm" className="h-7 text-xs pointer-coarse:h-11" onClick={() => onChange(null)}>
            Sin restricción
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FiltroChip({
  active,
  onClick,
  children,
  tono,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  tono?: "aviso";
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={disabled ? "No hay ninguno en este estado." : undefined}
      className={[
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors pointer-coarse:h-11 pointer-coarse:px-3.5",
        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
        "disabled:cursor-not-allowed disabled:opacity-45",
        active
          ? "border-primary bg-primary/15 text-foreground"
          : tono === "aviso"
            ? "border-amber-500/45 text-amber-600 dark:text-amber-400"
            : "border-border text-muted-foreground hover:text-foreground",
      ].join(" ")}
    >
      {tono === "aviso" ? <Camera className="size-3.5" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

function SegmentedGroup({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-1 rounded-lg border bg-background p-0.5">{children}</div>
  );
}

function SegmentedItem({
  active,
  onClick,
  children,
  className,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        "inline-flex h-6 items-center rounded-md px-2.5 text-xs transition-colors pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center",
        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
        active
          ? "bg-primary font-medium text-primary-foreground"
          : "text-muted-foreground hover:text-foreground",
        className ?? "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function Cifra({
  n,
  de,
  label,
  tono,
}: {
  n: string;
  de?: string;
  label: string;
  tono?: "aviso" | "error";
}) {
  return (
    <div
      className={[
        "rounded-md border px-3 py-1.5",
        tono === "aviso"
          ? "border-amber-500/45"
          : tono === "error"
            ? "border-destructive/45"
            : "border-border",
      ].join(" ")}
    >
      <div
        className={[
          "text-xl font-semibold leading-tight tabular-nums",
          tono === "aviso"
            ? "text-amber-600 dark:text-amber-400"
            : tono === "error"
              ? "text-destructive"
              : "",
        ].join(" ")}
      >
        {n}
        {de ? <span className="text-xs text-muted-foreground">{de}</span> : null}
      </div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
    </div>
  );
}
