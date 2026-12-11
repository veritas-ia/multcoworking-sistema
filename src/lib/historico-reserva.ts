/**
 * HISTORICO DE ALTERACOES DA RESERVA.
 *
 * Cada mudanca vira uma linha guardada no campo "historicoAlteracoes".
 * O CLAUDE.md exige guardar o historico dos reagendamentos; a Fase 8
 * acrescentou a exigencia de registrar QUEM fez cada acao.
 *
 * Compatibilidade: as linhas gravadas na Fase 6 nao tem o campo "quem".
 * A leitura trata isso como "o proprio cliente" — que e o que era.
 */
import type { Prisma } from "@/generated/prisma/client";

export type AcaoDoHistorico =
  | "CRIADA"
  | "REAGENDADA"
  | "CANCELADA"
  | "EDITADA"
  /** A equipe esticou o termino porque o cliente ficou mais tempo. */
  | "ESTENDIDA"
  /**
   * A equipe mudou o status na mao: concluiu, reabriu ou desfez o
   * cancelamento. O antes e o depois ficam em "statusDe" e "statusPara" —
   * escrever isso dentro do nome da acao deixaria o historico impossivel de
   * filtrar depois.
   */
  | "STATUS"
  /**
   * A recepcao registrou o COMPLEMENTO de um recebimento: a reserva passou a
   * valer mais depois de o cliente ter pago no balcao (ficou mais tempo, ou
   * foi remarcada), e alguem recebeu a diferenca.
   *
   * Fica no historico, e nao so no caixa, porque e aqui que se explica por que
   * ha duas entradas de dinheiro para a mesma reserva.
   */
  | "COMPLEMENTO"
  /**
   * A equipe PERDOOU a taxa de um cancelamento fora do prazo.
   *
   * Acao propria, e nao um campo dentro de "CANCELADA": a dispensa acontece
   * depois, por outra pessoa, e com outro motivo. Enfiada na linha do
   * cancelamento, ela reescreveria o que ja estava registrado.
   */
  | "COBRANCA_DISPENSADA";

export type AutorDaAcao =
  | { por: "CLIENTE" }
  | { por: "ADMIN"; quemId: string | null; quemNome: string };

export type Momento = {
  salaId: string;
  inicio: string;
  fim: string;
  valor: string;
};

export type EntradaDeHistorico = AutorDaAcao & {
  /** Instante da acao, em ISO. */
  em: string;
  acao: AcaoDoHistorico;
  /** Como estava antes. */
  de?: Momento;
  /** Como ficou. So no reagendamento. */
  para?: Momento;
  /** Campos trocados numa edicao de cadastro (nome, telefone). */
  camposEditados?: string[];
  /** So em STATUS: de onde para onde. */
  statusDe?: string;
  statusPara?: string;
  /**
   * So em ESTENDIDA: quanto tempo a mais e quanto ele custou.
   *
   * Guardado aqui, e nao calculado depois, porque o preco da sala pode mudar
   * amanha. Sem isto, a equipe nao conseguiria mais explicar de onde veio a
   * diferenca numa reserva de tres meses atras.
   */
  extra?: { minutos: number; valor: string };
  /**
   * So em COMPLEMENTO: quanto foi recebido a mais e em que linha do caixa.
   *
   * E POR ESTE CAMPO QUE O SISTEMA SABE que a diferenca ja foi acertada. Sem
   * ele, a tela cobraria o mesmo complemento para sempre — e cada clique
   * criaria mais uma entrada de dinheiro que nao existe.
   */
  complemento?: { valor: string; lancamentoId: string };
  /**
   * So em CANCELADA: a conta da taxa, como ela foi feita naquele instante.
   *
   * Guarda tambem O QUE FALTAVA e QUANDO O CLIENTE PEDIU, porque os tres
   * numeros da regra (24h, 12h, 50%) sao editaveis no painel: sem isso,
   * ninguem conseguiria explicar daqui a seis meses por que aquela reserva foi
   * cobrada em 50% e outra parecida em 100%.
   *
   * Ausente quando o cancelamento foi de graca — nao ha conta para explicar.
   */
  cobranca?: {
    percentual: number;
    valor: string;
    horasQueFaltavam: number;
    pedidoEm: string;
  };
  /** So em COBRANCA_DISPENSADA: quanto deixou de ser cobrado, e por que. */
  dispensa?: { valor: string; motivo: string };
};

/** Acrescenta uma linha sem perder o que ja estava la. */
export function historicoCom(
  atual: Prisma.JsonValue,
  nova: EntradaDeHistorico,
): Prisma.InputJsonValue {
  const anterior = Array.isArray(atual) ? atual : [];
  return [...anterior, nova] as Prisma.InputJsonValue;
}

/**
 * Le o historico guardado, descartando o que estiver corrompido.
 *
 * O campo e JSON livre no banco: se alguem mexer na mao e deixar lixo, a tela
 * do painel nao pode quebrar por causa disso.
 */
export function lerHistorico(atual: Prisma.JsonValue): EntradaDeHistorico[] {
  if (!Array.isArray(atual)) {
    return [];
  }

  return atual.filter((linha): linha is EntradaDeHistorico => {
    if (typeof linha !== "object" || linha === null) {
      return false;
    }
    const candidata = linha as Partial<EntradaDeHistorico>;
    return typeof candidata.em === "string" && typeof candidata.acao === "string";
  });
}

/** Nome de quem fez a acao, pronto para a tela. */
export function autorPorExtenso(entrada: EntradaDeHistorico): string {
  if (entrada.por === "ADMIN") {
    return entrada.quemNome || "equipe";
  }
  return "cliente";
}
