import {
  decidirAvisoExterno,
  type SituacaoAvisada,
} from "@/lib/aviso-externo-do-whatsapp";
import { prisma } from "@/lib/prisma";
import { saudeDoWhatsapp } from "@/lib/saude-do-whatsapp";
import type { Resultado } from "@/lib/templates-admin";
import { normalizarTelefone } from "@/lib/telefone";
import { enviarAvisoOperacional } from "@/lib/whatsapp";

/**
 * A ROTINA QUE AVISA NO WHATSAPP quando o do coworking para.
 *
 * Ela existe porque a faixa do painel (21/12/2026) so aparece para quem ABRE o
 * painel: uma queda numa sexta a noite so seria vista na segunda. Aqui o aviso
 * vai atras da pessoa.
 *
 * DECISAO DO DONO (21/12/2026): o aviso sai NA HORA, a qualquer hora, e nao
 * respeita a janela de silencio de 21h as 8h. A janela existe para nao acordar
 * CLIENTE de madrugada; este aviso e para quem conserta, e um WhatsApp caido as
 * 3h significa o coworking abrindo as 8h ja mudo — justamente a hora em que
 * mais gente tenta reservar.
 *
 * NAO RODA NA PREVIA, e isto sai de graca de duas travas que ja existiam:
 * CRON_ATIVO="false" la, e as variaveis EVOLUTION_* vazias (modo simulado).
 */

/** O telefone que recebe o aviso. Vazio = ninguem e avisado. */
export const AVISO_TELEFONE = "avisoWhatsappTelefone";

/** A instancia do Evolution por onde o aviso sai. */
export const AVISO_INSTANCIA = "avisoWhatsappInstancia";

/**
 * Controle interno: qual problema ja foi avisado.
 *
 * Mora em "configuracoes" e NAO numa tabela propria porque e uma linha de texto
 * so. Nao aparece em Configuracoes -> Parametros: aquela tela le uma lista
 * fechada de chaves, entao chave nova nao vaza para la.
 *
 * E PERSISTIDO, em vez de ficar na memoria do processo, por causa do aviso da
 * VOLTA: um deploy no meio de uma queda apagaria o "ja avisei", e o "voltou"
 * nunca sairia — em silencio, que e o pior jeito de falhar aqui.
 */
export const AVISO_SITUACAO = "avisoWhatsappSituacao";

export type DestinoDoAviso = { telefone: string; instancia: string };

async function lerChave(chave: string): Promise<string> {
  const linha = await prisma.configuracao.findUnique({ where: { chave } });
  return linha?.valor.trim() ?? "";
}

async function gravarChave(
  chave: string,
  valor: string,
  descricao: string,
): Promise<void> {
  await prisma.configuracao.upsert({
    where: { chave },
    create: { chave, valor, descricao },
    update: { valor },
  });
}

export async function lerDestinoDoAviso(): Promise<DestinoDoAviso> {
  const [telefone, instancia] = await Promise.all([
    lerChave(AVISO_TELEFONE),
    lerChave(AVISO_INSTANCIA),
  ]);

  return { telefone, instancia };
}

/**
 * Vazio desliga o aviso. Qualquer outra coisa precisa ser um celular
 * brasileiro de verdade.
 *
 * Telefone torto e recusado pelo mesmo motivo do vinculo de empresa: gravado
 * em outro formato, a Evolution nao entregaria e o aviso simplesmente nao
 * chegaria — sem erro em lugar nenhum, que e exatamente a falha que esta
 * rotina veio consertar.
 */
export async function salvarTelefoneDeAviso(
  bruto: string,
): Promise<Resultado<{ telefone: string }>> {
  const limpo = bruto.trim();

  if (limpo === "") {
    await gravarChave(
      AVISO_TELEFONE,
      "",
      "O telefone que recebe o aviso quando o WhatsApp do coworking para. Vazio: ninguém é avisado.",
    );
    return { ok: true, dados: { telefone: "" } };
  }

  const telefone = normalizarTelefone(limpo);

  if (!telefone) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo: "Escreva um celular com DDD, como (11) 91234-5678.",
      },
    };
  }

  await gravarChave(
    AVISO_TELEFONE,
    telefone,
    "O telefone que recebe o aviso quando o WhatsApp do coworking para. Vazio: ninguém é avisado.",
  );

  return { ok: true, dados: { telefone } };
}

/**
 * A instancia por onde o AVISO sai, que precisa ser diferente da que o sistema
 * usa para o cliente.
 *
 * A conferencia e contra EVOLUTION_INSTANCE porque pela MESMA instancia o aviso
 * nunca sairia: ela e justamente a que caiu. O erro seria invisivel — o aviso
 * falharia calado, no unico momento em que ele importa.
 */
export async function salvarInstanciaDeAviso(
  bruto: string,
): Promise<Resultado<{ instancia: string }>> {
  const limpo = bruto.trim();
  const doSistema = process.env.EVOLUTION_INSTANCE?.trim();

  if (limpo !== "" && doSistema && limpo === doSistema) {
    return {
      ok: false,
      falha: {
        codigo: "REGRA",
        motivo:
          "Essa é a mesma linha que o sistema usa para o cliente. O aviso precisa sair por outra, senão ele cai junto.",
      },
    };
  }

  if (limpo.length > 60) {
    return {
      ok: false,
      falha: { codigo: "REGRA", motivo: "O nome da linha está longo demais." },
    };
  }

  await gravarChave(
    AVISO_INSTANCIA,
    limpo,
    "A linha (instância do Evolution) por onde o aviso de WhatsApp parado é enviado. Precisa ser diferente da que o sistema usa para o cliente.",
  );

  return { ok: true, dados: { instancia: limpo } };
}

function situacaoGuardada(bruto: string): SituacaoAvisada {
  return bruto === "desconectado" || bruto === "falhando" ? bruto : "";
}

export type ResultadoDoAvisoExterno = {
  enviado: boolean;
  /** Em uma frase, o que aconteceu — vai para o log do servidor. */
  porque: string;
};

/**
 * Uma passada: olha como esta o WhatsApp e avisa, se for o caso.
 *
 * SO MARCA DEPOIS DE MANDAR, ao contrario dos lembretes, que marcam primeiro.
 * Ali o risco e mandar duas vezes para um cliente; aqui o risco e o contrario e
 * muito pior — marcar antes faria um aviso que nao saiu passar por avisado, e a
 * queda voltaria a ser silenciosa. Repetir um aviso para o dono nao machuca
 * ninguem; perde-lo custou tres dias.
 */
export async function avisarSeOWhatsappParou(
  agora = new Date(),
): Promise<ResultadoDoAvisoExterno> {
  const [saude, destino, guardado] = await Promise.all([
    // Sem cache: a faixa guarda a resposta por 60s para nao perguntar ao
    // Evolution a cada clique da equipe, mas a rotina roda de 5 em 5 minutos e
    // precisa do estado de agora.
    saudeDoWhatsapp({ semCache: true }),
    lerDestinoDoAviso(),
    lerChave(AVISO_SITUACAO),
  ]);

  const decisao = decidirAvisoExterno({
    saude,
    jaAvisado: situacaoGuardada(guardado),
    agora,
  });

  if (!decisao.mandar) {
    return { enviado: false, porque: decisao.porque };
  }

  if (!destino.telefone) {
    // Nao marca nada: no dia em que a equipe preencher o telefone, o aviso da
    // queda que ainda estiver de pe sai na passada seguinte.
    return { enviado: false, porque: "sem telefone de aviso configurado" };
  }

  const envio = await enviarAvisoOperacional({
    telefone: destino.telefone,
    texto: decisao.texto,
    instancia: destino.instancia,
  });

  if (!envio.enviado) {
    return { enviado: false, porque: `aviso falhou: ${envio.erro ?? "motivo desconhecido"}` };
  }

  await gravarChave(
    AVISO_SITUACAO,
    decisao.situacaoAvisada,
    "Controle interno: qual problema do WhatsApp já foi avisado. Não editar.",
  );

  return {
    enviado: true,
    porque: decisao.situacaoAvisada === "" ? "avisou que voltou" : `avisou: ${decisao.situacaoAvisada}`,
  };
}
