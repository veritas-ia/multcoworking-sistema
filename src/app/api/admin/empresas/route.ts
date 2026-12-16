import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { lerCorpo, respostaErro } from "@/lib/api";
import {
  criarEmpresa,
  listarClientesConhecidos,
  listarEmpresas,
  sugerirAgrupamentos,
  vincularTelefone,
} from "@/lib/empresas";
import { listarContratos } from "@/lib/financeiro";

import {
  adminDaRequisicao,
  operadorDaRequisicao,
  statusDaFalhaAdmin,
} from "../operador";

export const dynamic = "force-dynamic";

const Nova = z.object({ nome: z.string().min(1, "Escreva o nome da empresa.") });

const Vinculo = z.object({
  telefone: z.string().min(1, "Informe o telefone."),
  /** Nulo DESVINCULA o telefone da empresa em que estava. */
  empresaId: z.union([z.string().min(1), z.null()]),
});

/**
 * GET /api/admin/empresas
 *
 * Devolve as empresas, TODOS os telefones que já reservaram (com os nomes que
 * cada um usou) e as sugestões de agrupamento. Tudo numa resposta só porque a
 * tela precisa dos três juntos para a equipe decidir.
 *
 * Só para quem está logado: a lista tem nome e telefone de cliente.
 */
export async function GET(requisicao: NextRequest): Promise<NextResponse> {
  const eu = await adminDaRequisicao(requisicao);

  if (!eu) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const [empresas, clientes, contratos] = await Promise.all([
    listarEmpresas(),
    listarClientesConhecidos(),
    listarContratos({ somenteVigentes: true }),
  ]);

  /*
   * O CONTRATO VEM JUNTO, mas o VALOR SÓ PARA QUEM TEM O FINANCEIRO.
   *
   * O dono pediu o cartão da empresa dizendo "essa empresa é mensalista de
   * quanto". Só que esta tela é Configurações, e ela é aberta a quem NÃO vê o
   * Financeiro — a recepção. Mandar o valor para todo mundo furaria a fronteira
   * de 17/11, que existe justamente porque o valor dos contratos é dinheiro.
   *
   * A divisão é: QUE a empresa é mensalista e de qual espaço é informação de
   * trabalho (a recepção precisa saber quem ocupa a Sala 1); QUANTO ela paga é
   * dinheiro. O valor nulo diz "não é para você ver", nunca "não tem valor" —
   * no banco ele é obrigatório.
   *
   * E A TRANCA É AQUI, no servidor, lendo o banco a cada pedido. Esconder na
   * tela não impediria ninguém de pedir a rota direto.
   */
  const contratosDaEmpresa = contratos.flatMap((contrato) =>
    contrato.empresa === null
      ? []
      : [
          {
            empresaId: contrato.empresa.id,
            espaco: contrato.espaco?.nome ?? null,
            diaVencimento: contrato.diaVencimento,
            cotaHoras: contrato.cotaHoras,
            inicio: contrato.inicio,
            fim: contrato.fim,
            valorMensal: eu.acessoFinanceiro ? contrato.valorMensal : null,
          },
        ],
  );

  return NextResponse.json({
    empresas,
    clientes,
    sugestoes: sugerirAgrupamentos(clientes),
    contratos: contratosDaEmpresa,
    /* A tela escreve "valor não exibido" em vez de deixar um buraco. */
    mostraValores: eu.acessoFinanceiro,
  });
}

/** POST /api/admin/empresas — cadastra uma empresa. */
export async function POST(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const corpo = Nova.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const resultado = await criarEmpresa(corpo.data.nome);

  if (!resultado.ok) {
    return respostaErro(
      statusDaFalhaAdmin(resultado.falha.codigo),
      resultado.falha.motivo,
      resultado.falha.codigo,
    );
  }

  return NextResponse.json({ empresa: resultado.dados }, { status: 201 });
}

/** PUT /api/admin/empresas — marca um telefone como de uma empresa. */
export async function PUT(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const corpo = Vinculo.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const resultado = await vincularTelefone(corpo.data.telefone, corpo.data.empresaId);

  if (!resultado.ok) {
    return respostaErro(
      statusDaFalhaAdmin(resultado.falha.codigo),
      resultado.falha.motivo,
      resultado.falha.codigo,
    );
  }

  return NextResponse.json(resultado.dados);
}
