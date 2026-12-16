import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { respostaErro } from "@/lib/api";
import { anexarPdf, listarAnexos, MAXIMO_DO_ANEXO } from "@/lib/ficha-do-cliente";

import { operadorDaRequisicao } from "../../../operador";

export const dynamic = "force-dynamic";

/** GET /api/admin/cadastro-clientes/[id]/anexos — os PDFs, sem os bytes. */
export async function GET(
  requisicao: NextRequest,
  contexto: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const { id } = await contexto.params;

  return NextResponse.json({ anexos: await listarAnexos(id) });
}

/**
 * POST — anexa o PDF da ficha assinada.
 *
 * ROTA PROPRIA, e nao mais uma acao no corpo em JSON: arquivo exige
 * multipart. Misturado com as outras acoes, o corpo teria de ser adivinhado a
 * cada pedido.
 *
 * O NOME DE QUEM ENVIOU VAI GRAVADO, lido do banco pelo `operadorDaRequisicao`
 * — nunca de um campo do formulario. Vindo da tela, bastaria mandar outro nome
 * no pedido para a evidencia apontar para a pessoa errada.
 */
export async function POST(
  requisicao: NextRequest,
  contexto: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const eu = await operadorDaRequisicao(requisicao);

  if (!eu) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const { id } = await contexto.params;

  let formulario: FormData;

  try {
    formulario = await requisicao.formData();
  } catch {
    return respostaErro(400, "Não foi possível ler o arquivo enviado.");
  }

  const arquivo = formulario.get("arquivo");

  if (!(arquivo instanceof Blob) || arquivo.size === 0) {
    return respostaErro(400, "Escolha um PDF para enviar.");
  }

  // O TAMANHO E CONFERIDO ANTES DE LER OS BYTES: sem isto, um arquivo enorme
  // seria carregado inteiro na memoria do servidor so para ser recusado
  // depois.
  if (arquivo.size > MAXIMO_DO_ANEXO) {
    return respostaErro(422, "O PDF precisa ter até 5 MB.", "REGRA");
  }

  const nome = arquivo instanceof File ? arquivo.name : "ficha.pdf";
  const bytes = new Uint8Array(await arquivo.arrayBuffer());

  const feito = await anexarPdf(id, { nome, tipo: arquivo.type, bytes }, eu.nome);

  return feito.ok
    ? NextResponse.json({ anexo: feito.dados.anexo, mensagem: "PDF anexado." })
    : respostaErro(
        feito.falha.codigo === "NAO_ENCONTRADO" ? 404 : 422,
        feito.falha.motivo,
        feito.falha.codigo,
      );
}
