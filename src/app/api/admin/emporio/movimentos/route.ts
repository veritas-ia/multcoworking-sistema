import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { respostaErro } from "@/lib/api";
import { extratoGeral } from "@/lib/emporio";

import { operadorDaRequisicao } from "../../operador";

export const dynamic = "force-dynamic";

/** O teto do que a tela pode pedir de uma vez. */
const LIMITE_MAXIMO = 300;
const LIMITE_PADRAO = 100;

/**
 * GET /api/admin/emporio/movimentos — o extrato GERAL, de todos os produtos.
 *
 * O extrato de um produto responde "por que o estoque dele esta em 3?"; este
 * responde "o que mexeu no emporio ontem?". Sem ele, conferir o dia inteiro
 * exigiria abrir produto por produto.
 *
 * O LIMITE TEM TETO: sem ele, "?limite=999999" faria o servidor montar uma
 * lista gigante a pedido de qualquer um que ja esteja logado. Valor torto cai
 * no padrao em vez de dar erro — a tela nao manda nada disso, e um 400 aqui so
 * atrapalharia sem proteger ninguem.
 */
export async function GET(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const pedido = Number(requisicao.nextUrl.searchParams.get("limite"));
  const limite =
    Number.isInteger(pedido) && pedido > 0
      ? Math.min(pedido, LIMITE_MAXIMO)
      : LIMITE_PADRAO;

  return NextResponse.json({ movimentos: await extratoGeral(limite) });
}
