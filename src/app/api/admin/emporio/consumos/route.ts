import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { lerCorpo, respostaErro } from "@/lib/api";
import {
  lancarConsumo,
  listarConsumos,
  listarFormasDePagamento,
  MomentoDoPagamento,
} from "@/lib/emporio";

import { operadorDaRequisicao } from "../../operador";
import { CorpoDoConsumo, DIA } from "../corpo-do-consumo";
import { statusDoEmporio } from "../status";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/emporio/consumos — o que foi lancado no periodo.
 *
 * E a tela de conferencia contra a ficha fisica: a recepcionista lanca e olha
 * a lista do dia para ver se bate com o papel.
 */
export async function GET(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const p = requisicao.nextUrl.searchParams;
  const de = p.get("de");
  const ate = p.get("ate");

  if (!de || !ate || !DIA.test(de) || !DIA.test(ate)) {
    return respostaErro(400, "Informe o período no formato AAAA-MM-DD.");
  }

  if (ate < de) {
    return respostaErro(400, "A data final precisa ser igual ou depois da inicial.");
  }

  const pedido = p.get("momento");
  const momento =
    pedido === MomentoDoPagamento.NA_HORA ||
    pedido === MomentoDoPagamento.NA_MENSALIDADE
      ? pedido
      : undefined;

  return NextResponse.json({
    consumos: await listarConsumos({
      de,
      ate,
      clienteId: p.get("clienteId") ?? undefined,
      momento,
    }),
    // Vão junto: a tela precisa delas no formulário, e seriam uma segunda
    // ida ao servidor para nada.
    formasDePagamento: await listarFormasDePagamento({ somenteAtivas: true }),
  });
}

/** POST /api/admin/emporio/consumos — lança uma linha da ficha. */
export async function POST(requisicao: NextRequest): Promise<NextResponse> {
  const operador = await operadorDaRequisicao(requisicao);

  if (!operador) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const corpo = CorpoDoConsumo.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const feito = await lancarConsumo({
    ...corpo.data,
    salaId: corpo.data.salaId ?? null,
    formaPagamentoId: corpo.data.formaPagamentoId ?? null,
    usuarioId: operador.id,
  });

  return feito.ok
    ? NextResponse.json({ consumo: feito.dados }, { status: 201 })
    : respostaErro(
        statusDoEmporio(feito.falha.codigo),
        feito.falha.motivo,
        feito.falha.codigo,
      );
}
