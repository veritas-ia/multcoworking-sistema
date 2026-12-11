/**
 * MODELOS DE MENSAGEM DO WHATSAPP (Fase 11).
 *
 * Sao os textos que o cliente recebe. A equipe edita no painel; o sistema
 * troca as variaveis na hora de enviar.
 *
 * A LISTA DE VARIAVEIS E POR MENSAGEM, e nao uma lista geral.
 *
 * O motivo e concreto: quem envia cada mensagem preenche um conjunto
 * diferente. A confirmacao sabe a data; o lembrete sabe o link da area
 * "Minhas reservas"; a mensagem de serie sabe quantas datas entraram. Se o
 * texto usar uma variavel que aquele envio nao preenche, o cliente recebe
 * "{{link}}" escrito no meio da frase — e ninguem do coworking ve isso antes
 * dele. Por isso a conferencia acontece na hora de SALVAR, e nao na hora de
 * enviar.
 *
 * As listas aqui espelham exatamente o que cada ponto de envio preenche
 * (ver as chamadas de dispararMensagem/enviarMensagem).
 */
import { ChaveTemplate } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { renderizarTemplate } from "@/lib/whatsapp";

export type DefinicaoDeTemplate = {
  chave: ChaveTemplate;
  /** Nome amigavel, para a equipe achar o texto certo. */
  rotulo: string;
  /** Variaveis que ESTA mensagem aceita. */
  variaveis: readonly string[];
};

/** Tamanho maximo de um modelo. Mensagem gigante no WhatsApp ninguem le. */
export const MAXIMO_DE_CARACTERES = 1_000;

export const TEMPLATES: readonly DefinicaoDeTemplate[] = [
  {
    chave: ChaveTemplate.codigo_verificacao,
    rotulo: "Código de verificação",
    variaveis: ["codigo"],
  },
  {
    chave: ChaveTemplate.reserva_confirmada,
    rotulo: "Reserva confirmada",
    variaveis: ["nome", "sala", "data", "inicio", "fim", "valor"],
  },
  {
    chave: ChaveTemplate.reservas_confirmadas,
    rotulo: "Várias reservas confirmadas",
    variaveis: ["nome", "quantidade", "lista", "valor", "link"],
  },
  {
    chave: ChaveTemplate.serie_confirmada,
    rotulo: "Série confirmada",
    variaveis: ["nome", "sala", "dias", "inicio", "fim", "periodo", "quantidade"],
  },
  {
    chave: ChaveTemplate.reserva_estendida,
    rotulo: "Término ajustado (cliente ficou mais tempo)",
    variaveis: ["nome", "sala", "data", "inicio", "fim", "extra", "valor"],
  },
  {
    chave: ChaveTemplate.reserva_cancelada,
    rotulo: "Reserva cancelada",
    variaveis: ["nome", "sala", "data", "inicio", "fim"],
  },
  {
    chave: ChaveTemplate.cancelamento_cobrado,
    rotulo: "Cancelamento cobrado (dentro do prazo)",
    // MODELO PROPRIO, e nao um pedaco a mais no texto de `reserva_cancelada`.
    //
    // Sao duas mensagens diferentes: uma diz "esta cancelada, tudo certo" e a
    // outra diz "esta cancelada E voce precisa pagar tanto". Com um texto so,
    // a equipe teria de escrever uma frase que serve para os dois casos — e
    // quem cancelou com uma semana de antecedencia leria sobre cobranca.
    //
    // O {{pix}} vem de Configuracoes -> Mensagens, nao escrito aqui dentro,
    // pela mesma razao do link do Google: a equipe cola uma vez.
    variaveis: ["nome", "sala", "data", "inicio", "fim", "valor", "pix"],
  },
  {
    chave: ChaveTemplate.reserva_reagendada,
    rotulo: "Reserva remarcada",
    variaveis: ["nome", "sala", "data", "inicio", "fim", "valor"],
  },
  {
    chave: ChaveTemplate.lembrete_13h,
    rotulo: "Lembrete de 13 horas antes",
    variaveis: ["nome", "sala", "data", "inicio", "fim", "link"],
  },
  {
    chave: ChaveTemplate.lembrete_3h,
    rotulo: "Lembrete de 3 horas antes",
    variaveis: ["nome", "sala", "data", "inicio", "fim", "link"],
  },
  {
    chave: ChaveTemplate.avaliacao_pos_uso,
    rotulo: "Convite para avaliar (1 hora depois)",
    // Aqui o {{link}} e o do GOOGLE, e nao o da area "Minhas reservas" como
    // nos lembretes. Cada mensagem tem a sua lista, entao o mesmo nome pode
    // significar coisas diferentes sem confundir o sistema.
    variaveis: ["nome", "sala", "data", "link"],
  },
] as const;

/**
 * Valores de mentira, so para a equipe ver como a mensagem vai ficar.
 *
 * A data segue o MESMO formato do envio de verdade ("15/09 (terça-feira)"),
 * senao a previa ensinaria a equipe a esperar uma coisa e o cliente receberia
 * outra.
 */
export const EXEMPLO_DA_PREVIA: Record<string, string> = {
  nome: "Maria",
  sala: "Sala de Reunião",
  data: "15/09 (terça-feira)",
  inicio: "09:00",
  fim: "11:00",
  valor: "R$ 160,00",
  codigo: "482913",
  dias: "terça e quarta",
  periodo: "15/09 a 30/11",
  quantidade: "17",
  extra: "30 minutos",
  // A chave Pix de exemplo e um CNPJ de mentira com a formatacao certa: a
  // equipe precisa ver se o numero cabe na frase que ela escreveu em volta.
  pix: "12.345.678/0001-90",
  link: "https://coworking.exemplo/minhas-reservas",
  // A lista da confirmacao agrupada. Com tres linhas de proposito: a equipe
  // precisa ver como o bloco cresce antes de reescrever o texto em volta.
  lista:
    "• 20/10 (segunda-feira), 09:00 às 11:00 — Sala de Reunião\n" +
    "• 21/10 (terça-feira), 14:00 às 16:00 — Sala Container\n" +
    "• 22/10 (quarta-feira), 09:00 às 10:00 — Sala Privativa",
};

export type TemplateNaTela = {
  chave: ChaveTemplate;
  rotulo: string;
  descricao: string;
  texto: string;
  variaveis: string[];
  /** O mesmo texto com as variaveis trocadas por valores de exemplo. */
  previa: string;
};

export type FalhaDeTemplate = { codigo: "REGRA" | "NAO_ENCONTRADO"; motivo: string };

export type Resultado<T> = { ok: true; dados: T } | { ok: false; falha: FalhaDeTemplate };

function definicaoDe(chave: ChaveTemplate): DefinicaoDeTemplate | undefined {
  return TEMPLATES.find((template) => template.chave === chave);
}

/** Prévia com valores de exemplo, para conferir antes de salvar. */
export function previaDe(texto: string): string {
  return renderizarTemplate(texto, EXEMPLO_DA_PREVIA);
}

/**
 * Toda ocorrencia de {{alguma-coisa}}, exatamente como foi escrita.
 *
 * Sai com as chaves porque a forma importa: quem troca as variaveis no envio
 * so reconhece {{nome}} coladinho. "{{ nome }}", com espacos, passaria por
 * uma conferencia distraida e chegaria escrito assim no WhatsApp do cliente.
 */
function variaveisUsadas(texto: string): string[] {
  return texto.match(/\{\{[^{}]*\}\}/g) ?? [];
}

export function validarTemplate(
  definicao: DefinicaoDeTemplate,
  texto: string,
): string | null {
  const limpo = texto.trim();

  if (limpo === "") {
    return "A mensagem não pode ficar vazia.";
  }

  if (limpo.length > MAXIMO_DE_CARACTERES) {
    return `A mensagem passou de ${MAXIMO_DE_CARACTERES} caracteres.`;
  }

  const permitidas = definicao.variaveis.map((variavel) => `{{${variavel}}}`);

  for (const usada of variaveisUsadas(limpo)) {
    if (permitidas.includes(usada)) {
      continue;
    }

    const semEspacos = usada.replace(/\s/g, "");

    if (permitidas.includes(semEspacos)) {
      return `Escreva ${semEspacos} sem espaços dentro das chaves — do jeito que está, o cliente receberia "${usada}" escrito na mensagem.`;
    }

    return `A variável ${usada} não existe nesta mensagem. Aqui valem: ${permitidas.join(", ")}.`;
  }

  return null;
}

/**
 * O LINK DE AVALIACAO DO GOOGLE.
 *
 * Mora em Configuracao, e nao escrito dentro do texto da mensagem, para viver
 * num lugar so: a equipe cola uma vez e nao precisa lembrar de repetir se um
 * dia reescrever o texto. Vazio e um estado valido — e o estado inicial —, e
 * enquanto estiver vazio a rotina de avaliacao nao envia nada.
 */
export const CHAVE_DO_LINK = "linkAvaliacaoGoogle";

export async function lerLinkDeAvaliacao(): Promise<string> {
  const linha = await prisma.configuracao.findUnique({ where: { chave: CHAVE_DO_LINK } });
  return linha?.valor.trim() ?? "";
}

/** Vazio limpa o link (e desliga o envio). Qualquer outra coisa precisa ser um endereco. */
export function validarLinkDeAvaliacao(link: string): string | null {
  const limpo = link.trim();

  if (limpo === "") {
    return null;
  }

  if (limpo.length > 500) {
    return "O link está longo demais. Confira se não colou a página inteira.";
  }

  let endereco: URL;

  try {
    endereco = new URL(limpo);
  } catch {
    return "Escreva o link completo, começando com https://";
  }

  if (endereco.protocol !== "https:" && endereco.protocol !== "http:") {
    return "O link precisa começar com https://";
  }

  return null;
}

export async function salvarLinkDeAvaliacao(
  link: string,
): Promise<Resultado<{ link: string }>> {
  const erro = validarLinkDeAvaliacao(link);

  if (erro) {
    return { ok: false, falha: { codigo: "REGRA", motivo: erro } };
  }

  const limpo = link.trim();

  await prisma.configuracao.upsert({
    where: { chave: CHAVE_DO_LINK },
    create: {
      chave: CHAVE_DO_LINK,
      valor: limpo,
      descricao:
        "Link do Google Meu Negócio para o cliente avaliar. Enquanto estiver vazio, a mensagem de avaliação não é enviada.",
    },
    update: { valor: limpo },
  });

  return { ok: true, dados: { link: limpo } };
}

/**
 * A CHAVE PIX DO COWORKING (o CNPJ), que vai na mensagem de cancelamento
 * cobrado.
 *
 * Decisao do dono (09/12/2026): CNPJ COPIAVEL, e nao link de pagamento. Um
 * link com o valor dentro exigiria conta de cobranca no banco — entrar em
 * sistema de pagamento, que o MVP decidiu nao ter —, e o valor muda a cada
 * cancelamento, entao um QR de valor fixo tambem nao serviria.
 *
 * Mora em Configuracao pelo mesmo motivo do link do Google: a equipe cola uma
 * vez e nao precisa repetir se um dia reescrever o texto. VAZIO e um estado
 * normal, e nao um erro: a mensagem simplesmente sai sem a chave, e o cliente
 * pede o Pix na recepcao. Diferente da avaliacao, aqui a mensagem NAO pode
 * deixar de ser enviada — o cliente tem de saber que foi cobrado.
 */
export const CHAVE_PIX = "chavePix";

export async function lerChavePix(): Promise<string> {
  const linha = await prisma.configuracao.findUnique({ where: { chave: CHAVE_PIX } });
  return linha?.valor.trim() ?? "";
}

/**
 * Vazio limpa a chave. Qualquer outra coisa e conferida so no tamanho e nos
 * caracteres.
 *
 * NAO conferimos se e um CNPJ valido de proposito: chave Pix pode ser CNPJ,
 * CPF, telefone, e-mail ou chave aleatoria, e recusar o formato errado faria o
 * sistema impedir a equipe de colar uma chave que funciona. O que importa e
 * nao deixar passar um texto gigante colado por engano.
 */
export function validarChavePix(chave: string): string | null {
  const limpo = chave.trim();

  if (limpo === "") {
    return null;
  }

  if (limpo.length > 120) {
    return "A chave está longa demais. Confira se não colou o texto inteiro do banco.";
  }

  if (limpo.includes("\n")) {
    return "A chave Pix é uma linha só. Apague as quebras de linha.";
  }

  return null;
}

export async function salvarChavePix(chave: string): Promise<Resultado<{ chavePix: string }>> {
  const erro = validarChavePix(chave);

  if (erro) {
    return { ok: false, falha: { codigo: "REGRA", motivo: erro } };
  }

  const limpo = chave.trim();

  await prisma.configuracao.upsert({
    where: { chave: CHAVE_PIX },
    create: {
      chave: CHAVE_PIX,
      valor: limpo,
      descricao:
        "A chave Pix do coworking (o CNPJ), que vai na mensagem de cancelamento cobrado. Enquanto estiver vazia, a mensagem sai sem a chave.",
    },
    update: { valor: limpo },
  });

  return { ok: true, dados: { chavePix: limpo } };
}

export async function listarTemplates(): Promise<TemplateNaTela[]> {
  const linhas = await prisma.templateMensagem.findMany();
  const guardados = new Map(linhas.map((linha) => [linha.chave, linha]));

  return TEMPLATES.map((definicao) => {
    const linha = guardados.get(definicao.chave);

    if (!linha) {
      throw new Error(
        `O modelo "${definicao.chave}" nao existe no banco. Rode "npm run db:seed".`,
      );
    }

    return {
      chave: definicao.chave,
      rotulo: definicao.rotulo,
      descricao: linha.descricao,
      texto: linha.texto,
      variaveis: [...definicao.variaveis],
      previa: previaDe(linha.texto),
    };
  });
}

export async function salvarTemplate(
  chave: string,
  texto: string,
): Promise<Resultado<TemplateNaTela>> {
  const definicao = definicaoDe(chave as ChaveTemplate);

  if (!definicao) {
    return { ok: false, falha: { codigo: "NAO_ENCONTRADO", motivo: "Mensagem não encontrada." } };
  }

  const erro = validarTemplate(definicao, texto);

  if (erro) {
    return { ok: false, falha: { codigo: "REGRA", motivo: erro } };
  }

  await prisma.templateMensagem.update({
    where: { chave: definicao.chave },
    data: { texto: texto.trim() },
  });

  const lista = await listarTemplates();
  const atualizado = lista.find((template) => template.chave === definicao.chave);

  return atualizado
    ? { ok: true, dados: atualizado }
    : { ok: false, falha: { codigo: "NAO_ENCONTRADO", motivo: "Mensagem não encontrada." } };
}
