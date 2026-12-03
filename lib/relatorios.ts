import "server-only";
import { db } from "./db";
import { dataValida, fmtData, fmtNum, hoje, inicioDoMes, REFEICOES, UNIDADE_CURTA, type TipoRefeicao, type Unidade } from "./format";

// ---------------------------------------------------------------- Modelo

export const TIPOS_RELATORIO = {
  consumo: "Consumo por produto",
  saidas: "Saídas detalhadas",
  entradas: "Entradas por GF",
  posicao: "Posição do estoque numa data",
} as const;
export type TipoRelatorio = keyof typeof TIPOS_RELATORIO;

export type Coluna = {
  chave: string;
  titulo: string;
  tipo?: "texto" | "numero" | "data";
  /** Largura aproximada em caracteres (Excel). */
  largura?: number;
};
export type Linha = Record<string, string | number | null>;
export type Secao = { titulo?: string; linhas: Linha[]; subtotal?: string };
export type Relatorio = {
  tipo: TipoRelatorio;
  titulo: string;
  periodo: string;
  colunas: Coluna[];
  secoes: Secao[];
  /** Resumo final (ex.: "Total: 412,3 kg · 12 cx"). */
  totais: string[];
  vazio: boolean;
};

export type Parametros = {
  tipo: TipoRelatorio;
  de: string;
  ate: string;
  data: string;
  categoria: string; // id ou ""
  detalhe: "produto" | "lote";
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lê e valida os parâmetros da URL; preenche o mês atual por padrão. */
export function lerParametros(sp: Record<string, string | undefined>): Parametros {
  const h = hoje();
  const tipo = (sp.tipo && sp.tipo in TIPOS_RELATORIO ? sp.tipo : "consumo") as TipoRelatorio;
  let de = dataValida(sp.de) ? sp.de! : inicioDoMes(h);
  let ate = dataValida(sp.ate) ? sp.ate! : h;
  if (de > ate) [de, ate] = [ate, de];
  return {
    tipo,
    de,
    ate,
    data: dataValida(sp.data) ? sp.data! : h,
    categoria: sp.categoria && UUID.test(sp.categoria) ? sp.categoria : "",
    detalhe: sp.detalhe === "lote" ? "lote" : "produto",
  };
}

export function paraQuery(p: Parametros): string {
  const u = new URLSearchParams({ tipo: p.tipo });
  if (p.tipo === "posicao") {
    u.set("data", p.data);
    u.set("detalhe", p.detalhe);
  } else {
    u.set("de", p.de);
    u.set("ate", p.ate);
  }
  if (p.categoria) u.set("categoria", p.categoria);
  return u.toString();
}

// ---------------------------------------------------------------- Utilidades

/** Busca todas as linhas, de 1000 em 1000 (limite padrão do Supabase). */
async function buscarTodos<T>(
  montar: () => { range: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }> },
): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar().range(de, de + 999);
    if (error) throw new Error(error.message);
    const lote = (data ?? []) as T[];
    out.push(...lote);
    if (lote.length < 1000) return out;
  }
}

/** Soma por unidade: "412,3 kg · 12 cx" */
function totalPorUnidade(itens: { q: number; u: string }[]): string {
  const m = new Map<string, number>();
  for (const { q, u } of itens) m.set(u, (m.get(u) ?? 0) + q);
  return [...m]
    .filter(([, v]) => v !== 0)
    .map(([u, v]) => `${fmtNum(Math.round(v * 1000) / 1000)} ${UNIDADE_CURTA[u as Unidade] ?? u}`)
    .join(" · ") || "0";
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const un = (u: string) => UNIDADE_CURTA[u as Unidade] ?? u;

type Prod = { codigo: string; nome: string; categoria_id?: string; categorias?: { nome: string } | null };

async function produtosDaCategoria(categoria: string): Promise<Set<string> | null> {
  if (!categoria) return null;
  const { data } = await db().from("produtos").select("id").eq("categoria_id", categoria);
  return new Set((data ?? []).map((p) => p.id as string));
}

async function nomeCategoria(categoria: string): Promise<string> {
  if (!categoria) return "";
  const { data } = await db().from("categorias").select("nome").eq("id", categoria).maybeSingle();
  return data?.nome ? ` · Categoria: ${data.nome}` : "";
}

// ---------------------------------------------------------------- Relatórios

type SaidaRow = {
  data_saida: string;
  quantidade: number;
  unidade: string;
  destino: string;
  tipo_refeicao: TipoRefeicao;
  responsavel: string;
  usuario: string;
  observacoes: string | null;
  produto_id: string;
  produtos: Prod | null;
  entradas: { lote: string; numero_gf: string } | null;
};

async function buscarSaidas(p: Parametros): Promise<SaidaRow[]> {
  const ids = await produtosDaCategoria(p.categoria);
  const linhas = await buscarTodos<SaidaRow>(() =>
    db()
      .from("saidas")
      .select(
        "data_saida, quantidade, unidade, destino, tipo_refeicao, responsavel, usuario, observacoes, produto_id, produtos(codigo, nome, categorias(nome)), entradas(lote, numero_gf)",
      )
      .gte("data_saida", p.de)
      .lte("data_saida", p.ate)
      .order("data_saida")
      .order("criado_em"),
  );
  return ids ? linhas.filter((l) => ids.has(l.produto_id)) : linhas;
}

async function consumo(p: Parametros): Promise<Relatorio> {
  const saidas = await buscarSaidas(p);
  const mapa = new Map<string, Linha & { _u: string }>();
  const responsaveis = new Map<string, Map<string, number>>();
  for (const s of saidas) {
    const chave = `${s.produto_id}|${s.unidade}`;
    let l = mapa.get(chave);
    if (!l) {
      l = {
        codigo: s.produtos?.codigo ?? "",
        produto: s.produtos?.nome ?? "",
        categoria: s.produtos?.categorias?.nome ?? "",
        unidade: un(s.unidade),
        cafe_da_manha: 0,
        almoco: 0,
        jantar: 0,
        outro: 0,
        total: 0,
        retiradas: 0,
        _u: s.unidade,
      };
      mapa.set(chave, l);
    }
    const q = Number(s.quantidade);
    l[s.tipo_refeicao] = r3(Number(l[s.tipo_refeicao]) + q);
    l.total = r3(Number(l.total) + q);
    l.retiradas = Number(l.retiradas) + 1;
    const nomes = responsaveis.get(chave) ?? new Map<string, number>();
    nomes.set(s.responsavel, (nomes.get(s.responsavel) ?? 0) + 1);
    responsaveis.set(chave, nomes);
  }
  // "Bruno Lima (3), Carla Dias (1)" — quem mais retirou primeiro
  for (const [chave, l] of mapa) {
    const nomes = [...(responsaveis.get(chave) ?? new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    l.responsaveis = nomes.map(([n, q]) => (nomes.length > 1 || q > 1 ? `${n} (${q})` : n)).join(", ");
  }
  const linhas = [...mapa.values()].sort(
    (a, b) => String(a.categoria).localeCompare(String(b.categoria)) || Number(b.total) - Number(a.total),
  );
  return {
    tipo: "consumo",
    titulo: TIPOS_RELATORIO.consumo,
    periodo: `Período: ${fmtData(p.de)} a ${fmtData(p.ate)}${await nomeCategoria(p.categoria)}`,
    colunas: [
      { chave: "codigo", titulo: "Código", largura: 10 },
      { chave: "produto", titulo: "Produto", largura: 32 },
      { chave: "categoria", titulo: "Categoria", largura: 22 },
      { chave: "unidade", titulo: "Un.", largura: 6 },
      { chave: "cafe_da_manha", titulo: REFEICOES.cafe_da_manha, tipo: "numero", largura: 14 },
      { chave: "almoco", titulo: REFEICOES.almoco, tipo: "numero", largura: 12 },
      { chave: "jantar", titulo: REFEICOES.jantar, tipo: "numero", largura: 12 },
      { chave: "outro", titulo: REFEICOES.outro, tipo: "numero", largura: 12 },
      { chave: "total", titulo: "Total", tipo: "numero", largura: 12 },
      { chave: "retiradas", titulo: "Retiradas", tipo: "numero", largura: 10 },
      { chave: "responsaveis", titulo: "Responsáveis pela retirada", largura: 34 },
    ],
    secoes: [{ linhas: linhas.map(({ _u, ...l }) => l) }],
    totais: [
      `Total consumido: ${totalPorUnidade(saidas.map((s) => ({ q: Number(s.quantidade), u: s.unidade })))}`,
      `${saidas.length} retirada(s) de ${linhas.length} produto(s)`,
    ],
    vazio: linhas.length === 0,
  };
}

async function saidasDetalhadas(p: Parametros): Promise<Relatorio> {
  const saidas = await buscarSaidas(p);
  return {
    tipo: "saidas",
    titulo: TIPOS_RELATORIO.saidas,
    periodo: `Período: ${fmtData(p.de)} a ${fmtData(p.ate)}${await nomeCategoria(p.categoria)}`,
    colunas: [
      { chave: "data", titulo: "Data", tipo: "data", largura: 11 },
      { chave: "codigo", titulo: "Código", largura: 10 },
      { chave: "produto", titulo: "Produto", largura: 30 },
      { chave: "lote", titulo: "Lote", largura: 14 },
      { chave: "gf", titulo: "GF", largura: 12 },
      { chave: "quantidade", titulo: "Quantidade", tipo: "numero", largura: 12 },
      { chave: "unidade", titulo: "Un.", largura: 6 },
      { chave: "refeicao", titulo: "Refeição", largura: 14 },
      { chave: "destino", titulo: "Destino", largura: 20 },
      { chave: "responsavel", titulo: "Responsável pela retirada", largura: 24 },
      { chave: "usuario", titulo: "Registrado por", largura: 24 },
    ],
    secoes: [
      {
        linhas: saidas.map((s) => ({
          data: s.data_saida,
          codigo: s.produtos?.codigo ?? "",
          produto: s.produtos?.nome ?? "",
          lote: s.entradas?.lote ?? "",
          gf: s.entradas?.numero_gf ?? "",
          quantidade: Number(s.quantidade),
          unidade: un(s.unidade),
          refeicao: REFEICOES[s.tipo_refeicao] ?? s.tipo_refeicao,
          destino: s.destino + (s.observacoes ? ` (${s.observacoes})` : ""),
          responsavel: s.responsavel,
          usuario: s.usuario,
        })),
      },
    ],
    totais: [
      `Total retirado: ${totalPorUnidade(saidas.map((s) => ({ q: Number(s.quantidade), u: s.unidade })))}`,
      `${saidas.length} retirada(s)`,
    ],
    vazio: saidas.length === 0,
  };
}

type EntradaRow = {
  id: string;
  data_recebimento: string;
  quantidade: number;
  saldo: number;
  unidade: string;
  lote: string;
  data_fabricacao: string | null;
  data_validade: string;
  numero_gf: string;
  responsavel: string;
  produto_id: string;
  produtos: Prod | null;
};

async function entradasPorGf(p: Parametros): Promise<Relatorio> {
  const ids = await produtosDaCategoria(p.categoria);
  let entradas = await buscarTodos<EntradaRow>(() =>
    db()
      .from("entradas")
      .select(
        "id, data_recebimento, quantidade, saldo, unidade, lote, data_fabricacao, data_validade, numero_gf, responsavel, produto_id, produtos(codigo, nome)",
      )
      .gte("data_recebimento", p.de)
      .lte("data_recebimento", p.ate)
      .order("data_recebimento")
      .order("numero_gf")
      .order("criado_em"),
  );
  if (ids) entradas = entradas.filter((e) => ids.has(e.produto_id));

  const grupos = new Map<string, EntradaRow[]>();
  for (const e of entradas) {
    const k = `${e.numero_gf}|${e.data_recebimento}`;
    grupos.set(k, [...(grupos.get(k) ?? []), e]);
  }
  const secoes: Secao[] = [...grupos.values()].map((g) => ({
    titulo: `GF ${g[0].numero_gf} · recebida em ${fmtData(g[0].data_recebimento)} · ${g[0].responsavel}`,
    linhas: g.map((e) => ({
      codigo: e.produtos?.codigo ?? "",
      produto: e.produtos?.nome ?? "",
      lote: e.lote,
      fabricacao: e.data_fabricacao,
      validade: e.data_validade,
      quantidade: Number(e.quantidade),
      unidade: un(e.unidade),
      saldo: Number(e.saldo),
    })),
    subtotal: `Subtotal da GF: ${totalPorUnidade(g.map((e) => ({ q: Number(e.quantidade), u: e.unidade })))} · ${g.length} item(ns)`,
  }));

  return {
    tipo: "entradas",
    titulo: TIPOS_RELATORIO.entradas,
    periodo: `Período: ${fmtData(p.de)} a ${fmtData(p.ate)}${await nomeCategoria(p.categoria)}`,
    colunas: [
      { chave: "codigo", titulo: "Código", largura: 10 },
      { chave: "produto", titulo: "Produto", largura: 32 },
      { chave: "lote", titulo: "Lote", largura: 14 },
      { chave: "fabricacao", titulo: "Fabricação", tipo: "data", largura: 11 },
      { chave: "validade", titulo: "Validade", tipo: "data", largura: 11 },
      { chave: "quantidade", titulo: "Recebido", tipo: "numero", largura: 12 },
      { chave: "unidade", titulo: "Un.", largura: 6 },
      { chave: "saldo", titulo: "Saldo atual", tipo: "numero", largura: 12 },
    ],
    secoes,
    totais: [
      `Total recebido: ${totalPorUnidade(entradas.map((e) => ({ q: Number(e.quantidade), u: e.unidade })))}`,
      `${grupos.size} GF(s) · ${entradas.length} item(ns)`,
    ],
    vazio: entradas.length === 0,
  };
}

async function posicao(p: Parametros): Promise<Relatorio> {
  const ids = await produtosDaCategoria(p.categoria);
  const [entradas, saidas] = await Promise.all([
    buscarTodos<EntradaRow>(() =>
      db()
        .from("entradas")
        .select(
          "id, data_recebimento, quantidade, saldo, unidade, lote, data_fabricacao, data_validade, numero_gf, responsavel, produto_id, produtos(codigo, nome, categorias(nome))",
        )
        .lte("data_recebimento", p.data)
        .order("data_recebimento"),
    ),
    buscarTodos<{ entrada_id: string; quantidade: number }>(() =>
      db().from("saidas").select("entrada_id, quantidade").lte("data_saida", p.data).order("data_saida"),
    ),
  ]);
  const retirado = new Map<string, number>();
  for (const s of saidas) retirado.set(s.entrada_id, (retirado.get(s.entrada_id) ?? 0) + Number(s.quantidade));

  const lotes = entradas
    .filter((e) => !ids || ids.has(e.produto_id))
    .map((e) => ({ ...e, saldoNaData: r3(Number(e.quantidade) - (retirado.get(e.id) ?? 0)) }))
    .filter((e) => e.saldoNaData > 0);

  const cat = (e: EntradaRow) => e.produtos?.categorias?.nome ?? "";
  let colunas: Coluna[];
  let linhas: Linha[];
  if (p.detalhe === "lote") {
    colunas = [
      { chave: "codigo", titulo: "Código", largura: 10 },
      { chave: "produto", titulo: "Produto", largura: 30 },
      { chave: "categoria", titulo: "Categoria", largura: 20 },
      { chave: "lote", titulo: "Lote", largura: 14 },
      { chave: "gf", titulo: "GF", largura: 12 },
      { chave: "recebimento", titulo: "Recebimento", tipo: "data", largura: 12 },
      { chave: "validade", titulo: "Validade", tipo: "data", largura: 11 },
      { chave: "saldo", titulo: "Saldo", tipo: "numero", largura: 12 },
      { chave: "unidade", titulo: "Un.", largura: 6 },
    ];
    linhas = lotes
      .sort((a, b) => cat(a).localeCompare(cat(b)) || (a.produtos?.nome ?? "").localeCompare(b.produtos?.nome ?? "") || a.data_validade.localeCompare(b.data_validade))
      .map((e) => ({
        codigo: e.produtos?.codigo ?? "",
        produto: e.produtos?.nome ?? "",
        categoria: cat(e),
        lote: e.lote,
        gf: e.numero_gf,
        recebimento: e.data_recebimento,
        validade: e.data_validade,
        saldo: e.saldoNaData,
        unidade: un(e.unidade),
      }));
  } else {
    const porProduto = new Map<string, Linha & { _v: string }>();
    for (const e of lotes) {
      const k = `${e.produto_id}|${e.unidade}`;
      const l = porProduto.get(k);
      if (!l) {
        porProduto.set(k, {
          codigo: e.produtos?.codigo ?? "",
          produto: e.produtos?.nome ?? "",
          categoria: cat(e),
          saldo: e.saldoNaData,
          unidade: un(e.unidade),
          lotes: 1,
          validade: e.data_validade,
          _v: e.data_validade,
        });
      } else {
        l.saldo = r3(Number(l.saldo) + e.saldoNaData);
        l.lotes = Number(l.lotes) + 1;
        if (e.data_validade < l._v) l.validade = l._v = e.data_validade;
      }
    }
    colunas = [
      { chave: "codigo", titulo: "Código", largura: 10 },
      { chave: "produto", titulo: "Produto", largura: 32 },
      { chave: "categoria", titulo: "Categoria", largura: 22 },
      { chave: "saldo", titulo: "Saldo", tipo: "numero", largura: 12 },
      { chave: "unidade", titulo: "Un.", largura: 6 },
      { chave: "lotes", titulo: "Lotes", tipo: "numero", largura: 8 },
      { chave: "validade", titulo: "Validade mais próxima", tipo: "data", largura: 20 },
    ];
    linhas = [...porProduto.values()]
      .sort((a, b) => String(a.categoria).localeCompare(String(b.categoria)) || String(a.produto).localeCompare(String(b.produto)))
      .map(({ _v, ...l }) => l);
  }

  return {
    tipo: "posicao",
    titulo: TIPOS_RELATORIO.posicao,
    periodo: `Posição ao fim do dia ${fmtData(p.data)} · ${p.detalhe === "lote" ? "por lote" : "por produto"}${await nomeCategoria(p.categoria)}`,
    colunas,
    secoes: [{ linhas }],
    totais: [
      `Total em estoque: ${totalPorUnidade(lotes.map((e) => ({ q: e.saldoNaData, u: e.unidade })))}`,
      `${lotes.length} lote(s) com saldo`,
      "Lançamentos excluídos pelo ADM não entram nesta posição.",
    ],
    vazio: linhas.length === 0,
  };
}

export async function gerarRelatorio(p: Parametros): Promise<Relatorio> {
  switch (p.tipo) {
    case "consumo":
      return consumo(p);
    case "saidas":
      return saidasDetalhadas(p);
    case "entradas":
      return entradasPorGf(p);
    case "posicao":
      return posicao(p);
  }
}

/** Nome do arquivo para download. */
export function nomeArquivo(p: Parametros): string {
  const base = { consumo: "consumo", saidas: "saidas", entradas: "entradas-gf", posicao: "posicao-estoque" }[p.tipo];
  const periodo = p.tipo === "posicao" ? p.data : `${p.de}_a_${p.ate}`;
  return `siscof-${base}-${periodo}.xlsx`;
}
