import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { AREA_DA_ACAO, listarAcoes, TipoDeAcao } from "@/lib/acoes";
import { respostaErro } from "@/lib/api";

import { adminDaRequisicao } from "../operador";

export const dynamic = "force-dynamic";

/** O tipo pedido na barra de endereço, se for um tipo que existe. */
function tipoPedido(valor: string | null): TipoDeAcao | undefined {
  /*
   * A CONFERÊNCIA SAI DO MAPA DE ÁREAS, e não de uma lista escrita aqui: o
   * tipo de ação que nascer amanhã já fica filtrável, sem ninguém lembrar de
   * acrescentá-lo nesta linha.
   */
  return valor && valor in AREA_DA_ACAO ? (valor as TipoDeAcao) : undefined;
}

/**
 * GET /api/admin/acoes — o historico de acoes da equipe.
 *
 * SO LEITURA. Nao existe POST, PATCH nem DELETE aqui de proposito: um
 * registro de evidencia que pode ser criado a mao, editado ou apagado nao e
 * evidencia. As acoes nascem dentro da propria operacao que elas registram.
 *
 * QUEM NAO VE O FINANCEIRO RECEBE MENOS LINHAS, e nao um 403 (01/12/2026): a
 * tela e das duas metades da equipe — excluir reserva e mudar status a mao e
 * trabalho de recepcao. Recusar a rota inteira tiraria dela a prova do
 * proprio trabalho; o que sai da lista sao so as acoes do caixa, que levam
 * valor, categoria e fornecedor no resumo.
 */
export async function GET(requisicao: NextRequest): Promise<NextResponse> {
  const eu = await adminDaRequisicao(requisicao);

  if (!eu) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  return NextResponse.json({
    acoes: await listarAcoes({
      acessoFinanceiro: eu.acessoFinanceiro,
      tipo: tipoPedido(requisicao.nextUrl.searchParams.get("tipo")),
    }),
  });
}
