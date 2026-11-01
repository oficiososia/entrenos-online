"use client";

/**
 * EL PANEL DE CALENTAMIENTOS — dos estantes, y la ficha enseña la pieza.
 *
 * Sustituye a `LibraryTemplatesGrid` en las pestañas de Calentamientos y de
 * Vueltas a la calma. Lo que cambia respecto de aquella rejilla, y por qué:
 *
 *  1. **DOS ESTANTES.** «Enteros» (varias series encadenadas) y «Series
 *     sueltas» (una sola). El catálogo no está mal medido, está mal MEZCLADO:
 *     mirando solo los enteros la mediana es la suya, y lo que la hundía eran
 *     los ingredientes compartiendo estantería. Ninguna pieza se borra ni se
 *     fusiona — la regla vive en `lib/library/estantes-de-calentamiento.ts`.
 *  2. **LA FICHA ENSEÑA LAS SERIES, NO EL NOMBRE.** 95 de 112 nombres repiten
 *     literal el texto de su propia serie (los escribió un script). El nombre
 *     solo se pinta si lo escribió él.
 *  3. **«NO LLEGA AL RELOJ»** donde falta la medida, en vez de «Sin objetivo»:
 *     lo primero dice la consecuencia, lo segundo dice el estado interno.
 *  4. **SE BUSCA POR FORMA Y TAMAÑO**, no por nombre — porque no hay nombres.
 *
 * NO ESCRIBE NADA. Las dos únicas escrituras que se alcanzan desde aquí están
 * detrás de su clic y con su cartel: colgar la pieza en bloques (que delega en
 * `aplicarReparto`, el mismo camino que `/library/reparto`) y guardar un
 * calentamiento generado.
 */

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Flame,
  Layers,
  Link2,
  Search,
  Snowflake,
  Sparkles,
  Tag,
  Wand2,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import {
  etiquetaDeRol,
  lecturasDelEstante,
  llevaActivacion,
  llevaTecnica,
  medidaDePieza,
  nombreDeLaPieza,
  pasaElFiltro,
  repartirEnEstantes,
  type FiltroDeBusqueda,
  type PiezaDelEstante,
} from "@/lib/library/estantes-de-calentamiento";
import { ColgarEnBloquesDialog } from "@/components/library/colgar-en-bloques-dialog";
import { TresVariantesDialog } from "@/components/library/tres-variantes-dialog";
import { GenerarCalentamientoSheet } from "@/components/library/generar-calentamiento-sheet";
import { ComoQuedaLaSesionDialog } from "@/components/library/como-queda-la-sesion-dialog";
import { TitulosSemanticosDialog } from "@/components/library/titulos-semanticos-dialog";
import { isDisciplineCode } from "@/lib/workouts/codigos";

/* ========================================================================== */
/* Props                                                                      */
/* ========================================================================== */

export interface WarmupShelvesPanelProps {
  tipo: "warmup" | "cooldown";
  /** Código de la disciplina que se está mirando. */
  disciplina: string;
  piezas: PiezaDelEstante[];
  /** Fallos de lectura, si los hubo. Se pintan como error, nunca como vacío. */
  fallosDeLectura: string[];
  /**
   * La banda del tamaño para esta disciplina, si la hay. Sin ella el filtro de
   * tamaño se apaga: juzgar «se queda corta» sin banda sería inventar el criterio.
   */
  banda: { min: number; max: number; objetivo: number } | null;
  unidad: "m" | "s";
}

function acento(code: string): string {
  switch (code) {
    case "natacion":
      return "border-l-discipline-natacion";
    case "ciclismo":
      return "border-l-discipline-ciclismo";
    case "carrera":
      return "border-l-discipline-carrera";
    default:
      return "border-l-border";
  }
}

/** La medida, en la unidad que la pieza declara. */
function medidaEnTexto(p: PiezaDelEstante): string | null {
  const m = medidaDePieza(p);
  if (!m.hayMedida) return null;
  if (m.metros != null) return formatVolume(m.metros);
  if (m.segundos != null) return formatDuration(m.segundos);
  return null;
}

/* ========================================================================== */
/* La ficha                                                                   */
/* ========================================================================== */

interface FichaProps {
  pieza: PiezaDelEstante;
  tipo: "warmup" | "cooldown";
  /** `true` cuando esta serie suelta ya vive dentro de un calentamiento entero. */
  yaViveDentro: boolean;
  onColgar: (p: PiezaDelEstante) => void;
  onVariantes: (p: PiezaDelEstante) => void;
  onComoQueda: (p: PiezaDelEstante) => void;
}

function Ficha({
  pieza,
  tipo,
  yaViveDentro,
  onColgar,
  onVariantes,
  onComoQueda,
}: FichaProps) {
  const nombre = nombreDeLaPieza(pieza.nombreGuardado, pieza.series);
  const medida = medidaDePieza(pieza);
  const texto = medidaEnTexto(pieza);
  const Icono = tipo === "warmup" ? Flame : Snowflake;

  return (
    <article
      className={cn(
        "flex h-full flex-col gap-2 rounded-lg border border-border bg-card p-3",
        "border-l-[3px]",
        acento(pieza.discCode),
      )}
    >
      {/* ── Cabecera: lo que la pieza ES, en una línea ── */}
      <div className="flex flex-wrap items-center gap-1.5">
        {isDisciplineCode(pieza.discCode) ? (
          <DisciplineBadge code={pieza.discCode} size="sm" showLabel={false} />
        ) : null}
        {/* La cuenta de series SIEMPRE, también cuando es una: «1 serie» es
            información, no un hueco. La insignia vieja solo salía con 2+. */}
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          <Layers aria-hidden className="size-3" />
          {pieza.series.length}{" "}
          {pieza.series.length === 1 ? "serie" : "series"}
        </span>
        {texto ? (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {texto}
          </span>
        ) : null}
        {llevaTecnica(pieza) ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            Técnica
          </span>
        ) : null}
        {llevaActivacion(pieza) ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            Activación
          </span>
        ) : null}
        <Icono aria-hidden className="ml-auto size-3.5 text-muted-foreground" />
      </div>

      {/* ── EL NOMBRE, solo si lo escribió él ──
          Si no, la pieza se identifica por sus series, que es lo que la
          distingue de verdad. No se pinta un hueco ni un «sin nombre». */}
      {nombre.esSuyo && nombre.texto ? (
        <p className="text-sm font-semibold text-foreground">{nombre.texto}</p>
      ) : null}

      {/* ── LAS SERIES, numeradas y con su medida ── */}
      {pieza.series.length === 0 ? (
        <p className="rounded border border-dashed px-2 py-1.5 text-xs text-muted-foreground">
          Esta pieza no tiene ninguna serie guardada.
        </p>
      ) : (
        <ol className="flex flex-col gap-1">
          {pieza.series.map((s, i) => {
            const rol = etiquetaDeRol(s.rol);
            const cuanto =
              s.metros != null && s.metros > 0
                ? formatVolume(s.metros)
                : s.segundos != null && s.segundos > 0
                  ? formatDuration(s.segundos)
                  : null;
            return (
              <li
                key={`${pieza.id}-${i}`}
                className="flex items-baseline gap-2 text-sm leading-snug"
              >
                <span className="w-4 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[13px] text-foreground/90">
                  {s.texto || "—"}
                </span>
                <span className="shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                  {cuanto ?? ""}
                </span>
                {rol ? (
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {rol}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {/* ── LO QUE NO SE SOSTIENE, DICHO ── */}
      {!medida.hayMedida ? (
        <p className="flex items-start gap-1.5 rounded border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-400">
          <AlertTriangle aria-hidden className="mt-0.5 size-3 shrink-0" />
          <span>
            Sin medir. <strong className="font-semibold">{medida.consecuencia}</strong>
          </span>
        </p>
      ) : null}

      {yaViveDentro ? (
        <p className="text-xs text-muted-foreground">
          Esta serie ya vive dentro de un calentamiento entero. No se ha borrado
          ni escondido: la tienes en los dos sitios.
        </p>
      ) : null}

      {/* ── Pie: dónde está puesta, y qué se puede hacer ── */}
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border/60 pt-2 text-xs">
        <span className="text-muted-foreground">
          {pieza.bloquesQueLaUsan === 0
            ? "Sin colgar"
            : `En ${pieza.bloquesQueLaUsan} ${pieza.bloquesQueLaUsan === 1 ? "bloque" : "bloques"}`}
        </span>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onColgar(pieza)}
          >
            <Link2 aria-hidden className="size-3.5" />
            Colgar
          </Button>
          {/* NUNCA UN BOTÓN QUE YA SE SABE QUE NO PUEDE FUNCIONAR: las tres
              variantes se construyen a partir del texto de la pieza, así que
              una pieza sin series no las puede tener. Y en vuelta a la calma
              no hay banda calibrada de la que sacar tres tamaños. */}
          {tipo === "warmup" && pieza.series.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onVariantes(pieza)}
            >
              <Sparkles aria-hidden className="size-3.5" />
              Las tres
            </Button>
          ) : null}
          {/* CÓMO QUEDA LA SESIÓN COMPLETA: el tiempo total y el perfil de
              zonas. Solo tiene sentido si la pieza tiene contenido que leer. */}
          {pieza.series.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onComoQueda(pieza)}
            >
              <Clock aria-hidden className="size-3.5" />
              Cómo queda
            </Button>
          ) : null}
          <Link
            href={`/library/piezas/${pieza.id}`}
            className="rounded px-2 py-1 font-medium text-primary underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-3 hover:underline"
          >
            Abrir
          </Link>
        </div>
      </div>
    </article>
  );
}

/* ========================================================================== */
/* El estante                                                                 */
/* ========================================================================== */

interface EstanteProps {
  titulo: string;
  explicacion: string;
  piezas: PiezaDelEstante[];
  /** Cuántas había antes de filtrar, para no mentir con el recuento. */
  totalSinFiltrar: number;
  tipo: "warmup" | "cooldown";
  yaVivenDentro: Set<string>;
  vacio: React.ReactNode;
  onColgar: (p: PiezaDelEstante) => void;
  onVariantes: (p: PiezaDelEstante) => void;
  onComoQueda: (p: PiezaDelEstante) => void;
}

function Estante({
  titulo,
  explicacion,
  piezas,
  totalSinFiltrar,
  tipo,
  yaVivenDentro,
  vacio,
  onColgar,
  onVariantes,
  onComoQueda,
}: EstanteProps) {
  const [abierto, setAbierto] = React.useState(true);
  const id = `estante-${titulo.replace(/\s+/g, "-").toLowerCase()}`;

  return (
    <section
      aria-label={titulo}
      className="flex flex-col rounded-lg border border-border bg-card/30"
    >
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        aria-controls={id}
        className="touch-target flex w-full items-baseline gap-3 rounded-t-lg px-4 py-3 text-left transition-colors hover:bg-card/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
      >
        <span className="text-sm font-semibold text-foreground">{titulo}</span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {piezas.length === totalSinFiltrar
            ? totalSinFiltrar
            : `${piezas.length} de ${totalSinFiltrar}`}
        </span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {explicacion}
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "ml-auto size-4 shrink-0 text-muted-foreground transition-transform",
            abierto ? "rotate-0" : "-rotate-90",
          )}
        />
      </button>

      {abierto ? (
        <div id={id} className="px-4 pb-4">
          {piezas.length === 0 ? (
            vacio
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {piezas.map((p) => (
                <Ficha
                  key={p.id}
                  pieza={p}
                  tipo={tipo}
                  yaViveDentro={yaVivenDentro.has(p.id)}
                  onColgar={onColgar}
                  onVariantes={onVariantes}
                  onComoQueda={onComoQueda}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

/* ========================================================================== */
/* El panel                                                                   */
/* ========================================================================== */

export function WarmupShelvesPanel({
  tipo,
  disciplina,
  piezas,
  fallosDeLectura,
  banda,
  unidad,
}: WarmupShelvesPanelProps) {
  const [filtro, setFiltro] = React.useState<FiltroDeBusqueda>({});
  const [colgando, setColgando] = React.useState<PiezaDelEstante | null>(null);
  const [variantesDe, setVariantesDe] = React.useState<PiezaDelEstante | null>(null);
  const [comoQuedaDe, setComoQuedaDe] = React.useState<PiezaDelEstante | null>(
    null,
  );
  const [generando, setGenerando] = React.useState(false);
  const [titulando, setTitulando] = React.useState(false);

  const estantes = React.useMemo(() => repartirEnEstantes(piezas), [piezas]);
  const lecturas = React.useMemo(
    () => lecturasDelEstante(piezas, estantes, tipo),
    [piezas, estantes, tipo],
  );

  const conFiltro = React.useMemo(
    () => ({ ...filtro, banda }),
    [filtro, banda],
  );
  const enterosFiltrados = React.useMemo(
    () => estantes.enteros.filter((p) => pasaElFiltro(p, conFiltro)),
    [estantes.enteros, conFiltro],
  );
  const sueltasFiltradas = React.useMemo(
    () => estantes.sueltas.filter((p) => pasaElFiltro(p, conFiltro)),
    [estantes.sueltas, conFiltro],
  );

  const hayFiltro =
    Boolean(filtro.texto?.trim()) || Boolean(filtro.forma) || Boolean(filtro.tamano);

  const nombreTipo = tipo === "warmup" ? "calentamiento" : "vuelta a la calma";

  return (
    <div className="flex flex-col gap-4">
      {/* ── UN FALLO DE LECTURA SE VE COMO FALLO ── */}
      {fallosDeLectura.length > 0 ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/50 bg-destructive/5 px-4 py-3"
        >
          <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <AlertTriangle aria-hidden className="size-4" />
            No se ha podido leer todo el catálogo
          </p>
          <ul className="mt-1 list-disc pl-5 text-sm text-destructive/90">
            {fallosDeLectura.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-destructive/80">
            Lo que se ve debajo está incompleto. No es que falten piezas: es que
            no se han podido leer.
          </p>
        </div>
      ) : null}

      {/* ── LAS CUATRO LECTURAS. Sin banda de alerta, sin leyenda de colores ── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {lecturas.map((l) => (
          <div
            key={l.clave}
            className="rounded-lg border border-border bg-card px-3 py-2.5"
          >
            <p className="flex items-baseline gap-1.5">
              <span className="font-mono text-xl tabular-nums text-foreground">
                {l.n}
              </span>
              <span className="text-sm text-foreground">{l.titulo}</span>
            </p>
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
              {l.frase}
            </p>
            {l.esProblema && l.clave === "sin_colgar" ? (
              <Link
                href={`/library/reparto?tipo=${tipo === "warmup" ? "calentamiento" : "vuelta"}`}
                className="mt-1 inline-block text-xs font-medium text-primary underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center hover:underline"
              >
                Repartirlas a los bloques
              </Link>
            ) : null}
            {l.esProblema && l.clave === "sin_medida" ? (
              <button
                type="button"
                onClick={() => setFiltro((f) => ({ ...f, tamano: "sin_medida" }))}
                className="mt-1 text-xs font-medium text-primary underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center hover:underline"
              >
                Ver cuáles son
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {/* ── BUSCAR EN UN CATÁLOGO SIN NOMBRES ── */}
      <div className="flex flex-col gap-2 rounded-lg border bg-muted/20 px-3 py-2.5">
        {/* El buscador, en su PROPIA fila. Compartiendo línea con seis
            píldoras se encogía hasta no dejar leer lo tecleado — visto en
            pantalla en natación, donde hay dos píldoras más de tamaño. */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full min-w-[16rem] sm:w-80">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={filtro.texto ?? ""}
              onChange={(e) =>
                setFiltro((f) => ({ ...f, texto: e.target.value }))
              }
              placeholder="Buscar en la notación: 400, drills, Z3…"
              aria-label="Buscar en la notación de las piezas"
              className="h-8 pl-8 pointer-coarse:h-11"
            />
          </div>

          {/* PONER TÍTULO: propone, no escribe. Lo que se guarda —y lo que la
              política de escritura no deja guardar— lo dice el propio diálogo. */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => setTitulando(true)}
          >
            <Tag aria-hidden className="size-4" />
            Ponerles título
          </Button>
          <Button type="button" size="sm" onClick={() => setGenerando(true)}>
            <Wand2 aria-hidden className="size-4" />
            Generar {nombreTipo}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Pildora
            activa={filtro.forma === "con_tecnica"}
            onClick={() =>
              setFiltro((f) => ({
                ...f,
                forma: f.forma === "con_tecnica" ? null : "con_tecnica",
              }))
            }
          >
            Con técnica
          </Pildora>
          <Pildora
            activa={filtro.forma === "con_activacion"}
            onClick={() =>
              setFiltro((f) => ({
                ...f,
                forma: f.forma === "con_activacion" ? null : "con_activacion",
              }))
            }
          >
            Con activación
          </Pildora>
          <Pildora
            activa={filtro.forma === "sin_activacion"}
            onClick={() =>
              setFiltro((f) => ({
                ...f,
                forma: f.forma === "sin_activacion" ? null : "sin_activacion",
              }))
            }
          >
            Sin activación
          </Pildora>

          {/* El eje de tamaño solo aparece cuando hay banda contra la que
              juzgarlo. Sin banda no se pinta un filtro que no puede decidir. */}
          {banda ? (
            <>
              <Pildora
                activa={filtro.tamano === "dentro"}
                onClick={() =>
                  setFiltro((f) => ({
                    ...f,
                    tamano: f.tamano === "dentro" ? null : "dentro",
                  }))
                }
              >
                En tu banda ({banda.min.toLocaleString("es-ES")}–
                {banda.max.toLocaleString("es-ES")} {unidad})
              </Pildora>
              <Pildora
                activa={filtro.tamano === "por_debajo"}
                onClick={() =>
                  setFiltro((f) => ({
                    ...f,
                    tamano: f.tamano === "por_debajo" ? null : "por_debajo",
                  }))
                }
              >
                Se quedan cortas
              </Pildora>
            </>
          ) : null}
          <Pildora
            activa={filtro.tamano === "sin_medida"}
            onClick={() =>
              setFiltro((f) => ({
                ...f,
                tamano: f.tamano === "sin_medida" ? null : "sin_medida",
              }))
            }
          >
            Sin medir
          </Pildora>

          {hayFiltro ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setFiltro({})}
            >
              Quitar filtros
            </Button>
          ) : null}

        </div>

        {/* Por qué no se busca por nombre. Se dice UNA vez, aquí, y no en cada
            ficha — es una propiedad del catálogo, no de cada pieza. */}
        <p className="text-xs text-muted-foreground">
          Se busca por lo que la pieza <em>es</em> — su notación, su forma y su
          tamaño — y no por su nombre: 95 de 112 nombres del catálogo repiten el
          texto de su propia serie, así que buscar por nombre sería buscar por
          contenido con un paso de más.
        </p>
      </div>

      {/* ── LOS DOS ESTANTES ── */}
      <Estante
        titulo={tipo === "warmup" ? "Enteros" : "Vueltas enteras"}
        explicacion={
          tipo === "warmup"
            ? "Varias series encadenadas: tu forma de escribirlos."
            : "Varias series encadenadas: tu forma de escribirlas."
        }
        piezas={enterosFiltrados}
        totalSinFiltrar={estantes.enteros.length}
        tipo={tipo}
        yaVivenDentro={estantes.yaVivenDentro}
        onColgar={setColgando}
        onVariantes={setVariantesDe}
        onComoQueda={setComoQuedaDe}
        vacio={
          hayFiltro ? (
            <p className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
              Ninguno de los {estantes.enteros.length} cumple el filtro.
            </p>
          ) : (
            /* EL VACÍO ES LA HERRAMIENTA. En bici y carrera no hay ni una
               pieza de varias series: las 21 del catálogo son mitades. Decirlo
               vale más que enseñar un estante vacío sin explicación. */
            <div className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
              <p className="text-foreground">
                {tipo === "warmup"
                  ? "Aquí no tienes ningún calentamiento de varias series."
                  : "Aquí no tienes ninguna vuelta a la calma de varias series."}
              </p>
              <p className="mt-1">
                {tipo === "cooldown"
                  ? "Tus 13 vueltas a la calma son de una sola serie, sin excepción. Es tu forma de escribirlas, no un hueco del catálogo."
                  : disciplina === "natacion"
                    ? "Todas tus piezas de esta disciplina son de una sola serie."
                    : "En esta disciplina tus piezas son mitades: las preparaciones por un lado y las activaciones por otro. Juntar una de cada compone un entero — abajo tienes las dos listas."}
              </p>
            </div>
          )
        }
      />

      <Estante
        titulo="Series sueltas"
        explicacion={
          tipo === "warmup"
            ? "La despensa: ingredientes, no calentamientos."
            : "Una serie cada una — que es como las escribes."
        }
        piezas={sueltasFiltradas}
        totalSinFiltrar={estantes.sueltas.length}
        tipo={tipo}
        yaVivenDentro={estantes.yaVivenDentro}
        onColgar={setColgando}
        onVariantes={setVariantesDe}
        onComoQueda={setComoQuedaDe}
        vacio={
          <p className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
            {hayFiltro
              ? `Ninguna de las ${estantes.sueltas.length} cumple el filtro.`
              : "No hay ninguna serie suelta en esta disciplina."}
          </p>
        }
      />

      {piezas.length === 0 && fallosDeLectura.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          No hay ninguna pieza de {nombreTipo} en esta disciplina.
        </p>
      ) : null}

      {/* ── Diálogos ── */}
      {colgando ? (
        <ColgarEnBloquesDialog
          pieza={colgando}
          tipo={tipo}
          onClose={() => setColgando(null)}
        />
      ) : null}
      {variantesDe ? (
        <TresVariantesDialog
          pieza={variantesDe}
          onClose={() => setVariantesDe(null)}
        />
      ) : null}
      {comoQuedaDe ? (
        <ComoQuedaLaSesionDialog
          pieza={comoQuedaDe}
          onClose={() => setComoQuedaDe(null)}
        />
      ) : null}
      {titulando ? (
        <TitulosSemanticosDialog
          tipo={tipo}
          disciplina={disciplina}
          onClose={() => setTitulando(false)}
        />
      ) : null}
      {generando ? (
        <GenerarCalentamientoSheet
          tipo={tipo}
          disciplina={disciplina}
          onClose={() => setGenerando(false)}
        />
      ) : null}
    </div>
  );
}

function Pildora({
  activa,
  onClick,
  children,
}: {
  activa: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs transition-colors pointer-coarse:min-h-11 pointer-coarse:px-3.5",
        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
        activa
          ? "border-primary bg-primary/10 font-medium text-primary"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
