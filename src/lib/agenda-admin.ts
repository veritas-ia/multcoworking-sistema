/**
 * AGENDA DA RECEPCAO (Fase 8).
 *
 * O que muda em relacao ao cliente do site:
 *  - a recepcao NAO tem limite de 3 reservas por telefone;
 *  - NAO precisa de codigo do WhatsApp;
 *  - pode lancar no passado, sem antecedencia minima e com qualquer duracao;
 *  - pode cancelar e reagendar DENTRO das 12h.
 *
 * O que continua igual para todo mundo, sem excecao:
 *  - nao sobrepor reservas na mesma sala;
 *  - respeitar os 30 min de intervalo entre reservas;
 *  - respeitar o expediente do dia.
 * Essas tres sao integridade da agenda, nao politica comercial — e a ultima
 * palavra sobre elas e do proprio PostgreSQL (travas da Fase 2).
 *
 * Toda acao daqui grava no historico QUEM fez e QUANDO.
 */
import { Prisma } from "@/generated/prisma/client";
import { OrigemReserva, StatusReserva } from "@/generated/prisma/enums";
import { registrarAcao, TipoDeAcao } from "@/lib/acoes";
import {
  cancelamentoNaTela,
  cobrancaNaResposta,
  contarCancelamento,
  emCentavosDeReais,
  linhaDaCobranca,
  marcaDoCancelamento,
  recusaDoInstanteDoPedido,
  type CancelamentoNaTela,
} from "@/lib/cancelamento-cobrado";
import { garantirCliente, TelefoneDeOutroCliente } from "@/lib/clientes";
import {
  calcularValor,
  regrasDoCancelamento,
  validarReserva,
  type ResultadoValidacao,
} from "@/lib/disponibilidade";
import { historicoCom, type Momento } from "@/lib/historico-reserva";
import {
  empresaEscolhidaEhValida,
  lembrarEmpresaDoTelefone,
} from "@/lib/empresas";
import { recusaDaProfissao } from "@/lib/profissoes";
import { BLOCO_MINUTOS, type CategoriaReserva } from "@/lib/precos";
import { prisma } from "@/lib/prisma";
import { ehConflitoDeHorario } from "@/lib/reservas";
import { dataLocalDe, horaLocalDe, minutosEntre } from "@/lib/tempo";

/** Quem esta operando o painel. Vai para o historico de cada acao. */
export type Operador = { id: string; nome: string };

export type FalhaAdmin =
  | { codigo: "NAO_ENCONTRADA"; motivo: string }
  | { codigo: "JA_ENCERRADA"; motivo: string }
  | { codigo: "HORARIO_TOMADO"; motivo: string }
  | { codigo: "REGRA"; motivo: string };

export type Resultado<T> = { ok: true; dados: T } | { ok: false; falha: FalhaAdmin };

const ATIVOS: readonly StatusReserva[] = [
  StatusReserva.CONFIRMADA,
  StatusReserva.REAGENDADA,
];

/**
 * Traduz a recusa do motor numa falha do painel.
 *
 * Choque de horario nao e "regra quebrada", e CONFLITO com o que ja existe na
 * agenda — merece 409 e a mesma mensagem que a area publica usa. Achatar tudo
 * em 422 faria a tela dizer "horario invalido" quando o certo e "alguem chegou
 * antes".
 */
function falhaDaValidacao(validacao: ResultadoValidacao): FalhaAdmin {
  const motivo = validacao.motivo ?? "Horário inválido.";

  if (
    validacao.codigo === "HORARIO_OCUPADO" ||
    validacao.codigo === "INTERVALO_ENTRE_RESERVAS"
  ) {
    return { codigo: "HORARIO_TOMADO", motivo };
  }

  return { codigo: "REGRA", motivo };
}

function momentoDe(reserva: {
  salaId: string;
  inicio: Date;
  fim: Date;
  valor: Prisma.Decimal;
}): Momento {
  return {
    salaId: reserva.salaId,
    inicio: reserva.inicio.toISOString(),
    fim: reserva.fim.toISOString(),
    valor: reserva.valor.toFixed(2),
  };
}

// -----------------------------------------------------------------------------
// Leitura da agenda
// -----------------------------------------------------------------------------

export type ReservaNaAgenda = {
  tipo: "RESERVA";
  id: string;
  salaId: string;
  sala: string;
  /** Cor da sala na agenda, "#RRGGBB". */
  cor: string;
  inicio: Date;
  fim: Date;
  status: StatusReserva;
  origem: OrigemReserva;
  nomeCliente: string;
  /** Telefone COMPLETO. Isto e area protegida — o CLAUDE.md permite aqui. */
  telefone: string;
  valor: string;
  /** Preenchido quando a reserva veio de uma serie recorrente. */
  recorrenciaId: string | null;
  /**
   * A COBRANCA do cancelamento, quando ha uma (09/12/2026).
   *
   * NULO em tudo que nao foi cancelado, no cancelamento feito com folga e nas
   * reservas canceladas antes da regra. E este campo que a tela usa para
   * decidir: cancelamento cobrado FICA EM VERMELHO na agenda, com a hora e o
   * valor; o de graca SOME da vista, a pedido do dono.
   */
  cancelamento: CancelamentoNaTela | null;
};

export type BloqueioNaAgenda = {
  tipo: "BLOQUEIO";
  id: string;
  salaId: string;
  sala: string;
  /** Cor da sala na agenda, "#RRGGBB". */
  cor: string;
  inicio: Date;
  fim: Date;
  motivo: string | null;
};

export type ItemDaAgenda = ReservaNaAgenda | BloqueioNaAgenda;

/**
 * Tudo que ocupa a agenda entre dois instantes.
 *
 * Traz reservas CANCELADAS e CONCLUIDAS tambem: no painel a equipe precisa ver
 * o historico do dia, nao so o que esta de pe. A tela distingue pela cor.
 *
 * Bloqueios entram para serem EXIBIDOS. Cria-los e a Fase 9.
 */
export async function itensDaAgenda(entrada: {
  de: Date;
  ate: Date;
  salaId?: string;
}): Promise<ItemDaAgenda[]> {
  const janela = { inicio: { lt: entrada.ate }, fim: { gt: entrada.de } };
  const daSala = entrada.salaId ? { salaId: entrada.salaId } : {};

  const [reservas, bloqueios] = await Promise.all([
    prisma.reserva.findMany({
      where: { ...janela, ...daSala },
      include: { sala: { select: { nome: true, cor: true } } },
      orderBy: { inicio: "asc" },
    }),
    prisma.bloqueio.findMany({
      where: { ...janela, ...daSala },
      include: { sala: { select: { nome: true, cor: true } } },
      orderBy: { inicio: "asc" },
    }),
  ]);

  const itens: ItemDaAgenda[] = [
    ...reservas.map(
      (reserva): ReservaNaAgenda => ({
        tipo: "RESERVA",
        id: reserva.id,
        salaId: reserva.salaId,
        sala: reserva.sala.nome,
        cor: reserva.sala.cor,
        inicio: reserva.inicio,
        fim: reserva.fim,
        status: reserva.status,
        origem: reserva.origem,
        nomeCliente: reserva.nomeCliente,
        telefone: reserva.telefone,
        valor: reserva.valor.toFixed(2),
        recorrenciaId: reserva.recorrenciaId,
        cancelamento: cancelamentoNaTela(reserva),
      }),
    ),
    ...bloqueios.map(
      (bloqueio): BloqueioNaAgenda => ({
        tipo: "BLOQUEIO",
        id: bloqueio.id,
        salaId: bloqueio.salaId,
        sala: bloqueio.sala.nome,
        cor: bloqueio.sala.cor,
        inicio: bloqueio.inicio,
        fim: bloqueio.fim,
        motivo: bloqueio.motivo,
      }),
    ),
  ];

  return itens.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
}

/** Uma reserva com tudo, para o painel lateral. */
export async function reservaCompleta(reservaId: string) {
  return prisma.reserva.findUnique({
    where: { id: reservaId },
    include: { sala: { select: { id: true, nome: true } } },
  });
}

// -----------------------------------------------------------------------------
// Criar pela recepcao
// -----------------------------------------------------------------------------

export async function criarReservaNaRecepcao(entrada: {
  salaId: string;
  telefone: string;
  nomeCliente: string;
  inicio: Date;
  fim: Date;
  /** Quantas pessoas. So as salas com preco de grupo perguntam isso. */
  pessoas?: number | null;
  /** Por hora ou dia inteiro. Padrao: HORA. */
  categoria?: CategoriaReserva;
  /** Area de atuacao do cliente. Obrigatoria em reserva nova. */
  profissaoId: string;
  /** A empresa mensalista. Nulo = nao e de empresa. So afeta o relatorio. */
  empresaId?: string | null;
  /**
   * O cadastro que a recepcao escolheu na busca, quando houve escolha.
   *
   * Sem ele, o cliente e deduzido do telefone — o que basta na maioria das
   * vezes. Com ele, a recepcao consegue LIGAR um numero novo a um cadastro
   * que ja existe: e assim que o "Miguel", que so tinha reserva no telefone
   * do balcao, finalmente ganha um telefone proprio.
   */
  clienteId?: string | null;
  operador: Operador;
}): Promise<Resultado<{ id: string; sala: string; valor: string }>> {
  // A trava do contrato de exclusividade vale TAMBEM para a recepcao. Ela
  // fura regra comercial (antecedencia, duracao, expediente), mas esta nao e
  // regra comercial: e compromisso com outra empresa.
  const recusa = await recusaDaProfissao(entrada.profissaoId);

  if (recusa) {
    return { ok: false, falha: { codigo: "REGRA", motivo: recusa.motivo } };
  }

  if (!(await empresaEscolhidaEhValida(entrada.empresaId))) {
    return {
      ok: false,
      falha: { codigo: "REGRA", motivo: "Essa empresa não está mais disponível." },
    };
  }

  // Modo ADMIN: sem antecedencia minima, sem limite de duracao, pode no passado.
  const validacao = await validarReserva({
    salaId: entrada.salaId,
    inicio: entrada.inicio,
    fim: entrada.fim,
    modo: "ADMIN",
    categoria: entrada.categoria ?? "HORA",
    pessoas: entrada.pessoas ?? null,
  });

  if (!validacao.valido) {
    return { ok: false, falha: falhaDaValidacao(validacao) };
  }

  const valor = await calcularValor(entrada.salaId, entrada.inicio, entrada.fim, {
    pessoas: entrada.pessoas ?? null,
    categoria: entrada.categoria ?? "HORA",
  });
  const agora = new Date();

  try {
    // Sem trava por telefone: a recepcao nao tem limite de 3 reservas.
    const clienteId = await garantirCliente({
      telefone: entrada.telefone,
      nome: entrada.nomeCliente,
      clienteEscolhidoId: entrada.clienteId ?? null,
    });

    const criada = await prisma.reserva.create({
      data: {
        salaId: entrada.salaId,
        clienteId,
        nomeCliente: entrada.nomeCliente,
        telefone: entrada.telefone,
        pessoas: entrada.pessoas ?? null,
        categoria: entrada.categoria ?? "HORA",
        profissaoId: entrada.profissaoId,
        empresaId: entrada.empresaId ?? null,
        inicio: entrada.inicio,
        fim: entrada.fim,
        duracaoMinutos: minutosEntre(entrada.inicio, entrada.fim),
        valor,
        status: StatusReserva.CONFIRMADA,
        origem: OrigemReserva.ADMIN,
        historicoAlteracoes: historicoCom([], {
          em: agora.toISOString(),
          acao: "CRIADA",
          por: "ADMIN",
          quemId: entrada.operador.id,
          quemNome: entrada.operador.nome,
        }),
      },
      include: { sala: { select: { nome: true, cor: true } } },
    });

    // A proxima reserva deste telefone ja vem com a empresa escolhida — tanto
    // no balcao quanto no site. Nao derruba a reserva se falhar.
    if (entrada.empresaId) {
      await lembrarEmpresaDoTelefone(entrada.telefone, entrada.empresaId);
    }

    return {
      ok: true,
      dados: { id: criada.id, sala: criada.sala.nome, valor: valor.toFixed(2) },
    };
  } catch (erro: unknown) {
    // O telefone digitado e de OUTRO cadastro. Deixar passar ligaria o
    // numero de alguem ao cliente errado — e, dali em diante, TODAS as
    // reservas daquele numero cairiam na conta errada, sem ninguem
    // desconfiar.
    if (erro instanceof TelefoneDeOutroCliente) {
      // Entra como REGRA (422): e uma recusa de regra, e a mensagem do
      // proprio erro ja diz de quem e o telefone e o que fazer.
      return { ok: false, falha: { codigo: "REGRA", motivo: erro.message } };
    }
    if (ehConflitoDeHorario(erro)) {
      return {
        ok: false,
        falha: {
          codigo: "HORARIO_TOMADO",
          motivo: "Este horário já está ocupado nesta sala.",
        },
      };
    }
    throw erro;
  }
}

// -----------------------------------------------------------------------------
// Editar cadastro (nome e telefone) — sem WhatsApp
// -----------------------------------------------------------------------------

export async function editarCadastro(entrada: {
  reservaId: string;
  nomeCliente: string;
  telefone: string;
  operador: Operador;
}): Promise<Resultado<{ id: string }>> {
  const reserva = await prisma.reserva.findUnique({ where: { id: entrada.reservaId } });

  if (!reserva) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADA", motivo: "Reserva não encontrada." } };
  }

  const camposEditados: string[] = [];
  if (reserva.nomeCliente !== entrada.nomeCliente) {
    camposEditados.push("nome");
  }
  if (reserva.telefone !== entrada.telefone) {
    camposEditados.push("telefone");
  }

  if (camposEditados.length === 0) {
    return { ok: true, dados: { id: reserva.id } };
  }

  await prisma.reserva.update({
    where: { id: reserva.id },
    data: {
      nomeCliente: entrada.nomeCliente,
      telefone: entrada.telefone,
      historicoAlteracoes: historicoCom(reserva.historicoAlteracoes, {
        em: new Date().toISOString(),
        acao: "EDITADA",
        por: "ADMIN",
        quemId: entrada.operador.id,
        quemNome: entrada.operador.nome,
        camposEditados,
      }),
    },
  });

  return { ok: true, dados: { id: reserva.id } };
}

// -----------------------------------------------------------------------------
// Cancelar — sem a trava de 12h
// -----------------------------------------------------------------------------

export type ReservaAfetada = {
  id: string;
  sala: string;
  inicio: Date;
  fim: Date;
  nomeCliente: string;
  telefone: string;
  valor: string;
  /**
   * A taxa deste cancelamento. Nulo = de graca, ou acao que nao e
   * cancelamento (este tipo e usado por outras respostas tambem).
   */
  cobranca?: { percentual: number; valor: string; horasQueFaltavam: number } | null;
};

export async function cancelarComoAdmin(entrada: {
  reservaId: string;
  operador: Operador;
  /**
   * QUANDO O CLIENTE PEDIU o cancelamento (decisao do dono em 11/12/2026).
   *
   * Ausente = agora. A recepcao informa a hora da mensagem no WhatsApp porque
   * o caso e semanal: a cliente pede as 10h de segunda para desmarcar a
   * reserva de terca as 18h (faltavam 32h, sem cobranca) e a atendente so
   * processa as 16h de terca. Carimbando a hora do SISTEMA, quem fez tudo
   * certo pagaria 100%.
   */
  pedidoEm?: Date;
  agora?: Date;
}): Promise<Resultado<ReservaAfetada>> {
  const reserva = await prisma.reserva.findUnique({
    where: { id: entrada.reservaId },
    include: { sala: { select: { nome: true } } },
  });

  if (!reserva) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADA", motivo: "Reserva não encontrada." } };
  }

  if (!ATIVOS.includes(reserva.status)) {
    return {
      ok: false,
      falha: {
        codigo: "JA_ENCERRADA",
        motivo:
          reserva.status === StatusReserva.CANCELADA
            ? "Esta reserva já está cancelada."
            : "Esta reserva já foi concluída.",
      },
    };
  }

  const agora = entrada.agora ?? new Date();
  const pedidoEm = entrada.pedidoEm ?? agora;

  const recusa = recusaDoInstanteDoPedido({
    pedidoEm,
    criadoEm: reserva.criadoEm,
    agora,
  });

  if (recusa) {
    return { ok: false, falha: { codigo: "REGRA", motivo: recusa.motivo } };
  }

  // A CONTA DA TAXA E A MESMA DO SITE, do mesmo modulo puro. A recepcao nao
  // tem prazo para cancelar (o CLAUDE.md diz que o admin cancela sempre), mas
  // o DINHEIRO nao depende de quem apertou o botao: quem desmarcou foi o
  // cliente, e e o pedido dele que conta. Quando o coworking e que pediu para
  // desmarcar, a equipe dispensa a cobranca — com motivo.
  const conta = contarCancelamento({
    inicio: reserva.inicio,
    pedidoEm,
    valorCentavos: emCentavosDeReais(reserva.valor.toFixed(2)),
    regras: await regrasDoCancelamento(),
  });
  await prisma.reserva.update({
    where: { id: reserva.id },
    data: {
      status: StatusReserva.CANCELADA,
      canceladoEm: agora,
      ...marcaDoCancelamento(pedidoEm, conta),
      historicoAlteracoes: historicoCom(reserva.historicoAlteracoes, {
        em: agora.toISOString(),
        acao: "CANCELADA",
        por: "ADMIN",
        quemId: entrada.operador.id,
        quemNome: entrada.operador.nome,
        de: momentoDe(reserva),
        ...linhaDaCobranca(conta, pedidoEm),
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
      telefone: reserva.telefone,
      valor: reserva.valor.toFixed(2),
      cobranca: cobrancaNaResposta(conta),
    },
  };
}


// -----------------------------------------------------------------------------
// Esticar o termino — o cliente ficou mais tempo do que reservou
// -----------------------------------------------------------------------------

/** O que a equipe precisa ver depois de esticar: a quebra do valor. */
export type ReservaEstendida = ReservaAfetada & {
  /** Quanto tempo foi acrescentado. */
  minutosExtras: number;
  /** Quanto custou SO o tempo extra, em reais: "40.00". */
  valorExtra: string;
  /** O valor que a reserva tinha antes do ajuste. */
  valorAnterior: string;
};

/**
 * ESTICA O TERMINO DE UMA RESERVA QUE JA ACONTECEU.
 *
 * O cenario: a pessoa marcou das 10h as 11h e ficou ate 11h30, porque nao
 * havia reserva depois. Pagou no balcao, mas a agenda e o relatorio seguiam
 * dizendo 11h.
 *
 * NAO E UM REAGENDAMENTO, e por isso nao reusa "reagendarComoAdmin":
 *   - aquele RECUSA reserva encerrada, e esta quase sempre ja esta CONCLUIDA;
 *   - aquele marca REAGENDADA, o que seria mentira: ninguem remarcou;
 *   - aquele zera lembrete e avaliacao, que aqui nao tem nada a ver.
 * Aqui o status fica como esta e nada mais e tocado.
 *
 * O VALOR: o congelado da reserva e MANTIDO e o tempo extra e somado pelo
 * preco de hoje. A quebra fica guardada no historico — sem ela, ninguem
 * conseguiria explicar a diferenca numa reserva de tres meses atras.
 */
export async function esticarTerminoComoAdmin(entrada: {
  reservaId: string;
  /** O novo horario de termino. Precisa ser DEPOIS do atual. */
  fim: Date;
  operador: Operador;
}): Promise<Resultado<ReservaEstendida>> {
  const reserva = await prisma.reserva.findUnique({
    where: { id: entrada.reservaId },
    include: { sala: { select: { nome: true } } },
  });

  if (!reserva) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADA", motivo: "Reserva não encontrada." } };
  }

  if (reserva.status === StatusReserva.CANCELADA) {
    return {
      ok: false,
      falha: {
        codigo: "JA_ENCERRADA",
        motivo: "Esta reserva foi cancelada. Não há horário para ajustar.",
      },
    };
  }

  // SO ESTICAR (decisao do dono). Encurtar reduziria faturamento ja
  // registrado com um clique, e o caso que motivou isto e so de esticar.
  if (entrada.fim <= reserva.fim) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo: `O novo término precisa ser depois das ${horaLocalDe(reserva.fim)}. Para reduzir o horário, use "Remarcar".`,
      },
    };
  }

  const minutosExtras = minutosEntre(reserva.fim, entrada.fim);

  if (minutosExtras % BLOCO_MINUTOS !== 0) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo: "O tempo a mais precisa ser múltiplo de 30 minutos, como o resto da agenda.",
      },
    };
  }

  // A DIARIA tem preco FECHADO do dia inteiro. Cobrar hora extra em cima dela
  // seria inventar uma regra que ninguem combinou.
  if (reserva.categoria === "DIARIA") {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo:
          "Reserva de diária tem preço fechado do dia inteiro e não aceita ajuste de término. Fale com quem cuida do sistema.",
      },
    };
  }

  // A CONFERENCIA QUE NINGUEM MAIS FAZ.
  //
  // A trava de sobreposicao do banco so enxerga reserva ATIVA: o gatilho tira
  // da tabela de ocupacao assim que a reserva vira CONCLUIDA. Como esta
  // reserva quase sempre JA terminou, e a seguinte tambem pode ter terminado,
  // nem o banco nem o motor de disponibilidade barrariam o termino novo de
  // engolir a reserva de outro cliente. Por isso a conferencia e aqui, olhando
  // TODAS as reservas da sala menos as canceladas.
  const colidindo = await prisma.reserva.findFirst({
    where: {
      salaId: reserva.salaId,
      id: { not: reserva.id },
      status: { not: StatusReserva.CANCELADA },
      inicio: { lt: entrada.fim },
      fim: { gt: reserva.fim },
    },
    select: { inicio: true, nomeCliente: true },
    orderBy: { inicio: "asc" },
  });

  if (colidindo) {
    return {
      ok: false,
      falha: {
        codigo: "HORARIO_TOMADO",
        motivo: `Não dá para esticar até lá: às ${horaLocalDe(colidindo.inicio)} começa a reserva de ${colidindo.nomeCliente}.`,
      },
    };
  }

  // Bloqueio administrativo tambem ocupa a sala.
  const bloqueio = await prisma.bloqueio.findFirst({
    where: {
      salaId: reserva.salaId,
      inicio: { lt: entrada.fim },
      fim: { gt: reserva.fim },
    },
    select: { inicio: true },
  });

  if (bloqueio) {
    return {
      ok: false,
      falha: {
        codigo: "HORARIO_TOMADO",
        motivo: `Não dá para esticar até lá: às ${horaLocalDe(bloqueio.inicio)} a sala está bloqueada.`,
      },
    };
  }

  // SO O PEDACO EXTRA e calculado, com os precos de hoje. O valor que a
  // reserva ja tinha nao e refeito: ele foi congelado na criacao, e refazer a
  // conta inteira impediria de dizer quanto custou o tempo a mais.
  const extra = await calcularValor(reserva.salaId, reserva.fim, entrada.fim, {
    pessoas: reserva.pessoas,
  });

  const valorAnterior = reserva.valor;
  const novoValor = valorAnterior.add(extra);
  const agora = new Date();

  const atualizada = await prisma.reserva.update({
    where: { id: reserva.id },
    data: {
      fim: entrada.fim,
      duracaoMinutos: minutosEntre(reserva.inicio, entrada.fim),
      valor: novoValor,
      // O STATUS NAO MUDA, e lembrete e avaliacao nao sao tocados: isto nao e
      // um reagendamento, e a reserva ja aconteceu.
      historicoAlteracoes: historicoCom(reserva.historicoAlteracoes, {
        em: agora.toISOString(),
        acao: "ESTENDIDA",
        por: "ADMIN",
        quemId: entrada.operador.id,
        quemNome: entrada.operador.nome,
        de: {
          salaId: reserva.salaId,
          inicio: reserva.inicio.toISOString(),
          fim: reserva.fim.toISOString(),
          valor: valorAnterior.toFixed(2),
        },
        para: {
          salaId: reserva.salaId,
          inicio: reserva.inicio.toISOString(),
          fim: entrada.fim.toISOString(),
          valor: novoValor.toFixed(2),
        },
        extra: { minutos: minutosExtras, valor: extra.toFixed(2) },
      }),
    },
    include: { sala: { select: { nome: true } } },
  });

  return {
    ok: true,
    dados: {
      id: atualizada.id,
      sala: atualizada.sala.nome,
      inicio: atualizada.inicio,
      fim: atualizada.fim,
      nomeCliente: atualizada.nomeCliente,
      telefone: atualizada.telefone,
      valor: atualizada.valor.toFixed(2),
      minutosExtras,
      valorExtra: extra.toFixed(2),
      valorAnterior: valorAnterior.toFixed(2),
    },
  };
}

// -----------------------------------------------------------------------------
// Reagendar — sem a trava de 12h
// -----------------------------------------------------------------------------

export async function reagendarComoAdmin(entrada: {
  reservaId: string;
  salaId: string;
  inicio: Date;
  fim: Date;
  operador: Operador;
}): Promise<Resultado<ReservaAfetada>> {
  const reserva = await prisma.reserva.findUnique({ where: { id: entrada.reservaId } });

  if (!reserva) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADA", motivo: "Reserva não encontrada." } };
  }

  if (!ATIVOS.includes(reserva.status)) {
    return {
      ok: false,
      falha: {
        codigo: "JA_ENCERRADA",
        motivo: "Só dá para remarcar uma reserva ativa.",
      },
    };
  }

  const validacao = await validarReserva({
    salaId: entrada.salaId,
    inicio: entrada.inicio,
    fim: entrada.fim,
    ignorarReservaId: reserva.id,
    modo: "ADMIN",
    // O numero de pessoas viaja com a reserva ao remarcar: se a capacidade da
    // sala tiver diminuido desde entao, o remarcar e a hora de descobrir.
    pessoas: reserva.pessoas,
  });

  if (!validacao.valido) {
    return { ok: false, falha: falhaDaValidacao(validacao) };
  }

  // Mesma regra da Fase 6: remarcar recalcula o valor pelo preco atual. O
  // numero de pessoas viaja com a reserva, senao o preco de grupo sumiria.
  const valor = await calcularValor(entrada.salaId, entrada.inicio, entrada.fim, {
    pessoas: reserva.pessoas,
  });
  const agora = new Date();

  try {
    const atualizada = await prisma.reserva.update({
      where: { id: reserva.id },
      data: {
        salaId: entrada.salaId,
        inicio: entrada.inicio,
        fim: entrada.fim,
        duracaoMinutos: minutosEntre(entrada.inicio, entrada.fim),
        valor,
        status: StatusReserva.REAGENDADA,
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
          por: "ADMIN",
          quemId: entrada.operador.id,
          quemNome: entrada.operador.nome,
          de: momentoDe(reserva),
          para: {
            salaId: entrada.salaId,
            inicio: entrada.inicio.toISOString(),
            fim: entrada.fim.toISOString(),
            valor: valor.toFixed(2),
          },
        }),
      },
      include: { sala: { select: { nome: true, cor: true } } },
    });

    return {
      ok: true,
      dados: {
        id: atualizada.id,
        sala: atualizada.sala.nome,
        inicio: atualizada.inicio,
        fim: atualizada.fim,
        nomeCliente: atualizada.nomeCliente,
        telefone: atualizada.telefone,
        valor: valor.toFixed(2),
      },
    };
  } catch (erro: unknown) {
    if (ehConflitoDeHorario(erro)) {
      return {
        ok: false,
        falha: {
          codigo: "HORARIO_TOMADO",
          motivo: "Este horário já está ocupado nesta sala.",
        },
      };
    }
    throw erro;
  }
}

// -----------------------------------------------------------------------------
// EXCLUIR E MUDAR O STATUS NA MAO (13/11/2026)
// -----------------------------------------------------------------------------

/** "2026-10-14 das 09:00 às 12:00" — no relogio de Sao Paulo. */
function porExtenso(reserva: { inicio: Date; fim: Date }): string {
  const [ano, mes, dia] = dataLocalDe(reserva.inicio).split("-");
  return `${dia}/${mes}/${ano} das ${horaLocalDe(reserva.inicio)} às ${horaLocalDe(reserva.fim)}`;
}

/**
 * A copia dos dados da reserva, para o historico de acoes.
 *
 * Tudo que alguem precisaria para entender — ou refazer — a reserva depois que
 * ela nao existir mais.
 */
function retratoDaReserva(reserva: {
  id: string;
  nomeCliente: string;
  telefone: string;
  inicio: Date;
  fim: Date;
  valor: Prisma.Decimal;
  status: StatusReserva;
  origem: OrigemReserva;
  sala: { nome: string };
}): Prisma.InputJsonValue {
  return {
    reservaId: reserva.id,
    cliente: reserva.nomeCliente,
    telefone: reserva.telefone,
    sala: reserva.sala.nome,
    dia: dataLocalDe(reserva.inicio),
    inicio: horaLocalDe(reserva.inicio),
    fim: horaLocalDe(reserva.fim),
    valor: reserva.valor.toFixed(2),
    status: reserva.status,
    origem: reserva.origem,
  };
}

/**
 * EXCLUI a reserva de vez.
 *
 * PARA QUE SERVE: lancamento errado — sala trocada, dia trocado, duplicada.
 * Cancelar nao resolve esse caso, e o dono tem razao: a reserva cancelada
 * CONTINUA contando como reserva no relatorio, entao um engano cancelado
 * infla o numero e suja o historico do cliente com um cancelamento que nunca
 * existiu.
 *
 * O QUE PROTEGE A EVIDENCIA: antes de apagar, a acao e gravada no historico,
 * com o retrato completo da reserva e o motivo escrito — tudo na MESMA
 * transacao. Ou as duas coisas acontecem, ou nenhuma: uma falha no meio nao
 * pode deixar a reserva apagada sem registro.
 *
 * O MOTIVO E OBRIGATORIO (trava no banco tambem). Sem ele, daqui a seis meses
 * o registro nao explica nada e a evidencia perde a serventia.
 *
 * O banco cuida do resto: o gatilho tira a linha de "ocupacao_salas" sozinho
 * (liberando o horario) e os registros de mensagem ficam, com a referencia
 * nula — a mensagem foi enviada de verdade, e isso nao deixa de ser verdade.
 */
export async function excluirReserva(entrada: {
  reservaId: string;
  motivo: string;
  operador: Operador;
}): Promise<Resultado<{ id: string; resumo: string }>> {
  const motivo = entrada.motivo.trim();

  if (motivo.length < 3) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo: "Escreva por que esta reserva está sendo excluída.",
      },
    };
  }

  const reserva = await prisma.reserva.findUnique({
    where: { id: entrada.reservaId },
    include: { sala: { select: { nome: true } } },
  });

  if (!reserva) {
    return {
      ok: false,
      falha: { codigo: "NAO_ENCONTRADA", motivo: "Reserva não encontrada." },
    };
  }

  const resumo =
    `Reserva excluída — ${reserva.nomeCliente}, ${reserva.sala.nome}, ` +
    `${porExtenso(reserva)} (R$ ${reserva.valor.toFixed(2)})`;

  await prisma.$transaction(async (tx) => {
    await registrarAcao(tx, {
      tipo: TipoDeAcao.RESERVA_EXCLUIDA,
      resumo,
      dados: retratoDaReserva(reserva),
      usuario: entrada.operador,
      motivo,
    });

    await tx.reserva.delete({ where: { id: reserva.id } });
  });

  return { ok: true, dados: { id: reserva.id, resumo } };
}

/** Os tres caminhos de mudanca de status que fazem sentido. */
export type MudancaDeStatus = "CONCLUIR" | "REABRIR" | "DESFAZER_CANCELAMENTO";

/**
 * Muda o status da reserva NA MAO.
 *
 * POR QUE NAO E UMA LISTA SOLTA DE STATUS. Uma caixinha "escolha o status"
 * deixaria marcar como concluida uma reserva de amanha (o sistema passaria a
 * dizer que algo que nao aconteceu, aconteceu) e deixaria escrever REAGENDADA
 * sem remarcacao nenhuma, o que torna o historico mentira. Cada acao daqui
 * so aparece onde faz sentido, e a regra e conferida no servidor.
 *
 * CONCLUIR — a reserva ja terminou e a equipe nao quer esperar a rotina, que
 *   roda de 5 em 5 minutos. E o caso da reserva lancada depois que aconteceu:
 *   o cliente esqueceu de marcar, a recepcao anotou no papel e lanca no dia
 *   seguinte. Tambem e o unico caminho quando as rotinas estao desligadas.
 *
 * REABRIR — so enquanto a reserva NAO terminou. Depois do termino a rotina
 *   marcaria concluida de novo em minutos, e o botao pareceria quebrado.
 *
 * DESFAZER_CANCELAMENTO — o mais perigoso, e por isso o mais conferido: ao
 *   cancelar, o banco LIBERA o horario. Outro cliente pode ja ter pego aquela
 *   sala naquela hora. A conferencia e feita aqui, olhando todas as reservas
 *   da sala menos as canceladas, mais os bloqueios — a trava do banco so
 *   enxerga reserva ativa e nao barraria sozinha em todos os casos.
 */
export async function mudarStatusComoAdmin(entrada: {
  reservaId: string;
  mudanca: MudancaDeStatus;
  operador: Operador;
  agora?: Date;
}): Promise<Resultado<{ id: string; status: StatusReserva }>> {
  const agora = entrada.agora ?? new Date();

  const reserva = await prisma.reserva.findUnique({
    where: { id: entrada.reservaId },
    include: { sala: { select: { nome: true } } },
  });

  if (!reserva) {
    return {
      ok: false,
      falha: { codigo: "NAO_ENCONTRADA", motivo: "Reserva não encontrada." },
    };
  }

  const novo = await statusDepoisDaMudanca(reserva, entrada.mudanca, agora);

  if (!novo.ok) {
    return novo;
  }

  const de = reserva.status;
  const para = novo.dados;

  await prisma.$transaction(async (tx) => {
    await tx.reserva.update({
      where: { id: reserva.id },
      data: {
        status: para,
        // Descancelar limpa a data do cancelamento: deixa-la preenchida faria
        // a reserva dizer que esta ativa E que foi cancelada em tal dia.
        canceladoEm: para === StatusReserva.CANCELADA ? reserva.canceladoEm : null,
        // E LIMPA A TAXA DE CANCELAMENTO pela mesma razao, agora com dinheiro
        // envolvido: deixada ali, a reserva ficaria ATIVA e com uma taxa de
        // cancelamento a receber, e o demonstrativo cobraria a taxa de uma
        // reserva que vai acontecer. A trava
        // `reserva_cancelamento_so_se_cancelada` recusa isso no banco, entao
        // esquecer esta linha nao passaria calado — daria erro na hora.
        ...(para === StatusReserva.CANCELADA
          ? {}
          : {
              cancelamentoPedidoEm: null,
              cancelamentoPercentual: null,
              cancelamentoValor: null,
              cancelamentoDispensadoEm: null,
            }),
        historicoAlteracoes: historicoCom(reserva.historicoAlteracoes, {
          em: agora.toISOString(),
          acao: "STATUS",
          statusDe: de,
          statusPara: para,
          por: "ADMIN",
          quemId: entrada.operador.id,
          quemNome: entrada.operador.nome,
          de: momentoDe(reserva),
        }),
      },
    });

    // No historico GERAL tambem: e nele que a equipe procura "o que mexeram
    // na agenda", sem abrir reserva por reserva.
    await registrarAcao(tx, {
      tipo: TipoDeAcao.RESERVA_STATUS_ALTERADO,
      resumo:
        `Status alterado de ${de} para ${para} — ${reserva.nomeCliente}, ` +
        `${reserva.sala.nome}, ${porExtenso(reserva)}`,
      dados: { ...(retratoDaReserva(reserva) as object), statusNovo: para },
      usuario: entrada.operador,
    });
  });

  return { ok: true, dados: { id: reserva.id, status: para } };
}

/** Decide o status novo, ou recusa explicando. */
async function statusDepoisDaMudanca(
  reserva: {
    id: string;
    salaId: string;
    status: StatusReserva;
    inicio: Date;
    fim: Date;
  },
  mudanca: MudancaDeStatus,
  agora: Date,
): Promise<Resultado<StatusReserva>> {
  if (mudanca === "CONCLUIR") {
    if (!ATIVOS.includes(reserva.status)) {
      return {
        ok: false,
        falha: {
          codigo: "JA_ENCERRADA",
          motivo:
            reserva.status === StatusReserva.CANCELADA
              ? "Esta reserva está cancelada. Desfaça o cancelamento antes."
              : "Esta reserva já está concluída.",
        },
      };
    }

    if (reserva.fim > agora) {
      return {
        ok: false,
        falha: {
          codigo: "REGRA",
          motivo:
            "Esta reserva ainda não terminou. Só dá para concluir depois do horário de término.",
        },
      };
    }

    return { ok: true, dados: StatusReserva.CONCLUIDA };
  }

  if (mudanca === "REABRIR") {
    if (reserva.status !== StatusReserva.CONCLUIDA) {
      return {
        ok: false,
        falha: { codigo: "REGRA", motivo: "Só dá para reabrir uma reserva concluída." },
      };
    }

    if (reserva.fim <= agora) {
      return {
        ok: false,
        falha: {
          codigo: "REGRA",
          motivo:
            "Esta reserva já terminou: a rotina voltaria a marcá-la como concluída em minutos. Para mudar o horário, use Remarcar.",
        },
      };
    }

    return { ok: true, dados: StatusReserva.CONFIRMADA };
  }

  if (reserva.status !== StatusReserva.CANCELADA) {
    return {
      ok: false,
      falha: { codigo: "REGRA", motivo: "Esta reserva não está cancelada." },
    };
  }

  // AO CANCELAR, O BANCO LIBERA O HORARIO. Outro cliente pode ja ter pego a
  // sala. A trava do banco so enxerga reserva ATIVA, entao nao barraria
  // sozinha quando a concorrente tambem ja estiver concluida.
  const ocupando = await prisma.reserva.findFirst({
    where: {
      salaId: reserva.salaId,
      id: { not: reserva.id },
      status: { not: StatusReserva.CANCELADA },
      inicio: { lt: reserva.fim },
      fim: { gt: reserva.inicio },
    },
    select: { nomeCliente: true, inicio: true },
    orderBy: { inicio: "asc" },
  });

  if (ocupando) {
    return {
      ok: false,
      falha: {
        codigo: "HORARIO_TOMADO",
        motivo: `Não dá para desfazer: às ${horaLocalDe(ocupando.inicio)} esta sala já está com a reserva de ${ocupando.nomeCliente}.`,
      },
    };
  }

  const bloqueio = await prisma.bloqueio.findFirst({
    where: {
      salaId: reserva.salaId,
      inicio: { lt: reserva.fim },
      fim: { gt: reserva.inicio },
    },
    select: { inicio: true },
  });

  if (bloqueio) {
    return {
      ok: false,
      falha: {
        codigo: "HORARIO_TOMADO",
        motivo: "Não dá para desfazer: a sala está bloqueada neste horário.",
      },
    };
  }

  // Volta como CONFIRMADA, e nao como estava antes: "REAGENDADA" significa
  // "alguem remarcou isto", e o cancelamento desfeito nao remarcou nada.
  return { ok: true, dados: StatusReserva.CONFIRMADA };
}

// -----------------------------------------------------------------------------
// DISPENSAR A COBRANCA DE UM CANCELAMENTO (11/12/2026)
// -----------------------------------------------------------------------------

/**
 * A equipe PERDOA a taxa de um cancelamento fora do prazo.
 *
 * PARA QUE SERVE, e so para isso: a hora esta CERTA e o coworking decide nao
 * cobrar. O ar quebrou e foi o coworking que pediu para desmarcar; e cortesia
 * a um mensalista antigo. Com motivo obrigatorio e registro no Historico de
 * acoes, igual a exclusao de reserva.
 *
 * O QUE ISTO *NAO* E, e a diferenca importa: nao serve para consertar a HORA.
 * Quando a cliente pediu as 10h de segunda e a atendente so lancou as 16h de
 * terca, ela nunca devia nada — e o jeito certo e informar a hora do pedido no
 * proprio cancelamento (`pedidoEm`). Tratar esse caso como dispensa faria o
 * historico dizer "a equipe perdoou essa cliente" quando a verdade e que a
 * cobranca nunca existiu, e o relatorio passaria a parecer que o coworking
 * perdoa muita gente.
 *
 * O VALOR FICA GRAVADO. Dispensar nao apaga a taxa: marca a data da dispensa.
 * Apagando o valor, ninguem saberia depois de quanto era a cobranca perdoada —
 * e a trava do banco exige que a dispensa aponte para uma cobranca que existe.
 */
type ReservaComSala = Prisma.ReservaGetPayload<{
  include: { sala: { select: { nome: true } } };
}>;

/** As tres recusas da dispensa, separadas so por tamanho de funcao. */
async function cobrancaDispensavel(
  reservaId: string,
  motivo: string,
): Promise<Resultado<{ reserva: ReservaComSala; valorDispensado: string }>> {
  if (motivo.length < 3) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo:
          "Escreva o motivo da dispensa. Daqui a seis meses ninguém vai lembrar por que esta cobrança foi perdoada.",
      },
    };
  }

  const reserva = await prisma.reserva.findUnique({
    where: { id: reservaId },
    include: { sala: { select: { nome: true } } },
  });

  if (!reserva) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADA", motivo: "Reserva não encontrada." } };
  }

  if (reserva.cancelamentoValor === null) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo: "Esta reserva não tem cobrança de cancelamento para dispensar.",
      },
    };
  }

  if (reserva.cancelamentoDispensadoEm !== null) {
    return { ok: false, falha: { codigo: "REGRA", motivo: "Esta cobrança já foi dispensada." } };
  }

  return {
    ok: true,
    dados: { reserva, valorDispensado: reserva.cancelamentoValor.toFixed(2) },
  };
}

/** A gravacao da dispensa: a reserva e a evidencia, na MESMA transacao. */
async function gravarDispensa(
  tx: Prisma.TransactionClient,
  dados: {
    reserva: ReservaComSala;
    valorDispensado: string;
    motivo: string;
    agora: Date;
    operador: Operador;
  },
): Promise<void> {
  const { reserva, valorDispensado, motivo, agora, operador } = dados;

  await tx.reserva.update({
    where: { id: reserva.id },
    data: {
      cancelamentoDispensadoEm: agora,
      historicoAlteracoes: historicoCom(reserva.historicoAlteracoes, {
        em: agora.toISOString(),
        acao: "COBRANCA_DISPENSADA",
        por: "ADMIN",
        quemId: operador.id,
        quemNome: operador.nome,
        dispensa: { valor: valorDispensado, motivo },
      }),
    },
  });

  // No historico GERAL tambem: dinheiro que o coworking decidiu nao receber e
  // decisao que alguem vai querer conferir depois, sem abrir reserva a reserva.
  await registrarAcao(tx, {
    tipo: TipoDeAcao.COBRANCA_CANCELAMENTO_DISPENSADA,
    resumo:
      `Cobrança de cancelamento dispensada (R$ ${valorDispensado}) — ` +
      `${reserva.nomeCliente}, ${reserva.sala.nome}, ${porExtenso(reserva)}`,
    dados: {
      ...(retratoDaReserva(reserva) as object),
      cancelamentoValor: valorDispensado,
      cancelamentoPercentual: reserva.cancelamentoPercentual,
    },
    usuario: operador,
    motivo,
  });
}

export async function dispensarCobrancaDeCancelamento(entrada: {
  reservaId: string;
  motivo: string;
  operador: Operador;
  agora?: Date;
}): Promise<Resultado<{ id: string; valorDispensado: string }>> {
  const motivo = entrada.motivo.trim();
  const conferencia = await cobrancaDispensavel(entrada.reservaId, motivo);

  if (!conferencia.ok) {
    return conferencia;
  }

  const { reserva, valorDispensado } = conferencia.dados;
  const agora = entrada.agora ?? new Date();

  await prisma.$transaction((tx) =>
    gravarDispensa(tx, {
      reserva,
      valorDispensado,
      motivo,
      agora,
      operador: entrada.operador,
    }),
  );

  return { ok: true, dados: { id: reserva.id, valorDispensado } };
}
