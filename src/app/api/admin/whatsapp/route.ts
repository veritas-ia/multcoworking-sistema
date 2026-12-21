import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { respostaErro } from "@/lib/api";
import { avisoDoWhatsapp } from "@/lib/aviso-do-whatsapp";
import { saudeDoWhatsapp } from "@/lib/saude-do-whatsapp";

import { operadorDaRequisicao } from "../operador";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/whatsapp
 *
 * Como esta o WhatsApp do coworking, ja em forma de aviso. So leitura: nao
 * existe metodo de escrita aqui, e nada nesta rota muda reserva, mensagem ou
 * configuracao.
 *
 * QUALQUER PESSOA DO PAINEL VE, de proposito — inclusive quem nao tem acesso
 * ao Financeiro. Quem fica sem resposta quando o WhatsApp cai e o cliente no
 * balcao, entao quem precisa saber primeiro e a recepcao. Isto e operacao, e
 * nao dinheiro: por o aviso atras do acesso financeiro faria a unica pessoa
 * que atende o telefone ser a ultima a descobrir.
 *
 * A FRASE VEM PRONTA DAQUI, e nao e montada no navegador. Ela diz ha quanto
 * tempo a primeira mensagem falhou, e essa conta depende do relogio: no tablet
 * da recepcao com a hora errada, o aviso diria "faz tres dias" de uma falha de
 * agora. Mesma regra ja valendo no bloco de cancelamento da agenda.
 */
export async function GET(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel.");
  }

  return NextResponse.json({ aviso: avisoDoWhatsapp(await saudeDoWhatsapp()) });
}
