"use client";

/**
 * LA VENTANA «METER UN ENTRENO» — centrada, en dos columnas, con la biblioteca
 * atenuada detrás. Sustituyó al panel lateral, retirado en la fase 10 (20-dic).
 *
 * ── LO QUE DECIDIÓ EL ENTRENADOR (20-dic, `docs/auditoria-2026-12/
 *    DECISIONES-BIBLIOTECA.md`) ─────────────────────────────────────────────
 *   5. Centrada, dos columnas: el texto a la izquierda y «Cómo lo he leído» a
 *      la derecha, en vivo.
 *   6. Todo en una sola vista: dónde va y Guardar abajo, sin pasos.
 *   7. Él une y separa partes, elige la principal y cambia el papel de cada
 *      una. Una principal de varios bloques enseña el suave ENTRE bloques.
 *   9. Zona y nivel se deducen del texto (nivel N10) y se cambian antes de
 *      guardar.
 *  10. Dos botones: «Sustituir el #k» / «Añadir como #n». Si el nivel está
 *      lleno, la lista de peldaños sale en la misma ventana.
 *  13. Una sola regla de guardado para todas las puertas
 *      (`lib/library/ventana-entreno/trozos.ts` → `escribirEntreno`).
 *  27. En el iPad convive con el copiloto: se centra en el hueco que deja.
 * Y de la auditoría: Escape o un clic fuera ya no tiran el texto sin
 * preguntar, y «Guardar» apagado dice por qué.
 *
 * Lo que guarda viaja por `escribirEntreno` (`app/(app)/library/
 * escribir-entreno-actions.ts`): el texto de la principal al peldaño y el
 * calentamiento y la vuelta a la calma como piezas del nivel.
 *
 * LA VOZ: la pantalla tutea al entrenador; los comentarios, en tercera persona.
 */

import * as React from "react";
import { Transicion } from "@/components/ui/transicion";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardPaste, Loader2 } from "lucide-react";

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
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { VoiceButton } from "@/components/voice/voice-button";
import { BajarAOtrosNiveles } from "@/components/library/ventana-entreno/bajar-a-otros-niveles";
import { TransicionEnLaVentana } from "./transicion";
import { VariosEntrenos } from "@/components/library/ventana-entreno/varios-entrenos";
import { PideUnEntrenoEnLaBiblioteca } from "@/components/library/pide-un-entreno";
import { MarcaDeIA } from "@/components/workouts/marca-de-ia";
import { ComoLoHeLeido, zonaPrincipal } from "@/components/library/ventana-entreno/como-lo-he-leido";
import type { OrigenDelTexto, PeticionDeEscribir } from "@/components/library/ventana-entreno/tipos";
import {
  deshacerEscribirEntreno,
  escribirEntreno,
  leerConIA,
} from "@/app/(app)/library/escribir-entreno-actions";
import {
  medirImpactoDeEscribirCelda,
  type ImpactoDeEscribirCelda,
} from "@/app/(app)/library/cell-edit-impact-actions";
import { descartarDerivada, deshacerDescarte } from "@/app/(app)/library/rejilla-derivada-actions";
import { leerPeldanosDelNivel } from "@/app/(app)/library/ventana-entreno-actions";
import type { NivelLleno } from "@/lib/library/generar-diez-niveles";
import type { PeldanosDelNivel } from "@/lib/library/ventana-entreno/peldanos-del-nivel";
import { guardarAunquePierda } from "@/lib/library/guardar-aunque-pierda";
import { buscarDuplicado } from "@/lib/library/firma-exacta";
import { CLAVE_PEGADO_PARA_IMPORTAR, leerEntreno, type LecturaDeEntreno } from "@/lib/library/lectura-de-entreno";
import { queSeGuarda, trozosDeLaLectura, type Trozos } from "@/lib/library/ventana-entreno/trozos";
import { NIVEL_DE_REFERENCIA, SCAFFOLD_LEVELS, SCAFFOLD_OBJECTIVES, SCAFFOLD_ZONE_CODES } from "@/lib/library/catalog-scaffold";
import { TOPE_ESPINA } from "@/lib/library/tope-espina";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { cn } from "@/lib/utils";

const NOMBRE_DISCIPLINA: Record<DisciplineCode, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

/** El nivel de referencia (N10): el que se propone sin coordenada. */

type Destino = number | "nuevo";

const SELECT =
  "h-11 rounded-[10px] border-0 bg-secondary px-3 text-[15px] text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70";

export function VentanaDeEntreno({
  peticion,
  onCerrar,
}: {
  peticion: PeticionDeEscribir;
  onCerrar: () => void;
}) {
  const router = useRouter();
  const fija = peticion.coordenada ?? null;
  const casilla = peticion.casilla ?? null;
  const textoInicial = peticion.texto ?? "";

  const [texto, setTexto] = React.useState(textoInicial);
  const [origen, setOrigen] = React.useState<OrigenDelTexto>(peticion.origen ?? "escrito");
  const [prosaDeLaIA, setProsaDeLaIA] = React.useState<string | null>(null);
  const [leyendoIA, setLeyendoIA] = React.useState(false);
  const [guardando, setGuardando] = React.useState(false);
  const [descartando, setDescartando] = React.useState(false);
  const [ofrecerBajar, setOfrecerBajar] = React.useState<{ workoutId: number; nivel: number } | null>(null);
  const [nivelLleno, setNivelLleno] = React.useState<NivelLleno | null>(null);
  const [preguntarCerrar, setPreguntarCerrar] = React.useState(false);
  // «Pide un entreno» es una pestaña de la ventana: lo que la IA propone vuelve
  // aquí y se guarda por la misma regla. La planificación (`onEscrito`) no la tiene.
  const [pestana, setPestana] = React.useState<"escribir" | "ia" | "transicion">("escribir");
  const conPestanaIA = !peticion.onEscrito;

  /* ── DÓNDE VA ─────────────────────────────────────────────────────────── */
  const [disciplina, setDisciplina] = React.useState<DisciplineCode>(fija?.disciplina ?? "natacion");
  const [zonaElegida, setZonaElegida] = React.useState<string | null>(fija?.zona ?? null);
  const [objetivoElegido, setObjetivoElegido] = React.useState<string | null>(fija?.objetivo ?? null);
  const [nivelElegido, setNivelElegido] = React.useState<number>(fija?.nivel ?? NIVEL_DE_REFERENCIA);

  /* ── LA LECTURA, A CADA TECLA, Y LO QUE ÉL AJUSTA ENCIMA ───────────────── */
  const lectura = React.useMemo<LecturaDeEntreno>(() => leerEntreno(texto, disciplina), [texto, disciplina]);
  const leida = lectura.estado === "uno" ? lectura : null;
  // Sus ajustes valen para ESE texto: si vuelve a escribir, se lee de nuevo.
  const [ajuste, setAjuste] = React.useState<{ texto: string; disciplina: DisciplineCode; trozos: Trozos } | null>(
    null,
  );
  const trozos =
    ajuste && ajuste.texto === texto && ajuste.disciplina === disciplina ? ajuste.trozos : trozosDeLaLectura(lectura);
  const ajustado = Boolean(ajuste && ajuste.texto === texto);

  const textoPrincipal = trozos.principal !== null ? (trozos.trozos[trozos.principal]?.texto ?? null) : null;
  const zonaDelTexto =
    leida?.coordenadaDelTitulo?.zoneCode ??
    (textoPrincipal && textoPrincipal === leida?.principal ? leida.zona : null) ??
    (textoPrincipal ? zonaPrincipal(textoPrincipal) : null);
  const zona = zonaElegida ?? zonaDelTexto;
  const objetivo = objetivoElegido ?? leida?.coordenadaDelTitulo?.objectiveCode ?? null;
  const nivel = fija ? fija.nivel : nivelElegido;

  const guardado = queSeGuarda(lectura.estado === "varios" ? { trozos: [], principal: null } : trozos, {
    zona,
    objetivo,
  });
  const [conCalentamiento, setConCalentamiento] = React.useState(true);
  const [conVuelta, setConVuelta] = React.useState(true);

  /* ── LOS PELDAÑOS DEL NIVEL: para «Sustituir el #k» / «Añadir como #n» ── */
  // Lo leído se guarda CON la clave de lo que se pidió: si cambia el nivel,
  // lo viejo deja de valer sin tener que vaciarlo dentro del efecto.
  const claveDelNivel = zona && objetivo ? `${disciplina}|${zona}|${objetivo}|${nivel}` : null;
  const [leidoDelNivel, setLeidoDelNivel] = React.useState<{ clave: string; data: PeldanosDelNivel | null } | null>(
    null,
  );
  React.useEffect(() => {
    if (!claveDelNivel || !zona || !objetivo) return;
    let vivo = true;
    leerPeldanosDelNivel({ discipline_code: disciplina, zone_code: zona, objective_code: objetivo, level_n: nivel })
      .then((r) => {
        if (vivo) setLeidoDelNivel({ clave: claveDelNivel, data: r.ok ? r.data : null });
      })
      .catch(() => {
        if (vivo) setLeidoDelNivel({ clave: claveDelNivel, data: null });
      });
    return () => {
      vivo = false;
    };
  }, [claveDelNivel, disciplina, zona, objetivo, nivel]);
  const delNivel = leidoDelNivel && leidoDelNivel.clave === claveDelNivel ? leidoDelNivel.data : null;

  const blockId = fija?.blockId ?? delNivel?.block_id ?? null;
  const [impactoLeido, setImpactoLeido] = React.useState<{ blockId: number; data: ImpactoDeEscribirCelda | null } | null>(
    null,
  );
  React.useEffect(() => {
    if (!blockId) return;
    let vivo = true;
    medirImpactoDeEscribirCelda({ block_id: blockId })
      .then((r) => {
        if (vivo) setImpactoLeido({ blockId, data: r.ok ? r.data : null });
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [blockId]);
  const impacto = impactoLeido && impactoLeido.blockId === blockId ? impactoLeido.data : null;

  /* ── EL DESTINO ───────────────────────────────────────────────────────── */
  // Abierta sobre un peldaño suyo («tuyo»), se edita ESE; sobre una derivada,
  // se añade por defecto y se ofrece sustituir el peldaño del que sale.
  const peldanos = delNivel?.peldanos ?? [];
  const duplicado =
    guardado.principal && zona
      ? buscarDuplicado(
          guardado.principal,
          casilla?.eje === "tuyo" ? casilla.de.indice : null,
          peldanos.map((p) => ({ workout_id: p.workout_id, variation_index: p.indice, texto: p.texto })),
          disciplina,
          zona,
        )
      : null;
  const candidatoASustituir = casilla ? casilla.de.indice : null;
  const destinoInicial: Destino = casilla?.eje === "tuyo" ? casilla.de.indice : "nuevo";
  const [destinoElegido, setDestinoElegido] = React.useState<Destino | null>(null);
  const destino: Destino = destinoElegido ?? destinoInicial;
  // Los suaves entre bloques que ESE peldaño ya tiene como pieza (M16): se
  // pintan desde ahí mientras la principal sea la suya, tal cual.
  const suavesGuardados = React.useMemo(() => {
    if (typeof destino !== "number") return undefined;
    const p = peldanos.find((x) => x.indice === destino);
    if (!p?.suaves?.length || p.texto.trim() !== (guardado.principal ?? "").trim()) return undefined;
    return new Map(p.suaves.map((x) => [x.posicion, x.texto]));
  }, [destino, peldanos, guardado.principal]);
  const lleno = peldanos.length >= TOPE_ESPINA;
  const siguiente = peldanos.length + 1;

  /* ── ¿SE PUEDE GUARDAR? Y SI NO, POR QUÉ ──────────────────────────────── */
  const motivos = [...guardado.motivos];
  if (lectura.estado === "varios") motivos.unshift(`Has pegado ${lectura.cuantos} entrenos: guárdalos desde la lista de la derecha.`);
  if (impacto && !impacto.puedesEscribir) motivos.push(impacto.motivo ?? "Aquí no se puede escribir.");
  if (duplicado) motivos.push(`Ya está en N${nivel} como #${duplicado.variation_index}.`);
  const puedeGuardar = !guardando && motivos.length === 0;

  const tocado = texto !== textoInicial || ajustado || zonaElegida !== (fija?.zona ?? null);
  function pedirCerrar() {
    if (guardando) return;
    if (tocado && !ofrecerBajar) setPreguntarCerrar(true);
    else onCerrar();
  }

  /* ── ACCIONES ─────────────────────────────────────────────────────────── */
  async function pegar() {
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) {
        setTexto(t);
        setOrigen("pegado");
        setProsaDeLaIA(null);
      }
    } catch {
      toast.error("No se ha podido leer el portapapeles. Pega con el teclado en la caja.");
    }
  }

  async function queLoLeaLaIA() {
    if (!texto.trim()) return;
    setLeyendoIA(true);
    try {
      const r = await leerConIA({ texto, discipline_code: disciplina });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setTexto(r.data.notacion);
      setOrigen("ia");
      setProsaDeLaIA(r.data.prosa.trim() || null);
    } finally {
      setLeyendoIA(false);
    }
  }

  function llevarAlImportador() {
    try {
      window.sessionStorage.setItem(CLAVE_PEGADO_PARA_IMPORTAR, texto);
    } catch {
      // Sin almacenamiento: el importador se abre vacío y él vuelve a pegar.
    }
    onCerrar();
    router.push("/library/new?kind=import_tp");
  }

  const esDerivada = Boolean(casilla && casilla.eje !== "tuyo") && origen === "propuesta";
  const sePuedeDescartar =
    esDerivada && Boolean(fija) && (casilla?.nuevas ?? []).includes(texto.trim()) && !peticion.onEscrito;

  async function descartar() {
    if (!fija || !sePuedeDescartar) return;
    setDescartando(true);
    try {
      const r = await descartarDerivada({
        discipline_code: fija.disciplina,
        zone_code: fija.zona,
        objective_code: fija.objetivo,
        nivel: fija.nivel,
        texto: texto.trim(),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const token = { block_id: r.data.block_id, firma: r.data.firma };
      // Su fila en «Últimos cambios»: el deshacer la reclama (una sola vez).
      const cambioId = r.data.cambio_id;
      toast.success("Descartada.", {
        duration: 15_000,
        action: {
          label: "Deshacer",
          onClick: () => {
            void deshacerDescarte(token, cambioId).then((d) => {
              if (!d.ok) toast.error(d.error);
              peticion.onGuardado?.();
            });
          },
        },
      });
      peticion.onGuardado?.();
      onCerrar();
    } finally {
      setDescartando(false);
    }
  }

  /** `elegido`: en un nivel lleno, lo que él ha elegido sustituir. */
  async function guardar(elegido?: { destino?: Destino; sustituir?: number }) {
    if (!puedeGuardar || !zona || !objetivo || !guardado.principal) return;
    setGuardando(true);
    try {
      const res = await guardarAunquePierda((confirmar_perdida) =>
        escribirEntreno({
          discipline_code: disciplina,
          zone_code: zona,
          objective_code: objetivo,
          level_n: nivel,
          destino: elegido?.destino ?? destino,
          texto: guardado.principal!,
          // Si él ha tocado la lectura (unido, separado, cambiado papeles),
          // lo guardado ya no es la derivada tal cual: pasa a ser suyo.
          origen: ajustado && (origen === "propuesta" || origen === "maquina" || origen === "copiloto") ? "escrito" : origen,
          piezas: {
            calentamiento: conCalentamiento ? guardado.calentamiento : [],
            vuelta: conVuelta ? guardado.vuelta : [],
            // Los suaves entre bloques van siempre: son parte de la serie (M16).
            suaves: guardado.suaves,
          },
          confirmar_perdida,
          ...(esDerivada && !ajustado ? { derivada: true } : {}),
          ...(elegido?.sustituir ? { sustituir: elegido.sustituir } : {}),
        }),
      );
      if (!res) return;
      if (!res.ok) {
        if (res.nivel_lleno) {
          setNivelLleno(res.nivel_lleno);
          return;
        }
        toast.error(res.error);
        return;
      }
      setNivelLleno(null);
      const hecho = res.data;
      const donde = ` · #${hecho.variation_index}${hecho.sustituyo ? ", en el sitio de uno de la IA" : ""}`;
      const conPiezas =
        hecho.piezas.length > 0
          ? ` · con ${hecho.piezas.map((p) => (p.kind === "warmup" ? "calentamiento" : "vuelta a la calma")).join(" y ")}`
          : "";
      toast.success(`Guardado en N${nivel}${donde}${conPiezas}.`, {
        duration: 15_000,
        action: {
          label: "Deshacer",
          onClick: () => {
            void deshacerEscribirEntreno(hecho.deshacer, hecho.cambio_id).then((d) => {
              if (!d.ok) toast.error(d.error);
              else if (d.data.aviso) toast.warning(d.data.aviso, { duration: 12_000 });
              else toast.success("Deshecho: el nivel está como antes.");
              peticion.onGuardado?.();
              router.refresh();
            });
          },
        },
      });
      if (hecho.aviso) toast.warning(hecho.aviso, { duration: 12_000 });
      peticion.onGuardado?.();
      router.refresh();
      if (peticion.onEscrito) {
        peticion.onEscrito({
          workoutId: hecho.workout_id,
          blockId: hecho.block_id,
          variationIndex: hecho.variation_index,
          disciplina,
          zona,
          objetivo,
          nivel,
        });
        onCerrar();
        return;
      }
      if (hecho.ofrecer_bajar) {
        setOfrecerBajar({ workoutId: hecho.workout_id, nivel });
        return;
      }
      onCerrar();
    } finally {
      setGuardando(false);
    }
  }

  /* ── PINTAR ───────────────────────────────────────────────────────────── */
  const huecoDerecha = useHuecoDelCopiloto();
  const titulo = fija
    ? `${NOMBRE_DISCIPLINA[fija.disciplina]} · ${fija.zona} · ${fija.objetivoNombre ?? nombreDeObjetivo(fija.objetivo)} · N${fija.nivel}`
    : "Meter un entreno";

  return (
    <>
      <Dialog open onOpenChange={(v) => (v ? undefined : pedirCerrar())}>
        <DialogContent
          showCloseButton={false}
          // En el iPad con el copiloto abierto, la ventana se centra en el
          // hueco que él deja y encoge para caber en él.
          style={
            huecoDerecha > 0
              ? {
                  left: `calc((100vw - ${huecoDerecha}px) / 2)`,
                  maxWidth: `min(1160px, calc(100vw - 2rem - ${huecoDerecha}px))`,
                }
              : undefined
          }
          // Rediseño iPhone (20-dic-2026): hoja centrada de ~1160 px, fondo
          // #f2f2f7 con grupos blancos, Cancelar y Guardar arriba como en iOS.
          className="flex h-[min(788px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden rounded-2xl bg-background p-0 sm:max-w-[min(1160px,calc(100vw-2rem))]"
        >
            <header className="grid min-h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b bg-card/70 px-2 py-1.5">
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 justify-self-start px-3 text-[17px] font-normal text-acento hover:text-acento"
                onClick={pedirCerrar}
                disabled={guardando}
              >
                Cancelar
              </Button>
              <div className="min-w-0 text-center leading-tight">
                <DialogTitle className="text-[17px] font-semibold">{titulo}</DialogTitle>
                <DialogDescription className="text-[13px] text-texto-terciario">
                  {casilla
                    ? `${casilla.eje} · #${casilla.de.indice}`
                    : fija
                      ? `Entra en N${fija.nivel}`
                      : "Escríbelo, pégalo o díctalo; te digo dónde va"}
                </DialogDescription>
              </div>
              {!ofrecerBajar && pestana === "escribir" ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 justify-self-end px-3 text-[17px] font-semibold text-acento hover:text-acento disabled:text-muted-foreground"
                  onClick={() => void guardar()}
                  disabled={!puedeGuardar}
                >
                  {guardando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                  {guardando ? "Guardando…" : "Guardar"}
                </Button>
              ) : (
                <span aria-hidden />
              )}
            </header>

            {conPestanaIA && !ofrecerBajar ? (
              <div role="tablist" aria-label="Cómo lo metes" className="mx-6 mt-4 flex shrink-0 self-start rounded-[10px] bg-secondary p-[3px]">
                {(
                  [
                    ["escribir", "Escribirlo"],
                    ["ia", "Pídeselo a la IA"],
                    // Una transición no va a un bloque: solo cuando la ventana no viene con sitio.
                    ...(fija ? [] : ([["transicion", "Transición"]] as const)),
                  ] as const
                ).map(([id, etiqueta]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={pestana === id}
                    onClick={() => setPestana(id)}
                    className={cn(
                      "min-h-[34px] rounded-[8px] px-4 text-[15px] text-foreground transition-colors pointer-coarse:min-h-11",
                      pestana === id ? "bg-card font-semibold shadow-[0_1px_3px_rgb(0_0_0/0.12)] dark:bg-[#636366]" : "hover:bg-card/50",
                    )}
                  >
                    {etiqueta}
                  </button>
                ))}
              </div>
            ) : null}

            {pestana === "transicion" && conPestanaIA && !ofrecerBajar ? (
              <div className="fundido-entrada min-h-0 flex-1 overflow-y-auto p-6">
                <TransicionEnLaVentana
                  onGuardado={() => {
                    peticion.onGuardado?.();
                    router.refresh();
                  }}
                />
              </div>
            ) : pestana === "ia" && conPestanaIA && !ofrecerBajar ? (
              <div className="fundido-entrada min-h-0 flex-1 overflow-y-auto p-6">
                <PideUnEntrenoEnLaBiblioteca
                  disciplina={disciplina}
                  alGuardarEnLaVentana={(e) => {
                    setTexto(e.texto);
                    setOrigen(e.corregido ? "escrito" : "propuesta");
                    if (!fija) {
                      setDisciplina(e.disciplina);
                      setZonaElegida(e.zona);
                      setObjetivoElegido(e.objetivo);
                      setNivelElegido(e.nivel);
                    }
                    setPestana("escribir");
                  }}
                />
              </div>
            ) : ofrecerBajar ? (
              <div className="min-h-0 flex-1 overflow-y-auto p-6">
                <BajarAOtrosNiveles
                  workoutId={ofrecerBajar.workoutId}
                  nivel={ofrecerBajar.nivel}
                  onCerrar={onCerrar}
                  onCambio={() => {
                    peticion.onGuardado?.();
                    router.refresh();
                  }}
                />
              </div>
            ) : (
              <div className="fundido-entrada grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:overflow-hidden">
                {/* ── DERECHA (a una columna, debajo): dónde va y «Al guardar».
                    Va primero en el código y `order-2` lo lleva a su sitio. ── */}
                <section className="order-2 flex min-h-0 flex-col gap-4 overflow-y-auto px-6 pt-2 pb-6 lg:pt-6 lg:pl-3">

                  <DondeVa
                    fija={Boolean(fija)}
                    disciplina={disciplina}
                    zona={zona}
                    zonaDeducida={zonaElegida === null && zona !== null}
                    objetivo={objetivo}
                    nivel={nivel}
                    onDisciplina={(d) => React.startTransition(() => setDisciplina(d))}
                    onZona={(z) => React.startTransition(() => setZonaElegida(z))}
                    onObjetivo={(o) => React.startTransition(() => setObjetivoElegido(o))}
                    onNivel={(n) => React.startTransition(() => setNivelElegido(n))}
                  />
                  {/* Cambiar disciplina, zona, objetivo o nivel funde lo de debajo
                      (los setters van en `startTransition`; clase `fundido`). */}
                  <Transicion update="fundido" default="none">
                    <div className="flex flex-col gap-4">
                  {casilla && casilla.delEje.length > 1 ? (
                    <OtrasDelEje
                      eje={casilla.eje}
                      otras={casilla.delEje}
                      actual={texto}
                      onElegir={(t) => {
                        setTexto(t);
                        setOrigen("propuesta");
                        setProsaDeLaIA(null);
                      }}
                    />
                  ) : null}

                  {guardado.calentamiento.length > 0 || guardado.vuelta.length > 0 ? (
                    <fieldset className="flex flex-col gap-1.5 rounded-xl bg-card px-4 py-3 shadow-tarjeta">
                      <legend className="px-1 text-sm font-medium">Piezas de N{nivel}</legend>
                      <p className="text-xs leading-snug text-muted-foreground">
                        Sustituyen las que tiene este nivel, para todos sus atletas. Si ya tienes una igual, se usa esa.
                      </p>
                      {guardado.calentamiento.length > 0 ? (
                        <MarcarPieza
                          marcada={conCalentamiento}
                          onCambio={setConCalentamiento}
                          etiqueta="Calentamiento"
                          partes={guardado.calentamiento}
                        />
                      ) : null}
                      {guardado.vuelta.length > 0 ? (
                        <MarcarPieza
                          marcada={conVuelta}
                          onCambio={setConVuelta}
                          etiqueta="Vuelta a la calma"
                          partes={guardado.vuelta}
                        />
                      ) : null}
                    </fieldset>
                  ) : null}

                  {guardado.principal && zona && objetivo ? (
                    <div className="flex flex-col gap-2.5 rounded-xl bg-card p-4 shadow-tarjeta">
                      {nivelLleno ? (
                        <ElegirQueSustituir
                          lleno={nivelLleno}
                          disabled={guardando}
                          onElegir={(e) => void guardar(e)}
                        />
                      ) : (
                        <ElegirDestino
                          nivel={nivel}
                          peldanos={peldanos}
                          cuantos={delNivel ? peldanos.length : null}
                          candidato={candidatoASustituir}
                          destino={destino}
                          lleno={lleno}
                          siguiente={siguiente}
                          enElCalendario={impacto?.enElCalendario ?? null}
                          onDestino={setDestinoElegido}
                        />
                      )}
                    </div>
                  ) : null}
                    </div>
                  </Transicion>
                </section>

                {/* ── IZQUIERDA (a una columna, arriba): el texto y cómo lo he
                    leído («Lo leo así»). ── */}
                <div className="order-1 flex min-h-0 flex-col gap-4 overflow-y-auto px-6 pt-6 pb-2 lg:pr-3 lg:pb-6">
                  {peticion.nota ? (
                    <p className="rounded-lg border bg-muted/30 px-3 py-2 text-sm leading-snug text-muted-foreground">
                      {peticion.nota}
                    </p>
                  ) : null}
                  <label htmlFor="ventana-entreno-texto" className="px-4 text-[13px] text-texto-terciario">
                    Escríbelo como siempre, pégalo o díctalo
                  </label>
                  <Textarea
                    id="ventana-entreno-texto"
                    value={texto}
                    onChange={(e) => {
                      setTexto(e.target.value);
                      if (origen === "ia" || origen === "propuesta" || origen === "maquina" || origen === "copiloto")
                        setOrigen("escrito");
                    }}
                    onPaste={() => setOrigen("pegado")}
                    rows={6}
                    placeholder={'Ej.: 400 suave + 6x200/20" Z2 + 200 suave'}
                    className="min-h-40 resize-none rounded-xl border-0 bg-card px-4 py-3 font-mono text-[18px] leading-[1.6] shadow-tarjeta"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="contents [&_button]:min-h-11 [&_button]:min-w-11">
                      <VoiceButton
                        variant="inline"
                        onTranscript={(t) => {
                          setTexto((prev) => (prev.trim() ? `${prev.trim()}\n${t}` : t));
                          setOrigen("dictado");
                        }}
                      />
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 rounded-full bg-acento-tinte px-3.5 text-[15px] font-medium text-[#08524d] hover:bg-acento-tinte/80 dark:text-acento"
                      onClick={() => void pegar()}
                    >
                      <ClipboardPaste className="size-4" aria-hidden />
                      Pegar
                    </Button>
                  </div>
                  {prosaDeLaIA ? (
                    <p className="text-sm leading-snug text-muted-foreground">
                      La IA ha dejado fuera de la notación: «{prosaDeLaIA}»
                    </p>
                  ) : null}


                  {lectura.estado === "varios" ? (
                    <VariosEntrenos
                      texto={texto}
                      disciplina={disciplina}
                      onAbrirUno={(t) => {
                        setTexto(t);
                        setOrigen("pegado");
                      }}
                      onGuardado={() => {
                        peticion.onGuardado?.();
                        router.refresh();
                        onCerrar();
                      }}
                      onLlevarAlImportador={llevarAlImportador}
                    />
                  ) : (
                    <ComoLoHeLeido
                      trozos={trozos}
                      disciplina={disciplina}
                      zona={zona}
                      notas={ajustado ? [] : (leida?.notas ?? [])}
                      hayTexto={texto.trim().length > 0}
                      leyendoIA={leyendoIA}
                      onCambio={(t) => setAjuste({ texto, disciplina, trozos: t })}
                      onQueLoLeaLaIA={() => void queLoLeaLaIA()}
                      suavesGuardados={suavesGuardados}
                    />
                  )}

                </div>
              </div>
            )}

            {!ofrecerBajar && pestana === "escribir" ? (
              <footer className="flex min-h-14 shrink-0 flex-wrap items-center justify-end gap-2.5 border-t bg-card/70 px-6 py-2.5">
                <p className="mr-auto text-sm text-muted-foreground" aria-live="polite">
                  {motivos.length > 0
                    ? motivos.join(" ")
                    : guardado.sinGuardar.length > 0
                      ? `${guardado.sinGuardar.length === 1 ? "Una serie principal no se guarda" : `${guardado.sinGuardar.length} series principales no se guardan`}: elige cuál va al peldaño o únelas.`
                      : nivel > 1 && !peticion.onEscrito
                        ? "Al guardar te enseño cómo quedaría en los otros niveles."
                        : `Se queda en N${nivel}: no toca otros niveles.`}
                </p>
                {sePuedeDescartar ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => void descartar()}
                    disabled={guardando || descartando}
                  >
                    {descartando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                    Descartar
                  </Button>
                ) : null}
                {/* Cancelar y Guardar van ARRIBA, en la cabecera de la hoja (iOS). */}
              </footer>
            ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog open={preguntarCerrar} onOpenChange={setPreguntarCerrar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar sin guardar?</AlertDialogTitle>
            <AlertDialogDescription>Se pierde lo que has escrito en esta ventana.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Seguir escribiendo</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              onClick={() => {
                setPreguntarCerrar(false);
                onCerrar();
              }}
            >
              Cerrar sin guardar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function nombreDeObjetivo(code: string): string {
  return SCAFFOLD_OBJECTIVES.find((o) => o.code === code)?.name ?? code;
}

/**
 * EL HUECO QUE DEJA EL COPILOTO: el ancho de su columna anclada
 * (`#library-copilot-aside`, `library-workspace.tsx`) si está a la vista, para
 * centrar la ventana en lo que queda (su decisión 27). 0 si no está.
 */
function useHuecoDelCopiloto(): number {
  const [ancho, setAncho] = React.useState(0);
  React.useEffect(() => {
    const aside = document.getElementById("library-copilot-aside");
    if (!aside) return;
    const medir = () => setAncho(aside.hidden ? 0 : Math.round(aside.getBoundingClientRect().width));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(aside);
    const mo = new MutationObserver(medir);
    mo.observe(aside, { attributes: true, attributeFilter: ["hidden"] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);
  return ancho;
}

/* -------------------------------------------------------------------------- */
/* Piezas de la ventana                                                        */
/* -------------------------------------------------------------------------- */

function DondeVa({
  fija,
  disciplina,
  zona,
  zonaDeducida,
  objetivo,
  nivel,
  onDisciplina,
  onZona,
  onObjetivo,
  onNivel,
}: {
  fija: boolean;
  disciplina: DisciplineCode;
  zona: string | null;
  zonaDeducida: boolean;
  objetivo: string | null;
  nivel: number;
  onDisciplina: (d: DisciplineCode) => void;
  onZona: (z: string) => void;
  onObjetivo: (o: string) => void;
  onNivel: (n: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl bg-card p-4 shadow-tarjeta">
      <span className="text-[13px] text-texto-terciario">
        Dónde va{" "}
        {!fija && zonaDeducida ? (
          <span className="font-normal">· deducido del texto, cámbialo si no es</span>
        ) : null}
      </span>
      <div className={cn("grid gap-2", fija ? "grid-cols-3" : "grid-cols-2")}>
        {!fija ? (
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Disciplina
            <select className={SELECT} value={disciplina} onChange={(e) => onDisciplina(e.target.value as DisciplineCode)}>
              {(Object.keys(NOMBRE_DISCIPLINA) as DisciplineCode[]).map((d) => (
                <option key={d} value={d}>
                  {NOMBRE_DISCIPLINA[d]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Zona
          <select className={SELECT} value={zona ?? ""} disabled={fija} onChange={(e) => onZona(e.target.value)}>
            <option value="" disabled>
              Elige zona
            </option>
            {SCAFFOLD_ZONE_CODES.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Objetivo
          <select className={SELECT} value={objetivo ?? ""} disabled={fija} onChange={(e) => onObjetivo(e.target.value)}>
            <option value="" disabled>
              Elige objetivo
            </option>
            {SCAFFOLD_OBJECTIVES.map((o) => (
              <option key={o.code} value={o.code}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Nivel
          <select className={SELECT} value={nivel} disabled={fija} onChange={(e) => onNivel(Number(e.target.value))}>
            {[...SCAFFOLD_LEVELS].reverse().map((n) => (
              <option key={n} value={n}>
                N{n}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

/** Las derivadas de la columna tocada de la rejilla: tocar una la pone en la caja. */
function OtrasDelEje({
  eje,
  otras,
  actual,
  onElegir,
}: {
  eje: string;
  otras: string[];
  actual: string;
  onElegir: (texto: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-label={`Otras ${eje}`}>
      <span className="text-sm text-muted-foreground">Otras {eje}</span>
      <div className="flex flex-wrap gap-1.5">
        {otras.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onElegir(t)}
            aria-pressed={actual.trim() === t}
            className={cn(
              "min-h-11 rounded-lg border px-2.5 py-1 text-left font-mono text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
              actual.trim() === t && "border-foreground/60 bg-muted",
            )}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

function MarcarPieza({
  marcada,
  onCambio,
  etiqueta,
  partes,
}: {
  marcada: boolean;
  onCambio: (v: boolean) => void;
  etiqueta: string;
  partes: string[];
}) {
  return (
    <label className="flex min-h-11 items-start gap-2.5 text-sm">
      <input type="checkbox" className="mt-0.5 size-5" checked={marcada} onChange={(e) => onCambio(e.target.checked)} />
      <span>
        {etiqueta}: <code className="font-mono">{partes.join(" + ")}</code>
      </span>
    </label>
  );
}

/** «Sustituir el #k» / «Añadir como #n»: dos botones, y el que vale se marca. */
function ElegirDestino({
  nivel,
  peldanos,
  cuantos,
  candidato,
  destino,
  lleno,
  siguiente,
  enElCalendario,
  onDestino,
}: {
  nivel: number;
  peldanos: PeldanosDelNivel["peldanos"];
  /** `null` mientras no se sabe (cargando o la consulta falló). */
  cuantos: number | null;
  candidato: number | null;
  destino: Destino;
  lleno: boolean;
  siguiente: number;
  enElCalendario: number | null;
  onDestino: (d: Destino) => void;
}) {
  const sustituible = candidato !== null ? (peldanos.find((p) => p.indice === candidato) ?? null) : null;
  const elegidoOtro = typeof destino === "number" && destino !== candidato ? destino : null;
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-sm font-medium text-muted-foreground">
        {cuantos === null ? `N${nivel}` : `N${nivel} tiene ${cuantos} peldaño${cuantos === 1 ? "" : "s"}.`}
      </span>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {candidato !== null ? (
          <BotonDestino
            marcado={destino === candidato}
            onClick={() => onDestino(candidato)}
            titulo={`Sustituir el #${candidato}`}
            detalle={
              sustituible?.en_uso || (enElCalendario ?? 0) > 0
                ? "Está en uso: lo verán sus atletas"
                : (sustituible?.texto ?? "")
            }
          />
        ) : null}
        <BotonDestino
          marcado={destino === "nuevo"}
          onClick={() => onDestino("nuevo")}
          titulo={lleno ? "Añadir (el nivel está lleno)" : `Añadir como #${siguiente}`}
          detalle={lleno ? "Te enseño cuál sustituir" : "Sin tocar los que hay"}
        />
        {candidato === null && peldanos.length > 0 ? (
          <label className="flex flex-col gap-1 text-xs text-muted-foreground sm:col-span-2">
            O sustituir uno que ya hay
            <select
              className={SELECT}
              value={elegidoOtro ?? ""}
              onChange={(e) => onDestino(e.target.value ? Number(e.target.value) : "nuevo")}
            >
              <option value="">No sustituir ninguno</option>
              {peldanos
                .filter((p) => !p.candado)
                .map((p) => (
                  <option key={p.workout_id} value={p.indice}>
                    #{p.indice} · {p.texto.slice(0, 60)}
                    {p.suyo ? "" : " · IA"}
                    {p.en_uso ? " · en uso" : ""}
                  </option>
                ))}
            </select>
          </label>
        ) : null}
      </div>
    </div>
  );
}

function BotonDestino({
  marcado,
  onClick,
  titulo,
  detalle,
}: {
  marcado: boolean;
  onClick: () => void;
  titulo: string;
  detalle: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={marcado}
      onClick={onClick}
      className={cn(
        "flex min-h-11 flex-col gap-1 rounded-xl border bg-background px-3.5 py-3 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
        marcado ? "border-foreground" : "border-border",
      )}
    >
      <span className="text-sm font-semibold">{titulo}</span>
      {detalle ? <span className="line-clamp-2 text-xs text-muted-foreground">{detalle}</span> : null}
    </button>
  );
}

/**
 * NIVEL LLENO: sus peldaños, para que elija cuál sustituir. Uno suyo se
 * sustituye en su sitio; uno de máquina, archivándolo. Los que están en uso no
 * se tocan. (La fase 3 lo completa con el propuesto y los candados.)
 */
/**
 * El que se propone quitar de un nivel lleno: el de máquina libre más alto
 * (la misma regla que aplica el guardado solo), y si no hay, el suyo libre más
 * alto. Nunca uno en uso.
 */
export function propuestoParaSustituir<T extends { variation_index: number; en_uso: boolean; maquina: boolean }>(
  filas: readonly T[],
): T | null {
  const libres = filas.filter((f) => !f.en_uso).sort((a, b) => b.variation_index - a.variation_index);
  return libres.find((f) => f.maquina) ?? libres[0] ?? null;
}

function ElegirQueSustituir({
  lleno,
  disabled,
  onElegir,
}: {
  lleno: NivelLleno;
  disabled: boolean;
  onElegir: (e: { destino?: number; sustituir?: number }) => void;
}) {
  const filas = [
    ...lleno.suyos.map((p) => ({ ...p, maquina: false })),
    ...lleno.candidatos_maquina.map((p) => ({ ...p, maquina: true })),
  ].sort((a, b) => a.variation_index - b.variation_index);
  const propuesto = propuestoParaSustituir(filas);
  const enOrden = propuesto ? [propuesto, ...filas.filter((f) => f !== propuesto)] : filas;
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-label={`Sustituir en N${lleno.nivel}`} data-testid="nivel-lleno">
      <span className="text-sm font-medium">N{lleno.nivel} está lleno: ¿cuál sustituyes?</span>
      <span className="text-xs text-muted-foreground">
        {propuesto ? "Te propongo el que menos se usa. " : ""}Los que están en uso no se pueden quitar sin avisar.
      </span>
      <div className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
        {enOrden.map((f) => (
          <button
            key={f.workout_id}
            type="button"
            disabled={disabled || f.en_uso}
            onClick={() => onElegir(f.maquina ? { sustituir: f.workout_id } : { destino: f.variation_index })}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-lg border bg-background px-3 py-1.5 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
          >
            <span className="w-8 shrink-0 tabular-nums text-muted-foreground">#{f.variation_index}</span>
            <code className="min-w-0 flex-1 break-words font-mono">{f.texto}</code>
            {f.maquina ? <MarcaDeIA /> : null}
            {f.en_uso ? <span className="shrink-0 rounded bg-muted px-1.5 text-xs text-muted-foreground">en uso</span> : null}
            {f === propuesto ? <span className="shrink-0 rounded bg-primary/10 px-1.5 text-xs text-primary">Te propongo este</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
