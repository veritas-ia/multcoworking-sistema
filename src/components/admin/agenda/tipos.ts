/** O que a agenda do painel troca com o servidor. */

/*
 * O TIPO DA CONFERENCIA VEM DO SERVIDOR, importado, e nao copiado aqui ao
 * lado dos outros: e conta de dinheiro, e uma copia que envelhecesse deixaria
 * a tela mostrando um campo que o servidor nao manda mais — sem erro nenhum.
 * "import type" e apagado na compilacao, entao nada de lib vai para o
 * navegador.
 */
import type { ConferenciaDoCaixa } from "@/lib/caixa-da-reserva";

export type { ConferenciaDoCaixa };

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
  /** So em BLOQUEIO. */
  motivo?: string | null;
};

export type EntradaDeHistorico = {
  em: string;
  acao: "CRIADA" | "REAGENDADA" | "CANCELADA" | "EDITADA";
  por: "CLIENTE" | "ADMIN";
  quemNome?: string;
  de?: { salaId: string; inicio: string; fim: string; valor: string };
  para?: { salaId: string; inicio: string; fim: string; valor: string };
  camposEditados?: string[];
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
  historico: EntradaDeHistorico[];
};

export type Visao = "dia" | "semana" | "mes";

export const VISOES: { chave: Visao; rotulo: string }[] = [
  { chave: "dia", rotulo: "Dia" },
  { chave: "semana", rotulo: "Semana" },
  { chave: "mes", rotulo: "Mês" },
];
