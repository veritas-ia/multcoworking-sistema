/**
 * MOTOR DE DISPONIBILIDADE
 *
 * Modulo puro: nao conhece tela nem endereco de internet. So responde
 * perguntas sobre a agenda. Toda regra vem do CLAUDE.md e os numeros
 * ajustaveis vem da tabela Configuracao — nada de valor fixo no codigo.
 *
 * Quem quiser gravar uma reserva ainda passa pelas travas do banco
 * (Fase 2). Este motor existe para nunca oferecer ao cliente um horario
 * que o banco recusaria.
 */
import type { RegrasDeCancelamento } from "@/lib/cancelamento-cobrado";
import { Prisma } from "@/generated/prisma/client";
import { StatusReserva } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  BLOCO_MINUTOS,
  valorEmCentavos,
  type CategoriaReserva,
  type TarifasDaSala,
} from "@/lib/precos";
import {
  type DataLocal,
  type HoraLocal,
  dataLocalDe,
  diaDaSemanaDe,
  horaLocalDe,
  instanteDe,
  minutosEntre,
  somarMinutos,
  validarDataLocal,
  validarHoraLocal,
} from "@/lib/tempo";

/**
 * Tamanho do bloco da grade, em minutos. Nao e configuravel: o CLAUDE.md
 * fixa a grade de selecao em 30 minutos.
 *
 * A definicao mora em "precos.ts" porque aquele arquivo tambem roda no
 * navegador; este aqui fala com o banco e nao pode ir junto. Reexportado para
 * quem ja importava daqui continuar funcionando.
 */
export { BLOCO_MINUTOS };

/** Por que uma reserva foi recusada. */
export type MotivoInvalido =
  | "SALA_INEXISTENTE"
  | "SALA_INATIVA"
  | "FORA_DA_GRADE"
  | "FIM_ANTES_DO_INICIO"
  | "DIA_FECHADO"
  | "ANTES_DA_ABERTURA"
  | "DEPOIS_DO_FECHAMENTO"
  | "DURACAO_MINIMA"
  | "DURACAO_MAXIMA_DA_SALA"
  | "NO_PASSADO"
  | "ANTECEDENCIA_MINIMA"
  | "ANTECEDENCIA_MAXIMA"
  | "HORARIO_OCUPADO"
  | "INTERVALO_ENTRE_RESERVAS"
  | "SALA_SEM_DIARIA"
  | "CAPACIDADE_EXCEDIDA";

export type ResultadoValidacao = {
  valido: boolean;
  /** Mensagem pronta para mostrar ao cliente. Nulo quando esta tudo certo. */
  motivo: string | null;
  /** Codigo para o programa decidir o que fazer. Nulo quando esta tudo certo. */
  codigo: MotivoInvalido | null;
};

export type Bloco = {
  /** "08:00" no relogio de Sao Paulo. */
  horario: HoraLocal;
  /** Da para COMECAR uma reserva neste bloco? */
  disponivelParaInicio: boolean;
};

/**
 * Quem esta marcando.
 *
 * CLIENTE: todas as regras do site valem.
 * ADMIN: a recepcao nao tem as travas COMERCIAIS — pode lancar no passado,
 *        sem antecedencia minima, com qualquer duracao e ATE FORA DO
 *        EXPEDIENTE (dia fechado ou fora do horario), para o caso de um
 *        evento pontual que a equipe sabe que vai abrir.
 *
 *        As travas de INTEGRIDADE da agenda continuam valendo para os dois:
 *        nao sobrepor e respeitar os 30 min entre reservas.
 *
 * Atencao: a liberacao do expediente vale para lancamento AVULSO. A geracao
 * de uma RECORRENCIA pula os dias fechados de proposito — ver "recorrencias.ts".
 */
export type Modo = "CLIENTE" | "ADMIN";

export type Parametros = {
  intervaloMinutos: number;
  duracaoMinimaMinutos: number;
  janelaCancelamentoHoras: number;
  antecedenciaMinimaMinutos: number;
  antecedenciaMaximaDias: number;
  /// Os dois numeros do cancelamento cobrado (regra de 09/12/2026). Vem na
  /// mesma leitura porque quem cancela precisa dos tres de uma vez, e duas
  /// idas ao banco para a mesma decisao abrem espaco para elas discordarem.
  cancelamentoCobrancaIntegralHoras: number;
  cancelamentoCobrancaParcialPercentual: number;
};

type Ocupacao = {
  inicio: Date;
  fim: Date;
  /** Reserva exige folga dos dois lados; bloqueio administrativo, nao. */
  exigeIntervalo: boolean;
};

type ExpedienteDoDia = { abertura: Date; fechamento: Date } | null;

// -----------------------------------------------------------------------------
// Leitura dos parametros ajustaveis
// -----------------------------------------------------------------------------

const CHAVES_OBRIGATORIAS = [
  "intervaloMinutos",
  "duracaoMinimaMinutos",
  "janelaCancelamentoHoras",
  "antecedenciaMinimaMinutos",
  "antecedenciaMaximaDias",
  "cancelamentoCobrancaIntegralHoras",
  "cancelamentoCobrancaParcialPercentual",
] as const;

export async function carregarParametros(): Promise<Parametros> {
  const linhas = await prisma.configuracao.findMany({
    where: { chave: { in: [...CHAVES_OBRIGATORIAS] } },
  });

  const valores = new Map(linhas.map((linha) => [linha.chave, linha.valor]));

  const numero = (chave: (typeof CHAVES_OBRIGATORIAS)[number]): number => {
    const bruto = valores.get(chave);
    if (bruto === undefined) {
      throw new Error(
        `Parametro "${chave}" nao existe na tabela Configuracao. Rode "npm run db:seed".`,
      );
    }
    const convertido = Number(bruto);
    if (!Number.isFinite(convertido) || convertido < 0) {
      throw new Error(`Parametro "${chave}" tem valor invalido: "${bruto}".`);
    }
    return convertido;
  };

  return {
    intervaloMinutos: numero("intervaloMinutos"),
    duracaoMinimaMinutos: numero("duracaoMinimaMinutos"),
    janelaCancelamentoHoras: numero("janelaCancelamentoHoras"),
    antecedenciaMinimaMinutos: numero("antecedenciaMinimaMinutos"),
    antecedenciaMaximaDias: numero("antecedenciaMaximaDias"),
    cancelamentoCobrancaIntegralHoras: numero("cancelamentoCobrancaIntegralHoras"),
    cancelamentoCobrancaParcialPercentual: numero("cancelamentoCobrancaParcialPercentual"),
  };
}

/**
 * Os tres numeros do cancelamento cobrado, no formato que a conta espera.
 *
 * Mora aqui, junto da leitura dos parametros, e nao em cada porta que cancela:
 * as tres (site, recepcao e serie) precisam dos MESMOS numeros, e tres leituras
 * separadas sao como comecam tres contas que discordam.
 */
export async function regrasDoCancelamento(): Promise<RegrasDeCancelamento> {
  const parametros = await carregarParametros();

  return {
    horasParaCancelarDeGraca: parametros.janelaCancelamentoHoras,
    horasParaCobrancaIntegral: parametros.cancelamentoCobrancaIntegralHoras,
    percentualParcial: parametros.cancelamentoCobrancaParcialPercentual,
  };
}

// -----------------------------------------------------------------------------
// Leituras auxiliares
// -----------------------------------------------------------------------------

async function buscarSala(salaId: string) {
  return prisma.sala.findUnique({ where: { id: salaId } });
}

/** Abertura e fechamento do dia, como instantes. Nulo quando o dia e fechado. */
async function expedienteDo(data: DataLocal): Promise<ExpedienteDoDia> {
  const horario = await prisma.horarioFuncionamento.findUnique({
    where: { diaDaSemana: diaDaSemanaDe(data) },
  });

  if (!horario?.aberto || !horario.horaAbertura || !horario.horaFechamento) {
    return null;
  }

  return {
    abertura: instanteDe(data, horario.horaAbertura),
    fechamento: instanteDe(data, horario.horaFechamento),
  };
}

/**
 * Tudo que ocupa a sala entre dois instantes.
 * Reservas canceladas e concluidas nao entram: elas liberam o horario.
 *
 * "ignorarReservaId" existe para o reagendamento (Fase 6): ao remarcar uma
 * reserva, ela nao pode brigar com o proprio horario atual. Sem esse parametro,
 * mudar das 09:00 para as 09:30 seria recusado — a reserva bateria nela mesma.
 */
async function ocupacoesEntre(
  salaId: string,
  de: Date,
  ate: Date,
  ignorarReservaId?: string,
): Promise<Ocupacao[]> {
  const [reservas, bloqueios] = await Promise.all([
    prisma.reserva.findMany({
      where: {
        salaId,
        status: { in: [StatusReserva.CONFIRMADA, StatusReserva.REAGENDADA] },
        inicio: { lt: ate },
        fim: { gt: de },
        ...(ignorarReservaId ? { id: { not: ignorarReservaId } } : {}),
      },
      select: { inicio: true, fim: true },
    }),
    prisma.bloqueio.findMany({
      where: { salaId, inicio: { lt: ate }, fim: { gt: de } },
      select: { inicio: true, fim: true },
    }),
  ]);

  return [
    ...reservas.map((r) => ({ ...r, exigeIntervalo: true })),
    ...bloqueios.map((b) => ({ ...b, exigeIntervalo: false })),
  ];
}

/**
 * Ha choque entre o periodo pedido e algo que ja ocupa a sala?
 *
 * A folga de 30 min e aplicada em volta das RESERVAS existentes, dos dois
 * lados. Como todo par de reservas e comparado, isso torna a regra simetrica.
 * Bloqueios entram sem folga nenhuma.
 */
function encontrarChoque(
  inicio: Date,
  fim: Date,
  ocupacoes: Ocupacao[],
  intervaloMinutos: number,
): Ocupacao | undefined {
  return ocupacoes.find((ocupacao) => {
    const folga = ocupacao.exigeIntervalo ? intervaloMinutos : 0;
    const inicioAmpliado = somarMinutos(ocupacao.inicio, -folga);
    const fimAmpliado = somarMinutos(ocupacao.fim, folga);
    return inicioAmpliado < fim && inicio < fimAmpliado;
  });
}

function recusar(codigo: MotivoInvalido, motivo: string): ResultadoValidacao {
  return { valido: false, motivo, codigo };
}

const APROVADO: ResultadoValidacao = { valido: true, motivo: null, codigo: null };

/** O instante cai exatamente em cima de um bloco de 30 min? */
function estaNaGrade(instante: Date): boolean {
  const minutosDoRelogio = Number(horaLocalDe(instante).slice(3));
  const segundosZerados = instante.getTime() % 60_000 === 0;
  return segundosZerados && minutosDoRelogio % BLOCO_MINUTOS === 0;
}

// -----------------------------------------------------------------------------
// 1. Blocos do dia
// -----------------------------------------------------------------------------

/**
 * Todos os blocos de 30 minutos do dia, dizendo em quais da para COMECAR
 * uma reserva. Um bloco so e oferecido se existir pelo menos um horario de
 * termino valido a partir dele.
 *
 * Dia fechado devolve lista vazia.
 */
export async function slotsDoDia(
  salaId: string,
  data: DataLocal,
  ignorarReservaId?: string,
): Promise<Bloco[]> {
  validarDataLocal(data);

  const [sala, expediente, parametros] = await Promise.all([
    buscarSala(salaId),
    expedienteDo(data),
    carregarParametros(),
  ]);

  if (!sala || !sala.ativa || !expediente) {
    return [];
  }

  const ocupacoes = await ocupacoesEntre(
    salaId,
    somarMinutos(expediente.abertura, -parametros.intervaloMinutos),
    somarMinutos(expediente.fechamento, parametros.intervaloMinutos),
    ignorarReservaId,
  );

  const agora = new Date();
  const blocos: Bloco[] = [];

  for (
    let inicio = expediente.abertura;
    inicio < expediente.fechamento;
    inicio = somarMinutos(inicio, BLOCO_MINUTOS)
  ) {
    blocos.push({
      horario: horaLocalDe(inicio),
      disponivelParaInicio: existeTerminoValido(
        inicio,
        sala,
        expediente,
        ocupacoes,
        parametros,
        agora,
      ),
    });
  }

  return blocos;
}

// -----------------------------------------------------------------------------
// 2. Horarios de termino validos
// -----------------------------------------------------------------------------

/**
 * Para um inicio escolhido, quais horarios de termino sao permitidos.
 * Devolve lista vazia quando nenhum termino serve.
 */
export async function horariosDeTerminoValidos(
  salaId: string,
  data: DataLocal,
  horaInicio: HoraLocal,
  ignorarReservaId?: string,
): Promise<HoraLocal[]> {
  validarDataLocal(data);
  validarHoraLocal(horaInicio);

  const [sala, expediente, parametros] = await Promise.all([
    buscarSala(salaId),
    expedienteDo(data),
    carregarParametros(),
  ]);

  if (!sala || !sala.ativa || !expediente) {
    return [];
  }

  const inicio = instanteDe(data, horaInicio);
  const ocupacoes = await ocupacoesEntre(
    salaId,
    somarMinutos(expediente.abertura, -parametros.intervaloMinutos),
    somarMinutos(expediente.fechamento, parametros.intervaloMinutos),
    ignorarReservaId,
  );

  const agora = new Date();

  return terminosPossiveis(inicio, sala, expediente, ocupacoes, parametros, agora).map(
    horaLocalDe,
  );
}

type SalaBasica = {
  ativa: boolean;
  duracaoMaximaMinutos: number | null;
  precoPorHora: Prisma.Decimal;
  aceitaDiaria: boolean;
};

function terminosPossiveis(
  inicio: Date,
  sala: SalaBasica,
  expediente: { abertura: Date; fechamento: Date },
  ocupacoes: Ocupacao[],
  parametros: Parametros,
  agora: Date,
): Date[] {
  const terminos: Date[] = [];

  for (
    let fim = somarMinutos(inicio, parametros.duracaoMinimaMinutos);
    fim <= expediente.fechamento;
    fim = somarMinutos(fim, BLOCO_MINUTOS)
  ) {
    const resultado = avaliar(
      inicio,
      fim,
      sala,
      expediente,
      ocupacoes,
      parametros,
      agora,
    );
    if (resultado.valido) {
      terminos.push(fim);
    }
  }

  return terminos;
}

function existeTerminoValido(
  inicio: Date,
  sala: SalaBasica,
  expediente: { abertura: Date; fechamento: Date },
  ocupacoes: Ocupacao[],
  parametros: Parametros,
  agora: Date,
): boolean {
  return (
    terminosPossiveis(inicio, sala, expediente, ocupacoes, parametros, agora)
      .length > 0
  );
}

// -----------------------------------------------------------------------------
// 3. Validacao de uma reserva
// -----------------------------------------------------------------------------

/**
 * Diz se um periodo pode virar reserva. Aplica, nesta ordem: sala, grade,
 * expediente, duracao, antecedencia e, por ultimo, choque de horario.
 */
export async function validarReserva(entrada: {
  salaId: string;
  inicio: Date;
  fim: Date;
  /** Reagendamento: a propria reserva nao conta como horario ocupado. */
  ignorarReservaId?: string;
  /** Quem esta marcando. Padrao: CLIENTE, com todas as regras. */
  modo?: Modo;
  /** Por hora ou dia inteiro. Padrao: HORA. */
  categoria?: CategoriaReserva;
  /** Quantas pessoas. Confrontado com a capacidade da sala. */
  pessoas?: number | null;
}): Promise<ResultadoValidacao> {
  const sala = await buscarSala(entrada.salaId);

  if (!sala) {
    return recusar("SALA_INEXISTENTE", "Esta sala não existe.");
  }
  if (!sala.ativa) {
    return recusar("SALA_INATIVA", "Esta sala não está disponível para reserva.");
  }

  // CAPACIDADE DA SALA — vale para a recepcao tambem.
  //
  // A recepcao fura regra COMERCIAL (antecedencia, duracao, expediente), mas
  // esta nao e comercial: e o tamanho fisico da sala. Onze pessoas nao cabem
  // na Sala de Reuniao por decisao de ninguem. Sala com capacidade em branco
  // nao tem teto — e o caso das outras duas.
  if (
    sala.capacidade !== null &&
    entrada.pessoas != null &&
    entrada.pessoas > sala.capacidade
  ) {
    return recusar(
      "CAPACIDADE_EXCEDIDA",
      `A ${sala.nome} comporta no máximo ${sala.capacidade} pessoas.`,
    );
  }

  const data = dataLocalDe(entrada.inicio);
  const [expediente, parametros] = await Promise.all([
    expedienteDo(data),
    carregarParametros(),
  ]);

  const modo = entrada.modo ?? "CLIENTE";

  if (!expediente && modo === "CLIENTE") {
    return recusar("DIA_FECHADO", "O coworking não abre neste dia.");
  }

  // Recepcao em dia fechado: a janela passa a ser o dia inteiro, para as
  // outras regras (grade, sobreposicao, intervalo) continuarem sendo aplicadas.
  const janela = expediente ?? {
    abertura: instanteDe(data, "00:00"),
    fechamento: somarMinutos(instanteDe(data, "00:00"), 24 * 60),
  };

  const ocupacoes = await ocupacoesEntre(
    entrada.salaId,
    somarMinutos(entrada.inicio, -parametros.intervaloMinutos),
    somarMinutos(entrada.fim, parametros.intervaloMinutos),
    entrada.ignorarReservaId,
  );

  return avaliar(
    entrada.inicio,
    entrada.fim,
    sala,
    janela,
    ocupacoes,
    parametros,
    new Date(),
    modo,
    entrada.categoria ?? "HORA",
  );
}

/**
 * O horario fixo da diaria, vindo da configuracao.
 *
 * Nao e escolhido pelo cliente: a diaria e "o dia inteiro", e o que "o dia
 * inteiro" quer dizer e decisao do coworking, editavel no painel.
 */
export async function horarioDaDiaria(): Promise<{ inicio: HoraLocal; fim: HoraLocal }> {
  const linhas = await prisma.configuracao.findMany({
    where: { chave: { in: ["diariaInicio", "diariaFim"] } },
  });

  const valores = new Map(linhas.map((linha) => [linha.chave, linha.valor.trim()]));
  const valida = (hora: string | undefined, padrao: string): HoraLocal =>
    hora && /^([01]\d|2[0-3]):[0-5]\d$/.test(hora) ? hora : padrao;

  return {
    inicio: valida(valores.get("diariaInicio"), "08:00"),
    fim: valida(valores.get("diariaFim"), "18:00"),
  };
}

function avaliar(
  inicio: Date,
  fim: Date,
  sala: SalaBasica,
  expediente: { abertura: Date; fechamento: Date },
  ocupacoes: Ocupacao[],
  parametros: Parametros,
  agora: Date,
  modo: Modo = "CLIENTE",
  categoria: CategoriaReserva = "HORA",
): ResultadoValidacao {
  if (categoria === "DIARIA" && !sala.aceitaDiaria) {
    return recusar(
      "SALA_SEM_DIARIA",
      "Esta sala não trabalha com diária.",
    );
  }

  if (fim <= inicio) {
    return recusar(
      "FIM_ANTES_DO_INICIO",
      "O horário de término precisa ser depois do horário de início.",
    );
  }

  const duracao = minutosEntre(inicio, fim);

  if (!estaNaGrade(inicio) || !estaNaGrade(fim) || duracao % BLOCO_MINUTOS !== 0) {
    return recusar(
      "FORA_DA_GRADE",
      "Os horários precisam cair de 30 em 30 minutos.",
    );
  }

  if (modo === "CLIENTE" && inicio < expediente.abertura) {
    return recusar(
      "ANTES_DA_ABERTURA",
      `O coworking abre às ${horaLocalDe(expediente.abertura)} neste dia.`,
    );
  }

  if (modo === "CLIENTE" && fim > expediente.fechamento) {
    return recusar(
      "DEPOIS_DO_FECHAMENTO",
      `O coworking fecha às ${horaLocalDe(expediente.fechamento)} neste dia.`,
    );
  }

  // A diaria tem duracao FIXA (o dia inteiro): a minima e a maxima existem
  // para a reserva por hora. Sem esta excecao, uma diaria de 10 horas seria
  // recusada pela Sala de Reuniao, que tem teto de 2 horas.
  if (
    categoria === "HORA" &&
    modo === "CLIENTE" &&
    duracao < parametros.duracaoMinimaMinutos
  ) {
    return recusar(
      "DURACAO_MINIMA",
      `A reserva mínima é de ${parametros.duracaoMinimaMinutos} minutos.`,
    );
  }

  if (
    categoria === "HORA" &&
    modo === "CLIENTE" &&
    sala.duracaoMaximaMinutos !== null &&
    duracao > sala.duracaoMaximaMinutos
  ) {
    return recusar(
      "DURACAO_MAXIMA_DA_SALA",
      `Esta sala pode ser reservada por no máximo ${sala.duracaoMaximaMinutos} minutos seguidos.`,
    );
  }

  if (modo === "CLIENTE" && inicio < agora) {
    return recusar("NO_PASSADO", "Este horário já passou.");
  }

  if (
    modo === "CLIENTE" &&
    inicio < somarMinutos(agora, parametros.antecedenciaMinimaMinutos)
  ) {
    return recusar(
      "ANTECEDENCIA_MINIMA",
      `É preciso reservar com pelo menos ${parametros.antecedenciaMinimaMinutos} minutos de antecedência.`,
    );
  }

  const limiteFuturo = somarMinutos(
    agora,
    parametros.antecedenciaMaximaDias * 24 * 60,
  );
  if (modo === "CLIENTE" && inicio > limiteFuturo) {
    return recusar(
      "ANTECEDENCIA_MAXIMA",
      `Só é possível reservar com até ${parametros.antecedenciaMaximaDias} dias de antecedência.`,
    );
  }

  const choque = encontrarChoque(inicio, fim, ocupacoes, parametros.intervaloMinutos);

  if (choque) {
    const sobrepoe = choque.inicio < fim && inicio < choque.fim;
    return sobrepoe
      ? recusar("HORARIO_OCUPADO", "Este horário já está ocupado.")
      : recusar(
          "INTERVALO_ENTRE_RESERVAS",
          `É preciso deixar ${parametros.intervaloMinutos} minutos livres entre uma reserva e outra.`,
        );
  }

  return APROVADO;
}

// -----------------------------------------------------------------------------
// 4. Calculo do valor
// -----------------------------------------------------------------------------

/**
 * Valor estimado da reserva.
 *
 * A conta em si esta em "precos.ts", que o navegador tambem usa — assim a
 * estimativa que o cliente ve na tela e o valor que o servidor grava saem do
 * MESMO codigo. Aqui so buscamos os numeros no banco e passamos adiante.
 */
export async function calcularValor(
  salaId: string,
  inicio: Date,
  fim: Date,
  opcoes: { categoria?: CategoriaReserva; pessoas?: number | null } = {},
): Promise<Prisma.Decimal> {
  const sala = await buscarSala(salaId);

  if (!sala) {
    throw new Error(`Sala "${salaId}" nao encontrada.`);
  }

  const centavos = valorEmCentavos({
    inicio: horaLocalDe(inicio),
    fim: horaLocalDe(fim),
    tarifas: tarifasDe(sala),
    categoria: opcoes.categoria ?? "HORA",
    pessoas: opcoes.pessoas ?? null,
    horaInicioNoturno: await lerHoraInicioNoturno(),
  });

  return new Prisma.Decimal(centavos).div(100).toDecimalPlaces(2);
}

/** Os precos da sala no formato que o modulo de calculo espera. */
export function tarifasDe(sala: {
  precoPorHora: Prisma.Decimal;
  precoPorHoraGrupo: Prisma.Decimal | null;
  precoPorHoraNoturno: Prisma.Decimal;
  precoPorHoraNoturnoGrupo: Prisma.Decimal | null;
  pessoasParaGrupo: number | null;
  precoDiaria: Prisma.Decimal | null;
  precoDiariaGrupo: Prisma.Decimal | null;
  pessoasParaGrupoDiaria: number | null;
}): TarifasDaSala {
  return {
    precoPorHora: sala.precoPorHora.toFixed(2),
    precoPorHoraGrupo: sala.precoPorHoraGrupo?.toFixed(2) ?? null,
    precoPorHoraNoturno: sala.precoPorHoraNoturno.toFixed(2),
    precoPorHoraNoturnoGrupo: sala.precoPorHoraNoturnoGrupo?.toFixed(2) ?? null,
    pessoasParaGrupo: sala.pessoasParaGrupo,
    precoDiaria: sala.precoDiaria?.toFixed(2) ?? null,
    precoDiariaGrupo: sala.precoDiariaGrupo?.toFixed(2) ?? null,
    pessoasParaGrupoDiaria: sala.pessoasParaGrupoDiaria,
  };
}

/**
 * A partir de que hora vale o preco noturno.
 *
 * Vem da tabela Configuracao: e numero de negocio, o dono muda no painel sem
 * mexer no sistema. Se a linha sumir, valem 18:00 — o combinado inicial —, e
 * nao um horario inventado na hora.
 */
export async function lerHoraInicioNoturno(): Promise<HoraLocal> {
  const linha = await prisma.configuracao.findUnique({
    where: { chave: "horaInicioNoturno" },
  });

  const valor = linha?.valor?.trim();

  return valor && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor) ? valor : "18:00";
}
