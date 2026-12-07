/**
 * O CAIXA CONCORDA COM A RESERVA? (01/12/2026)
 *
 * O PROBLEMA, com o cenario real: o cliente pagou R$ 40 no balcao e a recepcao
 * clicou em "Recebi". Depois ele ficou mais 30 minutos, e a equipe usou o
 * "Ficou mais tempo": a reserva passou a valer R$ 60. O caixa continuou com
 * R$ 40, e NAO HAVIA COMO REGISTRAR os R$ 20 — nem aviso de que faltavam.
 *
 * Vale para os tres caminhos que mexem numa reserva ja recebida:
 *
 *   - ESTICAR o termino: a reserva vale mais, o caixa fica para tras;
 *   - REMARCAR: o valor e recalculado para o horario novo, e pode ficar maior
 *     OU MENOR que o recebido;
 *   - CANCELAR: o caixa segue com o dinheiro de uma reserva que nao aconteceu.
 *
 * A DECISAO DO DONO: o sistema NAO acerta sozinho.
 *
 * Palavra dele: *"seria interessante acertar sozinho, porem com uma
 * observacao do que seria esse acrescimo e do por que o valor esta diferente.
 * Mas eu acho que o manual, de deixar a pessoa registrar, por enquanto, e mais
 * seguro."*
 *
 * E a decisao certa, e a razao e simples de dizer: acertar sozinho faria o
 * caixa afirmar que entrou dinheiro que ninguem recebeu. O cliente pode ter
 * ficado meia hora a mais e ido embora sem pagar — e nesse caso o numero certo
 * no caixa e R$ 40, nao R$ 60. Quem sabe se o dinheiro entrou e quem estava no
 * balcao.
 *
 * ENTAO O QUE O SISTEMA FAZ: mostra a diferenca, explica DE ONDE ela veio, e
 * deixa a recepcao registrar num clique — com o valor calculado AQUI, nunca
 * digitado. Este modulo e a parte que calcula e explica.
 *
 * E UM MODULO PURO, sem banco, por dois motivos: a regra e conta de dinheiro e
 * precisa de teste, e a rota que a usa e um "route.ts", que no Next 15 nao
 * pode exportar nada alem dos metodos HTTP.
 */
import type { EntradaDeHistorico } from "@/lib/historico-reserva";

export type ConferenciaDoCaixa = {
  /**
   * Em centavos. POSITIVO: falta dinheiro no caixa. NEGATIVO: ha mais no
   * caixa do que a reserva vale hoje.
   *
   * Em centavos de proposito, como todo dinheiro deste sistema: somar reais em
   * ponto flutuante acumula diferenca.
   */
  diferencaCentavos: number;
  /**
   * A frase que explica de onde veio a diferenca, pronta.
   *
   * Escrita AQUI, e nao na tela: e explicacao de dinheiro, e montada no
   * navegador ela viveria em dois lugares, com as duas versoes divergindo na
   * primeira mudanca de regra.
   */
  motivo: string;
  /**
   * So quando FALTA: a recepcao pode registrar a diferenca num clique.
   *
   * Quando ha dinheiro A MAIS nao existe botao, de proposito: devolver e
   * decisao da equipe com o cliente, e pode nao haver devolucao nenhuma (o
   * cliente desmarcou em cima da hora e nao foi reembolsado). Um botao
   * "devolver" transformaria uma conversa numa linha de caixa automatica.
   */
  podeRegistrarComplemento: boolean;
};

/** "60.00" -> 6000. O valor vem do banco, sempre com duas casas. */
function emCentavos(reais: string): number {
  return Math.round(Number(reais) * 100);
}

/** R$ 1.234,50, para as frases deste modulo. */
function emReais(centavos: number): string {
  return `R$ ${(centavos / 100).toFixed(2).replace(".", ",")}`;
}

/**
 * Quanto JA FOI RECEBIDO desta reserva, somando os complementos.
 *
 * A linha do caixa ligada a reserva guarda o primeiro recebimento; cada
 * complemento e uma linha PROPRIA, no dia em que aquele dinheiro entrou. Ver
 * "registrarComplementoDaReserva" para o porque de nao engordar a primeira.
 */
export function recebidoDaReserva(entrada: {
  valorRecebido: string | null;
  historico: EntradaDeHistorico[];
}): number {
  if (entrada.valorRecebido === null) {
    return 0;
  }

  return entrada.historico.reduce(
    (soma, linha) =>
      linha.acao === "COMPLEMENTO" && linha.complemento
        ? soma + emCentavos(linha.complemento.valor)
        : soma,
    emCentavos(entrada.valorRecebido),
  );
}

/**
 * A ultima mudanca de horario registrada, para explicar a diferenca.
 *
 * Le o historico de tras para frente: o que interessa e a mudanca mais
 * recente, que e a que a recepcao acabou de fazer e esta olhando na tela.
 */
function ultimaMudancaDeHorario(
  historico: EntradaDeHistorico[],
): EntradaDeHistorico | null {
  for (let i = historico.length - 1; i >= 0; i -= 1) {
    const linha = historico[i]!;

    if (linha.acao === "ESTENDIDA" || linha.acao === "REAGENDADA") {
      return linha;
    }
  }

  return null;
}

/** "30 min a mais" / "1 h a mais" / "1 h 30 min a mais". */
function tempoPorExtenso(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;

  if (horas === 0) {
    return `${resto} min`;
  }

  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

/**
 * CONFERE O CAIXA CONTRA A RESERVA.
 *
 * Devolve nulo quando nao ha nada a dizer — e isto cobre o caso mais comum de
 * todos: a reserva SEM recebimento. Nulo ali nao e falta de informacao: o
 * mensalista paga as horas dele no demonstrativo, no fim do ciclo, e cobrar um
 * recebimento no balcao dele contaria o mesmo dinheiro duas vezes.
 */
export function conferirCaixaDaReserva(entrada: {
  /** O valor que a reserva vale HOJE, como "60.00". */
  valorDaReserva: string;
  /** O valor da linha do caixa ligada a ela, ou nulo se nao houver. */
  valorRecebido: string | null;
  status: string;
  historico: EntradaDeHistorico[];
}): ConferenciaDoCaixa | null {
  // SEM RECEBIMENTO NAO HA O QUE CONFERIR. O dinheiro desta reserva nao
  // passou pelo caixa, e nem deveria.
  if (entrada.valorRecebido === null) {
    return null;
  }

  const noCaixa = recebidoDaReserva(entrada);

  /*
   * CANCELADA É O CASO À PARTE, e nao uma diferenca de valor.
   *
   * Comparando o valor da reserva com o recebido, uma reserva cancelada sem
   * mais nenhuma mudanca daria diferenca ZERO — e o aviso nunca apareceria,
   * escondendo justamente o problema: o caixa tem o dinheiro de algo que nao
   * aconteceu. Entao aqui a "sobra" e o recebido inteiro.
   */
  if (entrada.status === "CANCELADA") {
    return {
      diferencaCentavos: -noCaixa,
      motivo: `a reserva foi cancelada e o caixa continua com ${emReais(noCaixa)} recebidos`,
      podeRegistrarComplemento: false,
    };
  }

  const diferencaCentavos = emCentavos(entrada.valorDaReserva) - noCaixa;

  if (diferencaCentavos === 0) {
    return null;
  }

  return {
    diferencaCentavos,
    motivo: motivoDaDiferenca(diferencaCentavos, entrada.historico),
    podeRegistrarComplemento: diferencaCentavos > 0,
  };
}

/** De onde veio a diferenca, em uma frase. */
function motivoDaDiferenca(
  diferencaCentavos: number,
  historico: EntradaDeHistorico[],
): string {
  const mudanca = ultimaMudancaDeHorario(historico);

  if (mudanca?.acao === "ESTENDIDA" && mudanca.extra) {
    return `o cliente ficou ${tempoPorExtenso(mudanca.extra.minutos)} a mais`;
  }

  if (mudanca?.acao === "REAGENDADA") {
    return diferencaCentavos > 0
      ? "a reserva foi remarcada e passou a valer mais"
      : "a reserva foi remarcada e passou a valer menos";
  }

  /*
   * O FALLBACK NAO INVENTA MOTIVO.
   *
   * Pode nao haver mudanca registrada — uma correcao feita direto no banco,
   * por exemplo. Dizer "o cliente ficou mais tempo" nesse caso seria afirmar
   * algo que ninguem sabe; dizer que o valor mudou e o que se tem.
   */
  return diferencaCentavos > 0
    ? "o valor da reserva ficou maior que o recebido"
    : "o valor da reserva ficou menor que o recebido";
}
