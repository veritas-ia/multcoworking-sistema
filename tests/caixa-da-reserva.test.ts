/**
 * O CAIXA CONCORDA COM A RESERVA? (01/12/2026)
 *
 * O DEFEITO, com o cenário real que a revisão descreveu: o cliente pagou R$ 40
 * no balcão e a recepção clicou em "Recebi". Depois ele ficou mais 30 minutos,
 * e a equipe usou o "Ficou mais tempo": a reserva passou a valer R$ 60.
 *
 * O caixa continuou com R$ 40, não havia aviso nenhum, e NÃO HAVIA COMO
 * registrar os R$ 20. O mesmo acontecia ao remarcar (para mais ou para menos)
 * e ao cancelar — ali o caixa fica com o dinheiro de uma reserva que não
 * aconteceu.
 *
 * A DECISÃO DO DONO: o sistema NÃO acerta sozinho. Ele mostra a diferença,
 * explica de onde ela veio, e a recepção registra num clique. Acertar sozinho
 * faria o caixa afirmar que entrou dinheiro que ninguém recebeu — o cliente
 * pode ter ficado meia hora a mais e ido embora sem pagar.
 *
 * O QUE ESTES TESTES PROTEGEM
 *
 *  1. A DIFERENÇA É VISTA, nos três caminhos. Um aviso que não aparece é o
 *     mesmo que não existir.
 *  2. O VALOR NUNCA VEM DA TELA: a rota não aceita valor, o servidor calcula.
 *     É a doença da planilha da Toca (R$ 3.033 digitado, R$ 3.023 nas linhas).
 *  3. REGISTRAR DUAS VEZES NÃO DOBRA O DINHEIRO, nem em cliques simultâneos.
 *  4. SOBRA NÃO É RESOLVIDA SOZINHA: devolver é conversa da equipe com o
 *     cliente, e pode não haver devolução nenhuma.
 *  5. O "SEM RECEBIMENTO" CONTINUA MUDO — é o caso mais comum de todos, o
 *     mensalista que paga pelo demonstrativo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { esticarTerminoComoAdmin } from "@/lib/agenda-admin";
import {
  conferirCaixaDaReserva,
  recebidoDaReserva,
} from "@/lib/caixa-da-reserva";
import {
  listarLancamentos,
  registrarComplementoDaReserva,
  registrarRecebimentoDaReserva,
  resumir,
} from "@/lib/financeiro";
import type { EntradaDeHistorico } from "@/lib/historico-reserva";
import { dataLocalDe, instanteDe } from "@/lib/tempo";

import { aquecerConexao, bancoDeTeste, idDaProfissao, idDoCliente } from "./apoio/banco";

const ZZ = "ZZ Caixa da Reserva";
const USUARIO = "zz.caixareserva";
const TELEFONE = "+5511900009300";

let operador: { id: string; nome: string };
let clienteId: string;
let salaId: string;

/**
 * O DIA DA RESERVA É SEMPRE DO PASSADO.
 *
 * Mesma regra já registrada no CLAUDE.md: "hoje às 10:00" É futuro quando a
 * suíte roda de manhã, e esticar o término de uma reserva que ainda não
 * aconteceu não é o caso que se quer testar. A suíte passaria de tarde e
 * falharia de manhã, sem ninguém ter mexido em nada.
 */
const ONTEM = dataLocalDe(new Date(Date.now() - 24 * 60 * 60 * 1000));

beforeAll(async () => {
  await aquecerConexao();

  // A Sala CI, a R$ 40/h: é dela que saem os R$ 20 de meia hora extra.
  const sala = await bancoDeTeste.sala.findFirstOrThrow({
    where: { ativa: true, precoPorHora: "40.00" },
    select: { id: true },
  });
  salaId = sala.id;
});

async function limpar(): Promise<void> {
  await bancoDeTeste.acaoRegistrada.deleteMany({
    where: { OR: [{ usuario: { usuario: USUARIO } }, { usuarioNome: ZZ }] },
  });
  // A tabela de lançamentos nasce vazia no banco de teste: não há nada de
  // produção a preservar, e um que escapasse travaria por RESTRICT a remoção
  // do cliente logo abaixo — a limpeza pararia no meio.
  await bancoDeTeste.lancamento.deleteMany({});
  await bancoDeTeste.reserva.deleteMany({ where: { telefone: TELEFONE } });
  await bancoDeTeste.telefoneDoCliente.deleteMany({ where: { telefone: TELEFONE } });
  await bancoDeTeste.cliente.deleteMany({
    where: {
      reservas: { none: {} },
      telefones: { none: {} },
      consumosEmporio: { none: {} },
      demonstrativos: { none: {} },
      lancamentos: { none: {} },
      contratos: { none: {} },
    },
  });
  await bancoDeTeste.usuario.deleteMany({ where: { usuario: USUARIO } });
}

beforeEach(async () => {
  await limpar();

  const usuario = await bancoDeTeste.usuario.create({
    data: { usuario: USUARIO, nome: ZZ, senhaHash: "x" },
  });
  operador = { id: usuario.id, nome: usuario.nome };
  clienteId = await idDoCliente(TELEFONE, `${ZZ} Cliente`);
});

afterAll(async () => {
  await limpar();
  await bancoDeTeste.$disconnect();
});

/** Uma reserva de 10:00–11:00 por R$ 40, como a recepção lança. */
async function reserva(opcoes?: {
  valor?: string;
  cancelada?: boolean;
}): Promise<string> {
  const criada = await bancoDeTeste.reserva.create({
    data: {
      salaId,
      clienteId,
      profissaoId: await idDaProfissao(),
      nomeCliente: `${ZZ} Cliente`,
      telefone: TELEFONE,
      inicio: instanteDe(ONTEM, "10:00"),
      fim: instanteDe(ONTEM, "11:00"),
      duracaoMinutos: 60,
      valor: opcoes?.valor ?? "40.00",
      status: opcoes?.cancelada ? "CANCELADA" : "CONFIRMADA",
      origem: "ADMIN",
      ...(opcoes?.cancelada ? { canceladoEm: new Date() } : {}),
    },
  });

  return criada.id;
}

/** A conferência como o servidor a monta para a tela da reserva. */
async function conferir(reservaId: string) {
  const linha = await bancoDeTeste.reserva.findUniqueOrThrow({
    where: { id: reservaId },
    select: {
      valor: true,
      status: true,
      historicoAlteracoes: true,
      lancamento: { select: { valor: true } },
    },
  });

  const { lerHistorico } = await import("@/lib/historico-reserva");

  return conferirCaixaDaReserva({
    valorDaReserva: linha.valor.toFixed(2),
    valorRecebido: linha.lancamento ? linha.lancamento.valor.toFixed(2) : null,
    status: linha.status,
    historico: lerHistorico(linha.historicoAlteracoes),
  });
}

// -----------------------------------------------------------------------------
// A conta, sem banco
// -----------------------------------------------------------------------------

describe("a conferência do caixa, isolada", () => {
  const SEM_HISTORICO: EntradaDeHistorico[] = [];

  it("sem recebimento não há o que conferir — e este é o caso comum", () => {
    /*
     * O mensalista paga as horas dele no demonstrativo, no fim do ciclo. Um
     * aviso aqui o mandaria receber no balcão, e o mesmo dinheiro entraria
     * duas vezes.
     */
    expect(
      conferirCaixaDaReserva({
        valorDaReserva: "40.00",
        valorRecebido: null,
        status: "CONFIRMADA",
        historico: SEM_HISTORICO,
      }),
    ).toBeNull();
  });

  it("recebimento igual ao valor não gera aviso", () => {
    expect(
      conferirCaixaDaReserva({
        valorDaReserva: "40.00",
        valorRecebido: "40.00",
        status: "CONFIRMADA",
        historico: SEM_HISTORICO,
      }),
    ).toBeNull();
  });

  it("esticada: a falta aparece em centavos, com o tempo no motivo", () => {
    const conferencia = conferirCaixaDaReserva({
      valorDaReserva: "60.00",
      valorRecebido: "40.00",
      status: "CONCLUIDA",
      historico: [
        {
          em: "2026-12-01T12:00:00.000Z",
          acao: "ESTENDIDA",
          por: "ADMIN",
          quemId: null,
          quemNome: "Recepção",
          extra: { minutos: 30, valor: "20.00" },
        },
      ],
    });

    expect(conferencia?.diferencaCentavos).toBe(2_000);
    expect(conferencia?.motivo).toContain("30 min a mais");
    expect(conferencia?.podeRegistrarComplemento).toBe(true);
  });

  it("o tempo extra de 90 minutos é escrito em horas e minutos", () => {
    const conferencia = conferirCaixaDaReserva({
      valorDaReserva: "100.00",
      valorRecebido: "40.00",
      status: "CONCLUIDA",
      historico: [
        {
          em: "2026-12-01T12:00:00.000Z",
          acao: "ESTENDIDA",
          por: "ADMIN",
          quemId: null,
          quemNome: "Recepção",
          extra: { minutos: 90, valor: "60.00" },
        },
      ],
    });

    expect(conferencia?.motivo).toContain("1 h 30 min");
  });

  it("remarcada para menos: a sobra não oferece botão", () => {
    const conferencia = conferirCaixaDaReserva({
      valorDaReserva: "20.00",
      valorRecebido: "40.00",
      status: "REAGENDADA",
      historico: [
        {
          em: "2026-12-01T12:00:00.000Z",
          acao: "REAGENDADA",
          por: "ADMIN",
          quemId: null,
          quemNome: "Recepção",
        },
      ],
    });

    expect(conferencia?.diferencaCentavos).toBe(-2_000);
    expect(conferencia?.motivo).toContain("passou a valer menos");
    /*
     * SEM BOTÃO, de propósito: devolver é conversa da equipe com o cliente, e
     * pode não haver devolução nenhuma — quem desmarcou em cima da hora pode
     * não ser reembolsado.
     */
    expect(conferencia?.podeRegistrarComplemento).toBe(false);
  });

  /**
   * CANCELADA É O CASO À PARTE, e é o teste mais importante deste bloco.
   *
   * Comparando valor com recebido, uma reserva cancelada sem outra mudança dá
   * diferença ZERO — e o aviso nunca apareceria, escondendo justamente o
   * problema: o caixa tem o dinheiro de algo que não aconteceu.
   */
  it("cancelada: a sobra é o recebido inteiro, e não zero", () => {
    const conferencia = conferirCaixaDaReserva({
      valorDaReserva: "40.00",
      valorRecebido: "40.00",
      status: "CANCELADA",
      historico: SEM_HISTORICO,
    });

    expect(conferencia?.diferencaCentavos).toBe(-4_000);
    expect(conferencia?.motivo).toContain("cancelada");
    expect(conferencia?.podeRegistrarComplemento).toBe(false);
  });

  it("o complemento já registrado entra na soma do que foi recebido", () => {
    const historico: EntradaDeHistorico[] = [
      {
        em: "2026-12-01T12:00:00.000Z",
        acao: "COMPLEMENTO",
        por: "ADMIN",
        quemId: null,
        quemNome: "Recepção",
        complemento: { valor: "20.00", lancamentoId: "qualquer" },
      },
    ];

    expect(recebidoDaReserva({ valorRecebido: "40.00", historico })).toBe(6_000);

    // E com ele a conferência cala: o caixa está em dia.
    expect(
      conferirCaixaDaReserva({
        valorDaReserva: "60.00",
        valorRecebido: "40.00",
        status: "CONCLUIDA",
        historico,
      }),
    ).toBeNull();
  });

  /**
   * TRÊS COMPLEMENTOS DE R$ 33,33 PRECISAM DAR R$ 99,99.
   *
   * A soma é em centavos. Em ponto flutuante daria 99.99000000000001, e a
   * conferência acusaria uma diferença de um centavo que não existe — um aviso
   * permanente que ninguém conseguiria fazer desaparecer.
   */
  it("a soma é em centavos", () => {
    const umComplemento = (valor: string): EntradaDeHistorico => ({
      em: "2026-12-01T12:00:00.000Z",
      acao: "COMPLEMENTO",
      por: "ADMIN",
      quemId: null,
      quemNome: "Recepção",
      complemento: { valor, lancamentoId: "qualquer" },
    });

    expect(
      recebidoDaReserva({
        valorRecebido: "33.33",
        historico: [umComplemento("33.33"), umComplemento("33.33")],
      }),
    ).toBe(9_999);
  });
});

// -----------------------------------------------------------------------------
// O caminho inteiro, com banco
// -----------------------------------------------------------------------------

describe("o cliente ficou mais tempo depois de pagar", () => {
  it("o caixa fica para trás, e a conferência mostra quanto e por quê", async () => {
    const reservaId = await reserva({ valor: "40.00" });
    await registrarRecebimentoDaReserva({ reservaId, operador });

    // Antes de esticar, o caixa está em dia e não há aviso nenhum.
    expect(await conferir(reservaId)).toBeNull();

    const esticada = await esticarTerminoComoAdmin({
      reservaId,
      fim: instanteDe(ONTEM, "11:30"),
      operador,
    });
    if (!esticada.ok) throw new Error(esticada.falha.motivo);

    // A reserva vale R$ 60; o caixa continua com R$ 40.
    expect(esticada.dados.valor).toBe("60.00");

    const conferencia = await conferir(reservaId);
    expect(conferencia?.diferencaCentavos).toBe(2_000);
    expect(conferencia?.motivo).toContain("30 min a mais");
    expect(conferencia?.podeRegistrarComplemento).toBe(true);
  });

  it("registrar a diferença cria UMA linha, no valor que o servidor calculou", async () => {
    const reservaId = await reserva({ valor: "40.00" });
    await registrarRecebimentoDaReserva({ reservaId, operador });
    await esticarTerminoComoAdmin({
      reservaId,
      fim: instanteDe(ONTEM, "11:30"),
      operador,
    });

    const feito = await registrarComplementoDaReserva({ reservaId, operador });
    if (!feito.ok) throw new Error(feito.falha.motivo);

    /*
     * O VALOR NÃO VEIO DA TELA: a função não tem parâmetro de valor. Ela leu a
     * reserva, leu o recebido e calculou. É esta ausência de parâmetro que
     * impede a linha "EMPÓRIO ... R$ 201,50" digitada sem conferência.
     */
    expect(feito.dados.valor).toBe("20.00");
    expect(feito.dados.descricao).toContain("Complemento");
    // A OBSERVAÇÃO EXPLICA: sem ela, três meses depois ninguém saberia por que
    // a mesma reserva tem duas entradas de dinheiro.
    expect(feito.dados.observacao).toContain("30 min a mais");
    // Paga HOJE, e não no dia do primeiro recebimento: é hoje que este
    // dinheiro se mexeu no caixa.
    expect(feito.dados.pagoEm).toBe(dataLocalDe(new Date()));
    expect(feito.dados.situacao).toBe("PAGO");
    // Nasce MANUAL: a coluna da reserva é única, e é ela que faz o "Recebi"
    // não dobrar dinheiro.
    expect(feito.dados.origem).toBe("MANUAL");

    // E depois disso a conferência cala.
    expect(await conferir(reservaId)).toBeNull();
  });

  it("o caixa passa a somar os R$ 60, em duas linhas", async () => {
    const reservaId = await reserva({ valor: "40.00" });
    await registrarRecebimentoDaReserva({ reservaId, operador });
    await esticarTerminoComoAdmin({
      reservaId,
      fim: instanteDe(ONTEM, "11:30"),
      operador,
    });
    await registrarComplementoDaReserva({ reservaId, operador });

    const hoje = dataLocalDe(new Date());
    const lista = await listarLancamentos({ de: ONTEM, ate: hoje, base: "pagamento" });

    expect(lista).toHaveLength(2);
    expect(resumir(lista).entradasCentavos).toBe(6_000);
  });

  /**
   * REGISTRAR DUAS VEZES NÃO DOBRA O DINHEIRO.
   *
   * O registro no histórico da reserva é o que faz a segunda chamada achar o
   * caixa em dia. Sem ele, cada clique criaria mais uma entrada de R$ 20 — e
   * cada linha continuaria parecendo certa.
   */
  it("clicar duas vezes não cria dois complementos", async () => {
    const reservaId = await reserva({ valor: "40.00" });
    await registrarRecebimentoDaReserva({ reservaId, operador });
    await esticarTerminoComoAdmin({
      reservaId,
      fim: instanteDe(ONTEM, "11:30"),
      operador,
    });

    await registrarComplementoDaReserva({ reservaId, operador });
    const segundo = await registrarComplementoDaReserva({ reservaId, operador });

    expect(segundo.ok).toBe(false);
    if (segundo.ok) throw new Error("deveria recusar");
    expect(segundo.falha.codigo).toBe("SEM_DIFERENCA");

    const hoje = dataLocalDe(new Date());
    const lista = await listarLancamentos({ de: ONTEM, ate: hoje, base: "pagamento" });
    expect(lista).toHaveLength(2);
    expect(resumir(lista).entradasCentavos).toBe(6_000);
  });

  /**
   * E NEM DOIS CLIQUES AO MESMO TEMPO.
   *
   * Dois pedidos simultâneos passariam os dois pela conferência antes de
   * qualquer um gravar. Não há índice único que pegue isso — a linha é manual
   * —, então quem serializa é a trava na reserva.
   */
  it("dois cliques simultâneos não criam dois complementos", async () => {
    const reservaId = await reserva({ valor: "40.00" });
    await registrarRecebimentoDaReserva({ reservaId, operador });
    await esticarTerminoComoAdmin({
      reservaId,
      fim: instanteDe(ONTEM, "11:30"),
      operador,
    });

    const [um, dois] = await Promise.all([
      registrarComplementoDaReserva({ reservaId, operador }),
      registrarComplementoDaReserva({ reservaId, operador }),
    ]);

    // Um passa, o outro é recusado — nunca os dois.
    expect([um.ok, dois.ok].filter(Boolean)).toHaveLength(1);

    const hoje = dataLocalDe(new Date());
    const lista = await listarLancamentos({ de: ONTEM, ate: hoje, base: "pagamento" });
    expect(resumir(lista).entradasCentavos).toBe(6_000);
  });

  it("a reserva sem recebimento não aceita complemento", async () => {
    const reservaId = await reserva({ valor: "40.00" });

    const feito = await registrarComplementoDaReserva({ reservaId, operador });

    expect(feito.ok).toBe(false);
    if (feito.ok) throw new Error("deveria recusar");
    expect(feito.falha.codigo).toBe("SEM_RECEBIMENTO");
    // A recusa manda usar o caminho certo.
    expect(feito.falha.motivo).toContain("Recebi no balcão");
  });

  /**
   * SOBRA NÃO SE RESOLVE NUM CLIQUE, e a recusa diz o que fazer.
   */
  it("quando o caixa tem a mais, a recusa explica e manda lançar a saída", async () => {
    const reservaId = await reserva({ valor: "40.00" });
    await registrarRecebimentoDaReserva({ reservaId, operador });

    // O cancelamento deixa o dinheiro de uma reserva que não aconteceu.
    await bancoDeTeste.reserva.update({
      where: { id: reservaId },
      data: { status: "CANCELADA", canceladoEm: new Date() },
    });

    const feito = await registrarComplementoDaReserva({ reservaId, operador });

    expect(feito.ok).toBe(false);
    if (feito.ok) throw new Error("deveria recusar");
    expect(feito.falha.codigo).toBe("CAIXA_COM_SOBRA");
    expect(feito.falha.motivo).toContain("saída");

    // E a linha do recebimento fica INTACTA: o cancelamento não devolve
    // dinheiro sozinho.
    const hoje = dataLocalDe(new Date());
    const lista = await listarLancamentos({ de: ONTEM, ate: hoje, base: "pagamento" });
    expect(lista).toHaveLength(1);
    expect(lista[0]?.valor).toBe("40.00");
  });
});
