/**
 * ACOES DO CLIENTE SOBRE AS PROPRIAS RESERVAS (Fase 6).
 *
 * Regras do CLAUDE.md aplicadas aqui, sempre no servidor:
 *  - o cliente so enxerga e so mexe nas reservas do telefone que ele provou;
 *  - CANCELAR E SEMPRE PERMITIDO (regra de 09/12/2026), mas dentro da janela
 *    ele e COBRADO: 50% faltando 24h ou menos, 100% faltando 12h ou menos;
 *  - REMARCAR sozinho continua exigindo estar fora dessa janela. Se remarcar
 *    fosse liberado dentro dela, a taxa nao valeria nada: bastaria empurrar a
 *    reserva para a semana seguinte e cancelar depois com folga, pagando zero;
 *  - reagendar mantem a MESMA reserva (mesmo id), muda o horario, marca
 *    REAGENDADA, guarda o historico e zera os lembretes;
 *  - cancelar libera o horario na hora (quem faz isso e o gatilho do banco).
 *
 * O codigo novo do WhatsApp NAO e conferido aqui: quem confere e a rota,
 * antes de chamar estas funcoes. Assim este arquivo cuida so da agenda.
 */
import { Prisma } from "@/generated/prisma/client";
import { StatusReserva } from "@/generated/prisma/enums";
import {
  cobrancaNaResposta,
  contarCancelamento,
  emCentavosDeReais,
  linhaDaCobranca,
  marcaDoCancelamento,
  type ContaDoCancelamento,
  type RegrasDeCancelamento,
} from "@/lib/cancelamento-cobrado";
import {
  calcularValor,
  carregarParametros,
  regrasDoCancelamento,
  validarReserva,
} from "@/lib/disponibilidade";
import { historicoCom } from "@/lib/historico-reserva";
import { prisma } from "@/lib/prisma";
import { ehConflitoDeHorario } from "@/lib/reservas";
import { minutosEntre } from "@/lib/tempo";

/** Status que ainda podem ser mexidos pelo cliente. */
const ATIVOS: readonly StatusReserva[] = [
  StatusReserva.CONFIRMADA,
  StatusReserva.REAGENDADA,
];

export type MotivoFalha =
  | "NAO_ENCONTRADA"
  | "JA_ENCERRADA"
  | "FORA_DO_PRAZO"
  | "NOVO_HORARIO_FORA_DO_PRAZO"
  | "HORARIO_TOMADO"
  | "REGRA";

export type Falha = { codigo: MotivoFalha; motivo: string };

export type ResultadoAcao<T> = { ok: true; dados: T } | { ok: false; falha: Falha };

export type ReservaNaLista = {
  id: string;
  salaId: string;
  sala: string;
  inicio: Date;
  fim: Date;
  valor: string;
  status: StatusReserva;
  /** Da para REMARCAR sozinho agora? Ja considera prazo e status. */
  podeRemarcar: boolean;
  /** Da para cancelar agora? Hoje: qualquer reserva ativa. */
  podeCancelar: boolean;
  /**
   * Quanto custa cancelar NESTE instante. Nulo = de graca.
   *
   * Vem calculado do servidor de proposito: refazer a conta no navegador poria
   * a regra em dois lugares, e um dia os dois numeros discordariam na mesma
   * tela — o cliente veria um valor antes de confirmar e outro na mensagem.
   */
  cobrancaSeCancelarAgora: { percentual: number; valor: string } | null;
};

/** Horas de antecedencia que o cliente precisa ter para REMARCAR sozinho. */
export async function janelaDeAlteracaoHoras(): Promise<number> {
  return (await carregarParametros()).janelaCancelamentoHoras;
}

function contaPara(
  reserva: { inicio: Date; valor: Prisma.Decimal },
  regras: RegrasDeCancelamento,
  pedidoEm: Date,
): ContaDoCancelamento {
  return contarCancelamento({
    inicio: reserva.inicio,
    pedidoEm,
    valorCentavos: emCentavosDeReais(reserva.valor.toFixed(2)),
    regras,
  });
}

/**
 * Falta mais do que a janela para o inicio?
 *
 * O CLAUDE.md diz "mais de 12h": exatamente 12h NAO basta. A conta e sobre o
 * INICIO da reserva, no instante universal — nao depende de fuso.
 */
export function dentroDoPrazo(
  inicio: Date,
  janelaHoras: number,
  agora: Date,
): boolean {
  return inicio.getTime() - agora.getTime() > janelaHoras * 60 * 60 * 1_000;
}

type ReservaComSala = {
  id: string;
  salaId: string;
  sala: { nome: string };
  inicio: Date;
  fim: Date;
  valor: Prisma.Decimal;
  status: StatusReserva;
};

/** Uma reserva como o site mostra, com o preco de cancelar ja calculado. */
function itemDaLista(
  reserva: ReservaComSala,
  regras: RegrasDeCancelamento,
  agora: Date,
): ReservaNaLista {
  const ativa = ATIVOS.includes(reserva.status);
  const conta = contaPara(reserva, regras, agora);
  const cobra = ativa && conta.faixa !== "LIVRE";

  return {
    id: reserva.id,
    salaId: reserva.salaId,
    sala: reserva.sala.nome,
    inicio: reserva.inicio,
    fim: reserva.fim,
    valor: reserva.valor.toFixed(2),
    status: reserva.status,
    podeRemarcar: ativa && dentroDoPrazo(reserva.inicio, regras.horasParaCancelarDeGraca, agora),
    podeCancelar: ativa,
    cobrancaSeCancelarAgora: cobra
      ? { percentual: conta.percentual, valor: (conta.valorCentavos / 100).toFixed(2) }
      : null,
  };
}

/**
 * As reservas do telefone: futuras ativas primeiro (da mais proxima para a
 * mais distante), depois o historico (mais recente primeiro).
 *
 * O telefone vem SEMPRE da sessao de quem chamou. Nao existe jeito de pedir
 * as reservas de outra pessoa: nao ha parametro para isso.
 */
export async function listarDoTelefone(telefone: string): Promise<{
  futuras: ReservaNaLista[];
  historico: ReservaNaLista[];
  janelaHoras: number;
  /** Os tres numeros do cancelamento, para o texto da politica na tela. */
  regras: RegrasDeCancelamento;
}> {
  const agora = new Date();
  const regras = await regrasDoCancelamento();
  const janelaHoras = regras.horasParaCancelarDeGraca;

  const reservas = await prisma.reserva.findMany({
    where: { telefone },
    include: { sala: { select: { nome: true } } },
    orderBy: { inicio: "asc" },
  });

  const futuras: ReservaNaLista[] = [];
  const historico: ReservaNaLista[] = [];

  for (const reserva of reservas) {
    const ativa = ATIVOS.includes(reserva.status);
    const item = itemDaLista(reserva, regras, agora);

    if (ativa && reserva.inicio > agora) {
      futuras.push(item);
    } else {
      historico.push(item);
    }
  }

  // Historico ao contrario: o que terminou por ultimo aparece primeiro.
  historico.reverse();

  return { futuras, historico, janelaHoras, regras };
}

type ReservaDoCliente = Prisma.ReservaGetPayload<{
  include: { sala: { select: { nome: true } } };
}>;

/**
 * Busca a reserva garantindo que ela e de quem esta pedindo.
 *
 * Reserva inexistente e reserva de outra pessoa devolvem EXATAMENTE a mesma
 * resposta. Se fossem diferentes, daria para descobrir quais identificadores
 * existem testando um por um.
 */
async function buscarDoDono(
  reservaId: string,
  telefone: string,
): Promise<ReservaDoCliente | null> {
  const reserva = await prisma.reserva.findUnique({
    where: { id: reservaId },
    include: { sala: { select: { nome: true } } },
  });

  if (!reserva || reserva.telefone !== telefone) {
    return null;
  }

  return reserva;
}

const NAO_ENCONTRADA: Falha = {
  codigo: "NAO_ENCONTRADA",
  motivo: "Reserva não encontrada.",
};

/** Confere dono e status — a checagem comum das duas acoes. */
async function reservaAtivaDoDono(
  reservaId: string,
  telefone: string,
): Promise<ResultadoAcao<ReservaDoCliente>> {
  const reserva = await buscarDoDono(reservaId, telefone);

  if (!reserva) {
    return { ok: false, falha: NAO_ENCONTRADA };
  }

  if (!ATIVOS.includes(reserva.status)) {
    return {
      ok: false,
      falha: {
        codigo: "JA_ENCERRADA",
        motivo:
          reserva.status === StatusReserva.CANCELADA
            ? "Esta reserva já foi cancelada."
            : "Esta reserva já foi concluída.",
      },
    };
  }

  return { ok: true, dados: reserva };
}

/**
 * Confere dono, status E PRAZO — a checagem do REMARCAR, so dele.
 *
 * Cancelar NAO passa mais por aqui (regra de 09/12/2026): o cliente cancela a
 * qualquer hora, pagando. Remarcar continua preso ao prazo, e e o que impede a
 * fuga da taxa: sem isso, bastaria empurrar a reserva para longe e cancelar
 * depois com folga.
 */
async function reservaRemarcavel(
  reservaId: string,
  telefone: string,
): Promise<ResultadoAcao<{ reserva: ReservaDoCliente; janelaHoras: number }>> {
  const ativa = await reservaAtivaDoDono(reservaId, telefone);

  if (!ativa.ok) {
    return ativa;
  }

  const reserva = ativa.dados;
  const janelaHoras = await janelaDeAlteracaoHoras();

  if (!dentroDoPrazo(reserva.inicio, janelaHoras, new Date())) {
    return {
      ok: false,
      falha: {
        codigo: "FORA_DO_PRAZO",
        motivo: `Faltam menos de ${janelaHoras} horas para o início, então não dá mais para remarcar sozinho. Você pode cancelar aqui mesmo, ou falar com a recepção pelo WhatsApp.`,
      },
    };
  }

  return { ok: true, dados: { reserva, janelaHoras } };
}

// -----------------------------------------------------------------------------
// Cancelar
// -----------------------------------------------------------------------------

export type ReservaCancelada = {
  id: string;
  sala: string;
  inicio: Date;
  fim: Date;
  nomeCliente: string;
  /** A taxa cobrada por este cancelamento. Nulo = foi de graca. */
  cobranca: { percentual: number; valor: string } | null;
};

/**
 * Cancela a reserva. SEM PRAZO desde 09/12/2026 — o cliente cancela a qualquer
 * hora, inclusive na hora da reserva. O que muda e o que ele paga.
 *
 * O valor da RESERVA nao e recalculado: cancelamento nao mexe em preco. A taxa
 * sai do valor JA CONGELADO nela, e congela tambem.
 *
 * O horario e liberado na mesma transacao pelo gatilho do PostgreSQL, que
 * apaga a linha de ocupacao assim que o status deixa de ser ativo. Isso vale
 * para o cancelamento cobrado tambem: a taxa nao segura o horario, e o dono
 * confirmou que outro cliente pegar aquela hora "nao esta tendo problema".
 */
export async function cancelarReserva(entrada: {
  reservaId: string;
  telefone: string;
}): Promise<ResultadoAcao<ReservaCancelada>> {
  const conferencia = await reservaAtivaDoDono(entrada.reservaId, entrada.telefone);

  if (!conferencia.ok) {
    return conferencia;
  }

  const reserva = conferencia.dados;
  const agora = new Date();

  // QUEM CANCELA AQUI E O PROPRIO CLIENTE: o pedido E agora. A hora informada
  // a mao existe so na recepcao (ver `cancelarComoAdmin`).
  const conta = contaPara(reserva, await regrasDoCancelamento(), agora);

  await prisma.reserva.update({
    where: { id: reserva.id },
    data: {
      status: StatusReserva.CANCELADA,
      canceladoEm: agora,
      ...marcaDoCancelamento(agora, conta),
      historicoAlteracoes: historicoCom(reserva.historicoAlteracoes, {
        em: agora.toISOString(),
        acao: "CANCELADA",
        por: "CLIENTE",
        de: {
          salaId: reserva.salaId,
          inicio: reserva.inicio.toISOString(),
          fim: reserva.fim.toISOString(),
          valor: reserva.valor.toFixed(2),
        },
        ...linhaDaCobranca(conta, agora),
      }),
    },
  });

  return {
    ok: true,
    dados: {
      id: reserva.id,
      sala: reserva.sala.nome,
      inicio: reserva.inicio,
      fim: reserva.fim,
      nomeCliente: reserva.nomeCliente,
      cobranca: cobrancaNaResposta(conta),
    },
  };
}

// -----------------------------------------------------------------------------
// Reagendar
// -----------------------------------------------------------------------------

export type ReservaReagendada = {
  id: string;
  sala: string;
  inicio: Date;
  fim: Date;
  /** Valor RECALCULADO com o preco atual da sala. */
  valor: string;
  nomeCliente: string;
};

/**
 * Move a reserva para outro horario, podendo trocar de sala.
 *
 * Continua sendo a MESMA reserva (mesmo id), agora marcada como REAGENDADA.
 *
 * Sobre o valor: e recalculado com o preco ATUAL da sala. A regra do "valor
 * congelado" do CLAUDE.md protege quem NAO mexeu na reserva contra aumento de
 * preco; quem remarca — trocando de sala ou de duracao — esta fazendo um
 * acordo novo. (Decisao confirmada com o dono do projeto na Fase 6.)
 */
export async function reagendarReserva(entrada: {
  reservaId: string;
  telefone: string;
  salaId: string;
  inicio: Date;
  fim: Date;
}): Promise<ResultadoAcao<ReservaReagendada>> {
  const conferencia = await reservaRemarcavel(entrada.reservaId, entrada.telefone);

  if (!conferencia.ok) {
    return conferencia;
  }

  const { reserva, janelaHoras } = conferencia.dados;

  // O horario NOVO tambem precisa estar a mais de 12h — regra do CLAUDE.md.
  if (!dentroDoPrazo(entrada.inicio, janelaHoras, new Date())) {
    return {
      ok: false,
      falha: {
        codigo: "NOVO_HORARIO_FORA_DO_PRAZO",
        motivo: `O novo horário também precisa estar a mais de ${janelaHoras} horas de agora.`,
      },
    };
  }

  // A propria reserva nao pode contar como horario ocupado, senao ela
  // brigaria consigo mesma ao andar poucos minutos.
  const validacao = await validarReserva({
    salaId: entrada.salaId,
    inicio: entrada.inicio,
    fim: entrada.fim,
    ignorarReservaId: reserva.id,
    pessoas: reserva.pessoas,
  });

  if (!validacao.valido) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo: validacao.motivo ?? "Este horário não está disponível.",
      },
    };
  }

  // O numero de pessoas viaja com a reserva: remarcar nao e ocasiao de
  // perguntar de novo, e sem ele o preco de grupo sumiria no reagendamento.
  const valor = await calcularValor(entrada.salaId, entrada.inicio, entrada.fim, {
    pessoas: reserva.pessoas,
  });
  const agora = new Date();

  try {
    await prisma.reserva.update({
      where: { id: reserva.id },
      data: {
        salaId: entrada.salaId,
        inicio: entrada.inicio,
        fim: entrada.fim,
        duracaoMinutos: minutosEntre(entrada.inicio, entrada.fim),
        valor,
        status: StatusReserva.REAGENDADA,
        // Lembretes zerados: eles passam a valer para o horario novo.
        lembrete13hEnviadoEm: null,
        lembrete3hEnviadoEm: null,
        lembrete13hNaoAplicavel: false,
        // A avaliacao tambem recomeca: ela vale para o NOVO termino.
        avaliacaoEnviadaEm: null,
        avaliacaoNaoAplicavel: false,
        lembrete3hNaoAplicavel: false,
        historicoAlteracoes: historicoCom(reserva.historicoAlteracoes, {
          em: agora.toISOString(),
          acao: "REAGENDADA",
          por: "CLIENTE",
          de: {
            salaId: reserva.salaId,
            inicio: reserva.inicio.toISOString(),
            fim: reserva.fim.toISOString(),
            valor: reserva.valor.toFixed(2),
          },
          para: {
            salaId: entrada.salaId,
            inicio: entrada.inicio.toISOString(),
            fim: entrada.fim.toISOString(),
            valor: valor.toFixed(2),
          },
        }),
      },
    });
  } catch (erro: unknown) {
    if (ehConflitoDeHorario(erro)) {
      return {
        ok: false,
        falha: {
          codigo: "HORARIO_TOMADO",
          motivo: "Este horário acabou de ser reservado. Escolha outro, por favor.",
        },
      };
    }
    throw erro;
  }

  const sala = await prisma.sala.findUnique({
    where: { id: entrada.salaId },
    select: { nome: true },
  });

  return {
    ok: true,
    dados: {
      id: reserva.id,
      sala: sala?.nome ?? "",
      inicio: entrada.inicio,
      fim: entrada.fim,
      valor: valor.toFixed(2),
      nomeCliente: reserva.nomeCliente,
    },
  };
}

/**
 * Esta reserva e mesmo deste telefone?
 *
 * Usada pelas rotas de grade no reagendamento. E preciso conferir o dono
 * ANTES de ignorar a reserva na grade: sem isso, qualquer pessoa poderia
 * mandar um identificador qualquer e, vendo um horario "abrir", descobrir
 * a que reserva aquele identificador pertence.
 */
export async function ehDonoDaReserva(
  reservaId: string,
  telefone: string,
): Promise<boolean> {
  const reserva = await prisma.reserva.findUnique({
    where: { id: reservaId },
    select: { telefone: true },
  });

  return reserva?.telefone === telefone;
}
