import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { z } from "zod";

import { lerCorpo, respostaErro } from "@/lib/api";
import {
  MAXIMO_DE_CARACTERES,
  lerChavePix,
  lerLinkDeAvaliacao,
  listarTemplates,
  salvarChavePix,
  salvarLinkDeAvaliacao,
} from "@/lib/templates-admin";

import { operadorDaRequisicao } from "../operador";

export const dynamic = "force-dynamic";

/** GET /api/admin/templates — os modelos, com previa e variaveis. */
export async function GET(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  return NextResponse.json({
    templates: await listarTemplates(),
    maximoDeCaracteres: MAXIMO_DE_CARACTERES,
    linkAvaliacao: await lerLinkDeAvaliacao(),
    chavePix: await lerChavePix(),
  });
}

/**
 * Os dois campos sao OPCIONAIS, e a tela manda um de cada vez.
 *
 * Nao e preguica: sao duas secoes separadas, com botao de salvar cada uma.
 * Exigindo os dois, salvar a chave Pix mandaria junto o link que estava na
 * tela — e quem tivesse a tela aberta de antes regravaria um link velho por
 * cima do novo sem ter tocado nele.
 */
const CorpoDosTextos = z.object({
  link: z.string().optional(),
  chavePix: z.string().optional(),
});

/**
 * PATCH /api/admin/templates — grava o link de avaliacao do Google e a chave
 * Pix.
 *
 * Ficam nesta rota, e nao nos parametros, porque e onde quem edita a mensagem
 * que usa cada um vai procurar por ele.
 */
export async function PATCH(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const corpo = CorpoDosTextos.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  if (corpo.data.link !== undefined) {
    const resultado = await salvarLinkDeAvaliacao(corpo.data.link);

    if (!resultado.ok) {
      return respostaErro(422, resultado.falha.motivo, resultado.falha.codigo);
    }
  }

  if (corpo.data.chavePix !== undefined) {
    const resultado = await salvarChavePix(corpo.data.chavePix);

    if (!resultado.ok) {
      return respostaErro(422, resultado.falha.motivo, resultado.falha.codigo);
    }
  }

  // Devolve os dois do BANCO, e nao o que veio no pedido: quem salvou a chave
  // Pix precisa receber o link que esta valendo, senao a tela o apagaria da
  // memoria dela e mostraria um campo vazio.
  return NextResponse.json({
    linkAvaliacao: await lerLinkDeAvaliacao(),
    chavePix: await lerChavePix(),
  });
}
