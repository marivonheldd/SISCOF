"use client";

import { Printer } from "lucide-react";

export default function BotaoImprimir() {
  return (
    <button type="button" className="btn-secondary" onClick={() => window.print()}>
      <Printer className="h-4 w-4" /> Imprimir / Salvar PDF
    </button>
  );
}
