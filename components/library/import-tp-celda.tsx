"use client";

/**
 * TRAER UNA CELDA ENTERA DE TRAININGPEAKS — la pantalla.
 *
 * ## Qué la separa de «Autocompletar la cuadrícula»
 *
 * Aquella pide tres entrenos y PROPONE los otros noventa y siete. Ésta no
 * propone nada: coloca lo que él trae **donde su propio título dice**, y lo
 * que no trae se queda vacío y se cuenta. Son dos cosas distintas y no se
 * mezclan en la misma escritura.
 *
 * ## Las tres reglas de esta pantalla
 *
 * 1. **Nada se escribe sin su clic**, y antes del clic hay un cartel que dice
 *    en números qué va a pasar y qué no se puede deshacer.
 * 2. **Su texto se guarda tal cual**, byte a byte. Lo que se ve en la tabla es
 *    exactamente lo que entra en la base y lo que volvería a TrainingPeaks.
 * 3. **Lo que no sabemos, se pregunta.** Un sufijo de objetivo desconocido no
 *    se parece a ninguno: sale con su recuento y un desplegable vacío, y sus
 *    entrenos no entran hasta que él lo diga.
 */

import * as React from "react";
import { AlertTriangle, Check, FileUp, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import { decodificarUtf8, leerCsvDelZip, pareceZip, TextoNoEsUtf8, ZipIlegible } from "@/lib/workouts/tp-zip";
import { describirHuecos, type CeldaDelPlan, type FilaDelPlan } from "@/lib/workouts/tp-import-plan";
import {
  pasadaEnSecoPorTitulo,
  importarPorTitulo,
  type PasadaEnSecoData,
} from "@/app/(app)/library/import-tp-actions";

const NOMBRE_DISCIPLINA: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

const nombreObjetivo = (code: string) =>
  SCAFFOLD_OBJECTIVES.find((o) => o.code === code)?.name ?? code;

const claveCelda = (c: CeldaDelPlan) => `${c.disciplineCode}|${c.zoneCode}|${c.objectiveCode}`;

const tituloCelda = (c: CeldaDelPlan) =>
  `${NOMBRE_DISCIPLINA[c.disciplineCode] ?? c.disciplineCode} · ${c.zoneCode} · ${nombreObjetivo(c.objectiveCode)}`;

export function ImportTpCelda() {
  const [texto, setTexto] = React.useState("");
  const [nombreFichero, setNombreFichero] = React.useState<string | null>(null);
  const [mirando, setMirando] = React.useState(false);
  const [seco, setSeco] = React.useState<PasadaEnSecoData | null>(null);
  /** El sufijo de objetivo → lo que él dice que es. Vacío = sin decidir. */
  const [sufijos, setSufijos] = React.useState<Record<string, string>>({});
  const [celdasMarcadas, setCeldasMarcadas] = React.useState<Set<string>>(new Set());
  const [pisarConfirmado, setPisarConfirmado] = React.useState(false);
  const [confirmando, setConfirmando] = React.useState(false);
  const [escribiendo, setEscribiendo] = React.useState(false);
  const [hecho, setHecho] = React.useState<string | null>(null);

  /* ---- Paso 1: el fichero (ZIP o CSV) o el pegado --------------------- */
  async function onFichero(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // para que elegir el MISMO fichero otra vez dispare
    if (!f) return;
    setSeco(null);
    setHecho(null);
    try {
      const buf = await f.arrayBuffer();
      const bytes = new Uint8Array(buf);
      // Se decide por los BYTES, no por la extensión: un `.csv` que en realidad
      // es el ZIP recién bajado es un despiste normal y no tiene por qué dar
      // un error críptico.
      if (pareceZip(bytes)) {
        const { nombre, texto: csv } = await leerCsvDelZip(buf);
        setTexto(csv);
        setNombreFichero(`${f.name} → ${nombre}`);
      } else {
        setTexto(decodificarUtf8(bytes, f.name));
        setNombreFichero(f.name);
      }
    } catch (err) {
      // El error se PINTA con su motivo. «No se ha podido leer el fichero» no
      // le sirve a nadie para decidir qué hacer con él.
      toast.error(
        err instanceof ZipIlegible || err instanceof TextoNoEsUtf8
          ? err.message
          : "No se ha podido abrir el fichero.",
      );
    }
  }

  /* ---- Paso 2: la pasada en seco — solo lectura ------------------------ */
  const mirar = React.useCallback(
    async (conSufijos: Record<string, string>) => {
      if (!texto.trim()) return;
      setMirando(true);
      setHecho(null);
      const res = await pasadaEnSecoPorTitulo({
        text: texto,
        sufijos: Object.fromEntries(Object.entries(conSufijos).filter(([, v]) => v)),
      });
      setMirando(false);
      if (!res.ok) {
        toast.error(res.error);
        setSeco(null);
        return;
      }
      setSeco(res.data!);
      // Las celdas entran marcadas: aquí él no está eligiendo qué entrenos
      // valen —eso ya lo decidió al exportarlos— sino confirmando que van a su
      // sitio. Pisar, en cambio, sigue necesitando su clic aparte.
      setCeldasMarcadas(new Set(res.data!.plan.celdas.map(claveCelda)));
      setPisarConfirmado(false);
    },
    [texto],
  );

  /* ---- Paso 3: escribir ------------------------------------------------ */
  async function escribir() {
    if (!seco) return;
    setEscribiendo(true);
    const res = await importarPorTitulo({
      text: texto,
      sufijos: Object.fromEntries(Object.entries(sufijos).filter(([, v]) => v)),
      celdas: [...celdasMarcadas],
      confirmar_pisar: pisarConfirmado,
    });
    setEscribiendo(false);
    setConfirmando(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const d = res.data!;
    setHecho(
      `${d.escritas} ${d.escritas === 1 ? "casilla escrita" : "casillas escritas"}` +
        (d.pisadas > 0 ? `, ${d.pisadas} de ellas pisando lo que había` : "") +
        (d.saltadas_identicas > 0 ? `. ${d.saltadas_identicas} ya estaban igual y no se han tocado` : "") +
        (d.duplicadas > 0 ? `. ${d.duplicadas} ya estaban en otro sitio de su nivel y no se han duplicado` : "") +
        ".",
    );
    if (d.fallidas.length > 0) toast.error(`${d.fallidas.length} niveles no se pudieron guardar: ${d.fallidas[0].error}`);
    else toast.success(`${d.escritas} casillas guardadas.`);
    // Se vuelve a mirar: ahora lo escrito tiene que salir como «ya está igual».
    void mirar(sufijos);
  }

  const plan = seco?.plan ?? null;
  const marcadas = plan?.celdas.filter((c) => celdasMarcadas.has(claveCelda(c))) ?? [];
  const aEscribir = marcadas.reduce((s, c) => s + c.nuevas + (pisarConfirmado ? c.pisan : 0), 0);
  const pisanMarcadas = marcadas.reduce((s, c) => s + c.pisan, 0);

  return (
    <div className="flex flex-col gap-6">
      {/* ── Paso 1 ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2">
        <Label htmlFor="tp-celda-pegado" className="text-xs uppercase tracking-wider text-muted-foreground">
          1 · Trae la celda
        </Label>
        <p className="text-sm text-muted-foreground">
          Arrastra los entrenos de la carpeta al calendario, exporta ese rango con{" "}
          <em>Export Data</em> y trae aquí el ZIP tal cual — o pega el CSV. El{" "}
          <strong className="text-foreground">título dice dónde va cada uno</strong>:{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">10N.TOP-Z6.D.A</code> es el nivel
          10, peldaño 10 (TOP es el décimo), zona Z6, objetivo «Activar y recuperar».
        </p>

        <div className="flex flex-wrap items-center gap-3">
          {/* Un `label` de verdad, no un `Button`: aquí lo que abre el selector
              del sistema es el `<input type="file">` que va dentro. */}
          <label
            data-ayuda="importar-tp-fichero"
            className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-medium transition-colors pointer-coarse:min-h-11 hover:bg-muted focus-within:ring-2 focus-within:ring-ring"
          >
            <FileUp aria-hidden="true" className="size-4" />
            Elegir el ZIP o el CSV
            <input type="file" accept=".zip,.csv,text/csv" className="sr-only" onChange={onFichero} />
          </label>
          {nombreFichero && (
            <span className="text-xs text-muted-foreground">
              {nombreFichero} · {texto.length.toLocaleString("es-ES")} caracteres
            </span>
          )}
        </div>

        <Textarea
          id="tp-celda-pegado"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setNombreFichero(null);
            setSeco(null);
          }}
          rows={5}
          spellCheck={false}
          placeholder={'"Title","WorkoutType","WorkoutDescription",…\n"10N.1-Z6.D.A","Bike","2x(5x(60""PZ6/20""…))R’=10’PZ1",…'}
          /* `max-h`: el textarea crece con su contenido (`field-sizing-content`),
             y un CSV de 70 entrenos son 16 KB — sin tope empuja el resultado
             fuera de la pantalla y hay que hacer scroll para ver lo que importa. */
          className="max-h-48 overflow-auto font-mono text-xs"
        />

        <div>
          <Button
            type="button"
            className="pointer-coarse:min-h-11"
            onClick={() => void mirar(sufijos)}
            disabled={mirando || !texto.trim()}
            data-ayuda="importar-tp-mirar"
          >
            {mirando ? (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Search aria-hidden="true" className="size-4" />
            )}
            Ver qué pasaría
          </Button>
          <span className="ml-3 text-xs text-muted-foreground">Mirar no escribe nada.</span>
        </div>
      </div>

      {/* ── Paso 2: los sufijos que no conocemos ────────────────────────── */}
      {plan && plan.sufijosPendientes.length > 0 && (
        <div className="flex flex-col gap-3 rounded-md border border-amber-600/40 bg-amber-500/5 px-4 py-3">
          <p className="flex gap-2 text-sm text-amber-800 dark:text-amber-400">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong>Hay títulos cuyo objetivo no sabemos leer.</strong> No lo adivinamos: meter cien
              entrenos en la celda equivocada no da ningún error, así que dinos tú qué son. Hasta que lo
              digas, esos entrenos no entran.
            </span>
          </p>
          {plan.sufijosPendientes.map((s) => (
            <div key={s.suffix} className="flex flex-wrap items-center gap-3 text-sm">
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                {s.suffix || "sin sufijo"}
              </code>
              <span className="text-muted-foreground">
                {s.n} {s.n === 1 ? "entreno" : "entrenos"}
                {s.ejemplo ? ` · p. ej. ${s.ejemplo}` : ""}
              </span>
              {/* Si el título decía el objetivo dos veces, tiene que saberlo
                  ANTES de contestar: si no, decide sobre `M` sin enterarse de
                  que el mismo título también ponía `D.A`. */}
              {s.aviso && (
                <span className="basis-full text-xs text-amber-700 dark:text-amber-500">{s.aviso}</span>
              )}
              <Select
                value={sufijos[s.suffix] ?? ""}
                onValueChange={(v) => {
                  const next = { ...sufijos, [s.suffix]: v ?? "" };
                  setSufijos(next);
                  void mirar(next);
                }}
              >
                <SelectTrigger className="h-8 w-64" aria-label={`Objetivo de «${s.suffix || "sin sufijo"}»`}>
                  <SelectValue>
                    {sufijos[s.suffix] ? nombreObjetivo(sufijos[s.suffix]) : "Dinos qué objetivo es"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {SCAFFOLD_OBJECTIVES.map((o) => (
                    <SelectItem key={o.code} value={o.code}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      )}

      {/* ── Paso 3: LA PASADA EN SECO ───────────────────────────────────── */}
      {plan && (
        <div className="flex flex-col gap-4" data-testid="pasada-en-seco">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">
            2 · Qué pasaría si escribes
          </Label>

          <Recuento plan={plan} />

          {plan.celdas.length === 0 && (
            <p className="rounded-md border border-dashed border-border px-4 py-4 text-sm text-muted-foreground">
              Ninguno de los {plan.totales.leidos} entrenos leídos tiene una casilla a la que ir todavía.{" "}
              {plan.sufijosPendientes.length > 0
                ? "Empieza por decir ahí arriba qué objetivo es cada sufijo."
                : "Mira más abajo el motivo de cada uno."}
            </p>
          )}

          {plan.celdas.map((c) => (
            <Celda
              key={claveCelda(c)}
              celda={c}
              marcada={celdasMarcadas.has(claveCelda(c))}
              onMarcar={(v) =>
                setCeldasMarcadas((prev) => {
                  const next = new Set(prev);
                  if (v) next.add(claveCelda(c));
                  else next.delete(claveCelda(c));
                  return next;
                })
              }
            />
          ))}

          {plan.sinSitio.length > 0 && <SinSitio filas={plan.sinSitio} />}

          {seco!.descartadas.length > 0 && (
            <p className="text-xs text-muted-foreground">
              El lector descartó {seco!.descartadas.length}{" "}
              {seco!.descartadas.length === 1 ? "fila" : "filas"} antes de llegar aquí:{" "}
              {[...new Set(seco!.descartadas.map((d) => d.reason))].slice(0, 3).join("; ")}.
            </p>
          )}

          {/* ── La barra de escribir ─────────────────────────────────────── */}
          <div className="sticky bottom-0 flex flex-col gap-2 border-t border-border bg-background/95 py-3 backdrop-blur">
            {pisanMarcadas > 0 && (
              <button
                type="button"
                role="switch"
                aria-checked={pisarConfirmado}
                onClick={() => setPisarConfirmado((v) => !v)}
                className="flex w-full items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-left text-sm"
              >
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded border",
                    pisarConfirmado ? "border-destructive bg-destructive text-white" : "border-border",
                  )}
                >
                  {pisarConfirmado && <Check aria-hidden="true" className="size-3" />}
                </span>
                Sí, quiero pisar {pisanMarcadas === 1 ? "la casilla" : `las ${pisanMarcadas} casillas`} que ya
                {pisanMarcadas === 1 ? " tenía" : " tenían"} otro texto
              </button>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-40 flex-1 text-sm">
                {aEscribir === 0 ? (
                  <span className="text-muted-foreground">{razonDeQueNoHayaNada(plan, pisanMarcadas)}</span>
                ) : (
                  <>
                    Vas a escribir{" "}
                    <span className="font-medium tabular-nums text-foreground">{aEscribir}</span>{" "}
                    {aEscribir === 1 ? "casilla" : "casillas"}
                    {pisarConfirmado && pisanMarcadas > 0 ? (
                      <>
                        , <span className="tabular-nums text-destructive">{pisanMarcadas}</span> de ellas
                        encima de lo que ya había
                      </>
                    ) : null}
                    .
                  </>
                )}
              </p>

              <Button
                type="button"
                className="pointer-coarse:min-h-11"
                disabled={aEscribir === 0 || escribiendo}
                onClick={() => setConfirmando(true)}
                data-ayuda="importar-tp-escribir"
              >
                {escribiendo ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
                Escribir en la biblioteca
              </Button>
            </div>
          </div>

          {hecho && (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">{hecho}</p>
          )}
        </div>
      )}

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {aEscribir === 1 ? "Escribir 1 casilla" : `Escribir ${aEscribir} casillas`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {marcadas.map((c) => tituloCelda(c)).join(", ")}.{" "}
              {pisarConfirmado && pisanMarcadas > 0 ? (
                <>
                  <strong>
                    {pisanMarcadas === 1
                      ? "1 casilla se escribe encima de un texto distinto"
                      : `${pisanMarcadas} casillas se escriben encima de un texto distinto`}
                  </strong>
                  : lo que había se pierde y para recuperarlo tendrías que volver a traerlo de
                  TrainingPeaks.{" "}
                  {(() => {
                    const conPerdida = marcadas
                      .flatMap((c) => c.filas)
                      .filter((f) => f.estado === "pisa" && f.perdidaMedida);
                    return conPerdida.length > 0
                      ? `${conPerdida.length === 1 ? "Una de ellas mide menos que lo guardado" : `${conPerdida.length} de ellas miden menos que lo guardado`}: ${conPerdida[0].perdidaMedida} `
                      : "";
                  })()}
                </>
              ) : (
                "Todas van a casillas vacías: no se pierde nada de lo que ya tienes. "
              )}
              Tu texto se guarda tal cual, sin tocar una coma.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={escribiendo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={escribiendo}
              data-ayuda="importar-tp-confirmar"
              onClick={(e) => {
                e.preventDefault();
                void escribir();
              }}
            >
              {escribiendo ? "Escribiendo…" : "Sí, escribir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ========================================================================== */
/* Piezas                                                                     */
/* ========================================================================== */

/**
 * Por qué el botón está apagado. **Nunca «no hay nada»** a secas: hay tres
 * motivos distintos y cada uno se arregla de otra manera.
 */
function razonDeQueNoHayaNada(
  plan: NonNullable<PasadaEnSecoData["plan"]>,
  pisanMarcadas: number,
): string {
  const t = plan.totales;
  if (pisanMarcadas > 0)
    return pisanMarcadas === 1
      ? "La única que cambiaría pisa un texto distinto. Márcalo arriba si quieres que entre."
      : `Las ${pisanMarcadas} que cambiarían pisan un texto distinto. Márcalo arriba si quieres que entren.`;
  if (t.identicas > 0 && t.nuevas === 0 && t.pisan === 0)
    return "No hay nada que escribir: todo lo que traes ya está guardado exactamente igual.";
  if (plan.sufijosPendientes.length > 0)
    return "Nada entra todavía: falta que digas qué objetivo es cada sufijo de ahí arriba.";
  if (plan.celdas.length === 0) return "Nada de lo que traes tiene una casilla a la que ir.";
  return "No hay ninguna celda marcada.";
}

/**
 * Las cuatro cuentas, cada una en su sitio. Nunca un total suelto: «70
 * importados» no dice si son setenta nuevos o setenta pisando.
 */
function Recuento({ plan }: { plan: NonNullable<PasadaEnSecoData["plan"]> }) {
  const t = plan.totales;
  return (
    <div className="grid gap-2 rounded-md border border-border bg-muted/30 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
      <Cuenta n={t.nuevas} etiqueta="entran nuevos" detalle="la casilla está vacía" />
      <Cuenta
        n={t.pisan}
        etiqueta={t.pisan === 1 ? "pisa lo guardado" : "pisan lo guardado"}
        detalle="hay otro texto ahí"
        peligro
      />
      <Cuenta n={t.identicas} etiqueta="ya están igual" detalle="no se tocan" />
      <Cuenta
        n={t.sinSitio + t.chocan}
        etiqueta="se quedan fuera"
        /* El motivo REAL y el más repetido, no uno genérico: «el título no dice
           dónde van» sería mentira cuando lo que pasa es que no sabemos leer su
           sufijo de objetivo, y le mandaría a mirar donde no es. */
        detalle={motivoDominante(plan)}
        aviso={t.sinSitio + t.chocan > 0}
      />
    </div>
  );
}

/** El motivo más repetido entre los que se quedan fuera, dicho corto. */
function motivoDominante(plan: NonNullable<PasadaEnSecoData["plan"]>): string {
  const t = plan.totales;
  if (t.sinSitio + t.chocan === 0) return "no se queda nada fuera";
  const cuenta = new Map<string, number>();
  for (const f of plan.sinSitio) {
    const k = f.falta[0] ?? "sin motivo";
    cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  }
  const top = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0];
  const trozos: string[] = [];
  if (top) trozos.push(cuenta.size > 1 ? `${top[1]}: ${top[0]}` : top[0]);
  if (t.chocan > 0) trozos.push(`${t.chocan} chocan entre sí`);
  return trozos.join(" · ");
}

function Cuenta({
  n,
  etiqueta,
  detalle,
  peligro,
  aviso,
}: {
  n: number;
  etiqueta: string;
  detalle: string;
  peligro?: boolean;
  aviso?: boolean;
}) {
  return (
    <div className="flex flex-col">
      <span
        className={cn(
          "text-2xl font-semibold tabular-nums",
          n === 0
            ? "text-muted-foreground"
            : peligro
              ? "text-destructive"
              : aviso
                ? "text-amber-700 dark:text-amber-500"
                : "text-foreground",
        )}
      >
        {n}
      </span>
      <span className="text-sm text-foreground">{etiqueta}</span>
      <span className="text-xs text-muted-foreground">{detalle}</span>
    </div>
  );
}

/**
 * Los avisos de «el título decía dos objetivos», agrupados por mensaje.
 *
 * Agrupados y no uno por fila: en sus dos exports del 24-ago el mismo aviso
 * sale en 66 entrenos: sesenta y seis líneas iguales no se leen, se saltan.
 */
function avisosDeObjetivo(celda: CeldaDelPlan): Array<{ aviso: string; n: number; ejemplo: string }> {
  const porAviso = new Map<string, { aviso: string; n: number; ejemplo: string }>();
  for (const f of celda.filas) {
    if (!f.avisoObjetivo) continue;
    const y = porAviso.get(f.avisoObjetivo);
    if (y) y.n++;
    else porAviso.set(f.avisoObjetivo, { aviso: f.avisoObjetivo, n: 1, ejemplo: f.title });
  }
  return [...porAviso.values()].sort((a, b) => b.n - a.n);
}

/** Una celda del plan: sus cuentas, lo que falta, y las que pisan al detalle. */
function Celda({
  celda,
  marcada,
  onMarcar,
}: {
  celda: CeldaDelPlan;
  marcada: boolean;
  onMarcar: (v: boolean) => void;
}) {
  const pisan = celda.filas.filter((f) => f.estado === "pisa");
  const chocan = celda.filas.filter((f) => f.estado === "choca");
  const llegan = 100 - celda.huecos.length;

  return (
    <div className={cn("flex flex-col gap-3 rounded-md border px-4 py-3", marcada ? "border-border" : "border-dashed border-border opacity-60")}>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={marcada}
          aria-label={`Incluir ${tituloCelda(celda)}`}
          onClick={() => onMarcar(!marcada)}
          className={cn(
            "touch-target flex size-5 shrink-0 items-center justify-center rounded border transition-colors",
            marcada ? "border-accent bg-accent text-accent-foreground" : "border-border",
          )}
        >
          {marcada && <Check aria-hidden="true" className="size-3.5" />}
        </button>
        <h4 className="min-w-0 flex-1 text-sm font-medium">{tituloCelda(celda)}</h4>
        <span className="text-xs tabular-nums text-muted-foreground">
          {celda.nuevas} nuevas · {celda.pisan} pisan · {celda.identicas} igual
          {celda.chocan > 0 ? ` · ${celda.chocan} chocan` : ""}
        </span>
      </div>

      {/* CUÁNTAS FALTAN. Sin esto, «70 importados» se lee como «la celda está
          hecha», y le faltarían treinta sin que nada se lo dijera. */}
      <p className="text-sm">
        {celda.huecos.length === 0 ? (
          <span className="text-emerald-700 dark:text-emerald-400">
            La celda queda completa: 100 de 100.
          </span>
        ) : (
          <>
            <span className="text-foreground">
              Quedarán {llegan} de 100. Faltan {celda.huecos.length}:
            </span>{" "}
            <span className="text-muted-foreground">{describirHuecos(celda.huecos)}.</span>
          </>
        )}
      </p>

      {/* EL TÍTULO DECÍA EL OBJETIVO DOS VECES Y UNA HA GANADO. Se dice cuál,
          cuántos y con un ejemplo: preferir en silencio es exactamente lo que
          mete cien entrenos suyos en la celda equivocada sin dar un error. */}
      {avisosDeObjetivo(celda).map((a) => (
        <p key={a.aviso} className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-500">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          <span>
            En {a.n} {a.n === 1 ? "entreno" : "entrenos"} {a.aviso} (p. ej. {a.ejemplo}).
          </span>
        </p>
      ))}

      {pisan.length > 0 && (
        <details className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2">
          <summary className="cursor-pointer text-sm text-destructive">
            {pisan.length === 1
              ? "1 casilla tiene ya otro texto — mira cuál"
              : `${pisan.length} casillas tienen ya otro texto — míralas`}
          </summary>
          <ul className="mt-2 flex flex-col gap-2.5">
            {pisan.map((f) => (
              <li key={`${f.level}-${f.peldano}`} className="flex flex-col gap-1">
                <span className="text-xs font-medium text-foreground">
                  N{f.level} · peldaño {f.peldano}
                  {f.title ? ` · ${f.title}` : ""}
                </span>
                <span className="block break-words font-mono text-xs text-muted-foreground line-through">
                  {f.textoGuardado}
                </span>
                <span className="block break-words font-mono text-xs text-foreground">{f.texto}</span>
                {/* Comparar los dos textos a ojo no dice si el nuevo mide la
                    mitad. Cuando mide menos, se dice con el número. */}
                {f.perdidaMedida && (
                  <span className="text-xs text-destructive">{f.perdidaMedida}</span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {chocan.length > 0 && (
        <p className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-500">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          {chocan.length} entrenos de lo que traes quieren la misma casilla con texto distinto, así que no
          entra ninguno: {[...new Set(chocan.map((f) => `N${f.level} peldaño ${f.peldano}`))].join(", ")}.
        </p>
      )}

      {celda.filas.some((f) => f.notacionIlegible) && (
        <p className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-500">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          {celda.filas.filter((f) => f.notacionIlegible).length} traen una notación que no sabemos leer. Se
          guarda tu texto igual —tal cual lo escribiste— pero esas casillas no se podrán medir ni progresar
          hasta que se entienda.
        </p>
      )}
    </div>
  );
}

/** Los que no tienen casilla a la que ir, con el motivo de cada uno. */
function SinSitio({ filas }: { filas: FilaDelPlan[] }) {
  const porMotivo = new Map<string, FilaDelPlan[]>();
  for (const f of filas) {
    const k = f.falta.join("; ") || "sin motivo";
    const l = porMotivo.get(k);
    if (l) l.push(f);
    else porMotivo.set(k, [f]);
  }
  return (
    <details className="rounded-md border border-border px-4 py-3">
      <summary className="cursor-pointer text-sm">
        {filas.length === 1 ? "1 entreno se queda fuera" : `${filas.length} entrenos se quedan fuera`} — mira
        por qué
      </summary>
      <ul className="mt-2 flex flex-col gap-2">
        {[...porMotivo.entries()]
          .sort((a, b) => b[1].length - a[1].length)
          .map(([motivo, fs]) => (
            <li key={motivo} className="text-xs">
              <span className="text-foreground">
                {fs.length} {fs.length === 1 ? "entreno" : "entrenos"}: {motivo}
              </span>
              <span className="block text-muted-foreground">
                {fs
                  .slice(0, 6)
                  .map((f) => (f.title ? `«${f.title}»` : "(sin título)"))
                  .join(", ")}
                {fs.length > 6 ? ` y ${fs.length - 6} más` : ""}
              </span>
            </li>
          ))}
      </ul>
    </details>
  );
}
