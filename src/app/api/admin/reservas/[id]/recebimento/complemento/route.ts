import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { lerCorpo, respostaErro } from "@/lib/api";
import { registrarComplementoDaReserva } from "@/lib/financeiro";

import { operadorDaRequisicao } from "../../../../operador";
import { statusDoFinanceiro } from "../../../../financeiro/status";

export const dynamic = "force-dynamic";

const Corpo = z.object({
  formaPagamentoId: z.string().min(1).nullish(),
});

/**
 * POST /api/admin/reservas/[id]/recebimento/complemento
 *
 * A RESERVA MUDOU DEPOIS DE PAGA, e o cliente acertou a diferenca no balcao.
 *
 * O caso real: ele pagou R$ 40, ficou mais 30 minutos, a reserva passou a
 * valer R$ 60 — e o caixa continuava com R$ 40, sem jeito de registrar os
 * R$ 20. Isto e esse jeito.
 *
 * O CORPO NAO TEM VALOR, de proposito. Quem calcula a diferenca e o servidor,
 * olhando a reserva e o que ja entrou no caixa. Aceitar um numero de quem
 * chama devolveria o problema que isto veio resolver: um total digitado sem
 * conferencia, da mesma familia dos R$ 70 cobrados a mais na planilha.
 *
 * Clicar duas vezes nao cria dois complementos: depois do primeiro nao ha
 * mais diferenca, e a segunda chamada e recusada com SEM_DIFERENCA.
 */
export async function POST(
  requisicao: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const operador = await operadorDaRequisicao(requisicao);

  if (!operador) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const corpo = Corpo.safeParse((await lerCorpo(requisicao)) ?? {});

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const { id } = await params;
  const feito = await registrarComplementoDaReserva({
    reservaId: id,
    formaPagamentoId: corpo.data.formaPagamentoId,
    operador,
  });

  return feito.ok
    ? NextResponse.json({ lancamento: feito.dados }, { status: 201 })
    : respostaErro(
        statusDoFinanceiro(feito.falha.codigo),
        feito.falha.motivo,
        feito.falha.codigo,
      );
}
