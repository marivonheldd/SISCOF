import type { Metadata } from "next";
import { Download, FileBarChart } from "lucide-react";
import { exigirSessao } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtData, fmtDataHora, fmtNum, hoje } from "@/lib/format";
import { gerarRelatorio, lerParametros, paraQuery, TIPOS_RELATORIO, type Relatorio } from "@/lib/relatorios";
import { Alerta, Card, PageHeader, Vazio } from "@/components/ui";
import Filtros from "./Filtros";
import BotaoImprimir from "./BotaoImprimir";

export const metadata: Metadata = { title: "Relatórios" };

function celula(v: string | number | null | undefined, tipo?: string, zeroComoTraco = false) {
  if (v === null || v === undefined || v === "") return "—";
  if (zeroComoTraco && tipo === "numero" && Number(v) === 0) return "—";
  if (tipo === "data") return fmtData(String(v));
  if (tipo === "numero") return fmtNum(Number(v));
  return String(v);
}

function Tabela({ r }: { r: Relatorio }) {
  const n = r.colunas.length;
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="tabela relatorio">
        <thead>
          <tr>
            {r.colunas.map((c) => (
              <th key={c.chave} className={c.tipo === "numero" ? "text-right" : ""}>
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.secoes.map((s, i) => (
            <Secao key={i} s={s} r={r} n={n} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Secao({ s, r, n }: { s: Relatorio["secoes"][number]; r: Relatorio; n: number }) {
  return (
    <>
      {s.titulo && (
        <tr className="secao">
          <td colSpan={n} className="bg-slate-100 font-semibold text-slate-800">
            {s.titulo}
          </td>
        </tr>
      )}
      {s.linhas.map((l, j) => (
        <tr key={j}>
          {r.colunas.map((c) => (
            <td
              key={c.chave}
              className={`${c.tipo === "numero" ? "text-right tabular-nums" : ""} ${c.chave === "total" ? "font-semibold" : ""} ${
                ["codigo", "lote", "gf"].includes(c.chave) ? "font-mono text-xs" : ""
              }`}
            >
              {celula(l[c.chave], c.tipo, r.tipo === "consumo")}
            </td>
          ))}
        </tr>
      ))}
      {s.subtotal && (
        <tr className="subtotal">
          <td colSpan={n} className="text-right text-sm font-semibold italic text-slate-700">
            {s.subtotal}
          </td>
        </tr>
      )}
    </>
  );
}

export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sessao = await exigirSessao();
  const p = lerParametros(await searchParams);
  const dataHoje = hoje();

  const { data: categorias } = await db().from("categorias").select("id, nome").order("nome");
  let relatorio: Relatorio | null = null;
  let erro: string | null = null;
  try {
    relatorio = await gerarRelatorio(p);
  } catch (e) {
    erro = (e as Error).message;
  }
  const geradoEm = fmtDataHora(new Date().toISOString());

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          titulo="Relatórios"
          descricao="Gere, imprima ou exporte para Excel o consumo, as saídas, as entradas por GF e a posição do estoque."
        />
        <Card className="mb-6">
          <Filtros
            tipos={TIPOS_RELATORIO}
            categorias={categorias ?? []}
            valores={{ ...p, data: p.data }}
            hoje={dataHoje}
          />
        </Card>
      </div>

      {erro ? (
        <Alerta tom="vermelho" titulo="Não foi possível gerar o relatório">
          {erro}
        </Alerta>
      ) : relatorio ? (
        <section className="card print:border-0 print:shadow-none">
          {/* Cabeçalho que aparece só na impressão / PDF */}
          <div className="hidden border-b-2 border-slate-800 pb-3 print:block">
            <p className="text-xs uppercase tracking-wide text-slate-600">SISCOF – Sistema de Controle de Produtos Frigorificados</p>
            <h1 className="mt-1 text-xl font-bold text-slate-900">{relatorio.titulo}</h1>
            <p className="text-sm text-slate-700">{relatorio.periodo}</p>
            <p className="text-xs text-slate-500">
              Gerado em {geradoEm} por {sessao.nome} ({sessao.login})
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 print:hidden">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-marinho-900">
                <FileBarChart className="h-4 w-4 text-marinho-600" /> {relatorio.titulo}
              </h2>
              <p className="text-sm text-slate-500">{relatorio.periodo}</p>
            </div>
            {!relatorio.vazio && (
              <div className="flex flex-wrap gap-2">
                <BotaoImprimir />
                <a href={`/relatorios/exportar?${paraQuery(p)}`} className="btn-primary">
                  <Download className="h-4 w-4" /> Baixar Excel
                </a>
              </div>
            )}
          </div>

          {relatorio.vazio ? (
            <Vazio>Nenhum registro para os filtros escolhidos.</Vazio>
          ) : (
            <>
              <Tabela r={relatorio} />
              <div className="space-y-0.5 border-t border-slate-200 px-5 py-4 text-sm print:px-0">
                {relatorio.totais.map((t, i) => (
                  <p key={t} className={i === 0 ? "font-semibold text-slate-900" : "text-slate-500"}>
                    {t}
                  </p>
                ))}
              </div>
              {/* Assinaturas: só na impressão */}
              <div className="mt-16 hidden grid-cols-2 gap-16 px-4 text-center text-sm print:grid">
                <div>
                  <div className="border-t border-slate-800 pt-1">Responsável pelo controle</div>
                </div>
                <div>
                  <div className="border-t border-slate-800 pt-1">Visto do Fiscal / Chefe</div>
                </div>
              </div>
              <p className="mt-6 hidden text-center text-[10px] text-slate-400 print:block">
                SISCOF · desenvolvido pelo 3º Sgt Mion · Intendência 2021
              </p>
            </>
          )}
        </section>
      ) : null}
    </>
  );
}
