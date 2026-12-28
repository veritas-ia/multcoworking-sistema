/**
 * O HISTORICO DE ACOES: o que a equipe fez, guardado para sempre.
 *
 * POR QUE ISTO EXISTE
 *
 * Passou a ser possivel EXCLUIR uma reserva lancada por engano. Excluir apaga
 * a prova — e a prova e o que permite responder, tres meses depois, "por que o
 * relatorio de outubro mudou?" ou "cade a reserva da Toca do dia 14?".
 *
 * Pedido do dono, com a palavra dele: *"mesmo que exclua, a gente pelo menos
 * tem esse dado. Olha: foi excluída uma reserva no horário tal, no dia tal, de
 * um cliente tal. Pelo menos a gente sabe que aconteceu essa ação. Aí sim, é
 * uma evidência."*
 *
 * DUAS REGRAS QUE NAO PODEM MUDAR
 *
 * 1. O RESUMO E CONGELADO no momento da acao. A reserva excluida nao existe
 *    mais para ser consultada, e o cliente dela pode ter sido desligado
 *    depois. Montar a frase na hora de LER deixaria o historico em branco
 *    justamente no caso que mais importa.
 *
 * 2. ESTE REGISTRO NUNCA SE APAGA. Nao existe funcao aqui que o remova, nao
 *    existe rota, e a faxina diaria nao o toca. Um registro de evidencia que
 *    pode ser apagado nao e evidencia.
 */
import type { Prisma } from "@/generated/prisma/client";
import { TipoDeAcao } from "@/generated/prisma/enums";

import { prisma } from "./prisma";

export { TipoDeAcao };

/**
 * DE QUE PARTE DO SISTEMA CADA ACAO E (01/12/2026).
 *
 * POR QUE ISTO EXISTE: desde 17/11/2026 ha dois niveis de acesso, e quem nao
 * ve o Financeiro nao pode ler os valores do caixa. O historico de acoes mora
 * em Configuracoes e nao passava pela porta do financeiro — a recepcionista
 * lia ali, linha por linha, cada lancamento excluido, com o valor, a
 * descricao, a categoria e o fornecedor.
 *
 * POR QUE E UM "Record" DO ENUM INTEIRO, e nao uma lista dos tipos
 * financeiros: assim o tipo NOVO nao nasce visivel por omissao. Esquecendo de
 * classifica-lo, o `tsc` recusa com "Property ... is missing". Com uma lista a
 * mao, a acao nova apareceria para quem nao tem acesso e NADA daria erro —
 * mesma garantia de compilador das abas do painel.
 */
export type AreaDaAcao = "agenda" | "emporio" | "financeiro";

/**
 * QUE AREA EXIGE ACESSO AO FINANCEIRO para ser lida.
 *
 * E um Record da uniao inteira de proposito: area NOVA forca a decisao no
 * compilador. Escrito como `area === "financeiro"` la embaixo, uma area nova
 * nasceria visivel por omissao — e nada daria erro.
 */
const EXIGE_FINANCEIRO: Record<AreaDaAcao, boolean> = {
  // Trabalho de recepcao. Esconder tiraria da equipe a prova do proprio
  // trabalho.
  agenda: false,
  // O EMPORIO TAMBEM NAO EXIGE: a tela de lancar consumo ja mostra o preco de
  // cada produto e o total do dia para quem nao ve o Financeiro, porque quem
  // lanca e a recepcionista. O que o nivel de acesso protege e o CAIXA, nao o
  // preco de uma barrinha.
  emporio: false,
  financeiro: true,
};

export const AREA_DA_ACAO: Record<TipoDeAcao, AreaDaAcao> = {
  // Excluir reserva e mudar status a mao e trabalho de RECEPCAO. Esconder
  // destas duas tiraria da equipe a prova do proprio trabalho.
  [TipoDeAcao.RESERVA_EXCLUIDA]: "agenda",
  [TipoDeAcao.RESERVA_STATUS_ALTERADO]: "agenda",
  // Desfazer o "Recebi no balcao" tambem e trabalho de RECEPCAO: a rota do
  // recebimento e liberada para quem nao ve o Financeiro, por decisao do dono
  // — e a recepcionista precisa ver a prova do que ela mesma fez. O resumo
  // leva o valor DA RESERVA, que ela ja ve na agenda, e nada do caixa.
  [TipoDeAcao.RECEBIMENTO_DESFEITO]: "agenda",
  // Dispensar a taxa de um cancelamento e decisao tomada NA AGENDA, no cartao
  // da reserva, por quem atendeu o cliente. O resumo leva o valor DA RESERVA,
  // que a recepcionista ja ve ali do lado, e nada do caixa. Escondido dela, a
  // equipe nao teria como conferir uma dispensa que ela mesma fez.
  [TipoDeAcao.COBRANCA_CANCELAMENTO_DISPENSADA]: "agenda",
  // O resumo desta carrega o lado, o valor, a categoria e o fornecedor.
  [TipoDeAcao.LANCAMENTO_EXCLUIDO]: "financeiro",
  // As tres do emporio sao trabalho de RECEPCAO, na tela que ela usa todo dia.
  // Escondidas dela, a pessoa que corrigiu o lancamento nao teria como
  // conferir o que ela mesma corrigiu.
  [TipoDeAcao.CONSUMO_EDITADO]: "emporio",
  [TipoDeAcao.CONSUMO_EXCLUIDO]: "emporio",
  [TipoDeAcao.MOVIMENTO_EDITADO]: "emporio",
};

/** Uma acao, como a tela de historico mostra. */
export type AcaoNaLista = {
  id: string;
  tipo: TipoDeAcao;
  /** A frase pronta, escrita no momento da acao. */
  resumo: string;
  motivo: string | null;
  /** Quem fez. Vem gravado na linha, e nao da tabela de usuarios. */
  usuarioNome: string;
  /** O detalhe congelado: sala, cliente, telefone, dia, horario, valor… */
  dados: Record<string, unknown>;
  criadoEm: Date;
};

/**
 * Grava uma acao.
 *
 * Recebe o "tx" para rodar DENTRO da transacao de quem chama: numa exclusao,
 * ou as duas coisas acontecem (o registro nasce e a reserva some) ou nenhuma.
 * Gravando por fora, uma falha no meio deixaria a reserva apagada sem registro
 * nenhum — exatamente o que este modulo existe para impedir.
 */
export async function registrarAcao(
  tx: Prisma.TransactionClient,
  entrada: {
    tipo: TipoDeAcao;
    resumo: string;
    dados: Prisma.InputJsonValue;
    usuario: { id: string; nome: string };
    motivo?: string | null;
  },
): Promise<void> {
  await tx.acaoRegistrada.create({
    data: {
      tipo: entrada.tipo,
      resumo: entrada.resumo,
      dados: entrada.dados,
      usuarioId: entrada.usuario.id,
      // O nome vai GRAVADO na linha: o usuario pode ser desligado, e a
      // evidencia nao pode virar "alguem fez isso".
      usuarioNome: entrada.usuario.nome,
      motivo: entrada.motivo?.trim() || null,
    },
  });
}

/** Que tipos de acao este nivel de acesso pode ler. */
export function tiposVisiveis(acessoFinanceiro: boolean): TipoDeAcao[] {
  return (Object.keys(AREA_DA_ACAO) as TipoDeAcao[]).filter(
    (tipo) => acessoFinanceiro || !EXIGE_FINANCEIRO[AREA_DA_ACAO[tipo]],
  );
}

/**
 * As acoes, da mais recente para a mais antiga.
 *
 * Sem filtro de periodo de proposito: a lista e curta (so acoes destrutivas
 * entram) e quem procura aqui esta procurando uma coisa especifica que nao
 * sabe quando aconteceu.
 *
 * O NIVEL DE ACESSO E OBRIGATORIO, e nao opcional: a lista que esta funcao
 * devolve tem o valor e a categoria de cada lancamento excluido. Deixando o
 * campo opcional, a proxima chamada que esquecesse de passa-lo serviria os
 * numeros do caixa para quem nao tem acesso a ele — e nada daria erro. Assim
 * o `tsc` recusa quem nao disser para quem esta montando a lista.
 */
export async function listarAcoes(opcoes: {
  acessoFinanceiro: boolean;
  tipo?: TipoDeAcao;
  limite?: number;
}): Promise<AcaoNaLista[]> {
  const permitidos = tiposVisiveis(opcoes.acessoFinanceiro);

  /*
   * O TIPO PEDIDO E CRUZADO COM O PERMITIDO, nunca usado no lugar dele.
   *
   * A rota aceita "?tipo=" na barra de endereco. Trocando o filtro pelo
   * pedido, bastaria escrever o nome do tipo financeiro ali para ler os
   * valores do caixa — esconder o item na tela nao para quem manda o pedido
   * direto. Tipo pedido fora da lista permitida devolve lista vazia.
   */
  const tipo = opcoes.tipo
    ? permitidos.filter((permitido) => permitido === opcoes.tipo)
    : permitidos;

  const linhas = await prisma.acaoRegistrada.findMany({
    where: { tipo: { in: tipo } },
    orderBy: { criadoEm: "desc" },
    take: opcoes.limite ?? 200,
  });

  return linhas.map((linha) => ({
    id: linha.id,
    tipo: linha.tipo,
    resumo: linha.resumo,
    motivo: linha.motivo,
    usuarioNome: linha.usuarioNome,
    dados: linha.dados as Record<string, unknown>,
    criadoEm: linha.criadoEm,
  }));
}
