/**
 * ENVIO DE WHATSAPP pela Evolution API.
 *
 * Duas garantias deste modulo:
 *  1. Ele NUNCA lanca erro. Uma falha de WhatsApp jamais pode derrubar uma
 *     reserva que ja foi gravada.
 *  2. Tudo fica registrado em LogMensagem: enviada ou falhou, com o erro
 *     e quantas tentativas foram feitas.
 *
 * MODO SIMULADO: se EVOLUTION_URL estiver vazia, nada e enviado de verdade;
 * a mensagem aparece no terminal. E o modo de desenvolvimento.
 */
import type { ChaveTemplate } from "@/generated/prisma/enums";
import { StatusMensagem } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { apenasDigitos } from "@/lib/telefone";

/** As unicas variaveis que os textos do painel podem usar (CLAUDE.md). */
export type VariaveisMensagem = {
  nome?: string;
  sala?: string;
  data?: string;
  inicio?: string;
  fim?: string;
  valor?: string;
  codigo?: string;
  // --- so na mensagem de serie (Fase 9) ---
  /** "terça e quarta" — os dias da semana da serie, por extenso. */
  dias?: string;
  /** "06/10 a 30/11" — o periodo da serie. */
  periodo?: string;
  /** "17" — quantas datas entraram de verdade. */
  quantidade?: string;
  // --- so na confirmacao de VARIAS reservas de uma vez ---
  /**
   * O bloco com uma linha por reserva (dia, horario e sala).
   *
   * Vem pronto de quem envia, e nao montado no texto do modelo: a equipe
   * edita o modelo no painel, e uma lista de tamanho variavel nao cabe num
   * campo de texto com variaveis soltas.
   */
  lista?: string;
  // --- so no aviso de termino esticado ---
  /** "30 minutos", "1 hora e 30 minutos" — quanto tempo a mais o cliente ficou. */
  extra?: string;
  /** Endereco da area "Minhas reservas". So nos lembretes (Fase 10). */
  link?: string;
  // --- so no cancelamento cobrado (11/12/2026) ---
  /**
   * A chave Pix do coworking (o CNPJ), lida de Configuracoes -> Mensagens.
   *
   * VAZIA e um estado normal: a mensagem sai sem a chave e o cliente pede o
   * Pix na recepcao. Diferente do convite de avaliacao, a mensagem precisa
   * sair de todo jeito — o cliente tem de saber que foi cobrado.
   */
  pix?: string;
};

export type ResultadoEnvio = {
  enviada: boolean;
  simulada: boolean;
  tentativas: number;
  erro: string | null;
};

const MAXIMO_DE_TENTATIVAS = 3;
/** Espera antes de cada nova tentativa: 1s, depois 3s. */
const ESPERA_ENTRE_TENTATIVAS_MS = [1_000, 3_000];
const TEMPO_LIMITE_MS = 10_000;

/** Troca {{nome}}, {{sala}}... pelos valores. */
export function renderizarTemplate(
  texto: string,
  variaveis: VariaveisMensagem,
): string {
  return texto.replace(/\{\{(\w+)\}\}/g, (original, chave: string) => {
    const valor = variaveis[chave as keyof VariaveisMensagem];
    // Variavel desconhecida fica visivel, para a equipe perceber o erro de digitacao.
    return valor ?? original;
  });
}

/** Estamos no modo simulado (sem enviar nada de verdade)? */
export function modoSimulado(): boolean {
  return !process.env.EVOLUTION_URL?.trim();
}

/**
 * Nomes parecidos que ja apareceram escritos no .env no lugar de EVOLUTION_URL.
 *
 * Isto e uma armadilha silenciosa: com o nome errado, EVOLUTION_URL fica vazia,
 * o modo simulado continua ligado para sempre e NENHUMA mensagem sai de verdade
 * — sem erro nenhum na tela. Quem configurou jura que ligou o WhatsApp.
 */
const NOMES_PARECIDOS = [
  "EVOLUTION_API_URL",
  "EVOLUTION_BASE_URL",
  "EVOLUTION_HOST",
  "EVOLUTION_URL_API",
];

/** Algum nome parecido esta preenchido? Devolve qual, ou nulo. */
export function variavelParecidaPreenchida(
  ambiente: Record<string, string | undefined> = process.env,
): string | null {
  if (ambiente.EVOLUTION_URL?.trim()) {
    return null;
  }
  return NOMES_PARECIDOS.find((nome) => ambiente[nome]?.trim()) ?? null;
}

/** O aviso e dado uma vez por processo, para nao virar barulho. */
let avisoDeNomeJaDado = false;

function avisarSeONomeEstiverErrado(): void {
  if (avisoDeNomeJaDado) {
    return;
  }

  const parecido = variavelParecidaPreenchida();

  if (!parecido) {
    return;
  }

  avisoDeNomeJaDado = true;
  process.stdout.write(
    `\n  ATENÇÃO: o .env tem "${parecido}" preenchida, mas o sistema lê ` +
      `"EVOLUTION_URL".\n` +
      `  Enquanto os dois nomes não forem o mesmo, o modo simulado fica ligado ` +
      `e nenhuma\n  mensagem sai de verdade. Renomeie no .env quando quiser ` +
      `ligar o WhatsApp real.\n`,
  );
}

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function chamarEvolution(
  telefone: string,
  texto: string,
  escolha: { instancia?: string; chave?: string } = {},
): Promise<void> {
  const url = process.env.EVOLUTION_URL?.trim();
  // A instancia e a chave escolhidas so existem no aviso operacional, que vai
  // por OUTRA linha e com OUTRA credencial. Todo o resto continua saindo pela
  // do .env, como sempre saiu.
  const chave = escolha.chave?.trim() || process.env.EVOLUTION_API_KEY?.trim();
  const instancia = escolha.instancia?.trim() || process.env.EVOLUTION_INSTANCE?.trim();

  if (!url || !chave || !instancia) {
    throw new Error(
      "Evolution API mal configurada: preencha EVOLUTION_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE.",
    );
  }

  const controle = new AbortController();
  const relogio = setTimeout(() => {
    controle.abort();
  }, TEMPO_LIMITE_MS);

  try {
    const resposta = await fetch(
      `${url.replace(/\/+$/, "")}/message/sendText/${encodeURIComponent(instancia)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: chave },
        body: JSON.stringify({ number: apenasDigitos(telefone), text: texto }),
        signal: controle.signal,
      },
    );

    if (!resposta.ok) {
      const corpo = await resposta.text().catch(() => "");
      throw new Error(`Evolution respondeu ${resposta.status}: ${corpo.slice(0, 200)}`);
    }
  } finally {
    clearTimeout(relogio);
  }
}

function imprimirNoTerminal(
  chave: ChaveTemplate,
  telefone: string,
  texto: string,
): void {
  // Durante os testes nao imprime: dezenas de blocos grandes na saida
  // padrao, interceptados pelo Vitest, chegam a travar a suite.
  if (process.env.VITEST) {
    return;
  }

  avisarSeONomeEstiverErrado();

  const moldura = "─".repeat(64);
  process.stdout.write(
    `\n┌${moldura}┐\n` +
      `  WHATSAPP (MODO SIMULADO — nada foi enviado de verdade)\n` +
      `  Para: ${telefone}\n` +
      `  Modelo: ${chave}\n` +
      `└${moldura}┘\n` +
      `${texto}\n` +
      `${"─".repeat(66)}\n\n`,
  );
}

/**
 * Envia uma mensagem usando o texto cadastrado no painel.
 * Nunca lanca erro: devolve o que aconteceu e registra em LogMensagem.
 */
export async function enviarMensagem(entrada: {
  chave: ChaveTemplate;
  telefone: string;
  variaveis: VariaveisMensagem;
  reservaId?: string | null;
}): Promise<ResultadoEnvio> {
  let tentativas = 0;
  let ultimoErro: string | null = null;
  let simulada = false;

  try {
    const template = await prisma.templateMensagem.findUnique({
      where: { chave: entrada.chave },
    });

    if (!template) {
      throw new Error(
        `Modelo de mensagem "${entrada.chave}" nao existe. Rode "npm run db:seed".`,
      );
    }

    const texto = renderizarTemplate(template.texto, entrada.variaveis);

    if (modoSimulado()) {
      simulada = true;
      tentativas = 1;
      imprimirNoTerminal(entrada.chave, entrada.telefone, texto);
    } else {
      for (let numero = 1; numero <= MAXIMO_DE_TENTATIVAS; numero += 1) {
        tentativas = numero;
        try {
          await chamarEvolution(entrada.telefone, texto);
          ultimoErro = null;
          break;
        } catch (erro: unknown) {
          ultimoErro = erro instanceof Error ? erro.message : String(erro);
          const espera = ESPERA_ENTRE_TENTATIVAS_MS[numero - 1];
          if (numero < MAXIMO_DE_TENTATIVAS && espera !== undefined) {
            await esperar(espera);
          }
        }
      }
    }
  } catch (erro: unknown) {
    ultimoErro = erro instanceof Error ? erro.message : String(erro);
    tentativas = Math.max(tentativas, 1);
  }

  const enviada = ultimoErro === null;

  // O registro tambem nao pode derrubar nada.
  try {
    await prisma.logMensagem.create({
      data: {
        reservaId: entrada.reservaId ?? null,
        telefone: entrada.telefone,
        tipo: entrada.chave,
        status: enviada ? StatusMensagem.ENVIADA : StatusMensagem.FALHOU,
        erro: ultimoErro,
        tentativas,
      },
    });
  } catch {
    // Silencio proposital: sem registro, mas a operacao principal segue.
  }

  return { enviada, simulada, tentativas, erro: ultimoErro };
}

/** Envios ainda no ar, disparados sem espera. */
const enviosEmAndamento = new Set<Promise<ResultadoEnvio>>();

/**
 * Dispara a mensagem sem esperar a resposta.
 * Use quando a operacao principal ja terminou (ex.: reserva ja gravada):
 * o cliente recebe a confirmacao na tela na hora, e o WhatsApp sai atras.
 */
export function dispararMensagem(entrada: {
  chave: ChaveTemplate;
  telefone: string;
  variaveis: VariaveisMensagem;
  reservaId?: string | null;
}): void {
  const envio = enviarMensagem(entrada);
  enviosEmAndamento.add(envio);
  void envio.finally(() => {
    enviosEmAndamento.delete(envio);
  });
}

/** Envios que ainda estao sendo PREPARADOS (uma leitura no banco antes). */
const preparosEmAndamento = new Set<Promise<unknown>>();

/**
 * Registra um envio que ainda esta sendo preparado.
 *
 * POR QUE ISTO EXISTE: o aviso de cancelamento le a chave Pix no banco ANTES
 * de montar a mensagem. Nesse intervalo, `dispararMensagem` ainda nao foi
 * chamado, e `aguardarEnviosPendentes` veria a fila VAZIA — o desligamento do
 * servidor cortaria a mensagem antes de ela existir, e o teste veria "nenhuma
 * mensagem enviada" sem haver defeito nenhum. Foi exatamente assim que isto
 * apareceu.
 */
export function acompanharEnvio(trabalho: Promise<unknown>): void {
  preparosEmAndamento.add(trabalho);
  void trabalho.finally(() => {
    preparosEmAndamento.delete(trabalho);
  });
}

/**
 * Espera terminarem os envios disparados sem espera.
 *
 * Serve aos testes (que precisam de resultado previsivel) e ao desligamento
 * ordenado do servidor, para nao cortar uma mensagem no meio.
 *
 * Espera os DOIS conjuntos, e em laco: um preparo que termina acrescenta um
 * envio novo, entao esvaziar a primeira fila nao significa que acabou.
 */
export async function aguardarEnviosPendentes(): Promise<void> {
  while (enviosEmAndamento.size > 0 || preparosEmAndamento.size > 0) {
    await Promise.allSettled([...preparosEmAndamento, ...enviosEmAndamento]);
  }
}

// -----------------------------------------------------------------------------
// Enviar um DOCUMENTO (o PDF do demonstrativo)
// -----------------------------------------------------------------------------

/**
 * Manda um arquivo pelo WhatsApp, com um texto junto.
 *
 * A Evolution usa outra rota para isso ("sendMedia"), e nao a de texto. O
 * arquivo vai em base64 no proprio pedido: sao poucas centenas de kilobytes e
 * assim nao e preciso publicar o PDF num endereco acessivel — um demonstrativo
 * tem nome de cliente e valor pago, e nao deve ficar num link que qualquer um
 * abra.
 *
 * MODO SIMULADO: com EVOLUTION_URL vazia, nada e enviado de verdade e o
 * terminal mostra o que teria saido. E o mesmo comportamento do envio de
 * texto, para o desenvolvimento nunca falar com o cliente de ninguem.
 */
export async function enviarDocumento(entrada: {
  telefone: string;
  nomeArquivo: string;
  /** O conteudo do PDF. */
  arquivo: Uint8Array;
  legenda: string;
}): Promise<{ enviado: boolean; erro: string | null }> {
  if (modoSimulado()) {
    if (!process.env.VITEST) {
      process.stdout.write(
        `\n┌${"─".repeat(64)}┐\n` +
          `  WHATSAPP — DOCUMENTO (MODO SIMULADO, nada foi enviado)\n` +
          `  Para: ${entrada.telefone}\n` +
          `  Arquivo: ${entrada.nomeArquivo} (${entrada.arquivo.length} bytes)\n` +
          `└${"─".repeat(64)}┘\n${entrada.legenda}\n\n`,
      );
    }
    return { enviado: true, erro: null };
  }

  const url = process.env.EVOLUTION_URL?.trim();
  const chave = process.env.EVOLUTION_API_KEY?.trim();
  const instancia = process.env.EVOLUTION_INSTANCE?.trim();

  if (!url || !chave || !instancia) {
    return {
      enviado: false,
      erro: "Evolution API mal configurada: preencha EVOLUTION_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE.",
    };
  }

  const controle = new AbortController();
  const relogio = setTimeout(() => {
    controle.abort();
  }, TEMPO_LIMITE_MS);

  try {
    const resposta = await fetch(
      `${url.replace(/\/+$/, "")}/message/sendMedia/${encodeURIComponent(instancia)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: chave },
        body: JSON.stringify({
          number: apenasDigitos(entrada.telefone),
          mediatype: "document",
          mimetype: "application/pdf",
          media: Buffer.from(entrada.arquivo).toString("base64"),
          fileName: entrada.nomeArquivo,
          caption: entrada.legenda,
        }),
        signal: controle.signal,
      },
    );

    if (!resposta.ok) {
      const corpo = await resposta.text().catch(() => "");
      return {
        enviado: false,
        erro: `Evolution respondeu ${resposta.status}: ${corpo.slice(0, 200)}`,
      };
    }

    return { enviado: true, erro: null };
  } catch (erro: unknown) {
    return {
      enviado: false,
      erro: erro instanceof Error ? erro.message : "Falha ao falar com o WhatsApp.",
    };
  } finally {
    clearTimeout(relogio);
  }
}

/** O que o Evolution respondeu quando perguntamos como esta a conexao. */
export type EstadoDaConexao =
  /** Deu para perguntar: este e o estado que ele devolveu ("open", "close"…). */
  | { conhecido: true; estado: string }
  /** Nao deu para perguntar. NAO quer dizer que esta desconectado. */
  | { conhecido: false; motivo: string };

/**
 * COMO ESTA A CONEXAO DO WHATSAPP, perguntando ao proprio Evolution.
 *
 * POR QUE ISTO EXISTE: em 18/12/2026 a instancia do coworking foi desconectada
 * (motivo 401, sessao encerrada pelo WhatsApp) e o sistema passou TRES DIAS
 * sem mandar uma mensagem — sem erro em tela nenhuma. A descoberta veio de uma
 * cliente reclamando que o codigo nao chegava. No meio disso, zero reserva
 * entrou pelo site.
 *
 * Este e o unico sinal que avisa ANTES de alguem tentar mandar mensagem: o
 * registro de falhas so existe depois que um cliente ja ficou sem resposta.
 *
 * "NAO DEU PARA PERGUNTAR" E DIFERENTE DE "DESCONECTADO", e os dois nao podem
 * virar a mesma coisa: dizer que o WhatsApp caiu porque a nossa pergunta deu
 * timeout seria inventar um fato, e a equipe sairia atras de um QR code que
 * ninguem precisa ler.
 */
export async function perguntarEstadoDaConexao(): Promise<EstadoDaConexao> {
  const url = process.env.EVOLUTION_URL?.trim();
  const chave = process.env.EVOLUTION_API_KEY?.trim();
  const instancia = process.env.EVOLUTION_INSTANCE?.trim();

  if (!url || !chave || !instancia) {
    return { conhecido: false, motivo: "Evolution API não está configurada." };
  }

  const controle = new AbortController();
  const relogio = setTimeout(() => {
    controle.abort();
  }, TEMPO_LIMITE_MS);

  try {
    const resposta = await fetch(
      `${url.replace(/\/+$/, "")}/instance/connectionState/${encodeURIComponent(instancia)}`,
      { headers: { apikey: chave }, signal: controle.signal },
    );

    if (!resposta.ok) {
      return {
        conhecido: false,
        motivo: `Evolution respondeu ${resposta.status} ao perguntar a conexão.`,
      };
    }

    // A resposta e {"instance":{"instanceName":"…","state":"open"}}. O formato
    // e do Evolution e pode mudar de versao: sem o estado dentro, isto vira
    // "nao deu para perguntar" em vez de um "desconectado" inventado.
    const corpo: unknown = await resposta.json();
    const estado = (corpo as { instance?: { state?: unknown } })?.instance?.state;

    if (typeof estado !== "string" || estado.length === 0) {
      return {
        conhecido: false,
        motivo: "O Evolution respondeu sem dizer o estado da conexão.",
      };
    }

    return { conhecido: true, estado };
  } catch (erro: unknown) {
    return {
      conhecido: false,
      motivo: erro instanceof Error ? erro.message : "Falha ao falar com o WhatsApp.",
    };
  } finally {
    clearTimeout(relogio);
  }
}

/**
 * A CREDENCIAL DO AVISO NAO E A MESMA DO SISTEMA.
 *
 * ISTO FOI APRENDIDO EM PRODUCAO, em 21/12/2026: a chave do .env
 * (EVOLUTION_API_KEY) e da INSTANCIA do sistema, nao do servidor. Pedindo
 * qualquer coisa da outra linha com ela, o Evolution responde 401 — conferido:
 *
 *   chave do sistema -> connectionState/multcoworking  ->  HTTP 200
 *   chave do sistema -> connectionState/veritascs      ->  HTTP 401
 *
 * O aviso vai por OUTRA linha de proposito, entao precisa de uma credencial que
 * valha para ela. Quem a le e a rotina (ver "lerCredencialDoAviso"), e nao este
 * modulo: ela pode vir do ambiente ou do banco, e misturar essa escolha com o
 * envio espalharia a regra em dois lugares.
 */
export type ConferenciaDaLinha =
  | { ok: true }
  | { ok: false; naoAutorizado: boolean; motivo: string };

/**
 * A credencial do aviso consegue mesmo falar por esta linha?
 *
 * Existe para a configuracao errada aparecer NA TELA, na hora de salvar, e nao
 * so na proxima queda — que foi como o 401 de 21/12 passou despercebido.
 *
 * SO O 401/403 E RECUSA. Rede fora do ar nao e credencial errada, e recusar ali
 * impediria a equipe de configurar o aviso justamente num momento ruim.
 */
export async function conferirLinhaDoAviso(
  instancia: string,
  chave: string,
): Promise<ConferenciaDaLinha> {
  const url = process.env.EVOLUTION_URL?.trim();

  if (!url || modoSimulado()) {
    // Sem Evolution (a prevía) nao ha o que conferir, e travar aqui impediria
    // a equipe de deixar o aviso pronto antes de ligar o WhatsApp.
    return { ok: true };
  }

  const controle = new AbortController();
  const relogio = setTimeout(() => {
    controle.abort();
  }, TEMPO_LIMITE_MS);

  try {
    const resposta = await fetch(
      `${url.replace(/\/+$/, "")}/instance/connectionState/${encodeURIComponent(instancia)}`,
      { headers: { apikey: chave }, signal: controle.signal },
    );

    if (resposta.status === 401 || resposta.status === 403) {
      return {
        ok: false,
        naoAutorizado: true,
        motivo: `O Evolution recusou a credencial do aviso para a linha "${instancia}".`,
      };
    }

    return { ok: true };
  } catch {
    return { ok: true };
  } finally {
    clearTimeout(relogio);
  }
}

/**
 * AVISO OPERACIONAL: mensagem para QUEM CUIDA DO SISTEMA, nunca para cliente.
 *
 * Tem tres diferencas deliberadas em relacao a enviarMensagem, e cada uma
 * existe por um motivo diferente:
 *
 *  1. VAI POR OUTRA INSTANCIA do Evolution. Mandar o aviso pela instancia que
 *     caiu seria pedir ao mudo que avisasse que esta mudo.
 *
 *  2. NAO ESCREVE EM LogMensagem, e esta e a trava mais importante do arquivo.
 *     A faixa do painel conta as falhas DESDE O ULTIMO ENVIO QUE DEU CERTO; um
 *     aviso registrado como ENVIADA moveria esse corte para agora, as falhas de
 *     verdade parariam de contar, e a faixa ficaria CALADA com o WhatsApp ainda
 *     caido. O proprio aviso apagaria o aviso. Ha teste.
 *
 *  3. NAO USA MODELO DO PAINEL. O texto que explica como consertar o sistema
 *     nao pode ser editavel por quem precisa dele: apagar sem querer a linha do
 *     QR code deixaria o aviso da proxima queda inutil, sem erro nenhum
 *     aparecer. Os doze modelos editaveis sao mensagens de CLIENTE.
 *
 * UMA TENTATIVA SO, sem as tres de enviarMensagem: quem chama e uma rotina que
 * roda de 5 em 5 minutos e so marca como avisado quando deu certo, entao a
 * propria rotina ja e a nova tentativa.
 */
export async function enviarAvisoOperacional(entrada: {
  telefone: string;
  texto: string;
  instancia: string;
  /** A credencial que vale para ESTA linha. Ver o bloco acima. */
  chave: string;
}): Promise<{ enviado: boolean; erro: string | null }> {
  if (modoSimulado()) {
    return { enviado: false, erro: "modo simulado: nada foi enviado" };
  }

  if (!entrada.instancia.trim()) {
    return { enviado: false, erro: "sem instancia de aviso configurada" };
  }

  try {
    await chamarEvolution(entrada.telefone, entrada.texto, {
      instancia: entrada.instancia,
      chave: entrada.chave,
    });
    return { enviado: true, erro: null };
  } catch (erro: unknown) {
    return { enviado: false, erro: erro instanceof Error ? erro.message : String(erro) };
  }
}
