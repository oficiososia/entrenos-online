/**
 * Utilidades de grabación del vídeo demo de Nexo (app del atleta).
 * Lo usa `grabar-demo.mjs`. Solo LECTURA: nada de lo de aquí guarda, envía ni borra.
 * Se ejecuta desde cualquier carpeta; resuelve Playwright desde el repo entrenos-atleta.
 */
import { createRequire } from "node:module";
export const REPO_ATLETA = process.env.REPO_ATLETA ?? "C:/Users/migue/Desktop/entrenos-atleta";
const require = createRequire(`${REPO_ATLETA}/package.json`);
export const { chromium } = require("@playwright/test");

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Se inyecta en cada documento: oculta lo de dev de Next, y monta cursor + rótulo. */
export const INIT = () => {
  try { localStorage.setItem("entrenos:tutorial-visto:v2", "1"); } catch {}
  const css = `
    nextjs-portal, [data-nextjs-toast], [data-nextjs-dev-tools-button], #devtools-indicator, next-route-announcer { display:none !important; }
    #__cur{position:fixed;left:-40px;top:-40px;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;
      background:rgba(255,255,255,.35);border:2.5px solid rgba(20,20,20,.75);box-shadow:0 0 0 1.5px rgba(255,255,255,.8),0 2px 8px rgba(0,0,0,.25);
      z-index:2147483646;pointer-events:none;transition:left .6s cubic-bezier(.45,.05,.25,1),top .6s cubic-bezier(.45,.05,.25,1),transform .15s ease;}
    #__cur.press{transform:scale(.7);background:rgba(20,20,20,.35)}
    .__ripple{position:fixed;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:2px solid rgba(20,20,20,.6);
      z-index:2147483645;pointer-events:none;animation:__rp .6s ease-out forwards}
    @keyframes __rp{from{transform:scale(.6);opacity:.9}to{transform:scale(2.6);opacity:0}}
    #__rot{position:fixed;left:50%;bottom:104px;transform:translate(-50%,8px);max-width:88%;text-align:center;
      padding:10px 18px;border-radius:999px;background:rgba(22,20,18,.86);color:#fff;
      font:600 14px/1.25 var(--font-nexo, "Schibsted Grotesk", system-ui, sans-serif);letter-spacing:.005em;
      z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .45s ease,transform .45s ease;
      box-shadow:0 6px 20px rgba(0,0,0,.22)}
    #__rot.on{opacity:1;transform:translate(-50%,0)}
    #__rot.arriba{bottom:auto;top:60px}`;
  const mount = () => {
    if (document.getElementById("__rot")) return;
    const root = document.documentElement; if (!root) return;
    const s = document.createElement("style"); s.textContent = css; root.appendChild(s);
    const c = document.createElement("div"); c.id = "__cur"; document.documentElement.appendChild(c);
    const r = document.createElement("div"); r.id = "__rot"; document.documentElement.appendChild(r);
  };
  window.__scroller = () => {
    let best = null, bh = 0;
    for (const el of document.querySelectorAll("*")) {
      const st = getComputedStyle(el);
      if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > bh && el.clientWidth > 300) { best = el; bh = el.clientHeight; }
    }
    return best ?? document.scrollingElement;
  };
  setInterval(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()), 150);
  try { mount(); } catch {}
  document.addEventListener("DOMContentLoaded", mount);
};

export class Demo {
  constructor(page) { this.page = page; this.base = Date.now(); this.cortes = []; }
  async rotulo(texto, ms = 0, arriba = false) {
    await this.page.evaluate(([t, ar]) => { const r = document.getElementById("__rot"); if (!r) return; r.classList.remove("on"); setTimeout(() => { r.classList.toggle("arriba", ar); r.textContent = t; r.classList.add("on"); }, 250); }, [texto, arriba]);
    if (ms) await sleep(ms);
  }
  async quitaRotulo() { await this.page.evaluate(() => document.getElementById("__rot")?.classList.remove("on")); }
  /** Espera a que no queden esqueletos de carga a la vista. */
  corta(a, b, min) { if (b - a > min) this.cortes.push([+a.toFixed(2), +b.toFixed(2)]); }
  async listo(max = 20000) {
    await this.page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await this.page.waitForFunction(() => !document.querySelector('[aria-busy="true"], [class*="skeleton" i], [class*="Skeleton"], [class*="esqueleto" i]'), null, { timeout: max }).catch(() => {});
    await sleep(500);
  }
  /** Va a una URL; si la pantalla pinta un «No se pudo(ieron) cargar/leer…» (el dev, bajo carga, tarda), recarga. */
  async ir(url, esperaMs = 1800) {
    const a0 = (Date.now() - this.base) / 1000;
    const href = new URL(url, "http://localhost:3000").href;
    for (let intento = 0; intento < 14; intento++) {
      for (let i = 0; i < 3; i++) {
        try { await this.page.goto(href, { waitUntil: "load", timeout: 60000 }); break; } catch (e) { console.log("  (reintento goto)", url); if (i === 2) throw e; }
      }
      await this.listo();
      await sleep(2000);
      const mal = await this.page.evaluate(() => /No se pudo(ieron)? (cargar|leer)|Prueba a recargar/i.test(document.body.innerText));
      if (!mal || intento === 13) break;
      console.log("  (error de carga en el dev, recargo)", url);
      await sleep(8000);
    }
    this.corta(a0 + 0.15, (Date.now() - this.base) / 1000 - 2.25, 1.5);
    await sleep(Math.max(0, esperaMs - 2000));
  }
  /** Scroll suave del contenedor que scrollea de verdad. */
  async scroll(dy, ms = 1400) {
    await this.page.evaluate(([dy, ms]) => new Promise((res) => {
      setTimeout(res, ms + 1500); const el = window.__scroller(); const y0 = el.scrollTop; const t0 = performance.now();
      const ease = (t) => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
      const step = (now) => { const t = Math.min(1, (now - t0) / ms); el.scrollTop = y0 + dy * ease(t); t < 1 ? requestAnimationFrame(step) : res(); };
      requestAnimationFrame(step);
    }), [dy, ms]);
  }
  async arriba(ms = 900) { const y = await this.page.evaluate(() => window.__scroller().scrollTop); if (y > 2) await this.scroll(-y, ms); }
  /** Lleva un elemento hacia el tercio superior de la pantalla, con scroll suave. */
  async mostrar(loc, frac = 0.38) {
    const h = loc.first();
    const box = await h.boundingBox();
    if (!box) return false;
    const vh = this.page.viewportSize().height;
    const dy = box.y - vh * frac;
    if (Math.abs(dy) > 12) await this.scroll(dy, Math.min(3500, 800 + Math.abs(dy) * 0.6));
    return true;
  }
  async mueveCursor(x, y) {
    await this.page.evaluate(([x, y]) => { const c = document.getElementById("__cur"); if (c) { c.style.left = x + "px"; c.style.top = y + "px"; } }, [x, y]);
    await sleep(700);
  }
  /** Toque con puntero visible. Devuelve false si no existe (y no rompe la grabación). */
  async toca(loc, { espera = 1500, scrollear = true } = {}) {
    const h = loc.first();
    try {
      await h.waitFor({ state: "visible", timeout: 4000 });
      if (scrollear) {
        const box0 = await h.boundingBox(); const vh = this.page.viewportSize().height;
        if (box0 && (box0.y < 90 || box0.y + box0.height > vh - 110)) await this.mostrar(loc, 0.45);
      }
      const box = await h.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await this.mueveCursor(x, y);
      await this.page.evaluate(() => document.getElementById("__cur")?.classList.add("press"));
      await sleep(160);
      await this.page.evaluate(([x, y]) => { const r = document.createElement("div"); r.className = "__ripple"; r.style.left = x + "px"; r.style.top = y + "px"; document.documentElement.appendChild(r); setTimeout(() => r.remove(), 700); }, [x, y]);
      const a1 = (Date.now() - this.base) / 1000;
      const url0 = this.page.url();
      await this.page.mouse.click(x, y);
      await this.page.evaluate(() => document.getElementById("__cur")?.classList.remove("press"));
      await this.page.waitForURL((u) => u.href !== url0, { timeout: 6000 }).catch(() => {});
      await sleep(500);
      await this.listo();
      this.corta(a1 + 0.9, (Date.now() - this.base) / 1000 - 0.2, 2.5);
      await sleep(espera);
      return true;
    } catch (e) { console.log("  (no se pudo tocar:", String(e).split("\n")[0], ")"); return false; }
  }
  async lee(ms = 1600) { await sleep(Math.round(ms * 0.8)); }
}
