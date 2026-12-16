"use client";

import { AvisoVazio } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";

import type { MovimentoNaLista, TipoMovimentoEstoque } from "./tipos";

/** O que cada movimento quer dizer, na língua da equipe. */
export const NOME_DO_TIPO: Record<TipoMovimentoEstoque, string> = {
  REPOSICAO: "Chegou mercadoria",
  VENDA: "Consumo lançado",
  PERDA: "Perda",
  AJUSTE: "Ajuste da contagem",
};

/** Um movimento do extrato geral: o mesmo, mais de que produto ele é. */
export type MovimentoDoExtratoGeral = MovimentoNaLista & {
  produtoId: string;
  produtoNome: string;
};

/** "12/12 14:30", no relógio de São Paulo. */
function quando(criadoEm: string): string {
  return new Date(criadoEm).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * UMA LINHA DO EXTRATO, igual nos dois extratos.
 *
 * "produto" só aparece no extrato GERAL: no extrato de um produto só, repetir
 * o nome em cada linha seria ruído, e no geral ele é a informação principal —
 * sem ele a lista vira uma coluna de números sem dono.
 *
 * O SINAL JÁ VEM DO SERVIDOR, dentro da quantidade. A tela só o escreve: o
 * negativo é saída, e quem decide de que lado somar é o tipo do movimento,
 * conferido no banco.
 */
export function LinhaDoMovimento({
  movimento,
  produto,
}: {
  movimento: MovimentoNaLista;
  produto?: string;
}) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3">
      <span className="text-base text-text-primary">
        <span
          className={cn(
            "font-semibold tabular-nums",
            movimento.quantidade < 0 ? "text-destructive" : "text-text-primary",
          )}
        >
          {movimento.quantidade > 0
            ? `+${movimento.quantidade}`
            : movimento.quantidade}
        </span>{" "}
        {produto ? (
          <>
            <span className="font-semibold">{produto}</span> ·{" "}
          </>
        ) : null}
        {NOME_DO_TIPO[movimento.tipo]}
        {movimento.motivo ? ` · ${movimento.motivo}` : ""}
      </span>

      <span className="text-sm text-text-secondary">
        {quando(movimento.criadoEm)}
        {movimento.lancadoPor ? ` · ${movimento.lancadoPor}` : ""}
      </span>
    </li>
  );
}

/** A lista de movimentos de UM produto. */
export function ExtratoDoProduto({
  movimentos,
}: {
  movimentos: MovimentoNaLista[];
}) {
  if (movimentos.length === 0) {
    return (
      <AvisoVazio>
        Nenhum movimento neste produto ainda. O estoque começa em zero e sobe
        com a primeira reposição.
      </AvisoVazio>
    );
  }

  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {movimentos.map((movimento) => (
        <LinhaDoMovimento key={movimento.id} movimento={movimento} />
      ))}
    </ul>
  );
}

/** A lista de movimentos de TODOS os produtos, com o nome de cada um. */
export function ExtratoDeTodos({
  movimentos,
}: {
  movimentos: MovimentoDoExtratoGeral[];
}) {
  if (movimentos.length === 0) {
    return (
      <AvisoVazio>
        Nenhum movimento no empório ainda. A primeira reposição abre a lista.
      </AvisoVazio>
    );
  }

  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {movimentos.map((movimento) => (
        <LinhaDoMovimento
          key={movimento.id}
          movimento={movimento}
          produto={movimento.produtoNome}
        />
      ))}
    </ul>
  );
}
