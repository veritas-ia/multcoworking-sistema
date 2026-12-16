import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { respostaErro } from "@/lib/api";
import { baixarAnexo, removerAnexo } from "@/lib/ficha-do-cliente";

import { operadorDaRequisicao } from "../../../../operador";

export const dynamic = "force-dynamic";

/**
 * GET — baixa o PDF.
 *
 * Pedido do dono: *"tem que ser possivel baixar o PDF tambem depois de anexar,
 * se quiser. Vai que perde o PDF no computador."*
 *
 * `attachment` no Content-Disposition para o navegador SALVAR em vez de abrir
 * dentro da pagina: e um documento para guardar, nao para ler na tela. O nome
 * do arquivo vai entre aspas e com as aspas internas tiradas — sem isso, um
 * nome com aspas quebraria o cabecalho e o navegador salvaria com nome torto.
 */
export async function GET(
  requisicao: NextRequest,
  contexto: { params: Promise<{ id: string; anexoId: string }> },
): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const { id, anexoId } = await contexto.params;
  const anexo = await baixarAnexo(id, anexoId);

  if (!anexo) {
    return respostaErro(404, "Arquivo não encontrado.", "NAO_ENCONTRADO");
  }

  const nome = anexo.nomeArquivo.replace(/["\\]/g, "");

  return new NextResponse(new Uint8Array(anexo.conteudo), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(anexo.conteudo.length),
      "Content-Disposition": `attachment; filename="${nome}"`,
      // O PDF tem CPF e RG dentro: nao fica guardado em cache nenhum pelo
      // caminho.
      "Cache-Control": "no-store",
    },
  });
}

/** DELETE — tira o PDF da ficha. */
export async function DELETE(
  requisicao: NextRequest,
  contexto: { params: Promise<{ id: string; anexoId: string }> },
): Promise<NextResponse> {
  if (!(await operadorDaRequisicao(requisicao))) {
    return respostaErro(401, "Faça login no painel para continuar.", "SEM_SESSAO_ADMIN");
  }

  const { id, anexoId } = await contexto.params;
  const feito = await removerAnexo(id, anexoId);

  return feito.ok
    ? NextResponse.json({ mensagem: "PDF removido." })
    : respostaErro(404, feito.falha.motivo, feito.falha.codigo);
}
