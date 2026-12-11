"use client";

import { useEffect, useState } from "react";

import { mensagemDoErro } from "@/components/reserva/api";
import {
  blocosEntre,
  dataPorExtenso,
  duracaoPorExtenso,
  emReais,
} from "@/components/reserva/datas";
import type { Sala } from "@/components/reserva/tipos";
import { AvisoDeErro, Carregando } from "@/components/ui/avisos";
import { Botao } from "@/components/ui/botao";
import { Campo } from "@/components/ui/campo";
import {
  antecedenciaPorExtenso,
  cobrancaPorExtenso,
  contarCancelamento,
} from "@/lib/cancelamento-cobrado";
import { formatarEnquantoDigita } from "@/lib/telefone";
import { cn } from "@/lib/utils";

import {
  buscarReserva,
  buscarSerie,
  cancelarComoAdmin,
  cancelarSerie,
  dispensarCobranca,
  editarCadastroDaReserva,
  esticarTermino,
  excluirReservaComoAdmin,
  mudarStatusDaReserva,
  reagendarComoAdmin,
} from "./api";
import { rotuloDoStatus } from "./cores";
import { Historico } from "./historico";
import { PainelDoBloqueio } from "./painel-do-bloqueio";
import {
  desfazerRecebimento,
  registrarComplemento,
  registrarRecebimento,
} from "./api";
import type { ItemDaAgenda, ReservaDetalhada, ResumoDaSerie } from "./tipos";

/** Blocos oferecidos no reagendamento pela recepcao. Faixa larga de proposito:
 *  a recepcao pode lancar fora do horario comum. O servidor da a palavra final. */
const BLOCOS = blocosEntre("06:00", "23:00");

type Modo = "detalhe" | "editar" | "reagendar" | "estender";

export function PainelDaReserva({
  item,
  salas,
  aoFechar,
  aoMudarAgenda,
}: {
  item: ItemDaAgenda;
  salas: Sala[];
  aoFechar: () => void;
  aoMudarAgenda: () => void;
}) {
  if (item.tipo === "BLOQUEIO") {
    return (
      <Gaveta titulo="Bloqueio" aoFechar={aoFechar}>
        <PainelDoBloqueio
          bloqueioId={item.id}
          aoMudarAgenda={() => {
            aoMudarAgenda();
            aoFechar();
          }}
        />
      </Gaveta>
    );
  }

  return (
    <DetalheDaReserva
      reservaId={item.id}
      salas={salas}
      aoFechar={aoFechar}
      aoMudarAgenda={aoMudarAgenda}
    />
  );
}

function DetalheDaReserva({
  reservaId,
  salas,
  aoFechar,
  aoMudarAgenda,
}: {
  reservaId: string;
  salas: Sala[];
  aoFechar: () => void;
  aoMudarAgenda: () => void;
}) {
  const [reserva, setReserva] = useState<ReservaDetalhada | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [modo, setModo] = useState<Modo>("detalhe");
  const [enviando, setEnviando] = useState(false);
  const [erroDaAcao, setErroDaAcao] = useState<string | null>(null);
  const [confirmandoCancelamento, setConfirmandoCancelamento] = useState(false);
  /**
   * Quando o CLIENTE pediu o cancelamento, no relógio de São Paulo.
   * Vazio = agora, que é o caso normal. Ver `PedidoDoCancelamento`.
   */
  const [pedidoEm, setPedidoEm] = useState("");
  /** A exclusão pede motivo antes de acontecer: ele é a única prova que fica. */
  const [excluindo, setExcluindo] = useState(false);
  const [motivoDaExclusao, setMotivoDaExclusao] = useState("");
  const [serie, setSerie] = useState<ResumoDaSerie | null>(null);

  useEffect(() => {
    const controle = new AbortController();
    setReserva(null);
    setErro(null);

    buscarReserva(reservaId, controle.signal)
      .then((dados) => {
        if (!controle.signal.aborted) {
          setReserva(dados);
        }
      })
      .catch((problema: unknown) => {
        if (!controle.signal.aborted) {
          setErro(mensagemDoErro(problema));
        }
      });

    return () => controle.abort();
  }, [reservaId, tentativa]);

  // Quando a reserva faz parte de uma serie, a tela precisa saber quantas
  // outras seriam afetadas para poder perguntar "so esta ou a serie inteira?".
  useEffect(() => {
    if (!reserva?.recorrenciaId) {
      setSerie(null);
      return;
    }

    const controle = new AbortController();

    buscarSerie(reserva.recorrenciaId, controle.signal)
      .then((dados) => {
        if (!controle.signal.aborted) {
          setSerie(dados);
        }
      })
      .catch(() => {
        // Sem o resumo a tela ainda funciona: so nao oferece cancelar a serie.
        if (!controle.signal.aborted) {
          setSerie(null);
        }
      });

    return () => controle.abort();
  }, [reserva?.recorrenciaId, tentativa]);

  function recarregar(): void {
    setTentativa((numero) => numero + 1);
    aoMudarAgenda();
  }

  if (erro) {
    return (
      <Gaveta titulo="Reserva" aoFechar={aoFechar}>
        <AvisoDeErro mensagem={erro} aoTentarDeNovo={() => setTentativa((n) => n + 1)} />
      </Gaveta>
    );
  }

  if (!reserva) {
    return (
      <Gaveta titulo="Reserva" aoFechar={aoFechar}>
        <Carregando texto="Abrindo a reserva…" />
      </Gaveta>
    );
  }

  const ativa = reserva.status === "CONFIRMADA" || reserva.status === "REAGENDADA";

  async function cancelar(): Promise<void> {
    setEnviando(true);
    setErroDaAcao(null);
    try {
      await cancelarComoAdmin(reservaId, pedidoEm || undefined);
      setConfirmandoCancelamento(false);
      setPedidoEm("");
      recarregar();
    } catch (problema: unknown) {
      setErroDaAcao(mensagemDoErro(problema));
    } finally {
      setEnviando(false);
    }
  }

  /**
   * Muda o status na mão.
   *
   * A TELA SÓ MOSTRA o botão onde ele faz sentido; quem decide de verdade é o
   * servidor, que confere a regra de novo — esconder um botão não para quem
   * manda o pedido direto.
   */
  async function mudarStatus(
    mudanca: "CONCLUIR" | "REABRIR" | "DESFAZER_CANCELAMENTO",
  ): Promise<void> {
    setEnviando(true);
    setErroDaAcao(null);
    try {
      await mudarStatusDaReserva(reservaId, mudanca);
      recarregar();
    } catch (problema: unknown) {
      setErroDaAcao(mensagemDoErro(problema));
    } finally {
      setEnviando(false);
    }
  }

  /**
   * A RECEPCAO RECEBEU NO BALCAO.
   *
   * Vira uma entrada JA PAGA no caixa, ligada a esta reserva. O valor e o
   * CONGELADO na reserva — nunca um recalculo pelo preco de hoje.
   *
   * O MENSALISTA NAO E MARCADO AQUI: ele paga no fim do mes pelo
   * demonstrativo, e marcar os dois contaria o mesmo dinheiro duas vezes.
   */
  async function receber(): Promise<void> {
    setEnviando(true);
    setErroDaAcao(null);
    try {
      await registrarRecebimento(reservaId);
      recarregar();
    } catch (problema: unknown) {
      setErroDaAcao(mensagemDoErro(problema));
    } finally {
      setEnviando(false);
    }
  }

  /**
   * A RESERVA MUDOU DEPOIS DE PAGA, e o cliente acertou a diferenca.
   *
   * O caso real: pagou R$ 40, ficou mais 30 minutos, a reserva passou a valer
   * R$ 60 — e o caixa continuava com R$ 40, sem jeito de registrar os R$ 20.
   *
   * O VALOR NAO SAI DAQUI. A tela nao manda numero nenhum: quem calcula a
   * diferenca e o servidor, olhando a reserva e o que ja entrou no caixa. Ela
   * so MOSTRA quanto e, para a recepcao conferir com o cliente na frente.
   */
  async function receberADiferenca(): Promise<void> {
    setEnviando(true);
    setErroDaAcao(null);
    try {
      await registrarComplemento(reservaId);
      recarregar();
    } catch (problema: unknown) {
      setErroDaAcao(mensagemDoErro(problema));
    } finally {
      setEnviando(false);
    }
  }

  async function desfazerORecebimento(): Promise<void> {
    setEnviando(true);
    setErroDaAcao(null);
    try {
      await desfazerRecebimento(reservaId);
      recarregar();
    } catch (problema: unknown) {
      setErroDaAcao(mensagemDoErro(problema));
    } finally {
      setEnviando(false);
    }
  }

  /**
   * A EQUIPE PERDOA A TAXA de um cancelamento fora do prazo.
   *
   * O valor NAO vem da tela: o que se dispensa e a taxa ja gravada na reserva.
   */
  async function dispensar(motivo: string): Promise<void> {
    setEnviando(true);
    setErroDaAcao(null);
    try {
      await dispensarCobranca(reservaId, motivo);
      recarregar();
    } catch (problema: unknown) {
      setErroDaAcao(mensagemDoErro(problema));
    } finally {
      setEnviando(false);
    }
  }

  async function excluir(): Promise<void> {
    setEnviando(true);
    setErroDaAcao(null);
    try {
      await excluirReservaComoAdmin(reservaId, motivoDaExclusao);
      setExcluindo(false);
      setMotivoDaExclusao("");
      // A reserva não existe mais: não há o que recarregar, só fechar.
      aoMudarAgenda();
      aoFechar();
    } catch (problema: unknown) {
      setErroDaAcao(mensagemDoErro(problema));
    } finally {
      setEnviando(false);
    }
  }

  async function cancelarASerieInteira(): Promise<void> {
    if (!reserva?.recorrenciaId) {
      return;
    }
    setEnviando(true);
    setErroDaAcao(null);
    try {
      await cancelarSerie(reserva.recorrenciaId);
      setConfirmandoCancelamento(false);
      recarregar();
    } catch (problema: unknown) {
      setErroDaAcao(mensagemDoErro(problema));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Gaveta titulo="Reserva" aoFechar={aoFechar}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "rounded-md px-2 py-1 text-xs font-semibold",
              ativa ? "bg-brand text-black" : "bg-bg-secondary text-text-secondary",
            )}
          >
            {rotuloDoStatus(reserva.status)}
          </span>
          <span className="rounded-md border border-border px-2 py-1 text-xs text-text-secondary">
            {reserva.origem === "ADMIN" ? "Lançada na recepção" : "Feita pelo site"}
          </span>

          {serie ? (
            <span className="rounded-md border border-border px-2 py-1 text-xs text-text-secondary">
              ⟳ {serie.resumo}
            </span>
          ) : null}
        </div>

        {modo === "detalhe" ? (
          <>
            <dl className="flex flex-col gap-3">
              <Linha rotulo="Cliente" valor={reserva.nomeCliente} />
              <Linha rotulo="Telefone" valor={reserva.telefone} destaque />
              <Linha rotulo="Sala" valor={reserva.sala} />
              <Linha rotulo="Dia" valor={dataPorExtenso(reserva.data)} />
              <Linha rotulo="Horário" valor={`${reserva.inicio} às ${reserva.fim}`} />
              <Linha
                rotulo="Duração"
                valor={duracaoPorExtenso(reserva.duracaoMinutos)}
              />
              <Linha
                rotulo="Valor"
                valor={emReais(Math.round(Number(reserva.valor) * 100))}
              />
              {/*
                O RECEBIMENTO so aparece quando houve. Uma linha dizendo "nao
                recebido" em toda reserva de mensalista pareceria cobranca
                atrasada — e ele paga no fim do mes, em dia.
              */}
              {reserva.recebimento ? (
                <Linha
                  rotulo="Recebido"
                  valor={`${emReais(Math.round(Number(reserva.recebimento.valor) * 100))}${
                    reserva.recebimento.formaPagamento
                      ? ` · ${reserva.recebimento.formaPagamento}`
                      : ""
                  }${
                    reserva.recebimento.pagoEm
                      ? ` · ${reserva.recebimento.pagoEm.split("-").reverse().join("/")}`
                      : ""
                  }`}
                  destaque
                />
              ) : null}
            </dl>

            {/*
              O CAIXA NAO CONCORDA COM A RESERVA (01/12/2026).
              Fica FORA dos blocos de status, de proposito: o caso mais comum
              e justamente a reserva CONCLUIDA — o cliente ficou mais tempo e
              a reserva ja terminou. Dentro do bloco de reserva ativa, o aviso
              nunca apareceria na hora em que ele mais importa.
            */}
            {reserva.conferenciaDoCaixa ? (
              <div className="flex flex-col gap-3 rounded-lg border-2 border-brand bg-bg-secondary p-4">
                <div>
                  <h3 className="text-sm font-bold text-text-primary">
                    {reserva.conferenciaDoCaixa.diferencaCentavos > 0
                      ? `Falta ${emReais(reserva.conferenciaDoCaixa.diferencaCentavos)} no caixa`
                      : `O caixa tem ${emReais(-reserva.conferenciaDoCaixa.diferencaCentavos)} a mais`}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-text-secondary">
                    A reserva vale {emReais(Math.round(Number(reserva.valor) * 100))} e o
                    caixa tem{" "}
                    {emReais(
                      Math.round(Number(reserva.valor) * 100) -
                        reserva.conferenciaDoCaixa.diferencaCentavos,
                    )}
                    : {reserva.conferenciaDoCaixa.motivo}.
                  </p>
                </div>
                {reserva.conferenciaDoCaixa.podeRegistrarComplemento ? (
                  <>
                    <Botao
                      aparencia="primario"
                      largura="conteudo"
                      disabled={enviando}
                      onClick={() => void receberADiferenca()}
                    >
                      Recebi a diferença
                    </Botao>
                    {/* O botao e para quem JA recebeu, nao para "acertar o
                        numero": o sistema nao sabe se o cliente pagou, e um
                        clique por reflexo faria o caixa afirmar que entrou
                        dinheiro que ninguem viu. */}
                    <p className="text-xs leading-relaxed text-text-secondary">
                      Clique só depois de receber. Se o cliente foi embora sem
                      pagar a diferença, deixe como está.
                    </p>
                  </>
                ) : (
                  /* SOBRA NAO TEM BOTAO: devolver e conversa com o cliente, e
                     pode nao haver devolucao nenhuma. Um botao "devolver"
                     transformaria essa conversa numa linha de caixa. */
                  <p className="text-xs leading-relaxed text-text-secondary">
                    Se houver devolução, lance-a como saída em Financeiro →
                    Contas, explicando o caso.
                  </p>
                )}
              </div>
            ) : null}

            {erroDaAcao ? <AvisoDeErro mensagem={erroDaAcao} /> : null}

            {ativa ? (
              confirmandoCancelamento ? (
                <div className="flex flex-col gap-3 rounded-lg border border-destructive bg-bg-primary p-4">
                  {/*
                    A HORA DO PEDIDO vem ANTES dos botões, de propósito: é ela
                    que decide se há cobrança, e a recepção precisa ver o valor
                    antes de confirmar — não depois.
                  */}
                  {reserva.previaDoCancelamento ? (
                    <PedidoDoCancelamento
                      previa={reserva.previaDoCancelamento}
                      valor={reserva.valor}
                      pedidoEm={pedidoEm}
                      aoTrocar={setPedidoEm}
                    />
                  ) : null}

                  {serie && serie.futurasAtivas > 1 ? (
                    <>
                      <p className="text-sm font-medium text-text-primary">
                        Esta reserva faz parte de uma série ({serie.resumo}). O que
                        você quer cancelar?
                      </p>
                      <div className="flex flex-col gap-2">
                        <Botao
                          aparencia="primario"
                          disabled={enviando}
                          onClick={() => void cancelar()}
                        >
                          {enviando ? "Cancelando…" : "Só esta data"}
                        </Botao>
                        <Botao
                          aparencia="secundario"
                          disabled={enviando}
                          onClick={() => void cancelarASerieInteira()}
                        >
                          A série inteira ({serie.futurasAtivas} reservas futuras)
                        </Botao>
                        <Botao
                          aparencia="secundario"
                          disabled={enviando}
                          onClick={() => {
                            setConfirmandoCancelamento(false);
                            setPedidoEm("");
                          }}
                        >
                          Voltar
                        </Botao>
                      </div>
                      <p className="text-sm text-text-secondary">
                        O cliente recebe um WhatsApp de cada reserva cancelada.
                        Datas que já passaram não são afetadas.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-medium text-text-primary">
                        Cancelar esta reserva? O horário volta para a agenda e o
                        cliente recebe um WhatsApp avisando.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Botao
                          aparencia="primario"
                          largura="conteudo"
                          disabled={enviando}
                          onClick={() => void cancelar()}
                        >
                          {enviando ? "Cancelando…" : "Sim, cancelar"}
                        </Botao>
                        <Botao
                          aparencia="secundario"
                          largura="conteudo"
                          disabled={enviando}
                          onClick={() => {
                            setConfirmandoCancelamento(false);
                            setPedidoEm("");
                          }}
                        >
                          Voltar
                        </Botao>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Botao
                    aparencia="primario"
                    largura="conteudo"
                    onClick={() => {
                      setErroDaAcao(null);
                      setModo("reagendar");
                    }}
                  >
                    Reagendar
                  </Botao>
                  <Botao
                    aparencia="secundario"
                    largura="conteudo"
                    onClick={() => {
                      setErroDaAcao(null);
                      setModo("editar");
                    }}
                  >
                    Editar cadastro
                  </Botao>
                  <Botao
                    aparencia="secundario"
                    largura="conteudo"
                    onClick={() => {
                      setErroDaAcao(null);
                      setModo("estender");
                    }}
                  >
                    Ficou mais tempo
                  </Botao>
                  {/* A reserva lançada DEPOIS de acontecer. A rotina marca
                      concluída sozinha, mas só de 5 em 5 minutos — e não roda
                      com as rotinas desligadas. Este botão não espera. */}
                  {reserva.jaTerminou ? (
                    <Botao
                      aparencia="secundario"
                      largura="conteudo"
                      disabled={enviando}
                      onClick={() => void mudarStatus("CONCLUIR")}
                    >
                      Marcar como concluída
                    </Botao>
                  ) : null}
                  {/*
                    O RECEBIMENTO NO BALCAO. Nao e automatico: o sistema nao
                    tem como saber que alguem pagou R$ 40 na recepcao. E o
                    mensalista nao se marca aqui — ele paga no fim do mes pelo
                    demonstrativo, e marcar os dois contaria o mesmo dinheiro
                    duas vezes.
                  */}
                  {reserva.recebimento ? (
                    <Botao
                      aparencia="secundario"
                      largura="conteudo"
                      disabled={enviando}
                      onClick={() => void desfazerORecebimento()}
                    >
                      Desfazer recebimento
                    </Botao>
                  ) : (
                    <Botao
                      aparencia="secundario"
                      largura="conteudo"
                      disabled={enviando}
                      onClick={() => void receber()}
                    >
                      Recebi no balcão
                    </Botao>
                  )}
                  <Botao
                    aparencia="secundario"
                    largura="conteudo"
                    onClick={() => setConfirmandoCancelamento(true)}
                  >
                    Cancelar reserva
                  </Botao>
                </div>
              )
            ) : reserva.status === "CANCELADA" ? (
              <div className="flex flex-col gap-3">
                {/*
                  A COBRANCA, quando houve. Nulo tambem no cancelamento de
                  graca — e por isso nao ha "cobranca de R$ 0,00" na tela de
                  quem cancelou com folga.
                */}
                {reserva.cancelamento ? (
                  <CobrancaDoCancelamento
                    cancelamento={reserva.cancelamento}
                    enviando={enviando}
                    aoDispensar={(motivo) => void dispensar(motivo)}
                  />
                ) : null}
                <p className="text-sm text-text-secondary">
                  Reserva cancelada. Se o cancelamento foi engano, dá para
                  desfazer — desde que ninguém tenha pegado a sala nesse
                  horário depois.
                </p>
                <Botao
                  aparencia="secundario"
                  largura="conteudo"
                  disabled={enviando}
                  onClick={() => void mudarStatus("DESFAZER_CANCELAMENTO")}
                >
                  Desfazer cancelamento
                </Botao>
              </div>
            ) : (
              /* CONCLUIDA: a reserva acabou, mas o cliente pode ter ficado
                 mais tempo. Era aqui que a equipe nao tinha o que fazer. */
              <div className="flex flex-col gap-2">
                <p className="text-sm text-text-secondary">
                  Reserva encerrada. Se o cliente ficou além do horário, ajuste
                  o término aqui — o valor é recalculado e ele é avisado.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Botao
                    aparencia="secundario"
                    largura="conteudo"
                    onClick={() => {
                      setErroDaAcao(null);
                      setModo("estender");
                    }}
                  >
                    Ficou mais tempo
                  </Botao>
                  {/* Só enquanto a reserva NÃO terminou: depois do término a
                      rotina marcaria concluída de novo em minutos, e o botão
                      pareceria quebrado. */}
                  {!reserva.jaTerminou ? (
                    <Botao
                      aparencia="secundario"
                      largura="conteudo"
                      disabled={enviando}
                      onClick={() => void mudarStatus("REABRIR")}
                    >
                      Reabrir
                    </Botao>
                  ) : null}
                </div>
              </div>
            )}

            {/* EXCLUIR — para lançamento errado, e só para isso.
                Cancelar não resolve esse caso: a reserva cancelada continua
                contando como reserva no relatório, então um engano cancelado
                infla o número e deixa no histórico do cliente um cancelamento
                que nunca existiu. */}
            <section className="flex flex-col gap-2 border-t border-border pt-4">
              {excluindo ? (
                <div className="flex flex-col gap-3 rounded-lg border border-border bg-bg-secondary p-3">
                  <p className="text-sm leading-relaxed text-text-primary">
                    <strong>Excluir apaga a reserva de vez.</strong> Use só
                    quando o lançamento estiver errado — sala trocada, dia
                    trocado, duplicado. Se o cliente desmarcou, o certo é
                    cancelar.
                  </p>
                  <Campo
                    etiqueta="Por que está sendo excluída"
                    value={motivoDaExclusao}
                    maxLength={200}
                    placeholder="lançada na sala errada"
                    onChange={(evento) => setMotivoDaExclusao(evento.target.value)}
                    dica="Fica guardado no histórico de ações: depois de excluída, é a única prova de que ela existiu."
                  />
                  <div className="flex flex-wrap gap-2">
                    <Botao
                      aparencia="primario"
                      largura="conteudo"
                      disabled={enviando || motivoDaExclusao.trim().length < 3}
                      onClick={() => void excluir()}
                    >
                      Excluir mesmo assim
                    </Botao>
                    <Botao
                      aparencia="secundario"
                      largura="conteudo"
                      disabled={enviando}
                      onClick={() => {
                        setExcluindo(false);
                        setMotivoDaExclusao("");
                        setErroDaAcao(null);
                      }}
                    >
                      Deixar como está
                    </Botao>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="self-start text-sm text-text-secondary underline underline-offset-4 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
                  onClick={() => {
                    setErroDaAcao(null);
                    setExcluindo(true);
                  }}
                >
                  Excluir esta reserva
                </button>
              )}
            </section>

            <section className="flex flex-col gap-2 border-t border-border pt-4">
              <h3 className="text-sm font-bold text-text-primary">
                Histórico de alterações
              </h3>
              <Historico linhas={reserva.historico} />
            </section>
          </>
        ) : null}

        {modo === "editar" ? (
          <FormularioDeCadastro
            reserva={reserva}
            enviando={enviando}
            erro={erroDaAcao}
            aoSalvar={async (dados) => {
              setEnviando(true);
              setErroDaAcao(null);
              try {
                await editarCadastroDaReserva(reservaId, dados);
                setModo("detalhe");
                recarregar();
              } catch (problema: unknown) {
                setErroDaAcao(mensagemDoErro(problema));
              } finally {
                setEnviando(false);
              }
            }}
            aoDesistir={() => {
              setModo("detalhe");
              setErroDaAcao(null);
            }}
          />
        ) : null}

        {modo === "estender" ? (
          <FormularioDeTempoExtra
            reserva={reserva}
            enviando={enviando}
            erro={erroDaAcao}
            aoSalvar={async (fim) => {
              setEnviando(true);
              setErroDaAcao(null);
              try {
                await esticarTermino(reservaId, { data: reserva.data, fim });
                setModo("detalhe");
                recarregar();
              } catch (problema: unknown) {
                setErroDaAcao(mensagemDoErro(problema));
              } finally {
                setEnviando(false);
              }
            }}
            aoDesistir={() => {
              setModo("detalhe");
              setErroDaAcao(null);
            }}
          />
        ) : null}

        {modo === "reagendar" ? (
          <FormularioDeReagendamento
            reserva={reserva}
            salas={salas}
            enviando={enviando}
            erro={erroDaAcao}
            aoSalvar={async (dados) => {
              setEnviando(true);
              setErroDaAcao(null);
              try {
                await reagendarComoAdmin(reservaId, dados);
                setModo("detalhe");
                recarregar();
              } catch (problema: unknown) {
                setErroDaAcao(mensagemDoErro(problema));
              } finally {
                setEnviando(false);
              }
            }}
            aoDesistir={() => {
              setModo("detalhe");
              setErroDaAcao(null);
            }}
          />
        ) : null}
      </div>
    </Gaveta>
  );
}

// -----------------------------------------------------------------------------

function FormularioDeCadastro({
  reserva,
  enviando,
  erro,
  aoSalvar,
  aoDesistir,
}: {
  reserva: ReservaDetalhada;
  enviando: boolean;
  erro: string | null;
  aoSalvar: (dados: { nome: string; telefone: string }) => void;
  aoDesistir: () => void;
}) {
  const [nome, setNome] = useState(reserva.nomeCliente);
  const [telefone, setTelefone] = useState(
    formatarEnquantoDigita(reserva.telefone.replace("+55", "")),
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(evento) => {
        evento.preventDefault();
        aoSalvar({ nome, telefone });
      }}
    >
      <h3 className="text-sm font-bold text-text-primary">Corrigir cadastro</h3>
      <p className="text-sm text-text-secondary">
        Muda só o nome e o telefone. Não altera o horário e o cliente não recebe
        mensagem nenhuma.
      </p>

      <Campo
        etiqueta="Nome do cliente"
        value={nome}
        maxLength={120}
        onChange={(evento) => setNome(evento.target.value)}
      />
      <Campo
        etiqueta="Telefone (WhatsApp)"
        type="tel"
        inputMode="tel"
        value={telefone}
        onChange={(evento) => setTelefone(formatarEnquantoDigita(evento.target.value))}
      />

      {erro ? <AvisoDeErro mensagem={erro} /> : null}

      <div className="flex flex-wrap gap-2">
        <Botao type="submit" largura="conteudo" disabled={enviando}>
          {enviando ? "Salvando…" : "Salvar"}
        </Botao>
        <Botao
          aparencia="secundario"
          largura="conteudo"
          disabled={enviando}
          onClick={aoDesistir}
        >
          Voltar
        </Botao>
      </div>
    </form>
  );
}

function FormularioDeReagendamento({
  reserva,
  salas,
  enviando,
  erro,
  aoSalvar,
  aoDesistir,
}: {
  reserva: ReservaDetalhada;
  salas: Sala[];
  enviando: boolean;
  erro: string | null;
  aoSalvar: (dados: {
    salaId: string;
    data: string;
    inicio: string;
    fim: string;
  }) => void;
  aoDesistir: () => void;
}) {
  const [salaId, setSalaId] = useState(reserva.salaId);
  const [data, setData] = useState(reserva.data);
  const [inicio, setInicio] = useState(reserva.inicio);
  const [fim, setFim] = useState(reserva.fim);

  const invalido = fim <= inicio;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(evento) => {
        evento.preventDefault();
        aoSalvar({ salaId, data, inicio, fim });
      }}
    >
      <h3 className="text-sm font-bold text-text-primary">Reagendar</h3>
      <p className="text-sm text-text-secondary">
        A recepção pode remarcar a qualquer momento, inclusive dentro das 12
        horas. O cliente recebe um WhatsApp com o horário novo.
      </p>

      <Escolha etiqueta="Sala" valor={salaId} aoMudar={setSalaId}>
        {salas.map((sala) => (
          <option key={sala.id} value={sala.id}>
            {sala.nome}
          </option>
        ))}
      </Escolha>

      <Campo
        etiqueta="Dia"
        type="date"
        value={data}
        onChange={(evento) => setData(evento.target.value)}
      />

      <div className="grid grid-cols-2 gap-3">
        <Escolha etiqueta="Início" valor={inicio} aoMudar={setInicio}>
          {BLOCOS.map((bloco) => (
            <option key={bloco} value={bloco}>
              {bloco}
            </option>
          ))}
        </Escolha>
        <Escolha etiqueta="Término" valor={fim} aoMudar={setFim}>
          {BLOCOS.map((bloco) => (
            <option key={bloco} value={bloco}>
              {bloco}
            </option>
          ))}
        </Escolha>
      </div>

      {invalido ? (
        <p className="text-sm font-medium text-destructive">
          O término precisa ser depois do início.
        </p>
      ) : null}

      {erro ? <AvisoDeErro mensagem={erro} /> : null}

      <div className="flex flex-wrap gap-2">
        <Botao type="submit" largura="conteudo" disabled={enviando || invalido}>
          {enviando ? "Remarcando…" : "Confirmar novo horário"}
        </Botao>
        <Botao
          aparencia="secundario"
          largura="conteudo"
          disabled={enviando}
          onClick={aoDesistir}
        >
          Voltar
        </Botao>
      </div>
    </form>
  );
}

// -----------------------------------------------------------------------------

function Escolha({
  etiqueta,
  valor,
  aoMudar,
  children,
}: {
  etiqueta: string;
  valor: string;
  aoMudar: (valor: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-sm font-semibold text-text-primary">{etiqueta}</span>
      <select
        value={valor}
        onChange={(evento) => aoMudar(evento.target.value)}
        className="min-h-12 w-full rounded-lg border border-border bg-bg-primary px-3 text-base text-text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-black"
      >
        {children}
      </select>
    </label>
  );
}

function Linha({
  rotulo,
  valor,
  destaque = false,
}: {
  rotulo: string;
  valor: string;
  destaque?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
      <dt className="text-sm text-text-secondary">{rotulo}</dt>
      <dd
        className={cn(
          "text-right text-text-primary",
          destaque ? "font-bold tabular-nums" : "font-semibold",
        )}
      >
        {valor}
      </dd>
    </div>
  );
}

/** A gaveta lateral. No tablet em pe ela ocupa a tela inteira. */
function Gaveta({
  titulo,
  aoFechar,
  children,
}: {
  titulo: string;
  aoFechar: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent): void => {
      if (evento.key === "Escape") {
        aoFechar();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  return (
    <div className="fixed inset-0 z-30 flex justify-end">
      <button
        type="button"
        aria-label="Fechar"
        onClick={aoFechar}
        className="flex-1 bg-black/30"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="flex w-full max-w-md flex-col overflow-y-auto border-l border-border bg-bg-primary"
      >
        <header className="sticky top-0 flex items-center justify-between gap-3 border-b border-border bg-bg-primary px-4 py-3">
          <h2 className="text-base font-bold text-text-primary">{titulo}</h2>
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar"
            className="flex size-11 items-center justify-center rounded-lg text-2xl text-text-primary hover:bg-bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          >
            <span aria-hidden>×</span>
          </button>
        </header>

        <div className="px-4 py-5">{children}</div>
      </aside>
    </div>
  );
}


// -----------------------------------------------------------------------------

/**
 * "Ficou mais tempo": escolhe quanto tempo a mais, nao o horario final.
 *
 * A equipe pensa em "ficou meia hora a mais", e nao em "o termino virou
 * 11:30". Pedir o horario obrigaria a recepcao a fazer a conta de cabeca com
 * o cliente na frente.
 */
function FormularioDeTempoExtra({
  reserva,
  enviando,
  erro,
  aoSalvar,
  aoDesistir,
}: {
  reserva: ReservaDetalhada;
  enviando: boolean;
  erro: string | null;
  aoSalvar: (fim: string) => Promise<void>;
  aoDesistir: () => void;
}) {
  const [minutos, setMinutos] = useState(30);

  /** O termino atual mais os minutos escolhidos, em "HH:MM". */
  function terminoCom(extra: number): string {
    const [h, m] = reserva.fim.split(":").map(Number);
    const total = (h ?? 0) * 60 + (m ?? 0) + extra;
    return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }

  const OPCOES = [30, 60, 90, 120];

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-bg-secondary p-4">
      <div>
        <h3 className="text-sm font-bold text-text-primary">
          O cliente ficou mais tempo
        </h3>
        <p className="mt-1 text-sm text-text-secondary">
          A reserva terminava às {reserva.fim}. Escolha quanto tempo a mais ele
          ficou — o valor é recalculado e ele recebe um WhatsApp com o total
          atualizado.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-text-primary">
          Quanto tempo a mais
        </legend>
        <div className="flex flex-wrap gap-2">
          {OPCOES.map((opcao) => (
            <button
              key={opcao}
              type="button"
              aria-pressed={minutos === opcao}
              onClick={() => setMinutos(opcao)}
              className={`min-h-11 rounded-lg border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black ${
                minutos === opcao
                  ? "border-black bg-brand text-black"
                  : "border-border bg-bg-primary text-text-secondary hover:border-black"
              }`}
            >
              {opcao === 60 ? "1 hora" : opcao === 120 ? "2 horas" : `${opcao} min`}
            </button>
          ))}
        </div>
      </fieldset>

      <p
        aria-live="polite"
        className="rounded-lg border border-border bg-bg-primary p-3 text-sm text-text-primary"
      >
        O término passa de <strong>{reserva.fim}</strong> para{" "}
        <strong>{terminoCom(minutos)}</strong>.
      </p>

      {erro ? <AvisoDeErro mensagem={erro} /> : null}

      <div className="flex flex-wrap gap-2">
        <Botao
          aparencia="primario"
          largura="conteudo"
          disabled={enviando}
          onClick={() => void aoSalvar(terminoCom(minutos))}
        >
          {enviando ? "Ajustando…" : "Confirmar o tempo a mais"}
        </Botao>
        <Botao
          aparencia="secundario"
          largura="conteudo"
          disabled={enviando}
          onClick={aoDesistir}
        >
          Voltar
        </Botao>
      </div>
    </div>
  );
}

/**
 * QUANDO O CLIENTE PEDIU o cancelamento, com a conta já feita ao lado.
 *
 * Isto existe por um caso que acontece toda semana: a cliente manda mensagem
 * às 10h de segunda pedindo para cancelar a reserva de terça às 18h (faltavam
 * 32 h, sem cobrança), e a recepção só vê e cancela no sistema às 16h de
 * terça. Gravando a hora em que o SISTEMA foi mexido, o sistema cobraria 100%
 * de quem fez tudo certo.
 *
 * EM BRANCO É O CASO NORMAL — o cliente está pedindo agora. Nesse caso a tela
 * não manda hora nenhuma e quem carimba é o relógio do servidor.
 */
function PedidoDoCancelamento({
  previa,
  valor,
  pedidoEm,
  aoTrocar,
}: {
  previa: NonNullable<ReservaDetalhada["previaDoCancelamento"]>;
  valor: string;
  pedidoEm: string;
  aoTrocar: (valor: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Campo
        etiqueta="Quando o cliente pediu o cancelamento"
        type="datetime-local"
        value={pedidoEm}
        onChange={(evento) => aoTrocar(evento.target.value)}
        dica="Deixe em branco se ele está pedindo agora. Se a mensagem chegou antes e você só está registrando agora, informe a hora da mensagem — é ela que decide a cobrança."
      />
      <FraseDaCobranca previa={previa} valor={valor} pedidoEm={pedidoEm} />
    </div>
  );
}

/**
 * "Cobrar R$ 20,00 (50% de R$ 40,00): o pedido veio faltando 11 h."
 *
 * A conta aqui é PRÉVIA: ela chama a MESMA função do servidor
 * (`contarCancelamento`), e não uma segunda versão da regra. Quem grava refaz
 * a conta lá, com o relógio de São Paulo.
 */
function FraseDaCobranca({
  previa,
  valor,
  pedidoEm,
}: {
  previa: NonNullable<ReservaDetalhada["previaDoCancelamento"]>;
  valor: string;
  pedidoEm: string;
}) {
  const instante = pedidoEm ? new Date(pedidoEm) : new Date();

  // Hora pela metade enquanto a pessoa digita: nao da para contar nada ainda.
  if (Number.isNaN(instante.getTime())) {
    return null;
  }

  const conta = contarCancelamento({
    inicio: new Date(previa.inicioEm),
    pedidoEm: instante,
    valorCentavos: previa.valorCentavos,
    regras: previa.regras,
  });
  const antecedencia = antecedenciaPorExtenso(conta.horasQueFaltavam);

  if (conta.faixa === "LIVRE") {
    return (
      <p className="rounded-lg border border-border bg-bg-secondary p-3 text-sm leading-relaxed text-text-secondary">
        Sem cobrança: o pedido veio {antecedencia}, mais de{" "}
        {previa.regras.horasParaCancelarDeGraca} h antes.
      </p>
    );
  }

  return (
    <p className="rounded-lg border border-destructive bg-destructive/10 p-3 text-sm leading-relaxed font-medium text-destructive">
      Cobrar{" "}
      {cobrancaPorExtenso({
        percentual: conta.percentual,
        valorCentavos: conta.valorCentavos,
        valorDaReservaCentavos: Math.round(Number(valor) * 100),
      })}
      : o pedido veio {antecedencia}.
    </p>
  );
}

/**
 * O BLOCO DA RESERVA JÁ CANCELADA, quando houve cobrança.
 *
 * Escreve a conta pronta (hora do pedido, quanto faltava e quanto cobrar) e
 * oferece DISPENSAR — para o caso em que a hora está certa e o coworking
 * decide não cobrar: o ar quebrou e foi o coworking que pediu para desmarcar,
 * ou é cortesia a um mensalista antigo.
 */
function CobrancaDoCancelamento({
  cancelamento,
  enviando,
  aoDispensar,
}: {
  cancelamento: NonNullable<ReservaDetalhada["cancelamento"]>;
  enviando: boolean;
  aoDispensar: (motivo: string) => void;
}) {
  const dispensada = Boolean(cancelamento.dispensadoEm);

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border p-4",
        dispensada ? "border-border bg-bg-secondary" : "border-2 border-destructive bg-destructive/10",
      )}
    >
      <p
        className={cn(
          "text-sm leading-relaxed font-bold",
          dispensada ? "text-text-secondary" : "text-destructive",
        )}
      >
        {cancelamento.resumo}
      </p>

      {dispensada ? null : (
        <Dispensa enviando={enviando} aoDispensar={aoDispensar} />
      )}
    </div>
  );
}

const LINK =
  "self-start text-sm text-destructive underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

/**
 * "Dispensar esta cobrança", com motivo obrigatório.
 *
 * DISPENSAR NÃO É CONSERTAR A HORA. Se a hora está errada, o certo é desfazer
 * o cancelamento e cancelar de novo informando quando o cliente pediu —
 * tratar isso como dispensa faria o histórico dizer "a equipe perdoou essa
 * cliente" quando a verdade é que ela nunca devia nada.
 */
function Dispensa({
  enviando,
  aoDispensar,
}: {
  enviando: boolean;
  aoDispensar: (motivo: string) => void;
}) {
  const [abrindo, setAbrindo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const fechar = (): void => {
    setAbrindo(false);
    setMotivo("");
  };

  if (!abrindo) {
    return (
      <button type="button" className={LINK} onClick={() => setAbrindo(true)}>
        Dispensar esta cobrança
      </button>
    );
  }

  return (
    <>
      <Campo
        etiqueta="Por que esta cobrança não será feita"
        value={motivo}
        maxLength={200}
        placeholder="o ar da sala quebrou e fomos nós que pedimos para desmarcar"
        onChange={(evento) => setMotivo(evento.target.value)}
        dica="Fica guardado no histórico de ações. Se o problema é a HORA do pedido, não dispense: desfaça o cancelamento e cancele de novo informando a hora da mensagem do cliente."
      />
      <div className="flex flex-wrap gap-2">
        <Botao
          aparencia="primario"
          largura="conteudo"
          disabled={enviando || motivo.trim().length < 3}
          onClick={() => aoDispensar(motivo)}
        >
          Dispensar a cobrança
        </Botao>
        <Botao aparencia="secundario" largura="conteudo" disabled={enviando} onClick={fechar}>
          Deixar como está
        </Botao>
      </div>
    </>
  );
}
