import ExcelJS from "exceljs";
import { getSessao } from "@/lib/auth";
import { fmtDataHora } from "@/lib/format";
import { gerarRelatorio, lerParametros, nomeArquivo, type Relatorio } from "@/lib/relatorios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AMARELO = "FFF2E86D";
const CINZA = "FFF1F5F9";

function paraData(iso: unknown): Date | null {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

async function montarPlanilha(r: Relatorio, usuario: string): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SISCOF";
  wb.created = new Date();
  const ws = wb.addWorksheet(r.titulo.slice(0, 31), {
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    views: [{ state: "frozen", ySplit: 5 }],
  });
  const n = r.colunas.length;

  ws.mergeCells(1, 1, 1, n);
  ws.getCell(1, 1).value = `SISCOF – ${r.titulo}`;
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.mergeCells(2, 1, 2, n);
  ws.getCell(2, 1).value = r.periodo;
  ws.mergeCells(3, 1, 3, n);
  ws.getCell(3, 1).value = `Gerado em ${fmtDataHora(new Date().toISOString())} por ${usuario}`;
  ws.getCell(3, 1).font = { italic: true, color: { argb: "FF64748B" } };

  // Cabeçalho da tabela (linha 5)
  const cab = ws.getRow(5);
  r.colunas.forEach((c, i) => {
    const cel = cab.getCell(i + 1);
    cel.value = c.titulo;
    cel.font = { bold: true };
    cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AMARELO } };
    cel.border = { bottom: { style: "thin" } };
    cel.alignment = { horizontal: c.tipo === "numero" ? "right" : "left", vertical: "middle" };
    ws.getColumn(i + 1).width = c.largura ?? 14;
  });
  cab.height = 20;

  let linha = 6;
  for (const s of r.secoes) {
    if (s.titulo) {
      ws.mergeCells(linha, 1, linha, n);
      const c = ws.getCell(linha, 1);
      c.value = s.titulo;
      c.font = { bold: true };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CINZA } };
      linha++;
    }
    for (const l of s.linhas) {
      const row = ws.getRow(linha);
      r.colunas.forEach((c, i) => {
        const cel = row.getCell(i + 1);
        const v = l[c.chave];
        if (c.tipo === "data") {
          const d = paraData(v);
          cel.value = d;
          if (d) cel.numFmt = "dd/mm/yyyy";
        } else if (c.tipo === "numero") {
          cel.value = v === null || v === "" ? null : Number(v);
          cel.numFmt = c.chave === "retiradas" || c.chave === "lotes" ? "0" : "#,##0.###";
        } else {
          cel.value = v === null ? "" : String(v);
        }
      });
      linha++;
    }
    if (s.subtotal) {
      ws.mergeCells(linha, 1, linha, n);
      const c = ws.getCell(linha, 1);
      c.value = s.subtotal;
      c.font = { bold: true, italic: true };
      c.alignment = { horizontal: "right" };
      linha++;
    }
  }

  if (!r.secoes.some((s) => s.titulo || s.subtotal) && linha > 6) {
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: linha - 1, column: n } };
  }

  linha++;
  for (const t of r.totais) {
    ws.mergeCells(linha, 1, linha, n);
    ws.getCell(linha, 1).value = t;
    ws.getCell(linha, 1).font = { bold: true };
    linha++;
  }
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function GET(req: Request) {
  const sessao = await getSessao();
  if (!sessao) return new Response("Sessão expirada. Entre novamente no SISCOF.", { status: 401 });

  const sp = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string>;
  const p = lerParametros(sp);
  try {
    const r = await gerarRelatorio(p);
    const buf = await montarPlanilha(r, `${sessao.nome} (${sessao.login})`);
    return new Response(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${nomeArquivo(p)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[relatorio xlsx]", e);
    return new Response(`Não foi possível gerar a planilha: ${(e as Error).message}`, { status: 500 });
  }
}
