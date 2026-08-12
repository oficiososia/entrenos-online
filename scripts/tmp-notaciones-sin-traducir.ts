/** LECTURA. Ranking de los TOKENS que el parser aparta sin saber qué significan. */
import { readFileSync } from "node:fs"
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser"
function csv(t:string){const R:string[][]=[];let r:string[]=[],f="",q=false
for(let i=0;i<t.length;i++){const c=t[i]!
 if(q){if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=c;continue}
 if(c==='"')q=true;else if(c===","){r.push(f);f=""}else if(c==="\n"){r.push(f);R.push(r);r=[];f=""}else f+=c}
if(f||r.length){r.push(f);R.push(r)}return R}
const T:Record<string,DisciplineCode>={Swim:"natacion",Bike:"ciclismo",Run:"carrera"}
/** Palabras castellanas normales: NO son notación suya, no hace falta traducirlas. */
const CASTELLANO = new Set(["muy","suave","suaves","progresivos","progresivo","andando","paseo","continuo","variando","variados","variado","material","en","de","la","el","los","las","con","por","cada","al","y","o","a","tramos","libres","saltando","estimulo","est\u00edmulo","despues","despu\u00e9s","bloque","fuerza","velocidad","opcional","race","pace","rodando","min\u00edmas","brazadas","pausa","pared","fase","dorsal","subiendo","puerto","sensacion","sensaci\u00f3n","metiendo","alcanzando","ultimo","\u00faltimo","minuto","activo","activa","bajada","cuesta","llano","pie","sentado"])
const conteo = new Map<string, {n:number; ej:Set<string>; disc:Set<string>}>()
const vistos = new Set<string>()
for(const p of ["C:/Users/migue/Desktop/historico-tp/y2425/workouts.csv","C:/Users/migue/Desktop/historico-tp/y2526/workouts.csv"]){
  const tb=csv(readFileSync(p,"utf-8").replace(/^\uFEFF/,"").replace(/\r\n/g,"\n"))
  const h=tb[0]!, iD=h.indexOf("WorkoutDescription"), iT=h.indexOf("WorkoutType")
  for(let i=1;i<tb.length;i++){
    const d=(tb[i]![iD]??"").trim(), disc=T[(tb[i]![iT]??"").trim()]
    if(!d||!disc)continue
    const key=`${disc}::${d}`; if(vistos.has(key))continue; vistos.add(key)
    const r=parseWorkoutDescription(d,disc)
    const residuo=[r.executionNotes??"", ...(r.status==="unparsed"?[d]:[])].join(" ")
    for(const tok of residuo.match(/[A-Za-z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]{1,12}(?:\s*\d+\s*-\s*\d+)?/g)??[]){
      const t=tok.trim(); if(!t) continue
      if(CASTELLANO.has(t.toLowerCase())) continue
      if(t.length===1 && /[a-z]/.test(t)) continue
      const e=conteo.get(t.toUpperCase())??{n:0,ej:new Set<string>(),disc:new Set<string>()}
      e.n++; e.disc.add(disc); if(e.ej.size<2) e.ej.add(d.slice(0,80)); conteo.set(t.toUpperCase(),e)
    }
  }
}
const top=[...conteo.entries()].filter(([,v])=>v.n>=4).sort((a,b)=>b[1].n-a[1].n)
console.log("TOKEN            | apariciones | disciplina | ejemplo")
console.log("-".repeat(110))
for(const [k,v] of top.slice(0,40)) console.log(`${k.padEnd(16)} | ${String(v.n).padStart(11)} | ${[...v.disc].join(",").padEnd(10)} | ${[...v.ej][0]}`)
