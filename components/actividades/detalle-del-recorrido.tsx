/**
 * EL DETALLE DEL RECORRIDO de una actividad, para el entrenador: perfil de
 * altitud, parciales, vueltas, largos, mejores marcas y clima. Lo que no hay no
 * se pinta (ni su título): una sesión de rodillo sale sin clima, una de piscina
 * con sus largos.
 *
 * El MAPA no está aquí: va arriba del detalle, antes de las cifras
 * (`mapa-del-recorrido.tsx`, lo pone la página). Por eso esto no pinta nada si
 * la traza es lo único que hay (`hayDetalleDelRecorrido`).
 *
 * Tablas densas, cifras sin unidades dentro (la unidad, en la cabecera). Los
 * datos llegan ya calculados (`lib/actividades/detalle-queries.ts`); esto solo
 * pinta. Su gemelo en la app del atleta es
 * `entrenos-atleta/components/actividades/detalle-del-recorrido.tsx`.
 */
import type { DetalleCompleto } from "@/lib/actividades/detalle-queries";
import type { Largo } from "@/lib/actividades/largos";
import type { Marca } from "@/lib/actividades/mejores-marcas";
import type { Tramo } from "@/lib/actividades/parciales";
import type { PerfilDeAltitud } from "@/lib/actividades/altitud";
import type { ClimaDeActividad } from "@/lib/meteo/historico";
import { ATRIBUCION_OPEN_METEO_ENLACE } from "@/lib/meteo/open-meteo";
import { formatNumber, formatPaceValue, formatReloj } from "@/lib/format";
import { cn } from "@/lib/utils";

type Disciplina = "carrera" | "ciclismo" | "natacion" | string | null;

const TH = "px-2 py-1.5 text-left text-[11px] font-medium uppercase tracking-wide text-muted-foreground whitespace-nowrap";
const TD = "px-2 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";
const R = "text-right";

function Seccion({ titulo, children, className }: { titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0", className)}>
      <h3 className="mb-2 text-sm font-semibold text-foreground">{titulo}</h3>
      {children}
    </section>
  );
}

function Tabla({ children, etiqueta }: { children: React.ReactNode; etiqueta: string }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full border-collapse" aria-label={etiqueta}>
        {children}
      </table>
    </div>
  );
}

const km = (m: number | null) => (m == null ? "—" : formatNumber(m / 1000, 2));
const ritmoKm = (v: number | null) => (v && v > 0 ? formatPaceValue(1000 / v) : "—");
const kmh = (v: number | null) => (v && v > 0 ? formatNumber(v * 3.6, 1) : "—");
const entero = (v: number | null) => (v == null ? "—" : String(Math.round(v)));
const conSigno = (v: number | null) => (v == null ? "—" : v > 0 ? `+${v}` : String(v));

/** Parciales o vueltas: una fila por tramo. */
function TablaDeTramos({ tramos, disciplina, etiqueta, deVueltas }: { tramos: Tramo[]; disciplina: Disciplina; etiqueta: string; deVueltas?: boolean }) {
  // Parciales de 1 km en carrera: el tiempo ES el ritmo; una columna sobra.
  const conTiempo = deVueltas || disciplina !== "carrera";
  const conFc = tramos.some((t) => t.fc != null);
  const conW = tramos.some((t) => t.vatios != null);
  const conCad = disciplina === "ciclismo" && tramos.some((t) => t.cadencia != null);
  const conDesn = tramos.some((t) => (deVueltas ? t.subida_m : t.desnivel_m) != null);
  const esCarrera = disciplina === "carrera";
  return (
    <Tabla etiqueta={etiqueta}>
      <thead className="bg-muted/40">
        <tr className="border-b border-border">
          <th className={TH}>#</th>
          <th className={cn(TH, R)}>km</th>
          {conTiempo && <th className={cn(TH, R)}>Tiempo</th>}
          <th className={cn(TH, R)}>{esCarrera ? "/km" : "km/h"}</th>
          {conFc && <th className={cn(TH, R)}>FC</th>}
          {conW && <th className={cn(TH, R)}>W</th>}
          {conCad && <th className={cn(TH, R)}>rpm</th>}
          {conDesn && <th className={cn(TH, R)}>{deVueltas ? "D+ m" : "Desn. m"}</th>}
        </tr>
      </thead>
      <tbody>
        {tramos.map((t) => (
          <tr key={t.n} className="border-b border-border last:border-0">
            <td className={cn(TD, "text-muted-foreground")}>{t.n}</td>
            <td className={cn(TD, R)}>{km(t.distancia_m)}</td>
            {conTiempo && <td className={cn(TD, R)}>{formatReloj(t.tiempo_s)}</td>}
            <td className={cn(TD, R)}>{esCarrera ? ritmoKm(t.velocidad_ms) : kmh(t.velocidad_ms)}</td>
            {conFc && <td className={cn(TD, R)}>{entero(t.fc)}</td>}
            {conW && <td className={cn(TD, R)}>{entero(t.vatios)}</td>}
            {conCad && <td className={cn(TD, R)}>{entero(t.cadencia)}</td>}
            {conDesn && <td className={cn(TD, R)}>{deVueltas ? entero(t.subida_m) : conSigno(t.desnivel_m)}</td>}
          </tr>
        ))}
      </tbody>
    </Tabla>
  );
}

function TablaDeLargos({ largos }: { largos: Largo[] }) {
  const conEstilo = largos.some((l) => l.estilo);
  const conBrazadas = largos.some((l) => l.brazadas != null);
  return (
    <Tabla etiqueta="Largos">
      <thead className="bg-muted/40">
        <tr className="border-b border-border">
          <th className={TH}>#</th>
          {conEstilo && <th className={TH}>Estilo</th>}
          <th className={cn(TH, R)}>Tiempo</th>
          <th className={cn(TH, R)}>/100 m</th>
          {conBrazadas && <th className={cn(TH, R)}>Braz.</th>}
          {conBrazadas && <th className={cn(TH, R)}>SWOLF</th>}
        </tr>
      </thead>
      <tbody>
        {largos.map((l, i) =>
          l.descanso ? (
            <tr key={`d${i}`} className="border-b border-border bg-muted/30 last:border-0">
              <td className={cn(TD, "text-muted-foreground")} colSpan={conEstilo ? 2 : 1}>
                Descanso
              </td>
              <td className={cn(TD, R, "text-muted-foreground")}>{formatReloj(l.tiempo_s)}</td>
              <td colSpan={conBrazadas ? 3 : 1} />
            </tr>
          ) : (
            <tr key={`l${i}`} className="border-b border-border last:border-0">
              <td className={cn(TD, "text-muted-foreground")}>{l.n}</td>
              {conEstilo && <td className={cn(TD, "font-sans")}>{l.estilo ?? "—"}</td>}
              <td className={cn(TD, R)}>{formatReloj(l.tiempo_s)}</td>
              <td className={cn(TD, R)}>{l.ritmo_100m_s != null ? formatPaceValue(l.ritmo_100m_s) : "—"}</td>
              {conBrazadas && <td className={cn(TD, R)}>{entero(l.brazadas)}</td>}
              {conBrazadas && <td className={cn(TD, R)}>{entero(l.swolf)}</td>}
            </tr>
          ),
        )}
      </tbody>
    </Tabla>
  );
}

const NOMBRE_DISTANCIA: Record<number, string> = { 400: "400 m", 1000: "1 km", 5000: "5 km", 10000: "10 km", 21097: "Media", 42195: "Maratón" };
const NOMBRE_DURACION: Record<number, string> = { 5: "5 s", 60: "1 min", 300: "5 min", 1200: "20 min", 3600: "60 min" };

function TablaDeMarcas({ distancia, potencia }: { distancia: Marca[]; potencia: Marca[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {distancia.length > 0 && (
        <Tabla etiqueta="Mejores marcas por distancia">
          <thead className="bg-muted/40">
            <tr className="border-b border-border">
              <th className={TH}>Distancia</th>
              <th className={cn(TH, R)}>Tiempo</th>
              <th className={cn(TH, R)}>/km</th>
            </tr>
          </thead>
          <tbody>
            {distancia.map((m) => (
              <tr key={m.clave} className="border-b border-border last:border-0">
                <td className={cn(TD, "font-sans")}>{NOMBRE_DISTANCIA[m.clave] ?? `${m.clave} m`}</td>
                <td className={cn(TD, R)}>{formatReloj(m.valor)}</td>
                <td className={cn(TD, R)}>{formatPaceValue((m.valor * 1000) / m.clave)}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
      {potencia.length > 0 && (
        <Tabla etiqueta="Mejores marcas de potencia">
          <thead className="bg-muted/40">
            <tr className="border-b border-border">
              <th className={TH}>Duración</th>
              <th className={cn(TH, R)}>W</th>
            </tr>
          </thead>
          <tbody>
            {potencia.map((m) => (
              <tr key={m.clave} className="border-b border-border last:border-0">
                <td className={cn(TD, "font-sans")}>{NOMBRE_DURACION[m.clave] ?? `${m.clave} s`}</td>
                <td className={cn(TD, R)}>{m.valor}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
    </div>
  );
}

/** El perfil de altitud: un área en SVG que estira a lo ancho (las cifras van fuera, en HTML). */
function Perfil({ perfil }: { perfil: PerfilDeAltitud }) {
  const W = 600;
  const H = 120;
  const total = perfil.puntos[perfil.puntos.length - 1][0] || 1;
  const rango = Math.max(10, perfil.max_m - perfil.min_m);
  const base = perfil.min_m - rango * 0.1;
  const alto = rango * 1.2;
  const x = (d: number) => (d / total) * W;
  const y = (a: number) => H - ((a - base) / alto) * H;
  const linea = perfil.puntos.map(([d, a], i) => `${i ? "L" : "M"}${x(d).toFixed(1)},${y(a).toFixed(1)}`).join("");
  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[13px] tabular-nums">
        <span>
          <span className="font-sans text-[11px] uppercase tracking-wide text-muted-foreground">D+ </span>
          {perfil.subida_m} m
        </span>
        <span>
          <span className="font-sans text-[11px] uppercase tracking-wide text-muted-foreground">D− </span>
          {perfil.bajada_m} m
        </span>
        <span>
          <span className="font-sans text-[11px] uppercase tracking-wide text-muted-foreground">Mín </span>
          {perfil.min_m} m
        </span>
        <span>
          <span className="font-sans text-[11px] uppercase tracking-wide text-muted-foreground">Máx </span>
          {perfil.max_m} m
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-28 w-full rounded-md border border-border bg-muted/20" role="img" aria-label="Perfil de altitud">
        <path d={`${linea}L${W},${H}L0,${H}Z`} className="fill-primary/15" />
        <path d={linea} className="fill-none stroke-primary" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-0.5 flex justify-between font-mono text-[11px] tabular-nums text-muted-foreground">
        <span>0</span>
        <span>{km(total)} km</span>
      </div>
    </div>
  );
}

const RUMBOS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
const rumbo = (g: number) => RUMBOS[Math.round((((g % 360) + 360) % 360) / 45) % 8];

function Clima({ clima }: { clima: ClimaDeActividad }) {
  const celdas: Array<[string, string]> = [
    ["Temp.", `${formatNumber(clima.temperaturaC, 1)} °C`],
    ["WBGT", `${clima.wbgtConfianza === "baja" ? "≈" : ""}${formatNumber(clima.wbgtC, 1)} °C`],
    ["Humedad", `${Math.round(clima.humedadPct)} %`],
    ["Viento", `${Math.round(clima.vientoKmh)} km/h ${rumbo(clima.vientoDirGrados)}`],
    ...(clima.rachaKmh != null ? ([["Racha", `${Math.round(clima.rachaKmh)} km/h`]] as Array<[string, string]>) : []),
    ...(clima.nubosidadPct != null ? ([["Nubes", `${Math.round(clima.nubosidadPct)} %`]] as Array<[string, string]>) : []),
  ];
  return (
    <div>
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-6">
        {celdas.map(([k, v]) => (
          <div key={k} className="bg-background px-2 py-1.5">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{k}</dt>
            <dd className="font-mono text-[13px] tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {clima.hora.slice(11, 16)} UTC ·{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          {ATRIBUCION_OPEN_METEO_ENLACE}
        </a>
      </p>
    </div>
  );
}

/** ¿Hay algo que pintar aquí, contando con que el mapa va aparte? */
export function hayDetalleDelRecorrido({ detalle, marcas, clima }: DetalleCompleto): boolean {
  return (
    marcas.distancia.length > 0 ||
    marcas.potencia.length > 0 ||
    !!clima ||
    !!(detalle && (detalle.altitud || detalle.parciales || detalle.vueltas || detalle.largos))
  );
}

export function DetalleDelRecorrido({ datos, disciplina }: { datos: DetalleCompleto; disciplina: Disciplina }) {
  if (!hayDetalleDelRecorrido(datos)) return null;
  const { detalle, marcas, clima } = datos;
  const hayMarcas = marcas.distancia.length > 0 || marcas.potencia.length > 0;
  return (
    <div className="grid gap-6 xl:grid-cols-2" data-testid="detalle-del-recorrido">
      {(detalle?.altitud || clima) && (
        <div className="flex min-w-0 flex-col gap-6">
          {detalle?.altitud && (
            <Seccion titulo="Altitud">
              <Perfil perfil={detalle.altitud} />
            </Seccion>
          )}
          {clima && (
            <Seccion titulo="Clima">
              <Clima clima={clima} />
            </Seccion>
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-6">
        {hayMarcas && (
          <Seccion titulo="Mejores marcas">
            <TablaDeMarcas distancia={marcas.distancia} potencia={marcas.potencia} />
          </Seccion>
        )}
        {detalle?.parciales && (
          <Seccion titulo={detalle.parciales.cada_m === 1000 ? "Parciales por km" : `Parciales cada ${detalle.parciales.cada_m / 1000} km`}>
            <TablaDeTramos tramos={detalle.parciales.tramos} disciplina={disciplina} etiqueta="Parciales" />
          </Seccion>
        )}
        {detalle?.vueltas && (
          <Seccion titulo={`Vueltas (${detalle.vueltas.length})`}>
            <TablaDeTramos tramos={detalle.vueltas} disciplina={disciplina} etiqueta="Vueltas" deVueltas />
          </Seccion>
        )}
        {detalle?.largos && (
          <Seccion titulo={`Largos (${detalle.largos.filter((l) => !l.descanso).length} × ${detalle.piscina_m ?? "?"} m)`}>
            <TablaDeLargos largos={detalle.largos} />
          </Seccion>
        )}
      </div>
    </div>
  );
}
