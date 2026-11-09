/**
 * webm de Playwright -> MP4 H.264 vertical (1080x2336), 30 fps, sin audio.
 * Quita el arranque (offset.txt) y los tramos de carga del dev (cortes.json), que `grabar-demo.mjs` apunta.
 * Uso: node convertir.mjs <carpetaDeGrabacion> <salida.mp4>
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const [dir, out] = process.argv.slice(2);
const webm = fs.readdirSync(dir).find((f) => f.endsWith(".webm"));
const offset = Number(fs.readFileSync(path.join(dir, "offset.txt"), "utf8"));
const cortes = JSON.parse(fs.readFileSync(path.join(dir, "cortes.json"), "utf8"));
const quita = cortes.map(([a, b]) => `between(t,${a},${b})`).join("+") || "0";
const vf = `fps=30,select='gte(t,${offset})*not(${quita})',setpts=N/(30*TB),scale=1080:2336:flags=lanczos,format=yuv420p`;
const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(dir, webm), "-vf", vf, "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-profile:v", "high", "-movflags", "+faststart", "-an", out], { stdio: "inherit" });
process.exit(r.status ?? 1);
