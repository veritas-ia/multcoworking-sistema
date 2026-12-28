import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { lerCorpo, respostaErro } from "@/lib/api";
import { listarFormasDePagamento, type Falha } from "@/lib/emporio";
import {
  editarConsumo,
  excluirConsumo,
  lerConsumoParaCorrigir,
} from "@/lib/emporio-correcao";

import { operadorDaRequisicao } from "../../../operador";
import { CorpoDoConsumo } from "../../corpo-do-consumo";
import { statusDoEmporio } from "../../status";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

const semSessao = () =>
  respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");

const recusar = (falha: Falha) =>
  respostaErro(statusDoEmporio(falha.codigo), falha.motivo, falha.codigo);

/** GET — o consumo inteiro, para abrir o formulario de correcao. */
export async function GET(
  requisicao: NextRequest,
  { params }: Contexto,
): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return semSessao();
  }

  const lido = await lerConsumoParaCorrigir((await params).id);

  return lido.ok
    ? NextResponse.json({
        consumo: lido.dados,
        formasDePagamento: await listarFormasDePagamento({ somenteAtivas: true }),
      })
    : recusar(lido.falha);
}

/** PATCH — corrige o consumo, a baixa no estoque e o caixa do dia. */
export async function PATCH(
  requisicao: NextRequest,
  { params }: Contexto,
): Promise<NextResponse> {
  const operador = await operadorDaRequisicao(requisicao);

  if (!operador) {
    return semSessao();
  }

  const corpo = CorpoDoConsumo.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const feito = await editarConsumo((await params).id, corpo.data, operador);

  return feito.ok ? NextResponse.json(feito.dados) : recusar(feito.falha);
}

const Exclusao = z.object({ motivo: z.string() });

/** DELETE — apaga o lancamento, com motivo e evidencia. */
export async function DELETE(
  requisicao: NextRequest,
  { params }: Contexto,
): Promise<NextResponse> {
  const operador = await operadorDaRequisicao(requisicao);

  if (!operador) {
    return semSessao();
  }

  const corpo = Exclusao.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, "Escreva por que este lançamento está sendo apagado.");
  }

  const feito = await excluirConsumo((await params).id, {
    motivo: corpo.data.motivo,
    usuario: operador,
  });

  return feito.ok ? NextResponse.json(feito.dados) : recusar(feito.falha);
}
