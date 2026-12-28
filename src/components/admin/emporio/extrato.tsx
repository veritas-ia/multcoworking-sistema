"use client";

import type { ReactNode } from "react";

import { AvisoVazio } from "@/components/ui/avisos";
import { Botao } from "@/components/ui/botao";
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
  aoEditar,
  children,
}: {
  movimento: MovimentoNaLista;
  produto?: string;
  /** Ausente quando a linha nao se corrige por aqui. */
  aoEditar?: () => void;
  /** O formulario de correcao, aberto embaixo da propria linha. */
  children?: ReactNode;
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
        {movimento.consumidoEm
          ? ` · consumido em ${quando(movimento.consumidoEm)}`
          : ""}
      </span>

      <LancadoEm movimento={movimento} aoEditar={aoEditar} />

      {children ? <div className="w-full">{children}</div> : null}
    </li>
  );
}

/** O botão de editar e quando a linha foi lançada. */
function LancadoEm({
  movimento,
  aoEditar,
}: {
  movimento: MovimentoNaLista;
  aoEditar?: () => void;
}) {
  return (
    <span className="flex items-center gap-3 text-sm text-text-secondary">
      {aoEditar ? (
        <Botao largura="conteudo" aparencia="texto" onClick={aoEditar}>
          Editar
        </Botao>
      ) : null}
      <span>
        lançado em {quando(movimento.criadoEm)}
        {movimento.lancadoPor ? ` · ${movimento.lancadoPor}` : ""}
      </span>
    </span>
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

/**
 * Quais linhas se corrigem.
 *
 * AJUSTE nao: ele nasceu da contagem, e se conserta contando de novo. VENDA
 * sem consumo ligado tambem nao: e lancamento antigo que nao da para dizer de
 * qual consumo veio.
 */
function daParaCorrigir(movimento: MovimentoNaLista): boolean {
  return movimento.tipo === "VENDA"
    ? movimento.consumoId !== null
    : movimento.tipo !== "AJUSTE";
}

/** A lista de movimentos de TODOS os produtos, com o nome de cada um. */
export function ExtratoDeTodos({
  movimentos,
  editando,
  aoEditar,
  formulario,
}: {
  movimentos: MovimentoDoExtratoGeral[];
  /** O id da linha aberta para correcao. */
  editando: string | null;
  aoEditar: (id: string) => void;
  formulario: (movimento: MovimentoDoExtratoGeral) => ReactNode;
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
          aoEditar={
            daParaCorrigir(movimento) && editando !== movimento.id
              ? () => aoEditar(movimento.id)
              : undefined
          }
        >
          {editando === movimento.id ? formulario(movimento) : null}
        </LinhaDoMovimento>
      ))}
    </ul>
  );
}
