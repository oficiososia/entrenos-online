"use client";

/**
 * LA REVISIÓN de un informe (MOTOR-UNICO.md §5.3–5.5): la vista densa con la
 * edición en su sitio (texto y nota; ocultar las secciones que se pueden), la
 * tabla de cifras con regla, grado y fuente (D2: una cifra se cambia por su
 * respuesta, que genera otra versión), la tabla de secciones con su origen y
 * su validador (y Mantener o Retirar una enmienda en conflicto), los
 * parámetros de cada regla (⚙, dentro de su `rango_editable`; otra versión),
 * los cambios frente a lo entregado (y si son materiales para la D-7) y el
 * historial. La versión aprobada se imprime en A4 (`/imprimir`, canal PDF). Encima, las acciones del momento:
 * Generar o Rechazar (D12) una petición; Regenerar, Descartar y Aprobar un
 * borrador (con el modo D-7, D1, y los canales); Entregar lo aprobado.
 *
 * UNA GUÍA se ve tal como saldrá: el pintor de verdad (`vista-de-la-guia.tsx`)
 * en móvil o A4, con «Abrir»; sus textos, para editarlos y ocultarlos, en
 * «Textos». Un informe personal: la revisión densa, su A4, si le llega por
 * Nexo (un atleta) lo que verá en la app: el MISMO pintor que el A4
 * (`InformeCarrera`, vía `informe-a4.tsx`) en un teléfono de 375 px, donde se
 * recoloca solo (container queries de su CSS), y, si
 * le llega por correo (una petición pública), el correo tal como lo recibirá. La guía no se rehace a D-7 (`sin_d7`):
 * los días que faltan salen en neutro, no en rojo.
 *
 * iPad: horizontal (≥ 1280) vista a la izquierda y datos a la derecha;
 * vertical, pestañas y la barra de acciones fija abajo. Sin hover: todo son
 * botones de 44 px. La monta `app/(app)/competiciones/[id]/page.tsx`.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import {
  aprobarAction,
  cambiarBibliotecaAction,
  cambiarParametroAction,
  cambiarRespuestaAction,
  cambiarRespuestasAction,
  descartarAction,
  enmendarNotaAction,
  enmendarTextoAction,
  entregarAction,
  generarAction,
  reintentarAction,
  mantenerEnmiendaAction,
  ocultarSeccionAction,
  rechazarAction,
  retirarEnmiendaAction,
} from "@/app/(app)/competiciones/actions";
import { OptionButton } from "@/components/athletes/athlete-fields";
import { EditorDelHotel } from "@/components/competiciones/editor-del-hotel";
import { Badge } from "@/components/ui/badge";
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fmtHoraDelDiaD, TEXTO_DEL_DIA_D } from "@/lib/preparacion-carrera/dia-d";
import { fmtEntre } from "@/lib/preparacion-carrera/rango";
import { filasDeCifras } from "@/lib/preparacion-carrera/filas-de-cifras";
import type { CorreoParaVer } from "@/lib/preparacion-carrera/correo-html";
import type { EntornoDelInforme } from "@/lib/preparacion-carrera/entorno-del-informe";
import type { CifrasDelInforme, FotoDeLaCarrera, RespuestasDelFormulario, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import { LIMITES_NUMERICOS_DE_RESPUESTA, VALORES_DE_RESPUESTA } from "@/lib/preparacion-carrera/modelo";
import { esDelCatalogo, type ProductoDeNutricion, type ProductoElegido } from "@/lib/preparacion-carrera/productos";
import { textoDelHotel, validarHotel } from "@/lib/preparacion-carrera/hotel/respuesta";
import { nombreDeLaVariante } from "@/lib/preparacion-carrera/productos-variantes";
import type { CambioMaterial, ComparacionConLaEntregada, DecisionDeLaD7, FaseDeLaBandeja, ModoD7 } from "@/lib/preparacion-carrera/motor/ciclo";
import type { Canal, Enmienda, VersionLigera } from "@/lib/preparacion-carrera/motor/queries";
import type { BibliotecasParaElegir, ParametroEditable } from "@/lib/preparacion-carrera/motor/servidor";
import type { PlanoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import type { ParametrosDelEntrenador } from "@/lib/preparacion-carrera/reglas";
import { datosDelInformePersonal } from "@/lib/preparacion-carrera/datos-del-informe-personal";
import { cn } from "@/lib/utils";
import { entregadaSinRevisar, textoDelFallo } from "@/lib/preparacion-carrera/motor/ciclo";

import {
  BLOQUE_DE_CIFRAS,
  CAMBIO_DE_TEXTO,
  CAMBIO_MATERIAL,
  CANAL,
  DECISION_D7,
  ESTADO_DE_VERSION,
  etiquetaDelParametro,
  FASE,
  fmtDiaCorto,
  fmtMomento,
  MODO_D7,
  PREGUNTA,
  RESULTADO,
  ROTULOS_DE_RESPUESTA,
  rotuloDeRechazo,
} from "./etiquetas";
import type { FilaDelHistorial } from "./historial";
import { MarcarComoEntregado } from "./acciones-del-pdf";
import { ConfirmarGasto, COSTE_DE_REGENERAR } from "./confirmar-gasto";
import { EntregaProgramada } from "./entrega-programada";
import { POR_DEFECTO, SelectorDeIdeas } from "./lanzar";
import { ParaEnviarTu } from "./para-enviar-tu";
import { avisosQueFirma, cifrasQueFirma } from "./resumen-de-aprobar";
import { abrirElInforme, InformeA4, InformeEnElTelefono } from "./informe-a4";
import { filasDeLasTomas, InformeDenso, textoDeLosAvisos, TrazaCorta, valorDeCifra, type AccionDeLasTomas } from "./informe-denso";
import { EditorDeProductos, ElegirCafeina, mismosProductos, type SiNo } from "./productos-elegidos";
import { abrirLaGuia, abrirVentanaEnBlanco, guardarLaGuiaEn, SelectorDeFormato, useGuiaDeLaVersion, VistaDeLaGuia, type FormatoDeLaVista } from "./vista-de-la-guia";
import { VistaDelCorreo } from "./vista-del-correo";

export interface CanalDisponible {
  canal: Canal;
  disponible: boolean;
  motivo: string | null;
  /** Cómo se llama aquí si no es el de siempre (`CANAL`): `nexo` en una petición pública es «En su enlace». */
  rotulo?: string;
}

/** «Canal: resultado» de una entrega, con el nombre del canal en ESTE expediente («En su enlace: lista»). */
export function entregaDicha(canales: readonly CanalDisponible[], e: { canal: Canal; resultado: keyof typeof RESULTADO }): string {
  const rotulo = canales.find((c) => c.canal === e.canal)?.rotulo;
  // En su enlace no hay aviso que mandar (`sin_proveedor`): la entrega es que ya la ve.
  if (rotulo && e.canal === "nexo") return `${rotulo}: ${e.resultado === "fallo" ? RESULTADO.fallo : "lista"}`;
  return `${rotulo ?? CANAL[e.canal]}: ${RESULTADO[e.resultado]}`;
}

export interface DatosDeLaRevision {
  informeId: string;
  /** Una guía (alcance genérico) se ve con su pintor; un personal, en denso. */
  tipo: "personal" | "guia";
  /** ¿Se rehace a D-7? (`d7_modo` distinto de `sin_d7`): si no, los días que faltan van en neutro. */
  d7Aplica: boolean;
  /** El correo de entrega tal como lo recibirá la persona (solo la guía, a quien la pida); null = no le llega por correo. */
  correo: CorreoParaVer | null;
  hoy: string;
  fase: FaseDeLaBandeja;
  /** (55) La versión que sale sola a su hora (`leerProgramadas`); null = nada programado. */
  programada?: { n: number; entregar_a: string } | null;
  destinatario: string;
  /** En el papel: el nombre del atleta o la etiqueta del externo; null en una petición (no se ve). */
  para: string | null;
  /** Quién lo prepara (la portada del papel y la firma del correo). */
  entrenador: string | null;
  carrera: { id: string | null; nombre: string; fecha: string | null; ciudad: string | null };
  dias: number | null;
  versiones: VersionLigera[];
  /** La versión que se ve; null = no hay ninguna todavía. */
  version: {
    n: number;
    estado: VersionLigera["estado"];
    motivo: VersionLigera["motivo"];
    editable: boolean;
    foto: FotoDeLaCarrera | null;
    cifras: CifrasDelInforme | null;
    respuestas: RespuestasDelFormulario;
    /** El entorno congelado en la versión (`entradas.entorno`): los supermercados de «Para comprar lo que te falta» del A4. */
    entorno?: EntornoDelInforme | null;
    /** Los parámetros del entrenador aplicados en la versión (`entradas.parametros`): los lee el pintor («Mañana», el margen del cajón). */
    parametrosDeLaVersion?: ParametrosDelEntrenador | null;
    cambios: Record<string, unknown> | null;
    /** Frente a la entregada (si es otra): textos de cada sección y cifras pintadas (`comparacionConLaEntregada`); null = no hay con qué comparar. */
    comparacion: ComparacionConLaEntregada | null;
    error: string | null;
    /** Lleva `generando` más de lo que se espera (`estaColgada`): cuenta como fallida. */
    colgada?: boolean;
  } | null;
  secciones: SeccionDelInforme[];
  /** Las secciones visibles que la guía no pinta por falta de datos (`seccionesSinDatos`): en la tabla, «sin datos». */
  sinDatos: string[];
  conflictos: string[];
  rechazos: Record<string, string[]>;
  enmiendasVigentes: Enmienda[];
  /** La versión que ve la persona hoy (en la fila); null = nada. */
  entregada: number | null;
  editables: string[];
  ocultables: string[];
  marcadores: string[];
  solicitud: RespuestasDelFormulario | null;
  rechazo: string | null;
  canales: CanalDisponible[];
  d7Defecto: ModoD7;
  historial: FilaDelHistorial[];
  nota: string;
  /** Topes del texto y la nota (`TOPES_DE_ENMIENDA`, motor/enmiendas.ts). */
  topes: { texto: number; nota: number };
  /** Por regla (`R1`…), los parámetros que se pueden cambiar desde aquí (⚙). */
  parametros: Record<string, ParametroEditable[]>;
  /** La validación final de la versión abierta: textos que pasan / con texto. */
  validador: { validas: number; conTexto: number } | null;
  /** ¿Es material lo que cambió frente a lo entregado (D1)? Y, en una D-7, qué haría con el modo elegido. */
  material: { material: boolean; motivos: CambioMaterial[]; d7: DecisionDeLaD7 | null } | null;
  /** La versión aprobada o entregada que se imprime en A4; null = ninguna. */
  imprimir: number | null;
  /** ¿Está apuntada la entrega por PDF de esa versión? */
  pdfEntregado: boolean;
  /** Los activos del catálogo de productos (el selector de «✎ resp» de Tomas y la discrepancia de cada ficha). */
  productos?: ProductoDeNutricion[];
  /** El crédito de Open-Meteo para el A4 (lo pone la página: `open-meteo.ts` es del servidor). */
  atribucionDelTiempo?: string | null;
  /** Una persona externa (sin cuenta): su A4 lleva en la portada el aviso de privacidad. */
  esExterno?: boolean;
  /** La URL absoluta de la política (`politicaPrivacidadUrl()`, del servidor), para ese aviso. */
  politicaPrivacidadUrl?: string | null;
  /** Los mapas del recorrido (`leerMapasDeLaFila`, en el servidor): los pinta como /imprimir. */
  mapas?: readonly PlanoParaPintar[] | null;
  /** ¿Le llega por Nexo (un atleta, con plan)? Entonces la pestaña «Nexo»: el informe a ancho de teléfono. */
  porNexo?: boolean;
  /** ¿Le llega por CORREO (una guía; una petición pública ya no, migración 41)? Lo manda el entrenador: «Para enviar tú» tras aprobar (decisión del dueño, 29-nov). */
  porCorreo?: boolean;
  /** ¿Está apuntado el envío por correo de la versión aprobada? */
  correoEnviado?: boolean;
  /**
   * El selector «Ideas de hidratos» (`bibliotecasParaElegir`, PLAN-INTEGRACION-PABLO §4 A6): las
   * bibliotecas aprobadas y la de este informe. null = sin selector (sin aprobadas, una guía o
   * alguien que no consta adulto: X9).
   */
  bibliotecas?: BibliotecasParaElegir | null;
}

type Pestana = "vista" | "cifras" | "secciones" | "historial" | "chat";

/** Lo que se ve de una guía en la columna de la vista; y de un informe personal. */
type VistaDeGuia = FormatoDeLaVista | "textos" | "correo";
type VistaDePersonal = "revision" | "a4" | "correo" | "nexo";

/** Una huella corta de lo que se ve (para volver a pedir la guía tras una enmienda). */
function selloDe(partes: readonly unknown[]): string {
  const t = JSON.stringify(partes);
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
  return `${t.length}-${(h >>> 0).toString(36)}`;
}

/** «D-5» (en rojo si urge) o, si la D-7 no aplica, «faltan 5 días» en neutro. */
function DiasQueFaltan({ dias, urge, d7Aplica }: { dias: number; urge: boolean; d7Aplica: boolean }) {
  if (!d7Aplica) return <span> · {dias === 0 ? "hoy" : dias === 1 ? "falta 1 día" : `faltan ${dias} días`}</span>;
  return <span className={cn(" font-mono", urge && "font-semibold text-destructive")}> · D-{dias}</span>;
}

/** Los modos de la D-7 en la hoja de aprobar: «Revisar» primero (P-1 del dueño, privacidad por defecto). */
export const ORDEN_DE_LA_D7: readonly ModoD7[] = ["revisar", "sola_si_no_cambia", "sin_d7"];

/* ── Piezas ───────────────────────────────────────────────────────────────── */

function Rechazos({ rechazos }: { rechazos: Array<{ clave: string; fragmento: string }> }) {
  if (rechazos.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {rechazos.map((r, i) => (
        <li key={`${r.clave}-${i}`}>
          <Badge variant="destructive">
            ✗ {rotuloDeRechazo(r.clave)}
            {r.fragmento ? ` «${r.fragmento}»` : ""}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

function Editor({
  titulo,
  inicial,
  tope,
  marcadores,
  guardar,
  cerrar,
}: {
  titulo: string;
  inicial: string;
  tope: number;
  marcadores: string[];
  guardar: (texto: string) => Promise<{ ok: boolean; error?: string; rechazos?: Array<{ clave: string; fragmento: string }> }>;
  cerrar: () => void;
}) {
  const [texto, setTexto] = React.useState(inicial);
  const [pendiente, startTransition] = React.useTransition();
  const [rechazos, setRechazos] = React.useState<Array<{ clave: string; fragmento: string }>>([]);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{titulo}</span>
        <div className="flex gap-2">
          <Button
            size="lg"
            className="min-h-11"
            disabled={pendiente || texto.trim().length > tope}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                const r = await guardar(texto);
                if (!r.ok) {
                  setRechazos(r.rechazos ?? []);
                  setError(r.error ?? "No se pudo guardar.");
                  return;
                }
                cerrar();
              })
            }
          >
            Guardar
          </Button>
          <Button variant="outline" size="lg" className="min-h-11" disabled={pendiente} onClick={cerrar}>
            Cancelar
          </Button>
        </div>
      </div>
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={6} disabled={pendiente} aria-label={titulo} />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={cn("tabular-nums", texto.trim().length > tope ? "text-destructive" : "text-muted-foreground")}>
          {texto.trim().length.toLocaleString("es-ES")} / {tope.toLocaleString("es-ES")}
        </span>
        <Rechazos rechazos={rechazos} />
        {error && rechazos.length === 0 ? <span className="text-destructive">{error}</span> : null}
      </div>
      {marcadores.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {marcadores.map((m) => (
            <button
              key={m}
              type="button"
              disabled={pendiente}
              onClick={() => setTexto((t) => `${t}${t.endsWith(" ") || t === "" ? "" : " "}{{${m}}}`)}
              className="foco inline-flex min-h-11 items-center rounded-md border border-border px-2 font-mono text-[11px] text-muted-foreground"
            >
              {`{{${m}}}`}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function EditorDeRespuesta({
  clave,
  actual,
  onCerrar,
  guardar,
}: {
  clave: keyof RespuestasDelFormulario | null;
  actual: unknown;
  onCerrar: () => void;
  guardar: (clave: string, valor: string | number) => Promise<void>;
}) {
  const [valor, setValor] = React.useState<string>("");
  const [pendiente, startTransition] = React.useTransition();
  const [ultima, setUltima] = React.useState<string | null>(null);
  if (clave !== ultima) {
    setUltima(clave);
    setValor(actual === null || actual === undefined ? "" : String(actual));
  }
  const tramos = clave && clave in VALORES_DE_RESPUESTA ? (VALORES_DE_RESPUESTA[clave as keyof typeof VALORES_DE_RESPUESTA] as readonly string[]) : null;
  const limites = clave && clave in LIMITES_NUMERICOS_DE_RESPUESTA ? LIMITES_NUMERICOS_DE_RESPUESTA[clave as keyof typeof LIMITES_NUMERICOS_DE_RESPUESTA] : null;
  const numero = Number(valor);
  const vale = tramos ? tramos.includes(valor) : !!limites && Number.isInteger(numero) && numero >= limites[0] && numero <= limites[1];
  return (
    <Dialog open={clave !== null} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{clave ? (PREGUNTA[clave] ?? "Respuesta") : ""}</DialogTitle>
        </DialogHeader>
        {tramos ? (
          <div role="radiogroup" className="flex flex-wrap gap-1.5">
            {tramos.map((v) => (
              <OptionButton key={v} selected={valor === v} disabled={pendiente} onClick={() => setValor(v)}>
                {ROTULOS_DE_RESPUESTA[clave as string]?.[v] ?? v}
              </OptionButton>
            ))}
          </div>
        ) : limites ? (
          <div className="flex items-center gap-2">
            <Input inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value)} className="h-11 w-32 tabular-nums" aria-label={clave ?? ""} disabled={pendiente} />
            <span className="text-xs text-muted-foreground">
              {clave === "marca_s" ? "s" : "min"} · {limites[0]}–{limites[1]}
            </span>
          </div>
        ) : null}
        <DialogFooter>
          <Button
            size="lg"
            className="min-h-11"
            disabled={pendiente || !vale}
            onClick={() =>
              startTransition(async () => {
                if (clave) await guardar(clave, tramos ? valor : Number(valor));
              })
            }
          >
            {pendiente ? "Generando…" : "Cambiar y regenerar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * «✎ resp» de las tomas (NUTRICION-TOMAS §5): los productos (`respuesta.productos`)
 * o las dos respuestas de la cafeína (`respuesta.cafeina_quiere`,
 * `respuesta.cafeina_probada`). Guardar enmienda y abre UNA versión nueva
 * (`cambiarRespuesta` / `cambiarRespuestas`); solo va lo que cambió.
 */
export function cambiosDeLaCafeina(
  antes: Pick<RespuestasDelFormulario, "cafeina_quiere" | "cafeina_probada">,
  ahora: { cafeina_quiere: SiNo | null; cafeina_probada: SiNo | null },
): Record<string, SiNo> {
  const fuera: Record<string, SiNo> = {};
  if (ahora.cafeina_quiere && ahora.cafeina_quiere !== antes.cafeina_quiere) fuera.cafeina_quiere = ahora.cafeina_quiere;
  if (ahora.cafeina_quiere === "si" && ahora.cafeina_probada && ahora.cafeina_probada !== antes.cafeina_probada) fuera.cafeina_probada = ahora.cafeina_probada;
  return fuera;
}

function EditorDeLasTomas({
  que,
  respuestas,
  catalogo,
  onCerrar,
  guardar,
}: {
  que: AccionDeLasTomas;
  respuestas: RespuestasDelFormulario;
  catalogo: readonly ProductoDeNutricion[];
  onCerrar: () => void;
  guardar: (cambios: Record<string, unknown>) => Promise<void>;
}) {
  const [pendiente, startTransition] = React.useTransition();
  const [ultimo, setUltimo] = React.useState<AccionDeLasTomas>(null);
  const [productos, setProductos] = React.useState<ProductoElegido[]>([]);
  const [cafe, setCafe] = React.useState<{ cafeina_quiere: SiNo | null; cafeina_probada: SiNo | null }>({ cafeina_quiere: null, cafeina_probada: null });
  if (que !== ultimo) {
    setUltimo(que);
    setProductos([...(respuestas.productos ?? [])]);
    setCafe({ cafeina_quiere: respuestas.cafeina_quiere ?? null, cafeina_probada: respuestas.cafeina_probada ?? null });
  }
  const cambios: Record<string, unknown> =
    que === "productos" ? (mismosProductos(productos, respuestas.productos) ? {} : { productos }) : que === "cafeina" ? cambiosDeLaCafeina(respuestas, cafe) : {};
  const hay = Object.keys(cambios).length > 0;
  return (
    <Dialog open={que !== null} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className={que === "productos" ? "sm:max-w-2xl" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>{que === "productos" ? PREGUNTA.productos : PREGUNTA.cafeina_quiere}</DialogTitle>
        </DialogHeader>
        {que === "productos" ? (
          <EditorDeProductos catalogo={catalogo} valor={productos} onChange={setProductos} disabled={pendiente} />
        ) : que === "cafeina" ? (
          <ElegirCafeina quiere={cafe.cafeina_quiere} probada={cafe.cafeina_probada} onChange={setCafe} disabled={pendiente} />
        ) : null}
        <DialogFooter>
          <Button size="lg" className="min-h-11" disabled={pendiente || !hay} onClick={() => startTransition(async () => guardar(cambios))}>
            {pendiente ? "Generando…" : "Cambiar y regenerar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * «Ideas de hidratos: [por defecto ▾]» (A6): cambiarla abre otra versión `parametros` con la
 * copia de la biblioteca elegida (lo ya aprobado no cambia). Cuesta IA: se confirma.
 */
export function IdeasDeHidratos({
  bibliotecas,
  disabled,
  cambiar,
}: {
  bibliotecas: BibliotecasParaElegir;
  disabled: boolean;
  cambiar: (bibliotecaId: string | null) => void;
}) {
  const elegida = bibliotecas.elegida ?? POR_DEFECTO;
  const [valor, setValor] = React.useState(elegida);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="revision-ideas" className="text-sm font-medium text-muted-foreground">
        Ideas de hidratos
      </label>
      <div className="w-64 max-w-full">
        <SelectorDeIdeas id="revision-ideas" opciones={bibliotecas.opciones} valor={valor} onChange={setValor} disabled={disabled} />
      </div>
      {valor !== elegida ? (
        <ConfirmarGasto rotulo="Cambiar y regenerar" titulo="¿Cambiar las ideas de hidratos?" disabled={disabled} confirmar={() => cambiar(valor === POR_DEFECTO ? null : valor)} />
      ) : null}
    </div>
  );
}

function EditorDeParametros({
  parametros,
  onCerrar,
  guardar,
}: {
  parametros: ParametroEditable[] | null;
  onCerrar: () => void;
  guardar: (p: ParametroEditable, valor: number) => Promise<void>;
}) {
  const [elegido, setElegido] = React.useState<ParametroEditable | null>(null);
  const [valor, setValor] = React.useState("");
  const [pendiente, startTransition] = React.useTransition();
  const [ultimos, setUltimos] = React.useState<ParametroEditable[] | null>(null);
  if (parametros !== ultimos) {
    setUltimos(parametros);
    const p = parametros?.[0] ?? null;
    setElegido(p);
    setValor(p ? String(p.valor) : "");
  }
  const numero = Number(valor.replace(",", "."));
  const vale = !!elegido && valor.trim() !== "" && Number.isFinite(numero) && numero >= elegido.min && numero <= elegido.max && numero !== elegido.valor;
  return (
    <Dialog open={parametros !== null} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>⚙ {parametros?.[0]?.regla ?? ""}</DialogTitle>
        </DialogHeader>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          {(parametros ?? []).map((p) => (
            <OptionButton
              key={p.clave}
              selected={elegido?.clave === p.clave}
              disabled={pendiente}
              onClick={() => {
                setElegido(p);
                setValor(String(p.valor));
              }}
            >
              {etiquetaDelParametro(p.regla, p.clave)}
            </OptionButton>
          ))}
        </div>
        {elegido ? (
          <div className="flex items-center gap-2">
            <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className="h-11 w-32 tabular-nums" aria-label={etiquetaDelParametro(elegido.regla, elegido.clave)} disabled={pendiente} />
            <span className="text-xs tabular-nums text-muted-foreground">
              {elegido.min}–{elegido.max} · por defecto {elegido.porDefecto}
            </span>
          </div>
        ) : null}
        <DialogFooter>
          <Button
            size="lg"
            className="min-h-11"
            disabled={pendiente || !vale}
            onClick={() =>
              startTransition(async () => {
                if (elegido) await guardar(elegido, numero);
              })
            }
          >
            {pendiente ? "Generando…" : "Cambiar y regenerar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HojaDeAprobar({
  abierta,
  onCerrar,
  datos,
  soloEntregar,
  guardarPdf,
}: {
  abierta: boolean;
  onCerrar: () => void;
  datos: DatosDeLaRevision;
  soloEntregar: boolean;
  /** Llena con la versión aprobada, lista para guardar en PDF, una pestaña ya abierta en el toque. */
  guardarPdf: (w: Window) => void;
}) {
  const router = useRouter();
  const [modo, setModo] = React.useState<ModoD7>(datos.d7Defecto);
  const disponibles = datos.canales.filter((c) => c.disponible).map((c) => c.canal);
  const [canales, setCanales] = React.useState<Canal[]>(disponibles.slice(0, 1));
  const [pendiente, startTransition] = React.useTransition();
  const v = datos.version!;
  const conRechazo = Object.keys(datos.rechazos).length;
  const conTexto = datos.validador?.conTexto ?? datos.secciones.filter((s) => s.texto.trim() !== "").length;
  const validas = datos.validador?.validas ?? conTexto - conRechazo;
  const cambios = textoFrenteALaEntregada(v.comparacion, v.cambios);
  const material = datos.material?.material ? datos.material.motivos.map((m) => CAMBIO_MATERIAL[m]).join(" · ") : null;
  // Lo que FIRMA (juicio 29-nov #9): las cifras clave y los avisos activos; con avisos, «Aprobar» espera a «Lo he visto».
  const plan = (v.cifras?.plan ?? null) as PlanDelInforme | null;
  const firma = !soloEntregar && plan && v.cifras ? cifrasQueFirma(plan, v.cifras, v.foto) : [];
  const avisos = !soloEntregar && v.cifras ? avisosQueFirma(plan, v.cifras) : [];
  const [visto, setVisto] = React.useState(false);
  const faltaVer = avisos.length > 0 && !visto;

  const conPdf = canales.includes("pdf");
  const otros = canales.filter((c) => c !== "pdf");
  // Lo que hace el botón, dicho tal cual (QA 29-nov): el PDF se abre para guardarlo; la entrega por PDF la apunta él luego («Marcar como entregado»).
  const rotulo = soloEntregar ? (otros.length > 0 ? "Entregar" : "Abrir el PDF") : otros.length > 0 ? "Aprobar y entregar" : "Aprobar y abrir el PDF";

  const hacer = (entregarTambien: boolean) => {
    // La pestaña del PDF se abre YA, en el toque: tras esperar a la base, el navegador la bloquearía.
    const w = entregarTambien && conPdf ? abrirVentanaEnBlanco() : null;
    const aEntregar = entregarTambien ? otros : [];
    startTransition(async () => {
      if (soloEntregar) {
        if (aEntregar.length > 0) {
          const r = await entregarAction(datos.informeId, v.n, aEntregar);
          if (!r.ok) {
            w?.close();
            toast.error(r.error);
            return;
          }
          toast.success(r.datos.map((e) => entregaDicha(datos.canales, e)).join(" · "));
        }
      } else {
        const r = await aprobarAction(datos.informeId, v.n, modo, aEntregar);
        if (!r.ok) {
          w?.close();
          toast.error(r.error);
          router.refresh();
          return;
        }
        toast.success(r.datos.entregas.length > 0 ? `Aprobada · ${r.datos.entregas.map((e) => entregaDicha(datos.canales, e)).join(" · ")}` : "Aprobada");
      }
      if (w) guardarPdf(w);
      onCerrar();
      router.refresh();
    });
  };

  return (
    <Dialog open={abierta} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{soloEntregar ? `Entregar v${v.n}` : `Aprobar v${v.n}`}</DialogTitle>
        </DialogHeader>
        {firma.length > 0 ? (
          <table className="w-full text-sm" aria-label="Lo que apruebas">
            <caption className="pb-1 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">Lo que apruebas</caption>
            <tbody>
              {firma.map((f) => (
                <tr key={f.dato} className="border-t border-border">
                  <th scope="row" className="py-1.5 pr-3 text-left font-medium text-muted-foreground">
                    {f.dato}
                  </th>
                  <td className="py-1.5 font-semibold tabular-nums" data-cifra={f.dato}>
                    {f.valor}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {avisos.length > 0 ? (
          <div role="note" aria-label="Avisos" className="flex flex-col gap-1.5 rounded-md border border-amber-500/60 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-semibold">⚠ Avisos de esta versión</p>
            <ul className="list-disc pl-5">
              {avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
            <label className="flex min-h-11 items-center gap-2 font-medium">
              <input type="checkbox" className="size-5" checked={visto} disabled={pendiente} onChange={(e) => setVisto(e.target.checked)} />
              Lo he visto
            </label>
          </div>
        ) : null}
        <table className="w-full text-sm">
          <tbody>
            {!soloEntregar ? (
              <>
                <tr className="border-t border-border">
                  <th scope="row" className="py-2 pr-3 text-left font-medium text-muted-foreground">Validador (forma del texto)</th>
                  <td className={cn("py-2", conRechazo > 0 && "text-destructive")}>
                    {conRechazo > 0 ? `✗ ${conRechazo}` : "✓"} {validas} de {conTexto}
                  </td>
                </tr>
                <tr className="border-t border-border">
                  <th scope="row" className="py-2 pr-3 text-left font-medium text-muted-foreground">Enmiendas</th>
                  <td className={cn("py-2", datos.conflictos.length > 0 && "text-destructive")}>
                    {datos.enmiendasVigentes.length} vigentes · {datos.conflictos.length} en conflicto
                  </td>
                </tr>
                <tr className="border-t border-border">
                  <th scope="row" className="py-2 pr-3 text-left font-medium text-muted-foreground">Cambios frente a la entregada</th>
                  <td className={cn("py-2", material && "text-destructive")}>
                    {datos.entregada ? cambios : "—"}
                    {material ? ` · material: ${material}` : ""}
                  </td>
                </tr>
                {datos.material?.d7 ? (
                  <tr className="border-t border-border">
                    <th scope="row" className="py-2 pr-3 text-left font-medium text-muted-foreground">Esta D-7</th>
                    <td className="py-2">{DECISION_D7[datos.material.d7]}</td>
                  </tr>
                ) : null}
                <tr className="border-t border-border">
                  <th scope="row" className="py-2 pr-3 text-left font-medium text-muted-foreground">D-7</th>
                  <td className="py-2">
                    <div role="radiogroup" aria-label="D-7" className="flex flex-wrap gap-1.5">
                      {ORDEN_DE_LA_D7.map((m) => (
                        <OptionButton key={m} selected={modo === m} disabled={pendiente} onClick={() => setModo(m)}>
                          {MODO_D7[m]}
                        </OptionButton>
                      ))}
                    </div>
                  </td>
                </tr>
              </>
            ) : null}
            <tr className="border-t border-border align-top">
              <th scope="row" className="py-2 pr-3 text-left font-medium text-muted-foreground">Entregar por</th>
              <td className="py-2">
                <div className="flex flex-col gap-1">
                  {datos.canales.map((c) => (
                    <label key={c.canal} className={cn("flex min-h-11 items-center gap-2", !c.disponible && "opacity-50")}>
                      <input
                        type="checkbox"
                        className="size-5"
                        checked={canales.includes(c.canal)}
                        disabled={!c.disponible || pendiente}
                        onChange={(e) => setCanales((x) => (e.target.checked ? [...x, c.canal] : x.filter((y) => y !== c.canal)))}
                      />
                      <span>{c.rotulo ?? CANAL[c.canal]}</span>
                      {c.motivo ? <span className="text-xs text-muted-foreground">{c.motivo}</span> : null}
                    </label>
                  ))}
                  {datos.porCorreo ? <span className="text-xs text-muted-foreground">Correo: lo envías tú tras aprobar («Para enviar tú»).</span> : null}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <DialogFooter>
          {soloEntregar ? (
            <Button size="lg" className="min-h-11" disabled={pendiente || canales.length === 0} onClick={() => hacer(true)}>
              {rotulo}
            </Button>
          ) : (
            <>
              <Button variant="outline" size="lg" className="min-h-11" disabled={pendiente || faltaVer || datos.conflictos.length > 0 || conRechazo > 0} onClick={() => hacer(false)}>
                Solo aprobar
              </Button>
              <Button size="lg" className="min-h-11" disabled={pendiente || faltaVer || datos.conflictos.length > 0 || conRechazo > 0 || canales.length === 0} onClick={() => hacer(true)}>
                {rotulo}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Rechazar({ abierta, onCerrar, informeId }: { abierta: boolean; onCerrar: () => void; informeId: string }) {
  const router = useRouter();
  const [motivo, setMotivo] = React.useState("");
  const [pendiente, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  return (
    <Dialog open={abierta} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Rechazar</DialogTitle>
        </DialogHeader>
        <Input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo" aria-label="Motivo" className="h-11" disabled={pendiente} />
        <div className="flex items-center justify-between text-xs">
          <span className="tabular-nums text-muted-foreground">{motivo.trim().length} / 200</span>
          {error ? <span className="text-destructive">{error}</span> : null}
        </div>
        <DialogFooter>
          <Button
            variant="destructive"
            size="lg"
            className="min-h-11"
            disabled={pendiente || !motivo.trim()}
            onClick={() =>
              startTransition(async () => {
                const r = await rechazarAction(informeId, motivo);
                if (!r.ok) {
                  setError(r.rechazos?.length ? r.rechazos.map((x) => rotuloDeRechazo(x.clave)).join(" · ") : r.error);
                  return;
                }
                onCerrar();
                router.refresh();
              })
            }
          >
            Rechazar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Los cambios frente a lo entregado, en una línea (`cambios` de la versión). */
export function textoDeCambios(c: Record<string, unknown> | null): string {
  if (!c) return "";
  const fuera: string[] = [];
  const par = (k: string, rotulo: string) => {
    const x = c[k] as { antes?: unknown; ahora?: unknown } | undefined;
    if (x && typeof x === "object") fuera.push(`${rotulo} ${fmtValor(x.antes)}→${fmtValor(x.ahora)}`);
  };
  par("hidratacion", "bebida");
  par("sodio", "sodio");
  par("hidratos_g_h", "hidratos");
  par("ritmo_s", "ritmo");
  par("neopreno", "neopreno");
  if (Array.isArray(c.avisos_nuevos)) fuera.push(`aviso: ${textoDeLosAvisos(c.avisos_nuevos.map(String))}`);
  if (c.carrera_cambio === true) fuera.push("la carrera cambió");
  return fuera.join(" · ");
}

function fmtValor(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object" && v && "min" in v && "max" in v) return fmtEntre(String((v as { min: number }).min), String((v as { max: number }).max));
  if (typeof v === "object" && v && "rapido" in v && "lento" in v) return fmtEntre(String(Math.round((v as { rapido: number }).rapido / 60)), String(Math.round((v as { lento: number }).lento / 60)), "min");
  return String(v);
}

const enLista = (l: readonly string[]) => (l.length <= 1 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} y ${l.at(-1)}`);

/**
 * Lo que cambió frente a lo entregado, dicho entero (QA 29-nov: «ninguno» con
 * otra prosa): el texto de qué secciones y qué cifras. Sin comparación (no
 * hay entregada distinta que leer), lo de `cambios`.
 */
export function textoFrenteALaEntregada(c: ComparacionConLaEntregada | null, cambios: Record<string, unknown> | null): string {
  if (!c) return textoDeCambios(cambios) || "ninguno";
  const textos = c.textos.map((t) => `«${t.titulo}»${t.cambio === "texto" ? "" : ` (${CAMBIO_DE_TEXTO[t.cambio]})`}`);
  const cifras = [textoDeCambios(c.cifras as unknown as Record<string, unknown>), ...c.bloques.map((b) => BLOQUE_DE_CIFRAS[b])].filter(Boolean);
  if (textos.length === 0 && cifras.length === 0) return "ninguno: mismos textos y cifras";
  return [textos.length > 0 ? `texto de ${enLista(textos)}` : "mismos textos", cifras.length > 0 ? `cifras: ${cifras.join(" · ")}` : "mismas cifras"].join(" · ");
}

/** La columna «Visible» de la tabla de secciones: lo que la guía no pinta por falta de datos no se da por visible. */
export function visibilidadEnLaTabla(s: Pick<SeccionDelInforme, "clave" | "visible">, sinDatos: readonly string[]): "visible" | "oculta" | "sin_datos" {
  if (s.visible === false) return "oculta";
  return sinDatos.includes(s.clave) ? "sin_datos" : "visible";
}

/** Lo que cuesta una versión con IA: uno solo, en `confirmar-gasto.tsx`. */
export { COSTE_DE_REGENERAR };

/** «Regenerar» con confirmación (juicio 29-nov #4): una versión nueva con IA cuesta dinero. */
export function Regenerar({ disabled, regenerar }: { disabled: boolean; regenerar: () => void }) {
  return <ConfirmarGasto rotulo="Regenerar" titulo="¿Regenerar?" disabled={disabled} confirmar={regenerar} />;
}

/** «Reintentar» una versión fallida (o colgada): otra con las mismas entradas, y también gasta IA. */
export function Reintentar({ n, disabled, reintentar }: { n: number; disabled: boolean; reintentar: () => void }) {
  return <ConfirmarGasto rotulo="Reintentar" titulo={`¿Reintentar la v${n}?`} disabled={disabled} principal confirmar={reintentar} />;
}

/** Mientras la versión se genera (en el servidor, con `after`): vuelve a pedir la página cada pocos segundos. */
export const CADA_CUANTO_MIRAR_MS = 3000;
function EsperarLaVersion() {
  const router = useRouter();
  React.useEffect(() => {
    const t = setInterval(() => router.refresh(), CADA_CUANTO_MIRAR_MS);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

/**
 * «Descartar» con confirmación (QA 29-nov): una versión generada (quizá con
 * IA, pagada) no se tira de un toque. El diálogo de la app (`AlertDialog`), no
 * el `confirm()` del sistema, que en el iPad estorba.
 */
export function Descartar({ n, disabled, descartar }: { n: number; disabled: boolean; descartar: () => void }) {
  const [abierto, setAbierto] = React.useState(false);
  return (
    <>
      <Button variant="outline" size="lg" className="min-h-11" disabled={disabled} onClick={() => setAbierto(true)}>
        Descartar
      </Button>
      <AlertDialog open={abierto} onOpenChange={setAbierto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Descartar la v{n}?</AlertDialogTitle>
            <AlertDialogDescription>No se puede deshacer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="lg" className="min-h-11">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              size="lg"
              className="min-h-11"
              onClick={() => {
                setAbierto(false);
                descartar();
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

const VISIBILIDAD: Record<ReturnType<typeof visibilidadEnLaTabla>, React.ReactNode> = {
  visible: "●",
  oculta: "○",
  sin_datos: <span className="text-xs text-muted-foreground">sin datos</span>,
};

/* ── La pantalla ──────────────────────────────────────────────────────────── */

export function Revision({
  datos,
  chat = null,
}: {
  datos: DatosDeLaRevision;
  /** El chat del atleta en Nexo (`chat-del-atleta.tsx`, decisión P-2); null = no hay (no es de Nexo o no se ha entregado). */
  chat?: React.ReactNode;
}) {
  const router = useRouter();
  const [pestana, setPestana] = React.useState<Pestana>("vista");
  const [verGuia, setVerGuia] = React.useState<VistaDeGuia>("movil");
  const [verPersonal, setVerPersonal] = React.useState<VistaDePersonal>("revision");
  const esGuia = datos.tipo === "guia";
  const guiaPedida = useGuiaDeLaVersion(
    datos.informeId,
    esGuia && datos.version?.cifras ? datos.version.n : 0,
    selloDe([datos.version?.n, datos.version?.estado, datos.nota, datos.secciones.map((s) => [s.clave, s.visible !== false, s.texto])]),
  );
  const [editando, setEditando] = React.useState<string | null>(null);
  const [respuesta, setRespuesta] = React.useState<keyof RespuestasDelFormulario | null>(null);
  const [deLasTomas, setDeLasTomas] = React.useState<AccionDeLasTomas>(null);
  const [regla, setRegla] = React.useState<string | null>(null);
  const [aprobar, setAprobar] = React.useState<"aprobar" | "entregar" | null>(null);
  const [rechazar, setRechazar] = React.useState(false);
  /** El PDF se abrió desde «Entregar» en esta visita: falta que él diga que lo entregó. */
  const [pdfAbierto, setPdfAbierto] = React.useState(false);
  const [pendiente, startTransition] = React.useTransition();
  const v = datos.version;
  const editable = !!v?.editable;
  const plan = v?.cifras?.plan as PlanDelInforme | undefined;
  // El informe en papel de la versión que se ve, con sus enmiendas (estable mientras no cambien los datos: lo pinta un efecto).
  const enPapel = React.useMemo(() => {
    const w = datos.version;
    if (!w?.foto || !w.cifras) return null;
    const aprobada = w.estado === "aprobada" || w.estado === "entregada";
    return {
      aprobada,
      datos: datosDelInformePersonal(
        { entradas: { carrera: w.foto, respuestas: w.respuestas, entorno: w.entorno, parametros: w.parametrosDeLaVersion }, cifras: w.cifras, secciones: datos.secciones, n: w.n },
        {
          fecha: null,
          // (52) Aprobada y entregada por el sistema al recibir: su papel va sin la firma del entrenador.
          sinRevisar: datos.versiones.some((x) => x.n === w.n && (x.estado === "aprobada" || x.estado === "entregada") && entregadaSinRevisar(x)),
          hoy: datos.hoy,
          para: datos.para,
          entrenador: datos.entrenador,
          atribucionDelTiempo: datos.atribucionDelTiempo,
          mapas: datos.mapas,
          informeId: datos.informeId,
          esExterno: datos.esExterno,
          politicaPrivacidadUrl: datos.politicaPrivacidadUrl,
        },
      ),
    };
  }, [datos]);
  const conflictoDe = (clave: string) => datos.enmiendasVigentes.find((e) => datos.conflictos.includes(e.id) && e.ruta.split(".").slice(1).join(".") === clave);
  const ir = (n: number) => router.push(`/competiciones/${datos.informeId}?v=${n}`);

  const accion = (fn: () => Promise<{ ok: boolean; error?: string } & ({ datos?: unknown } | object)>, ok?: (d: unknown) => void) =>
    startTransition(async () => {
      const r = (await fn()) as { ok: boolean; error?: string; datos?: unknown };
      if (!r.ok) {
        toast.error(r.error ?? "No se pudo.");
        router.refresh();
        return;
      }
      if (ok) ok(r.datos);
      else router.refresh();
    });

  /** Tras abrir una versión (se rellena en el servidor): el aviso del tope, si lo hay, y a esa versión. */
  const aLaNueva = (d: unknown) => {
    const g = d as { n: number; aviso?: string };
    if (g.aviso) toast.warning(g.aviso);
    ir(g.n);
  };
  const generar = (motivo: "solicitud" | "regenerar") => accion(() => generarAction(datos.informeId, motivo), aLaNueva);

  const esSolicitud = datos.fase === "solicitado";
  // Fallida: en error, o tanto tiempo generando que se da por perdida (30-nov). Mientras se genera, se espera.
  const fallida = !!v && (v.estado === "error" || (v.estado === "generando" && !!v.colgada));
  const generandose = !!v && v.estado === "generando" && !v.colgada;
  const aprobada = v?.estado === "aprobada";
  const entregadaVista = v?.estado === "entregada" && datos.entregada === v.n;
  // «Nueva versión» de lo entregado (30-nov): sin nada abierto encima; lo entregado sigue hasta entregar la nueva.
  const nuevaVersion = entregadaVista && (datos.fase === "entregado" || datos.fase === "salio_sola" || datos.fase === "sin_revisar");
  // «Entregar ▸» solo si hay algo más que el PDF (el PDF ya tiene su botón en la barra).
  const hayOtroCanal = datos.canales.some((c) => c.disponible && c.canal !== "pdf");
  const conPdf = datos.canales.some((c) => c.disponible && c.canal === "pdf");
  // Aprobada y por correo, sin apuntar el envío: «Para enviar tú» (decisión del dueño, 29-nov).
  const paraEnviar = datos.porCorreo && datos.correo && !datos.correoEnviado && !!v && datos.imprimir === v.n && (v.estado === "aprobada" || v.estado === "entregada") ? datos.correo : null;
  const marcarPdf = !!v && datos.imprimir === v.n && conPdf && !datos.pdfEntregado && (aprobada || pdfAbierto || !hayOtroCanal);

  /** La versión `v` aprobada, en una pestaña ya abierta, con el diálogo de imprimir. */
  const guardarPdf = (w: Window) => {
    if (!v) return w.close();
    setPdfAbierto(true);
    if (esGuia) return guardarLaGuiaEn(w, datos.informeId, v.n, verGuia === "movil" ? "movil" : "a4");
    if (!enPapel) return w.close();
    const aprobadaEl = datos.versiones.find((x) => x.n === v.n)?.aprobada_at?.slice(0, 10) ?? datos.hoy;
    abrirElInforme({ ...enPapel.datos, fecha: aprobadaEl, hoy: aprobadaEl }, true, true, w);
  };

  const barra = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {datos.programada && v && v.n === datos.programada.n ? <EntregaProgramada informeId={datos.informeId} entregarA={datos.programada.entregar_a} /> : null}
      {esSolicitud ? (
        <>
          <Button variant="outline" size="lg" className="min-h-11" disabled={pendiente} onClick={() => setRechazar(true)}>
            Rechazar
          </Button>
          <Button size="lg" className="min-h-11" disabled={pendiente} onClick={() => generar("solicitud")}>
            {pendiente ? "Generando…" : "Generar"}
          </Button>
        </>
      ) : null}
      {!esSolicitud && v && editable ? (
        <>
          <Regenerar disabled={pendiente} regenerar={() => generar("regenerar")} />
          <Descartar n={v.n} disabled={pendiente} descartar={() => accion(() => descartarAction(datos.informeId, v.n))} />
        </>
      ) : null}
      {!esSolicitud && v && fallida ? <Reintentar n={v.n} disabled={pendiente} reintentar={() => accion(() => reintentarAction(datos.informeId, v.n), aLaNueva)} /> : null}
      {editable ? (
        <Button size="lg" className="min-h-11" disabled={pendiente} onClick={() => setAprobar("aprobar")}>
          Aprobar ▸
        </Button>
      ) : null}
      {datos.imprimir !== null && v && v.n === datos.imprimir ? (
        <Button variant="outline" size="lg" className="min-h-11" render={<Link href={`/competiciones/${datos.informeId}/imprimir`} />}>
          PDF
        </Button>
      ) : null}
      {marcarPdf && v ? <MarcarComoEntregado informeId={datos.informeId} n={v.n} entregado={false} rotulo={hayOtroCanal ? "Marcar como entregado por PDF" : "Marcar como entregado"} /> : null}
      {nuevaVersion ? (
        <Button variant="outline" size="lg" className="min-h-11" render={<Link href={`/competiciones/nuevo?desde=${datos.informeId}`} />}>
          Nueva versión
        </Button>
      ) : null}
      {(aprobada || entregadaVista) && hayOtroCanal ? (
        <Button size="lg" className="min-h-11" disabled={pendiente} onClick={() => setAprobar("entregar")}>
          Entregar ▸
        </Button>
      ) : null}
    </div>
  );

  const textos = v?.cifras && v.foto ? (
    <div className="flex flex-col gap-3">
      {editable ? (
        <div className="rounded-lg border border-dashed border-border px-3 py-2 text-sm">
          <div className="flex min-h-11 items-center gap-2">
            <p className="font-medium">Nota de tu entrenador</p>
            {editando !== "nota" ? (
              <Button variant="ghost" size="lg" className="ml-auto min-h-11 pointer-coarse:min-w-11" onClick={() => setEditando("nota")} aria-label="Editar la nota">
                ✎
              </Button>
            ) : null}
          </div>
          {editando === "nota" ? (
            <Editor
              titulo="Nota de tu entrenador"
              inicial={datos.nota}
              tope={datos.topes.nota}
              marcadores={datos.marcadores}
              cerrar={() => {
                setEditando(null);
                router.refresh();
              }}
              guardar={(t) => enmendarNotaAction(datos.informeId, v.n, t)}
            />
          ) : datos.nota ? (
            <p className="whitespace-pre-line">{datos.nota}</p>
          ) : null}
        </div>
      ) : null}
      <InformeDenso
        carrera={v.foto}
        cifras={v.cifras}
        secciones={datos.secciones.filter((s) => (s.clave as string) !== "nota" || !editable)}
        conCifras={false}
        catalogo={datos.productos}
        cabeceraDeSeccion={(s) =>
          editable ? (
            <>
              {datos.editables.includes(s.clave) && editando !== s.clave ? (
                <Button variant="ghost" size="lg" className="min-h-11 pointer-coarse:min-w-11" onClick={() => setEditando(s.clave)} aria-label={`Editar ${s.titulo}`}>
                  ✎
                </Button>
              ) : null}
              {datos.ocultables.includes(s.clave) ? (
                <Button
                  variant="ghost"
                  size="lg"
                  className="min-h-11"
                  disabled={pendiente}
                  aria-pressed={s.visible === false}
                  aria-label={s.visible === false ? `Mostrar ${s.titulo}` : `Ocultar ${s.titulo}`}
                  onClick={() => accion(() => ocultarSeccionAction(datos.informeId, v.n, s.clave, s.visible !== false))}
                >
                  {s.visible === false ? "○" : "●"}
                </Button>
              ) : null}
            </>
          ) : null
        }
        pieDeSeccion={(s) =>
          editando === s.clave ? (
            <Editor
              titulo={s.titulo}
              inicial={s.texto}
              tope={datos.topes.texto}
              marcadores={datos.marcadores}
              cerrar={() => {
                setEditando(null);
                router.refresh();
              }}
              guardar={(t) => enmendarTextoAction(datos.informeId, v.n, s.clave, t)}
            />
          ) : null
        }
      />
    </div>
  ) : null;

  const sinContenido = <p className="text-sm text-muted-foreground">{generandose ? "Generando…" : fallida ? textoDelFallo(v?.estado === "error" ? v.error : "colgada") : "Sin versión."}</p>;
  const vista = !textos || !v ? (
    sinContenido
  ) : esGuia ? (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SelectorDeFormato formato={verGuia} onCambio={setVerGuia}>
          {datos.correo ? (
            <OptionButton selected={verGuia === "correo"} onClick={() => setVerGuia("correo")} className="min-h-11 px-4 text-sm">
              Correo
            </OptionButton>
          ) : null}
          <OptionButton selected={verGuia === "textos"} onClick={() => setVerGuia("textos")} className="min-h-11 px-4 text-sm">
            Textos
          </OptionButton>
        </SelectorDeFormato>
        <Button
          variant="outline"
          size="lg"
          className="ml-auto min-h-11"
          disabled={!guiaPedida.datos}
          onClick={() => guiaPedida.datos && abrirLaGuia(guiaPedida.datos, verGuia === "movil" ? "movil" : "a4", false)}
        >
          Abrir ↗
        </Button>
      </div>
      {verGuia === "textos" ? (
        textos
      ) : verGuia === "correo" && datos.correo ? (
        <VistaDelCorreo correo={datos.correo} />
      ) : verGuia === "correo" ? null : (
        <VistaDeLaGuia datos={guiaPedida.datos} error={guiaPedida.error} formato={verGuia} />
      )}
    </div>
  ) : (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Vista" className="flex flex-wrap gap-1.5">
        {(
          [
            ["revision", "Revisión"],
            ...(datos.porNexo && enPapel ? ([["nexo", "Nexo"]] as const) : []),
            ["a4", "A4"],
            ...(datos.correo ? ([["correo", "Correo"]] as const) : []),
          ] as const
        ).map(([k, rotulo]) => (
          <OptionButton key={k} selected={verPersonal === k} onClick={() => setVerPersonal(k)} className="min-h-11 px-4 text-sm">
            {rotulo}
          </OptionButton>
        ))}
      </div>
      {verPersonal === "a4" && enPapel ? (
        <InformeA4 datos={enPapel.datos} aprobada={enPapel.aprobada} />
      ) : verPersonal === "correo" && datos.correo ? (
        <VistaDelCorreo correo={datos.correo} />
      ) : verPersonal === "nexo" && datos.porNexo && enPapel ? (
        <InformeEnElTelefono datos={enPapel.datos} aprobada={enPapel.aprobada} />
      ) : (
        textos
      )}
    </div>
  );

  const cifras =
    plan && v?.cifras ? (
      <section aria-labelledby="t-cifras" className="flex flex-col gap-2">
        <h2 id="t-cifras" className="text-base font-semibold">Cifras</h2>
        {editable && datos.bibliotecas && datos.bibliotecas.opciones.length > 0 ? (
          <IdeasDeHidratos bibliotecas={datos.bibliotecas} disabled={pendiente} cambiar={(id) => accion(() => cambiarBibliotecaAction(datos.informeId, id), aLaNueva)} />
        ) : null}
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2 font-medium">Dato</th>
                <th scope="col" className="px-2 py-2 font-medium">Valor</th>
                <th scope="col" className="px-2 py-2 font-medium">Regla · grado</th>
                <th scope="col" className="px-2 py-2 font-medium">Fuente</th>
                <th scope="col" className="px-2 py-2">
                  <span className="sr-only">Cambiar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filasDeCifras(plan, v.cifras, v.respuestas).map((f) => (
                <tr key={f.clave} className="border-t border-border">
                  <td className="px-2 py-1.5">{f.dato}</td>
                  <td className="px-2 py-1.5 font-medium tabular-nums">{valorDeCifra(f)}</td>
                  <td className="px-2 py-1.5">
                    <TrazaCorta t={f.traza} />
                  </td>
                  <td className="px-2 py-1.5 text-xs text-muted-foreground">{f.fuente}</td>
                  <td className="px-2 py-1 text-right">
                    <div className="flex justify-end gap-1">
                      {editable && datos.parametros[f.traza.regla] ? (
                        <Button variant="ghost" size="lg" className="min-h-11 text-xs" disabled={pendiente} onClick={() => setRegla(f.traza.regla)}>
                          ⚙ {f.traza.regla}
                        </Button>
                      ) : null}
                      {editable && f.accion ? (
                        <Button variant="ghost" size="lg" className="min-h-11 text-xs" disabled={pendiente} onClick={() => setRespuesta(f.accion!.clave)}>
                          ✎ resp
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {filasDeLasTomas(plan).map((f) => (
                <tr key={f.clave} className="border-t border-border">
                  <td className="px-2 py-1.5">{f.dato}</td>
                  <td className="px-2 py-1.5 font-medium tabular-nums">{f.valor}</td>
                  <td className="px-2 py-1.5">
                    <TrazaCorta t={f.traza} />
                  </td>
                  <td className="px-2 py-1.5 text-xs text-muted-foreground">{f.fuente}</td>
                  <td className="px-2 py-1 text-right">
                    <div className="flex justify-end gap-1">
                      {editable && f.clave === "tomas" && datos.parametros.TM ? (
                        <Button variant="ghost" size="lg" className="min-h-11 text-xs" disabled={pendiente} onClick={() => setRegla("TM")}>
                          ⚙ TM
                        </Button>
                      ) : null}
                      {editable && f.accion ? (
                        <Button variant="ghost" size="lg" className="min-h-11 text-xs" disabled={pendiente} onClick={() => setDeLasTomas(f.accion)}>
                          ✎ resp
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {(v.cifras.dia_d?.filas ?? [])
                .filter((x) => x.origen.tipo === "oficial")
                .map((x) => (
                  <tr key={x.clave} className="border-t border-border">
                    <td className="px-2 py-1.5">{TEXTO_DEL_DIA_D[x.clave]}</td>
                    <td className="px-2 py-1.5 font-medium tabular-nums">{fmtHoraDelDiaD(x)}</td>
                    <td className="px-2 py-1.5 text-xs">oficial</td>
                    <td className="px-2 py-1.5 text-xs">
                      {x.origen.tipo === "oficial" && x.origen.url ? (
                        <a href={x.origen.url} target="_blank" rel="noreferrer" className="touch-target inline-flex min-h-11 items-center underline underline-offset-2">
                          web ↗
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {datos.carrera.id ? (
                        <Link href={`/competiciones/catalogo/${datos.carrera.id}`} className="touch-target inline-flex min-h-11 items-center text-xs underline underline-offset-2">
                          ficha ↗
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {datos.solicitud ? <Respuestas titulo="Petición" respuestas={datos.solicitud} catalogo={datos.productos} /> : null}
        <Respuestas titulo="Respuestas de esta versión" respuestas={v.respuestas} catalogo={datos.productos} />
        {editable ? (
          <EditorDelHotel
            informeId={datos.informeId}
            n={v.n}
            actual={v.respuestas.hotel}
            delEntrenador={datos.enmiendasVigentes.some((x) => x.ruta === "respuesta.hotel")}
            onGenerada={ir}
          />
        ) : null}
      </section>
    ) : datos.solicitud ? (
      <Respuestas titulo="Petición" respuestas={datos.solicitud} catalogo={datos.productos} />
    ) : null;

  const secciones = datos.secciones.length > 0 ? (
    <section aria-labelledby="t-secciones" className="flex flex-col gap-2">
      <h2 id="t-secciones" className="text-base font-semibold">Secciones</h2>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-2 py-2 font-medium">Sección</th>
              <th scope="col" className="px-2 py-2 font-medium">Origen</th>
              <th scope="col" className="px-2 py-2 font-medium">Validador</th>
              <th scope="col" className="px-2 py-2 font-medium">Visible</th>
              <th scope="col" className="px-2 py-2">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {datos.secciones.map((s) => {
              const conflicto = conflictoDe(s.clave);
              const rech = datos.rechazos[s.clave];
              return (
                <tr key={s.clave} className="border-t border-border">
                  <td className="px-2 py-1.5">{s.titulo}</td>
                  <td className="px-2 py-1.5 text-xs">{s.origen === "ia" ? "IA" : (s.origen ?? "reglas")}</td>
                  <td className={cn("px-2 py-1.5 text-xs", (conflicto || rech) && "text-destructive")}>{conflicto ? "⚠ conflicto" : rech ? `✗ ${rech.map(rotuloDeRechazo).join(" · ")}` : "✓"}</td>
                  <td className="px-2 py-1.5">{VISIBILIDAD[visibilidadEnLaTabla(s, datos.sinDatos)]}</td>
                  <td className="px-2 py-1 text-right">
                    {editable && conflicto ? (
                      <div className="flex justify-end gap-1">
                        <Button variant="outline" size="lg" className="min-h-11 text-xs" disabled={pendiente} onClick={() => accion(() => mantenerEnmiendaAction(datos.informeId, v!.n, conflicto.id))}>
                          Mantener
                        </Button>
                        <Button variant="outline" size="lg" className="min-h-11 text-xs" disabled={pendiente} onClick={() => accion(() => retirarEnmiendaAction(datos.informeId, conflicto.id))}>
                          Retirar
                        </Button>
                      </div>
                    ) : editable && datos.editables.includes(s.clave) ? (
                      <Button
                        variant="ghost"
                        size="lg"
                        className="min-h-11 pointer-coarse:min-w-11"
                        aria-label={`Editar ${s.titulo}`}
                        onClick={() => {
                          setEditando(s.clave);
                          setPestana("vista");
                          if (esGuia) setVerGuia("textos");
                          else setVerPersonal("revision");
                        }}
                      >
                        ✎
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {datos.entregada && v && v.n !== datos.entregada ? (
        <p className="text-sm">
          <span className="text-muted-foreground">Cambios frente a v{datos.entregada}: </span>
          {textoFrenteALaEntregada(v.comparacion, v.cambios)}
          {datos.material?.material ? <span className="text-destructive"> · material: {datos.material.motivos.map((m) => CAMBIO_MATERIAL[m]).join(" · ")}</span> : null}
        </p>
      ) : null}
    </section>
  ) : null;

  const historial = (
    <section aria-labelledby="t-historial" className="flex flex-col gap-2">
      <h2 id="t-historial" className="text-base font-semibold">Historial</h2>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-2 py-2 font-medium">Cuándo</th>
              <th scope="col" className="px-2 py-2 font-medium">Quién</th>
              <th scope="col" className="px-2 py-2 font-medium">Qué</th>
              <th scope="col" className="px-2 py-2 font-medium">Ver.</th>
              <th scope="col" className="px-2 py-2 font-medium">Detalle</th>
            </tr>
          </thead>
          <tbody>
            {datos.historial.map((h) => (
              <tr key={h.clave} className="border-t border-border align-top">
                <td className="whitespace-nowrap px-2 py-1.5 text-xs tabular-nums">{fmtMomento(h.at)}</td>
                <td className="px-2 py-1.5 text-xs">{h.quien}</td>
                <td className="px-2 py-1.5">{h.que}</td>
                <td className="px-2 py-1.5 font-mono text-xs">{h.version ? `v${h.version}` : "—"}</td>
                <td className="px-2 py-1.5 text-xs text-muted-foreground">{h.detalle}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  const PESTANAS: Array<[Pestana, string]> = [
    ["vista", "Vista"],
    ["cifras", "Cifras"],
    ["secciones", "Secciones"],
    ["historial", "Historial"],
    ...(chat ? ([["chat", "Chat"]] satisfies Array<[Pestana, string]>) : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      {generandose ? <EsperarLaVersion /> : null}
      <header className="flex flex-col gap-2">
        <Link href="/competiciones" className="inline-flex min-h-11 items-center self-start text-sm text-muted-foreground hover:text-foreground foco">
          ‹ Bandeja
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-foreground">
            {datos.destinatario} · {datos.carrera.nombre}
          </h1>
          <span className="text-sm tabular-nums text-muted-foreground">
            {fmtDiaCorto(datos.carrera.fecha, datos.hoy)}
            {datos.dias !== null && datos.dias >= 0 ? (
              <DiasQueFaltan dias={datos.dias} d7Aplica={datos.d7Aplica} urge={datos.dias <= 7 && datos.fase !== "entregado" && datos.fase !== "salio_sola" && datos.fase !== "sin_revisar"} />
            ) : null}
          </span>
          <Badge variant="outline">{FASE[datos.fase]}</Badge>
          {datos.versiones.length > 0 ? (
            <select
              aria-label="Versión"
              className="h-11 rounded-md border border-input bg-background px-2 text-sm foco-campo pointer-coarse:text-base"
              value={v?.n ?? ""}
              onChange={(e) => ir(Number(e.target.value))}
            >
              {datos.versiones.map((x) => (
                <option key={x.n} value={x.n}>
                  v{x.n} · {ESTADO_DE_VERSION[x.estado]}
                  {x.motivo === "d7" ? " · D-7" : ""}
                </option>
              ))}
            </select>
          ) : null}
          {datos.entregada && v && v.n !== datos.entregada ? <Badge variant="secondary">≠ entregada v{datos.entregada}</Badge> : null}
        </div>
        {datos.rechazo ? <p className="text-sm text-muted-foreground">Rechazado: «{datos.rechazo}»</p> : null}
        <div className="hidden xl:block">{barra}</div>
      </header>

      {paraEnviar && v ? (
        <ParaEnviarTu
          informeId={datos.informeId}
          n={v.n}
          correo={paraEnviar}
          descargarPdf={() => {
            const w = abrirVentanaEnBlanco();
            if (w) guardarPdf(w);
          }}
        />
      ) : null}

      <nav aria-label="Revisión" className="flex gap-1 xl:hidden">
        {PESTANAS.map(([p, rotulo]) => (
          <OptionButton key={p} selected={pestana === p} onClick={() => setPestana(p)} className="min-h-11 px-4 text-sm">
            {rotulo}
          </OptionButton>
        ))}
      </nav>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={cn(pestana !== "vista" && "hidden xl:block")}>{vista}</div>
        <div className="flex flex-col gap-6">
          <div className={cn(pestana !== "cifras" && "hidden xl:block")}>{cifras}</div>
          <div className={cn(pestana !== "secciones" && "hidden xl:block")}>{secciones}</div>
          <div className={cn(pestana !== "historial" && "hidden xl:block")}>{historial}</div>
          {chat ? <div className={cn(pestana !== "chat" && "hidden xl:block")}>{chat}</div> : null}
        </div>
      </div>

      {/* La barra de acciones va PEGADA al pie (`sticky`), no flotando
          (`fixed`): ocupa su propio sitio al final, así que al llegar abajo no
          tapa nada de la vista previa, y no necesita reservar un `pb-24` que
          se quedaba corto cuando la barra salía en dos líneas (auditoría
          13-dic, #9). Fondo opaco y hueco del borde seguro del iPhone. */}
      <div className="sticky bottom-0 z-30 -mx-4 border-t border-border bg-background px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 xl:hidden">
        {barra}
      </div>

      {v ? (
        <>
          <EditorDeRespuesta
            clave={respuesta}
            actual={respuesta ? (v.respuestas as Record<string, unknown>)[respuesta] : null}
            onCerrar={() => setRespuesta(null)}
            guardar={async (clave, valor) => {
              const r = await cambiarRespuestaAction(datos.informeId, v.n, clave, valor);
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              setRespuesta(null);
              if (r.datos.aviso) toast.warning(r.datos.aviso);
              ir(r.datos.n);
            }}
          />
          <EditorDeLasTomas
            que={deLasTomas}
            respuestas={v.respuestas}
            catalogo={datos.productos ?? []}
            onCerrar={() => setDeLasTomas(null)}
            guardar={async (cambios) => {
              const claves = Object.keys(cambios);
              const r =
                claves.length === 1 ? await cambiarRespuestaAction(datos.informeId, v.n, claves[0]!, cambios[claves[0]!]) : await cambiarRespuestasAction(datos.informeId, v.n, cambios);
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              setDeLasTomas(null);
              if (r.datos.aviso) toast.warning(r.datos.aviso);
              ir(r.datos.n);
            }}
          />
          <EditorDeParametros
            parametros={regla ? (datos.parametros[regla] ?? null) : null}
            onCerrar={() => setRegla(null)}
            guardar={async (p, valor) => {
              const r = await cambiarParametroAction(datos.informeId, v.n, p.regla, p.clave, valor);
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              setRegla(null);
              if (r.datos.aviso) toast.warning(r.datos.aviso);
              ir(r.datos.n);
            }}
          />
          {aprobar ? <HojaDeAprobar abierta onCerrar={() => setAprobar(null)} datos={datos} soloEntregar={aprobar === "entregar"} guardarPdf={guardarPdf} /> : null}
        </>
      ) : null}
      <Rechazar abierta={rechazar} onCerrar={() => setRechazar(false)} informeId={datos.informeId} />
    </div>
  );
}

/** La respuesta `productos` en una línea: los nombres del catálogo o lo escrito de su envase. */
export function textoDeLosProductos(lista: readonly ProductoElegido[], catalogo: readonly ProductoDeNutricion[] = []): string {
  if (lista.length === 0) return "ninguno";
  return lista
    .map((e) => {
      if (!esDelCatalogo(e)) return `${e.libre.nombre ?? e.libre.tipo} (${e.libre.hidratos_g} g, de su envase)`;
      const p = catalogo.find((c) => c.id.toLowerCase() === e.ref.toLowerCase());
      return p ? `${nombreDeLaVariante(p)}${p.verificado ? "" : " (sin verificar)"}` : "uno que ya no está en el catálogo";
    })
    .join("; ");
}

function Respuestas({ titulo, respuestas, catalogo }: { titulo: string; respuestas: RespuestasDelFormulario; catalogo?: readonly ProductoDeNutricion[] }) {
  const filas = Object.entries(respuestas).filter(([, v]) => v !== null && v !== undefined);
  if (filas.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-medium text-muted-foreground">{titulo}</h3>
      <table className="w-full text-sm">
        <tbody>
          {filas.map(([k, v]) => (
            <tr key={k} className="border-t border-border">
              <th scope="row" className="py-1.5 pr-3 text-left font-normal text-muted-foreground">{PREGUNTA[k as keyof typeof PREGUNTA] ?? "Respuesta"}</th>
              <td className="py-1.5 tabular-nums">{k === "productos" && Array.isArray(v) ? textoDeLosProductos(v as ProductoElegido[], catalogo) : k === "hotel" ? (validarHotel(v) ? textoDelHotel(validarHotel(v)!) : "—") : (ROTULOS_DE_RESPUESTA[k]?.[String(v)] ?? String(v))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
