/**
 * Carga inicial do banco.
 *
 * Pode rodar quantas vezes quiser: nada e duplicado. Cada item e criado se
 * nao existir, e atualizado se ja existir (menos a senha do admin, que so
 * e definida na criacao).
 */
import "dotenv/config";

import bcrypt from "bcryptjs";

import { PrismaPg } from "@prisma/adapter-pg";

import { ChaveTemplate, PrismaClient } from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL nao configurada. Copie .env.example para .env e preencha.",
  );
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const registro: string[] = [];

function anotar(mensagem: string): void {
  registro.push(mensagem);
}

// -----------------------------------------------------------------------------
// Salas
// -----------------------------------------------------------------------------

// Precos por faixa de horario. "precoPorHora" e o de DIA; depois do inicio da
// faixa noturna (configuravel, 18:00 no padrao) vale o noturno.
//
// Estes valores so entram em banco VAZIO. Onde o sistema ja roda, quem mandou
// foi a migracao "precos_por_faixa_e_diaria", e a partir dali o painel manda.
const SALAS = [
  {
    slug: "sala-ci",
    nome: "Privativa",
    precoPorHora: "40.00",
    precoPorHoraGrupo: null,
    precoPorHoraNoturno: "75.00",
    precoPorHoraNoturnoGrupo: null,
    pessoasParaGrupo: null,
    aceitaDiaria: false,
    precoDiaria: null,
    precoDiariaGrupo: null,
    pessoasParaGrupoDiaria: null,
    capacidade: null,
    cor: "#FFC700",
    duracaoMaximaMinutos: null,
    ordem: 1,
  },
  {
    slug: "sala-de-reuniao",
    nome: "Sala de Reunião",
    // POR HORA, o pulo e ACIMA DE 4 pessoas (pessoasParaGrupo):
    //   ate as 18h: R$40 (1 a 4)  ->  R$75 (5 a 10)
    //   apos as 18h: R$75 (1 a 4) ->  R$95 (5 a 10)
    precoPorHora: "40.00",
    precoPorHoraGrupo: "75.00",
    precoPorHoraNoturno: "75.00",
    precoPorHoraNoturnoGrupo: "95.00",
    pessoasParaGrupo: 4,
    // Na DIARIA o pulo e ACIMA DE 5 — corte DIFERENTE, de proposito.
    aceitaDiaria: true,
    precoDiaria: "350.00",
    precoDiariaGrupo: "450.00",
    pessoasParaGrupoDiaria: 5,
    capacidade: 10,
    cor: "#9AD5F0",
    duracaoMaximaMinutos: 120,
    ordem: 2,
  },
  {
    slug: "sala-container",
    nome: "Sala Container",
    precoPorHora: "35.00",
    precoPorHoraGrupo: null,
    precoPorHoraNoturno: "75.00",
    precoPorHoraNoturnoGrupo: null,
    pessoasParaGrupo: null,
    aceitaDiaria: false,
    precoDiaria: null,
    precoDiariaGrupo: null,
    pessoasParaGrupoDiaria: null,
    capacidade: null,
    cor: "#B7E4A0",
    duracaoMaximaMinutos: null,
    ordem: 3,
  },
] as const;

async function criarSalas(): Promise<void> {
  for (const sala of SALAS) {
    await prisma.sala.upsert({
      where: { slug: sala.slug },
      create: {
        slug: sala.slug,
        nome: sala.nome,
        precoPorHora: sala.precoPorHora,
        precoPorHoraGrupo: sala.precoPorHoraGrupo,
        precoPorHoraNoturno: sala.precoPorHoraNoturno,
        precoPorHoraNoturnoGrupo: sala.precoPorHoraNoturnoGrupo,
        pessoasParaGrupo: sala.pessoasParaGrupo,
        aceitaDiaria: sala.aceitaDiaria,
        precoDiaria: sala.precoDiaria,
        precoDiariaGrupo: sala.precoDiariaGrupo,
        pessoasParaGrupoDiaria: sala.pessoasParaGrupoDiaria,
        capacidade: sala.capacidade,
        cor: sala.cor,
        duracaoMaximaMinutos: sala.duracaoMaximaMinutos,
        ordem: sala.ordem,
        ativa: true,
      },
      // Sala que ja existe NAO e tocada: a partir da Fase 11 nome, preco,
      // duracao maxima e ordem sao editaveis no painel, e rodar o seed de novo
      // nao pode desfazer o que a equipe ajustou.
      update: {},
    });
  }
  anotar(`${SALAS.length} salas`);
}

// -----------------------------------------------------------------------------
// Horario de funcionamento padrao:
// seg-SEX 08:00-22:00 | sab 09:00-13:00 | dom fechado
//
// Mudou no bloco de precos por faixa: a sexta passou a abrir e o fechamento
// foi das 18h para as 22h, para o cliente conseguir reservar na faixa
// noturna pelo site. Antes disso o dia acabava as 18h e a faixa da noite so
// existia para lancamento da recepcao.
// -----------------------------------------------------------------------------

const HORARIOS = [
  { diaDaSemana: 0, aberto: false, horaAbertura: null, horaFechamento: null },
  { diaDaSemana: 1, aberto: true, horaAbertura: "08:00", horaFechamento: "22:00" },
  { diaDaSemana: 2, aberto: true, horaAbertura: "08:00", horaFechamento: "22:00" },
  { diaDaSemana: 3, aberto: true, horaAbertura: "08:00", horaFechamento: "22:00" },
  { diaDaSemana: 4, aberto: true, horaAbertura: "08:00", horaFechamento: "22:00" },
  { diaDaSemana: 5, aberto: true, horaAbertura: "08:00", horaFechamento: "22:00" },
  { diaDaSemana: 6, aberto: true, horaAbertura: "09:00", horaFechamento: "13:00" },
] as const;

async function criarHorarios(): Promise<void> {
  for (const horario of HORARIOS) {
    await prisma.horarioFuncionamento.upsert({
      where: { diaDaSemana: horario.diaDaSemana },
      create: { ...horario },
      // Dia que ja existe NAO e tocado: a partir da Fase 11 o horario de
      // funcionamento e editavel no painel, e rodar o seed de novo nao pode
      // desfazer o que a equipe ajustou.
      update: {},
    });
  }
  anotar("7 dias de horário de funcionamento");
}

// -----------------------------------------------------------------------------
// Parametros gerais
// -----------------------------------------------------------------------------

const CONFIGURACOES = [
  {
    chave: "intervaloMinutos",
    valor: "0",
    descricao:
      "Minutos de folga obrigatórios entre duas reservas da mesma sala. Zero: reservas podem ficar coladas.",
  },
  {
    chave: "duracaoMinimaMinutos",
    valor: "60",
    descricao: "Duração mínima de uma reserva, em minutos.",
  },
  {
    chave: "janelaCancelamentoHoras",
    valor: "24",
    descricao:
      "Antecedência mínima, em horas, para o cancelamento do cliente ser de graça. É o mesmo prazo para ele remarcar sozinho.",
  },
  {
    chave: "cancelamentoCobrancaIntegralHoras",
    valor: "12",
    descricao:
      "Faltando este tanto de horas ou menos, o cancelamento do cliente é cobrado por inteiro.",
  },
  {
    chave: "cancelamentoCobrancaParcialPercentual",
    valor: "50",
    descricao:
      "Porcentagem cobrada quando o cliente cancela dentro da janela, mas fora da faixa de cobrança integral.",
  },
  {
    chave: "chavePix",
    valor: "",
    descricao:
      "A chave Pix do coworking (o CNPJ), que vai na mensagem de cancelamento cobrado. Vazia: a mensagem sai sem a chave.",
  },
  {
    chave: "antecedenciaMinimaMinutos",
    valor: "60",
    descricao: "Com quantos minutos de antecedência, no mínimo, dá para reservar.",
  },
  {
    chave: "antecedenciaMaximaDias",
    valor: "60",
    descricao: "Até quantos dias no futuro o cliente pode reservar.",
  },
  {
    chave: "maximoReservasAtivas",
    valor: "0",
    descricao:
      "Quantas reservas futuras um cliente pode ter ao mesmo tempo pelo site. Zero = sem limite.",
  },
  {
    chave: "horaInicioNoturno",
    valor: "18:00",
    descricao: "A partir de que hora vale o preço noturno das salas.",
  },
  {
    chave: "linkAvaliacaoGoogle",
    valor: "",
    descricao:
      "Link do Google Meu Negócio para o cliente avaliar. Enquanto estiver vazio, a mensagem de avaliação não é enviada.",
  },
] as const;

async function criarConfiguracoes(): Promise<void> {
  for (const configuracao of CONFIGURACOES) {
    await prisma.configuracao.upsert({
      where: { chave: configuracao.chave },
      create: { ...configuracao },
      update: { descricao: configuracao.descricao },
    });
  }
  anotar(`${CONFIGURACOES.length} parâmetros de configuração`);
}

// -----------------------------------------------------------------------------
// As mensagens de WhatsApp
// Variaveis: {{nome}} {{sala}} {{data}} {{inicio}} {{fim}} {{valor}} {{codigo}}
// {{dias}} {{periodo}} {{quantidade}} {{link}} — cada mensagem aceita as suas,
// e a lista de quais esta em "src/lib/templates-admin.ts".
// -----------------------------------------------------------------------------

const TEMPLATES = [
  {
    chave: ChaveTemplate.codigo_verificacao,
    descricao: "Enviada quando o cliente pede o código para se identificar.",
    texto:
      "Seu código de confirmação é {{codigo}}.\n" +
      "Ele vale por 10 minutos. Não compartilhe com ninguém.",
  },
  {
    chave: ChaveTemplate.reserva_confirmada,
    descricao: "Enviada assim que a reserva é criada.",
    texto:
      "Oi, {{nome}}! Sua reserva está confirmada. ✅\n\n" +
      "📍 {{sala}}\n" +
      "📅 {{data}}\n" +
      "🕐 {{inicio}} às {{fim}}\n" +
      "💰 Valor estimado: {{valor}}\n\n" +
      "O pagamento é feito no local. Até lá!",
  },
  {
    chave: ChaveTemplate.serie_confirmada,
    descricao:
      "Enviada UMA vez quando a equipe cria uma série de reservas repetidas.",
    texto:
      "Oi, {{nome}}! Suas reservas estão confirmadas. ✅\n\n" +
      "📍 {{sala}}\n" +
      "🔁 {{dias}}\n" +
      "🕐 {{inicio}} às {{fim}}\n" +
      "📅 De {{periodo}} — {{quantidade}} datas\n\n" +
      "Você recebe um lembrete antes de cada uma. " +
      "O pagamento é feito no local. Até lá!",
  },
  {
    chave: ChaveTemplate.reserva_cancelada,
    descricao:
      "Enviada quando a reserva é cancelada, seja pelo cliente ou pela equipe.",
    texto:
      "Oi, {{nome}}. Sua reserva foi cancelada.\n\n" +
      "📍 {{sala}}\n" +
      "📅 {{data}}\n" +
      "🕐 {{inicio}} às {{fim}}\n\n" +
      "Se quiser marcar outro horário, é só acessar o site. Estamos à disposição!",
  },
  {
    chave: ChaveTemplate.cancelamento_cobrado,
    descricao:
      "Cancelamento feito dentro do prazo de cobrança. Leva o valor cobrado e a chave Pix.",
    texto:
      "Oi, {{nome}}. Sua reserva foi cancelada.\n\n" +
      "📍 {{sala}}\n" +
      "📅 {{data}}\n" +
      "🕐 {{inicio}} às {{fim}}\n\n" +
      "Como o cancelamento foi feito dentro do prazo de cobrança, " +
      "há uma taxa de {{valor}}, conforme nossa política de cancelamento.\n\n" +
      "Pix (CNPJ): {{pix}}\n\n" +
      "Qualquer dúvida, fale com a recepção. Obrigado!",
  },
  {
    chave: ChaveTemplate.reserva_reagendada,
    descricao: "Enviada quando a reserva muda de horário.",
    texto:
      "Oi, {{nome}}! Sua reserva foi remarcada. 🔄\n\n" +
      "O novo horário é:\n" +
      "📍 {{sala}}\n" +
      "📅 {{data}}\n" +
      "🕐 {{inicio}} às {{fim}}\n" +
      "💰 Valor estimado: {{valor}}\n\n" +
      "Te esperamos!",
  },
  {
    chave: ChaveTemplate.lembrete_13h,
    descricao: "Lembrete automático enviado 13 horas antes da reserva.",
    texto:
      "Oi, {{nome}}! Passando para lembrar da sua reserva. 😊\n\n" +
      "📍 {{sala}}\n" +
      "📅 {{data}}\n" +
      "🕐 {{inicio}} às {{fim}}\n\n" +
      "Precisa cancelar ou remarcar? É só acessar:\n{{link}}",
  },
  {
    chave: ChaveTemplate.reserva_estendida,
    descricao:
      "Enviada quando a equipe estica o término porque o cliente ficou mais tempo. Mostra o horário novo, quanto tempo foi acrescentado e o valor já atualizado.",
    texto:
      "Olá, {{nome}}! Ajustamos o horário da sua reserva na {{sala}}.\n\n" +
      "📅 {{data}}\n" +
      "🕐 {{inicio}} às {{fim}} ({{extra}} a mais)\n\n" +
      "Valor atualizado: {{valor}}\n\n" +
      "Qualquer dúvida, é só falar com a recepção.",
  },
  {
    chave: ChaveTemplate.reservas_confirmadas,
    descricao:
      "Enviada quando o cliente marca mais de uma reserva seguida no site. Vai uma mensagem só, com a quantidade e o valor somado. Quem marca uma reserva única continua recebendo \"Reserva confirmada\".",
    texto:
      "Olá, {{nome}}! Suas {{quantidade}} reservas estão confirmadas:\n\n" +
      "{{lista}}\n\n" +
      "Valor total estimado: {{valor}}\n\n" +
      "Qualquer mudança, é só acessar:\n{{link}}",
  },
  {
    chave: ChaveTemplate.avaliacao_pos_uso,
    descricao:
      "Enviada 1 hora depois do término da reserva, convidando a avaliar no Google.",
    texto:
      "Oi, {{nome}}! Obrigado por usar a {{sala}} hoje. 🙌\n\n" +
      "Esperamos que tenha sido um bom dia de trabalho. Se puder, deixe uma " +
      "avaliação — leva menos de um minuto e ajuda muito o coworking:\n" +
      "{{link}}\n\n" +
      "Até a próxima!",
  },
  {
    chave: ChaveTemplate.lembrete_3h,
    descricao: "Lembrete automático enviado 3 horas antes da reserva.",
    texto:
      "Oi, {{nome}}! Sua reserva começa em breve. ⏰\n\n" +
      "📍 {{sala}}\n" +
      "🕐 Hoje, {{inicio}} às {{fim}}\n\n" +
      "Precisa cancelar ou remarcar? É só acessar:\n{{link}}",
  },
] as const;

async function criarTemplates(): Promise<void> {
  for (const template of TEMPLATES) {
    await prisma.templateMensagem.upsert({
      where: { chave: template.chave },
      create: { ...template },
      update: { descricao: template.descricao },
    });
  }
  anotar(`${TEMPLATES.length} modelos de mensagem`);
}

// -----------------------------------------------------------------------------
// Usuario admin
// -----------------------------------------------------------------------------

async function criarAdmin(): Promise<void> {
  const senha = process.env.ADMIN_SENHA;
  // Sempre em minusculas: e assim que o login do painel procura (Fase 7).
  const login = (process.env.ADMIN_USUARIO ?? "admin").trim().toLowerCase();
  const nome = process.env.ADMIN_NOME ?? "Administrador";

  if (!senha) {
    anotar(
      'nenhum admin criado — defina ADMIN_SENHA no arquivo .env e rode "npm run db:seed" de novo',
    );
    return;
  }

  if (senha.length < 8) {
    throw new Error("ADMIN_SENHA precisa ter pelo menos 8 caracteres.");
  }

  const existente = await prisma.usuario.findUnique({ where: { usuario: login } });

  if (existente) {
    // A senha nao e sobrescrita: quem ja tem conta continua com a senha atual.
    anotar(`admin "${login}" já existia (senha mantida)`);
    return;
  }

  await prisma.usuario.create({
    data: { nome, usuario: login, senhaHash: await bcrypt.hash(senha, 12) },
  });
  anotar(`admin "${login}" criado`);
}

// -----------------------------------------------------------------------------

async function main(): Promise<void> {
  await criarSalas();
  await criarHorarios();
  await criarConfiguracoes();
  await criarTemplates();
  await criarAdmin();

  process.stdout.write(
    `\nCarga inicial concluída:\n${registro.map((l) => `  - ${l}`).join("\n")}\n\n`,
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (erro: unknown) => {
    await prisma.$disconnect();
    process.stderr.write(`\nFalha na carga inicial: ${String(erro)}\n\n`);
    process.exitCode = 1;
  });
