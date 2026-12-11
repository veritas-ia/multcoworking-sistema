/** O que a agenda do painel troca com o servidor. */

/*
 * O TIPO DA CONFERENCIA VEM DO SERVIDOR, importado, e nao copiado aqui ao
 * lado dos outros: e conta de dinheiro, e uma copia que envelhecesse deixaria
 * a tela mostrando um campo que o servidor nao manda mais — sem erro nenhum.
 * "import type" e apagado na compilacao, entao nada de lib vai para o
 * navegador.
 */
import type { ConferenciaDoCaixa } from "@/lib/caixa-da-reserva";
/*
 * O mesmo motivo do tipo acima: a cobranca do cancelamento e conta de
 * dinheiro, montada no servidor (inclusive a frase que a agenda mostra). Uma
 * copia aqui envelheceria calada.
 */
import type {
  CancelamentoNaTela,
  RegrasDeCancelamento,
} from "@/lib/cancelamento-cobrado";

export type { CancelamentoNaTela, ConferenciaDoCaixa, RegrasDeCancelamento };

export type ItemDaAgenda = {
  tipo: "RESERVA" | "BLOQUEIO";
  id: string;
  salaId: string;
  sala: string;
  /** Cor da sala na agenda, "#RRGGBB". */
  cor: string;
  /** "AAAA-MM-DD" no relogio de Sao Paulo. */
  data: string;
  inicio: string;
  fim: string;
  inicioIso: string;
  fimIso: string;
  /** So em RESERVA. */
  status?: string;
  origem?: string;
  nomeCliente?: string;
  telefone?: string;
  valor?: string;
  /** Preenchido quando a reserva faz parte de uma serie recorrente. */
  recorrenciaId?: string | null;
  /**
   * A cobranca do cancelamento. NULO tambem quando o cancelamento foi de
   * graca — e e por isso que ele basta para a tela decidir o que mostrar:
   * cobrado fica em vermelho, de graca sai da vista.
   */
  cancelamento?: CancelamentoNaTela | null;
  /** So em BLOQUEIO. */
  motivo?: string | null;
};

export type EntradaDeHistorico = {
  em: string;
  acao:
    | "CRIADA"
    | "REAGENDADA"
    | "CANCELADA"
    | "EDITADA"
    | "ESTENDIDA"
    | "STATUS"
    | "COMPLEMENTO"
    | "COBRANCA_DISPENSADA";
  por: "CLIENTE" | "ADMIN";
  quemNome?: string;
  de?: { salaId: string; inicio: string; fim: string; valor: string };
  para?: { salaId: string; inicio: string; fim: string; valor: string };
  camposEditados?: string[];
  /** So em CANCELADA, e so quando houve cobranca. */
  cobranca?: {
    percentual: number;
    valor: string;
    horasQueFaltavam: number;
    pedidoEm: string;
  };
  /** So em COBRANCA_DISPENSADA. */
  dispensa?: { valor: string; motivo: string };
};

export type ResumoDaSerie = {
  id: string;
  sala: string;
  nomeCliente: string;
  inicio: string;
  fim: string;
  dataInicio: string;
  dataFim: string;
  ativa: boolean;
  /** "toda terça e quarta", "a última sexta de cada mês"... */
  resumo: string;
  total: number;
  futurasAtivas: number;
};

export type ReservaDetalhada = {
  id: string;
  salaId: string;
  sala: string;
  /** Cor da sala na agenda, "#RRGGBB". */
  cor: string;
  nomeCliente: string;
  telefone: string;
  data: string;
  inicio: string;
  fim: string;
  duracaoMinutos: number;
  valor: string;
  status: string;
  origem: string;
  criadoEm: string;
  canceladoEm: string | null;
  recorrenciaId: string | null;
  /** Se o término já passou. Vem do SERVIDOR — a tela não refaz conta de fuso. */
  jaTerminou: boolean;
  /**
   * O recebimento no balcão, quando houve (Fase 16, Parte B).
   *
   * NULO é o normal, e não falta de informação: a maioria das reservas é de
   * mensalista, que paga no fim do mês pelo demonstrativo. Marcar aqui também
   * contaria o mesmo dinheiro duas vezes.
   */
  recebimento: {
    lancamentoId: string;
    valor: string;
    pagoEm: string | null;
    formaPagamento: string | null;
  } | null;
  /**
   * O CAIXA CONCORDA COM A RESERVA? (01/12/2026)
   *
   * NULO é o normal: ou não houve recebimento no balcão, ou o que entrou é
   * exatamente o que a reserva vale hoje. Vindo preenchido, a reserva mudou
   * depois de paga — esticou, foi remarcada ou foi cancelada.
   *
   * Calculado no SERVIDOR, com o motivo já escrito: é conta de dinheiro, e
   * refeita aqui ela viveria em dois lugares.
   */
  conferenciaDoCaixa: ConferenciaDoCaixa | null;
  /** A cobranca do cancelamento, quando ha uma. Ver ItemDaAgenda. */
  cancelamento: CancelamentoNaTela | null;
  /**
   * OS INGREDIENTES DA CONTA, para a tela mostrar quanto custaria cancelar
   * antes de confirmar — e refazer a conta quando a recepção informa a hora
   * em que o cliente PEDIU. Nulo quando a reserva não está ativa.
   *
   * Não é um valor pronto de propósito: a tela chama a mesma função do
   * servidor (`contarCancelamento`), em vez de ter uma segunda versão da
   * regra. Quem grava continua sendo o servidor.
   */
  previaDoCancelamento: {
    inicioEm: string;
    valorCentavos: number;
    regras: RegrasDeCancelamento;
  } | null;
  historico: EntradaDeHistorico[];
};

export type Visao = "dia" | "semana" | "mes";

export const VISOES: { chave: Visao; rotulo: string }[] = [
  { chave: "dia", rotulo: "Dia" },
  { chave: "semana", rotulo: "Semana" },
  { chave: "mes", rotulo: "Mês" },
];
