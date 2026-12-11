"use client";

import { emReais } from "@/components/reserva/datas";

import type { ReservaDoCliente } from "./api";

/**
 * O PREÇO DO CANCELAMENTO, na frente da pessoa ANTES de ela confirmar.
 *
 * Regra do dono (09/12/2026): o cliente passou a poder cancelar a qualquer
 * hora, pagando 50% dentro de 24h e 100% dentro de 12h. Cobrar sem avisar
 * antes seria indefensável — e o aviso tem de vir antes do botão, não depois.
 *
 * E ele diz, em uma linha, a parte que mais gera discussão no balcão: fazer
 * uma reserva nova NÃO zera esta cobrança. Palavra do dono: "não vai isentar
 * ela da reserva cancelada, em nenhuma hipótese."
 *
 * NULO quando o cancelamento é de graça — não existe "cobrança de R$ 0,00".
 *
 * O VALOR VEM DO SERVIDOR, do congelado na reserva. Esta tela não multiplica
 * nada: é a mesma regra que existe desde os R$ 70 cobrados a mais na planilha
 * da Toca.
 */
export function CobrancaDoCancelamento({ reserva }: { reserva: ReservaDoCliente }) {
  const cobranca = reserva.cobrancaSeCancelarAgora;

  if (!cobranca) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border-2 border-destructive bg-destructive/10 p-4 text-sm leading-relaxed">
      <p className="text-base font-bold text-destructive">
        Este cancelamento será cobrado:{" "}
        {emReais(Math.round(Number(cobranca.valor) * 100))} ({cobranca.percentual}% do
        valor da reserva).
      </p>
      <p className="text-text-secondary">
        Você pode marcar outra data depois, mas isso não substitui este valor — a
        cobrança continua. Você recebe o valor e a chave Pix no WhatsApp.
      </p>
    </div>
  );
}
