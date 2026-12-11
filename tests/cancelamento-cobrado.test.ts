/**
 * CANCELAMENTO COBRADO (regra aprovada pelo dono em 09/12/2026).
 *
 * O que estes testes protegem, em ordem de importancia:
 *
 *  1. AS FRONTEIRAS. 24h e 12h EM PONTO caem do lado da cobranca. Errar o sinal
 *     de uma comparacao aqui nao da erro nenhum: a cobranca sai do valor errado
 *     e o cliente descobre no extrato dele;
 *  2. O VALOR CONGELA. Os tres numeros (24h, 12h, 50%) sao editaveis no painel;
 *     recalcular depois contaria uma historia diferente da que o cliente
 *     recebeu;
 *  3. A HORA E A DO PEDIDO DO CLIENTE, nao a do sistema. E o caso semanal da
 *     cliente que pede por WhatsApp na segunda e tem o cancelamento lancado na
 *     terca;
 *  4. CANCELAR DEIXOU DE TER PRAZO; REMARCAR CONTINUA COM ELE. Se remarcar
 *     fosse liberado dentro da janela, a taxa nao valeria nada;
 *  5. NADA RETROAGE e nada vaza para reserva ativa.
 *
 * Precisa do banco de teste no ar ("npm run db:teste").
 */
import bcrypt from "bcryptjs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as postCancelarAdmin } from "@/app/api/admin/reservas/[id]/cancelar/route";
import { apareceNaAgenda, estiloDoItem } from "@/components/admin/agenda/cores";
import { OrigemReserva, StatusReserva, TipoDeAcao } from "@/generated/prisma/enums";
import {
  cancelarComoAdmin,
  dispensarCobrancaDeCancelamento,
  mudarStatusComoAdmin,
} from "@/lib/agenda-admin";
import {
  antecedenciaPorExtenso,
  cancelamentoNaTela,
  contarCancelamento,
  type RegrasDeCancelamento,
} from "@/lib/cancelamento-cobrado";
import { conferirCaixaDaReserva } from "@/lib/caixa-da-reserva";
import { salvarParametros } from "@/lib/configuracoes";
import { buscar, montarDoPeriodo, salvar } from "@/lib/demonstrativos";
import { registrarRecebimentoDaReserva } from "@/lib/financeiro";
import { cancelarReserva, listarDoTelefone, reagendarReserva } from "@/lib/minhas-reservas";
import { cancelarSerie } from "@/lib/recorrencias";
import { montarDetalheDoCliente } from "@/lib/relatorios";
import { assinarToken, COOKIE_ADMIN } from "@/lib/sessao-admin";
import { instanteDe } from "@/lib/tempo";
import {
  lerChavePix,
  salvarChavePix,
  TEMPLATES,
  validarChavePix,
  validarTemplate,
} from "@/lib/templates-admin";
import { aguardarEnviosPendentes, renderizarTemplate } from "@/lib/whatsapp";

import { aquecerConexao, bancoDeTeste, idDoCliente } from "./apoio/banco";
import { pedidoPost } from "./apoio/requisicao";

/** Segunda-feira, 09:00 em Sao Paulo. */
const AGORA = new Date("2026-10-05T12:00:00.000Z");
const UMA_HORA = 60 * 60 * 1_000;

const CLIENTE = "+5511900000810";
const OPERADOR = "recepcao-cancelamento";

const REGRAS: RegrasDeCancelamento = {
  horasParaCancelarDeGraca: 24,
  horasParaCobrancaIntegral: 12,
  percentualParcial: 50,
};

/** Os valores do seed, para devolver os parametros ao lugar depois de mexer. */
const PARAMETROS_DO_SEED = {
  duracaoMinimaMinutos: 60,
  janelaCancelamentoHoras: 24,
  cancelamentoCobrancaIntegralHoras: 12,
  cancelamentoCobrancaParcialPercentual: 50,
  antecedenciaMinimaMinutos: 60,
  antecedenciaMaximaDias: 60,
  maximoReservasAtivas: 0,
  mensagensHoraInicial: 8,
  mensagensHoraFinal: 21,
};

let salaCI: string;
let operadorId: string;

beforeAll(async () => {
  await aquecerConexao();
  const sala = await bancoDeTeste.sala.findUniqueOrThrow({
    where: { slug: "sala-ci" },
    select: { id: true },
  });
  salaCI = sala.id;
});

async function limpar(): Promise<void> {
  await bancoDeTeste.acaoRegistrada.deleteMany({ where: { usuarioNome: "Joana da Recepção" } });
  await bancoDeTeste.logMensagem.deleteMany({ where: { telefone: CLIENTE } });
  // Antes das reservas: o lancamento do "Recebi no balcao" e o demonstrativo
  // apontam para elas e para o cadastro do cliente.
  await bancoDeTeste.lancamento.deleteMany({
    where: { reserva: { telefone: CLIENTE } },
  });
  await bancoDeTeste.demonstrativo.deleteMany({
    where: { cliente: { reservas: { some: { telefone: CLIENTE } } } },
  });
  await bancoDeTeste.reserva.deleteMany({ where: { telefone: CLIENTE } });
  await bancoDeTeste.recorrencia.deleteMany({ where: { telefone: CLIENTE } });
  await bancoDeTeste.sessaoCliente.deleteMany({ where: { telefone: CLIENTE } });
  await bancoDeTeste.usuario.deleteMany({ where: { usuario: OPERADOR } });
  await bancoDeTeste.cliente.deleteMany({
    where: {
      telefones: { none: {} },
      reservas: { none: {} },
      contratos: { none: {} },
      demonstrativos: { none: {} },
      lancamentos: { none: {} },
      consumosEmporio: { none: {} },
    },
  });
}

beforeEach(async () => {
  await limpar();
  const criado = await bancoDeTeste.usuario.create({
    data: {
      nome: "Joana da Recepção",
      usuario: OPERADOR,
      senhaHash: await bcrypt.hash("nao-importa", 10),
    },
    select: { id: true },
  });
  operadorId = criado.id;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
});

afterEach(async () => {
  vi.useRealTimers();
  await limpar();
  await salvarParametros(PARAMETROS_DO_SEED);
});

afterAll(async () => {
  await bancoDeTeste.$disconnect();
});

// -----------------------------------------------------------------------------
// Apoio
// -----------------------------------------------------------------------------

const operador = () => ({ id: operadorId, nome: "Joana da Recepção" });

async function cookieDeAdmin(): Promise<string> {
  return `${COOKIE_ADMIN}=${await assinarToken(operadorId)}`;
}

/** Uma reserva que comeca daqui a tantas horas, com o valor dado. */
async function reservaEm(horasAFrente: number, valor = "40.00"): Promise<string> {
  const inicio = new Date(AGORA.getTime() + horasAFrente * UMA_HORA);
  const fim = new Date(inicio.getTime() + UMA_HORA);

  const reserva = await bancoDeTeste.reserva.create({
    data: {
      salaId: salaCI,
      nomeCliente: "Cliente de Teste",
      telefone: CLIENTE,
      clienteId: await idDoCliente(CLIENTE, "Cliente de Teste"),
      inicio,
      fim,
      duracaoMinutos: 60,
      valor,
      status: StatusReserva.CONFIRMADA,
      origem: OrigemReserva.PUBLICO,
      // A reserva precisa ter nascido ANTES do pedido de cancelamento: e o que
      // o motor confere para recusar hora impossivel.
      criadoEm: new Date(AGORA.getTime() - 10 * 24 * UMA_HORA),
    },
    select: { id: true },
  });

  return reserva.id;
}

function doBanco(id: string) {
  return bancoDeTeste.reserva.findUniqueOrThrow({ where: { id } });
}

// -----------------------------------------------------------------------------
// A conta, sem banco: as fronteiras
// -----------------------------------------------------------------------------

function contaDe(horasAFrente: number, valorCentavos = 4000) {
  return contarCancelamento({
    inicio: new Date(AGORA.getTime() + horasAFrente * UMA_HORA),
    pedidoEm: AGORA,
    valorCentavos,
    regras: REGRAS,
  });
}

describe("as tres faixas da cobranca", () => {
  it("mais de 24h antes: de graca", () => {
    expect(contaDe(25)).toMatchObject({ faixa: "LIVRE", percentual: 0, valorCentavos: 0 });
  });

  it("entre 24h e 12h: a porcentagem parcial", () => {
    expect(contaDe(20)).toMatchObject({ faixa: "PARCIAL", percentual: 50, valorCentavos: 2000 });
  });

  it("12h ou menos: o valor inteiro", () => {
    expect(contaDe(3)).toMatchObject({ faixa: "INTEGRAL", percentual: 100, valorCentavos: 4000 });
  });
});

describe("as fronteiras caem do lado da cobranca", () => {
  it("24h EM PONTO ja cobra os 50%", () => {
    expect(contaDe(24).faixa).toBe("PARCIAL");
  });

  it("um minuto a mais que 24h e de graca", () => {
    expect(contaDe(24 + 1 / 60).faixa).toBe("LIVRE");
  });

  it("12h EM PONTO ja cobra os 100%", () => {
    expect(contaDe(12).faixa).toBe("INTEGRAL");
  });

  it("um minuto a mais que 12h cobra a parcial", () => {
    expect(contaDe(12 + 1 / 60).faixa).toBe("PARCIAL");
  });
});

describe("o pedido que chega depois de a reserva comecar", () => {
  it("cobra o valor inteiro", () => {
    expect(contaDe(-2).faixa).toBe("INTEGRAL");
  });

  it("guarda a antecedencia NEGATIVA, em vez de esconder o sinal", () => {
    expect(contaDe(-2).horasQueFaltavam).toBe(-2);
    expect(antecedenciaPorExtenso(-2)).toBe("2 h depois do início");
  });

  it("escreve a antecedencia curta em minutos", () => {
    expect(antecedenciaPorExtenso(0.5)).toBe("faltando 30 min");
    expect(antecedenciaPorExtenso(11)).toBe("faltando 11 h");
  });
});

describe("a conta e em centavos", () => {
  it("50% de R$ 33,33 da R$ 16,67, e nao R$ 16,66 nem 16,665", () => {
    expect(contaDe(20, 3333).valorCentavos).toBe(1667);
  });

  it("usa a porcentagem do painel, e nao um 50 escrito no codigo", () => {
    const conta = contarCancelamento({
      inicio: new Date(AGORA.getTime() + 20 * UMA_HORA),
      pedidoEm: AGORA,
      valorCentavos: 4000,
      regras: { ...REGRAS, percentualParcial: 80 },
    });

    expect(conta).toMatchObject({ percentual: 80, valorCentavos: 3200 });
  });
});

// -----------------------------------------------------------------------------
// O cliente, no site
// -----------------------------------------------------------------------------

describe("o cliente cancela a qualquer hora, pagando", () => {
  it("faltando 20h: cancela e a taxa de 50% fica GRAVADA na reserva", async () => {
    const id = await reservaEm(20);

    const feito = await cancelarReserva({ reservaId: id, telefone: CLIENTE });

    expect(feito.ok).toBe(true);
    const reserva = await doBanco(id);
    expect(reserva.status).toBe(StatusReserva.CANCELADA);
    expect(reserva.cancelamentoPercentual).toBe(50);
    expect(reserva.cancelamentoValor?.toFixed(2)).toBe("20.00");
    expect(reserva.cancelamentoPedidoEm).not.toBeNull();
  });

  it("faltando 1h: cancela e paga 100% (antes disto era recusado)", async () => {
    const id = await reservaEm(1);

    expect((await cancelarReserva({ reservaId: id, telefone: CLIENTE })).ok).toBe(true);
    expect((await doBanco(id)).cancelamentoValor?.toFixed(2)).toBe("40.00");
  });

  it("faltando 30h: de graca, e a conta FICA REGISTRADA como feita", async () => {
    const id = await reservaEm(30);

    expect((await cancelarReserva({ reservaId: id, telefone: CLIENTE })).ok).toBe(true);

    const reserva = await doBanco(id);
    // O instante do pedido distingue "a conta deu zero" das 43 reservas
    // canceladas antes desta regra existir, que tem os quatro campos nulos.
    expect(reserva.cancelamentoPedidoEm).not.toBeNull();
    expect(reserva.cancelamentoValor).toBeNull();
    expect(reserva.cancelamentoPercentual).toBeNull();
  });
});

describe("remarcar continua preso ao prazo — e e isso que sustenta a taxa", () => {
  it("faltando 20h o cliente NAO remarca sozinho", async () => {
    const id = await reservaEm(20);

    const feito = await reagendarReserva({
      reservaId: id,
      telefone: CLIENTE,
      salaId: salaCI,
      inicio: instanteDe("2026-10-14", "09:00"),
      fim: instanteDe("2026-10-14", "10:00"),
    });

    // Sem esta recusa, bastaria empurrar a reserva para a semana seguinte e
    // cancelar depois com folga: o cliente desistiria faltando 20h e pagaria
    // zero.
    expect(feito.ok).toBe(false);
    expect(feito.ok === false && feito.falha.codigo).toBe("FORA_DO_PRAZO");
    expect((await doBanco(id)).status).toBe(StatusReserva.CONFIRMADA);
  });

  it("a recusa do remarcar oferece o cancelamento como saida", async () => {
    const id = await reservaEm(20);

    const feito = await reagendarReserva({
      reservaId: id,
      telefone: CLIENTE,
      salaId: salaCI,
      inicio: instanteDe("2026-10-14", "09:00"),
      fim: instanteDe("2026-10-14", "10:00"),
    });

    expect(feito.ok === false && feito.falha.motivo).toContain("cancelar");
  });

  it("a lista mostra o preco de cancelar ANTES de o cliente confirmar", async () => {
    await reservaEm(20);

    const lista = await listarDoTelefone(CLIENTE);

    expect(lista.futuras[0]?.cobrancaSeCancelarAgora).toEqual({
      percentual: 50,
      valor: "20.00",
    });
    expect(lista.futuras[0]?.podeRemarcar).toBe(false);
    expect(lista.futuras[0]?.podeCancelar).toBe(true);
  });
});

// -----------------------------------------------------------------------------
// A recepcao informa QUANDO O CLIENTE PEDIU
// -----------------------------------------------------------------------------

describe("a hora do pedido e a do cliente, nao a do sistema", () => {
  it("o caso da Giovanna: pediu com 32h, lancado com 2h — nao cobra", async () => {
    const id = await reservaEm(2);

    const feito = await cancelarComoAdmin({
      reservaId: id,
      operador: operador(),
      // A cliente mandou mensagem quando ainda faltavam 32h.
      pedidoEm: new Date(AGORA.getTime() - 30 * UMA_HORA),
    });

    expect(feito.ok).toBe(true);
    const reserva = await doBanco(id);
    expect(reserva.cancelamentoValor).toBeNull();
    // `canceladoEm` continua sendo quando o SISTEMA registrou: sao duas
    // informacoes diferentes e a equipe precisa das duas.
    expect(reserva.canceladoEm?.getTime()).toBe(AGORA.getTime());
    expect(reserva.cancelamentoPedidoEm?.getTime()).toBe(AGORA.getTime() - 30 * UMA_HORA);
  });

  it("sem informar nada, o pedido e de agora e a taxa sai normal", async () => {
    const id = await reservaEm(2);

    await cancelarComoAdmin({ reservaId: id, operador: operador() });

    expect((await doBanco(id)).cancelamentoValor?.toFixed(2)).toBe("40.00");
  });
});

describe("hora de pedido impossivel e recusada, sem tocar na reserva", () => {
  it("no futuro", async () => {
    const id = await reservaEm(2);
    const antes = await doBanco(id);

    const feito = await cancelarComoAdmin({
      reservaId: id,
      operador: operador(),
      pedidoEm: new Date(AGORA.getTime() + UMA_HORA),
    });

    expect(feito.ok).toBe(false);
    expect(feito.ok === false && feito.falha.motivo).toContain("futuro");
    expect(await doBanco(id)).toEqual(antes);
  });

  it("antes de a reserva existir", async () => {
    const id = await reservaEm(2);

    const feito = await cancelarComoAdmin({
      reservaId: id,
      operador: operador(),
      // A reserva nasceu 10 dias atras; 20 dias atras ela nao existia.
      pedidoEm: new Date(AGORA.getTime() - 20 * 24 * UMA_HORA),
    });

    expect(feito.ok).toBe(false);
    expect((await doBanco(id)).status).toBe(StatusReserva.CONFIRMADA);
  });
});

// -----------------------------------------------------------------------------
// O valor congela
// -----------------------------------------------------------------------------

describe("a taxa congela no instante do cancelamento", () => {
  it("mudar a porcentagem no painel NAO mexe no que ja foi cobrado", async () => {
    const id = await reservaEm(20);
    await cancelarReserva({ reservaId: id, telefone: CLIENTE });
    const antes = await doBanco(id);

    await salvarParametros({ ...PARAMETROS_DO_SEED, cancelamentoCobrancaParcialPercentual: 90 });

    // A linha INTEIRA, e nao so o valor: salvar parametro nao e gancho para
    // mexer em reserva nenhuma.
    expect(await doBanco(id)).toEqual(antes);
  });

  it("o proximo cancelamento ja sai pela porcentagem nova", async () => {
    await salvarParametros({ ...PARAMETROS_DO_SEED, cancelamentoCobrancaParcialPercentual: 90 });
    const id = await reservaEm(20);

    await cancelarReserva({ reservaId: id, telefone: CLIENTE });

    expect((await doBanco(id)).cancelamentoValor?.toFixed(2)).toBe("36.00");
  });

  it("mudar o preco da sala NAO mexe na taxa ja gravada", async () => {
    const id = await reservaEm(20);
    await cancelarReserva({ reservaId: id, telefone: CLIENTE });

    const sala = await bancoDeTeste.sala.findUniqueOrThrow({ where: { id: salaCI } });
    await bancoDeTeste.sala.update({
      where: { id: salaCI },
      data: { precoPorHora: sala.precoPorHora.toNumber() * 2 },
    });

    expect((await doBanco(id)).cancelamentoValor?.toFixed(2)).toBe("20.00");

    await bancoDeTeste.sala.update({
      where: { id: salaCI },
      data: { precoPorHora: sala.precoPorHora },
    });
  });
});

// -----------------------------------------------------------------------------
// Nada vaza para reserva ativa
// -----------------------------------------------------------------------------

describe("desfazer o cancelamento limpa a taxa", () => {
  it("a reserva volta ativa e SEM cobranca pendurada", async () => {
    const id = await reservaEm(2);
    await cancelarReserva({ reservaId: id, telefone: CLIENTE });
    expect((await doBanco(id)).cancelamentoValor).not.toBeNull();

    const feito = await mudarStatusComoAdmin({
      reservaId: id,
      mudanca: "DESFAZER_CANCELAMENTO",
      operador: operador(),
    });

    expect(feito.ok).toBe(true);
    const reserva = await doBanco(id);
    // Deixada ali, a reserva diria que esta ATIVA e que tem uma taxa de
    // cancelamento a receber — e o demonstrativo cobraria a taxa de algo que
    // vai acontecer. A trava do banco recusaria, entao esquecer de limpar
    // daria erro na hora em vez de passar calado.
    expect(reserva.status).toBe(StatusReserva.CONFIRMADA);
    expect(reserva.cancelamentoValor).toBeNull();
    expect(reserva.cancelamentoPedidoEm).toBeNull();
    expect(reserva.canceladoEm).toBeNull();
  });

  it("o banco RECUSA taxa de cancelamento em reserva ativa", async () => {
    const id = await reservaEm(2);

    await expect(
      bancoDeTeste.$executeRaw`
        UPDATE reservas
           SET cancelamento_percentual = 50, cancelamento_valor = 20.00
         WHERE id = ${id}::text`,
    ).rejects.toThrow();
  });
});

// -----------------------------------------------------------------------------
// A serie
// -----------------------------------------------------------------------------

describe("cancelar a serie inteira cobra SO a ocorrencia iminente", () => {
  it("duas ocorrencias, uma perto e uma longe: so a perto paga", async () => {
    const perto = await reservaEm(2);
    const longe = await reservaEm(24 * 7);

    const serie = await bancoDeTeste.recorrencia.create({
      data: {
        salaId: salaCI,
        nomeCliente: "Cliente de Teste",
        telefone: CLIENTE,
        diasDaSemana: [1],
        horaInicio: "09:00",
        horaFim: "10:00",
        frequencia: "SEMANAL",
        dataInicio: new Date("2026-10-05"),
        dataFim: new Date("2026-12-05"),
      },
      select: { id: true },
    });

    await bancoDeTeste.reserva.updateMany({
      where: { id: { in: [perto, longe] } },
      data: { recorrenciaId: serie.id },
    });

    const feito = await cancelarSerie({ recorrenciaId: serie.id, operador: operador() });

    expect(feito.ok).toBe(true);
    // Uma serie de 17 datas nao pode gerar 17 taxas: as outras 16 estao longe.
    expect((await doBanco(perto)).cancelamentoValor?.toFixed(2)).toBe("40.00");
    expect((await doBanco(longe)).cancelamentoValor).toBeNull();
  });
});

// -----------------------------------------------------------------------------
// Dispensar a cobranca
// -----------------------------------------------------------------------------

async function canceladaComTaxa(): Promise<string> {
  const id = await reservaEm(2);
  await cancelarReserva({ reservaId: id, telefone: CLIENTE });
  return id;
}

describe("a equipe pode dispensar a cobranca", () => {
  it("marca a dispensa, GUARDA o valor e registra no historico de acoes", async () => {
    const id = await canceladaComTaxa();

    const feito = await dispensarCobrancaDeCancelamento({
      reservaId: id,
      motivo: "O ar-condicionado quebrou e fomos nós que pedimos para desmarcar.",
      operador: operador(),
    });

    expect(feito.ok).toBe(true);
    const reserva = await doBanco(id);
    expect(reserva.cancelamentoDispensadoEm).not.toBeNull();
    // O valor FICA: sem ele ninguem saberia de quanto era a cobranca perdoada.
    expect(reserva.cancelamentoValor?.toFixed(2)).toBe("40.00");

    const acao = await bancoDeTeste.acaoRegistrada.findFirstOrThrow({
      where: { tipo: TipoDeAcao.COBRANCA_CANCELAMENTO_DISPENSADA },
    });
    expect(acao.motivo).toContain("ar-condicionado");
    expect(acao.usuarioNome).toBe("Joana da Recepção");
  });

  it("sem motivo escrito, recusa", async () => {
    const id = await canceladaComTaxa();

    const feito = await dispensarCobrancaDeCancelamento({
      reservaId: id,
      motivo: "  ",
      operador: operador(),
    });

    expect(feito.ok).toBe(false);
    expect((await doBanco(id)).cancelamentoDispensadoEm).toBeNull();
  });

});

// Em bloco separado so por tamanho: o contador de complexidade do projeto
// limita o comprimento de cada funcao, e um `describe` e uma funcao.
describe("a dispensa acontece UMA vez, e so onde ha taxa", () => {
  it("nao dispensa duas vezes, e nao dispensa o que nao tem taxa", async () => {
    const comTaxa = await canceladaComTaxa();
    await dispensarCobrancaDeCancelamento({
      reservaId: comTaxa,
      motivo: "cortesia",
      operador: operador(),
    });

    const segunda = await dispensarCobrancaDeCancelamento({
      reservaId: comTaxa,
      motivo: "cortesia de novo",
      operador: operador(),
    });
    expect(segunda.ok).toBe(false);

    const deGraca = await reservaEm(30);
    await cancelarReserva({ reservaId: deGraca, telefone: CLIENTE });
    const semTaxa = await dispensarCobrancaDeCancelamento({
      reservaId: deGraca,
      motivo: "nao ha o que dispensar",
      operador: operador(),
    });
    expect(semTaxa.ok).toBe(false);
  });
});

// -----------------------------------------------------------------------------
// Os parametros
// -----------------------------------------------------------------------------

describe("os tres numeros no painel", () => {
  it("recusa a faixa integral MAIOR que a janela de graca", async () => {
    const feito = await salvarParametros({
      ...PARAMETROS_DO_SEED,
      janelaCancelamentoHoras: 12,
      cancelamentoCobrancaIntegralHoras: 24,
    });

    // Com a integral por cima da janela, a porcentagem do meio nunca seria
    // usada: todo cancelamento cobrado sairia por 100% e ninguem veria erro.
    expect(feito.ok).toBe(false);
    expect(feito.ok === false && feito.falha.motivo).toContain("integral");
  });

  it("aceita os tres numeros do dono (24, 12, 50)", async () => {
    const feito = await salvarParametros(PARAMETROS_DO_SEED);

    expect(feito.ok).toBe(true);
  });
});

// -----------------------------------------------------------------------------
// Parte B — a agenda
// -----------------------------------------------------------------------------

/** Um bloco da agenda, do jeito que a tela recebe. */
function bloco(cancelamento: { dispensadoEm: string | null } | null, status = "CANCELADA") {
  return { tipo: "RESERVA", status, cancelamento };
}

const COBRADO = { dispensadoEm: null };
const DISPENSADO = { dispensadoEm: AGORA.toISOString() };

describe("o cancelamento de graca SOME da agenda; o cobrado FICA", () => {
  it("de graca (sem cobranca gravada) nao aparece", () => {
    expect(apareceNaAgenda(bloco(null), false)).toBe(false);
  });

  it("cobrado aparece, mesmo com a chavinha desligada", () => {
    expect(apareceNaAgenda(bloco(COBRADO), false)).toBe(true);
  });

  it("dispensado continua aparecendo: a equipe precisa ver o que perdoou", () => {
    expect(apareceNaAgenda(bloco(DISPENSADO), false)).toBe(true);
  });

  it("a chavinha traz de volta o de graca, para desfazer um engano", () => {
    expect(apareceNaAgenda(bloco(null), true)).toBe(true);
  });

  it("reserva ativa e bloqueio nunca somem", () => {
    expect(apareceNaAgenda(bloco(null, "CONFIRMADA"), false)).toBe(true);
    expect(apareceNaAgenda(bloco(null, "CONCLUIDA"), false)).toBe(true);
    expect(apareceNaAgenda({ tipo: "BLOQUEIO" }, false)).toBe(true);
  });
});

describe("as tres canceladas se distinguem na tela", () => {
  it("o cobrado NAO tem o nome riscado — ainda vale, ha dinheiro a receber", () => {
    const estilo = estiloDoItem("RESERVA", "CANCELADA", COBRADO);

    expect(estilo.caixa).not.toContain("line-through");
    expect(estilo.rotulo).toBe("Cancelada · cobrar");
  });

  it("o dispensado e apagado, e nao vermelho forte", () => {
    const estilo = estiloDoItem("RESERVA", "CANCELADA", DISPENSADO);

    expect(estilo.rotulo).toBe("Cancelada · dispensada");
    expect(estilo.caixa).not.toContain("bg-destructive/10");
  });

  it("a cancelada sem cobranca mantem o estilo de sempre", () => {
    expect(estiloDoItem("RESERVA", "CANCELADA", null).rotulo).toBe("Cancelada");
  });
});

describe("a frase que a agenda mostra vem pronta do servidor", () => {
  it("sem cobranca, nao ha frase nenhuma", async () => {
    const id = await reservaEm(30);
    await cancelarComoAdmin({ reservaId: id, operador: operador() });

    expect(cancelamentoNaTela(await doBanco(id))).toBeNull();
  });

  it("com cobranca, escreve a hora, quanto faltava e o valor ja calculado", async () => {
    const id = await reservaEm(11);
    await cancelarComoAdmin({ reservaId: id, operador: operador() });

    const naTela = cancelamentoNaTela(await doBanco(id));

    expect(naTela).toMatchObject({ percentual: 100, valor: "40.00", horasQueFaltavam: 11 });
    // A equipe nao faz conta nenhuma: o numero esta escrito.
    expect(naTela?.resumo).toContain("faltando 11 h");
    expect(naTela?.resumo).toContain("R$ 40,00");
    expect(naTela?.resumo).toContain("100%");
  });

  it("dispensada, a frase diz que NAO e para cobrar", async () => {
    const id = await reservaEm(11);
    await cancelarComoAdmin({ reservaId: id, operador: operador() });
    await dispensarCobrancaDeCancelamento({
      reservaId: id,
      motivo: "o ar da sala quebrou",
      operador: operador(),
    });

    const naTela = cancelamentoNaTela(await doBanco(id));

    expect(naTela?.dispensadoEm).not.toBeNull();
    expect(naTela?.resumo).toContain("DISPENSADA");
  });
});

/*
 * O CONTRATO DA ROTA e a hora do RELOGIO DE SAO PAULO ("2026-10-05T07:00"), e
 * nao um instante universal. Quem converte e o servidor, com `instanteDe`.
 *
 * HONESTIDADE SOBRE O QUE ESTES TESTES ALCANCAM: a suite roda com
 * TZ="America/Sao_Paulo" (vitest.config.mts), entao eles NAO distinguiriam
 * `instanteDe` de um `new Date()` ingenuo — os dois dariam o mesmo resultado
 * aqui, e so divergiriam num container em UTC. O que eles travam e o CONTRATO:
 * a rota aceita o relogio de parede e RECUSA um instante com fuso dentro. E e
 * essa recusa que impede alguem de voltar ao `z.string().datetime()`, que era
 * onde a conversao errada entrava.
 */
describe("a rota de cancelar recebe a hora do pedido no relogio de Sao Paulo", () => {
  it("aceita o relogio de parede e cobra pela faixa certa", async () => {
    // Reserva as 20:00 de hoje (faltam 11h a partir das 09:00).
    const id = await reservaEm(11);

    const resposta = await postCancelarAdmin(
      pedidoPost(
        `/api/admin/reservas/${id}/cancelar`,
        { pedidoEm: "2026-10-05T07:00" },
        { cookie: await cookieDeAdmin() },
      ),
      { params: Promise.resolve({ id }) },
    );

    expect(resposta.status).toBe(200);

    const reserva = await doBanco(id);

    // 07:00 em Sao Paulo = 10:00 UTC. Faltavam 13h — a faixa dos 50%.
    // Lido como UTC, daria 10h e cobraria 100%.
    expect(reserva.cancelamentoPedidoEm?.toISOString()).toBe("2026-10-05T10:00:00.000Z");
    expect(reserva.cancelamentoPercentual).toBe(50);
    expect(reserva.cancelamentoValor?.toFixed(2)).toBe("20.00");
  });

});

describe("hora de pedido mal escrita e recusada pela rota", () => {
  it("um instante com fuso dentro: o contrato e o relogio de parede", async () => {
    const id = await reservaEm(11);

    const resposta = await postCancelarAdmin(
      pedidoPost(
        `/api/admin/reservas/${id}/cancelar`,
        { pedidoEm: "2026-10-05T10:00:00.000Z" },
        { cookie: await cookieDeAdmin() },
      ),
      { params: Promise.resolve({ id }) },
    );

    expect(resposta.status).toBe(400);
    expect((await doBanco(id)).status).toBe(StatusReserva.CONFIRMADA);
  });

  it("hora torta e recusada, e a reserva fica de pe", async () => {
    const id = await reservaEm(11);

    const resposta = await postCancelarAdmin(
      pedidoPost(
        `/api/admin/reservas/${id}/cancelar`,
        { pedidoEm: "ontem de manha" },
        { cookie: await cookieDeAdmin() },
      ),
      { params: Promise.resolve({ id }) },
    );

    expect(resposta.status).toBe(400);
    expect((await doBanco(id)).status).toBe(StatusReserva.CONFIRMADA);
  });
});

// -----------------------------------------------------------------------------
// Parte D — ONDE O DINHEIRO APARECE
// -----------------------------------------------------------------------------

/** O periodo que cobre as reservas de teste (todas em 05 e 06/10/2026). */
const PERIODO = { de: "2026-10-01", ate: "2026-10-31" } as const;

/** Cancela pela recepcao e devolve o cadastro do cliente daquela reserva. */
async function cancelada(horasAFrente: number, valor = "40.00"): Promise<string> {
  const id = await reservaEm(horasAFrente, valor);
  const feito = await cancelarComoAdmin({ reservaId: id, operador: operador() });

  if (!feito.ok) {
    throw new Error(`não cancelou: ${feito.falha.motivo}`);
  }

  return id;
}

async function demonstrativoDoCliente(cotaHoras?: number) {
  const reserva = await bancoDeTeste.reserva.findFirstOrThrow({
    where: { telefone: CLIENTE },
    select: { clienteId: true },
  });

  const montado = await montarDoPeriodo({
    clienteId: reserva.clienteId,
    de: PERIODO.de,
    ate: PERIODO.ate,
    ...(cotaHoras === undefined ? {} : { cotaHoras }),
  });

  if (!montado.ok) {
    throw new Error(`não montou: ${montado.falha.motivo}`);
  }

  return montado.dados;
}

describe("o cancelamento cobrado entra no demonstrativo, fora das horas", () => {
  it("vira linha propria, com o dia da RESERVA e a porcentagem", async () => {
    await cancelada(20);

    const documento = await demonstrativoDoCliente();

    expect(documento.cancelamentos).toHaveLength(1);
    expect(documento.cancelamentos[0]).toMatchObject({
      dia: "2026-10-06",
      percentual: 50,
      valorCentavos: 2_000,
    });
    expect(documento.valorDosCancelamentosCentavos).toBe(2_000);
    expect(documento.totalCentavos).toBe(2_000);
  });

  it("NAO vira hora usada — a pessoa nao usou a sala", async () => {
    await cancelada(20);

    const documento = await demonstrativoDoCliente();

    // O caso da Giovanna: ela paga a taxa e nao ocupou a sala. Somar como hora
    // faria o relatorio dizer que ela veio, e a cota do plano seria consumida
    // por uma reserva que nao aconteceu.
    expect(documento.horas).toBe(0);
    expect(documento.itens).toHaveLength(0);
    expect(documento.valorDasHorasCentavos).toBe(0);
  });

  it("NAO come a cota de horas do plano", async () => {
    await cancelada(20);

    const documento = await demonstrativoDoCliente(1);

    expect(documento.horasNaCota).toBe(0);
    expect(documento.horasCobradas).toBe(0);
    // A cota e das HORAS. O cancelamento fica inteiro.
    expect(documento.totalCentavos).toBe(2_000);
  });
});

describe("o que NAO entra no demonstrativo, e o que congela nele", () => {
  it("o cancelamento de graca nao entra", async () => {
    await cancelada(30);

    const documento = await demonstrativoDoCliente();

    expect(documento.cancelamentos).toEqual([]);
    expect(documento.totalCentavos).toBe(0);
  });

  it("a cobranca DISPENSADA nao entra", async () => {
    const id = await cancelada(20);

    const dispensa = await dispensarCobrancaDeCancelamento({
      reservaId: id,
      operador: operador(),
      motivo: "o ar da sala quebrou e fomos nos que desmarcamos",
    });
    expect(dispensa.ok).toBe(true);

    const documento = await demonstrativoDoCliente();

    expect(documento.cancelamentos).toEqual([]);
    expect(documento.totalCentavos).toBe(0);
  });

});

describe("SALVAR CONGELA o cancelamento no documento", () => {
  it("dispensar depois nao muda o documento emitido", async () => {
    const id = await cancelada(20);
    const reserva = await doBanco(id);

    const salvo = await salvar({
      clienteId: reserva.clienteId,
      de: PERIODO.de,
      ate: PERIODO.ate,
      linhasExtras: [],
      totalAjustado: null,
      lembrarPreco: false,
    });
    if (!salvo.ok) {
      throw new Error(salvo.falha.motivo);
    }

    await dispensarCobrancaDeCancelamento({
      reservaId: id,
      operador: operador(),
      motivo: "cortesia combinada depois de emitido",
    });

    const guardado = await buscar(salvo.dados.id ?? "");

    expect(guardado?.cancelamentos).toHaveLength(1);
    expect(guardado?.valorDosCancelamentosCentavos).toBe(2_000);
    expect(guardado?.totalCentavos).toBe(2_000);
  });
});

describe('"Recebi no balcao" aceita a cancelada PELA TAXA', () => {
  it("lanca R$ 20,00, e nao os R$ 40,00 da reserva", async () => {
    const id = await cancelada(20);

    const recebido = await registrarRecebimentoDaReserva({
      reservaId: id,
      operador: operador(),
    });

    expect(recebido.ok).toBe(true);
    if (!recebido.ok) return;

    expect(recebido.dados.valor).toBe("20.00");
    expect(recebido.dados.descricao).toContain("Cancelamento fora do prazo");
  });

  it("recusa o cancelamento de graca, dizendo o que fazer", async () => {
    const id = await cancelada(30);

    const recebido = await registrarRecebimentoDaReserva({
      reservaId: id,
      operador: operador(),
    });

    expect(recebido.ok).toBe(false);
    if (recebido.ok) return;

    expect(recebido.falha.codigo).toBe("RESERVA_CANCELADA");
    expect(await bancoDeTeste.lancamento.count({ where: { reservaId: id } })).toBe(0);
  });

});

describe("a dispensa vale no balcao: o botao recusa, com outra mensagem", () => {
  it("recusa quando a equipe DISPENSOU, e a recusa diz isso", async () => {
    const id = await cancelada(20);
    await dispensarCobrancaDeCancelamento({
      reservaId: id,
      operador: operador(),
      motivo: "problema nosso, nao vamos cobrar",
    });

    const recebido = await registrarRecebimentoDaReserva({
      reservaId: id,
      operador: operador(),
    });

    expect(recebido.ok).toBe(false);
    if (recebido.ok) return;

    // A mensagem precisa ser OUTRA: "dispensada" e "nao ha cobranca" levam a
    // equipe a lugares diferentes. Com o texto generico, quem dispensou por
    // engano nao teria como entender por que o botao recusa.
    expect(recebido.falha.motivo).toContain("dispensada");
    expect(await bancoDeTeste.lancamento.count({ where: { reservaId: id } })).toBe(0);
  });
});

describe("o aviso da agenda compara o caixa com a TAXA, nao com o valor cheio", () => {
  it("taxa paga por inteiro: nao ha diferenca nenhuma a avisar", () => {
    // ESTE E O TESTE QUE IMPORTA. Comparando com o valor CHEIO da reserva, uma
    // taxa de 50% paga corretamente apareceria como "faltam R$ 20,00" — e a
    // recepcao cobraria duas vezes a mesma cliente.
    expect(
      conferirCaixaDaReserva({
        status: "CANCELADA",
        valorDaReserva: "40.00",
        valorRecebido: "20.00",
        taxaDeCancelamento: "20.00",
        historico: [],
      }),
    ).toBeNull();
  });

  it("recebeu menos que a taxa: avisa o que falta e libera o complemento", () => {
    const aviso = conferirCaixaDaReserva({
      status: "CANCELADA",
      valorDaReserva: "40.00",
      valorRecebido: "5.00",
      taxaDeCancelamento: "20.00",
      historico: [],
    });

    expect(aviso?.diferencaCentavos).toBe(1_500);
    expect(aviso?.podeRegistrarComplemento).toBe(true);
    expect(aviso?.motivo).toContain("cancelamento fora do prazo");
  });

});

describe("a cancelada SEM taxa segue a regra antiga", () => {
  it("o recebido inteiro continua sendo SOBRA, sem botao", () => {
    const aviso = conferirCaixaDaReserva({
      status: "CANCELADA",
      valorDaReserva: "40.00",
      valorRecebido: "40.00",
      taxaDeCancelamento: null,
      historico: [],
    });

    // O caso antigo, que continua valendo: o caixa tem o dinheiro de algo que
    // nao aconteceu. Devolver e conversa com o cliente, nao linha de caixa.
    expect(aviso?.diferencaCentavos).toBe(-4_000);
    expect(aviso?.podeRegistrarComplemento).toBe(false);
  });

  it("a reserva cancelada SEM nada no caixa nao avisa nada", () => {
    expect(
      conferirCaixaDaReserva({
        status: "CANCELADA",
        valorDaReserva: "40.00",
        valorRecebido: null,
        taxaDeCancelamento: "20.00",
        historico: [],
      }),
    ).toBeNull();
  });
});

describe("a taxa entra no faturamento do cliente; as horas, nao", () => {
  it("zero hora e R$ 20,00 na mesma tela, sem se contradizer", async () => {
    const id = await cancelada(20);
    const reserva = await doBanco(id);

    const detalhe = await montarDetalheDoCliente(PERIODO, reserva.clienteId);

    expect(detalhe?.horas).toBe(0);
    expect(detalhe?.faturamentoCentavos).toBe(2_000);
  });

  it("dispensada sai do faturamento", async () => {
    const id = await cancelada(20);
    const reserva = await doBanco(id);
    await dispensarCobrancaDeCancelamento({
      reservaId: id,
      operador: operador(),
      motivo: "cortesia",
    });

    const detalhe = await montarDetalheDoCliente(PERIODO, reserva.clienteId);

    expect(detalhe?.faturamentoCentavos).toBe(0);
  });
});

// -----------------------------------------------------------------------------
// Parte E — AS MENSAGENS
// -----------------------------------------------------------------------------

async function tiposEnviados(): Promise<string[]> {
  await aguardarEnviosPendentes();
  const linhas = await bancoDeTeste.logMensagem.findMany({
    where: { telefone: CLIENTE },
    select: { tipo: true },
  });
  return linhas.map((linha) => linha.tipo);
}

describe("qual mensagem sai no cancelamento", () => {
  it("de graca: o texto de sempre", async () => {
    const id = await reservaEm(30);

    await postCancelarAdmin(
      pedidoPost(`/api/admin/reservas/${id}/cancelar`, {}, { cookie: await cookieDeAdmin() }),
      { params: Promise.resolve({ id }) },
    );

    expect(await tiposEnviados()).toEqual(["reserva_cancelada"]);
  });

  it("cobrado: o modelo proprio, com o valor e o Pix", async () => {
    const id = await reservaEm(20);

    await postCancelarAdmin(
      pedidoPost(`/api/admin/reservas/${id}/cancelar`, {}, { cookie: await cookieDeAdmin() }),
      { params: Promise.resolve({ id }) },
    );

    // Dois textos diferentes de proposito: um diz "esta cancelada, tudo certo"
    // e o outro diz "esta cancelada E voce precisa pagar tanto". Mandar o
    // primeiro para quem foi cobrado faria o cliente descobrir a taxa so
    // quando a equipe cobrasse.
    expect(await tiposEnviados()).toEqual(["cancelamento_cobrado"]);
  });

});

describe("cancelar a serie: so a ocorrencia iminente tem taxa", () => {
  it("as outras 16 datas estao longe da janela", async () => {
    const recorrencia = await bancoDeTeste.recorrencia.create({
      data: {
        salaId: salaCI,
        telefone: CLIENTE,
        nomeCliente: "Cliente de Teste",
        diasDaSemana: [1],
        horaInicio: "09:00",
        horaFim: "10:00",
        frequencia: "SEMANAL",
        dataInicio: new Date(AGORA),
        dataFim: new Date(AGORA.getTime() + 60 * 24 * UMA_HORA),
      },
      select: { id: true },
    });

    const perto = await reservaEm(20);
    const longe = await reservaEm(200);
    await bancoDeTeste.reserva.updateMany({
      where: { id: { in: [perto, longe] } },
      data: { recorrenciaId: recorrencia.id },
    });

    const feito = await cancelarSerie({ recorrenciaId: recorrencia.id, operador: operador() });
    expect(feito.ok).toBe(true);
    if (!feito.ok) return;

    expect(feito.dados.taxas).toEqual([{ reservaId: perto, cobranca: { percentual: 50, valor: "20.00" } }]);
  });
});

describe("o modelo e a chave Pix", () => {
  it("o modelo existe e aceita {{valor}} e {{pix}}", () => {
    const definicao = TEMPLATES.find((item) => item.chave === "cancelamento_cobrado");

    expect(definicao?.variaveis).toContain("valor");
    expect(definicao?.variaveis).toContain("pix");
  });

  it("a variavel que nao existe nesta mensagem e recusada antes de salvar", () => {
    const definicao = TEMPLATES.find((item) => item.chave === "cancelamento_cobrado");
    if (!definicao) throw new Error("modelo não cadastrado");

    expect(validarTemplate(definicao, "Taxa de {{valor}}. Pix: {{pix}}")).toBeNull();
    expect(validarTemplate(definicao, "Use o {{link}}")).toContain("não existe");
  });

});

describe("a chave Pix", () => {
  it("guarda e devolve a chave, sem exigir formato de CNPJ", async () => {
    const salvo = await salvarChavePix(" 12.345.678/0001-90 ");

    expect(salvo.ok).toBe(true);
    expect(await lerChavePix()).toBe("12.345.678/0001-90");

    // Chave Pix pode ser CNPJ, CPF, telefone, e-mail ou chave aleatoria.
    // Recusar o formato faria o sistema impedir uma chave que funciona.
    expect(validarChavePix("recepcao@multcoworking.com.br")).toBeNull();
    expect(validarChavePix("x".repeat(200))).toContain("longa demais");
  });

  it("A CHAVE VAZIA nao deixa {{pix}} escrito na mensagem do cliente", async () => {
    await salvarChavePix("");

    const modelo = await bancoDeTeste.templateMensagem.findUniqueOrThrow({
      where: { chave: "cancelamento_cobrado" },
      select: { texto: true },
    });

    const texto = renderizarTemplate(modelo.texto, {
      nome: "Maria",
      sala: "Sala CI",
      data: "06/10 (terça-feira)",
      inicio: "09:00",
      fim: "10:00",
      valor: "R$ 20,00",
      pix: await lerChavePix(),
    });

    // Vazio e um estado NORMAL, e a mensagem precisa sair de todo jeito: o
    // cliente tem de saber que foi cobrado. O que nao pode e ele receber
    // "{{pix}}" escrito no meio da frase.
    expect(texto).not.toContain("{{");
    expect(texto).toContain("R$ 20,00");
  });

});

describe("a chave colada aparece na mensagem", () => {
  it("o cliente recebe o CNPJ para copiar", async () => {
    await salvarChavePix("12.345.678/0001-90");

    const modelo = await bancoDeTeste.templateMensagem.findUniqueOrThrow({
      where: { chave: "cancelamento_cobrado" },
      select: { texto: true },
    });

    expect(
      renderizarTemplate(modelo.texto, { valor: "R$ 20,00", pix: await lerChavePix() }),
    ).toContain("12.345.678/0001-90");
  });
});
