"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, X } from "lucide-react";
import { excluirMovimento } from "@/actions/movimentos";
import type { Resultado } from "@/actions/types";
import { Alerta } from "./ui";

/**
 * Botão de exclusão (só é renderizado para o ADM). Abre uma janela com o resumo
 * do registro e pede o motivo, que fica gravado no registro de exclusões.
 */
export default function BotaoExcluir({
  tipo,
  id,
  resumo,
  bloqueio,
}: {
  tipo: "entrada" | "saida";
  id: string;
  resumo: string;
  /** Se informado, o botão fica desabilitado e mostra este texto ao passar o mouse. */
  bloqueio?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [resultado, setResultado] = useState<Resultado>(null);
  const [pendente, iniciar] = useTransition();
  const router = useRouter();
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!aberto) return;
    campo.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !pendente && setAberto(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto, pendente]);

  function confirmar() {
    setResultado(null);
    iniciar(async () => {
      const r = await excluirMovimento(tipo, id, motivo);
      setResultado(r);
      if (r?.ok) {
        setTimeout(() => {
          setAberto(false);
          router.refresh();
        }, 900);
      }
    });
  }

  const titulo = tipo === "saida" ? "Excluir saída" : "Excluir entrada";

  return (
    <>
      <button
        type="button"
        className="btn-secondary btn-sm text-red-600 hover:bg-red-50"
        title={bloqueio ?? titulo}
        aria-label={titulo}
        disabled={!!bloqueio}
        onClick={() => {
          setMotivo("");
          setResultado(null);
          setAberto(true);
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>

      {aberto && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby={`t-${id}`}>
          <div className="card w-full max-w-md p-5 text-left">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 id={`t-${id}`} className="text-lg font-semibold text-marinho-900">
                {titulo}
              </h2>
              <button type="button" onClick={() => !pendente && setAberto(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Fechar">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{resumo}</p>
            <p className="mt-3 text-sm text-slate-600">
              {tipo === "saida"
                ? "A quantidade volta para o saldo do lote."
                : "O lote sai do estoque. Só é possível se ele ainda não teve nenhuma saída."}{" "}
              A exclusão fica registrada com o motivo, seu nome e a data.
            </p>
            <label htmlFor={`m-${id}`} className="label label-req mt-4">
              Motivo da exclusão
            </label>
            <textarea
              id={`m-${id}`}
              ref={campo}
              rows={2}
              maxLength={300}
              className="input"
              placeholder="Ex.: lançada em duplicidade, quantidade digitada errada..."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            {resultado && (
              <div className="mt-3">
                <Alerta tom={resultado.ok ? "verde" : "vermelho"}>{resultado.msg}</Alerta>
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setAberto(false)} disabled={pendente}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={confirmar}
                disabled={pendente || motivo.trim().length < 5 || !!resultado?.ok}
              >
                <Trash2 className="h-4 w-4" />
                {pendente ? "Excluindo..." : "Excluir definitivamente"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
