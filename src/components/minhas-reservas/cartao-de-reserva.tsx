"use client";

import { Botao } from "@/components/ui/botao";
import {
  dataPorExtenso,
  duracaoPorExtenso,
  emReais,
  minutosEntreHoras,
} from "@/components/reserva/datas";
import { cn } from "@/lib/utils";

import type { ReservaDoCliente } from "./api";

const ROTULO_DO_STATUS: Record<string, string> = {
  CONFIRMADA: "Confirmada",
  REAGENDADA: "Remarcada",
  CANCELADA: "Cancelada",
  CONCLUIDA: "Concluída",
};

/**
 * Um cartao de reserva.
 *
 * CANCELAR NAO TEM MAIS PRAZO (regra do dono, 09/12/2026): o cliente cancela a
 * qualquer hora, inclusive na hora da reserva — pagando. O preco aparece no
 * proprio cartao, antes de qualquer clique.
 *
 * REMARCAR CONTINUA COM PRAZO, e nao e detalhe: liberado dentro da janela, a
 * taxa nao valeria nada — bastaria empurrar a reserva para a semana seguinte
 * de graca e cancelar aquela com folga. Dentro do prazo o botao SAI da tela,
 * com a explicacao de que a recepcao remarca; deixa-lo desabilitado faria a
 * pessoa clicar e nao entender por que nada acontece.
 */
export function CartaoDeReserva({
  reserva,
  janelaHoras,
  encerrada,
  aoCancelar,
  aoReagendar,
}: {
  reserva: ReservaDoCliente;
  janelaHoras: number;
  encerrada: boolean;
  aoCancelar: () => void;
  aoReagendar: () => void;
}) {
  const minutos = minutosEntreHoras(reserva.inicio, reserva.fim);
  const cancelada = reserva.status === "CANCELADA";

  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-bg-primary p-4",
        encerrada && "bg-bg-secondary",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-bold text-text-primary">{reserva.sala}</h3>
        <span
          className={cn(
            "rounded-md px-2 py-1 text-xs font-semibold",
            cancelada
              ? "bg-bg-secondary text-text-secondary line-through"
              : encerrada
                ? "bg-bg-primary text-text-secondary"
                : "bg-brand text-black",
          )}
        >
          {ROTULO_DO_STATUS[reserva.status] ?? reserva.status}
        </span>
      </div>

      <dl className="flex flex-col gap-1 text-sm">
        <div className="flex gap-2">
          <dt className="sr-only">Dia</dt>
          <dd className="text-text-primary">{dataPorExtenso(reserva.data)}</dd>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <dt className="sr-only">Horário</dt>
          <dd className="font-semibold text-text-primary">
            {reserva.inicio} às {reserva.fim}
          </dd>
          <dd className="text-text-secondary">{duracaoPorExtenso(minutos)}</dd>
          <dd className="text-text-secondary">
            {emReais(Math.round(Number(reserva.valor) * 100))}
          </dd>
        </div>
      </dl>

      {encerrada ? null : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {reserva.podeRemarcar ? (
              <Botao
                aparencia="primario"
                largura="conteudo"
                onClick={aoReagendar}
                className="flex-1"
              >
                Reagendar
              </Botao>
            ) : null}
            <Botao
              aparencia={reserva.podeRemarcar ? "secundario" : "primario"}
              largura="conteudo"
              disabled={!reserva.podeCancelar}
              onClick={aoCancelar}
              className="flex-1"
            >
              Cancelar
            </Botao>
          </div>

          <AvisoDoPrazo reserva={reserva} janelaHoras={janelaHoras} />
        </div>
      )}
    </li>
  );
}

/**
 * O QUE ESTA RESERVA CUSTA PARA DESMARCAR, e por que remarcar saiu da tela.
 *
 * Os dois avisos vem juntos de proposito: quem perdeu o "Reagendar" precisa
 * saber ao mesmo tempo que a recepcao remarca e que cancelar aqui tem preco.
 *
 * O VALOR NAO E CALCULADO AQUI. Ele vem do servidor, do valor congelado na
 * reserva — mesma regra dos R$ 70 cobrados a mais na planilha da Toca: nenhum
 * total se digita nem se multiplica na tela.
 */
function AvisoDoPrazo({
  reserva,
  janelaHoras,
}: {
  reserva: ReservaDoCliente;
  janelaHoras: number;
}) {
  const cobranca = reserva.cobrancaSeCancelarAgora;

  if (!cobranca) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-destructive bg-destructive/10 p-3 text-sm leading-relaxed">
      <p className="font-semibold text-destructive">
        Cancelar agora custa {emReais(Math.round(Number(cobranca.valor) * 100))}{" "}
        ({cobranca.percentual}% do valor da reserva).
      </p>
      {reserva.podeRemarcar ? null : (
        <p className="text-text-secondary">
          Faltam menos de {janelaHoras} horas para o início, então não dá mais
          para remarcar por aqui. Fale com a recepção pelo WhatsApp — a equipe
          remarca com você, sem custo, quando dá.
        </p>
      )}
    </div>
  );
}
