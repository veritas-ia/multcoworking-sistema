/**
 * PARAMETROS AJUSTAVEIS DO PAINEL (Fase 11).
 *
 * Os numeros que a equipe pode mudar sozinha vivem na tabela Configuracao.
 * Este arquivo e o unico lugar que sabe QUAIS sao esses numeros, que valores
 * fazem sentido para cada um e por que.
 *
 * Duas coisas de proposito NAO estao aqui como editaveis:
 *
 *   intervalo de 30 min entre reservas — e integridade da agenda, garantida
 *     por uma trava do proprio Postgres. O banco le esse numero no momento em
 *     que grava cada reserva; mudar depois deixaria as reservas antigas com a
 *     folga velha e as novas com a folga nova, duas regras convivendo na mesma
 *     agenda. Decisao do dono do projeto na Fase 11: fica em 30, so leitura.
 *
 *   limites de envio do codigo de WhatsApp — sao freios contra abuso, nao
 *     preferencia comercial. Ficam no codigo (verificacao.ts) e aparecem no
 *     painel apenas para a equipe consultar.
 */
import { prisma } from "@/lib/prisma";

export type ChaveParametro =
  | "duracaoMinimaMinutos"
  | "janelaCancelamentoHoras"
  | "cancelamentoCobrancaIntegralHoras"
  | "cancelamentoCobrancaParcialPercentual"
  | "antecedenciaMinimaMinutos"
  | "antecedenciaMaximaDias"
  | "maximoReservasAtivas"
  | "mensagensHoraInicial"
  | "mensagensHoraFinal";

export type DefinicaoParametro = {
  chave: ChaveParametro;
  rotulo: string;
  /** Explicacao em portugues simples, mostrada embaixo do campo. */
  ajuda: string;
  unidade: string;
  minimo: number;
  maximo: number;
  /** Quando existe, o valor precisa ser multiplo deste numero. */
  multiploDe?: number;
};

/**
 * A grade da agenda e de 30 minutos e isso nao muda (CLAUDE.md). Por isso a
 * duracao minima so pode ser multipla de 30: um minimo de 45 min ofereceria ao
 * cliente um horario que o banco recusaria na hora de gravar.
 */
export const PARAMETROS: readonly DefinicaoParametro[] = [
  {
    chave: "duracaoMinimaMinutos",
    rotulo: "Duração mínima da reserva",
    ajuda:
      "O menor tempo que um cliente pode reservar pelo site. Precisa ser múltiplo de 30 minutos, porque a agenda inteira é feita de blocos de meia hora. A recepção continua podendo lançar qualquer duração.",
    unidade: "minutos",
    minimo: 30,
    maximo: 600,
    multiploDe: 30,
  },
  {
    chave: "janelaCancelamentoHoras",
    rotulo: "Prazo para cancelar de graça (e para o cliente remarcar)",
    ajuda:
      "Com quantas horas de antecedência, no mínimo, o cancelamento do cliente ainda é de graça. Dentro dessa janela ele continua podendo cancelar, mas o cancelamento é cobrado. É o MESMO prazo para ele remarcar sozinho: dentro da janela, só a recepção remarca — senão daria para fugir da taxa remarcando para longe e cancelando depois com folga.",
    unidade: "horas",
    minimo: 0,
    maximo: 168,
  },
  {
    chave: "cancelamentoCobrancaIntegralHoras",
    rotulo: "Cobrar o valor inteiro quando faltar menos de",
    ajuda:
      "Faltando este tanto de horas (ou menos) para o início, o cancelamento do cliente é cobrado por INTEIRO. Entre este prazo e o prazo de cancelamento de graça, cobra a porcentagem do campo abaixo.",
    unidade: "horas",
    minimo: 0,
    maximo: 168,
  },
  {
    chave: "cancelamentoCobrancaParcialPercentual",
    rotulo: "Porcentagem cobrada na faixa do meio",
    ajuda:
      "Quanto cobrar do valor da reserva quando o cliente cancela dentro da janela, mas ainda fora da faixa de cobrança integral. Hoje: 50%.",
    unidade: "%",
    minimo: 1,
    maximo: 100,
  },
  {
    chave: "antecedenciaMinimaMinutos",
    rotulo: "Antecedência mínima para reservar",
    ajuda:
      "Quanto tempo antes do início o cliente ainda consegue fechar a reserva pelo site. Serve para a equipe não ser pega de surpresa por uma reserva que começa em cinco minutos.",
    unidade: "minutos",
    minimo: 0,
    maximo: 10_080,
  },
  {
    chave: "antecedenciaMaximaDias",
    rotulo: "Até quantos dias à frente dá para reservar",
    ajuda:
      "O quanto o calendário do site abre para o futuro. Um número muito alto enche a agenda de compromissos distantes que costumam ser desmarcados.",
    unidade: "dias",
    minimo: 1,
    maximo: 365,
  },
  {
    chave: "maximoReservasAtivas",
    rotulo: "Máximo de reservas futuras por cliente",
    ajuda:
      "Quantas reservas ainda por acontecer um mesmo telefone pode ter ao mesmo tempo no site. NÃO é um teto por mês: conta só o que está marcado para a frente, em qualquer data. Reserva que já passou, cancelada ou concluída não conta, e cancelar uma libera a vaga na hora. Deixe em ZERO para não haver limite. A recepção nunca fica presa a este número.",
    unidade: "reservas (0 = sem limite)",
    minimo: 0,
    maximo: 50,
  },
  {
    chave: "mensagensHoraInicial",
    rotulo: "Mensagens automáticas a partir das",
    ajuda:
      "Antes desta hora o sistema não manda lembrete nem convite para avaliar. Um lembrete que cairia de madrugada é ANTECIPADO para a noite anterior — nunca adiado, porque aviso que chega depois da reserva começar não serve para nada.",
    unidade: "horas",
    minimo: 0,
    maximo: 23,
  },
  {
    chave: "mensagensHoraFinal",
    rotulo: "Mensagens automáticas até as",
    ajuda:
      "Depois desta hora o sistema não manda mais nada automático. Vale para os lembretes e para o convite de avaliação; a confirmação da reserva e o código do WhatsApp continuam saindo na hora, porque a pessoa está esperando a resposta.",
    unidade: "horas",
    minimo: 1,
    maximo: 24,
  },
] as const;

export type ValoresDeParametros = Record<ChaveParametro, number>;

export type FalhaDeConfiguracao = { codigo: "REGRA"; motivo: string };

export type Resultado<T> =
  | { ok: true; dados: T }
  | { ok: false; falha: FalhaDeConfiguracao };

/** O que o painel mostra na aba: valor atual + como o campo se comporta. */
export type ParametroNaTela = DefinicaoParametro & { valor: number };

/**
 * Le os parametros editaveis.
 *
 * Se algum sumiu da tabela, avisa com um erro claro em vez de assumir um
 * numero por conta propria: um padrao inventado aqui viraria regra de negocio
 * escondida, e o CLAUDE.md e explicito em nao inventar regra.
 */
export async function lerParametros(): Promise<ParametroNaTela[]> {
  const linhas = await prisma.configuracao.findMany({
    where: { chave: { in: PARAMETROS.map((parametro) => parametro.chave) } },
  });

  const valores = new Map(linhas.map((linha) => [linha.chave, linha.valor]));

  return PARAMETROS.map((parametro) => {
    const bruto = valores.get(parametro.chave);

    if (bruto === undefined) {
      throw new Error(
        `Parametro "${parametro.chave}" nao existe na tabela Configuracao. Rode "npm run db:seed".`,
      );
    }

    return { ...parametro, valor: Number(bruto) };
  });
}

/**
 * O intervalo entre reservas, que a tela mostra sem deixar editar.
 *
 * Hoje vale ZERO: reservas coladas sao permitidas. O numero continua vindo do
 * banco, e nao escrito no codigo, porque a trava do Postgres le o MESMO
 * registro — se um dia a folga voltar, os dois mudam juntos.
 */
export async function lerIntervaloEntreReservas(): Promise<number> {
  const linha = await prisma.configuracao.findUnique({
    where: { chave: "intervaloMinutos" },
  });

  return linha ? Number(linha.valor) : 0;
}

function validarUm(
  definicao: DefinicaoParametro,
  valor: number,
): string | null {
  if (!Number.isInteger(valor)) {
    return `${definicao.rotulo}: use um número inteiro.`;
  }

  if (valor < definicao.minimo || valor > definicao.maximo) {
    return `${definicao.rotulo}: use um valor entre ${definicao.minimo} e ${definicao.maximo} ${definicao.unidade}.`;
  }

  if (definicao.multiploDe && valor % definicao.multiploDe !== 0) {
    return `${definicao.rotulo}: use um múltiplo de ${definicao.multiploDe} ${definicao.unidade}.`;
  }

  return null;
}

/**
 * Confere o conjunto inteiro, e nao so cada campo isolado.
 *
 * Dois numeros validos sozinhos podem ser impossiveis juntos — e o resultado
 * seria uma agenda que nunca oferece horario nenhum, sem nenhuma mensagem de
 * erro para explicar por que.
 */
async function validarConjunto(valores: ValoresDeParametros): Promise<string | null> {
  const antecedenciaMaximaEmMinutos = valores.antecedenciaMaximaDias * 24 * 60;

  if (valores.antecedenciaMinimaMinutos >= antecedenciaMaximaEmMinutos) {
    return "A antecedência mínima ficou maior que a máxima: assim nenhuma data do calendário poderia ser reservada.";
  }

  // Janela de silencio invertida ou vazia deixaria o sistema sem NENHUMA hora
  // para mandar lembrete — e ninguem receberia aviso de reserva nenhuma, sem
  // erro aparecer em lugar nenhum.
  if (valores.mensagensHoraFinal <= valores.mensagensHoraInicial) {
    return "O horário final das mensagens automáticas precisa ser depois do inicial. Do jeito que está, nenhum lembrete poderia ser enviado.";
  }

  // A faixa de cobranca INTEGRAL dentro da faixa de graca. Se o prazo da
  // cobranca integral passasse do prazo de graca, a faixa do meio deixaria de
  // existir: a porcentagem parcial nunca seria aplicada, e NINGUEM receberia
  // erro — a equipe so veria 100% em cancelamento que devia ser de 50%.
  if (valores.cancelamentoCobrancaIntegralHoras > valores.janelaCancelamentoHoras) {
    return "O prazo da cobrança integral ficou maior que o prazo para cancelar de graça. Do jeito que está, todo cancelamento cobrado sairia por 100% e a porcentagem do meio nunca seria usada.";
  }

  // Uma sala com duracao maxima MENOR que a duracao minima nunca aceitaria
  // reserva nenhuma pelo site.
  const apertadas = await prisma.sala.findMany({
    where: {
      ativa: true,
      duracaoMaximaMinutos: { not: null, lt: valores.duracaoMinimaMinutos },
    },
    select: { nome: true, duracaoMaximaMinutos: true },
    orderBy: { ordem: "asc" },
  });

  const primeira = apertadas[0];

  if (primeira) {
    return `A duração mínima (${valores.duracaoMinimaMinutos} min) ficou maior que a duração máxima da ${primeira.nome} (${primeira.duracaoMaximaMinutos} min). Nenhum cliente conseguiria reservar essa sala.`;
  }

  return null;
}

/**
 * Grava os parametros.
 *
 * E tudo ou nada: ou os quatro valem, ou nenhum e gravado. Salvar metade
 * deixaria a agenda numa combinacao que a equipe nao escolheu.
 */
export async function salvarParametros(
  entrada: ValoresDeParametros,
): Promise<Resultado<ParametroNaTela[]>> {
  for (const parametro of PARAMETROS) {
    const erro = validarUm(parametro, entrada[parametro.chave]);

    if (erro) {
      return { ok: false, falha: { codigo: "REGRA", motivo: erro } };
    }
  }

  const erroDoConjunto = await validarConjunto(entrada);

  if (erroDoConjunto) {
    return { ok: false, falha: { codigo: "REGRA", motivo: erroDoConjunto } };
  }

  await prisma.$transaction(
    PARAMETROS.map((parametro) =>
      prisma.configuracao.update({
        where: { chave: parametro.chave },
        data: { valor: String(entrada[parametro.chave]) },
      }),
    ),
  );

  return { ok: true, dados: await lerParametros() };
}
