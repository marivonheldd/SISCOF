"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, PieChart as PieIcon, Boxes, Beef } from "lucide-react";
import { fmtNum, UNIDADE_CURTA, type Unidade } from "@/lib/format";

export type DadosGraficos = {
  unidades: Unidade[];
  mensal: Record<Unidade, { mes: string; entradas: number; saidas: number }[]>;
  categorias: Record<Unidade, { categoria: string; total: number }[]>;
  estoque: Record<Unidade, { produto: string; saldo: number }[]>;
  /** Estoque atual por tipo de carne (categoria), sem margarina. */
  tiposCarne: Record<Unidade, { categoria: string; total: number }[]>;
};

// Cor fixa por tipo de carne; categorias novas usam as cores extras na ordem
const COR_TIPO: [RegExp, string][] = [
  [/bovin/i, "#b91c1c"],
  [/su[ií]n/i, "#f472b6"],
  [/ave|frango/i, "#f59e0b"],
  [/peix/i, "#0ea5e9"],
  [/embutid/i, "#7c2d12"],
  [/outro/i, "#94a3b8"],
];
const CORES_EXTRAS = ["#65a30d", "#8b5cf6", "#0d9488", "#e11d48", "#475569"];
function corDoTipo(categoria: string, i: number): string {
  return COR_TIPO.find(([re]) => re.test(categoria))?.[1] ?? CORES_EXTRAS[i % CORES_EXTRAS.length];
}

const CORES = ["#4d4713", "#e6d94a", "#0e9f6e", "#d97706", "#9333ea", "#dc2626", "#0891b2", "#64748b"];

function Bloco({ titulo, icone: I, children }: { titulo: string; icone: typeof BarChart3; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h3 className="mb-4 flex items-center gap-2 font-semibold text-marinho-900">
        <I className="h-4 w-4 text-marinho-500" /> {titulo}
      </h3>
      {children}
    </section>
  );
}

function SemDados() {
  return <div className="flex h-64 items-center justify-center text-sm text-slate-400">Sem dados no período.</div>;
}

export default function Graficos({ dados }: { dados: DadosGraficos }) {
  const [u, setU] = useState<Unidade>(dados.unidades[0] ?? "kg");
  const un = UNIDADE_CURTA[u];
  const mensal = dados.mensal[u] ?? [];
  const cats = dados.categorias[u] ?? [];
  const est = dados.estoque[u] ?? [];
  const tipos = dados.tiposCarne[u] ?? [];
  const totalTipos = tipos.reduce((s, t) => s + t.total, 0);
  const temMensal = mensal.some((m) => m.entradas || m.saidas);
  const tip = (v: unknown) => `${fmtNum(Number(v))} ${un}`;

  return (
    <div className="space-y-4">
      {dados.unidades.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">Unidade dos gráficos:</span>
          {dados.unidades.map((x) => (
            <button
              key={x}
              onClick={() => setU(x)}
              className={`rounded-full px-3 py-1 font-medium ${
                x === u ? "bg-marinho-300 text-marinho-950 ring-1 ring-marinho-500/60" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {UNIDADE_CURTA[x]}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Bloco titulo={`Entradas e saídas mensais (${un})`} icone={BarChart3}>
          {temMensal ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={mensal} margin={{ left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="mes" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => fmtNum(v)} />
                <Tooltip formatter={tip} />
                <Legend />
                <Bar dataKey="entradas" name="Entradas" fill="#0e9f6e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="saidas" name="Saídas" fill="#4d4713" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <SemDados />
          )}
        </Bloco>

        <Bloco titulo={`Consumo por categoria – últimos 6 meses (${un})`} icone={PieIcon}>
          {cats.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={cats} dataKey="total" nameKey="categoria" innerRadius={55} outerRadius={95} paddingAngle={cats.length > 1 ? 2 : 0}>
                  {cats.map((_, i) => (
                    <Cell key={i} fill={CORES[i % CORES.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={tip} />
                <Legend layout="vertical" align="right" verticalAlign="middle" wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <SemDados />
          )}
        </Bloco>
      </div>

      <Bloco titulo={`Estoque atual por tipo de carne (${un})`} icone={Beef}>
        {tipos.length ? (
          <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={tipos}
                  dataKey="total"
                  nameKey="categoria"
                  outerRadius={110}
                  stroke="#fff"
                  strokeWidth={2}
                >
                  {tipos.map((t, i) => (
                    <Cell key={t.categoria} fill={corDoTipo(t.categoria, i)} />
                  ))}
                </Pie>
                <Tooltip formatter={tip} />
              </PieChart>
            </ResponsiveContainer>
            <ul className="space-y-2 text-sm">
              {tipos.map((t, i) => (
                <li key={t.categoria} className="flex items-center gap-2">
                  <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: corDoTipo(t.categoria, i) }} />
                  <span className="min-w-0 flex-1 truncate">{t.categoria}</span>
                  <span className="tabular-nums text-slate-600">{fmtNum(t.total)} {un}</span>
                  <span className="w-10 text-right tabular-nums text-slate-400">
                    {Math.round((t.total / totalTipos) * 100)}%
                  </span>
                </li>
              ))}
              <li className="flex items-center gap-2 border-t border-slate-100 pt-2 font-semibold">
                <span className="flex-1">Total</span>
                <span className="tabular-nums">{fmtNum(Math.round(totalTipos * 1000) / 1000)} {un}</span>
                <span className="w-10" />
              </li>
            </ul>
          </div>
        ) : (
          <SemDados />
        )}
      </Bloco>

      <Bloco titulo={`Quantidade em estoque por produto (${un})`} icone={Boxes}>
        {est.length ? (
          <ResponsiveContainer width="100%" height={Math.max(220, est.length * 32)}>
            <BarChart data={est} layout="vertical" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
              <XAxis type="number" tick={{ fontSize: 12 }} tickFormatter={(v) => fmtNum(v)} />
              <YAxis type="category" dataKey="produto" width={150} tick={{ fontSize: 12 }} />
              <Tooltip formatter={tip} />
              <Bar dataKey="saldo" name="Saldo" fill="#e6d94a" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <SemDados />
        )}
      </Bloco>
    </div>
  );
}
