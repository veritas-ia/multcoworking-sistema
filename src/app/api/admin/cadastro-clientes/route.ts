import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { lerCorpo, respostaErro } from "@/lib/api";
import {
  definirEmpresaDoCliente,
  juntarClientes,
  ligarOuDesligarCliente,
  listarClientes,
  renomearCliente,
  separarTelefone,
  sugerirJuncoes,
} from "@/lib/clientes-painel";
import { empresasParaAgrupar } from "@/lib/empresas";
import { CAMPOS_DA_FICHA, salvarFicha } from "@/lib/ficha-do-cliente";

import { operadorDaRequisicao } from "../operador";

export const dynamic = "force-dynamic";

/**
 * O cadastro de clientes, em Configuracoes (Fase 14, parte B).
 *
 * Rota SEPARADA de "/api/admin/clientes", que serve a busca do balcao: ali a
 * pergunta e "qual telefone usar nesta reserva", aqui e "quem sao os meus
 * clientes". Misturar as duas numa rota so faria cada mudanca de uma ter de
 * ser conferida contra a outra.
 *
 * Devolve o telefone INTEIRO: e a equipe olhando os proprios clientes, atras
 * de login — mesma regra do relatorio de clientes.
 */
export async function GET(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const [clientes, sugestoes, empresas] = await Promise.all([
    listarClientes(),
    sugerirJuncoes(),
    // As empresas vem JUNTO, e nao num segundo pedido: a tela agrupa os
    // clientes por empresa, entao sem elas ela nao desenha nada. Em dois
    // pedidos, a lista piscaria sem agrupamento antes de se arrumar.
    empresasParaAgrupar(),
  ]);

  return NextResponse.json({ clientes, sugestoes, empresas });
}

/**
 * Os campos da ficha, todos opcionais.
 *
 * Montado a partir de `CAMPOS_DA_FICHA`, e nao escrito a mao: um campo novo no
 * tipo entra aqui sozinho. Escrito a mao, o campo faltando seria DESCARTADO em
 * silencio pelo zod — a tela mostraria "salvo" e o dado nunca chegaria no
 * banco.
 *
 * `nullable` porque a tela manda vazio para APAGAR um campo.
 */
const Ficha = z.object(
  Object.fromEntries(
    CAMPOS_DA_FICHA.map((campo) => [campo, z.string().nullish()]),
  ) as Record<(typeof CAMPOS_DA_FICHA)[number], z.ZodOptional<z.ZodNullable<z.ZodString>>>,
);

/** Cadastro que não existe é 404; o resto é regra de negócio. */
function statusDaFalha(codigo: string): number {
  return codigo === "NAO_ENCONTRADO" ? 404 : 422;
}

const Acao = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("renomear"),
    id: z.string().min(1),
    nome: z.string().min(1, "Informe o nome."),
  }),
  z.object({
    acao: z.literal("ligar"),
    id: z.string().min(1),
    ativo: z.boolean(),
  }),
  z.object({
    acao: z.literal("juntar"),
    principalId: z.string().min(1),
    absorvidoId: z.string().min(1),
  }),
  z.object({
    acao: z.literal("empresa"),
    id: z.string().min(1),
    /** Nulo tira a pessoa da empresa. */
    empresaId: z.string().min(1).nullish(),
  }),
  z.object({
    acao: z.literal("ficha"),
    id: z.string().min(1),
    ficha: Ficha,
  }),
  z.object({
    acao: z.literal("separar"),
    telefone: z.string().min(1),
    nome: z.string().min(1, "Informe o nome do cadastro novo."),
  }),
]);

/**
 * POST — as acoes do painel.
 *
 * Numa rota so, com a acao no corpo, porque todas mexem no mesmo conjunto de
 * cadastros e a tela recarrega a lista inteira depois de qualquer uma delas.
 *
 * O PDF NAO VEM POR AQUI: arquivo exige multipart, e misturar os dois faria
 * esta rota ter de adivinhar o formato do corpo a cada pedido. Ele tem rota
 * propria, em "[id]/anexos".
 */
export async function POST(requisicao: NextRequest): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const corpo = Acao.safeParse(await lerCorpo(requisicao));

  if (!corpo.success) {
    return respostaErro(400, corpo.error.issues[0]?.message ?? "Pedido inválido.");
  }

  const pedido = corpo.data;

  if (pedido.acao === "renomear") {
    const feito = await renomearCliente(pedido.id, pedido.nome);
    return feito.ok
      ? NextResponse.json({ mensagem: "Nome atualizado." })
      : respostaErro(422, feito.falha.motivo, feito.falha.codigo);
  }

  if (pedido.acao === "ligar") {
    const feito = await ligarOuDesligarCliente(pedido.id, pedido.ativo);
    return feito.ok
      ? NextResponse.json({ mensagem: pedido.ativo ? "Cliente ligado." : "Cliente desligado." })
      : respostaErro(422, feito.falha.motivo, feito.falha.codigo);
  }

  if (pedido.acao === "empresa") {
    const feito = await definirEmpresaDoCliente(pedido.id, pedido.empresaId ?? null);
    return feito.ok
      ? NextResponse.json({ mensagem: "Empresa do cliente atualizada." })
      : respostaErro(422, feito.falha.motivo, feito.falha.codigo);
  }

  if (pedido.acao === "ficha") {
    const feito = await salvarFicha(pedido.id, pedido.ficha);
    return feito.ok
      ? NextResponse.json({ ficha: feito.dados.ficha, mensagem: "Ficha salva." })
      : respostaErro(statusDaFalha(feito.falha.codigo), feito.falha.motivo, feito.falha.codigo);
  }

  if (pedido.acao === "juntar") {
    const feito = await juntarClientes(pedido.principalId, pedido.absorvidoId);
    return feito.ok
      ? NextResponse.json({ juncao: feito.dados })
      : respostaErro(422, feito.falha.motivo, feito.falha.codigo);
  }

  const feito = await separarTelefone(pedido.telefone, pedido.nome);
  return feito.ok
    ? NextResponse.json({ separacao: feito.dados })
    : respostaErro(422, feito.falha.motivo, feito.falha.codigo);
}
