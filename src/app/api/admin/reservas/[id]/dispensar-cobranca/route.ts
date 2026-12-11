import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { dispensarCobrancaDeCancelamento } from "@/lib/agenda-admin";
import { lerCorpo, respostaErro } from "@/lib/api";

import { operadorDaRequisicao, statusDaFalhaAdmin } from "../../../operador";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/reservas/[id]/dispensar-cobranca
 *
 * A equipe perdoa a taxa de um cancelamento fora do prazo.
 *
 * MOTIVO OBRIGATORIO, e a trava e aqui e no motor: dinheiro que o coworking
 * decidiu nao receber precisa de explicacao escrita, senao daqui a seis meses
 * ninguem sabe por que aquela cliente nao foi cobrada.
 *
 * A rota NAO aceita valor nenhum: o que se dispensa e a taxa que ja esta
 * gravada na reserva.
 */
const Corpo = z.object({ motivo: z.string().min(3, "Escreva o motivo da dispensa.") });

export async function POST(
  requisicao: NextRequest,
  contexto: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const operador = await operadorDaRequisicao(requisicao);

  if (!operador) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const { id } = await contexto.params;
  const corpo = Corpo.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const feito = await dispensarCobrancaDeCancelamento({
    reservaId: id,
    motivo: corpo.data.motivo,
    operador,
  });

  if (!feito.ok) {
    return respostaErro(
      statusDaFalhaAdmin(feito.falha.codigo),
      feito.falha.motivo,
      feito.falha.codigo,
    );
  }

  return NextResponse.json(feito.dados);
}
