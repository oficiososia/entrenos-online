/**
 * select-de-prueba.tsx — SOLO de tests: el selector de Base UI no responde a
 * clics sintéticos en jsdom (elige con eventos de puntero que jsdom no emite).
 * Este lo sustituye con el MISMO contrato (`value` + `onValueChange`), que es
 * lo que usa `TablaDePeldanos`. Se monta con
 * `vi.mock("@/components/ui/select", () => import("@/components/periodization/select-de-prueba"))`
 * en las pruebas de la tabla y de los dos «Duplicar semana» (atleta y grupo).
 */

import * as React from "react";

type Ctx = { value?: string; onValueChange?: (v: string) => void; open: boolean; setOpen: (o: boolean) => void };
const SelectCtx = React.createContext<Ctx | null>(null);

export function Select(p: { value?: string; onValueChange?: (v: string) => void; children?: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return (
    <SelectCtx.Provider value={{ value: p.value, onValueChange: p.onValueChange, open, setOpen }}>
      {p.children}
    </SelectCtx.Provider>
  );
}

export function SelectTrigger({
  children,
  size: _size,
  className: _c,
  ...rest
}: Record<string, unknown> & { children?: React.ReactNode }) {
  void _size;
  void _c;
  const c = React.useContext(SelectCtx)!;
  return (
    <button
      type="button"
      role="combobox"
      aria-controls="lista"
      aria-expanded={c.open}
      {...rest}
      onClick={() => c.setOpen(!c.open)}
    >
      {children}
    </button>
  );
}

export const SelectValue = ({ children }: { children?: React.ReactNode }) => <span>{children}</span>;

export function SelectContent({ children }: { children?: React.ReactNode }) {
  const c = React.useContext(SelectCtx)!;
  return c.open ? <div role="listbox">{children}</div> : null;
}

export function SelectItem({ value, children }: { value: string; children?: React.ReactNode }) {
  const c = React.useContext(SelectCtx)!;
  return (
    <div
      role="option"
      aria-selected={c.value === value}
      onClick={() => {
        c.onValueChange?.(value);
        c.setOpen(false);
      }}
    >
      {children}
    </div>
  );
}

export const SelectSeparator = () => <hr />;
