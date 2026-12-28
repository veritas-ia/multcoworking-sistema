import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { lerCorpo, respostaErro } from "@/lib/api";
import { editarMovimento } from "@/lib/emporio-correcao";

import { operadorDaRequisicao } from "../../../operador";
import { statusDoEmporio } from "../../status";

export const dynamic = "force-dynamic";

const Correcao = z.object({
  produtoId: z.string().min(1, "Escolha o produto."),
  /** Sempre positiva: o sinal sai do tipo, no servidor. */
  quantidade: z.number().int().positive("A quantidade precisa ser maior que zero."),
  motivo: z.string().nullish(),
});

/** PATCH — corrige uma reposicao ou uma perda. */
export async function PATCH(
  requisicao: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const operador = await operadorDaRequisicao(requisicao);

  if (!operador) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const corpo = Correcao.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const feito = await editarMovimento((await params).id, corpo.data, operador);

  return feito.ok
    ? NextResponse.json(feito.dados)
    : respostaErro(
        statusDoEmporio(feito.falha.codigo),
        feito.falha.motivo,
        feito.falha.codigo,
      );
}
