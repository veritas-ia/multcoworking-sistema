import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { respostaErro } from "@/lib/api";
import { lerHoraInicioNoturno } from "@/lib/disponibilidade";
import { textosParaOSite } from "@/lib/politicas";
import { listarDoTelefone, type ReservaNaLista } from "@/lib/minhas-reservas";
import { telefoneDaSessao } from "@/lib/sessao-cliente";
import { dataLocalDe, horaLocalDe } from "@/lib/tempo";

export const dynamic = "force-dynamic";

export type ReservaParaTela = {
  id: string;
  salaId: string;
  sala: string;
  data: string;
  inicio: string;
  fim: string;
  valor: string;
  status: string;
  /** Da para REMARCAR sozinho? Dentro da janela, so a recepcao remarca. */
  podeRemarcar: boolean;
  podeCancelar: boolean;
  /**
   * Quanto custa cancelar AGORA. Nulo = de graca.
   *
   * O numero vem do servidor, nunca calculado no navegador: a regra em dois
   * lugares daria um valor na tela e outro na mensagem que o cliente recebe.
   */
  cobrancaSeCancelarAgora: { percentual: number; valor: string } | null;
};

/**
 * GET /api/publico/minhas-reservas
 *
 * As reservas do telefone que esta na sessao — e so dele. O telefone sai do
 * cookie, nunca de um parametro: nao existe forma de pedir as reservas de
 * outra pessoa por esta rota.
 */
export async function GET(requisicao: NextRequest): Promise<NextResponse> {
  const telefone = await telefoneDaSessao(requisicao);

  if (!telefone) {
    return respostaErro(
      401,
      "Confirme seu telefone pelo WhatsApp para ver suas reservas.",
      "SEM_SESSAO",
    );
  }

  const { futuras, historico, janelaHoras, regras } = await listarDoTelefone(telefone);

  return NextResponse.json({
    futuras: futuras.map(paraTela),
    historico: historico.map(paraTela),
    janelaCancelamentoHoras: janelaHoras,
    horaInicioNoturno: await lerHoraInicioNoturno(),
    textos: await textosParaOSite(regras),
  });
}

function paraTela(reserva: ReservaNaLista): ReservaParaTela {
  return {
    id: reserva.id,
    salaId: reserva.salaId,
    sala: reserva.sala,
    data: dataLocalDe(reserva.inicio),
    inicio: horaLocalDe(reserva.inicio),
    fim: horaLocalDe(reserva.fim),
    valor: reserva.valor,
    status: reserva.status,
    podeRemarcar: reserva.podeRemarcar,
    podeCancelar: reserva.podeCancelar,
    cobrancaSeCancelarAgora: reserva.cobrancaSeCancelarAgora,
  };
}
