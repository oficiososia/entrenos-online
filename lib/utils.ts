/**
 * `cn`: une clases de Tailwind resolviendo conflictos. Lo usan los componentes
 * (p. ej. `components/periodization/day-cell.tsx`).
 */
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
