"use client";

import { useEffect, useState } from "react";

import { Secao } from "@/components/admin/configuracoes/pecas";
import { AvisoDeErro, AvisoVazio, Carregando } from "@/components/ui/avisos";
import { Botao } from "@/components/ui/botao";
import { Campo } from "@/components/ui/campo";
import { ErroDaApi } from "@/components/reserva/api";

import {
  buscarExtrato,
  buscarExtratoGeral,
  buscarProdutos,
  lancarMovimento,
} from "./api";
import { CorrigirLinha } from "./corrigir-lancamento";
import {
  ExtratoDeTodos,
  ExtratoDoProduto,
  type MovimentoDoExtratoGeral,
} from "./extrato";
import { Escolha, Estoque, FotoDoProduto } from "./pecas";
import type { MovimentoNaLista, ProdutoDoEmporio } from "./tipos";

/** Só estes três entram à mão: VENDA nasce do lançamento do consumo. */
const LANCAVEIS = [
  { valor: "REPOSICAO", rotulo: "Chegou mercadoria" },
  { valor: "PERDA", rotulo: "Perda (venceu, quebrou)" },
] as const;

type TipoLancavel = (typeof LANCAVEIS)[number]["valor"];

/** Busca o extrato geral de novo a cada mudança de "versao". */
function useExtratoGeral(versao: number) {
  const [movimentos, setMovimentos] = useState<MovimentoDoExtratoGeral[]>([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let vivo = true;

    buscarExtratoGeral()
      .then((resposta) => {
        if (!vivo) return;
        setMovimentos(resposta.movimentos);
        setCarregando(false);
      })
      .catch(() => {
        if (!vivo) return;
        setCarregando(false);
      });

    return () => {
      vivo = false;
    };
  }, [versao]);

  return { movimentos, carregando };
}

/**
 * O EXTRATO GERAL, fixo na tela — pedido do dono.
 *
 * O extrato de um produto só responde *"por que o estoque DELE está em 3?"*. Ele
 * não responde *"o que mexeu no empório ontem?"*, e para isso a equipe teria de
 * abrir produto por produto: trinta cliques para uma pergunta só.
 *
 * "versao" é o que faz a lista se atualizar quando um movimento é lançado logo
 * acima. Sem isso, a reposição que a pessoa acabou de registrar não apareceria
 * aqui, e a tela pareceria ter engolido o lançamento.
 *
 * A FALHA É SILENCIOSA de propósito: esta lista é conferência, não ação. Um erro
 * vermelho aqui competiria com o aviso do formulário, que é o que importa.
 */
function ExtratoGeralDoEmporio({
  versao,
  hoje,
  produtos,
  aoCorrigir,
}: {
  versao: number;
  hoje: string;
  produtos: ProdutoDoEmporio[];
  aoCorrigir: (recado: string) => void;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const { movimentos, carregando } = useExtratoGeral(versao);

  return (
    <Secao
      titulo="Tudo que mexeu no estoque"
      descricao="Todos os produtos juntos, do movimento mais recente para o mais antigo. É a conferência do dia inteiro, sem precisar abrir produto por produto."
    >
      {carregando ? (
        <Carregando texto="Carregando os movimentos…" />
      ) : (
        <ExtratoDeTodos
          movimentos={movimentos}
          editando={editando}
          aoEditar={setEditando}
          formulario={(movimento) => (
            <CorrigirLinha
              movimento={movimento}
              hoje={hoje}
              produtos={produtos}
              aoFechar={() => setEditando(null)}
              aoTerminar={(recado) => {
                setEditando(null);
                aoCorrigir(recado);
              }}
            />
          )}
        />
      )}
    </Secao>
  );
}

/**
 * O EXTRATO DO ESTOQUE.
 *
 * POR QUE ESTA TELA EXISTE: o estoque é a SOMA DOS MOVIMENTOS, nunca um número
 * solto que alguém edita. É isto que responde *"por que o estoque está em 3?"*
 * — um número editável não responde nada, e quando ele está errado ninguém
 * consegue descobrir onde foi.
 *
 * VENDA NÃO ENTRA POR AQUI, de propósito: ela nasce do lançamento do consumo,
 * que grava de quem foi, quando e por quanto. Deixar vender por esta tela
 * criaria saída de estoque sem dono, e o empório pararia de bater com o que foi
 * cobrado.
 */
export function AbaDeMovimentos({ hoje }: { hoje: string }) {
  const [produtos, setProdutos] = useState<ProdutoDoEmporio[]>([]);
  const [produtoId, setProdutoId] = useState("");
  const [movimentos, setMovimentos] = useState<MovimentoNaLista[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [carregandoExtrato, setCarregandoExtrato] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Sobe a cada movimento lançado, para o extrato geral se recarregar junto.
  const [versao, setVersao] = useState(0);

  // --- o lançamento ---
  const [tipo, setTipo] = useState<TipoLancavel>("REPOSICAO");
  const [quantidade, setQuantidade] = useState("");
  const [motivo, setMotivo] = useState("");

  useEffect(() => {
    buscarProdutos()
      .then((resposta) => {
        setProdutos(resposta.produtos);
        setProdutoId(resposta.produtos[0]?.id ?? "");
        setCarregando(false);
      })
      .catch((falha: unknown) => {
        setErro(
          falha instanceof ErroDaApi
            ? falha.message
            : "Não conseguimos abrir os movimentos.",
        );
        setCarregando(false);
      });
  }, []);

  useEffect(() => {
    if (!produtoId) {
      setMovimentos([]);
      return;
    }

    let vivo = true;
    setCarregandoExtrato(true);

    buscarExtrato(produtoId)
      .then((resposta) => {
        if (!vivo) return;
        setMovimentos(resposta.movimentos);
        setCarregandoExtrato(false);
      })
      .catch(() => {
        if (!vivo) return;
        setMovimentos([]);
        setCarregandoExtrato(false);
      });

    return () => {
      vivo = false;
    };
  }, [produtoId]);

  const escolhido = produtos.find((produto) => produto.id === produtoId) ?? null;

  const numero = Number(quantidade);
  const quantidadeInvalida =
    quantidade.trim() === "" || !Number.isInteger(numero) || numero <= 0;

  /**
   * O estoque e o extrato vêm do servidor de novo, em vez de serem
   * recalculados aqui. Dois lugares fazendo a mesma conta é como começam dois
   * números que discordam na mesma tela.
   */
  async function recarregar(): Promise<void> {
    setVersao((anterior) => anterior + 1);

    const [doCatalogo, doExtrato] = await Promise.all([
      buscarProdutos(),
      buscarExtrato(produtoId),
    ]);

    setProdutos(doCatalogo.produtos);
    setMovimentos(doExtrato.movimentos);
  }

  async function lancar(): Promise<void> {
    if (!produtoId) return;

    setOcupado(true);
    setErro(null);
    setRecado(null);

    try {
      await lancarMovimento(produtoId, {
        tipo,
        // A QUANTIDADE VAI SEMPRE POSITIVA: quem decide o sinal é o servidor,
        // a partir do tipo. Mandar o sinal daqui convidaria ao erro de uma
        // reposição negativa, que somaria para o lado errado — e o número
        // continuaria parecendo certo.
        quantidade: numero,
        motivo: motivo.trim() || null,
      });

      await recarregar();
      setQuantidade("");
      setMotivo("");
      setRecado(
        tipo === "REPOSICAO"
          ? `Entraram ${numero} de ${escolhido?.nome}.`
          : `Baixa de ${numero} de ${escolhido?.nome} por perda.`,
      );
    } catch (falha: unknown) {
      setErro(
        falha instanceof ErroDaApi
          ? falha.message
          : "Não conseguimos lançar o movimento.",
      );
    } finally {
      setOcupado(false);
    }
  }

  if (carregando) {
    return <Carregando texto="Abrindo os movimentos…" />;
  }

  if (produtos.length === 0) {
    return <AvisoVazio>Nenhum produto cadastrado ainda.</AvisoVazio>;
  }

  return (
    <div className="flex flex-col gap-4">
      {erro ? <AvisoDeErro mensagem={erro} /> : null}

      {recado ? (
        <p
          aria-live="polite"
          className="rounded-lg border border-border bg-bg-secondary px-4 py-3 text-sm text-text-primary"
        >
          {recado}
        </p>
      ) : null}

      <Secao
        titulo="Registrar entrada ou perda"
        descricao="A reposição precisa ser registrada: sem ela, a contagem do dia seguinte acusaria uma falta que não existe."
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Escolha
              etiqueta="Produto"
              valor={produtoId}
              aoMudar={setProdutoId}
              opcoes={produtos.map((produto) => ({
                valor: produto.id,
                rotulo: produto.ativo
                  ? produto.nome
                  : `${produto.nome} (desligado)`,
              }))}
            />

            <Escolha
              etiqueta="O que aconteceu"
              valor={tipo}
              aoMudar={setTipo}
              opcoes={LANCAVEIS}
              dica="Consumo de cliente não entra aqui — use “Lançar consumo”, que grava de quem foi."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Campo
              etiqueta="Quantidade"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={quantidade}
              onChange={(evento) => setQuantidade(evento.target.value)}
              dica="Sempre positiva: o sistema sabe de que lado somar."
            />

            <Campo
              etiqueta={tipo === "PERDA" ? "Motivo" : "Motivo (opcional)"}
              value={motivo}
              maxLength={160}
              onChange={(evento) => setMotivo(evento.target.value)}
              placeholder={
                tipo === "PERDA" ? "Venceu, caiu, quebrou…" : "Nota, fornecedor…"
              }
            />
          </div>

          {escolhido ? (
            <p className="text-sm text-text-secondary">
              Estoque de {escolhido.nome} agora:{" "}
              <Estoque quantidade={escolhido.estoque} />
            </p>
          ) : null}

          <div className="flex justify-end">
            <Botao
              largura="conteudo"
              onClick={lancar}
              disabled={ocupado || quantidadeInvalida}
            >
              {ocupado ? "Lançando…" : "Lançar movimento"}
            </Botao>
          </div>
        </div>
      </Secao>

      <ExtratoGeralDoEmporio
        versao={versao}
        hoje={hoje}
        produtos={produtos}
        aoCorrigir={(dito) => {
          setErro(null);
          setRecado(dito);
          recarregar().catch(() =>
            setErro("A mudança foi salva, mas a tela não atualizou. Recarregue a página."),
          );
        }}
      />

      <Secao
        titulo="Extrato do produto"
        descricao="Toda entrada e toda saída, da mais recente para a mais antiga. É daqui que sai a resposta de por que o estoque está no número que está."
      >
        {escolhido ? (
          <div className="mb-4 flex items-center gap-3">
            <FotoDoProduto
              nome={escolhido.nome}
              foto={escolhido.foto}
              tamanho="pequena"
            />

            <div>
              <p className="text-base font-semibold text-text-primary">
                {escolhido.nome}
              </p>
              <p className="text-sm text-text-secondary">
                estoque <Estoque quantidade={escolhido.estoque} />
              </p>
            </div>
          </div>
        ) : null}

        {carregandoExtrato ? (
          <Carregando texto="Carregando o extrato…" />
        ) : (
          <ExtratoDoProduto movimentos={movimentos} />
        )}
      </Secao>
    </div>
  );
}
