import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { lerCorpo, respostaErro } from "@/lib/api";
import {
  acrescentarTelefone,
  corrigirTelefone,
  tirarTelefone,
} from "@/lib/telefones-do-cliente";

import { operadorDaRequisicao } from "../../../operador";

export const dynamic = "force-dynamic";

const numero = z.string().min(1, "Escreva o telefone.");

const Acao = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("acrescentar"), telefone: numero }),
  z.object({ acao: z.literal("corrigir"), telefone: numero, novo: numero }),
  z.object({ acao: z.literal("tirar"), telefone: numero }),
]);

/** Faz a acao e devolve a frase que a tela mostra. */
async function fazer(id: string, pedido: z.infer<typeof Acao>) {
  if (pedido.acao === "acrescentar") {
    const feito = await acrescentarTelefone(id, pedido.telefone);
    return { feito, mensagem: "Telefone acrescentado." };
  }

  if (pedido.acao === "tirar") {
    const feito = await tirarTelefone(id, pedido.telefone);
    return { feito, mensagem: "Telefone tirado do cadastro." };
  }

  const feito = await corrigirTelefone(id, pedido.telefone, pedido.novo);
  const futuras = feito.ok ? feito.dados.reservasFuturas : 0;

  return {
    feito,
    mensagem:
      futuras > 0
        ? `Telefone corrigido. ${futuras === 1 ? "1 reserva futura passou" : `${futuras} reservas futuras passaram`} para o número novo.`
        : "Telefone corrigido.",
  };
}

/** POST — acrescenta, corrige ou tira um telefone do cadastro. */
export async function POST(
  requisicao: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const corpo = Acao.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const { feito, mensagem } = await fazer((await params).id, corpo.data);

  return feito.ok
    ? NextResponse.json({ mensagem })
    : respostaErro(
        feito.falha.codigo === "NAO_ENCONTRADO" ? 404 : 422,
        feito.falha.motivo,
        feito.falha.codigo,
      );
}
