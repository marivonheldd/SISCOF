"use client";

import { useState } from "react";
import { FileBarChart } from "lucide-react";

type Props = {
  tipos: Record<string, string>;
  categorias: { id: string; nome: string }[];
  valores: { tipo: string; de: string; ate: string; data: string; categoria: string; detalhe: string };
  hoje: string;
};

export default function Filtros({ tipos, categorias, valores, hoje }: Props) {
  const [tipo, setTipo] = useState(valores.tipo);
  const posicao = tipo === "posicao";

  return (
    <form method="get" action="/relatorios" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_auto] lg:items-end">
      <div>
        <label htmlFor="tipo" className="label">
          Relatório
        </label>
        <select id="tipo" name="tipo" className="input" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {Object.entries(tipos).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>

      {posicao ? (
        <>
          <div>
            <label htmlFor="data" className="label">
              Posição ao fim do dia
            </label>
            <input id="data" type="date" name="data" className="input" defaultValue={valores.data} max={hoje} required />
          </div>
          <div>
            <label htmlFor="detalhe" className="label">
              Detalhar por
            </label>
            <select id="detalhe" name="detalhe" className="input" defaultValue={valores.detalhe}>
              <option value="produto">Produto</option>
              <option value="lote">Lote</option>
            </select>
          </div>
        </>
      ) : (
        <>
          <div>
            <label htmlFor="de" className="label">
              De
            </label>
            <input id="de" type="date" name="de" className="input" defaultValue={valores.de} max={hoje} required />
          </div>
          <div>
            <label htmlFor="ate" className="label">
              Até
            </label>
            <input id="ate" type="date" name="ate" className="input" defaultValue={valores.ate} max={hoje} required />
          </div>
        </>
      )}

      <div>
        <label htmlFor="categoria" className="label">
          Categoria
        </label>
        <select id="categoria" name="categoria" className="input" defaultValue={valores.categoria}>
          <option value="">Todas</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </div>

      <button className="btn-primary h-[38px]">
        <FileBarChart className="h-4 w-4" /> Gerar
      </button>
    </form>
  );
}
