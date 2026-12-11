import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { cancelarComoAdmin } from "@/lib/agenda-admin";
import { lerCorpo, respostaErro } from "@/lib/api";
import { avisarDoCancelamento } from "@/lib/aviso-de-cancelamento";
import { instanteDe } from "@/lib/tempo";
import { acompanharEnvio } from "@/lib/whatsapp";

import { operadorDaRequisicao, statusDaFalhaAdmin } from "../../../operador";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/reservas/[id]/cancelar
 *
 * O admin cancela SEMPRE, inclusive dentro da janela — e o CLAUDE.md.
 * Nao pede codigo de WhatsApp: quem esta aqui ja provou quem e no login.
 *
 * O corpo e OPCIONAL e aceita um unico campo, `pedidoEm`: QUANDO O CLIENTE
 * PEDIU o cancelamento. Ausente = agora.
 *
 * E o relogio de SAO PAULO ("2026-12-11T10:30"), e nao um instante universal:
 * a recepcao digita a hora que leu no WhatsApp, e quem converte e o servidor.
 * Lido no navegador, um tablet configurado em outro fuso gravaria outra hora e
 * a cobranca sairia de outra faixa — sem erro aparecer em lugar nenhum.
 *
 * A ROTA NAO ACEITA VALOR NENHUM: quem calcula a taxa e o servidor, a partir
 * do valor congelado na reserva. Aceitar um numero de quem chama devolveria o
 * total digitado sem conferencia.
 */
const Corpo = z.object({
  pedidoEm: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
});
export async function POST(
  requisicao: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const operador = await operadorDaRequisicao(requisicao);

  if (!operador) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const { id } = await params;

  // Corpo VAZIO e o caso normal: o botao manda POST sem nada, e o pedido passa
  // a ser deste instante. `lerCorpo` devolve null nesse caso.
  const corpo = Corpo.safeParse((await lerCorpo(requisicao)) ?? {});

  if (!corpo.success) {
    return respostaErro(400, "Não entendi a hora do pedido.", "CORPO_INVALIDO");
  }

  const pedidoEm = corpo.data.pedidoEm
    ? instanteDe(corpo.data.pedidoEm.slice(0, 10), corpo.data.pedidoEm.slice(11, 16))
    : undefined;

  const resultado = await cancelarComoAdmin({ reservaId: id, operador, pedidoEm });

  if (!resultado.ok) {
    return respostaErro(
      statusDaFalhaAdmin(resultado.falha.codigo),
      resultado.falha.motivo,
      resultado.falha.codigo,
    );
  }

  acompanharEnvio(avisarDoCancelamento(resultado.dados, resultado.dados.cobranca));

  return NextResponse.json({
    id: resultado.dados.id,
    status: "CANCELADA",
    cobranca: resultado.dados.cobranca,
  });
}
