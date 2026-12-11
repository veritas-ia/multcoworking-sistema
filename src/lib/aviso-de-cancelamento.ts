/**
 * O WHATSAPP DO CANCELAMENTO — qual dos dois textos sai (Fase do cancelamento
 * cobrado, 11/12/2026).
 *
 * As tres portas que cancelam (o cliente na area "Minhas reservas", a recepcao
 * na agenda e o cancelamento da serie inteira) mandavam a MESMA mensagem. Com
 * a cobranca, elas passaram a ter dois casos:
 *
 *   - de graca ....... `reserva_cancelada`, o texto de sempre;
 *   - cobrado ........ `cancelamento_cobrado`, com o valor e a chave Pix.
 *
 * ISTO MORA NUM LUGAR SO de proposito. Escrita em cada rota, a escolha
 * divergiria: bastaria uma delas esquecer o caso cobrado para o cliente ser
 * cobrado e receber a mensagem dizendo que estava tudo certo — e ninguem do
 * coworking veria isso, porque a mensagem vai para o telefone dele.
 *
 * A CHAVE PIX E LIDA AQUI, e nao recebida de quem chama: e o mesmo motivo de o
 * valor nao vir da tela. Uma rota que esquecesse de passar a chave mandaria a
 * mensagem com o Pix em branco, e o cliente nao teria como pagar.
 */
import { ChaveTemplate } from "@/generated/prisma/enums";
import { lerChavePix } from "@/lib/templates-admin";
import { dataAmigavelDe, horaLocalDe } from "@/lib/tempo";
import { dispararMensagem } from "@/lib/whatsapp";

/**
 * O que a taxa precisa ter para a mensagem mudar. Nulo = foi de graca.
 *
 * Aceita `undefined` porque `ReservaAfetada` e um tipo compartilhado com
 * outras acoes da agenda (remarcar, esticar), onde o campo nem existe. Os dois
 * significam a mesma coisa aqui — nao ha taxa —, e obrigar quem chama a
 * escrever `?? null` nao melhoraria nada: o caso de verdade continuaria sendo
 * "sem cobranca".
 */
export type CobrancaParaOAviso = { percentual: number; valor: string } | null | undefined;

export type ReservaDoAviso = {
  id: string;
  telefone: string;
  nomeCliente: string;
  sala: string;
  inicio: Date;
  fim: Date;
};

/**
 * Manda o aviso de cancelamento para o cliente.
 *
 * Nao e `await`-ado por quem chama (o `dispararMensagem` tambem nao era): o
 * cancelamento JA ACONTECEU no banco, e deixar a resposta da tela esperando o
 * WhatsApp faria a recepcionista achar que o botao travou. Mas aqui ha uma
 * leitura no banco antes do envio, entao a funcao e `async` e quem chama usa
 * `void`.
 */
export async function avisarDoCancelamento(
  reserva: ReservaDoAviso,
  cobranca: CobrancaParaOAviso,
): Promise<void> {
  const comuns = {
    nome: reserva.nomeCliente,
    sala: reserva.sala,
    data: dataAmigavelDe(reserva.inicio),
    inicio: horaLocalDe(reserva.inicio),
    fim: horaLocalDe(reserva.fim),
  };

  if (!cobranca) {
    dispararMensagem({
      chave: ChaveTemplate.reserva_cancelada,
      telefone: reserva.telefone,
      reservaId: reserva.id,
      variaveis: comuns,
    });
    return;
  }

  dispararMensagem({
    chave: ChaveTemplate.cancelamento_cobrado,
    telefone: reserva.telefone,
    reservaId: reserva.id,
    variaveis: {
      ...comuns,
      // O VALOR COBRADO, nunca o da reserva. Sao numeros diferentes na faixa
      // de 50%, e mandar o cheio cobraria o dobro do devido.
      valor: `R$ ${cobranca.valor.replace(".", ",")}`,
      pix: await lerChavePix(),
    },
  });
}
