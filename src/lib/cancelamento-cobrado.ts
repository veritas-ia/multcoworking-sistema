/**
 * CANCELAMENTO COBRADO — a conta (regra aprovada pelo dono em 09/12/2026).
 *
 * O cliente passou a poder cancelar A QUALQUER HORA, inclusive na hora da
 * reserva. O que ele paga depende de quanto faltava quando PEDIU:
 *
 *   mais de 24h antes ......... nada
 *   24h ou menos, acima de 12h . 50% do valor
 *   12h ou menos ............... 100% do valor
 *
 * Este arquivo e PURO de proposito: nao le banco, nao escreve, nao conhece
 * Prisma. Entra o instante do pedido, o inicio da reserva, o valor congelado e
 * os tres numeros do painel; sai o que cobrar. Assim a conta tem teste direto,
 * sem subir banco, e e a MESMA nas tres portas que cancelam (site, recepcao e
 * serie recorrente) — tres contas parecidas em tres arquivos e como comecam
 * dois numeros que discordam na mesma tela.
 *
 * O VALOR NUNCA VEM DA TELA. As rotas recebem no maximo o instante do pedido;
 * quem multiplica e o servidor, a partir do valor JA CONGELADO na reserva.
 * Aceitar um numero de quem chama devolveria o total digitado sem conferencia
 * — a doenca dos R$ 70 cobrados a mais na planilha da Toca.
 */

import type { EntradaDeHistorico } from "@/lib/historico-reserva";

/** As tres faixas. LIVRE e a unica que nao gera cobranca. */
export type FaixaDeCancelamento = "LIVRE" | "PARCIAL" | "INTEGRAL";

/**
 * Os tres numeros, editaveis em Configuracoes -> Parametros.
 *
 * `horasParaCancelarDeGraca` e o MESMO parametro que diz ate quando o cliente
 * remarca sozinho (`janelaCancelamentoHoras`), e isso e de proposito: se os
 * dois fossem independentes, a equipe poderia configurar uma janela em que
 * cancelar custa 50% mas remarcar continua de graca — e o cliente escaparia da
 * taxa remarcando para longe e cancelando depois com folga.
 */
export type RegrasDeCancelamento = {
  /** Acima disso, de graca. Hoje 24. */
  horasParaCancelarDeGraca: number;
  /** Dentro disso, 100%. Hoje 12. */
  horasParaCobrancaIntegral: number;
  /** Entre as duas faixas. Hoje 50. */
  percentualParcial: number;
};

export type ContaDoCancelamento = {
  faixa: FaixaDeCancelamento;
  /** 0 na faixa livre; 50 ou 100 nas outras (o numero vem do painel). */
  percentual: number;
  /**
   * Quanto faltava para o inicio, em horas, com uma casa decimal.
   *
   * NEGATIVO quando o pedido chegou depois de a reserva comecar — e um caso
   * real (a pessoa nao apareceu e avisou depois), e esconder o sinal faria a
   * tela dizer "faltavam 0 h" para quem avisou com duas horas de atraso.
   */
  horasQueFaltavam: number;
  /** O que cobrar, em centavos. Zero na faixa livre. */
  valorCentavos: number;
};

const UMA_HORA = 60 * 60 * 1_000;

/**
 * "40.00" -> 4000.
 *
 * Em centavos porque toda conta de dinheiro deste sistema e em centavos: 50%
 * em ponto flutuante acumula diferenca, e a taxa precisa bater com o que o
 * demonstrativo soma depois.
 */
export function emCentavosDeReais(valor: string): number {
  return Math.round(Number(valor) * 100);
}

/**
 * A FRONTEIRA E FECHADA DO LADO DA COBRANCA, nas duas pontas.
 *
 * Exatamente 24h de antecedencia JA cobra os 50%, e exatamente 12h JA cobra os
 * 100%. E a mesma convencao que o resto do sistema ja usava para esta janela
 * ("mais de 12h" em `dentroDoPrazo`): o cliente precisa estar ACIMA do prazo,
 * nao em cima dele. Um `>=` aqui deixaria o caso de fronteira cair no lado mais
 * barato, e a diferenca apareceria so no extrato de alguem.
 */
export function contarCancelamento(entrada: {
  inicio: Date;
  pedidoEm: Date;
  /** O valor JA CONGELADO na reserva, em centavos. */
  valorCentavos: number;
  regras: RegrasDeCancelamento;
}): ContaDoCancelamento {
  const { regras } = entrada;
  const faltamMs = entrada.inicio.getTime() - entrada.pedidoEm.getTime();
  const horasQueFaltavam = Math.round((faltamMs / UMA_HORA) * 10) / 10;

  if (faltamMs > regras.horasParaCancelarDeGraca * UMA_HORA) {
    return { faixa: "LIVRE", percentual: 0, horasQueFaltavam, valorCentavos: 0 };
  }

  const integral = faltamMs <= regras.horasParaCobrancaIntegral * UMA_HORA;
  const percentual = integral ? 100 : regras.percentualParcial;

  return {
    faixa: integral ? "INTEGRAL" : "PARCIAL",
    percentual,
    horasQueFaltavam,
    // Arredonda UMA vez, no fim, como o resto do dinheiro deste sistema:
    // 50% de R$ 33,33 da 1666,5 centavos, que viram 1667.
    valorCentavos: Math.round((entrada.valorCentavos * percentual) / 100),
  };
}

/**
 * O que gravar na reserva. Nulo nos tres campos = nada a cobrar.
 *
 * A faixa LIVRE grava apenas o instante do pedido: ele e a prova de que a conta
 * FOI feita e deu zero. Sem ele, a reserva cancelada de graca ficaria
 * indistinguivel das 43 que foram canceladas antes desta regra existir.
 */
export type MarcaDoCancelamento = {
  cancelamentoPedidoEm: Date;
  cancelamentoPercentual: number | null;
  /** Em reais com duas casas, como a coluna `valor` da reserva. */
  cancelamentoValor: string | null;
};

export function marcaDoCancelamento(
  pedidoEm: Date,
  conta: ContaDoCancelamento,
): MarcaDoCancelamento {
  if (conta.faixa === "LIVRE") {
    return {
      cancelamentoPedidoEm: pedidoEm,
      cancelamentoPercentual: null,
      cancelamentoValor: null,
    };
  }

  return {
    cancelamentoPedidoEm: pedidoEm,
    cancelamentoPercentual: conta.percentual,
    cancelamentoValor: (conta.valorCentavos / 100).toFixed(2),
  };
}

/**
 * O instante do pedido, quando quem cancela e a RECEPCAO.
 *
 * Decisao do dono (11/12/2026): a atendente informa QUANDO A CLIENTE PEDIU, e o
 * sistema faz a conta sozinho. O caso que obrigou isso e semanal: a cliente
 * manda mensagem as 10h de segunda pedindo para desmarcar a reserva de terca as
 * 18h (faltavam 32h, sem cobranca), e a recepcao so processa no sistema as 16h
 * de terca. Carimbando a hora do SISTEMA, quem fez tudo certo pagaria 100%.
 *
 * Duas recusas, e as duas sao sobre dado impossivel, nao sobre regra comercial:
 *   - no FUTURO: ninguem pediu ainda;
 *   - antes de a reserva EXISTIR: nao se pede o cancelamento de algo que nao
 *     foi marcado. Sem essa, um erro de digitacao no ano ("2025") viraria uma
 *     antecedencia gigante e a cobranca desapareceria, sem erro nenhum.
 */
export type RecusaDoPedido = { motivo: string } | null;

export function recusaDoInstanteDoPedido(entrada: {
  pedidoEm: Date;
  criadoEm: Date;
  agora: Date;
}): RecusaDoPedido {
  if (Number.isNaN(entrada.pedidoEm.getTime())) {
    return { motivo: "Não entendi a data e a hora do pedido de cancelamento." };
  }

  if (entrada.pedidoEm.getTime() > entrada.agora.getTime()) {
    return {
      motivo:
        "A hora do pedido está no futuro. Informe quando o cliente pediu o cancelamento, ou deixe em branco para usar agora.",
    };
  }

  if (entrada.pedidoEm.getTime() < entrada.criadoEm.getTime()) {
    return {
      motivo:
        "A hora do pedido é anterior à criação da reserva. Confira o dia — o cliente não pode ter pedido antes de reservar.",
    };
  }

  return null;
}

/**
 * O pedaco "cobranca" da linha do historico. Vazio quando foi de graca: nao ha
 * conta para explicar, e uma cobranca de zero no historico faria a equipe
 * procurar um valor que nunca existiu.
 */
export function linhaDaCobranca(
  conta: ContaDoCancelamento,
  pedidoEm: Date,
): { cobranca?: EntradaDeHistorico["cobranca"] } {
  if (conta.faixa === "LIVRE") {
    return {};
  }

  return {
    cobranca: {
      percentual: conta.percentual,
      valor: (conta.valorCentavos / 100).toFixed(2),
      horasQueFaltavam: conta.horasQueFaltavam,
      pedidoEm: pedidoEm.toISOString(),
    },
  };
}

/** A taxa como a tela recebe. Nulo = de graca. */
export function cobrancaNaResposta(
  conta: ContaDoCancelamento,
): { percentual: number; valor: string; horasQueFaltavam: number } | null {
  if (conta.faixa === "LIVRE") {
    return null;
  }

  return {
    percentual: conta.percentual,
    valor: (conta.valorCentavos / 100).toFixed(2),
    horasQueFaltavam: conta.horasQueFaltavam,
  };
}

/** "R$ 20,00 (50% de R$ 40,00)" — a quebra que a equipe le na tela. */
export function cobrancaPorExtenso(entrada: {
  percentual: number;
  valorCentavos: number;
  valorDaReservaCentavos: number;
}): string {
  const dinheiro = (centavos: number): string =>
    `R$ ${(centavos / 100).toFixed(2).replace(".", ",")}`;

  return (
    `${dinheiro(entrada.valorCentavos)} ` +
    `(${entrada.percentual}% de ${dinheiro(entrada.valorDaReservaCentavos)})`
  );
}

/** "faltando 11 h" / "faltando 30 min" / "2 h DEPOIS do início". */
export function antecedenciaPorExtenso(horas: number): string {
  if (horas < 0) {
    return `${porExtenso(Math.abs(horas))} depois do início`;
  }

  return `faltando ${porExtenso(horas)}`;
}

function porExtenso(horas: number): string {
  if (horas < 1) {
    return `${Math.round(horas * 60)} min`;
  }

  const texto = Number.isInteger(horas) ? String(horas) : horas.toFixed(1).replace(".", ",");

  return `${texto} h`;
}

// -----------------------------------------------------------------------------
// O que a AGENDA mostra
// -----------------------------------------------------------------------------

/**
 * A cobranca de um cancelamento, pronta para a tela.
 *
 * NULO quando nao ha cobranca — e sao dois casos diferentes que a agenda trata
 * igual: o cancelamento feito com folga (de graca, por isso SOME da vista, a
 * pedido do dono) e as 43 reservas canceladas antes desta regra existir.
 */
export type CancelamentoNaTela = {
  /** Quando o CLIENTE pediu, em ISO. */
  pedidoEm: string;
  /** Quanto faltava, em horas. Negativo = pediu depois de a reserva comecar. */
  horasQueFaltavam: number;
  percentual: number;
  valor: string;
  /** Quando a equipe perdoou. Nulo = a cobranca vale. */
  dispensadoEm: string | null;
  /**
   * A frase da agenda, JA MONTADA NO SERVIDOR.
   *
   * O dono pediu a hora do cancelamento "para a gente poder fazer a conta". Se
   * o sistema sabe o valor e a hora, quem faz a conta e ele: nenhum total
   * deste projeto e digitado nem somado de cabeca.
   */
  resumo: string;
};

/** Aceita o Decimal do Prisma sem precisar conhece-lo. */
type ValorGravado = { toFixed(casas: number): string };

export function cancelamentoNaTela(reserva: {
  inicio: Date;
  cancelamentoPedidoEm: Date | null;
  cancelamentoPercentual: number | null;
  cancelamentoValor: ValorGravado | null;
  cancelamentoDispensadoEm: Date | null;
}): CancelamentoNaTela | null {
  const { cancelamentoPedidoEm: pedidoEm, cancelamentoValor: valor } = reserva;

  if (!pedidoEm || !valor || reserva.cancelamentoPercentual === null) {
    return null;
  }

  const horasQueFaltavam =
    Math.round(((reserva.inicio.getTime() - pedidoEm.getTime()) / UMA_HORA) * 10) / 10;
  const dispensado = reserva.cancelamentoDispensadoEm !== null;
  const emReais = `R$ ${valor.toFixed(2).replace(".", ",")}`;

  return {
    pedidoEm: pedidoEm.toISOString(),
    horasQueFaltavam,
    percentual: reserva.cancelamentoPercentual,
    valor: valor.toFixed(2),
    dispensadoEm: reserva.cancelamentoDispensadoEm?.toISOString() ?? null,
    resumo: dispensado
      ? `cancelada ${antecedenciaPorExtenso(horasQueFaltavam)} · cobrança de ${emReais} DISPENSADA`
      : `cancelada ${antecedenciaPorExtenso(horasQueFaltavam)} · cobrar ${emReais} (${reserva.cancelamentoPercentual}%)`,
  };
}
