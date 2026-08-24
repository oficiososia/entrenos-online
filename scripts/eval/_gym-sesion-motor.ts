/** SOLO LECTURA (puro, sin BD) — qué sesión compone HOY el motor por fase. */
import { buildStrengthSession, formatStrengthItem } from "@/lib/strength/session-plan";
import { STRENGTH_PHASES } from "@/lib/strength/catalog";

function dump(label: string, opts: any) {
  console.log(`\n### ${label}`);
  for (const fase of STRENGTH_PHASES) {
    const items = buildStrengthSession(fase, opts);
    console.log(`  ${fase} — ${items.length} ejercicios`);
    for (const it of items) {
      console.log(`    ${it.ord}. ${formatStrengthItem(it)}${it.principal ? "   [PRINCIPAL]" : ""}`);
    }
  }
}

dump("gimnasio completo · semana 3 (peldaño 2) · sesión 0", { stepIndex: 2, sessionIndexInWeek: 0 });
dump("gimnasio completo · semana 1 (peldaño 0) · sesión 0", { stepIndex: 0, sessionIndexInWeek: 0 });
dump("solo MANCUERNAS + peso corporal · semana 3", {
  stepIndex: 2, sessionIndexInWeek: 0, availableEquipment: ["ninguno", "mancuernas"],
});
dump("gimnasio completo · semana 3 · sesión 1 (rota a cadera)", { stepIndex: 2, sessionIndexInWeek: 1 });
