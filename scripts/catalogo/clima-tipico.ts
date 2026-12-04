/**
 * scripts/catalogo/clima-tipico.ts — EL CLIMA TÍPICO DE LA FECHA de las carreras del
 * catálogo que no lo tienen (`carreras_catalogo.clima_tipico` a null) o que lo tienen
 * de OTRO mes (la carrera cambió de fecha: `climaTipicoDelInforme` ya no lo usa). Del
 * archivo de Open-Meteo (ERA5), los ±7 días de la fecha en los 20 años de antes, a las
 * horas de la carrera: `lib/preparacion-carrera/clima-tipico.ts` (puro, probado). Lo
 * que ya puso la web oficial NO se pisa (sale como «tiene el suyo»).
 *
 * POR DEFECTO NO ESCRIBE: lee el catálogo (solo SELECT), pide el archivo (una petición
 * por año, en serie, con pausa) y enseña lo que pondría. Con `--apply` escribe, por fila,
 * `clima_tipico` y `fuentes.clima_tipico` (la URL de la API, CC BY 4.0). Se hace una vez
 * por edición: el pasado no cambia.
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`. Sin `OPEN_METEO_API_KEY`, el archivo gratuito.
 *
 * USO:
 *   npm run catalogo:clima-tipico -- --clave=media-sevilla --edicion=2026          (en seco)
 *   npm run catalogo:clima-tipico -- --clave=media-sevilla --edicion=2026 --apply
 *   [--anios=20]
 */
import { createClient } from "@supabase/supabase-js";

import { claveOpenMeteo } from "@/lib/meteo/open-meteo";
import { climaTipicoDeLasRespuestas, consultasDelClimaTipico, FUENTE_DEL_CLIMA_TIPICO } from "@/lib/preparacion-carrera/clima-tipico";
import { climaTipicoDelInforme } from "@/lib/preparacion-carrera/informe";
import { TABLAS_PREPARAR, type ClimaTipico } from "@/lib/preparacion-carrera/modelo";
import { distanciaDelMotor, parametrosCon } from "@/lib/preparacion-carrera/reglas";
import { ventanaDelTiempo } from "@/lib/preparacion-carrera/ventana-del-tiempo";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const CLAVE = arg("clave");
const EDICION = arg("edicion") ? Number(arg("edicion")) : null;
const ANIOS = Number(arg("anios") ?? "20");
const PAUSA_MS = 400;

interface Fila {
  id: string;
  clave: string;
  edicion: number;
  nombre: string;
  distancia: string | null;
  fecha: string | null;
  hora_salida: string | null;
  lat: number | null;
  lon: number | null;
  logistica: Parameters<typeof ventanaDelTiempo>[0]["logistica"];
  clima_tipico: ClimaTipico | null;
  fuentes: Record<string, string> | null;
}

const hoyEnMadrid = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pedir(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { "User-Agent": "entrenos/0.1 (catálogo de carreras)" }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`el archivo de Open-Meteo respondió ${r.status}`);
  return r.json();
}

async function main(): Promise<void> {
  if (!CLAVE) throw new Error("Uso: --clave=<clave del catálogo> [--edicion=2026] [--apply]: una carrera cada vez");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  let q = sb.from(TABLAS_PREPARAR.catalogo).select("id, clave, edicion, nombre, distancia, fecha, hora_salida, lat, lon, logistica, clima_tipico, fuentes").eq("clave", CLAVE);
  if (EDICION !== null) q = q.eq("edicion", EDICION);
  const { data, error } = await q;
  if (error) throw new Error(`no se pudo leer el catálogo: ${error.message}`);
  const filas = (data ?? []) as Fila[];
  if (filas.length === 0) throw new Error(`${CLAVE}${EDICION ? ` ${EDICION}` : ""} no está en el catálogo`);
  const hoy = hoyEnMadrid();
  const P = parametrosCon(null);

  for (const f of filas) {
    const titulo = `${f.nombre} (${f.clave} ${f.edicion}, ${f.fecha ?? "sin fecha"})`;
    if (!f.fecha || f.lat === null || f.lon === null) {
      console.log(`· ${titulo}: sin fecha o sin coordenadas, se salta`);
      continue;
    }
    if (f.clima_tipico && climaTipicoDelInforme({ clima_tipico: f.clima_tipico, fuentes: f.fuentes ?? {}, fecha: f.fecha })) {
      console.log(`· ${titulo}: tiene el suyo (${f.clima_tipico.mes ?? "sin mes"}), no se pisa`);
      continue;
    }
    const d = distanciaDelMotor(f.distancia);
    const ventana = ventanaDelTiempo(f, d ? P.duracion.tipica_min.valor[d] : null);
    const respuestas: unknown[] = [];
    for (const c of consultasDelClimaTipico({ lat: f.lat, lon: f.lon, fecha: f.fecha, hoy, anios: ANIOS, clave: claveOpenMeteo() })) {
      respuestas.push(await pedir(c.url));
      await dormir(PAUSA_MS);
    }
    const clima = climaTipicoDeLasRespuestas(respuestas, { fecha: f.fecha, ...ventana });
    if (!clima) {
      console.log(`· ${titulo}: el archivo no trae la mitad de los días; no se pone nada`);
      continue;
    }
    console.log(`· ${titulo}${f.clima_tipico ? ` (el que tenía era de ${f.clima_tipico.mes})` : ""}:`);
    console.log(`    ${JSON.stringify(clima)}`);
    if (!APPLY) continue;
    const fuentes = { ...(f.fuentes ?? {}), clima_tipico: FUENTE_DEL_CLIMA_TIPICO };
    const { error: e } = await sb.from(TABLAS_PREPARAR.catalogo).update({ clima_tipico: clima, fuentes }).eq("id", f.id);
    if (e) throw new Error(`no se pudo escribir ${titulo}: ${e.message}`);
    console.log("    escrito");
  }
  if (!APPLY) console.log("En seco: no se ha escrito nada. Con --apply se escribe.");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
