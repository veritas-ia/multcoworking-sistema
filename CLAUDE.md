# Sistema de Reservas — Coworking

## Contexto
Aplicação web responsiva para gestão de reservas de 3 salas de um coworking.
Substitui agenda física. Usada por clientes (área pública) e pela equipe (painel admin).

## Stack obrigatória
- Next.js 15 (App Router) + TypeScript (strict)
- PostgreSQL + Prisma
- Tailwind CSS + shadcn/ui
- Sessão própria com cookie httpOnly assinado para o painel (mesma mecânica da
  sessão de cliente da Fase 4), sem NextAuth
- date-fns-tz para datas
- node-cron para rotinas agendadas (dentro do mesmo processo)
- Evolution API para WhatsApp (chamada direta, sem intermediário)
- Vitest para testes

## Regras de negócio (fonte da verdade — nunca alterar sem pedir)
- Salas: Sala CI, Sala de Reunião, Sala Container. Agendas independentes.
- Fuso horário: America/Sao_Paulo, sempre. Guardar no banco em UTC (timestamptz).
- Horário de funcionamento padrão (editável no painel):
  seg-qui 08:00-18:00 | sex fechado | sáb 09:00-13:00 | dom fechado
- Grade de seleção: blocos de 30 minutos.
- Duração mínima: 60 minutos. Máxima: até o horário de fechamento do dia.
- SEM intervalo obrigatório entre reservas da MESMA sala (era 30 min até set/2026).
  Uma reserva pode começar no minuto exato em que a outra termina. O único horário
  que some antes de uma reserva é a meia hora imediatamente anterior — e some por
  SOBREPOSIÇÃO, não por folga: com 1h de duração mínima, começar ali obrigaria a
  invadir a reserva seguinte.
- Proibido sobrepor: isso continua garantido pelo próprio PostgreSQL.
- A recepção (origem ADMIN) pode lançar reserva AVULSA em dia fechado e fora do
  horário de funcionamento — é para evento pontual que a equipe sabe que vai abrir.
  O CLIENTE na área pública continua sem poder. Uma RECORRÊNCIA, porém, PULA os dias
  fechados e informa quantos pulou: uma série de meses não pode criar reservas em
  feriados e domingos sozinha.
- Proibido sobrepor reservas na mesma sala. Trava no banco, não só na aplicação.
- **Cliente cancela A QUALQUER HORA, pagando** (regra aprovada em 09/12/2026, construída
  na `previa` em 11/12/2026): nada com mais de 24h de antecedência, 50% dentro de 24h,
  100% dentro de 12h. **REMARCAR sozinho continua preso ao prazo de 24h** — dentro dele a
  saída é cancelar pagando e marcar outra data, e a reserva nova NÃO abate a taxa. Ver
  "Cancelamento cobrado". *Isto substitui a regra antiga de "só cancela com mais de 12h";
  no sistema OFICIAL valeu a antiga até 11/12/2026 — lá com 24h, não 12h.*
- Admin pode cancelar/reagendar sempre, sem prazo nenhum, e a recepção remarcando dentro
  das 24h não gera cobrança — é a porta humana, para quando o problema é do coworking.
- Status: CONFIRMADA, REAGENDADA, CANCELADA, CONCLUIDA.
- Preço por hora configurável por sala; cálculo proporcional em blocos de 30 min.
- Sem pagamento online no MVP.
- Identificação do cliente: telefone + código de 6 dígitos via WhatsApp (válido 10 min,
  uso único, máx. 5 tentativas). Exigido para reservar e para gerenciar reservas.
- Limite de reservas futuras por telefone: **desligado desde 16/10/2026** (era 3).
  O número virou parâmetro editável no painel; ver "Limite de reservas por telefone".
  Limite de envio de códigos por número e por IP continua valendo.
- Mensagem de avaliação: enviada 1 hora DEPOIS do término da reserva, com o link do
  Google Meu Negócio. **UMA VEZ POR CLIENTE, na vida toda** (mudado em 23/10/2026 —
  era uma vez por reserva). Sem o link cadastrado no painel, ela simplesmente não é
  enviada.
- **JANELA DE SILÊNCIO: nenhuma mensagem automática entre 21h e 8h** (editável no
  painel, desde 26/10/2026). Ver "Janela de silêncio".
- Lembretes automáticos: 13h antes e 3h antes (mudado na Fase 10 — eram 24h e 2h).
  Cada um enviado NO MÁXIMO uma vez por reserva (registrar data/hora de envio e nunca
  reenviar). As DUAS mensagens levam o link da área "Minhas reservas", para o cliente
  cancelar ou remarcar sozinho.
- Toda mensagem de WhatsApp usa template editável no painel.

## Privacidade
- Área pública mostra apenas "disponível" / "indisponível".
- Nunca expor nome, telefone, e-mail ou motivo de bloqueio em endpoint público.
- Cliente só vê reservas do telefone que ele verificou na sessão atual.
- Sessão do cliente por cookie httpOnly, validade 30 dias.

## Identidade visual
```
--brand-yellow:  #FFC700   /* cor de marca, botões primários, destaques */
--black:         #000000   /* preto principal */
--text-primary:  #222222   /* texto principal */
--text-secondary:#555555   /* texto secundário */
--border:        #E5E5E5   /* bordas e divisórias */
--bg-secondary:  #F7F7F7   /* fundo secundário, cards */
--bg-primary:    #FFFFFF   /* fundo principal */
```
- Amarelo em botão sempre com texto preto (contraste).
- Visual limpo, alto contraste, mobile-first. A maioria dos acessos vem de Instagram e WhatsApp.

## Como trabalhar comigo
- O dono do projeto NÃO programa. Explique decisões em português simples, sem jargão.
- Antes de implementar qualquer fase, apresente um plano curto e espere aprovação.
- Faça uma coisa por vez. Não antecipe funcionalidades de fases futuras.
- Toda regra de disponibilidade precisa ter teste automatizado.
- Nunca use `any` no TypeScript. Nunca deixe `console.log` no código final.
- Commits pequenos, em português, no formato `feat: ...`, `fix: ...`, `chore: ...`.
- Se uma regra de negócio estiver ambígua, PERGUNTE. Não invente.
## Publicação
- Produção: EasyPanel em VPS Hostinger (servidor fixo, ligado 24/7). node-cron é permitido.

## Decisões confirmadas (fonte da verdade — não reabrir sem pedir)

### Horários e disponibilidade
- Bloqueio administrativo é espaço ocupado puro. Uma reserva pode começar no minuto exato em que um bloqueio termina, e vice-versa — hoje isso vale entre quaisquer dois compromissos, já que o intervalo entre reservas é zero.
- Duração máxima da reserva: configurável por sala. Padrões no seed: Sala de Reunião 2h; Sala Container e Sala CI liberadas (até o fechamento do dia). Editável pela equipe no painel.
- Antecedência mínima para reservar: 1 hora (configurável). Antecedência máxima: 60 dias à frente (configurável).
- Feriados: tratados como bloqueio de dia inteiro criado pela equipe. Sem calendário automático no MVP.
- Ao mudar o horário de funcionamento, o sistema NÃO apaga reservas existentes: mostra na tela quais reservas ficaram fora do novo horário e deixa a equipe decidir uma a uma.
- Horário de funcionamento só aceita minutos :00 ou :30.
- Bloqueio criado em cima de reserva existente: mostrar as reservas afetadas e obrigar a equipe a cancelar ou remarcar cada uma antes de confirmar o bloqueio.

### Cancelamento, reagendamento e status
- A janela conta a partir do início da reserva, em America/Sao_Paulo. O número é o
  parâmetro `janelaCancelamentoHoras`, editável no painel: **24 em produção desde
  22/09/2026** (o `12` que este arquivo citava era o padrão do seed — ver "A janela de
  produção JÁ ERA 24h").
- Ao reagendar, o novo horário também precisa estar fora da janela — para o cliente.
  Para a equipe, não.
- REAGENDADA: a reserva continua sendo a MESMA (mesmo identificador), muda de horário e fica marcada como REAGENDADA, guardando histórico das alterações.
- CONCLUIDA: marcada automaticamente pela rotina agendada quando o horário de término passa e a reserva ainda estava confirmada.
- O limite de reservas por telefone (quando ligado) conta apenas CONFIRMADA e REAGENDADA com início no futuro. Canceladas e concluídas não contam. Hoje está em zero — ver "Limite de reservas por telefone".

### Verificação por WhatsApp
- Limites de envio de código: 1 por minuto por número, 5 por hora por número, 20 por hora por IP.
- Após 5 tentativas erradas: o código morre na hora e o número fica 15 min sem poder pedir outro.
- Telefone sempre guardado em formato internacional (+55 + DDD + celular de 9 dígitos), validado. Mesma pessoa nunca vira dois clientes por formatação diferente.
- Dados na reserva: apenas nome e telefone. NÃO coletar e-mail no MVP (deixar o campo fora do formulário e do schema). Se o texto de alguma fase mencionar e-mail, ignorar — esta decisão prevalece.
- Sessão do cliente: cookie de 30 dias vale para VER as próprias reservas e para RESERVAR. Para CANCELAR ou REAGENDAR, exigir um código novo do WhatsApp na hora (ação destrutiva).

### Preço e mensagens
- Preço é informativo no MVP ("valor estimado"), sem pagamento online. O valor fica congelado na reserva no momento da criação; aumento futuro de preço não altera reservas antigas.
- Lembrete cujo horário já passou no momento da criação não é enviado; fica registrado como "não aplicável".
- Ao reagendar, os campos de lembrete são zerados e os lembretes valem para o novo horário. A regra "uma vez só" passa a valer por horário agendado, não por reserva na vida toda.
- Dez templates de mensagem editáveis no painel: código de verificação, reserva confirmada, série confirmada, reserva cancelada, reserva reagendada, lembrete 13h, lembrete 3h e convite para avaliar. Variáveis permitidas: {{nome}}, {{sala}}, {{data}}, {{inicio}}, {{fim}}, {{valor}}, {{codigo}} e, só na série, {{dias}}, {{periodo}} e {{quantidade}}, e só nos lembretes e no convite para avaliar, {{link}} — que nos lembretes é a área "Minhas reservas" e no convite é o Google. O texto de cancelamento não distingue se foi o cliente ou a equipe que cancelou — mas DISTINGUE se houve cobrança: o cancelamento cobrado tem modelo próprio, com {{valor}} e {{pix}} (desde 11/12/2026, na prévia). Hoje são doze modelos.
- Criar uma série recorrente manda UMA mensagem só, resumindo a série (sala, dias da
  semana, horário, período e quantas datas) — não uma por ocorrência. Uma série de dois
  meses mandaria ~17 mensagens seguidas, que parece defeito para o cliente e arrisca o
  limite de rajada do WhatsApp. Os LEMBRETES (13h e 3h) continuam individuais, um por
  ocorrência.

### Bloqueios e recorrências (Fase 9)
- Bloquear várias salas de uma vez (feriado) cria um bloqueio por sala, todos no mesmo
  grupo. Na hora de remover, a equipe escolhe "só desta sala" ou "o feriado inteiro".
- Bloqueio sobre reserva ativa é recusado: o sistema mostra as reservas afetadas e
  exige que cada uma seja cancelada ou remarcada antes. É tudo ou nada — não existe
  bloquear metade do feriado.
- Recorrência é sempre por DIA DA SEMANA, nunca por dia do número do mês. Frequências:
  toda semana, a cada 2 semanas, ou uma vez por mês escolhendo "primeira/segunda/
  terceira/última [dia da semana]". Data de início e de fim são obrigatórias.
- Uma série pode ter VÁRIOS dias da semana ao mesmo tempo (ex.: terça e quarta).
- Ocorrência que esbarra em horário ocupado é pulada, nunca derruba a série. No fim
  sai um relatório do que entrou e do que ficou de fora, com o motivo.
- Cada ocorrência é uma reserva normal ligada à série. Dá para cancelar uma só ou a
  série inteira — o sistema pergunta qual.
- O que a recepção NUNCA contorna, nem avulso nem em série: sobreposição de horário.
  Isso é integridade da agenda, garantida pelo próprio PostgreSQL.

### Rotinas automáticas (Fase 10)
- Lembretes de 13h e 3h, com janela de tolerância de 15 minutos para cada lado. A
  rotina roda de 5 em 5 minutos; a faxina diária, às 4h de São Paulo.
- Idempotência é MARCAR PRIMEIRO, MANDAR DEPOIS: a marcação é um UPDATE condicional
  que só o primeiro consegue aplicar. Se o envio falhar depois disso, o lembrete não
  sai — na dúvida é melhor faltar do que mandar duas vezes.
- Três estados por lembrete: enviado (data preenchida), não aplicável (o horário já
  tinha passado quando a reserva foi criada) e pendente.
- A faxina apaga códigos de verificação e tentativas de login com mais de 24h, e
  sessões de cliente vencidas. NÃO apaga LogMensagem — está em aberto se o texto das
  mensagens será guardado para auditoria.
- node-cron roda no mesmo processo do site, ligado pelo `instrumentation.ts`. Fica
  desligado por padrão; só liga com CRON_ATIVO="true".

### Painel
- Um único nível de acesso (admin). Vários usuários possíveis. O primeiro é criado por um comando de instalação. Sem recuperação de senha por e-mail no MVP: a troca é feita por outro admin.

### Decisões da Fase 11 (configurações no painel)
- Salas podem ser CRIADAS no painel, nunca EXCLUÍDAS. Editar (nome, capacidade,
  preço, duração máxima, ordem) e ligar/desligar valem para todas. Excluir uma sala
  deixaria as reservas antigas sem sentido. Desligar tira a sala do site sem tocar
  nas reservas já marcadas, e a última sala ativa não pode ser desligada.
  O endereço da sala no site (slug) nasce do nome na criação e NUNCA muda depois:
  é ele que está nos QR codes impressos.
- O intervalo entre reservas (hoje ZERO) NÃO é editável no painel: aparece só para
  leitura. O banco lê esse número no momento de gravar cada reserva e o congela na
  linha — mudá-lo deixaria as reservas antigas com a folga velha e as novas com a
  folga nova. Trocar exige migração, recalculando as reservas já marcadas junto.
- Os limites de envio do código de WhatsApp (1/min e 5/h por número, 20/h por IP,
  5 tentativas, bloqueio de 15 min, validade de 10 min) ficam no código e aparecem
  no painel apenas para leitura. São freios contra abuso, não preferência
  comercial: afrouxá-los por engano abriria a porta para alguém torrar a conta de
  WhatsApp do coworking. Ficam visíveis para a equipe entender o que aconteceu
  quando um cliente diz que o código não chega.
- Usuários do painel: listar, criar, trocar a própria senha (exigindo a senha
  atual), redefinir a senha de OUTRO admin (sem a senha antiga — é o caso de quem
  esqueceu a dela) e ligar/desligar acesso. Desligar em vez de excluir, porque
  bloqueios e feriados guardam quem os criou. Quem é desligado perde o acesso na
  hora, mesmo com o cookie ainda no prazo. Ninguém desliga o próprio acesso.

### Intervalo entre reservas: ZERO (mudado em 28/09/2026)
- **Decisão do dono: acabou a folga obrigatória de 30 min entre duas reservas da
  mesma sala.** O parâmetro `intervaloMinutos` passou de 30 para 0. Motivo: a folga
  queimava meia hora vendável antes e depois de cada reserva, e a equipe prefere
  encaixar clientes colados a proteger o tempo de arrumação.
- O que continua PROIBIDO é a sobreposição de verdade, garantida pela exclusion
  constraint `ocupacao_sem_sobreposicao` — dois clientes no mesmo horário na mesma
  sala segue impossível, e a trava é do banco, não da aplicação.
- Com uma reserva das 10:00 às 11:00: o 09:00 fica LIVRE (encosta, não invade), o
  09:30 fica BLOQUEADO (com 1h de mínimo, iria até 10:30 e invadiria) e o 11:00 fica
  LIVRE. A duração mínima continua 60 minutos — não foi tocada.
- A trava `ocupacao_intervalo_entre_reservas` **continua existindo** de propósito. Com
  folga zero ela vira uma cópia da trava de sobreposição restrita a reservas: não
  atrapalha e não custa nada. Se um dia a folga voltar, basta mudar o número em
  `configuracoes` — sem mudança de estrutura.
- A migração `20260928100000_intervalo_entre_reservas_zero` **recalcula as reservas
  já existentes**. Sem isso a mudança valeria só para reserva nova: o período
  esticado é calculado pelo gatilho na hora de gravar e fica congelado na linha, então
  as reservas antigas continuariam carregando a folga de 30 min.

### Preço da Sala de Reunião (regra definitiva — 07/10/2026)
- O preço tem **duas dimensões ao mesmo tempo**: a faixa de horário e o tamanho do
  grupo. As duas valem nas duas faixas.

  | Por hora | 1 a 4 pessoas | 5 a 10 pessoas |
  |---|---|---|
  | até as 18h | R$ 40 | R$ 75 |
  | após as 18h | R$ 75 | R$ 95 |

- **Diária** (8h às 18h, valor fechado): 1 a 5 pessoas R$ 350; 6 a 10 pessoas R$ 450.
- **O CORTE DE PESSOAS É DIFERENTE ENTRE OS DOIS MODOS, de propósito.** Por hora o
  pulo é entre 4 e 5 (`pessoasParaGrupo` = 4); na diária é entre 5 e 6
  (`pessoasParaGrupoDiaria` = 5). São duas colunas separadas e **não podem ser
  unificadas**: com um corte só, a diária de 5 pessoas sairia por R$ 450. Há teste
  cobrindo exatamente essa fronteira.
- Reserva que **cruza as 18h**: cada faixa é cobrada pelo preço dela, já com o tamanho
  do grupo aplicado **dentro** da faixa, e os pedaços são somados. Exemplo confirmado
  pelo dono: 5 pessoas das 17h às 20h = 1h × R$ 75 + 2h × R$ 95 = **R$ 265**.
- Até set/2026 o tamanho do grupo só era consultado **à noite**, e de dia o preço não
  variava. Era um defeito, corrigido na migração
  `20261007100000_preco_de_grupo_tambem_de_dia`.
- **Capacidade: 10 pessoas.** O servidor recusa 11 nas três portas que criam reserva, e
  **a recepção também não contorna** — não é regra comercial, é o tamanho físico da
  sala. O número vem da coluna `capacidade`, que já é editável no painel e é a mesma
  que o site mostra ("até 10 pessoas"): o que a equipe anuncia e o que o sistema barra
  nunca discordam. Sala com capacidade em branco não tem teto.
- **Sala Privativa e Sala Container não mudaram**: continuam sem preço de grupo, sem
  diária e sem teto de pessoas. A faixa noturna de R$ 75 delas segue intacta.
- Os seis preços e os dois cortes são **editáveis em Configurações → Salas**. O preço
  de dia para grupo aparece para toda sala (em branco = o tamanho não muda o preço de
  dia, mesmo padrão do preço de noite para grupo); os dois campos da diária de grupo
  só aparecem quando a sala aceita diária.
- **Validações de coerência ao salvar**, no servidor e também na tela: preço de grupo
  não pode ser menor que o preço base da mesma faixa, nenhum preço negativo, **os dois
  cortes de pessoas precisam ser inteiros de 1 a 10** (são pessoas numa sala, não num
  auditório: um corte acima disso nunca seria alcançado e viraria preço de grupo que
  não pega nunca), e preço de grupo sem o corte correspondente (ou vice-versa) é
  recusado — seria meia regra, que a tela não saberia aplicar.
- **Editar preço NÃO retroage.** O fluxo de salvar sala faz apenas `prisma.sala.update`
  e não encosta na tabela de reservas. O valor fica congelado na reserva no momento da
  criação, então mudar o preço na tela vale só para reserva nova. Há teste que dobra um
  preço e confere que a reserva já gravada continua com o valor antigo **e que a linha
  inteira dela ficou intacta** — se um dia alguém acrescentar um "recalcular reservas"
  ao salvar, é ali que estoura.

### Categoria de profissão e relatórios
- Toda reserva guarda a **área de atuação** do cliente. As cinco iniciais são
  Marketing, Jurídico, Contábil, Área da Saúde e Outros, mas **a lista é editável no
  painel desde 27/10/2026** — ver "Áreas de atuação editáveis no painel". A reserva
  aponta para a área pelo campo `profissao_id`; `categoria` já é de "hora ou diária" e
  as duas coisas não podem se misturar.
- É **obrigatório** nas três portas que criam reserva: site, recepção e série recorrente.
  A série pergunta uma vez e todas as ocorrências nascem com a resposta.
- A coluna aceita nulo **de propósito**: quem cobra a obrigatoriedade é a aplicação. As
  reservas anteriores ao campo nunca foram perguntadas, e preencher um valor agora seria
  inventar informação que o cliente não deu. No relatório elas aparecem como
  "Não informado".
- A profissão **não entra** em preço, disponibilidade nem em nenhuma regra da agenda.
  Serve só ao relatório. No reagendamento ela viaja com a reserva, sem perguntar de novo.
- **Dashboard de relatórios** em `/admin/relatorios`: total do período com variação,
  evolução no tempo, dias da semana (barras horizontais), salas, horários, situação das
  reservas e área de atuação.
- O dashboard é **só leitura**: não existe rota de escrita nele, e nada ali altera reserva,
  sala ou configuração.
- **Sem faturamento, receita ou valor no relatório GERAL e na BUSCA de clientes** —
  decisão do dono. A garantia não é esconder na tela: a consulta traz uma lista fechada
  de campos e `valor` não está nela. Há teste procurando o valor dentro da resposta.
  *(Até 07/10/2026 isto valia para o dashboard inteiro; ver a exceção autorizada em
  "Faturamento no relatório individual".)*
- Uma reserva entra no período quando **o horário dela** cai ali, em qualquer situação
  (confirmada, cancelada, concluída ou remarcada). O gráfico por situação mostra a divisão.
- O período de comparação tem sempre o **mesmo número de dias** do atual, colado antes.
  Sem isso, fevereiro "cairia" só por ter menos dias que janeiro.
- Todo agrupamento (dia, dia da semana, hora) é feito no **relógio de São Paulo**, e não no
  banco. Agrupando em UTC, uma reserva de segunda às 21h apareceria como terça no
  relatório e discordaria da agenda.
- Os gráficos são feitos em **SVG e CSS, sem biblioteca**: a stack do CLAUDE.md não tem
  nenhuma, e as formas são simples o bastante. Todo gráfico escreve o número por extenso
  ao lado — nenhuma informação depende só do desenho.

### Métricas por cliente no dashboard (28/09/2026)
- **Horas por cliente**: ranking de quanto tempo cada cliente usou no período, do
  maior para o menor. Conta **CONFIRMADA, REAGENDADA e CONCLUIDA**; **cancelada não
  conta** — hora desmarcada não é hora usada, e somá-la faria o ranking premiar quem
  mais desmarca.
- O agrupamento é pelo **telefone**, nunca pelo nome: o telefone é o identificador
  único e validado, enquanto a mesma pessoa escreve o nome diferente a cada reserva
  ("Maria", "Maria Silva", "maria"). Na tela aparece o nome da **primeira**
  reserva do número no período (mudado em 29/10/2026 — era o da mais recente;
  ver "O telefone compartilhado e as 28 horas do Rafael").
- **Busca de cliente**: o telefone manda (normalizado, aceita qualquer formatação) e
  devolve um cliente só; o nome é busca auxiliar, sem diferenciar maiúscula nem
  acento, e devolve a lista para a equipe escolher. Procura apenas entre quem tem
  reserva **no período** — o campo filtra o relatório, não vasculha a base inteira.
- **O NOME SÓ SERVE PARA ACHAR O TELEFONE.** Daí em diante vale o telefone, e a soma é
  sobre **todas** as reservas dele. Ver "A busca somava só as reservas com o nome
  procurado".
- Quem só tem reserva **cancelada** no período ainda aparece na busca, com zero horas:
  sem isso a equipe não conseguiria achar essa pessoa.
- Com um cliente aberto, o relatório **geral some da tela**. Os dois juntos são dois
  conjuntos de números parecidos — um do coworking inteiro e outro de uma pessoa — e a
  equipe leria um achando que é o outro.
- **Uma reserva conta no dia em que COMEÇA, sem fatiar.** Uma reserva das 21h às 22h de
  segunda é, em UTC, meia-noite de terça: somar no fuso do banco jogaria as horas para
  o dia (e o mês) seguinte, e o relatório discordaria da agenda. Dividir horas entre
  dois dias criaria um número que não bate com nada. Há teste na virada do dia e na
  virada do mês.
- **O telefone aparece inteiro** nesta tela (`telefoneVisivel`), diferente do resto do
  sistema, que mascara. É a equipe olhando os próprios clientes, atrás de login — e sem
  o telefone ela não distingue dois clientes de mesmo nome.
- A **profissão fica na reserva**, não no cliente: quem marcou "Marketing" uma vez e
  "Outros" noutra não tem resposta única. Mostramos a **mais usada** e avisamos que há
  divergência, em vez de escolher em silêncio.
- Continua valendo **só leitura**. Sobre dinheiro, ver a seção seguinte: o relatório
  individual passou a mostrar faturamento em 07/10/2026; o geral e a busca continuam
  sem valor nenhum.

### Limite de reservas por telefone (desligado em 16/10/2026)
- **Decisão do dono: o teto de 3 reservas saiu do caminho do cliente.** O número virou
  o parâmetro `maximoReservasAtivas`, **editável em Configurações → Parâmetros**, e
  nasce em **zero**.
- **ZERO significa SEM LIMITE**, mesma convenção de `intervaloMinutos`. A regra não foi
  apagada do sistema: ficou desligada, e a equipe religa sozinha pelo painel se a
  agenda apertar — sem alteração no código nem migração nova.
- **Nunca foi um teto por MÊS**, e era isso que confundia. Conta reservas com **início
  no futuro**, em qualquer data: três reservas em três meses diferentes já batiam no
  limite, enquanto dez reservas já usadas no mesmo mês não contavam nada. Cancelar uma
  libera a vaga na hora.
- Motivo de desligar: o cliente que marcava com antecedência batia no teto rápido e a
  saída era ligar para a recepção, **que nunca teve limite**. Na prática virou atrito
  para o cliente bom e trabalho a mais para a equipe, enquanto quem quisesse abusar
  precisava só de um telefonema.
- **A antecedência máxima de 60 dias continua limitando** o quanto alguém segura a
  agenda à frente, e as travas de sobreposição seguem intactas. O freio que importa
  não é este.
- A mensagem de recusa usa **o número que está valendo**, lido da configuração, e não
  um "3" escrito no código. Há teste com o limite em 1 conferindo isso.
- A recepção continua **sem limite nenhum**, ligado ou desligado. Há teste que liga o
  limite de propósito e prova que a recepção passa por cima.

### Faturamento no relatório individual (liberado em 07/10/2026)
- **MUDANÇA AUTORIZADA PELO DONO, reabrindo de propósito a decisão anterior.** Até
  07/10/2026 valia "sem faturamento em lugar nenhum" no dashboard. O dono mudou de
  ideia e liberou o faturamento **somente no relatório de um cliente específico**.
  Isto está registrado como mudança de regra, e não como exceção aberta por engano.
- **O relatório GERAL do coworking e a BUSCA de clientes continuam sem dinheiro
  nenhum.** A fronteira é essa, e é o que os testes vigiam.
- O número é a **soma do valor JÁ GRAVADO** em cada reserva não cancelada do cliente
  no período. **Nunca um recálculo.** O preço fica congelado na reserva no momento da
  criação; recalcular no relatório criaria uma segunda fonte de verdade — a tela
  mostraria um número e a reserva guardaria outro assim que um preço mudasse no painel.
  Há teste que muda o preço da sala e confere que o faturamento **não se mexe**.
- **Cancelada não entra**, igual às horas. REAGENDADA e CONCLUIDA entram.
- Guardado e somado **em centavos**: somar reais em ponto flutuante acumula diferença
  de um centavo ao longo de muitas reservas. Há teste com três reservas de R$ 33,33
  que precisam dar R$ 99,99.
- **Só o total sai na resposta**, nunca o preço de cada reserva. O dono liberou a
  métrica, e não o preço reserva a reserva — a lista de reservas do cliente continua
  sem valor.
- A consulta que traz dinheiro é **separada** (`reservasDoClienteNoPeriodo`), e não a
  lista fechada compartilhada. Deixar o `valor` entrar na consulta geral faria o dado
  circular também no relatório do coworking e na busca, e bastaria alguém mudar uma
  linha de montagem para ele vazar sem ninguém reparar.
- Na tela, uma legenda curta avisa que é **o valor das reservas, não pagamento
  confirmado** — o sistema não processa pagamento.
- Não houve necessidade de estimar nada: a coluna `valor` é **obrigatória no banco**,
  e as 55 reservas de produção têm valor gravado. Não existe reserva sem valor.
- **Os quatro testes que proibiam dinheiro não foram apagados** — viraram a vigia da
  fronteira nova: geral sem dinheiro, busca sem dinheiro, individual com o total e
  sem o preço linha a linha.

### Ajuste de término: o cliente ficou mais tempo (23/10/2026)
- **Cenário real:** a pessoa marcou das 10h às 11h e saiu 11h30, porque não havia
  reserva depois. Pagou o tempo a mais no balcão, mas a agenda e o relatório seguiam
  dizendo 11h. A equipe não tinha como registrar.
- **É uma ação PRÓPRIA (`esticarTerminoComoAdmin`), e não o "Remarcar".** O remarcar
  não serve por três motivos: (1) **recusa reserva encerrada**, e a reserva de quem
  ficou mais tempo já está CONCLUIDA; (2) marcaria **REAGENDADA**, o que seria mentira
  — ninguém remarcou nada; (3) **zera lembrete e avaliação** e manda o WhatsApp de
  remarcação. Aqui o status fica como está e nada disso é tocado.
- **SÓ ESTICA** (decisão do dono). Encurtar reduziria faturamento já registrado com um
  clique. Para reduzir, usa-se o "Remarcar".
- **O VALOR: o congelado é MANTIDO e o tempo extra é somado pelo preço de hoje.** Assim
  a quebra fica honesta — "R$ 40,00 + R$ 20,00 de 30 min = R$ 60,00". Recalculando tudo
  não daria para dizer quanto custou o extra se o preço da sala tivesse mudado. O
  histórico guarda `extra: { minutos, valor }`, porque sem isso ninguém explicaria a
  diferença numa reserva de três meses atrás.
- **A ARMADILHA que exigiu conferência própria:** a trava de sobreposição do banco só
  enxerga reserva ATIVA — o gatilho tira a linha de `ocupacao_salas` assim que a
  reserva vira CONCLUIDA. Como a reserva ajustada quase sempre já terminou, e a
  seguinte também pode ter terminado, **nem o banco nem o motor barrariam** o término
  novo de engolir a reserva de outro cliente. Por isso a checagem é feita na mão,
  olhando todas as reservas da sala menos as canceladas, mais os bloqueios. Há teste
  com as duas reservas CONCLUIDAS.
- **Diária não aceita ajuste:** tem preço fechado do dia inteiro, e cobrar hora extra
  em cima seria inventar regra que ninguém combinou. A recusa explica isso.
- O tempo extra precisa ser **múltiplo de 30 min**, como o resto da agenda.
- **O cliente é avisado** (decisão do dono): décimo modelo, `reserva_estendida`, com o
  horário novo, quanto tempo foi acrescentado (`{{extra}}`) e o valor já atualizado.
- Na tela, a recepção escolhe **quanto tempo a mais** (30 min, 1h, 90 min, 2h), e não o
  horário final: a equipe pensa em "ficou meia hora a mais", e pedir o horário obrigaria
  a fazer a conta de cabeça com o cliente na frente. O botão "Ficou mais tempo" aparece
  tanto na reserva ativa quanto na **concluída** — onde antes não havia ação nenhuma.
- **O relatório se ajusta sozinho:** ele lê `fim` e `valor` da reserva, e os dois mudam.

### Janela de silêncio: nada de mensagem de madrugada (26/10/2026)
- **O problema, medido em produção antes de escrever a correção:**

  | Lembrete | Enviados | Fora de hora |
  |---|---|---|
  | 13h antes | 53 | **38 (72%)** |
  | 3h antes | 48 | **17 (35%)** |

  As horas: **10 mensagens às 4h da manhã**, 9 às 5h, 5 à 1h, 5 às 2h, 5 às 3h.
- **A conta explica sozinha:** o lembrete de 13h de uma reserva das 15h cai às **2h da
  manhã**. Qualquer reserva de tarde caía de madrugada. O de 3h de uma reserva das 8h
  cai às 5h.
- **Dois parâmetros editáveis** em Configurações → Parâmetros: `mensagensHoraInicial`
  (8) e `mensagensHoraFinal` (21). Salvar com o final menor ou igual ao inicial é
  recusado — sem nenhuma hora permitida, ninguém receberia lembrete e não apareceria
  erro em lugar nenhum.
- **LEMBRETE ANTECIPA, AVALIAÇÃO ADIA.** São direções opostas, de propósito:
  - o lembrete cujo horário cai na janela recua para as **20:59 da véspera**. Adiar o
    lembrete de 3h de uma reserva das 8h para as 8h entregaria o aviso no instante em
    que a reserva começa — aviso que chega depois não é aviso;
  - o convite de avaliação **espera a janela abrir** (8h do dia seguinte). Não dá para
    convidar alguém a avaliar a sala antes de ter usado.
- **Não vale para a confirmação da reserva nem para o código do WhatsApp:** a pessoa
  acabou de mexer no site e está esperando a resposta. Travar essas seria pior.
- A busca das rotinas passou a olhar **mais longe** (24h além da janela do lembrete),
  porque um lembrete antecipado sai quando a reserva ainda está a quase um dia de
  distância. O volume é pequeno e os índices já existiam.
- A tolerância de 15 min continua valendo, agora em volta do **horário ajustado**. Fora
  dela, a reserva é marcada "não aplicável" — reserva lançada tarde demais, ou sistema
  fora do ar na hora certa.

### Nome travado ao telefone (23/10/2026)
- **O problema, medido no banco:** 25 telefones geraram **44 nomes diferentes**. Treze
  pessoas usaram mais de um nome. O pior caso é uma cliente que apareceu como
  "Prestare", "Prestare Karen", "Prestare - Karen" e "Prestare - Cliente Dani".
- **Os números do relatório NUNCA estiveram errados:** ele sempre agrupou pelo
  **telefone** e mostra um nome daquele número. O que a bagunça suja é a **busca** e a
  leitura da equipe — e a sensação de que o sistema perdeu o cliente.
- **No site:** quando o telefone já reservou antes, o campo do nome vem **preenchido e
  travado**, com "Trocar o nome" do lado. Não é para impedir a pessoa de se corrigir —
  é para ela não reescrever o nome por reflexo a cada reserva.
- **Na recepção:** digitar um telefone conhecido **preenche o nome sozinho**, mas aqui
  fica só como sugestão editável: metade das reservas da Prestare saiu do balcão, e às
  vezes quem liga é outra pessoa da mesma empresa. O campo nunca apaga o que a equipe
  já digitou.
- O nome conhecido **não precisa de cadastro**: é o `nomeCliente` da reserva mais
  recente daquele telefone, que é o mesmo que o relatório já usava.
- A sessão pública (`/api/publico/sessao`) passou a devolver `nomeConhecido`. Não é
  dado novo exposto: é o próprio nome de quem está com o cookie na mão, e a resposta
  sai do cookie, nunca de um parâmetro. O telefone continua mascarado.
- **Isto não conserta o passado.** Os 44 nomes continuam lá. Com o cadastro de empresas
  (próximo passo), a limpeza provavelmente deixa de ser necessária.

### Confirmação agrupada (16/10/2026)
- **Problema real:** o site reserva UMA de cada vez, então quem quer três passa pelo
  fluxo três vezes. A cliente recebia três mensagens, cada uma com um valor, e **nunca
  via o total**. Conferido nos registros: nenhuma mensagem tinha se perdido — as três
  saíram, e era esse justamente o incômodo.
- **A confirmação deixou de sair na hora.** A reserva nasce com `confirmacaoEnviadaEm`
  nulo, e a rotina `confirmacoesAgrupadas` manda depois, agrupando por telefone.
- **Janela de 3 minutos, DESLIZANTE:** conta a partir da ÚLTIMA reserva daquele
  telefone. Quem marca às 10:00, 10:02 e 10:04 recebe uma mensagem às 10:07 com as
  três. É o deslizamento que mantém a leva inteira.
- A rotina roda **de minuto em minuto**, e não no tick de 5. Pendurada nos 5, a espera
  viraria de 3 a 8 minutos em vez de 3. A consulta é leve e tem índice próprio.
- **Uma reserva usa o texto de sempre** (`reserva_confirmada`); **duas ou mais** usam o
  nono modelo, `reservas_confirmadas`, com `{{quantidade}}`, `{{lista}}` (uma linha por
  reserva) e `{{valor}}` **somado**. A soma é em centavos — somar reais em ponto
  flutuante acumula diferença.
- **O cliente não fica sem resposta:** a TELA confirma na hora, com sala, dia, horário e
  valor. O WhatsApp é o comprovante que fica guardado.
- **SÓ O SITE.** A recepção continua confirmando na hora, uma por reserva: ali o cliente
  costuma estar no balcão e a equipe confirma na frente dele.
- **O QUE NÃO MUDOU, e precisa continuar assim** (ponto que o dono fez questão):
  - **lembretes de 13h e 3h seguem individuais**, um por reserva, no dia de cada uma.
    Três reservas em dias diferentes = três lembretes, cada um no seu dia. Há teste.
  - **cancelamento segue individual**: cancelar a reserva do dia 20 não cancela as
    outras e a mensagem não pode dizer que cancelou tudo. O cliente leria isso como
    defeito do sistema.
- Idempotência igual à dos lembretes: **marcar primeiro, mandar depois**, com UPDATE
  condicional que só o primeiro consegue aplicar.
- A migração **preenche `confirmacao_enviada_em` em todas as reservas que já existem**.
  Sem isso, na primeira passada a rotina mandaria confirmação das 90 reservas antigas.
- O texto do modelo entra **pela migração**, e não pelo seed: o deploy roda
  `migrate deploy` e **não** roda o seed. Um modelo só no seed nunca chegaria em
  produção, e a rotina ficaria sem texto para enviar.

### Mensagem de avaliação (1 hora após o término)
- Oitavo template, `avaliacao_pos_uso`: agradecimento pelo uso + convite para avaliar
  no Google. Variáveis: {{nome}}, {{sala}}, {{data}} e {{link}}.
- Nesta mensagem o {{link}} é o do **Google Meu Negócio**, e não o da área "Minhas
  reservas" como nos lembretes. Cada mensagem tem a sua lista de variáveis, então o
  mesmo nome pode valer coisas diferentes sem confundir o sistema.
- O link mora em **Configurações → Mensagens**, num campo próprio — não escrito dentro
  do texto. Assim a equipe cola uma vez e não precisa repetir se reescrever a mensagem.
- **Sem o link cadastrado, a rotina não envia e não marca nada.** Pedir avaliação sem
  dizer onde avaliar só gasta a paciência do cliente. No dia em que o link for
  preenchido, as reservas antigas já estarão fora da janela e viram "não aplicável" —
  ninguém leva uma enxurrada de convites atrasados.
- Roda no mesmo agendador dos lembretes, de 5 em 5 minutos, com a mesma janela de
  tolerância de 15 minutos e a mesma idempotência: **marcar primeiro, mandar depois**.
- **UMA VEZ POR CLIENTE, e não por reserva (23/10/2026).** Até aqui saía a cada
  reserva, e quem usa o coworking toda semana juntou **14 convites** para avaliar no
  Google — conferido no banco. Convite demais vira incômodo e o cliente para de ler as
  mensagens do coworking. O freio é o LOG de envio por telefone, não um campo da
  reserva: a segunda reserva é marcada como "não aplicável" e nunca manda.
- **Só conta envio que DEU CERTO.** Se a mensagem falhou, a pessoa nunca a recebeu, e
  queimar a próxima chance dela por causa de uma falha nossa seria perder o convite
  sem ninguém perceber.
- Vale para **qualquer status menos CANCELADA** — e isso inclui CONCLUIDA, de propósito.
  Uma hora depois do término a reserva **já é** CONCLUIDA, porque a rotina de marcar
  concluídas roda na mesma passada. Filtrar por CONFIRMADA/REAGENDADA aqui faria a
  consulta nunca achar nada, e ninguém receberia a mensagem — sem erro nenhum aparecer.
- Ao reagendar, o campo é zerado junto com os lembretes: a avaliação passa a valer para
  o novo término.

### Fotos das salas (carrossel)
- Cada sala aceita até **5 fotos**, enviadas em Configurações → Salas e mostradas ao
  cliente num carrossel, no cartão da sala, antes de reservar.
- Os arquivos ficam no **Cloudinary**; o banco guarda só a referência (`public_id`,
  endereço e ordem). O `public_id` é o que permite apagar o arquivo de lá depois.
- **O upload passa pelo servidor.** O API Secret nunca vai ao navegador: a tela manda o
  arquivo para a nossa rota, e a rota assina o pedido. Quem tem esse segredo apaga tudo.
- Credenciais em variáveis de ambiente (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
  `CLOUDINARY_API_SECRET`). **Vazias é um estado normal, não um erro:** o painel avisa
  que o envio está indisponível, as fotos que já existem continuam aparecendo, e todo o
  resto do sistema funciona.
- Sem biblioteca do Cloudinary nem de carrossel: a API deles é um POST assinado, feito
  com `fetch` e a criptografia do próprio Node; o carrossel é rolagem com encaixe
  (`scroll-snap`), que o celular e o tablet já fazem nativamente.
- O redimensionamento é pedido ao próprio Cloudinary pelo endereço
  (`f_auto,q_auto,w_800`) — o celular baixa uma imagem de celular.
- Validação no **servidor**: só JPG, PNG ou WEBP, até 5 MB por arquivo, no máximo 5 por
  sala. A tela também confere, mas só para avisar cedo.
- Remover a foto no painel **apaga também no Cloudinary**. Se o Cloudinary recusar, a
  foto sai do site mesmo assim e a tela avisa que o arquivo pode ter ficado lá: uma
  instabilidade não pode deixar no ar uma foto que a equipe quer fora.
- **Sala sem foto não mostra carrossel nem espaço vazio** — o cartão fica como sempre foi.
- A reordenação no painel é por botões de mover, e não arrastando: arrastar é ruim no
  tablet, que é onde a recepção mexe, e não funciona pelo teclado.

### Áreas de atuação editáveis no painel (27/10/2026)
- **A lista deixou de ser um tipo fixo do banco e virou TABELA** (`profissoes`), por
  pedido do dono: a equipe acrescenta e tira áreas em **Configurações → Áreas de
  atuação**, sem programador. Um enum do PostgreSQL não serve para isso — ele aceita
  acrescentar valor, mas nunca remover, e nem isso pode ser feito na mesma transação
  que o usa.
- A migração `20261027300000_profissoes_editaveis` **cria as cinco de hoje e religa
  cada reserva existente** pelo nome interno. Ela confere no fim que nenhuma reserva
  que tinha profissão ficou sem; se sobrar alguma, a migração inteira é desfeita. As
  cinco entram **pela migração, não pelo seed** — o deploy roda `migrate deploy` e não
  roda o seed, e uma lista só no seed deixaria o formulário de reserva sem opção
  nenhuma em produção.
- **O nome interno (`slug`) nunca muda.** Renomear mexe só em `nome`. É o slug que
  amarra a área ao que já está gravado; mudando, um relatório antigo deixaria de bater
  com a lista.
- **Três ações, três significados diferentes:**
  - **renomear** troca o rótulo em todo lugar, **inclusive nas reservas antigas** — elas
    apontam para a área e não guardam o texto, então área que mudou de nome não vira
    duas no relatório. A linha da reserva fica intacta (há teste comparando antes e
    depois);
  - **desligar** tira a área das telas de reserva (site, recepção e série). O histórico
    fica: as reservas antigas continuam de pé e a área segue no relatório;
  - **bloquear** deixa a área **na lista, visível**, e recusa a reserva.
- **Excluir não existe**, mesma regra das salas e das empresas. A chave estrangeira é
  `ON DELETE RESTRICT`.
- **A ÚLTIMA área que pode reservar não se desliga nem se bloqueia.** Sem nenhuma área
  escolhível, o formulário não fecha e **ninguém consegue reservar** — nem no site, nem
  no balcão. O erro apareceria como "escolha a área" numa lista vazia, e ninguém ligaria
  uma coisa à outra. Há teste para desligar e para bloquear.
- A **ordem** é definida no painel por botões de mover (não arrastando: a recepção mexe
  no tablet, e arrastar não funciona pelo teclado). Essa ordem é a que o cliente vê **e
  a do gráfico no relatório** — por ordem, e não por quantidade, para as barras ficarem
  no mesmo lugar quando a equipe troca de período. A reordenação regrava a ordem de
  todas em bloco, para nunca haver dois números iguais.

### O bloqueio do Jurídico (virou botão em 27/10/2026)
- **A área jurídica não pode reservar.** Motivo: o coworking tem contrato de
  exclusividade com uma empresa de advocacia, então não aceita reservas de outros
  advogados. **O Jurídico já nasce bloqueado pela migração**, do jeito que estava em
  produção.
- **MUDANÇA DE DECISÃO:** até 27/10/2026 o bloqueio era a constante
  `PROFISSOES_BLOQUEADAS` no código, e a decisão registrada era de que ficaria lá. O
  dono mudou: *"vira botão no painel mas no caso do jurídico, já deixa configurado pra
  não poder reservar"*. O motivo é prático — ele quer destravar sozinho no dia em que o
  contrato acabar, sem publicar versão nova.
- **O AVISO ficou na própria área** (coluna `aviso_bloqueio`), editável, e não escrito
  no código. O texto de hoje fala em "área jurídica"; se a equipe bloquear outra área
  amanhã com a mesma frase, a mensagem mentiria. Sem texto próprio, vale o genérico de
  `AVISO_BLOQUEIO_GENERICO`.
- **A área bloqueada CONTINUA aparecendo na lista**, de propósito. Escondida, o advogado
  não acharia a opção dele, escolheria "Outros" e a reserva passaria. Aparecendo, a
  recusa explica o motivo e ele fala com a recepção.
- Vale para o **cliente no site** e para a **recepção no painel**. A recepção fura regra
  comercial (antecedência, duração, expediente), mas esta não é regra comercial: é
  compromisso com outra empresa.
- A recusa é do **servidor** (`recusaDaProfissao`), nas três portas que criam reserva. A
  tela também bloqueia, mas só para a pessoa não preencher o resto à toa — esconder o
  botão não para quem manda o pedido direto. Há teste nas três portas.
- **Reservas de Jurídico que já existem não são afetadas:** continuam de pé, e a equipe
  continua podendo remarcar e cancelar. A regra vale só para reserva nova.
- Há teste que **desbloqueia e confirma que a reserva passa na hora** — é o dia em que o
  contrato acabar.

### Reserva lançada depois de acontecer, excluir e mudar status (13/11/2026)
- **O caso real:** o cliente esquece de marcar, a recepcionista anota no papel e lança
  no sistema no dia seguinte. *"Eu posso, exatamente agora, adicionar uma reserva para
  ontem."*
- **Isso JÁ funcionava, e foi conferido por simulação** com o motor de verdade: a
  recepção lança para ontem (aceito), a reserva nasce **CONFIRMADA**, e a rotina
  `marcarConcluidas` a vira **CONCLUIDA**. Duas ressalvas que o dono precisava saber:
  a rotina roda **de 5 em 5 minutos** (olhar na hora parece defeito) e **não roda com
  `CRON_ATIVO="false"`** — ou seja, na prévia isso nunca acontece sozinho.

#### O status virou três AÇÕES, nunca uma lista solta
Uma caixinha "escolha o status" deixaria fazer três coisas erradas sem reclamar:
marcar como concluída uma reserva de amanhã (o sistema passaria a dizer que algo que
não aconteceu, aconteceu), escrever REAGENDADA sem remarcação nenhuma (histórico
mentira) e descancelar por cima de uma sala que outro cliente já pegou.

| Ação | Só aparece quando | Por quê |
|---|---|---|
| **Marcar como concluída** | o término já passou | não espera a rotina; é o único caminho com o cron desligado |
| **Reabrir** | concluída e ainda **não** terminou | depois do término a rotina marcaria de novo em minutos, e o botão pareceria quebrado |
| **Desfazer cancelamento** | está cancelada | ver abaixo |

- **Descancelar é o mais perigoso:** ao cancelar, o banco **libera o horário**. A
  conferência é feita na mão, olhando todas as reservas da sala menos as canceladas,
  mais os bloqueios — **a trava do banco só enxerga reserva ATIVA** e não barraria
  sozinha quando a concorrente também já estivesse concluída. Mesma armadilha do
  "Ficou mais tempo". Há teste que prova a recusa e que a reserva **continua
  cancelada** depois dela.
- Volta como **CONFIRMADA**, nunca como REAGENDADA: esse status significa "alguém
  remarcou isto", e desfazer um cancelamento não remarcou nada. E **`canceladoEm` é
  limpo** — deixá-lo preenchido faria a reserva dizer que está ativa *e* que foi
  cancelada em tal dia.
- **Quem decide se já terminou é o SERVIDOR** (`jaTerminou` na resposta). Refazer essa
  conta no navegador poria a regra de fuso em dois lugares, e o navegador do operador
  pode estar em outro fuso.

#### Excluir reserva: autorizado, com evidência obrigatória
- **Pedido e justificativa do dono:** *"pode até ser essa questão de excluir, só que a
  gente inclui um histórico de ações dentro do sistema... mesmo que exclua, a gente
  pelo menos tem esse dado. Aí sim, é uma evidência."*
- **Para que serve:** lançamento errado — sala trocada, dia trocado, duplicado.
  **Cancelar não resolve esse caso**, e o dono está certo: a reserva cancelada
  **continua contando como reserva no relatório**, então um engano cancelado infla o
  número e deixa no histórico do cliente um cancelamento que nunca existiu.
- **Tabela `acoes_registradas`**, com `RESERVA_EXCLUIDA` e `RESERVA_STATUS_ALTERADO`.
- **O resumo é CONGELADO** no momento da ação. A reserva excluída não existe mais para
  ser consultada e o cliente dela pode ter sido desligado depois: montar a frase na
  hora de LER deixaria o histórico em branco justamente no caso que mais importa. Junto
  vai o retrato completo em JSON — cliente, telefone, sala, dia, horário, valor, status
  e origem.
- **O nome de quem fez vai GRAVADO na linha**, além da chave estrangeira: o usuário
  pode ser desligado, e a evidência não pode virar "alguém fez isso". A chave é
  `ON DELETE SET NULL`.
- **Motivo obrigatório na exclusão**, com trava no banco (`acao_exclusao_exige_motivo`).
  Mudança de status não exige: o antes-e-depois já está nos dados, e pedir texto a cada
  clique faria a equipe escrever "a" para passar da tela.
- **Registro e exclusão na MESMA transação.** Gravando por fora, uma falha no meio
  deixaria a reserva apagada sem registro nenhum — exatamente o que isto existe para
  impedir.
- **O horário fica livre sozinho:** o gatilho do banco já trata DELETE e tira a linha
  de `ocupacao_salas`. Os registros de mensagem ficam, com a referência nula — a
  mensagem foi enviada de verdade, e isso não deixa de ser verdade. Há teste que exclui
  e cria outra reserva no mesmo horário.
- **O HISTÓRICO NUNCA SE APAGA.** Não existe rota que o remova (a de leitura só tem
  GET), a faxina diária não o toca, e a tela é só leitura. Um registro de evidência que
  pode ser mexido não é evidência.
- Visível em **Configurações → Histórico de ações**, por último na lista: não é uma
  configuração, é a prova do que foi feito.
- Mudança de status é registrada nos **dois** lugares: no `historicoAlteracoes` da
  reserva (para quem abre aquela reserva) e no histórico geral (para quem procura "o
  que mexeram na agenda" sem abrir uma por uma).
- 15 testes. **Foi para o `main`, e não para a prévia** — decisão do dono: *"é para
  atualizar isso de fato no sistema oficial que está rodando hoje."*
### Versão 2.0 construída numa PRÉVIA (11/11/2026)
- **Decisão do dono:** o financeiro e o empório nascem numa **cópia do sistema**, que
  ele olha e aprova antes de qualquer coisa ir para o original. *"A gente posta no
  original quando ele aprovar."*
- **Branch `previa`** no mesmo repositório, e um segundo app no EasyPanel apontando
  para ela. Aprovado, a branch entra na `main` e vai pelo deploy de sempre.
- **O PERIGO é a prévia ser IDÊNTICA.** Com as duas abas abertas, alguém lança a
  reserva de um cliente na prévia, ela nunca chega na agenda de verdade, e o cliente
  aparece no dia sem sala. Três avisos impedem isso, todos ligados por `AMBIENTE="previa"`:
  faixa preta em toda página (pública e do painel), **"PRÉVIA ·"** na frente do título
  da aba — a barra de abas é onde a faixa não aparece — e o site inteiro fora do Google.
- **Esquecer a variável NÃO DÁ ERRO:** a prévia sobe funcionando, só que
  indistinguível do sistema real. Por isso há teste para os três avisos, e para o valor
  errado cair no lado seguro (qualquer coisa que não seja "previa" é produção).
- **Cinco travas, cada uma por um motivo diferente** (ver `docs/previa.md`):
  - **banco próprio**, cópia de produção, em serviço separado — nenhum caminho leva a
    prévia a escrever na agenda real;
  - **`CRON_ATIVO="false"`**: os telefones na cópia são os **reais**, e as rotinas
    mandariam lembrete e convite de avaliação para os clientes de verdade;
  - **`EVOLUTION_*` vazias**: segunda camada da mesma proteção, pelo modo simulado;
  - **`CLOUDINARY_*` vazias** — a que quase passou batido: com a mesma credencial,
    apagar uma foto na prévia **apagaria o arquivo de verdade** e ela sumiria do site
    real. Vazias, as fotos existentes continuam aparecendo;
  - **`ADMIN_SESSAO_SEGREDO` diferente**: o login de um não vale no outro.
- **A cópia dos dados é de produção**, e não inventada (decisão do dono): o dono
  reconhece os próprios clientes e a demonstração convence. Fica atrás de login.

### Fase 15 — o catálogo de verdade, categorias e etiquetas (14/11/2026)
- **O catálogo veio das FICHAS FÍSICAS e das plaquinhas**, conferido um a um: a lista da
  geladeira bateu com a tabela de preços colada na porta (**10 de 10**) e a do chocolate
  com as etiquetas do expositor (**8 de 8**). Entra **pela migração, não pelo seed** — o
  deploy roda `migrate deploy`, e catálogo só no seed deixaria a tela de lançamento
  nascer vazia em produção.
- **Duas categorias FIXAS** (`COMIDA` / `BEBIDA`), que são as duas fichas que a equipe já
  usa — "CHOCOLATE" e "GELADEIRA". A coluna **não tem padrão**: um silencioso poria
  bebida na ficha da comida.
- **As etiquetas são TABELA, com cor** (`tags_produto`), editáveis sem programador, mesma
  decisão das áreas de atuação. Nove de saída: Chocolate, Biscoito, Proteína, Água,
  Refrigerante, Suco, Energético, Cerveja, Café. A cor tem trava de formato no banco —
  cor torta não dá erro, a etiqueta só **some da tela** e ninguém liga uma coisa à outra.
- **VÁRIAS etiquetas por produto**, de propósito: o Chocobiscuit é chocolate *e*
  biscoito. Obrigar a escolher uma faria a equipe perder um dos dois jeitos de achar.

#### A MÁQUINA DE CAFÉ NÃO TEM ESTOQUE — TEM CONTADOR
- Descoberto na ficha: o Expresso vai **10939 → 10949 → 10958 → 10972 → 10975** nos dias
  3 a 7. **Não é quanto tem, é quanto a máquina já fez na vida.** O vendido no dia é a
  *diferença* entre duas leituras.
- Os **12 botões entram como produto mesmo sendo GRÁTIS** (preço zero). Palavra do dono:
  *"os outros que não aparece preço é porque realmente não é cobrado à parte, pode
  consumir à vontade"*. Eles existem porque a máquina conta, e o coworking precisa do
  consumo para repor leite, pó e copo.
- **Em aberto:** a máquina tem duas plaquinhas de **R$ 10** (Mokaccino e Achocolatado) e
  esses nomes **não batem** com os 12 da ficha. A equipe acerta o preço no painel — é
  campo editável, não precisa de migração.

#### A CONTAGEM DIÁRIA vai substituir a reposição item a item (aprovado, NÃO construído)
- **A rotina real da equipe é CONTAR a prateleira**, não lançar cada venda. As fichas
  mostram isso: um número por produto por dia, com as reposições anotadas na mão
  ("3+1=4"), mais as linhas TOTAL e FALTOU.
- **A contagem é AUTOCORRETIVA**, e é por isso que ela ganha: o que foi esquecido aparece
  sozinho na conta do dia seguinte, porque a prateleira não mente. A reposição item a
  item é exata **só se ninguém esquecer** — e quando alguém esquece, o sistema nunca
  descobre.
- **As duas fichas respondem perguntas diferentes, e as duas ficam:** a do cliente (nome,
  sala, produto) diz **quem deve**; a contagem diz **o que saiu**. **A diferença entre as
  duas é a coluna "FALTOU"** — o que sumiu sem ninguém pagar. Hoje ninguém calcula isso.
- **A reposição continua sendo registrada**: sem ela a conta da contagem não fecha (não
  dá para distinguir "vendeu 2" de "chegou 1 e vendeu 3").

#### A CONTAGEM DIÁRIA, construída em 14/11/2026
- **A contagem RECONCILIA os movimentos, não os substitui.** Gravar uma contagem gera um
  movimento de **AJUSTE** com a diferença, e o estoque continua sendo a soma dos
  movimentos. Isto é o ponto: duas fontes de verdade para o mesmo número são o começo de
  dois números que discordam na mesma tela — a doença que este projeto já teve três vezes.
- **O "esperado" fica CONGELADO em cada linha da ficha.** Recalculado depois daria sempre
  zero, porque o ajuste já aconteceu — e o relatório do que faltou ficaria vazio
  justamente no caso que importa. Mesma lógica do valor congelado na reserva.
- **Diferença zero não gera movimento:** um movimento que não move nada só suja o extrato.
- **Contar duas vezes no mesmo dia NÃO conta em dobro**, e isso sai de graça do desenho:
  a segunda contagem reconcilia contra o estoque já ajustado e encontra zero. Por isso
  não há trava de "uma contagem por dia" — ela seria uma regra artificial para um
  problema que não existe. Há teste.
- **A reposição continua sendo lançada**, e é o `3+1=4` escrito à mão na ficha: sem
  registrar o que chegou, a contagem acusaria uma sobra que não existe. Há teste com a
  reposição no meio de duas contagens.
- **Sobra não compensa falta.** O número "faltaram" soma **só** o que sumiu; o que
  apareceu a mais é outro problema (chegou mercadoria sem registro). Somar os dois
  esconderia os dois.
- A ficha guarda **o horário e a observação** como estão no papel ("09:40", "1 cookies"),
  e o **dia é o da FICHA**, não o do lançamento — a recepcionista lê o papel no dia
  seguinte. Formato de hora torto é recusado pelo banco: errado, ele não daria erro, só
  apareceria estranho na tela.
- **Dia no futuro é recusado:** a prateleira de amanhã ninguém viu.

#### A MÁQUINA DE CAFÉ TEM CONTADOR, e isso virou um TIPO de produto
- `TipoDeControle`: **ESTOQUE** (conta unidades na prateleira) ou **CONTADOR** (lê o
  número acumulado da máquina). Os 12 cafés são CONTADOR; os outros 18, ESTOQUE.
- **A ficha é preenchida igual nos dois casos** — um número por produto por dia. O que
  muda é a conta que o sistema faz: na prateleira, `contado − esperado`; na máquina,
  `leitura − leitura anterior`.
- **Leitura de contador NÃO gera movimento de estoque.** "Estoque de expresso" não
  existe, e tratar igual faria o estoque despencar para menos dez mil.
- **Leitura menor que a anterior é RECUSADA.** O contador só cresce; uma leitura menor é
  quase sempre erro de digitação, e aceitar faria o consumo do dia sair negativo — um
  número que não bate com nada e que ninguém vai conferir. A mensagem mostra a leitura
  anterior, para a pessoa achar o erro.
- **Teste com os números reais da ficha:** Expresso 10939 → 10949 → 10958 → 10972 →
  10975 nos dias 3 a 7, dando 10, 9, 14 e 3 cafés. A primeira leitura não tem anterior.

#### O LANÇAMENTO DO CONSUMO, e o ciclo que ele fecha (16/11/2026)
- **Confirmado pelo dono:** a recepcionista **já lança todo dia** na rotina normal, então
  o volume de digitação não muda muito. **O que muda é quem soma.**
- **Correção de linguagem minha:** eu disse que o empório "entraria sozinho" no controle
  de horas, e o dono questionou — *"como vai entrar sozinho sendo que o admin que vai
  inserir todo o consumo?"*. Ele estava certo: o lançamento continua sendo à mão. O que
  passa a ser do sistema é **a soma e a transcrição para a cobrança**.
- **O VALOR NUNCA VEM DA TELA.** A rota não aceita total: ela recebe produto e
  quantidade, e o servidor multiplica. Aceitar o número de quem chama devolveria
  exatamente o problema que isto veio resolver — a linha "EMPÓRIO ... R$ 201,50"
  digitada sem conferência, que é da mesma família dos R$ 70 da planilha.
- **Preço CONGELADO por lançamento**, igual à reserva: reajustar o produto no painel não
  muda o que já foi consumido. Há teste que dobra o preço e confere.
- **A hora é a do PAPEL**, não a do lançamento. Carimbar a hora de agora faria o
  relatório dizer que todo mundo consome no fim do dia. Consumo no futuro é recusado.
- **O consumo dá BAIXA no estoque** — e é isso que faz a contagem do dia seguinte poder
  conferir. A diferença entre o que foi lançado e o que foi contado **é a coluna
  "FALTOU"** da ficha. **Café não dá baixa**: é contador, não tem estoque.

##### As duas formas de fechar, e a trava que as separa
- `NA_HORA` (pagou) e `NA_MENSALIDADE` (acumula). *"Não existe comanda"* — palavra do
  dono.
- **A forma de pagamento SÓ existe no `NA_HORA`**, com trava no banco. No
  `NA_MENSALIDADE` ainda não foi pago: gravar uma forma ali seria dizer que aconteceu
  algo que não aconteceu, e o relatório de formas passaria a contar dinheiro que ninguém
  recebeu. A aplicação **ignora** a forma nesse caso em vez de recusar — a tela pode
  mandar o campo preenchido por descuido, e travar ali seria atrito sem ganho.
- A forma de pagamento é **TABELA** (`formas_pagamento`), não enum: mesma decisão das
  áreas de atuação e das etiquetas. Nasce com **Pix** (o único confirmado — a plaquinha
  do empório diz "PAGAMENTO ... POR PIX" com o CNPJ), **Dinheiro** e **Cartão**.

##### O empório no controle de horas
- Virou **coluna própria** no demonstrativo, separada das "outras linhas". As extras a
  gestão **digita**; o empório o sistema **soma**. Misturar deixaria a equipe editar por
  cima de um número calculado, e ninguém saberia mais qual dos dois valia.
- **Só o `NA_MENSALIDADE` entra.** Cobrar de novo o que foi pago na hora seria cobrar
  duas vezes pela mesma barrinha, e o cliente não teria como perceber olhando o
  documento.
- **Agrupado por PRODUTO**, não linha a linha: a ficha diz "12 águas", não doze linhas de
  uma água. Somado **em centavos** — há teste com três de R$ 33,33 dando R$ 99,99.
- **SALVAR CONGELA**, igual à tabela de horas: um lançamento feito depois não muda o
  documento que o cliente recebeu. Há teste que emite, lança mais e confere.
- Numa **empresa**, entram os consumos de todos os clientes ligados a ela — mesma regra
  das reservas.

#### A TABELA NOVA QUEBROU A LIMPEZA DE SEIS ARQUIVOS DE TESTE
- Seis testes apagam "clientes órfãos" globalmente (`reservas: none, telefones: none`) —
  é a limpeza que a Fase 14 exigiu. `consumos_emporio` tem chave `ON DELETE RESTRICT`
  no cliente, então ela passou a **estourar**.
- **O estrago não foi o erro: foi o que veio depois.** Com a limpeza interrompida no
  meio, o resto dela não rodava — num dos arquivos um contador de horas não era
  zerado, e os testes começaram a pedir reserva às `24:00`. **179 testes vermelhos, e
  nenhuma mensagem apontava para a causa.**
- **A regra, para a próxima tabela que apontar para `clientes`:** o `none` da limpeza
  precisa listar **todas** as relações. Órfão é quem não tem nada pendurado — e a
  definição de "nada" muda a cada tabela nova.

#### Migração que falha pode deixar PEDAÇO PARA TRÁS
- Esta migração falhou duas vezes no desenvolvimento (erro meu de SQL), e **nas duas o
  que já tinha rodado ficou gravado** — o tipo na primeira, os 30 produtos na segunda.
  `migrate resolve --rolled-back` marca a migração como desfeita **mas não desfaz nada
  no banco**.
- **Consequência prática:** antes de tentar de novo é preciso limpar à mão o que a
  tentativa anterior criou. E em produção isso seria pior — mais um motivo para o
  ensaio numa cópia antes do deploy, como na Fase 14.

### Fase 17 — o painel ganhou barra lateral (16/11/2026)
- **O que o dono viu:** o painel era um cabeçalho e quatro cartões. *"Está muito
  simples, não tem nada muito profissional."* A referência que ele mandou foi um CRM de
  clínica, com menu vertical agrupado.
- **A auditoria mostrou que o problema NÃO era cor.** A paleta já é um design system de
  verdade: tokens num lugar só, usados em todo canto, sem hex solto. O que faltava era
  **esqueleto** — cada uma das cinco telas carregava a **própria cópia** do cabeçalho, e
  trocar de seção exigia voltar à tela inicial.
- **O achado que mudou o tamanho da entrega:** Configurações escondia **onze destinos**
  atrás de um cartão. O dono percebeu antes de mim (*"achei muito simples... poderia ter
  tudo que já existe ali"*) e estava certo. O menu passou de 5 para **15 itens**.
- **Saiu de graça** porque as abas de Configurações **já funcionavam por endereço**
  (`?aba=clientes`): cada item é só um link diferente, sem refatorar a tela.

#### As decisões de desenho, e o motivo de cada uma
- **O item aceso é faixa amarela + fundo claro + preto em negrito, nunca a linha inteira
  amarela.** O amarelo é a cor dos botões; uma linha de menu amarela cheia brigaria com
  eles e o olho deixaria de saber o que é clicável.
- **A ordem dos grupos segue a FREQUÊNCIA DE USO**, não a importância: a agenda abre
  dezenas de vezes por dia, o histórico de ações talvez uma vez por mês. Quem usa todo
  dia não lê o menu — vai pela posição.
- **No celular e no tablet em pé a barra fica escondida e abre por botão**, e **escolher
  um item fecha**. A referência é um sistema de monitor; a recepção trabalha no tablet, e
  uma barra fixa de quinze itens comeria metade da tela em pé.
- **Grupo de rotas `(painel)`** para o `/admin/login` não herdar a moldura: quem ainda
  não entrou não pode ver a estrutura do sistema. O grupo **não aparece no endereço** —
  conferido no build: `/admin/agenda` continua `/admin/agenda`.
- **A conferência de sessão de cada página CONTINUA**, além da do layout. São camadas, e
  a nova não substitui nenhuma: middleware (assinatura), layout (banco) e página (banco).

#### A garantia subiu para o COMPILADOR, em vez de virar teste
- A tela de Configurações declara o conteúdo num `Record<AbaDeConfiguracao, ...>` e monta
  as abas a partir **do mesmo menu**. Esquecer uma aba, ou criar um item de menu que não
  leva a lugar nenhum, **vira erro de compilação**.
- **Conferido removendo uma aba de propósito:** `tsc` recusa com "Property 'empresas' is
  missing". Erro antes do commit vale mais que teste que alguém marca como pendente.
- O que continuou em teste é a regra de **qual item acende** (10 testes). Onze itens
  apontam para o mesmo caminho e só o parâmetro muda — uma comparação ingênua acenderia
  os onze juntos. E item aceso errado **não dá erro nenhum**: a tela abre, tudo funciona,
  e a pessoa só fica perdida.

#### O defeito de teste que isto revelou (o mesmo de duas vezes seguidas)
- Seis arquivos apagam "clientes órfãos" (`reservas: none, telefones: none`) e a chave
  de `demonstrativos` fazia a limpeza estourar. **179 testes vermelhos, nenhum apontando
  a causa** — com a limpeza interrompida no meio, um contador de horas não era zerado e
  os testes passavam a pedir reserva às `24:00`.
- Aconteceu **duas vezes em dois dias**, com tabelas diferentes (`consumos_emporio` na
  prévia, `demonstrativos` aqui). **A regra:** o `none` da limpeza precisa listar
  **todas** as relações de cliente. "Órfão" é quem não tem nada pendurado, e a definição
  de "nada" muda a cada tabela nova.
- **Armadilha de banco entre branches:** `npm run db:teste` copia o schema do banco de
  DESENVOLVIMENTO, que carrega as migrações da branch em que se mexeu por último. Rodar
  os testes do `main` logo depois de trabalhar na `previa` traz tabelas que o `main` não
  conhece. Rode `npm run db:teste` depois de trocar de branch.

### Ao acrescentar tabela de cadastro nova
- `scripts/preparar-banco-de-teste.sh` copia os dados de uma **lista fechada de
  tabelas** (salas, horários, configurações, templates, profissões, produtos,
  etiquetas e **formas de pagamento**). Tabela de cadastro
  nova que fique fora dessa lista faz o banco de teste nascer sem ela, e **todo teste
  que cria reserva falha** por registro não encontrado — uma falha que não tem nada a
  ver com a regra sendo testada. Foi o que aconteceu ao criar as profissões, e de novo
  ao criar o catálogo do empório.
- **A ordem das tabelas importa.** O `pg_dump` escreve em ordem alfabética, então
  `produtos_com_tag` sairia ANTES de `tags_produto` e a chave estrangeira recusaria cada
  linha — em silêncio, deixando o banco de teste sem as ligações. Por isso ela vai numa
  **segunda passada** do script.

## Roteiro de construção — 13 fases
Construir uma fase por vez. Não antecipar funcionalidade de fase futura. Cada fase termina com teste e commit.

- Fase 0 — Alinhamento (resumo, dúvidas, riscos). Sem código.
- Fase 1 — Esqueleto: Next.js 15, TypeScript, Tailwind, shadcn/ui, cores da marca, docker-compose com Postgres, Prisma, Vitest, git, página inicial.
- Fase 2 — Banco de dados: schema Prisma (Sala, HorarioFuncionamento, Reserva, CodigoVerificacao, SessaoCliente, TemplateMensagem, LogMensagem, Bloqueio, Recorrencia, Usuario, Configuracao); exclusion constraints em SQL (sobreposição + intervalo entre reservas); seed.
- Fase 3 — Motor de disponibilidade (módulo puro, sem UI) com testes exaustivos. Fase mais crítica.
- Fase 4 — API pública + cliente Evolution + verificação por código.
- Fase 5 — Interface pública de reserva (mobile-first, verificação embutida na etapa 5).
- Fase 6 — Área "Minhas reservas" (cancelar/reagendar com código novo).
- Fase 7 — Login do painel admin (sessão própria assinada, sem NextAuth).
- Fase 8 — Agenda administrativa (dia/semana/mês, criar/editar/cancelar).
- Fase 9 — Bloqueios administrativos e reservas recorrentes.
- Fase 10 — Rotinas internas com node-cron: lembretes 13h e 3h, marcar concluídas, limpeza. Idempotência obrigatória.
- Fase 11 — Configurações no painel (preços, salas, horários, parâmetros, políticas, templates).
- Fase 12 — Revisão, polimento, responsividade, Open Graph, build de produção.
- Fase 13 — Deploy no EasyPanel: Dockerfile standalone, migração, healthcheck, backup, docs/deploy.md.
### Empresas: vários telefones da mesma empresa (27/10/2026)
- **O problema, medido no banco:** a Prestare aparece em **3 telefones** (17 reservas
  no total) e a Toca em **2** (14 reservas). Para a equipe é um cliente só; para o
  relatório eram cinco clientes diferentes, cada um com uma fatia das horas.
- **Quem responde é o CLIENTE, na hora de reservar** (mudado em 27/10/2026, antes de
  ir para produção). A primeira versão só tinha a tela do painel, com a equipe
  marcando telefone por telefone — o dono vetou: *"a gente não vai ter toda hora esse
  controle de ficar olhando reserva por reserva"*. Com 26 telefones e crescendo, isso
  não se sustentava.
- **A resposta fica GRAVADA NA RESERVA** (`empresaId`), e não no telefone. Dois
  motivos: é a verdade daquele dia (reserva antiga não muda de dono porque a pessoa
  trocou de emprego depois) e acaba o conflito entre "o que a equipe marcou" e "o que
  o cliente disse".
- **Correção de 27/10/2026:** houve um terceiro motivo listado aqui, de que telefone de
  empresa seria compartilhado na prática, apoiado no número `+5514996040233` aparecer
  como "Toca" e como "Prestare" em produção. **Estava errado:** esse número é o
  atendimento comercial do próprio coworking, e a coincidência foi teste. **O telefone
  continua sendo um bom critério de agrupamento** (palavra do dono), e os dois motivos
  acima bastam para a decisão — que não mudou.
- **O que o número da casa ainda implica:** reserva lançada pelo balcão com o telefone
  do atendimento comercial cai toda num "cliente" só, que é a recepção. É justamente a
  empresa gravada na reserva que salva o relatório nesse caso, porque ela não depende
  do telefone usado.
- **O vínculo do TELEFONE continua existindo, com dois papéis menores:** atribuir as
  reservas ANTIGAS, que nunca foram perguntadas, e já vir escolhido na próxima reserva
  do mesmo número. É o padrão, não a fonte da verdade. A coluna aceita nulo de
  propósito, igual à `profissao`: preencher as reservas antigas seria inventar resposta
  que o cliente não deu.
- **A ordem de leitura no relatório é regra, não detalhe:** primeiro a empresa gravada
  na reserva, só depois o vínculo do telefone. Há teste com o telefone vinculado a A e
  a reserva respondida como B — vale B.
- **Um telefone pertence a no máximo UMA empresa, e quem garante é o banco:** o
  telefone é a CHAVE PRIMÁRIA de `telefones_empresa`. Sem isso o mesmo número poderia
  somar em duas empresas e o faturamento apareceria dobrado, sem ninguém desconfiar
  do número.
- **A tela do painel virou conserto, não cadastro diário.** Ela ainda SUGERE
  agrupamentos (números que compartilham uma palavra de 4 letras ou mais no nome,
  ignorando genéricas como de/da/cliente/teste) e nunca junta sozinha — um palpite
  errado viraria faturamento somado na empresa errada, e ninguém reclamaria porque o
  número continuaria parecendo certo. Mas o caminho normal agora é o cliente
  respondendo; o painel serve para arrumar o passado e para o caso raro da empresa que
  veio uma vez só com dois funcionários.
- A lista de telefones mostra **todos os nomes que cada número já usou**, e não só o
  mais recente: é justamente a variação ("Prestare", "Prestare Karen", "Prestare -
  Karen") que faz a equipe reconhecer de quem é o número.
- **Empresa não se exclui, se desliga** — mesma regra das salas. Apagar tiraria em
  silêncio o histórico do relatório.
- O telefone aparece **inteiro** nesta tela, como no relatório de clientes: é a equipe
  olhando os próprios clientes, atrás de login.
- Isto **resolve o problema dos 44 nomes sem limpar nada**: os nomes antigos continuam
  lá, e o agrupamento passa a ser pela empresa. Ver "Nome travado ao telefone".

### A empresa na visão do cliente (27/10/2026)
- **No site, depois de sala e horário:** *"Esta reserva é de uma empresa mensalista?"*
  Quem diz sim escolhe **de uma lista fechada**, cadastrada pela equipe. Quem diz não
  segue como sempre.
- **Lista fechada, nunca campo livre.** Digitar o nome devolveria a bagunça por outra
  porta: o servidor até resolveria "Prestare" / "prestare" / "PRESTARE" sozinho, mas
  não "Prestarre" nem "Prestare Advocacia". Com lista, o erro não tem por onde entrar.
- **A lista é PÚBLICA, e isto foi decisão consciente do dono.** O motivo: um
  funcionário novo de mensalista reserva pela primeira vez e o sistema não tem como
  saber que ele é de lá; sem a lista aberta ele dependeria de a recepção marcar o
  número depois — o trabalho manual que a mudança veio tirar. O que custa, e o dono
  aceitou: quem abre o site vê quais empresas são mensalistas, e nada impede alguém de
  se dizer de uma delas. Como a empresa **só muda o relatório** — não muda preço, nem
  sala, nem libera horário —, o estrago possível é uma reserva somada na empresa
  errada, que a equipe corrige no painel. A rota devolve **só id e nome**: nada de
  telefone nem de quanto a empresa usa o espaço. Há teste conferindo os campos.
- **Ser mensalista não muda NADA além do relatório** (decisão do dono). Mesmas salas,
  mesmos horários, mesmo preço, mesmo código no WhatsApp.
- **A empresa já vem escolhida** para quem o telefone conhece, igual ao nome. Vem da
  **última reserva** daquele número que tinha empresa; só depois cai no vínculo do
  painel. Empresa desligada não é sugerida.
- **Na recepção** o campo é um seletor simples, sem a pergunta de sim/não — o balcão
  conhece o cliente. Sugerido pelo telefone e sempre editável, e **nunca apaga o que a
  equipe já escolheu**, mesma regra do nome.
- **Na série recorrente** a empresa é perguntada **uma vez** e todas as ocorrências
  nascem com ela, igual à profissão.
- **O servidor confere nas três portas** que a empresa existe e está ativa. A tela
  manda o identificador, e esconder o campo não para quem manda o pedido direto.
  Empresa inventada ou desligada é recusada. Há teste nas duas recusas.
- **Empresa com reserva não se apaga:** a chave estrangeira é `ON DELETE RESTRICT`.
  Não existe tela para apagar empresa; se um dia existir, a trava é do banco.

### Desligar uma empresa: sai da lista, o histórico fica (27/10/2026)
- **Pedido do dono, com a palavra dele:** *"mesmo que ela não apareça mais ali na parte
  de reservas como uma alternativa de empresa mensalista, ainda assim ela vai ter o
  registro"*. É o caso da empresa que sai do coworking e para de ser mensalista.
- **Desligar é decisão sobre o FUTURO, não sobre o passado.** A empresa sai da lista
  que o cliente vê no site e deixa de ser sugerida; o histórico fica **inteiro**:
  - as reservas antigas continuam de pé, **apontando para ela**;
  - ela continua no relatório geral, com as horas dela;
  - o relatório dela ainda **abre**, com o faturamento;
  - as reservas atribuídas pelo **vínculo do telefone** também continuam — desligar
    não apaga o vínculo, senão as reservas antigas perderiam a empresa em silêncio;
  - **religar devolve tudo** como estava.
  **Há teste para cada um desses cinco pontos**, inclusive um que compara a linha
  inteira da reserva antes e depois: desligar não é gancho para mexer em reserva
  nenhuma.
- **Em Configurações → Empresas a equipe pode:** cadastrar, **renomear**, desligar e
  religar. **Não pode excluir**, mesma regra das salas — apagar tiraria o histórico do
  relatório em silêncio, e é justamente o que o dono não quer.
- **Renomear troca o nome TAMBÉM nas reservas antigas**, e isso é o desejado: a reserva
  aponta para a empresa e não guarda o texto do nome, então empresa que mudou de razão
  social não vira duas no relatório. A linha da reserva fica intacta — há teste
  comparando antes e depois. Nome repetido é recusado; salvar o mesmo nome é aceito,
  porque a tela manda o nome junto mesmo quando a pessoa só olhou.
- **No painel a empresa desligada continua visível**, marcada como "(desligada)" e com
  o aviso "fora da lista do site, histórico mantido" — sem isso a equipe não teria como
  religar, e não entenderia o que o desligamento fez.

### Faturamento por empresa (27/10/2026)
- **Autorizado pelo dono** — *"Isso é sobre faturamento, cara. No final das contas,
  sim, tem que mostrar."* Mesmo desenho do relatório individual de cliente, e pelo
  mesmo motivo: é a empresa que paga a conta do mês.
- **A fronteira do dinheiro não mudou:** o relatório **GERAL** e a **BUSCA** continuam
  sem valor nenhum. A lista de empresas no dashboard mostra **horas e reservas, sem
  dinheiro**; o faturamento aparece só quando a equipe **ABRE** uma empresa — exatamente
  como no cliente. Há teste procurando o valor dentro da resposta geral.
- Com uma empresa aberta, **o relatório geral e a busca de cliente saem da tela**, pela
  mesma razão de sempre: dois conjuntos de números parecidos, um do coworking e outro
  de uma empresa, e a equipe leria um achando que é o outro.
- **Soma do valor JÁ GRAVADO**, nunca recálculo, e **em centavos**. Há teste com três
  reservas de R$ 33,33 que precisam dar R$ 99,99.
- **Cancelada não entra** no faturamento nem nas horas, mas **conta como reserva** —
  ela aconteceu na agenda.
- **Só o total sai na resposta**, nunca o preço de cada reserva. Há teste procurando o
  preço dentro da resposta da empresa.
- A consulta que traz dinheiro é **separada** (`reservasDaEmpresaNoPeriodo`), como a do
  cliente. Ela junta dois conjuntos: as reservas com `empresaId` daquela empresa **e**
  as reservas **sem empresa** dos telefones vinculados a ela. A condição de empresa
  nula no segundo conjunto é essencial — sem ela, uma reserva marcada para OUTRA
  empresa entraria aqui só porque o telefone está vinculado a esta.
- O relatório da empresa mostra **quem reservou** no nome dela, com o **telefone
  inteiro** — mesma regra do relatório de clientes: é a equipe olhando o próprio
  cliente, atrás de login.

### O relatório abre em 30 dias (27/10/2026)
- **O dono do coworking leu "poucas horas" da Toca Imóveis achando que era o total.**
  Conferido em produção: **11 reservas, 22,5 horas, de 05/10 a 26/10** — tudo no banco,
  tudo fora da janela de **7 dias** com que a tela abria.
- **Nada foi perdido e nenhuma consulta tem corte:** a consulta do relatório não limita
  quantidade, não limita cliente e não descarta situação (só cancelada, de propósito).
  O problema era o tamanho da janela.
- O padrão virou **"Últimos 30 dias"** (`ATALHO_PADRAO`). Os três atalhos continuam na
  tela na ordem de leitura (7, 30, este mês); mudou qual já vem escolhido. **Dois testes
  travam isso**, porque voltar para sete dias não daria erro nenhum — só faria a equipe
  ler um número menor que a realidade.
- **O futuro continua fora:** todo atalho termina em *hoje*, então reserva marcada para
  frente não aparece em atalho nenhum (em produção a Giovanna tem reserva até 31/10 e a
  Nicole até 29/10). Fica **em aberto**, por decisão de escopo do dono.
- **Editar o nome NUNCA criou cliente novo.** O agrupamento sempre foi pelo telefone; o
  que troca é o rótulo, que é o nome da primeira reserva. Há teste provando isso,
  com dois nomes no mesmo número dando um cliente só.

### A busca somava só as reservas com o nome procurado (corrigido em 29/10/2026)
- **Defeito de verdade, achado pelo dono na tela.** Procurando "passos", a busca mostrava
  *"Rafael Dos Passos — 2 h em 1 reserva"*, enquanto o gráfico "Horas por cliente", logo
  abaixo na MESMA tela, mostrava **28 h** para o mesmo cliente.
- **A causa:** `procurarClientes` filtrava as **reservas cujo nome batia** e somava só
  essas. Quem escreveu o próprio nome de dois jeitos aparecia na busca com uma fração
  das horas. Era o problema dos "44 nomes para 25 telefones" voltando por outra porta.
- **O gráfico e o relatório individual seguem a regra deles**: agrupam pelo telefone,
  sobre todas as reservas. Quem mentia era a busca, que somava outra coisa. Isso importa
  porque o dono escreveu *"como que eu chego a confiar no painel"*.
- **CORREÇÃO DE 29/10/2026:** aqui estava escrito que "a métrica geral nunca esteve
  errada". **Isso é forte demais.** O gráfico está certo *pela regra dele*, mas a regra
  — telefone = cliente — quebra quando um número é usado por várias pessoas. Ver "O
  telefone compartilhado e as 28 horas do Rafael".
- **A correção:** o nome passou a servir **só para achar o telefone**. Achado o telefone,
  a soma é sobre todas as reservas dele, exatamente como o gráfico faz.
- **Os testes comparam os TRÊS lados da mesma informação** — busca, gráfico e relatório
  individual — em vez de conferir um número só. Dois números que discordam na mesma tela
  destroem a confiança no painel inteiro, e nenhum teste que olhe para um lado só pegaria
  isso. Há também teste de que a correção **não junta demais**: dois telefones diferentes
  com sobrenome igual continuam sendo dois clientes.
- Foi conferido que o teste **falha antes da correção** (dá 2 em vez de 5) e passa depois.
### O telefone compartilhado e as 28 horas do Rafael (29/10/2026)
- **O que o dono viu:** no gráfico "Horas por cliente", *"Rafael Passos — 28 h"*. O
  Rafael tem **6,5 horas na vida toda**. Ele procurou essas reservas na agenda e não
  achou nenhuma com o nome dele.
- **O que estava acontecendo, conferido em produção:** o telefone **+5514996040233**, que
  é o do **atendimento comercial do próprio coworking**, acumulou **14 reservas de quatro
  clientes diferentes** — Toca (11 reservas, 22,5 h), Prestare (1, 3 h), Matheus Toca
  (1, 1 h) e Rafael Passos (1, 1,5 h). Somadas, exatamente 28,0 h.
- **A prova de que não é uma pessoa:** no dia 26/10 três dessas reservas acontecem **ao
  mesmo tempo, em três salas diferentes** (Container 13:00–17:30, Privativa 15:00–18:00,
  Reunião 17:00–18:30). Ninguém ocupa três salas de uma vez, e o banco não permite
  sobreposição dentro da mesma sala. **As 14 são todas de origem ADMIN** — nenhuma veio
  do site. O vazamento é no balcão.
- **A agenda sempre mostrou a verdade.** Ela exibe o `nomeCliente` de cada reserva: Toca
  no dia 05, Prestare no dia 26. Quem inventou o "Rafael com 28 horas" foi o rótulo do
  relatório, não a agenda. Nenhuma reserva estava escondida.
- **O rótulo passou a ser o nome da PRIMEIRA reserva do número**, e não o da mais recente
  (decisão do dono: *"é só manter o nome da primeira reserva que ela fez"*). No caso
  acima, o bloco deixa de se chamar "Rafael Passos" e passa a se chamar "Toca", que é
  quem tem 22,5 das 28 horas. Vale nos **quatro** lugares que mostram nome de cliente —
  gráfico, busca, relatório individual e "quem reservou" da empresa —, porque dois
  rótulos diferentes para a mesma pessoa na mesma tela é o que derruba a confiança. Há
  teste comparando os três lados.
- **Isto é rótulo, não agrupamento.** As 28 horas continuam somadas no mesmo bloco. O que
  resolve de verdade é o cadastro de clientes (Fase 14): o nome vira campo próprio, para
  de depender do período escolhido na tela, e o telefone da casa deixa de ser identidade.
- **O telefone continua sendo o critério mais forte que o nome** (palavra do dono): mesmo
  número com nome escrito diferente é **um cliente só**. A exceção é o telefone
  compartilhado, que precisa ser marcado como tal — não dá para adivinhar.
- **Como o sistema sabe que Matheus e Vinícius, com telefones diferentes, são os dois da
  Toca:** pela **empresa gravada na reserva**, que já existe desde 27/10/2026. O cadastro
  de clientes resolve "quem é a pessoa"; a empresa resolve "de quem é a conta". São duas
  perguntas diferentes e cada uma tem o campo dela.

### A recepção procura o cliente em vez de digitar (29/10/2026)
- **A CAUSA do telefone compartilhado, e não o sintoma.** O telefone é campo
  **obrigatório e validado** na reserva do balcão. Quando o cliente liga, passa na
  frente ou manda mensagem pelo Instagram, a recepção não tem o número dele na mão — e
  o formulário não deixa salvar sem um. O único número sempre à mão é o da própria
  recepção. **O sistema empurrou a equipe para isso.**
- **O balcão NUNCA precisou de código de WhatsApp** (a rota diz isso por escrito). A
  trava nunca foi a verificação: era a obrigatoriedade do telefone.
- **O segundo estrago, que ninguém tinha visto:** as mensagens automáticas vão para o
  telefone **gravado na reserva**. As 14 reservas do número da recepção mandaram
  confirmação e os lembretes de 13h e 3h **para o WhatsApp da própria recepção**. Os
  clientes da Toca, da Prestare e o Rafael nunca receberam aviso nenhum.
- **A busca:** a recepção digita um pedaço do nome ("toca", "rafa") ou do telefone,
  escolhe na lista, e **o telefone DELE** entra na reserva. Procurar é mais rápido do
  que digitar um número inteiro, então o atalho ruim deixa de ser atalho.
- **A lista sai das próprias reservas**, não de um cadastro: cada telefone que já
  reservou é um "cliente conhecido". É o mesmo dado que o relatório já usa. O cadastro
  de verdade — com identificador próprio e com o Rafael dos dois números virando um só
  — é a fase seguinte.
- **O NOME SÓ SERVE PARA ACHAR O TELEFONE**, mesma regra da busca do relatório: achado
  o número, vem o cliente inteiro, com todas as reservas e todos os nomes dele. Há
  teste com a mesma pessoa escrita de três jeitos.
- **Os outros nomes do número aparecem na lista, de propósito.** Num telefone de balcão
  eles são **pessoas diferentes**, e ver "Toca · também: Prestare, Rafael Passos" de uma
  vez é o que impede a recepção de escolher aquele número sem perceber.
- **Cliente novo continua entrando na mão.** Não achou ninguém, a tela diz isso e a
  recepção digita nome e telefone como sempre. Travar aí impediria a primeira reserva
  de qualquer cliente.
- **A conversão do telefone tem teste próprio.** O banco guarda `+5511900000802` e o
  campo mostra `(11) 90000-0802`: quem traduz é `telefoneVisivel`. Usar
  `formatarEnquantoDigita` (o formatador que roda a cada tecla) produz
  `(55) 11900-0008` — corta no 11º dígito e come o DDD. A reserva nasceria com o
  telefone errado e **o campo pareceria preenchido**. Há teste de ida e volta.
- **Nada mudou no site público, no relatório nem em reserva nenhuma que já existe.**

### Detectar telefone usado por mais de uma pessoa
- **Sobreposição de horário NÃO é prova sozinha.** Uma pessoa pode reservar duas salas
  ao mesmo tempo — em produção o Matheus e o Rafael fazem isso, cada um com o nome dele
  nas duas. O critério certo é **sobreposição com nomes DIFERENTES**.
- Por esse critério, em 29/10/2026 **só o +5514996040233** (atendimento comercial do
  coworking) é telefone de balcão: em 26/10, das 15h às 17h30, tem "Toca" na Container e
  "Prestare" na Privativa ao mesmo tempo.
- O número do Vinícius (+5514996173797) está limpo: 4 reservas, três dele e uma lançada
  como "Toca" pelo balcão. Uma linha torta, não um número compartilhado.

### Telefone de balcão: um número que não é de um cliente (29/10/2026)
- **O que resolve:** o relatório agrupa cliente pelo **telefone**, e para 24 dos 25
  números isso está certo. O do atendimento comercial do coworking, não: a recepção
  lança nele a reserva de quem não deixou o próprio número, e ele acumulou **14 reservas
  de quatro clientes diferentes** — que no painel viraram um "cliente" com 28 horas.
- **A equipe MARCA o número** em Configurações → Telefones do balcão. Marcado, o
  relatório agrupa as reservas dele **pelo NOME de cada uma**: a Toca aparece com as
  22,5 h dela, a Prestare com 3, o Matheus Toca com 1 e o Rafael com 1,5.
- **POR QUE A EQUIPE MARCA E O SISTEMA NÃO ADIVINHA.** O sinal mais forte que existe no
  banco — duas reservas ao mesmo tempo em salas diferentes — **não basta**: uma pessoa
  pode reservar duas salas de uma vez, e em produção o Matheus e o Rafael fazem
  exatamente isso. Adivinhar errado quebraria um cliente de verdade em várias linhas, e
  **ninguém desconfiaria**, porque cada linha continuaria parecendo certa.
- **MARCAR NÃO TOCA EM RESERVA NENHUMA.** É uma lente na hora de montar o relatório.
  Desmarcar devolve tudo exatamente como era — há teste que compara a linha inteira da
  reserva antes e depois, e outro que desmarca e confere que o agrupamento voltou.
- **Dentro do número marcado, a grafia ainda junta:** "Toca" e "toca" continuam sendo um
  cliente só. O que separa são nomes diferentes, não maiúscula e acento.
- **Fora do número marcado, nada muda:** quem escreve o próprio nome de dois jeitos
  ("Giovana"/"Giovanna") continua sendo um cliente só, agrupado pelo telefone. Há teste —
  sem ele, a correção reabriria o problema dos "44 nomes para 25 telefones".
- **Abrir um cliente de número marcado exige o NOME junto** (`separadoPorNome` na
  resposta, `?nomeCliente=` na rota). Sem isso, abrir "Rafael Passos" traria as reservas
  **e o faturamento** das quatro pessoas daquele telefone. Há teste.
- **A busca acha a pessoa certa dentro do número:** procurar "rafael" devolve o Rafael
  com 1,5 h, e não os quatro. Procurar pelo **telefone** devolve os quatro separados —
  quem digita o número quer ver quem está ali dentro.
- **O motivo é obrigatório** ao marcar. Daqui a seis meses ninguém lembra por que aquele
  número foi marcado, e sem explicação a próxima pessoa desmarca "para testar".
- **Telefone torto é recusado:** gravado em outro formato, ele nunca casaria com as
  reservas e a marcação não faria efeito — sem erro aparecer. Mesma recusa do vínculo de
  empresa, pelo mesmo motivo.
- **A tabela `telefones_balcao` NÃO entra** em `scripts/preparar-banco-de-teste.sh`: ela
  precisa nascer **vazia** no banco de teste. Copiar os números marcados de produção
  faria os testes de agrupamento mudarem de resultado conforme a equipe mexesse no
  painel. Nenhuma reserva aponta para ela, então nada quebra por ela faltar.
- **Isto arruma o passado. O futuro quem arruma é a busca de cliente no balcão** — ver
  "A recepção procura o cliente em vez de digitar".

### O telefone do balcão sai da busca, e vira lista de trabalho (10/11/2026)
- **O defeito, visto pelo dono na tela:** procurando "presta" na nova reserva, o primeiro
  resultado era *"Toca — (14) 99604-0233 — também: Matheus Toca · Prestare · Rafael
  Passos · Miguel"*. O número já estava marcado como de balcão, e **a busca não sabia
  disso** — eu liguei a marcação ao relatório e esqueci de ligar à busca.
- Se a recepcionista clicasse ali, a reserva nova nasceria **no telefone da recepção
  outra vez** — exatamente o que a tela veio impedir.
- **Telefone marcado não entra mais na lista de escolha.** A equipe marcou justamente
  porque ele não é de um cliente.
- **Mas não some calado.** Quando o nome procurado só existe dentro de um número de
  balcão — o caso do "Miguel", que tem uma reserva lá e nenhum telefone próprio — a tela
  avisa: *"Miguel aparece só num telefone do balcão, que não é de nenhum cliente. Peça o
  telefone do cliente."* Sem isso a recepção acharia que o sistema perdeu o cliente.
- **O aviso só vale para quem NÃO tem telefone próprio.** "Prestare" tem reserva no
  balcão e num número dele: ali a recepção já tem o que escolher, e avisar seria ruído.
  Há teste para os dois casos.
- **Em Configurações → Telefones do balcão, cada número abre QUEM está preso nele**, com
  nome, horas, quantas reservas e a data da última. Pedido do dono: *"tinha que ter
  também uma listagem que mostra clientes que foram preenchidos ali de reservas por esse
  número do balcão"*. Não é estatística, é **lista de trabalho**: de quem ainda falta
  pegar o telefone de verdade.
- **As horas não contam cancelada** (mesma regra do relatório, para os dois números nunca
  discordarem); **a contagem de reservas conta todas**, porque elas estão naquele número
  e a pessoa precisa aparecer na lista. A tela diz isso em uma linha, para ninguém
  comparar com o relatório e achar defeito.
- Dentro do número, "Toca" e "toca" continuam sendo a mesma pessoa — mesma regra do
  relatório.
- **Como medir se está funcionando:** a lista para de crescer. Entre 29/10 e 03/11 o
  número da recepção foi de 4 para 5 nomes (o "Miguel" entrou) e de 14 para 16 reservas.

### Fase 14 — Cadastro de clientes (plano aprovado em 29/10/2026, ainda NÃO construído)
> Registrado aqui em 10/11/2026. O plano foi combinado em 29/10 e ficou só na conversa
> — o dono não lembrava do contexto uma semana depois. Plano que não entra neste
> arquivo não existe.

**O PROBLEMA DE FUNDO.** O sistema não tem cadastro de cliente. Quem é o cliente é
adivinhado de dois campos soltos que a recepção digita em cada reserva: o nome e o
telefone. Daí vem tudo — 44 nomes para 25 telefones, o Rafael em dois números, e o
telefone da casa virando "cliente". As correções de 29/10 e 10/11 (busca no balcão,
telefone de balcão, nome da primeira reserva) são **remendos que funcionam**; nenhuma
tira a causa.

**A IDEIA:** fazer com PESSOA o que já foi feito com EMPRESA — um cadastro de verdade,
com a reserva apontando para ele.

**O BANCO**
- `clientes`: nome oficial, ativo, criado_em.
- `telefones_cliente`: o **telefone é a CHAVE PRIMÁRIA**, igual a `telefones_empresa`.
  É o banco impedindo sozinho que um número pertença a dois clientes e o faturamento
  apareça dobrado.
- `reservas.cliente_id`, com chave estrangeira. O banco passa a **recusar** reserva
  apontando para cliente que não existe. Identidade deixa de ser texto livre, que é
  onde o erro entra hoje.
- **`nome_cliente` e `telefone` CONTINUAM gravados na reserva.** São a verdade daquele
  dia — quem apareceu e qual número foi usado — e é o que a agenda mostra. Mesma
  decisão da empresa.

**A MIGRAÇÃO — como os primeiros cadastros nascem** (regra confirmada pelo dono em
29/10 e de novo em 10/11: *"o critério do telefone tem que ser mais importante que o
nome"*)
- **Um cliente por TELEFONE.** Mesmo número com nome escrito de dois jeitos é **um
  cliente só**, e fica o nome da **primeira** reserva daquele número.
- **EXCEÇÃO, acrescentada em 10/11:** telefone marcado como **de balcão** não vira um
  cliente. Ali cada **nome** vira um cliente, que é o que o relatório já faz desde
  29/10. Sem essa exceção a migração criaria um "cliente" chamado Toca com as reservas
  da Prestare, do Rafael e do Miguel dentro — e aí ficaria gravado no banco, em vez de
  ser só um agrupamento de tela.
- A migração confere no fim que **nenhuma reserva ficou sem cliente**; sobrando uma, ela
  inteira é desfeita. Mesmo desenho da `profissoes_editaveis`.

**EM TRÊS PARTES, uma de cada vez**
- **Parte A — a fundação.** Tabelas, migração e as três portas achando-ou-criando o
  cliente sozinhas. O relatório passa a agrupar por cliente em vez de por telefone. **Na
  tela, nada muda** — é a base ficando correta embaixo.
- **Parte B — o painel.** Configurações → Clientes: listar, corrigir o nome, **juntar
  dois cadastros** (o Rafael dos dois números vira um) e ligar telefone. Com sugestões
  automáticas de quem parece ser a mesma pessoa, como nas empresas — **sugere e nunca
  junta sozinho**: um palpite errado viraria faturamento somado na pessoa errada e
  ninguém reclamaria, porque o número continuaria parecendo certo.
- **Parte C — o balcão.** A recepção passa a escolher um cliente **cadastrado** em vez
  de digitar. Cliente novo, cadastra na hora.

**O QUE ISSO RESOLVE E O QUE NÃO RESOLVE**
- Resolve: Rafael em dois números; nome oficial que não depende do período escolhido na
  tela; o telefone da casa deixando de ser identidade de alguém.
- **Não resolve sozinho:** quem é a mesma pessoa em dois cadastros é a **equipe** que
  decide, na Parte B. São ~25 números, trabalho de uma sentada, uma vez só.

**EXCLUIR NÃO EXISTE**, mesma regra de salas, empresas e áreas de atuação: desliga-se.
Apagar tiraria o histórico do relatório em silêncio.

### Fase 14, Parte A — construída em 10/11/2026
- **Invisível de propósito:** na tela nada mudou. A base ficou correta embaixo.
- **O que entrou:** tabelas `clientes` e `telefones_cliente`, coluna `cliente_id` na
  reserva, as três portas gravando o cadastro e o relatório agrupando por ele.
- **`chaveDoCliente` agora é o `clienteId`.** É ele que junta o mesmo Rafael de dois
  telefones — coisa que nenhuma regra sobre telefone ou nome conseguia fazer sozinha.
- **O `?? telefone` que sobrou ali é TRANSIÇÃO, não caminho alternativo.** A migração
  preencheu todas as reservas e as três portas preenchem as novas, então na prática ele
  não pega. Existe para que uma reserva sem cadastro, se escapar, continue aparecendo
  no relatório agrupada do jeito antigo em vez de **sumir da tela sem ninguém ver**.
  Morre quando a coluna virar obrigatória no banco, no fim da fase.
- **`garantirCliente` roda DENTRO da transação da reserva** no site: cliente criado para
  uma reserva que não chegou a nascer viraria cadastro fantasma. A trava por telefone
  que já existia ali serializa dois pedidos do mesmo número, então não há como nascerem
  dois cadastros para a mesma pessoa.
- **A série resolve o cliente UMA vez**, antes do laço, igual à profissão e à empresa.
  Dentro do laço seriam 17 consultas para chegar sempre na mesma resposta.
- **O nome mostrado no relatório é o OFICIAL do cadastro.** Ele não depende do período
  escolhido na tela, que era o problema do rótulo até aqui. A busca procura nos dois: no
  nome oficial e no escrito na reserva.

#### O ENSAIO DA MIGRAÇÃO, com os dados reais de produção
Antes do deploy, a cópia de produção (192 reservas) foi restaurada num banco de ensaio e
a migração rodou nela. **Faça isto sempre que uma migração religar linhas existentes** —
o custo é de minutos e o erro apareceria em produção, no meio do deploy:

| Conferência | Resultado |
|---|---|
| reservas sem cliente | **0** |
| cadastros criados | 36 = 31 telefones normais + 5 nomes do balcão |
| telefones ligados | 31 (de 32 distintos; o do balcão fica de fora) |
| telefone do balcão ligado a alguém | **0** |
| Giovana: 3 grafias | **1 cadastro**, 62 reservas |
| Prestare: 4 grafias | **1 cadastro**, 11 reservas |
| Rafael: 2 grafias no mesmo número | **1 cadastro**, 4 reservas |

O número do balcão virou cinco cadastros — Toca (12), Prestare (3), Matheus Toca, Miguel
e Rafael Passos —, exatamente o que o relatório já mostrava na tela desde 29/10.

#### Teste com data: nunca fixa no futuro
`tests/cadastro-de-clientes.test.ts` calcula **a próxima segunda-feira a partir de hoje**.
Uma data fixa passa a ficar no passado com o tempo, e a reserva do site — que tem
antecedência mínima — começa a ser recusada sozinha, sem nada ter quebrado. Já aconteceu
neste projeto (ver `12dcd9e`).

#### O que falta da Fase 14
- **Parte B:** Configurações → Clientes — renomear, **juntar dois cadastros** (o Rafael
  dos dois números) e ligar telefone, com sugestões que nunca juntam sozinhas.
- **Parte C:** o balcão escolhe um cliente **cadastrado** em vez de digitar.
- **No fim:** `cliente_id` vira **obrigatório** no banco, e o `?? telefone` do relatório
  sai junto. Hoje ela aceita nulo porque 20 arquivos de teste criam reserva direto no
  banco; apertar isso agora misturaria a mudança de regra com churn de teste.

### Fase 14, Parte B — o painel de clientes (10/11/2026)
- **O que a migração não conseguia sozinha:** ela acerta os nomes escritos de vários
  jeitos no MESMO telefone. Não tem como saber que o "Rafael dos Passos" de um número é
  o "Rafael Passos" de **outro** número. Ninguém tem — só a equipe. Esta tela é isso.
- **Configurações → Clientes**, com quatro ações:
  - **renomear:** troca o rótulo no relatório. **Não toca em reserva nenhuma** — há
    teste comparando a linha inteira antes e depois;
  - **juntar:** as reservas e os telefones passam para o cadastro escolhido, e o
    absorvido deixa de existir;
  - **separar:** tira um telefone do cadastro e devolve a ele um cadastro próprio, com
    as reservas daquele número;
  - **desligar/religar:** decisão sobre o futuro; o histórico fica e o cliente continua
    no relatório.
- **APAGAR O CADASTRO ABSORVIDO NÃO FERE A REGRA DE "NUNCA EXCLUIR".** Depois da junção
  ele não guarda histórico nenhum: reserva e telefone já mudaram de dono. O que a regra
  protege é o histórico, e ele continua inteiro — embaixo do outro cadastro.
- **JUNTAR ERRADO TEM VOLTA, e é por isso que dá para usar a tela sem medo.** A reserva
  continua guardando o **telefone** dela, então `separarTelefone` devolve o número e as
  reservas dele a um cadastro próprio. Há teste que junta, separa e confere que os dois
  voltaram com as horas certas. Mesmo assim a tela mostra o que vai mudar **antes** de
  confirmar: desfazer dá trabalho.
- **Separar só aparece com dois ou mais números.** Tirar o único telefone de um cadastro
  criaria uma cópia dele sem resolver nada.
- **As sugestões nunca juntam sozinhas** — mesma regra das empresas. Um palpite errado
  viraria faturamento somado na pessoa errada, e ninguém reclamaria, porque o número
  continuaria parecendo certo. Há teste provando que gerar sugestões não muda o
  relatório.
- As sugestões olham **o nome oficial E os nomes escritos nas reservas**: é assim que
  "Rafael dos Passos" encontra "Rafael Passos", que pode não estar no rótulo de nenhum
  dos dois. Palavras genéricas (de/da/cliente/teste/sala…) ficam de fora — juntariam
  gente que não tem nada a ver. Há teste.
- **Juntar N cadastros é feito um a um pela tela**, e não num pedido só: assim uma falha
  no meio não deixa metade do grupo pendurada sem ninguém saber quais entraram.
- A lista do painel usa a **mesma regra de horas do relatório** (cancelada não conta),
  porque dois números que discordam na mesma tela derrubam a confiança no painel
  inteiro. A contagem de reservas conta todas.

### Fase 14, Parte C — o balcão escolhe um cadastro (10/11/2026)
- **A busca da nova reserva passou a olhar o CADASTRO**, e não mais as reservas soltas.
  É a diferença que faz o **Rafael dos dois telefones aparecer UMA vez**, com os dois
  números para a recepção escolher — antes ele aparecia duas, como se fossem duas
  pessoas.
- **A recepção escolhe QUAL telefone usar** quando o cadastro tem mais de um. O sistema
  não decide sozinho porque é o telefone **gravado na reserva** que recebe a confirmação
  e os lembretes.
- **O telefone de balcão sumiu da busca de graça.** Ele nunca entra em
  `telefones_cliente`, então não existe número de balcão para escolher. O que aparece é
  a **pessoa** — "Miguel", sem telefone —, e a tela pede o número dela. O tratamento
  especial que a versão anterior precisava (`soNoTelefoneDeBalcao`) deixou de existir: o
  cadastro resolveu aquilo por desenho, e não por exceção.
- **O momento que fecha o ciclo:** a recepção escolhe o cadastro do Miguel, digita o
  número que acabou de conseguir, e os dois ficam ligados. Da próxima vez aquele
  telefone cai no cadastro dele sozinho. É isso que tira gente do telefone da casa, uma
  por uma, no uso normal — sem mutirão de limpeza.
- **TELEFONE QUE JÁ É DE OUTRO CADASTRO É RECUSADO** (`TelefoneDeOutroCliente`, 422). A
  mensagem diz de quem é o número. Deixar passar ligaria o telefone de alguém ao cliente
  errado — e dali em diante **todas** as reservas daquele número cairiam na conta
  errada, sem ninguém desconfiar. Há teste que tenta e confere que o vínculo antigo
  ficou intacto.
- **Cliente desligado não aparece na escolha.** Desligar é decisão sobre o futuro.
- O campo do telefone usa `telefoneVisivel` para traduzir do formato do banco
  (`+5511900000802`) para o da tela (`(11) 90000-0802`). `formatarEnquantoDigita` cortaria
  no 11º dígito e comeria o DDD, e **o campo pareceria preenchido**. Há teste de ida e
  volta — a armadilha é antiga e continua valendo.

### Fase 14 — FECHADA (10/11/2026)
- **`cliente_id` virou OBRIGATÓRIO no banco.** Quem garante que nenhuma reserva fica sem
  dono deixou de ser a aplicação e passou a ser o PostgreSQL. Ensaiado numa cópia de
  produção: a coluna ficou `NOT NULL`, uma inserção sem cliente é **recusada pelo banco**,
  e os números continuaram os mesmos (192 reservas, 36 cadastros, zero órfãs).
- **O `?? telefone` do relatório morreu junto**, como estava previsto. `chaveDoCliente`
  virou uma linha: o cadastro.
- **Nos testes**, quem cria reserva direto no banco usa `idDoCliente(telefone, nome)`
  (em `tests/apoio/banco.ts`), que chama o mesmo `garantirCliente` da aplicação. Foram
  26 pontos em 19 arquivos. *Tentei primeiro uma extensão do Prisma que preenchia
  sozinha — resolve o runtime mas não os tipos, então não valia a pena: o explícito
  custa o mesmo e aparece.*
- **A limpeza entre testes precisa apagar os cadastros órfãos.** Sem isso o PRIMEIRO
  teste do arquivo decide o nome oficial daquele telefone e todos os seguintes herdam
  esse nome, em vez do que eles gravaram — falha que não tem nada a ver com a regra
  sendo testada.

#### DEFEITO que eu mesmo deixei na Parte B, achado ao fechar
- O gráfico já agrupava pelo **cadastro**, mas o relatório individual ainda filtrava por
  **telefone**. Num cliente com dois números — o Rafael, depois de juntado — o gráfico
  dizia **5 h** e abrir o cliente mostrava **2 h**.
- **Dois números discordando na mesma tela é exatamente a doença que esta fase veio
  curar**, e eu reintroduzi. O teste da Parte B conferia o gráfico depois de juntar e
  nunca abria o detalhe.
- Corrigido: `montarDetalheDoCliente(periodo, clienteId)`, e a rota recebe `?clienteId=`
  no lugar de `?telefone=` e `?nomeCliente=`. O detalhe devolve **todos** os telefones
  do cliente.
- Há teste comparando gráfico e detalhe **depois da junção**. Conferido que ele falha
  antes da correção (dá 2 em vez de 5) e passa depois.
- **A lição:** teste que olha um lado só não pega discordância. Quando duas telas mostram
  a mesma informação, o teste tem de comparar as duas.

#### Marcar telefone de balcão virou AÇÃO SOBRE OS DADOS
- Era uma lente na hora de montar o relatório. Agora **separa de verdade**: cria um
  cadastro por nome, move as reservas e tira o número de `telefones_cliente`.
- É o mesmo que a migração fez com o que já existia. Ter as duas regras no mesmo formato
  importa: se divergissem, o sistema trataria o passado de um jeito e o futuro de outro,
  e **ninguém desconfiaria**, porque cada metade continuaria parecendo certa.
- **DESMARCAR NÃO JUNTA DE VOLTA**, e isso é de propósito: o sistema não tem como saber
  que a Toca e a Prestare eram para ser a mesma pessoa — e não eram. Marcação errada se
  conserta juntando os cadastros em Configurações → Clientes, escolhendo quais.
- Marcar **troca o cadastro da reserva e nada mais nela**: horário, sala, valor, nome e
  telefone ficam intactos. Há teste comparando a linha inteira.

### Controle de horas: o demonstrativo mensal do cliente (11/11/2026)
- **O PROBLEMA, medido na planilha que o dono mandou** (`DEMONSTRATIVO 12 agos a 10 set`,
  da Toca Imobiliária): ela **não tinha uma fórmula sequer**. O "52 horas" e o
  "VALOR TOTAL : R$ 3.033,66" eram **texto digitado**. Somando as linhas da própria
  planilha: **50 horas** e **R$ 3.023,66**. Foram **R$ 70 cobrados a mais**, num
  documento já enviado, e ninguém tinha como perceber.
- Havia ainda um erro de formato escondido: uma célula com formato de hora e o número 4
  solto, que o Excel lê como **4 dias = 96 horas**. Não aparecia porque ninguém somava.
- **AQUI NENHUM TOTAL É DIGITADO.** O sistema soma, **em centavos** — somar reais em
  ponto flutuante acumula diferença. Há teste com três linhas de R$ 33,33 dando R$ 99,99.
- **O único número que a gestão escreve é o total ajustado**, para o caso de
  renegociação. O dono pediu essa saída avisando que é rara, então ela fica num
  "detalhe" fechado, com o valor calculado escrito ao lado — para ninguém usar sem
  perceber de quanto era.

#### O que o documento tem, e por quê
- Segue a planilha de propósito — "Para / Período", tabela de dias, "Valor
  discriminado", "Valor total" — para quem recebe reconhecer o documento de sempre.
- **O período é livre, NÃO é mês fechado:** o ciclo da Toca vai de 10/09 a 10/10, e o
  anterior ia de 12/08 a 10/09. Uma tela de "escolha o mês" não serviria.
- **As horas aparecem por sala E somadas** (pedido do dono: *"pode somar todas as salas,
  mas também mostra separado, porque o cliente também tem essa visualização"*).
- **Cancelada não entra:** hora desmarcada não é hora cobrada.
- **O preço é o COMBINADO COM O CLIENTE** (`clientes.preco_hora_acordado`), e não o da
  tabela da sala: a Toca paga R$ 30 numa sala de R$ 40, então o valor congelado na
  reserva **não serve aqui**. Fica guardado no cliente e vem preenchido na próxima vez.

#### SALVAR CONGELA
Igual ao valor congelado na reserva: a tabela de horas é copiada para o demonstrativo na
emissão. Remarcar uma reserva depois **não muda** o documento que o cliente recebeu. Há
teste que emite, muda a reserva de 2 h para 5 h e confere que o documento continua com 2.

#### Uma biblioteca entrou na stack (pdf-lib)
- Era inevitável: o dono pediu para **mandar o PDF pelo WhatsApp**, e para anexar um
  arquivo é preciso ter o arquivo. A ideia anterior — abrir a tela no formato de
  impressão e deixar o navegador salvar — só produziria o PDF na máquina do operador.
- Escolhida porque **não lê fonte do disco em tempo de execução**. O Dockerfile usa o
  modo standalone do Next, que copia só o que consegue rastrear: biblioteca que abre
  arquivo de fonte na hora de rodar funciona no desenvolvimento e quebra em produção.
  **O `npm run build` foi conferido** antes do commit, por isso.
- A **logo** sai de `public/logotipo-multcoworking-recorte.png` (estava lá desde a Fase 1
  e nunca tinha sido usada). Se o arquivo sumir, o PDF sai com o nome escrito no lugar e
  **não falha** — uma imagem faltando não pode impedir a gestão de cobrar.

#### O envio pelo WhatsApp
- Rota `sendMedia` da Evolution, com o arquivo em **base64 no próprio pedido**: um
  demonstrativo tem nome de cliente e valor pago, e não deve ficar num link que qualquer
  um abra.
- O texto é o **décimo primeiro modelo editável** (`demonstrativo_mensal`), com
  `{{nome}}`, `{{periodo}}`, `{{horas}}` e `{{valor}}`. Entrou pela **migração**, não pelo
  seed. A chave do enum foi numa migração separada, porque o Postgres não deixa usar um
  valor de enum na mesma transação em que ele é criado.
- A tela mostra a **prévia da mensagem já com as variáveis trocadas**, e deixa editar o
  texto ali mesmo — avisando que **vale para todos os demonstrativos**, porque é o mesmo
  modelo de Configurações → Mensagens.
- **MARCA DEPOIS DE MANDAR**, ao contrário das rotinas automáticas. Aqui a ação é de uma
  pessoa, que vê o resultado na tela e tenta de novo se falhar; nas rotinas, marcar
  primeiro evita mandar duas vezes sem ninguém ver.

#### O preço por hora é OPCIONAL (11/11/2026)
- **Visto pelo dono depois do deploy:** o campo de valor por hora era obrigatório — sem
  ele a tela não salvava. *"Se eu não alterar esse valor por hora, ele se mantém no valor
  fixo de cada reserva que foi reservada... Somar no total sem precisar incluir nada
  nesse campo."*
- **Dois caminhos, e o normal é o segundo:**
  - **com** preço combinado: horas × preço. É a Toca, que paga R$ 30 numa sala de R$ 40;
  - **em branco** (o padrão): o documento soma o **valor já congelado em cada reserva** —
    o que o cliente foi cobrado no dia. Nenhum número precisa ser digitado.
- **Nunca um recálculo pela tabela de hoje.** O valor sai da coluna `valor` da reserva,
  que já viaja dentro de `itens` na emissão. Há teste que **dobra o preço da sala** e
  confere que o documento não se mexe: um mês já fechado não pode mudar sozinho quando a
  equipe reajusta preço no painel. Mesma regra do faturamento do relatório.
- O campo virou **"Preço especial por hora (opcional)"**: o nome antigo ("Valor por
  hora") parecia o valor que o sistema ia usar, quando na verdade é a **exceção** de quem
  tem preço negociado.
- **Salvar com o campo vazio NÃO apaga o preço combinado já cadastrado** no cliente.
  Gravar nulo ali tiraria em silêncio o preço negociado da equipe, e o mês seguinte
  sairia pela tabela da sala. Há teste.
- A coluna `valor_hora` virou **opcional no banco** (migração
  `20261111300000_valor_hora_opcional`). **Os demonstrativos já emitidos não mudam:**
  todos têm preço gravado, e com preço gravado a conta continua sendo horas × preço.
- No PDF a linha discriminada muda de texto nos dois casos: *"Horas · 50 h × R$ 30,00"*
  ou *"Horas · 50 h · valor de cada reserva"* — para o cliente não procurar uma
  multiplicação que não existe.

#### O que o sistema NÃO tem, e o dono precisa saber
- **O histórico anterior a outubro não existe.** No período da planilha (10/09 a 10/10),
  o sistema só tem as reservas da Toca **a partir de 05/10** — e de 05/10 em diante elas
  batem quase exatamente com a planilha (5 h, 1 h, 4,5 h). Antes disso a equipe não
  lançava. Demonstrativo de período antigo sai com a tabela incompleta.
- **As reservas da Toca não estão marcadas com a empresa.** O agrupamento aqui é pelo
  **cadastro do cliente**, que funciona; mas o relatório por empresa continua sem elas.
- **O e-mail é o destino certo, e ainda não existe.** Palavra do dono: *"o email
  específico da equipe financeira da Toca receberia, e não enviar para algum número de
  algum funcionário da Toca por WhatsApp"*. Por enquanto a gestão **baixa o PDF e envia
  por e-mail à mão**. O envio automático por e-mail é o próximo passo.

#### O demonstrativo NÃO trata horas incluídas no plano (12/11/2026)
- **Levantei isto como possível erro de cobrança e o dono confirmou que está certo.**
  Fica registrado para ninguém "consertar" depois achando que faltou algo.
- O mensalista tem uma cota de horas de sala na mensalidade (varia por cliente — 10,
  15). **O demonstrativo não desconta essa cota:** ele é o documento das **horas
  extras** e do **empório**, as duas coisas que ficam fora da mensalidade. Palavra do
  dono: *"o demonstrativo só foca em reservas, ou seja, horas extras e o valor do
  empório. Ele não foca em horas incluídas."*
- **A mensalidade também fica fora do sistema** — nem valor, nem dia de vencimento.
  Motivo da recepcionista: *"eles vão pagar automático, não precisa de cobrança"*. Só
  um ou dois pedem nota ou boleto, e ela resolve na mão.
- Consequência a lembrar: **o campo "Preço especial por hora" é o preço da hora
  extra.** Para quem não é mensalista dá no mesmo, porque todas as horas dele são
  cobradas.

#### Documento enviado não se reescreve, e excluir não existe (12/11/2026)
- **Pedido do dono:** *"nem nessa linha aí do controle de horas devia ter a opção de
  excluir documentos enviados"*.
- **Excluir nunca existiu:** não há rota que apague um demonstrativo, mesma regra de
  salas, empresas, áreas de atuação e clientes.
- **Mas "Salvar de novo" era a mesma coisa com outro nome**, e isso era um defeito meu:
  depois de enviado, a equipe podia mudar período e valores e regravar em cima — e o
  que estava guardado deixava de bater com o que o cliente tinha na mão, sem ninguém
  perceber. Uma nota de cobrança que pode ser reescrita depois de enviada perde a
  serventia de ser prova. É a doença da planilha voltando por outra porta.
- **Agora:** demonstrativo com `enviadoEm` preenchido é recusado no servidor
  (`JA_ENVIADO`), e a tela avisa antes, para a equipe não preencher tudo à toa.
- **Corrigir é emitir um documento NOVO** para o mesmo período. O antigo fica como
  registro do que foi enviado. **Antes de enviar, regravar continua liberado** — a
  equipe mexe à vontade até mandar.
- Três testes: a recusa (conferindo que a linha ficou **intacta**, não só que a
  mensagem apareceu), a regravação ainda valendo antes do envio, e a emissão de um
  segundo documento com o primeiro continuando na lista.

### Fase 15 — Empório: plano aprovado em 12/11/2026 (ainda NÃO construído)
> Veio de uma ligação do dono com a recepcionista, perguntando como funciona de
> verdade. Registrado aqui antes de construir: plano que não entra neste arquivo não
> existe (lição da Fase 14).

- **O empório já é cobrado hoje, digitado à mão.** As "Outras linhas" do controle de
  horas existem justamente para isso — o comentário no código diz "posições, empório,
  impressões". Alguém soma a ficha física e digita um valor. É o mesmo risco da
  planilha: total digitado, sem conferência.
- **NÃO EXISTE COMANDA.** Duas formas de fechar, e só essas duas:
  - **paga na hora**, com a forma de pagamento;
  - **acumula e paga junto com a mensalidade** (o mensalista fecha no dia dele).
- **A FICHA FÍSICA CONTINUA.** O cliente escreve nela, com a mão: **nome, sala, forma
  de pagamento, produto e horário**. A recepcionista lê no dia seguinte e lança no
  sistema. O lançamento guarda **a data e a hora do consumo, não as do lançamento** —
  carimbar a hora do lançamento faria o relatório dizer que todo mundo consome no fim
  do dia.
- **O lançamento usa a BUSCA DE CLIENTE CADASTRADO** da Fase 14, nunca um campo de nome
  livre. A recepcionista disse por que sem eu perguntar: *"pego o sobrenome para não
  ficar tipo Matheus da Toca, Matheus Vitullo"*. Nome solto aqui recriaria a bagunça dos
  44 nomes dentro do empório.
- **Estoque por MOVIMENTO, nunca por um número solto:** toda entrada e toda saída é uma
  linha. Assim dá para responder "por que o estoque está em 3?" — um número que alguém
  edita não responde nada.
- **Reposição registra só a QUANTIDADE**, não o custo (decisão do dono). Consequência
  aceita: o sistema controla o estoque mas não sabe a margem do empório.
- **Produtos: criar, editar, desligar. NUNCA excluir** — mesma regra de salas, empresas
  e áreas de atuação; apagar tiraria o histórico de vendas em silêncio.
- **A versão em que o próprio CLIENTE registra o consumo entra SÓ NA PRÉVIA**, atrás da
  variável `AMBIENTE="previa"`. O dono quer mostrá-la, mas não quer em produção agora:
  *"não é todo mundo que vai escanear QR code"*. Em produção a tela simplesmente não
  existe; no dia em que ele aprovar, é uma linha para liberar.
- **O que fecha o ciclo:** o consumo acumulado do mensalista entra sozinho no controle
  de horas, em vez de alguém somar a ficha e digitar um valor.

### Fase 15, Parte D — as telas do empório (17/11/2026)
- **O motor estava pronto desde 16/11 e invisível.** Quem abrisse a prévia não via
  empório nenhum: tudo existia por dentro, com rota e teste, e sem tela não existe para
  quem precisa aprovar.
- **Quatro telas, e cada uma é um item da barra lateral** (`/admin/emporio?aba=…`),
  na ordem da frequência de uso: **Lançar consumo** (várias vezes por dia), **Contagem
  do dia** (uma vez por dia), **Produtos** (quase nunca) e **Movimentos** (quando um
  número não bate). Mesma decisão da Fase 17: o dono quis tudo visível na lateral, e
  esconder quatro destinos atrás de um cartão foi exatamente o que ele reclamou.
- **A garantia do compilador foi copiada de Configurações:** `Record<AbaDoEmporio, …>`.
  **Conferido removendo a aba "contagem" de propósito:** `tsc` recusa com "Property
  'contagem' is missing". Item de menu que leva a tela em branco não dá erro nenhum em
  tempo de execução.

#### A regra de "qual item acende" deixou de citar a tela por escrito
- Até aqui `estaAceso` comparava com `"/admin/configuracoes"` escrito no código. Com a
  **segunda** tela de abas, isso quebra de um jeito silencioso: nada impede duas abas
  de telas diferentes de terem o mesmo nome, e a comparação por nome de aba acenderia
  **duas** linhas do menu ao mesmo tempo.
- Agora o endereço sai do **próprio item** (`item.tela`), e `ItemDoMenu` virou uma
  **união de três formatos** — item simples, de Configurações, do Empório. Isso preserva
  o tipo da aba de cada tela: com um `aba: string` genérico, a tela de Configurações
  voltaria a aceitar uma aba que não existe nela.
- **O teste que existia pegou a mudança na hora** (ele comparava com o endereço escrito
  à mão) — foi por isso que ele existia. Três testes novos: aba do Empório não acende
  item de Configurações e vice-versa, a aba padrão de cada tela, e o teto de um item
  aceso por tela.

#### As decisões de tela, e o motivo de cada uma
- **O produto é escolhido numa grade com FOTO**, não num seletor de texto: foi pedido do
  dono (*"tem ali a imagem do produto existente hoje aqui de cada produto"*), e a
  recepcionista reconhece a embalagem mais rápido do que lê trinta nomes numa lista.
  Produto sem foto mostra a inicial, nunca um buraco.
- **Preço zero aparece como "cortesia"**, e não como "R$ 0,00": os doze botões da máquina
  de café são de graça e existem porque a máquina conta o consumo. "R$ 0,00" pareceria
  cadastro pela metade.
- **A tela mostra a PRÉVIA do total (`3× Kit Kat = R$ 19,50`), e só prévia.** Quem
  multiplica é o servidor — a rota não aceita total. A prévia existe para a
  recepcionista comparar com o papel **antes** de salvar, que é justamente a conferência
  que não existia quando alguém somava a ficha de cabeça.
- **Toda conta de dinheiro na tela passa por CENTAVOS** (`centavosDe`, `totalVisivel`).
  O total do dia soma dezenas de linhas; em ponto flutuante acumularia diferença, e a
  tela discordaria do servidor, que já soma em centavos.
- **Depois de lançar, o cliente e o dia FICAM; produto, hora e quantidade voltam ao
  início.** A ficha costuma ter várias linhas da mesma pessoa no mesmo dia, e limpar
  tudo obrigaria a procurar o cliente de novo a cada linha.
- **A lista do dia fica embaixo do formulário**, com o total. É a conferência contra a
  parede: o que está no papel e não está ali, falta lançar. A ficha de papel **não tem
  total** — este é o número que ninguém calculava.
- **O estoque é recarregado do servidor depois de cada lançamento**, em vez de recalculado
  na tela. Dois lugares fazendo a mesma conta é como começam dois números que discordam.
- **"hoje" VEM DO SERVIDOR** (`dataLocalDe` na página), nunca de `new Date()` no
  navegador. É o valor inicial e o teto dos campos de data; com o navegador do operador
  em outro fuso, a tela ofereceria um dia que o servidor recusa por estar no futuro — e
  a pessoa não teria como entender o erro.
- **Na contagem, a diferença aparece AO LADO do campo enquanto a pessoa digita**, e não
  só depois de gravar: ela vê o "faltaram 3" com a ficha ainda na mão. Depois de fechar
  a tela não há mais como conferir de onde veio.
- **Leitura de contador menor que a anterior é avisada na TELA, antes de gravar.** O
  servidor recusa de todo jeito, mas levar a recusa depois de preencher trinta linhas
  faria a equipe perder o trabalho. A mensagem diz qual foi a leitura anterior.
- **Campo em branco na contagem não é zero, é "não contei"** — e a tela diz isso por
  escrito. Tratar branco como zero geraria um ajuste enorme e falso.
- **Em Movimentos só entram REPOSIÇÃO e PERDA.** VENDA não tem botão: ela nasce do
  lançamento do consumo, que grava de quem foi. Vender por ali criaria saída de estoque
  sem dono, e o empório pararia de bater com o que foi cobrado.
- **Estoque negativo é explicado na tela** ("falta lançar reposição"), não escondido.
  Sem a explicação a equipe acharia que o número quebrou e pararia de confiar nele.
- **Reordenar produto é por BOTÃO, não arrastando** — a recepção mexe no tablet, e
  arrastar não funciona pelo teclado. Mesma decisão das fotos das salas.

#### O defeito de teste que apareceu ao rodar a suíte (17/11/2026)
- Dez testes de `tests/consumo-emporio.test.ts` ficaram vermelhos **sem ninguém ter
  mexido neles**. A causa: eles lançavam consumo **"hoje às 10:00"**, e o motor recusa
  consumo no futuro. Às **9h06 de São Paulo**, 10:00 de hoje É futuro.
- **A suíte passava de tarde e falhava de manhã.** É a mesma família do defeito já
  registrado aqui ("teste com data: nunca fixa no futuro"), um nível mais fino: não é a
  data que fica no futuro, é a **hora dentro do dia de hoje**.
- **A regra:** em teste de consumo e de reserva lançada pelo balcão, o dia de referência
  é **ontem** — que é também a verdade do negócio (a ficha é lida no dia seguinte).
  Nenhum teste deve depender da hora em que a suíte roda.
- A contagem diária **não tem esse problema**: ali a conferência é por dia, não por
  hora, e o horário é só texto guardado como está no papel.

### Fase 16 — Financeiro: ESCOPO REABERTO E AMPLIADO (17/11/2026)

> **Isto substitui a decisão de 12/11/2026** ("só entradas, despesa depois"). O dono
> reabriu de propósito, depois de eu reler com ele o chat que originou a versão 2.0.
> Fica registrado como mudança de regra, e não como exceção aberta por engano.

#### O que o chat original pedia, e o que dele se aproveita
- O chat era sobre **onde hospedar** um sistema preso noutra plataforma: Google Drive,
  Cloudflare, Supabase, VPS, Docker, "sem login". **Quase nada disso se aplica** — aqui
  o código é do dono no GitHub, roda no VPS dele com Docker, e o painel **tem login**,
  que é o certo para uma tela que a equipe toda usa.
- **O que importa são os cinco módulos financeiros**: lançamentos, fluxo de caixa, DRE,
  painel e relatórios. E a observação que o próprio dono fez naquele chat, que virou a
  Fase 15: *"a parte financeira tem que ter, mas também o controle de bebidas e
  comidas… quem pediu, quanto pagou, a forma de pagamento e o controle de estoque"*.
- **A DIFERENÇA DE TAMANHO que ninguém tinha notado:** aquele chat falava de **16 salas
  com mensalidade** e ~R$ 400 mil/ano. O sistema cuida de **3 salas por hora**. Os
  espaços de locação mensal — de onde vem a maior parte do dinheiro — **o sistema nunca
  viu**. É isso que muda o tamanho desta fase.

#### As cinco decisões do dono (17/11/2026)
| Pergunta | Resposta |
|---|---|
| Tamanho do financeiro | **o caixa INTEIRO** do coworking: entradas e saídas |
| Mensalidades | **entram, com controle de atraso** (inadimplência) |
| DRE | **fica para depois** — sem meses de despesa lançada sairia vazia |
| Espaços mensais | **cadastrados um por um**, para ver receita e ocupação de cada |
| Cota de horas do plano | **o sistema passa a controlar e avisar quando passar** |

**Três decisões antigas caem com isso, e ficam registradas como substituídas:**
- "Fase 16 = só entradas, despesa fica para depois" → **entra despesa agora**;
- "a mensalidade fica fora do sistema, nem valor nem dia de vencimento" (motivo da
  recepcionista: *"eles pagam automático, não precisa de cobrança"*) → **entra com
  valor, vencimento e atraso**;
- "o demonstrativo NÃO trata horas incluídas no plano" → **passa a descontar a cota e
  cobrar só o excedente**, que é o que a gestão faz hoje de cabeça.

#### O PRINCÍPIO DA EDIÇÃO MANUAL (pergunta do dono, vale para o sistema todo)
> *"entrada e saída vão poder ser editáveis manualmente, né? Tudo vai poder ser
> editável? Porque seria ideal."*

**A regra, em uma linha: tudo que a equipe digita, a equipe corrige. O que o sistema
calcula, corrige-se na origem. O que já foi entregue ao cliente, não se reescreve —
refaz-se.**

- **Livremente editável e apagável** (com motivo obrigatório e registro em Histórico de
  ações, igual à exclusão de reserva): lançamento feito à mão, categorias, fornecedores,
  espaços, contrato do mensalista, saldo inicial. Erro de digitação é normal, e travar
  a correção só faria a equipe parar de usar.
- **O que vem automático (reserva, consumo do empório) edita-se NA ORIGEM.** O
  lançamento é um **espelho** da reserva; editar o espelho faria o financeiro mostrar um
  valor e o relatório outro — exatamente a doença da planilha da Toca, onde o total
  digitado dizia R$ 3.033 e as linhas somavam R$ 3.023. **Saída de emergência:
  "desvincular"** — o lançamento solta da reserva, vira manual e fica editável, com
  registro de quem desvinculou. Nada fica trancado para sempre; só não se solta sem
  perceber.
- **As duas exceções de verdade:** demonstrativo já **enviado** (pedido do dono, regra
  de 12/11) e **valor congelado** em reserva antiga. Reajuste de preço vale para o
  futuro; se retroagisse, o faturamento do mês passado mudaria sozinho e nenhum
  relatório fechado seria confiável. **Vale igual para a mensalidade:** aumentar o
  contrato vale do próximo mês; as cobranças já geradas ficam com o valor que era.

#### O plano aprovado, em cinco partes
- **A — a fundação do lançamento.** Categorias de receita e despesa (nascem pela
  migração com as 13 que o chat listou: aluguel, energia, água, internet, limpeza,
  manutenção, funcionários, contabilidade, impostos, marketing, material, taxa de
  cartão), fornecedores, e o lançamento com data, descrição, quem, categoria, forma de
  pagamento, valor, vencimento e status.
  - **"ATRASADO" NÃO É GRAVADO, É CALCULADO** — é pendente cujo vencimento já passou.
    Gravado, dependeria de uma rotina rodar, e na prévia `CRON_ATIVO="false"`: nada
    ficaria atrasado e pareceria defeito.
  - Valor em **centavos**, como em todo o resto.
- **B — as entradas que o sistema já sabe.** Reserva e consumo do empório viram
  lançamento sozinhos, apontando para a origem em vez de serem digitados de novo.
- **C — espaços e mensalidades.** Os espaços mensais vão numa **lista própria, separada
  da tabela `salas`**: entrando ali, apareceriam no site público para qualquer um
  reservar, na agenda e nos relatórios de reserva — a Fase 16 estragaria o que já
  funciona. Contrato com valor, dia de vencimento, cota de horas, início e fim. A
  geração da cobrança do mês é **idempotente** (marcar primeiro, igual aos lembretes):
  gerar duas vezes criaria cobrança dobrada.
- **D — a cota de horas no demonstrativo.** Separa o que está dentro da mensalidade do
  que é hora extra. Os documentos **já emitidos não mudam** — já são congelados.
- **E — fluxo de caixa e painel.** Saldo inicial, realizado, saldo do mês, contas a
  receber e a pagar, projeção, lucro, margem, inadimplência e comparação com o mês
  anterior.

#### O que fica FORA, de propósito
- **DRE** — decisão do dono de 17/11.
- **Documentos por cliente** (contrato, comprovante, nota fiscal) — o chat pedia, no
  Google Drive. Não foi pedido agora; dá para fazer depois no Cloudinary que já existe.
- **Backup automático em nuvem** — é configuração do EasyPanel, não código. Hoje está
  documentado como passo manual em `docs/deploy.md`.
- **Ícone na tela de início do celular** (abrir em tela cheia, sem barra de endereço).
  O dono quis: *"eu também quero que você faça isso depois sim"*. **Fica para o fim da
  Fase 16.** Serve iPhone **e Android** — no Android o Chrome oferece sozinho e a
  notificação funciona, no iPhone não. **Sem funcionamento offline, de propósito:** o
  sistema mostraria uma agenda velha guardada no aparelho e alguém reservaria em cima de
  horário ocupado. Risco grande para ganho nenhum.

### Fase 16, Parte A — construída em 17/11/2026
- **O que entrou:** três tabelas (`categorias_financeiras`, `fornecedores`,
  `lancamentos`), o motor `src/lib/financeiro.ts`, sete rotas e a tela
  `/admin/financeiro` com três abas — **Contas**, **Categorias** e
  **Fornecedores**, cada uma como item da barra lateral. O menu foi a **22 itens**.
- **As 18 categorias entram pela MIGRAÇÃO** (14 de saída + 4 de entrada), não pelo
  seed: o deploy roda `migrate deploy` e não roda o seed, e categoria só no seed
  deixaria a tela de lançamento sem opção nenhuma em produção. Há teste conferindo
  que as que o dono listou existem, pelo nome interno.
- A migração **não religa nenhuma linha existente** — só cria tabelas vazias e enche
  a de categorias. Por isso **não precisou do ensaio numa cópia de produção** que a
  Fase 14 exigiu; a regra do ensaio continua valendo para migração que mexe no que
  já está gravado.

#### AS DUAS DECISÕES QUE EXPLICAM O RESTO
1. **O SINAL NUNCA ESTÁ NO VALOR.** O valor é sempre positivo, com trava no banco
   (`lancamento_valor_positivo`), e quem diz o lado é o **tipo da CATEGORIA**. Um
   valor negativo gravado abriria a porta para uma "entrada de −200" subtraindo do
   caixa, e a linha continuaria parecendo certa na lista. O sinal é escrito **na
   leitura** (`− R$ 430,25`), nunca no dado.
2. **NÃO EXISTE COLUNA DE SITUAÇÃO.** "Pago", "pendente" e "atrasado" saem de duas
   datas: vencimento e pagamento. Uma coluna de status precisaria de rotina
   virando-a todo dia, e com `CRON_ATIVO="false"` — como na prévia — **nada ficaria
   atrasado nunca**, o que pareceria defeito sem dar erro em lugar nenhum. Pior: a
   coluna poderia discordar da data de vencimento ao lado dela na mesma tela.

#### Outras decisões, e o motivo de cada uma
- **O TIPO DA CATEGORIA NUNCA MUDA**, e não há tela para isso: virar o lado
  inverteria o sinal de todo lançamento que aponta para ela — meses de caixa
  mudariam de lado de uma vez, e cada linha continuaria parecendo certa. Para trocar
  o lado, cadastra-se outra.
- **Renomear categoria troca o rótulo também nos lançamentos antigos**, e isso é o
  desejado: eles apontam para a categoria e não guardam o texto. Há teste comparando
  **a linha inteira** do lançamento antes e depois — renomear não é gancho para mexer
  em lançamento nenhum.
- **A última categoria ativa de um lado não se desliga.** Sem nenhuma escolhível,
  ninguém consegue lançar daquele lado, e o erro apareceria como "escolha a
  categoria" numa lista vazia. Mesma regra da última área de atuação. Há teste que
  confere também que ela **continua ligada** depois da recusa.
- **Categoria e fornecedor desligados recusam lançamento NOVO**, mas os antigos deles
  continuam editáveis — sem essa ressalva, corrigir o valor de uma despesa antiga
  ficaria impossível depois de a equipe desligar a categoria, e a mensagem falaria de
  categoria, que não é o que a pessoa está tentando mudar. Há teste.
- **Cliente e fornecedor juntos é recusado**, na aplicação e no banco: ou o dinheiro
  veio de um cliente, ou foi para um fornecedor. A conferência olha o lançamento
  **como ele ficaria**, não só o que veio na mudança — trocar só o cliente, numa linha
  que já tem fornecedor, continua sendo os dois juntos.
- **Fornecedor é separado de cliente** de propósito: cliente é quem PAGA ao coworking.
  Misturar faria a empresa de limpeza aparecer no relatório de clientes.
- **"Contas do mês" e "Caixa do mês" são duas visões, não um filtro.** Uma conta de
  outubro paga em novembro é **despesa de outubro e caixa de novembro**; misturar daria
  um número que não bate com nenhuma das duas e seria impossível explicar o saldo.
  Na visão de caixa, o que nunca foi pago não entra. Há teste nos dois sentidos.
- **O resumo é somado NO SERVIDOR, em centavos**, e a tela só formata. Duas somas do
  mesmo número em lugares diferentes é como começam dois valores que discordam na
  mesma tela. Há teste com três de R$ 33,33 dando R$ 99,99.
- **"Já foi paga" é uma caixa de marcar, não um campo de data sempre visível.** A
  maioria das contas é lançada ANTES de pagar; data sempre à vista faria a equipe
  preenchê-la por reflexo, passando a dizer que pagou o que não pagou.
- **"Paguei" é ação própria**, e não "editar a data": é o que a equipe faz dezenas de
  vezes por mês. **Desmarcar existe** porque marcar errado acontece, e devolve a linha
  a pendente (ou atrasada) sem tocar em mais nada.
- **O vencimento é coluna DATE e lido em UTC, de propósito.** Lido com a regra de fuso
  de São Paulo voltaria **um dia** (meia-noite UTC é 21h do dia anterior aqui), e todo
  vencimento apareceria um dia mais cedo. Há teste de ida e volta.
- **"hoje" vem do SERVIDOR**, no relógio de São Paulo: é ele que decide o que está
  atrasado, qual mês abrir e que data propor no pagamento.
- **Excluir exige MOTIVO** e grava o retrato da linha em `acoes_registradas`
  (`LANCAMENTO_EXCLUIDO`), na mesma transação. O resumo é **congelado** — a linha não
  existirá mais para ser consultada. O valor de enum novo foi numa **migração
  separada**: o Postgres não deixa usar um valor de enum na mesma transação em que ele
  nasce.
- **Excluir não existe para categoria nem para fornecedor** — desliga-se, mesma regra
  de salas, empresas, áreas de atuação e clientes. As chaves são `ON DELETE RESTRICT`,
  e há teste provando que o banco recusa.

#### O DEFEITO DO BUILD que isto revelou, e que já estava lá
- O `next build` falhou com *"`statusDoEmporio` is not a valid Route export field"*.
  Um `route.ts` do Next 15 **só pode exportar os métodos HTTP** e alguns campos de
  configuração; qualquer outra exportação derruba o build.
- **O erro já existia nas rotas do empório desde 16/11** — eu copiei o padrão para o
  financeiro e ele apareceu. **Nem o `tsc` nem o lint acusam**: só o `next build`.
- Os dois ajudantes foram para `status.ts` ao lado das rotas (mesmo lugar e mesma
  razão de `operador.ts`). **A regra: `route.ts` não exporta nada além dos métodos
  HTTP.**
- **Honestidade sobre o porquê:** builds anteriores de hoje passaram com a exportação
  do empório no lugar, e eu não sei explicar o que mudou. O que importa é que a
  exportação é inválida pela mensagem do próprio Next, agora falha de forma
  consistente, e o lugar novo é o certo de qualquer jeito.

#### O teste do menu mudou de forma por desatualização, não por defeito
- Ele listava `/admin/configuracoes` e `/admin/emporio` **escritos à mão**, e a
  TERCEIRA tela com abas o derrubou sem haver defeito nenhum.
- Agora a lista sai de **`telasComAbas()`**, e as regras (um item aceso por tela, a
  aba padrão de cada uma, nenhum vazamento entre telas) valem também **para a tela
  com abas que ainda não existe**. 15 testes.
- A garantia do compilador foi conferida de novo: removendo a aba "fornecedores" de
  propósito, `tsc` recusa com *"Property 'fornecedores' is missing"*.

#### O QR code do empório ficou PARADO, e o visual da shark ficou sem destino
- Palavra do dono (17/11): *"provavelmente a gente não vai usar aquela parte de QR
  code para a pessoa fazer a compra ali. Vai ser ainda continuar no papel físico."*
- Consequência que precisa ficar registrada: **a referência visual da shark22**
  (elementos gráficos/3D dos produtos) era justificada pela **tela do cliente**. Sem
  ela, aquele visual **não tem onde morar** — a tela da recepcionista é ferramenta de
  trabalho, e enfeite ali atrapalharia quem lança trinta linhas.
- **Fica em aberto, por decisão do dono**, com a pergunta não respondida: se um dia
  voltar, é vitrine no site público ou tela do cliente? Registrado para não virar
  tarefa órfã que alguém "conserta" sem saber para quê.

### Fase 16, Parte B — o lançamento espelha a origem (17/11/2026)

#### A PERGUNTA DO DONO QUE MUDOU O DESENHO
Eu propus três caminhos para a reserva virar entrada no caixa. Ele respondeu:
*"seria interessante a primeira opção, mas como que o sistema iria saber que tá
pago? Aí seria fácil colocar um botão ali que é colocado manualmente quando
recebeu, é isso?"*

**Ele estava certo, e as duas primeiras opções não eram rivais — eram dois
dinheiros diferentes:**

| Quem | Como paga | Onde fica o botão |
|---|---|---|
| **Mensalista** | um Pix por mês, pelo demonstrativo | na mensalidade/demonstrativo (Parte C/D) |
| **Cliente de passagem** | no balcão, na hora | na **reserva**, na agenda — "Recebi no balcão" |
| **Empório pago na hora** | na hora, com forma de pagamento | **nenhum** — o sistema já sabe |

#### O QUE ESTA PARTE RECUSA FAZER, e é o ponto mais importante dela
- **A reserva NÃO vira lançamento por existir.** O mensalista paga as horas dele
  no demonstrativo, no fim do ciclo. Se cada reserva virasse entrada, as mesmas
  horas entrariam **duas vezes** no caixa — uma como reserva, outra como
  mensalidade — e **cada linha continuaria parecendo certa**. Ninguém descobriria
  olhando a tela. Há teste: criar reserva não cria linha nenhuma.
- **O consumo `NA_MENSALIDADE` não vira lançamento:** ele vai no demonstrativo.
  Cobrar no caixa também seria cobrar duas vezes pela mesma barrinha.
- **Nada no sistema registra que uma reserva foi paga** — conferido: não há esse
  campo na reserva nem no demonstrativo (ele só sabe que foi *enviado*). Então
  qualquer automatismo aqui seria suposição minha, não informação.
- O que entra sozinho é só o que o sistema **sabe** que foi pago: o consumo
  `NA_HORA`, onde a própria recepcionista informou a forma de pagamento. Isso é
  confirmação, não suposição.

#### O EMPÓRIO É UMA LINHA POR DIA E POR FORMA, não uma por barrinha
- Uma linha por consumo daria **~150 linhas de empório por mês**, afogando as ~20
  contas de verdade. E o dinheiro não chega assim: chega como **um comprovante de
  Pix do dia**. O detalhe item a item fica na tela do empório.
- **Formas diferentes, linhas diferentes:** o Pix do dia é um comprovante, o
  dinheiro da gaveta é outro, e juntar os dois esconderia de onde veio. A
  unicidade é do índice, com `COALESCE` na forma — no Postgres dois NULOs não
  colidem num índice único, e sem isso cada sincronização criaria mais uma linha
  "sem forma".
- **A sincronização RECALCULA o dia, não soma o que chegou agora.** Rodar duas
  vezes não dobra nada, e lançar o quinto consumo dá o mesmo resultado que lançar
  os cinco de uma vez. É a mesma escolha da contagem do estoque e pela mesma
  razão: um acumulador erra para sempre se rodar duas vezes; um recálculo se
  autocorrige. Há teste sincronizando duas vezes.
- **Cortesia não gera linha** (os doze cafés de graça): uma linha de R$ 0,00 só
  sujaria o caixa, e o banco recusaria pela trava de valor positivo.

#### A FALHA DA SINCRONIZAÇÃO NÃO DERRUBA O CONSUMO
- Ela roda **fora** da transação do consumo e a falha é **engolida**. O consumo é
  a verdade (está escrito na ficha da parede) e a linha do caixa é derivada dele:
  derrubar o lançamento porque a linha derivada falhou faria a recepcionista
  perder o que digitou, com a ficha na mão.
- **O risco que sobra, dito por inteiro:** um dia com UM consumo só cuja
  sincronização falhou fica fora do caixa até alguém lançar outro consumo no
  mesmo dia. Em troca, nenhum consumo é perdido — que é o lado certo de errar.
  **Há dois testes:** um prova que o consumo sobrevive à falha; o outro prova que
  o dia volta **inteiro** no próximo lançamento (os três consumos, não só o
  último).

#### As outras decisões
- **Dois cliques em "Recebi" não dobram o dinheiro:** o índice único do banco
  recusaria, mas a segunda chamada **devolve a linha que existe** — a
  recepcionista clicou duas vezes e não precisa ver erro nenhum.
- **Reserva cancelada é recusada:** o caixa passaria a mostrar dinheiro de algo
  que não aconteceu. Se o cliente pagou e desmarcou, a equipe lança à mão
  explicando o caso — a mensagem diz isso.
- **O valor é o CONGELADO na reserva**, nunca um recálculo: o preço da sala pode
  ter mudado, e o cliente pagou o que estava gravado.
- **Vence no dia da reserva, pago no dia do recebimento.** É a verdade das duas
  datas, e é o que faz a visão de caixa bater com o extrato.
- **A chave da reserva é `ON DELETE SET NULL`, não RESTRICT.** A reserva pode ser
  excluída (com evidência, desde 13/11); levando o lançamento junto, o dinheiro
  que entrou no caixa desapareceria dele e **o caixa de um mês fechado mudaria
  sozinho**. Solto, o lançamento fica de pé e vira manual. Há teste.
- **A categoria automática é usada MESMO DESLIGADA.** "Desligar" é decisão sobre o
  que a equipe *escolhe* num lançamento manual; a automática não é escolha.
  Recusar o recebimento porque alguém desligou a categoria perderia o registro de
  dinheiro que entrou — e o erro apareceria como "categoria desligada" na agenda,
  onde ninguém ligaria uma coisa à outra.
- **Desfazer o recebimento apaga a linha e REGISTRA a ação**, com motivo escrito
  pelo próprio sistema ("recebimento desfeito na agenda"): aqui o "por quê" é a
  ação em si, e pedir texto a cada clique faria a equipe escrever "a" para passar
  da tela. A evidência continua existindo, que é o que importa.
- **A tela não deixa editar linha automática**, e explica onde se corrige. Editar
  o espelho faria o financeiro mostrar um valor e o relatório outro — a doença da
  planilha da Toca. A etiqueta "da agenda" / "do empório" existe para a pessoa
  não tentar.
- **"Desvincular" existe só para a linha de RESERVA**, e isso não é preguiça: a do
  empório é **recalculada** a cada consumo do dia, então soltá-la não a tornaria
  editável de verdade — o próximo consumo criaria outra linha ao lado e **o
  dinheiro do dia apareceria duas vezes**. A recusa explica isso. Há teste.
- O lançamento espelha **uma origem, ou nenhuma**: trava no banco
  (`lancamento_uma_origem_so`). As duas preenchidas não significam nada, e a tela
  não saberia o que mostrar.
- **18 testes**, e o último é o cenário completo de um dia: reserva recebida
  (R$ 40) + empório na hora (R$ 13) + empório na mensalidade (R$ 20, fora) +
  reserva de mensalista sem recebimento (R$ 40, fora). O caixa tem de dar
  **R$ 53, e não R$ 113**.

### Fase 16, Parte C — espaços mensais e mensalidades (17/11/2026)

#### O QUE ELA TRAZ PARA DENTRO DO SISTEMA
As **salas privativas alugadas por MÊS** — de onde vem a maior parte do dinheiro
do coworking, e que o sistema nunca viu: ele cuidava das 3 salas alugadas por
HORA. É a diferença de tamanho que eu só notei relendo o chat original com o
dono (*16 salas, ~R$ 400 mil/ano*).

E ela responde a pergunta dele — *"como que o sistema iria saber que tá
pago?"* — do jeito que o dinheiro chega: **o contrato diz QUANTO e QUANDO, a
cobrança do mês nasce dele PENDENTE, e alguém marca "Recebi" quando o Pix
cai.** Um Pix por mês, uma linha por mês.

#### OS ESPAÇOS NÃO ENTRAM NA TABELA `salas`, e isto é o ponto
`salas` é a tabela da **AGENDA**. Uma linha ali aparece no site público para
qualquer um reservar por hora, entra na grade de disponibilidade, nos
relatórios de reserva e nas travas de sobreposição. Pondo as privativas lá,
**um cliente poderia reservar por hora a sala que outro aluga por mês** — a
Fase 16 estragaria o que já funciona. Há teste: criar espaço não cria sala, e
as três salas continuam idênticas.

- **"Ocupado" é sobre HOJE**, não sobre existir contrato: um espaço cujo
  contrato terminou em março está **livre**, e mostrá-lo ocupado faria a equipe
  deixar de alugá-lo. Quem decide é o servidor, no relógio de São Paulo.
- **Espaço com contrato vigente não se desliga.** Desligado, ele sai da lista
  de escolha — mas o contrato continuaria cobrando, e a equipe veria um espaço
  "fora do ar" gerando dinheiro todo mês. Primeiro encerra-se o contrato.
- **Excluir não existe**: desliga-se, mesma regra de salas, empresas, áreas de
  atuação, clientes, categorias e fornecedores.
- Na barra lateral, **"Espaços mensais" fica no grupo Cadastros** embora abra a
  tela do Financeiro: é ao lado de Salas que a equipe procura por "onde cadastro
  as privativas?". O grupo é leitura visual; quem manda é a tela que o item
  carrega — mesmo padrão das abas de Configurações, que aparecem em grupos
  diferentes.

#### O CONTRATO
- **UM pagador, e exatamente um** — pessoa ou empresa, com trava no banco.
  Nenhum deixaria a cobrança sem dono (ela nasceria no caixa sem dizer de quem
  é, e o relatório por cliente não a veria); os dois deixariam a tela sem saber
  para quem emitir. Na **empresa**, as horas de todos os funcionários caem na
  conta dela — é o caso da Toca, e a razão pela qual o demonstrativo aceita os
  dois desde 11/11.
- **O mesmo espaço não tem dois contratos ao mesmo tempo.** Dois mensalistas na
  mesma privativa é problema **físico**, e ninguém descobriria pelo sistema: as
  duas cobranças sairiam certas, todo mês, e o conflito apareceria na porta da
  sala. A conferência é **por período** — contrato que terminou em março não
  atrapalha outro que começa em abril —, e a recusa **diz de quem é o espaço**,
  senão a equipe não sabe o que fazer.
- **COTA DE HORAS ZERO É RECUSADA**, e não tratada como "sem cota". Quem não tem
  horas inclusas deixa em **branco**. Um zero gravado diria "tem plano com zero
  hora" — a mesma coisa, dita de um jeito que a tela leria como "tem plano" e
  mostraria "0 de 0 usadas". Quem usa a cota para descontar é a **Parte D**;
  aqui ela é só o dado do contrato.
- **Encerrar é pôr data de fim**, não apagar: para de gerar cobrança, libera o
  espaço, e as cobranças já geradas ficam no caixa.

#### A GERAÇÃO DAS COBRANÇAS
- **É AÇÃO DA EQUIPE (botão), e não rotina automática.** Razão prática: a prévia
  roda com `CRON_ATIVO="false"` e uma rotina simplesmente **não aconteceria**
  lá — pior, ninguém veria que não aconteceu. Um botão acontece quando a pessoa
  clica, na frente dela, com o resultado na tela.
- **GERAR DUAS VEZES NÃO COBRA EM DOBRO**, e esta é a trava mais importante da
  parte: o índice único (`contrato_id`, `competencia`). Sem ele, dois cliques em
  "gerar dezembro" dobrariam a receita do mês e **cada linha continuaria
  parecendo certa** — o erro só apareceria no extrato do cliente, meses depois.
  Há teste na aplicação **e** um que tenta inserir direto no banco.
- **A COMPETÊNCIA NÃO É O VENCIMENTO.** O contrato que vence dia 10 cobra
  dezembro em 10/12 e o que vence dia 5 cobra dezembro em 05/12 — os dois são a
  mensalidade **de** dezembro. É a competência que forma a trava de "uma por
  mês".
- **A COBRANÇA NASCE PENDENTE**, nunca paga. O sistema não tem como saber que o
  Pix caiu — quem sabe é quem olhou a conta. Mesmo princípio do "Recebi no
  balcão".
- **O VALOR CONGELA NA COBRANÇA.** Reajustar a mensalidade depois **não muda** o
  que já foi gerado: mesma regra do valor da reserva e do preço do empório. Se
  retroagisse, o faturamento de um mês fechado mudaria sozinho quando a equipe
  reajustasse. Há teste comparando **a linha inteira** antes e depois, e outro
  conferindo que o mês seguinte sai pelo valor novo.
- **O CONTRATO PRECISA ESTAR VIGENTE DENTRO DAQUELE MÊS, e não hoje.** É isto
  que permite **gerar um mês passado esquecido** e o que impede gerar dezembro
  para um contrato que terminou em março. Comparar com "hoje" faria as duas
  coisas erradas ao mesmo tempo. Há teste para os dois lados.
- **O relatório diz o que NÃO entrou**, com o motivo — mesmo desenho do
  relatório da série recorrente. Sem ele, um contrato pulado sumiria em silêncio
  e a equipe só descobriria no fim do mês, ao faltar o dinheiro.
- **Contrato desligado não entra nem na lista de pulados:** a equipe desligou de
  propósito, não é um caso a explicar.
- **Dia 31 em fevereiro cai no ÚLTIMO dia do mês** — não no 1º de março (que
  mudaria a competência) nem no dia 28 fixo (que atrasaria o vencimento nos
  meses de 30 e 31 dias). `vencimentoDaCompetencia` tem teste próprio, incluindo
  ano bissexto.

#### A TRAVA QUE EU ESCREVI ERRADO, e que o teste pegou
- Eu pus um CHECK exigindo **contrato e competência juntos ou nenhum dos dois**.
  A chave do contrato é `ON DELETE SET NULL`, e **o banco zera `contrato_id` sem
  ter como zerar outra coluna junto** — então apagar um contrato virou
  **impossível**, e o jeito de "consertar" seria apagar a cobrança junto,
  **fazendo o dinheiro recebido desaparecer do caixa**.
- A trava correta é de **uma direção**: contrato exige competência, o contrário
  não. Competência sozinha não é lixo — ela guarda qual mês aquela linha cobriu,
  que continua sendo verdade depois do contrato sumir.
- A migração **ainda não estava publicada em lugar nenhum**, então ela foi
  corrigida no lugar, com o banco de desenvolvimento e o de teste realinhados.
  Produção vai receber **uma migração só, já correta**.
- **Desvincular também vale para a mensalidade** (a cobrança é criada uma vez,
  não recalculada como a do empório): é a renegociação de um mês específico —
  solta, vira manual e editável, e o contrato segue intacto para os meses
  seguintes. A competência sai junto, obrigatoriamente, pela trava acima.
- **31 testes.** Entre eles: apagar o contrato deixa as cobranças de pé como
  manuais, e a mensalidade vencida e não paga aparece com os dias de atraso
  certos.

### Fase 16, Parte D — a cota de horas no demonstrativo (17/11/2026)

> **ISTO REABRE, COM AUTORIZAÇÃO DO DONO, a decisão de 12/11/2026** que dizia *"o
> demonstrativo NÃO trata horas incluídas no plano"*. Aquela seção fica no arquivo,
> para ninguém "consertar" isto depois achando que foi descuido.

#### O QUE MUDOU
Até aqui o demonstrativo cobrava **todas** as horas do período, e a gestão
descontava a cota **de cabeça** — exatamente o tipo de conta manual que gerou os
R$ 70 cobrados a mais na planilha da Toca. Agora o sistema desconta as horas que
**já estão pagas na mensalidade** e cobra só o excedente.

A cota vem do **contrato** (Parte C) e aparece preenchida na tela, sem ninguém
precisar saber de cabeça o plano de cada cliente.

#### AS HORAS DA COTA SÃO AS PRIMEIRAS, EM ORDEM CRONOLÓGICA
Esta escolha precisa de justificativa porque as outras seriam arbitrárias:
- pelas **mais caras**, o cliente pagaria menos e o coworking decidiria sozinho
  presenteá-lo com as horas de pico;
- pelas **mais baratas**, o cliente pagaria mais e acharia (com razão) que o
  sistema escolheu contra ele;
- **cronológica** é a única que se explica numa frase: *"suas 15 horas inclusas
  foram as de 05/10 a 12/10; a partir dali é extra"*. E é assim que a pessoa usa
  o espaço — em março ela não sabe quais horas serão as caras.

Os itens já vêm em ordem cronológica da consulta (`orderBy: inicio asc`) e são
congelados nessa ordem no documento salvo. Reordenar na leitura faria o documento
guardado contar uma história diferente da prévia.

#### UMA RESERVA PODE SER PARTIDA
Restam 1 h de cota e a reserva tem 2 h: uma entra na cota, a outra é cobrada. Sem
partir, ou a hora extra sairia de graça ou a cota seria perdida — as duas
injustas, e nenhuma explicável.

- **Com preço combinado**, o valor é `horas cobradas × preço`, arredondado uma vez
  no fim.
- **Sem preço combinado**, a parte cobrada sai **proporcional ao valor congelado**
  da reserva: ela custou X, cobra-se `X × cobradas / horas`. Qualquer outra conta
  (o preço de hoje, a média do período) criaria um número que não bate com a
  reserva gravada.
- **A reserva cobrada INTEIRA vale exatamente o valor gravado**, tratada à parte no
  motor: a conta proporcional daria o mesmo número quase sempre, e "quase" num
  valor congelado é o começo de um centavo de diferença que ninguém explica.

#### O QUE NÃO MUDOU, e é o teste mais importante do arquivo
**O caminho SEM cota é byte por byte o de antes.** Todo demonstrativo já emitido
tem cota nula, e qualquer desvio ali mudaria uma cobrança que o cliente recebeu.
Há três testes só disso: com preço combinado, sem preço combinado, e cota zero
(que é tratada como "sem cota").

- **Cota maior que o uso não gera crédito:** quem tem 15 h e usou 4 paga **zero**
  de horas extras, nunca "menos 11 horas". Um valor negativo viraria desconto no
  empório e nas linhas extras, e o total sairia menor que a mensalidade.
- **A cota é das HORAS, não da conta:** empório e linhas extras ficam inteiros.

#### A COTA É CONGELADA NA EMISSÃO
- Gravada em `demonstrativos.cota_horas`, **opcional de propósito**: NULO = sem
  cota. Com um padrão zero, cada documento antigo passaria a dizer "cota de 0 h", e
  a tela leria isso como "tem plano" em vez de "não tem".
- **Reajustar o contrato depois não mexe no documento salvo** — há teste comparando
  **a linha inteira** antes e depois, e outro que reabre o documento e confere que
  ele continua contando a mesma história.
- **O desconto em si é RECALCULADO na leitura**, a partir da cota congelada e dos
  itens congelados. Guardar a quebra também criaria duas fontes do mesmo número, e
  um dia as duas discordariam — a doença que este projeto já teve várias vezes.
- Zero é recusado no banco (`demonstrativo_cota_positiva`): quem não tem cota deixa
  nulo.

#### A COTA É APLICADA UMA VEZ POR DOCUMENTO, e isto precisa ficar dito
Ela é **mensal**, e o período do demonstrativo é **livre** (o ciclo da Toca vai de
10/09 a 10/10). Para o uso normal — um documento por ciclo — uma vez é exatamente
certo. **Num período de três meses seria uma cota só**, e a gestão corrige o número
na tela, que é onde ela está olhando o documento.

Multiplicar por "meses do período" exigiria decidir se 10/09–10/10 são um mês ou
dois, e qualquer resposta estaria errada metade das vezes.

Por isso o campo tem a **mesma mecânica de três estados** do preço combinado:
ausente = a cota do contrato; **vazio = a gestão apagou de propósito** e tudo é
cobrado; um número = manda ele. Juntar os dois primeiros faria o campo se preencher
de novo sozinho a cada vez que ela o apagasse. Há teste.

#### A COTA APARECE NO DOCUMENTO, não só no total
Linha própria no PDF e na tela: *"Horas inclusas na mensalidade · 15 h de 15 h ·
já pagas"*, e a linha seguinte vira **"Horas extras"**. Sem isso o cliente somaria
as horas da tabela, multiplicaria pelo preço e acharia que a conta está errada — ou,
pior, que o coworking cobrou menos do que devia.

**O número da linha é o das horas COBRADAS**, o mesmo que multiplica o valor ao
lado: se a linha dissesse o total e o valor fosse do excedente, a conta não
fecharia na vista de quem lê.

#### A tabela nova quebrou a limpeza de NOVE arquivos de teste — pela quinta vez
`contratos_mensais` aponta para `clientes` com `ON DELETE RESTRICT`, então o `none`
da limpeza de "clientes órfãos" passou a precisar de `contratos: { none: {} }`.
**Corrigido preventivamente nos nove arquivos, antes de quebrar.**

Aconteceu agora com `consumos_emporio`, `demonstrativos`, `lancamentos` e
`contratos_mensais`. **A regra continua a mesma, e vale repetir:** "órfão" é quem
não tem **nada** pendurado, e a definição de "nada" muda a cada tabela nova que
aponta para `clientes`.

### Fase 16, Parte E — o painel do financeiro (17/11/2026)

#### O QUE ELE MOSTRA
Entrou, saiu, resultado e margem do mês, com a **variação contra o mês
anterior**; a **inadimplência**; a evolução dos **últimos seis meses**; de onde
entrou e para onde saiu **por categoria**; e a **projeção** dos próximos três
meses. Abre como a **primeira aba** do Financeiro: quem entra ali quer saber
"como foi o mês" antes de mexer em conta nenhuma.

**É SÓ LEITURA**, mesma regra do dashboard de relatórios: a rota não tem método
de escrita, e nada ali altera lançamento, contrato ou configuração. **Há teste
comparando todas as linhas antes e depois de montar o painel** — sem ele,
bastaria alguém acrescentar um "marcar como atrasado" na montagem para a tela de
leitura passar a escrever, e ninguém notaria até um número mudar sozinho.

#### O SALDO INICIAL FICOU DE FORA, e isto é decisão, não esquecimento
O plano aprovado listava "saldo inicial". **Não entrou**, e a razão é que ele
mentiria: **o sistema não conhece o dinheiro que já estava no banco** antes dele
existir. Um "saldo acumulado" somaria só o que foi lançado aqui e apareceria na
tela como se fosse o saldo da conta — errado, e do jeito que ninguém desconfia.

O painel mostra **o resultado do período**, e a tela diz isso por escrito, em
uma nota fixa. Quem quiser um saldo de partida **lança uma entrada normal** — não
precisou de conceito novo, tabela nova nem parâmetro.

**DRE continua fora** (decisão do dono de 17/11). É por isso que o número se
chama **"resultado"** e não "lucro": lucro contábil tem depreciação, provisão e
competência, que o sistema não tem. Chamá-lo de lucro seria prometer uma coisa e
entregar outra.

#### O CAIXA É PELA DATA DE PAGAMENTO
Uma conta de outubro paga em novembro **saiu do caixa em novembro** — é ali que o
dinheiro se mexeu. O que **nunca foi pago não entra**: somar o pendente diria que
o dinheiro já entrou, e a equipe decidiria em cima de um saldo que não existe.

- A janela do mês é **fechada nas duas pontas**, e o último dia entra. Há teste
  nas bordas (01/12, 31/12, 01/01) e em **fevereiro**, que tem 28 dias.
- A série de meses é buscada **mês a mês**, e não num agrupamento do banco:
  agrupar lá faria o corte acontecer no fuso **dele**, e um pagamento de 30/11 às
  22h é 1º de dezembro em UTC — cairia no mês errado e discordaria da lista de
  lançamentos ao lado. Mesma razão do relatório de reservas. São poucas consultas,
  todas por índice.
- **Mês sem movimento aparece com ZERO**, e não some da lista: um buraco no meio
  do gráfico faria o olho ler a tendência errada. Há teste, e outro na virada do
  ano.

#### MARGEM E VARIAÇÃO SÃO NULAS SEM BASE, nunca zero nem 100%
- **Margem nula** quando não entrou nada: "margem de 0%" é uma informação
  diferente de "não há o que dividir", e a conta daria `Infinity`. A tela escreve
  "—" e explica.
- **Variação nula** quando o mês anterior foi zero: escrever "+100%" inventaria
  uma comparação que não existe. A tela escreve "sem comparação com o mês
  anterior".
- **Em despesa, subir é RUIM.** A seta de "Saiu" usa o sentido invertido — uma
  seta verde para cima numa despesa pareceria boa notícia.

#### A INADIMPLÊNCIA OLHA TODO O PASSADO
**É o número mais perigoso de se errar nesta tela.** Uma conta de agosto que
ninguém pagou continua em atraso em dezembro; limitá-la ao mês escolhido faria a
dívida **desaparecer sozinha com o tempo**, e o painel diria "nada em atraso" com
o cliente devendo há meses.

**Quem vence hoje não está atrasado** — a conta é `vencimento < hoje`, e não
`<=`: quem vence hoje tem o dia todo para pagar. Mesma regra da situação do
lançamento, e há teste.

#### A PROJEÇÃO COMEÇA NO MÊS SEGUINTE
Ela é do que **vence** à frente e **ainda não foi pago**. O que já foi pago sai
dela: uma conta de janeiro paga em dezembro já está no caixa, e contá-la nos dois
lugares faria o mesmo dinheiro aparecer duas vezes na mesma tela. Há teste.

#### Os gráficos
SVG e CSS, **sem biblioteca** — a stack do projeto não tem nenhuma e as formas são
simples. E **todo gráfico escreve o número ao lado**: num mês de R$ 20 e outro de
R$ 20.000 as barras pequenas ficam invisíveis, e a informação não pode depender de
o olho conseguir medir. Mesma regra dos relatórios de reserva.

**24 testes.** Entre eles: três contas de R$ 33,33 dando R$ 99,99 em **todos** os
números do painel (total, categoria e evolução), e a prova de que o lado de cada
linha vem da categoria, nunca do sinal do valor.

### ~~Fase 16 — Financeiro: só ENTRADAS (decidido em 12/11/2026)~~ — SUBSTITUÍDA
> **Esta decisão foi reaberta pelo dono em 17/11/2026.** Vale agora o que está em
> "Fase 16 — Financeiro: ESCOPO REABERTO E AMPLIADO". Fica registrada para quem
> procurar por que o escopo cresceu, e para ninguém "restaurar" o escopo menor achando
> que a ampliação foi descuido.

- Reservas, empório e o que mais entrar, por período e por forma de pagamento.
- **Despesas ficam para depois**, mas o banco já nasce com elas previstas — lançamentos
  com tipo (entrada/saída), só sem a tela de saída. Sem isso a fase seguinte obrigaria
  a refazer. → **MUDOU: a despesa entra agora.**
- **DRE não entra**, e o motivo é de escopo: *"DRE é balanço, é parte de contábeis"*. A
  decisão de ir até lá é do dono do coworking, depois de ver a prévia. → **CONTINUA
  valendo:** o dono manteve a DRE fora em 17/11.

### O cliente pertence a uma EMPRESA (11/11/2026)
- **O que o dono viu, depois do deploy:** procurou "Toca" no controle de horas e achou
  **quatro cadastros** — Matheus Vitullo (30 reservas), Toca (12), Vinicius (2) e Matheus
  Toca (1). *"Todos eles são da mesma empresa. Por que, caralhos, eles não estão já
  juntados?"*
- **NÃO SÃO A MESMA PESSOA.** São quatro gentes, com telefones diferentes. Juntar como
  **cliente** apagaria quem reservou o quê — e cliente é cadastro de PESSOA.
  Quem junta gente da mesma empresa é a **EMPRESA**.
- **O vínculo saiu do TELEFONE e passou para o CLIENTE** (`clientes.empresa_id`). O de
  telefone continua existindo (ainda sugere a empresa na próxima reserva), mas não
  bastava por duas razões:
  1. **não alcança quem não tem número próprio** — a "Toca" com 12 reservas nasceu do
     telefone do balcão e não tem telefone nenhum;
  2. a equipe pensa em *"o Matheus é da Toca"*, e não em *"este número é da Toca"*.
- **O ERRO QUE EU COMETI, e que o dono achou:** eu li a planilha, vi **"Para: Toca
  Imobiliária"** no cabeçalho — a empresa, não uma pessoa — e mesmo assim construí o
  controle de horas **por cliente**. Para fechar o mês da Toca a gestão teria de gerar
  quatro documentos e somar à mão, que é exatamente o trabalho que a tela veio tirar.
- **O demonstrativo passou a aceitar EMPRESA ou pessoa.** Na empresa entram as reservas
  de **todos os clientes ligados a ela** — e não só as que tinham a empresa respondida na
  hora de reservar. Em produção só **4 de 199** reservas tinham empresa: contar apenas
  essas deixaria a fatura da Toca com um vinte-avos do que ela usou, **e o número
  continuaria parecendo certo**.
- **O documento mostra DE QUEM foram as horas** (`porPessoa`), porque o cliente quer
  conferir. No PDF, a coluna do horário vira "QUEM · HORA" quando há mais de uma pessoa.
- **O botão fica na busca da própria tela**, não só em Configurações: é olhando a lista
  dos quatro "Toca" que a equipe percebe que falta vincular, e mandá-la trocar de tela
  para arrumar seria pedir que desistisse.
- **Ligar à empresa traz as reservas PASSADAS junto, e desligar as tira** — sem reescrever
  uma linha. O vínculo é lido na hora de montar o documento. Há teste comparando a linha
  inteira da reserva antes e depois.
- **Empresa desligada é recusada:** vincular alguém a uma empresa que saiu do coworking
  poria as horas dele numa fatura que ninguém vai emitir.
- **A migração preenche o que dá para saber com segurança:** primeiro a empresa que o
  próprio cliente **já respondeu** numa reserva (é ele quem disse), depois o vínculo do
  telefone. **Telefone de balcão fica de fora** — em produção o número do balcão estava
  vinculado à Prestare por engano, e deixar passar poria as reservas de quatro clientes
  diferentes na conta de uma empresa só.

#### Ainda em aberto, e o dono precisa decidir
- **186 de 199 reservas estão sem empresa.** A pergunta existe no site e no balcão, mas é
  fácil de pular. O vínculo do cliente resolve daqui para frente; o que sobrar do passado
  é trabalho de uma sentada no painel.
- **O telefone do balcão está vinculado à Prestare** em `telefones_empresa`. Está errado
  — ele não é de ninguém — e deve ser removido no painel.
- **O cancelamento dentro de 24h com 50% + link do Pix**: ~~ainda não planejado~~ —
  **planejado e aprovado em 09/12/2026**, ver "Cancelamento cobrado". O Pix ficou como
  **CNPJ copiável**, e não como link: link com valor dentro exigiria conta de cobrança no
  banco, ou seja, entrar em sistema de pagamento.

### O vínculo com a empresa fica onde a equipe está olhando (11/11/2026)
- **Pergunta do dono, olhando a tela dos telefones do balcão:** *"como que eu incluo o
  Miguel na empresa tal, o Matheus Toca na empresa Toca?"* O seletor existia só na busca
  do controle de horas — outra tela.
- **O seletor foi para as duas listas.** É olhando os cinco nomes presos no número do
  balcão que a equipe percebe que o Miguel e o Matheus são da Toca; mandá-la trocar de
  tela para arrumar seria pedir que desistisse.
- **Dúvida que vale ficar registrada:** *"eles reservaram sem ter colocado o telefone?"*
  **Não.** O telefone é obrigatório e as 18 reservas têm um — todas com o
  **(14) 99604-0233**, o da recepção. Ninguém reserva sem telefone; o que houve foi a
  recepção digitar o número da casa por não ter o do cliente.
- **DESMARCAR não apaga nada** — nem reserva, nem cadastro, nem hora. Mas também **não
  junta de volta**, e tem um efeito ruim: o número volta a aceitar vínculo, e a próxima
  reserva lançada nele cria mais um cadastro e prende o número a ele. Para um número que
  é da casa mesmo, **a marcação deve ficar**.

### O ícone na tela de início do celular (17/11/2026) — último item da Fase 16
- **Pedido do dono**, depois de descobrir que dá para fazer sem loja de aplicativos:
  *"Cara, nem sabia que dava para fazer isso sem precisar virar um app oficial da App
  Store. Tem como fazer isso também para Android ou não? De qualquer forma, eu também
  quero que você faça isso depois sim!"*
- **O que é:** o próprio site, com uma ficha (`manifest`) que diz ao celular como ele se
  chama, de que cor é e qual tela abrir. Salvo na tela de início, abre **em tela cheia,
  sem a barra de endereço**. Não é aplicativo de loja e não precisa de nenhuma.
- **Serve iPhone E Android.** No Android o Chrome **oferece a instalação sozinho** por
  causa da ficha; no iPhone é "Compartilhar → Adicionar à Tela de Início", que já
  funcionava, mas abria **com** a barra de endereço e com o nome da página do momento
  embaixo do ícone.

#### SÃO DUAS FICHAS, e esse é o ponto
- A **pública** abre o site (`/`); a **do painel** abre o painel (`/admin`).
- Com uma ficha só, o ícone da recepcionista abriria **a tela de reservar do cliente**, e
  ela teria de navegar até o painel toda vez — o contrário do ganho. É no painel que está
  o uso real: a recepção no tablet e o dono conferindo relatório no celular.
- A do painel é amarrada em **`metadadosDoPainel`**, e não em cada página: assim a
  próxima tela nova do painel já nasce com ela. Mesma razão do "não me indexe" que já
  morava ali.
- Ela é servida **fora de `/admin`** (`/manifest-painel.webmanifest`): o middleware exige
  login em tudo que começa com `/admin`, e o navegador lê a ficha **antes** de alguém
  entrar. Lá dentro ela viraria um redirecionamento para o login, e o celular diria
  apenas que não conseguiu instalar — sem explicar por quê. Não há nada sigiloso nela.
- `start_url` do painel é **`/admin`**, e não `/admin/agenda`: aquela página é a porta de
  entrada feita para o celular, que cumprimenta e mostra os quatro atalhos mais usados
  justamente porque ali o menu fica escondido atrás do botão.

#### SEM FUNCIONAMENTO OFFLINE, de propósito
Um sistema que guardasse a agenda no aparelho mostraria uma agenda **velha**, e alguém
lançaria reserva em cima de horário que acabou de ser ocupado. Risco grande para ganho
nenhum. **Não existe service worker neste projeto, e não deve existir** sem que esse
problema seja resolvido antes.

#### A PRÉVIA PRECISOU APARECER AQUI TAMBÉM
Com os dois sistemas salvos no mesmo celular, a lista de aplicativos é **outra moldura
onde a faixa preta não aparece** — como a barra de abas. Então: o nome curto da prévia é
**"PRÉVIA"** sozinho (em vez de "Mult"/"Painel"), o nome completo leva **"PRÉVIA ·"** na
frente, e a **cor da barra de cima é PRETA**, igual à faixa — a de verdade abre amarela.
Dois ícones com o mesmo nome na mesma tela seria o acidente das duas abas, de novo.

As duas fichas são geradas **a cada pedido** (`dynamic = "force-dynamic"`), pelo mesmo
motivo do `robots.txt`: a variável `AMBIENTE` só existe quando o container **sobe**, e
congelada na construção da imagem a ficha da prévia sairia com o nome e a cor do sistema
de verdade.

#### TODA FALHA AQUI É SILENCIOSA — por isso tem 22 testes
- **Faltando o ícone de 192 pixels, o Android simplesmente nunca OFERECE a instalação.**
  Não dá erro, não escreve nada: o convite só não aparece. Os ícones de 64 (abinha) e 180
  (iPhone) que já existiam não atendem — por isso a rota nova `/icone/[tamanho]`.
- **A ficha e a rota do ícone leem a MESMA lista** (`TAMANHOS_DE_ICONE`). Escritos em dois
  lugares, bastaria a ficha pedir um tamanho que a rota não desenha para o ícone sumir,
  calado. Há teste conferindo que todo tamanho pedido é um que a rota desenha.
- **A lista é fechada**: sem isso, um estranho pediria `/icone/20000` e ocuparia o
  servidor desenhando a imagem.
- **`display: "standalone"`** é o que tira a barra de endereço; com `"browser"` o
  aplicativo abre igual a uma aba comum e o ganho desaparece sem erro.
- **No iPhone, duas etiquetas próprias** (`appleWebApp`): `capable` é o que faz abrir sem
  a barra de endereço no iOS antigo, e `title` é o nome embaixo do ícone — sem ele o
  iPhone usa o título da página do momento, cortado ("Agenda | Mult Cowo..."). Há teste de
  que esse nome é **o mesmo** que a ficha do Android usa: aparelhos diferentes mostrando
  nomes diferentes para o mesmo ícone seria defeito que só aparece na mão de quem usa.
- **Cada tamanho aparece duas vezes na ficha**, como `any` e como `maskable`: o Android
  recorta o ícone em círculo ou em quadrado arredondado conforme o aparelho, e sem o aviso
  ele desenha o nosso quadrado amarelo **dentro** de outro quadrado branco, com moldura em
  volta. A letra ocupa **metade** do quadrado justamente para nenhum recorte comê-la — ao
  contrário do ícone da abinha, que ninguém recorta.
- A regra do tamanho mora em **`src/lib/manifesto.ts`**, e não dentro da rota: a rota
  desenha imagem e por isso é `.tsx`, que **o Vitest não consegue abrir** (o Next exige
  `jsx: "preserve"`). Mesma razão de `metadados.ts` existir.

#### Efeito colateral arrumado no caminho
`DESCRICAO_DO_SITE` **mudou de `metadados.ts` para `marca.ts`**. A ficha precisa dela e os
metadados precisam da ficha: deixada onde estava, as duas peças se importariam **em
círculo**, que é justamente o jeito de uma delas chegar vazia na hora de rodar. Ela é
texto de marca e o lugar certo sempre foi `marca.ts`.

### Dois níveis de acesso ao painel (17/11/2026)

> **ISTO SUBSTITUI a decisão "Um único nível de acesso (admin)"**, registrada na
> Fase 11. Pedido dos donos do coworking depois de verem a prévia: *"usuários ter a
> opção de limitar acesso... usuários que têm acesso total e alguns outros que têm
> acesso a tudo menos à parte financeira"*.

- **Dois níveis, e só dois:** acesso **total**, ou tudo **menos o Financeiro**. É uma
  coluna booleana (`usuarios.acesso_financeiro`), e não uma lista de níveis: foi isso
  que foi pedido, e um enum do Postgres aceita acrescentar valor mas **nunca remover**.
- **A coluna nasce LIGADA.** Quem já existia continua com tudo — sem o padrão, o único
  admin de produção perderia o financeiro no deploy e **não teria como se devolver** o
  acesso, porque a tela de usuários também exige esse campo.
- **No formulário de criar, nasce DESMARCADO** — o contrário do padrão do banco, de
  propósito: ali quem decide é uma pessoa olhando a tela, e o acesso mais seguro é o
  menor. No banco o padrão serve a quem já existia; na tela, a quem está nascendo.

#### ONDE PASSA A FRONTEIRA (decisão do dono, entre três opções)
**Só as telas do Financeiro.** O limitado continua com agenda, empório, clientes,
empresas, salas, áreas de atuação, telefones do balcão, horários, parâmetros,
políticas, mensagens, histórico, **controle de horas** e **relatórios** — inclusive o
faturamento por cliente e por empresa, que o dono escolheu deixar aberto.

- **"Espaços mensais" vai junto**, embora apareça no grupo Cadastros: ele abre a mesma
  tela do Financeiro e guarda o valor dos contratos. É o item mais fácil de esquecer.
- **"Recebi no balcão" continua liberado** (decisão do dono): é a recepcionista quem
  recebe o dinheiro no balcão. Ela registra que recebeu **sem enxergar o caixa**.

#### A AMARRAÇÃO QUE FAZ O FILTRO VALER: usuários anda junto com o financeiro
Sem ela o controle seria **enfeite**. Qualquer admin podia criar e editar usuário,
então a recepcionista entraria em Configurações → Usuários e **se promoveria sozinha** —
ou criaria uma conta nova com acesso total e entraria com ela.

- Quem não vê o Financeiro **não administra usuários**: não lista, não cria, não
  redefine senha de ninguém, não liga/desliga acesso e não muda nível.
- **Trocar a PRÓPRIA senha continua para todo mundo**, e isso não é concessão: sem
  isso a pessoa ficaria presa na senha provisória que o chefe combinou com ela. Mora
  noutra rota (`/api/admin/eu/senha`), que nunca passou pelo porteiro.
- Na barra lateral, o item **"Usuários" vira "Minha senha"** para ela, e a aba mostra
  só o formulário da própria senha. Mantido o rótulo antigo, ela clicaria esperando
  administrar usuários e acharia a tela quebrada.

#### A TRANCA É DO SERVIDOR — a tela só evita a batida na porta
Três camadas, e **só a terceira vale**:
1. a **barra lateral** esconde os itens (a pessoa não vê o que não pode);
2. a **tela** `/admin/financeiro` recusa, lendo o banco — e a recusa é **uma tela que
   explica**, não um redirecionamento calado: quem tem o endereço salvo acharia que o
   sistema quebrou;
3. as **15 rotas** `/api/admin/financeiro/*` e as **2** de `/api/admin/usuarios`
   respondem **403**. Esconder o botão não para quem manda o pedido direto — mesma
   lição já registrada no bloqueio do Jurídico. Há teste que lança uma conta pela rota
   e confere que **nada foi gravado**: uma recusa que responde 403 depois de gravar
   seria pior que nenhuma.

- **403 e não 401**, de propósito: a pessoa **está** logada. Com 401 a tela a mandaria
  para o login, ela entraria de novo e seria recusada de novo — um laço sem explicação.
- **O nível é lido do BANCO a cada tela e a cada rota**, junto do `ativo`, nunca de
  dentro do cookie. Guardado no cookie, tirar o acesso de alguém só valeria no próximo
  login dela — e até lá ela continuaria entrando. Há teste que tira o acesso e prova
  que o **mesmo cookie** já não serve.
- **A regra sai da TELA do item** (`tela === TELA_FINANCEIRO`), e não de uma lista
  escrita à mão: assim a próxima aba do Financeiro já nasce escondida para quem não
  tem acesso. Uma lista à mão deixaria a aba nova aparecendo, sem erro nenhum.
- A tira de abas de Configurações e a barra lateral saem da **mesma** função
  (`abasDeConfiguracaoVisiveis`): montadas separadamente, a pessoa veria "Usuários"
  numa e "Minha senha" na outra para o mesmo destino. Há teste comparando as duas.
- **Grupo que fica vazio some inteiro**: um título "Financeiro" com nada embaixo
  anunciaria justamente o que ela não pode abrir.

#### AS DUAS TRAVAS QUE IMPEDEM A EQUIPE DE SE TRANCAR DO LADO DE FORA
Elas existem porque **perder o financeiro é perder junto a tela de usuários** — e aí
não há como voltar atrás pelo painel.

- **Ninguém tira o PRÓPRIO acesso ao financeiro.** Quem se rebaixasse por engano não
  teria como se devolver o acesso. O botão nem aparece na própria linha, e o servidor
  recusa de todo jeito. Há teste comparando **a linha inteira** antes e depois.
- **A última pessoa ativa com o acesso não o perde e não é desligada.** Sem isso, o
  painel ficaria sem ninguém que abrisse o Financeiro **e** sem ninguém que
  administrasse usuários — o jeito de voltar seria mexer no banco à mão. Há teste que
  prova a recusa com uma pessoa e prova que **com duas a mesma ação passa**: a trava é
  "não pode sobrar ninguém", não "ninguém perde o acesso".

#### Detalhes que custaram atenção
- `criarUsuario` **sem dizer nada cria com acesso total**, que é o que o sistema sempre
  fez: nenhuma chamada antiga passa a criar gente sem acesso de um dia para o outro. É
  a tela que manda `false` quando a caixa está desmarcada.
- O **comando de instalação** (`criarUsuarioAdmin`) continua criando o primeiro admin
  com acesso total — ele precisa poder dar acesso aos outros.
- A aba de usuários **não chega a pedir a lista** quando quem abre não administra: a
  rota responderia 403 e a tela mostraria um erro vermelho para quem só queria trocar a
  própria senha.
- O texto "Todo acesso é igual" saiu da tela — virou a explicação dos dois níveis, com
  o aviso de que tirar o financeiro tira junto a administração de usuários.
- **42 testes novos** (18 da regra + 24 do menu, que foi de 15 para 24).

### A versão 2.0 foi para o sistema oficial (24/11/2026)
- **Decisão do dono:** *"vamos agora fazer a transferência oficial do que tá na prévia
  para o projeto real que já tá funcionando"*. A branch `previa` (25 commits) entrou na
  `main`.
- **O que atravessou:** o empório inteiro (catálogo, estoque, contagem diária, consumo),
  o financeiro inteiro (lançamentos, espaços mensais, mensalidades, painel), a cota de
  horas no demonstrativo, o ícone na tela de início e os dois níveis de acesso.

#### O ENSAIO DA MIGRAÇÃO, com os dados reais de produção
Mesma prática da Fase 14, e ela continua valendo **sempre que o deploy levar migração**.
Uma cópia de produção (224 reservas) foi restaurada num banco de ensaio e as **12
migrações** rodaram nela antes de qualquer coisa ir para a `main`:

| Conferência | Resultado |
|---|---|
| as 12 migrações | aplicadas, sem erro |
| 224 reservas, hash do conteúdo | **idêntico** antes e depois |
| 6 demonstrativos, hash do conteúdo | **idêntico** antes e depois |
| 29 clientes, 3 empresas, 1 usuário | contagens iguais |
| admin de hoje com acesso ao financeiro | sim — é o padrão da coluna |
| catálogo, etiquetas, formas de pagamento | 30 / 9 / 3, criados pela migração |
| categorias financeiras | 18, criadas pela migração |
| lançamentos | 0 — a tabela nasce vazia |

- **O hash do conteúdo vale mais que a contagem.** Contagem igual não prova que nenhuma
  linha mudou de valor; o md5 das linhas ordenadas prova. Foi assim que se verificou que
  `cota_horas` e `acesso_financeiro`, as duas colunas novas em tabelas que já existiam,
  não encostaram em nada.
- **Só três das 12 tocam em tabela existente**, e as três apenas ACRESCENTAM coluna:
  duas em `demonstrativos` (empório e cota, as duas aceitando nulo) e uma em `usuarios`
  (`acesso_financeiro`, com padrão ligado). Nenhuma religa linhas como a da Fase 14.
- **O ensaio não é cerimônia:** a migração do empório falhou duas vezes no
  desenvolvimento, e `migrate resolve --rolled-back` **não desfaz o que já rodou**. Em
  produção isso deixaria o banco pela metade no meio do deploy.

#### O que a prévia continua sendo
A branch `previa` e o app dela **não foram desligados**: é onde a próxima coisa nasce
antes de chegar no sistema de verdade. Depois da junção as duas branches ficam iguais;
a prévia segue com banco próprio, `CRON_ATIVO="false"` e as credenciais vazias.

### Revisão antes do deploy da 2.0 — 7 correções (01 a 07/12/2026)

> A versão 2.0 já estava na `main`, **mas ainda não foi para o ar**: o oficial roda a
> versão de 16/11. Esta revisão leu o que atravessou (`adaa5aa^1..c69a9e7`) procurando
> defeito de dinheiro e de acesso **antes** do deploy. Oito commits, de `49d6ce9` a
> `d4f1f98`. Cada correção com teste provado vermelho antes e verde depois.

| # | O que estava errado | Commit |
|---|---|---|
| 1 | a cota de horas de um cliente grudava no documento do próximo | `49d6ce9` |
| 2 | contrato encerrado continuava descontando a cota de horas | `9d90cb8` |
| 3 | a lista de demonstrativos dizia um total e o documento, outro | `4cbeea2` |
| 4 | o Histórico de ações mostrava o caixa a quem não vê o financeiro | `e8845d7` + `416cca0` |
| 5 | a rota aceitava editar linha automática do caixa | `1e71f32` |
| 6 | o mês renegociado era cobrado duas vezes | `e26ac3b` |
| 7 | o caixa não acompanhava a reserva que mudou depois de paga | `d4f1f98` |

**O fio que liga quase todas:** a tela escondia o botão e **o servidor aceitava o
pedido**. É a mesma lição já registrada no bloqueio do Jurídico — esconder o botão não
para quem manda o pedido direto —, e ela reapareceu em três lugares diferentes do
financeiro. Nenhum desses defeitos dava erro: cada linha continuava parecendo certa.

#### O item 4 virou duas correções, e a segunda é consequência da primeira
A primeira fechou o vazamento: `listarAcoes` passou a **exigir** o nível de acesso como
argumento (o `tsc` apontou os 6 lugares que chamavam sem ele — era essa a garantia), a
classificação virou um `Record` do enum inteiro, e **o tipo pedido é CRUZADO com o
permitido**, nunca usado no lugar dele — era por aí que `?tipo=LANCAMENTO_EXCLUIDO`
passava. Quem não vê o financeiro recebe **menos linhas, e não 403**: excluir reserva e
mudar status é trabalho da própria recepção.

A segunda consertou o que a primeira escondeu: o "desfazer recebimento" da recepcionista
era gravado como `LANCAMENTO_EXCLUIDO`, então **a ação dela própria sumiu da tela dela**.
Virou um tipo próprio (`RECEBIMENTO_DESFEITO`), em migração separada — o Postgres não
deixa usar um valor de enum na mesma transação em que ele nasce. Os dois tipos ficam
separados de propósito: o resumo de um carrega lado, categoria e fornecedor do caixa; o
do outro, só o valor da reserva.

#### O item 5: por que cada origem recusa uma coisa diferente
| Origem | Editar | Marcar/desmarcar pagamento |
|---|---|---|
| manual | pode | pode |
| **mensalidade** | não (é espelho do contrato) | **pode** — é o "Recebi" dela |
| reserva | não | não (é "Desfazer o recebimento", na agenda) |
| empório | não | não |
- **O empório era o pior.** A sincronização reescreve só `descricao` e `valor`: uma
  edição seria **sobrescrita em silêncio** no próximo consumo do dia, enquanto um
  pagamento desmarcado **nunca voltaria** — o caixa passaria a negar para sempre dinheiro
  que está na gaveta.
- Toda recusa **diz onde se corrige**. E a tela chamava cobrança de aluguel de "do
  empório", porque o tipo da tela não tinha `"MENSALIDADE"`.

#### O item 6: uma coluna respondia duas perguntas
`desvincular` limpava `contratoId` **e** `competencia`, e a conferência de "já cobrei este
mês?" procurava justamente esse par. Resultado: gerar dezembro de novo criava uma segunda
cobrança de R$ 2.400 ao lado da renegociada de R$ 1.800, **e as duas linhas pareciam
certas** — o erro só apareceria no extrato do cliente, meses depois.

Agora são duas colunas: `contrato_id` = "esta linha ainda é a cobrança do contrato?";
`contrato_origem_id` = "**que mês já foi cobrado**", que fica para sempre. O índice único
é dela, e é ele que pega os dois cliques simultâneos. A memória **não** entra em
`lancamento_uma_origem_so`: linha desvinculada é MANUAL.

Segundo defeito na mesma função: o `catch` pelado reportava **qualquer** falha como
"já existiam". Conferido restaurando o `catch` antigo — o teste falhou com
`expected 1 to be +0`, provando que o relatório dizia "já cobrado" sem nada ter sido
criado.

#### O item 7: A DECISÃO DO DONO — o sistema NÃO acerta sozinho
Palavra dele: *"seria interessante acertar sozinho, porém com uma observação do que seria
esse acréscimo e do por que o valor está diferente. Mas eu acho que o manual, de deixar a
pessoa registrar, por enquanto, é mais seguro."*

**E é a decisão certa:** acertar sozinho faria o caixa **afirmar que entrou dinheiro que
ninguém recebeu**. O cliente pode ter ficado meia hora a mais e ido embora sem pagar — e
nesse caso o número certo no caixa é R$ 40, não R$ 60. Quem sabe se o dinheiro entrou é
quem estava no balcão.

Então o sistema **mostra a diferença, explica de onde ela veio, e registra num clique**:
- **O VALOR NÃO VEM DA TELA.** A rota não aceita valor: o servidor olha a reserva e o que
  já entrou no caixa. Aceitar um número de quem chama devolveria o total digitado sem
  conferência — a doença dos R$ 70 da planilha da Toca.
- **O complemento é LINHA PRÓPRIA, não um aumento da linha ligada.** O caixa é lido pela
  data de pagamento: engordar a primeira empurraria o dinheiro de hoje para um mês que
  pode estar fechado. E foram **dois pagamentos de verdade**, em dois dias. (Além disso
  `lancamentos.reservaId` é `@unique` — segunda linha ligada é impossível.)
- **"Já complementei" fica no histórico da reserva** (ação `COMPLEMENTO`, com
  `{ valor, lancamentoId }`), e não numa coluna nova: sem migração.
- **Dois cliques simultâneos** são serializados por `pg_advisory_xact_lock(hashtext(id))`
  dentro da transação — nenhum índice único pega duplicata de linha manual. É a mesma
  trava que a criação de reserva já usa. Há teste com `Promise.all`.
- **CANCELADA é caso à parte, e não diferença de valor.** Comparando valor com recebido,
  a reserva cancelada daria diferença **zero** e o aviso nunca apareceria — escondendo
  justamente o problema: o caixa tem o dinheiro de algo que não aconteceu. Ali a sobra é
  o recebido inteiro.
- **SOBRA NÃO TEM BOTÃO.** Devolver é conversa com o cliente, e pode não haver devolução
  nenhuma. Um botão "devolver" transformaria essa conversa numa linha de caixa. A tela
  manda lançar a saída à mão, explicando o caso.
- **O aviso fica FORA dos blocos de status**, de propósito: o caso mais comum é a reserva
  já **CONCLUIDA** (o cliente ficou mais tempo e a reserva terminou). Dentro do bloco de
  reserva ativa, o aviso não apareceria na hora em que ele mais importa.
- O motivo é escrito **no servidor** (`src/lib/caixa-da-reserva.ts`, módulo puro), e o
  fallback **não inventa motivo**: sem mudança registrada, ele diz apenas que o valor
  ficou diferente.

### Cancelamento cobrado — regra aprovada em 09/12/2026 (ainda NÃO construído)

> **ISTO SUBSTITUI a regra "Cliente pode cancelar/reagendar apenas com mais de 12h de
> antecedência"**, das Regras de negócio. O cliente passa a poder cancelar **a qualquer
> momento**, inclusive na hora da reserva — pagando. Registrado como mudança autorizada,
> e não como exceção aberta por engano. Veio de um pedido do dono do coworking, levado
> pela recepcionista em áudio.

#### O PROBLEMA, na voz da recepcionista
*"A Giovanna Fono cancelou hoje de manhã a consulta das 6h da tarde, então vai ser
cobrada, mas eu cancelei no sistema. Na hora de tirar o relatório vai parecer que ela não
veio, só que ela vai ter que pagar porque cancelou fora do horário."*

Ela está certa, e foi conferido no código: reserva CANCELADA fica **fora de tudo que é
cobrança** — não entra no demonstrativo (`demonstrativos.ts:223`), não entra nas horas por
cliente (`relatorios.ts:446`) e o "Recebi no balcão" a recusa (`financeiro.ts:1485`). Isso
está certo pela regra "hora desmarcada não é hora usada". **O que faltava era um terceiro
caminho:** o cancelamento que continua sendo cobrado. A equipe só tinha duas saídas ruins —
cancelar (perde a cobrança) ou deixar de pé (a agenda mente dizendo que a pessoa veio).

**Medido em produção em 08/12/2026:** das 42 canceladas, **30 foram canceladas com menos de
24h** e 25 com menos de 12h. O caso não é raro.

#### A TABELA DA COBRANÇA (palavra do dono)
| Quando o cliente cancela | Cobrança |
|---|---|
| mais de **24h** antes | nada |
| **24h ou menos**, até 12h | **50%** do valor da reserva |
| **12h ou menos**, até a hora da reserva | **100%** do valor |

- O valor é **o congelado na reserva**, nunca um recálculo pela tabela de hoje.
- **A COBRANÇA NUNCA É ZERADA POR UMA RESERVA NOVA.** Palavra do dono: *"ela pode reservar
  novamente uma outra data, só que ela precisa pagar. Não vai zerar ela, não vai isentar ela
  da reserva cancelada, em nenhuma hipótese."* A reserva nova é outra coisa; a taxa da
  cancelada continua de pé. **Não existe crédito, não existe abatimento** — e isto fica
  escrito porque "aproveitar o valor na próxima" é exatamente o que alguém acrescentaria
  depois achando que é gentileza.
- **O SISTEMA MARCA SOZINHO** (decisão do dono, entre três opções). Todo cancelamento dentro
  da janela já nasce com o valor gravado; ninguém precisa lembrar de marcar.

#### NÃO EXISTE "REMARCAR" DENTRO DE 24H PARA O CLIENTE
Hoje cancelar e remarcar passam pela **mesma porta** de 12h (`minhas-reservas.ts:181`, e o
`:296` exige que o horário NOVO também esteja a mais de 12h). Deixando como está, **a regra
da cobrança não valeria nada**: faltando 21h o cliente clicaria em "Remarcar", jogaria a
reserva para a semana seguinte **sem pagar**, e depois cancelaria essa com folga, de graça.
Ele teria desistido faltando 21 horas e pagado zero.

A decisão do dono é **o cliente cancela e faz uma reserva nova**, pagando a taxa. Então
dentro de 24h a tela **não oferece remarcar** — só cancelar, com o valor na frente. É a
mudança menor possível: essa linha já existia em 12h e só se move para 24h.

**A recepção continua sem prazo nenhum**, como sempre foi: ela remarca de graça quando faz
sentido (sala quebrada, problema do coworking). Essa é a porta humana, e é o que atende quem
só quer empurrar uma hora — o cliente liga. **Fica registrado que ela é também a última porta
aberta:** remarcar pelo balcão dentro de 24h não gera cobrança, e quem decide é uma pessoa.

#### A AGENDA: o cancelamento de graça SOME, o cobrado FICA EM VERMELHO
Pedido do dono, com o exemplo dele: *"você vai ter uma reunião amanhã 18h. Eu cancelo agora,
some do sistema. Agora, se eu entro às 21h e cancelo, o meu nome fica lá, Vinícius, e vai
ficar em vermelho."*

| Cancelamento | Na agenda |
|---|---|
| mais de 24h antes (de graça) | **some**. Nem "cancelado", nem nome riscado |
| dentro de 24h (cobrado) | **fica em vermelho**, com a hora do cancelamento, quantas horas faltavam e o valor |

- **O horário continua aparecendo LIVRE** para outro cliente marcar, nos dois casos — o dono
  confirmou que isso já funciona e *"não está tendo problema"*.
- **O dado que falta JÁ EXISTE.** Conferido em produção: das 43 canceladas, **43 têm
  `cancelado_em` gravado**, e esse campo **já viaja até a tela** (`tipos.ts:80`) — só nunca
  foi desenhado. É por isso que a recepcionista abre o WhatsApp para saber a que horas a
  pessoa cancelou: a informação está a um passo da tela.
- Hoje toda cancelada aparece igual, com **o nome riscado e borda vermelha**
  (`cores.ts:25`) — exatamente o *"só fica riscado lá"* do áudio, sem distinguir a que se
  cobra da que não.
- **O SISTEMA FAZ A CONTA, não a equipe.** O dono pediu a hora *"para a gente poder fazer a
  conta"*; como o sistema já sabe o valor e a hora, o bloco diz direto
  *"cancelada faltando 11 h · cobrar R$ 20,00 (50%)"*. Mesma regra da casa desde os R$ 70
  cobrados a mais da planilha da Toca: nenhum total é digitado nem calculado de cabeça.
- **Cancelamento de graça some por padrão, mas com uma chavinha "mostrar canceladas"** no
  dia. Sem ela a equipe perderia o botão **"Desfazer cancelamento"**, que só existe clicando
  no bloco, e um cancelamento feito por engano ficaria sem volta.

#### O PIX: CNPJ COPIÁVEL (decisão do dono, 09/12/2026)
Campo em Configurações → Mensagens com a **chave Pix (o CNPJ da Mult)**, que a mensagem de
cancelamento cobrado leva junto com o valor. Foi o escolhido entre quatro:
- **CNPJ copiável** — o escolhido. É o que a plaquinha do empório já diz. Zero integração;
- "Pix Copia e Cola" sem valor — também serviria, e o campo do painel aceita trocar depois;
- **foto do QR code** — o sistema já sabe mandar imagem (o PDF do demonstrativo), mas o QR
  de valor fixo não serve: o valor muda a cada cancelamento;
- **link com o valor dentro** — exigiria conta de cobrança no banco, ou seja, entrar em
  sistema de pagamento, que o MVP decidiu não ter.

#### ONDE O DINHEIRO TEM DE APARECER
- **demonstrativo** (o caso da Giovanna, que paga no fim do mês): linha própria,
  *"Cancelamento fora do prazo · 11/12 18h · R$ 20,00"*. **Não vira "hora usada" e não come a
  cota de horas do plano** — ela não usou a sala;
- **"Recebi no balcão"**: passa a aceitar a cancelada, **pelo valor cobrado**, não pelo cheio;
- **faturamento do cliente e da empresa**: entra, porque é dinheiro de verdade. **As horas
  continuam fora** — "hora desmarcada não é hora usada" segue valendo, e é o que mantém os
  dois números da tela sem se contradizer.

#### O QUE NÃO RETROAGE
As **43 reservas já canceladas** não são cobradas nem reclassificadas. A regra vale daqui
para frente — mandar conta para quem cancelou sob outra regra seria indefensável.

#### Série recorrente: só a ocorrência iminente cobra
Cancelar uma série inteira de 17 datas não gera 17 taxas: as outras 16 estão longe, e só a
próxima cai dentro da janela. É o resultado certo e sai de graça do desenho — fica escrito
para ninguém "consertar" depois.

#### A HORA DO PEDIDO: decidida em 11/12/2026, e NÃO é a hora do sistema

> Isto fecha o **caso 1** do "ainda em aberto" de 09/12. O caso 2 (dispensar) está
> construído, mas a última palavra escrita do Luã sobre ele foi *"ainda deixa pendente"* —
> está na prévia para o dono olhar e confirmar, e nada impede tirá-lo.

**O problema, que ia acontecer toda semana:** a cliente manda mensagem às 10h de segunda
pedindo para desmarcar a reserva de terça às 18h (faltavam 32h, sem cobrança), e a
recepcionista só vê e cancela no sistema às 16h de terça. Carimbando a hora em que **o
sistema** foi mexido, o sistema cobraria **100% de quem fez tudo certo**.

**A decisão (palavra do dono, por áudio):** *"seria interessante ter uma configuração manual
em que a própria atendente coloca qual o horário em que a cliente pediu a solicitação de
cancelamento. O sistema calcula sozinho ali e fala assim: 'foi 12 horas antes, foi 24 horas
antes, foi mais do que 24 horas'."*

- **A atendente informa UM dado: quando o cliente pediu.** Ela já vai abrir o WhatsApp de
  qualquer forma — foi ela mesma quem disse *"eu tenho que entrar no WhatsApp para ver que
  horas a pessoa mandou mensagem"*. **Quem faz a conta é o sistema**, e a faixa aparece na
  tela antes de confirmar. Nenhum total é digitado, mesma regra da casa desde os R$ 70
  cobrados a mais na planilha da Toca.
- **O campo vem VAZIO, e vazio significa "agora"** — que é o caso do cliente cancelando pelo
  site. Só a recepção informa hora, e só quando ela é diferente.
- **É o relógio de SÃO PAULO** (`"2026-12-11T10:30"`), nunca um instante universal: a
  recepção digita a hora que leu no WhatsApp e quem converte é o servidor. Lido no navegador,
  um tablet configurado em outro fuso gravaria outra hora e a cobrança sairia de **outra
  faixa**, sem erro aparecer em lugar nenhum. A rota **recusa** data com fuso dentro — é essa
  recusa que impede alguém de voltar a aceitar um instante ISO.
- **Duas recusas, as duas sobre dado impossível:** hora no **futuro** (ninguém pediu ainda) e
  hora **anterior à criação da reserva** (não se pede o cancelamento de algo que não foi
  marcado). Sem a segunda, um erro de digitação no ano viraria uma antecedência gigante e a
  cobrança **desapareceria**, calada.
- **O dado fica CERTO, em vez de remendado.** Tratar este caso como "dispensa" faria o
  histórico dizer *"a equipe perdoou essa cliente"* quando a verdade é que **ela nunca devia
  nada** — e o relatório passaria a parecer que o coworking perdoa muita gente.

**A IDEIA DO INSTAGRAM FOI LEVANTADA E RECUSADA PELO PRÓPRIO DONO**, e fica registrada para
ninguém propor de novo: ler as mensagens do Instagram em tempo real e detectar o pedido de
cancelamento sozinho. Palavra dele: *"o problema é que a interpretação pode ser um perigo,
porque o sistema pode interpretar errado e, por mais que ela tenha pedido cancelamento, o
contexto todo da conversa dá a entender que não"*. Um pedido lido errado viraria cobrança
errada **que ninguém revisa**, e o estrago é no bolso do cliente.

#### "Dispensar esta cobrança" — construído, confirmação do dono pendente
- Para o outro caso, que é diferente: a hora está certa e **o coworking decide não cobrar** —
  o ar quebrou e fomos nós que pedimos para desmarcar, ou é cortesia a um mensalista antigo.
- **Motivo obrigatório** e registro no **Histórico de ações**
  (`COBRANCA_CANCELAMENTO_DISPENSADA`), igual à exclusão de reserva: daqui a seis meses
  ninguém lembra por que aquela taxa foi perdoada.
- **O VALOR NÃO É APAGADO**, só marcado como dispensado (`cancelamentoDispensadoEm`). Apagar
  faria o histórico dizer que nunca houve cobrança — e a tela não teria como mostrar **quanto**
  foi perdoado. A reserva continua aparecendo na agenda, em cinza tracejado.
- **Dispensa não se desfaz nem se repete:** a segunda tentativa é recusada, e reserva sem taxa
  também é. O banco tem a trava (`reserva_dispensa_exige_cobranca`): dispensa sem cobrança
  faria a equipe procurar um valor perdoado que nunca existiu.

### Cancelamento cobrado — CONSTRUÍDO na prévia em 11/12/2026

> As cinco partes, numa sentada, com autorização do dono para não parar entre elas:
> *"faz um, testa, já faz o outro logo em seguida. Não precisa ficar me pedindo."*
> **Está na `previa`. Não vai ao oficial antes de o dono olhar** — ver a ressalva da dispensa.

#### Parte A — a conta e a marcação
- `src/lib/cancelamento-cobrado.ts` é **módulo puro, sem banco**, e é a ÚNICA conta: o site, a
  recepção, a série e a tela usam ela. A tela roda a mesma função enquanto a recepcionista
  digita a hora, e por isso o servidor manda os **ingredientes** (início, valor congelado e os
  três números), nunca um valor pronto — duas contas do mesmo número é como começam dois
  valores que discordam.
- **Quatro colunas nulas na reserva**, e as quatro nascem vazias: a regra **não retroage**, e
  as 43 canceladas de antes ficam como estão.
- **Três travas no banco**, cada uma por um motivo: percentual e valor **andam juntos** (um
  sozinho é meia cobrança, que a tela não sabe mostrar); dispensa **exige** cobrança; e
  **cobrança só existe em reserva CANCELADA** — sem essa, o "Desfazer cancelamento" deixaria
  uma reserva ATIVA com taxa pendurada, e o demonstrativo cobraria a taxa de uma reserva que
  vai acontecer.
- **A janela de 12h virou 24h no MESMO parâmetro** (`janelaCancelamentoHoras`), e isso é
  deliberado: é o mesmo número que diz até quando o cliente **remarca** sozinho. Fossem dois,
  a equipe poderia configurar uma janela em que cancelar custa 50% e remarcar continua de
  graça — e quem quisesse escapar da taxa remarcaria para longe e cancelaria depois com folga,
  **pagando zero**. Há teste.
- **As fronteiras caem do lado da cobrança:** 24h **em ponto** já cobra 50%, 12h em ponto já
  cobra 100%. Errar o sinal de uma dessas comparações não dá erro nenhum — o cliente descobre
  no extrato dele. Há teste nos quatro lados (24h, 24h01, 12h, 12h01).
- **Em centavos:** 50% de R$ 33,33 dá R$ 16,67, nunca R$ 16,665.
- **A antecedência negativa é guardada com o sinal:** quem avisa duas horas DEPOIS do início
  existe, e esconder o sinal faria a tela dizer "faltavam 0 h".

#### Parte B — a agenda
- **O de graça SOME; o cobrado FICA EM VERMELHO**, com a hora do cancelamento, quantas horas
  faltavam e o valor já calculado (*"cancelada faltando 11 h · cobrar R$ 20,00 (50%)"*). É o
  pedido do dono, com o exemplo dele.
- **A frase vem PRONTA DO SERVIDOR.** Refazer a conta no navegador poria a regra de fuso em
  dois lugares, e o navegador do operador pode estar em outro.
- **O cobrado NÃO tem o nome riscado.** O risco significa "isto não conta mais" — e aqui
  conta: há dinheiro a receber. O dispensado é cinza tracejado.
- **Uma chavinha "mostrar canceladas sem cobrança"** traz de volta o que sumiu. Sem ela a
  equipe perderia o **"Desfazer cancelamento"**, que só existe clicando no bloco, e um
  cancelamento feito por engano ficaria sem volta.
- **O horário continua livre** para outro cliente, nos dois casos — o dono confirmou que isso
  já funcionava e *"não está tendo problema"*.

#### Parte C — a tela do cliente
- **Cancelar liberado a qualquer hora, com o valor NA FRENTE antes de confirmar**, e de novo
  na tela do código: ele pede um código novo do WhatsApp para cancelar, e é ali que a última
  chance de desistir acontece.
- **"Remarcar" DESAPARECE dentro de 24h** (em vez de aparecer desabilitado), e a tela explica
  que dentro desse prazo é pela recepção. É o que sustenta a taxa: deixando remarcar, o
  cliente jogaria a reserva para a semana seguinte e cancelaria depois de graça.
- **A mensagem diz, por escrito, que uma reserva nova NÃO substitui a taxa** — palavra do
  dono: *"não vai zerar ela, não vai isentar ela da reserva cancelada, em nenhuma hipótese"*.
  **Não existe crédito nem abatimento**, e isso está escrito porque "aproveitar o valor na
  próxima" é exatamente o que alguém acrescentaria depois achando que é gentileza.
- **A política de cancelamento do site saiu do código.** O texto é editável e tem três
  variáveis (`{{horas}}`, `{{horasIntegral}}`, `{{percentual}}`), trocadas numa **única
  passada**. Em três `replace` seguidos, o de `{{horas}}` passaria primeiro e
  `{{horasIntegral}}` nunca mais seria encontrado — o site mostraria "24Integral" no meio da
  frase, sem erro nenhum aparecer.

#### Parte D — onde o dinheiro aparece
- **No demonstrativo, linha própria**, com o dia da reserva e a porcentagem. **Não vira hora
  usada e não come a cota do plano** — a pessoa não usou a sala, e deixar a taxa consumir a
  cota tiraria dela uma hora que ela ainda pode marcar.
- **Congela na emissão**, como o resto do documento: dispensar a taxa depois **não muda** o
  que o cliente recebeu. Há teste.
- **"Recebi no balcão" passou a aceitar a cancelada — PELO VALOR DA TAXA.** Cobrar o valor
  cheio seria cobrar a sala que a pessoa não usou. Continua recusando o cancelamento de graça
  e o **dispensado**, com mensagens diferentes: "dispensada" e "não há cobrança" levam a equipe
  a lugares diferentes.
- **O aviso de diferença da agenda compara o caixa com a TAXA**, não com o valor da reserva.
  Era o erro mais fácil de cometer aqui: uma taxa de 50% paga corretamente apareceria como
  "falta metade", e a recepção cobraria **duas vezes** a mesma cliente. Há teste.
- **Entra no faturamento do cliente e da empresa; as horas continuam fora.** É dinheiro de
  verdade, e "hora desmarcada não é hora usada" segue valendo — por isso a tela mostra
  **0 h e R$ 20,00** sem se contradizer.

#### Parte E — as mensagens
- **Modelo próprio** (`cancelamento_cobrado`, o décimo segundo), com `{{valor}}` e `{{pix}}`.
  São duas mensagens diferentes de propósito: uma diz "está cancelada, tudo certo" e a outra
  diz "está cancelada **e** você precisa pagar tanto". Com um texto só, quem cancelou com uma
  semana de antecedência leria sobre cobrança.
- **A escolha de qual texto sai mora num lugar só** (`src/lib/aviso-de-cancelamento.ts`), e as
  três portas que cancelam usam ela. Escrita em cada rota, bastaria uma esquecer o caso cobrado
  para o cliente ser cobrado e receber a mensagem dizendo que estava tudo certo — e **ninguém
  do coworking veria**, porque a mensagem vai para o telefone dele.
- **O valor da mensagem é o COBRADO**, nunca o da reserva: na faixa de 50% são números
  diferentes, e mandar o cheio cobraria o dobro.
- **A chave Pix é lida pelo próprio módulo**, e não recebida de quem chama — mesmo motivo de o
  valor não vir da tela. Uma rota que esquecesse de passar a chave mandaria a mensagem com o
  Pix em branco.
- **Chave VAZIA é estado normal:** a mensagem **sai de todo jeito** (diferente do convite de
  avaliação, que simplesmente não é enviado) e o cliente pede o Pix na recepção. O que não pode
  é ele receber `{{pix}}` escrito no meio da frase — há teste.
- **O modelo entra pela MIGRAÇÃO, não pelo seed:** o deploy roda `migrate deploy` e não roda o
  seed. Modelo só no seed nunca chegaria em produção, e o cliente seria cobrado **sem receber
  aviso nenhum**. O valor de enum novo foi em migração separada, como sempre.
- **Não se valida o formato da chave** de propósito: chave Pix pode ser CNPJ, CPF, telefone,
  e-mail ou aleatória. Recusar o formato faria o sistema impedir uma chave que funciona. O que
  é recusado é texto gigante colado por engano.

#### O defeito que o teste da Parte E encontrou, e que não era do cancelamento
`aguardarEnviosPendentes` só conhecia envios já disparados. O aviso novo **lê a chave Pix no
banco antes** de montar a mensagem, e nesse intervalo a fila aparecia **vazia**: o desligamento
ordenado do servidor cortaria a mensagem antes de ela existir, e o teste viu "nenhuma mensagem
enviada" sem haver defeito no cancelamento. Agora há `acompanharEnvio`, que registra o
**preparo**, e a espera olha as duas filas em laço — um preparo que termina acrescenta um envio
novo, então esvaziar a primeira não significa que acabou.

#### Dois achados de fora do escopo, consertados no caminho
1. **A prévia do demonstrativo somava um total diferente do documento.** O "Valor total" da
   tela não incluía o empório — o tipo da tela nem tinha o campo. A tela discordava do PDF e
   do que ficava salvo, que é a doença da planilha da Toca por outra porta.
2. **O Histórico de ações imprimia o nome cru de três ações** (`ESTENDIDA`, `STATUS`,
   `COMPLEMENTO`). A lista de verbos virou um `Record` do tipo inteiro, então **esquecer uma
   ação nova agora é erro de compilação** — era isso que faltava.

#### 70 testes, e por que eles são deste tamanho
Cada defeito aqui é **silencioso**: a linha continua parecendo certa e quem descobre é o
cliente, no bolso. Os quatro mais importantes foram **provados vermelhos antes de verdes**,
degradando o código de propósito:

| Degradação | O que falhou |
|---|---|
| "Recebi no balcão" lançando o valor cheio | o teste dos R$ 20,00 × R$ 40,00 |
| o demonstrativo ignorando a dispensa | a taxa perdoada voltava a ser cobrada |
| o caixa comparando com o valor da reserva | a taxa paga aparecia como "falta metade" |
| o aviso mandando sempre o texto de sempre | o cobrado não recebia valor nem Pix |

### Ficou para DEPOIS do deploy da 2.0 — lista da revisão de 01/12/2026

> Nada daqui é perda de dinheiro nem vazamento de acesso: é tela confusa, mensagem crua e
> caso de corrida raro. Registrado para não se perder. **Nenhum item foi construído.**

**Empório**
1. **A contagem reconcilia contra o estoque de HOJE, não contra o dia da ficha.** Lançar
   a ficha de três dias atrás depois de outros movimentos dá ajuste errado. O caminho
   normal (ler a ficha de ontem hoje) está certo.
2. **Consumo lançado errado não se corrige nem se apaga.** Hoje a saída é um movimento de
   ajuste no estoque, que não desfaz a cobrança.
3. **A "leitura anterior" do café é a mais recente de todas**, não a anterior ao dia da
   ficha. Lançar uma ficha atrasada é recusado por "leitura menor que a anterior".

**Agenda e caixa**
4. **"Recebi no balcão" só aparece na reserva ATIVA**, não na CONCLUIDA — e nunca pergunta
   a forma de pagamento (a rota aceita). O aviso do item 7 já aparece na concluída.
5. **Dois cliques simultâneos em "Recebi" dão 500** (o índice único recusa o segundo). O
   dinheiro **não** dobra; a tela é que mostra erro feio.

**Financeiro e formulários**
6. **Valor com ponto de milhar é recusado:** `"1.250,00"` não passa, só `"1250,00"` — e em
   alguns caminhos o erro cru do Prisma chega à tela.
7. **Data impossível (31/02) vira outra data em silêncio**, em vez de ser recusada.
8. **Valor acima de 99.999.999 e quantidade de consumo sem teto dão 500** em vez de recusa
   explicada.
9. **`?meses=abc` derruba o painel do financeiro** em vez de cair no padrão.
10. **A lista de cobranças do contrato fica em "Carregando…"** depois de um clique, quando
    o pedido falha.
11. **Erro de rede aparece como "nada encontrado"** em várias buscas — a equipe acha que o
    cliente não existe.

**Acesso**
12. **Dois pedidos simultâneos podem furar a trava da "última pessoa com acesso ao
    financeiro"** (e, do mesmo jeito, a da contagem do dia). A trava correta é do banco; a
    da aplicação confere antes e grava depois.
    O "dispensar a cobrança do cancelamento" (11/12/2026) tem a mesma forma: confere que
    há taxa e que ela não foi dispensada, depois grava. Dois cliques ao mesmo tempo
    gravariam **duas linhas no histórico** da mesma dispensa — o valor dispensado é o
    mesmo, então não há estrago de dinheiro, só um registro repetido.

**Achado fora da revisão, no caminho**
13. **A classe `bg-brand-yellow` não existe** (o token registrado é `--color-brand`, então
    vale `bg-brand`). Em `etapa-nome.tsx` o botão escolhido do "é de empresa mensalista?"
    fica sem o fundo amarelo — ainda se distingue pela borda preta e pelo negrito, mas não
    é o visual desenhado. Classe de Tailwind que não existe **não dá erro nenhum**.

**Achado na conferência antes do deploy de 08/12/2026**
14. **O schema do Prisma e o banco não batem exatamente** (`prisma migrate diff`), e a
    diferença é **idêntica em produção e na prévia** — é antiga, não vem dos reparos.
    Quase tudo é o banco tendo **mais** do que o schema declara, o que não quebra nada:
    índices extras em `reservas` e `lancamentos`, uma trava única em `fotos_sala`, e
    `atualizado_em` com padrão no banco que o schema não declara (o Prisma preenche pelo
    `@updatedAt`, então o padrão nem é usado). As chaves estrangeiras aparecem como
    "removida e acrescentada" nas mesmas colunas — é ruído de nome, não mudança.
    **O único objeto que o código pede e o banco NÃO tem** é o índice `(categoria, ordem)`
    em `produtos`, tabela de 30 linhas: sem efeito prático.
    Por que importa mesmo assim: uma migração futura gerada pelo Prisma pode tentar
    "arrumar" isso sozinha e mexer em índice de tabela grande em produção. O conserto é
    uma migração escrita à mão que alinhe as duas pontas, de propósito.
    **RESOLVIDO em 08/12/2026** — ver "O schema e o banco voltaram a bater". E o item era
    mais grave do que esta anotação dizia: a diferença incluía **12 chaves estrangeiras**
    que o banco tem como RESTRICT e o schema não declarava.

### O schema e o banco voltaram a bater (08/12/2026)

> Isto fecha o **item 14** da lista de pendências. Nenhuma linha de dado foi tocada: a
> correção é quase toda **no schema**, que é um arquivo de texto, mais um índice novo
> numa tabela de 30 linhas.

#### O QUE ESTAVA EM JOGO, e não era "arrumação"
`prisma migrate diff` apontava **34 diferenças** entre o que o `schema.prisma` declara e
o que o banco tem de verdade — as mesmas em produção e na prévia, então antigas. A
anotação do item 14 dizia que "quase tudo é o banco tendo mais do que o schema declara, o
que não quebra nada". **Estava incompleta, e a parte que faltava é a perigosa.**

**Doze chaves estrangeiras estão como `ON DELETE RESTRICT` no banco** — escritas à mão,
de propósito, porque cada uma é uma decisão registrada neste arquivo ("empresa não se
exclui", "área de atuação não se exclui", "categoria não se exclui"). **O schema não
declarava nenhuma delas.** E o padrão do Prisma para relação opcional é `SET NULL`.

Consequência: no dia em que alguém rodasse `prisma migrate dev` para qualquer coisa — uma
coluna nova, um campo novo —, o Prisma geraria sozinho uma migração **rebaixando as 12 de
RESTRICT para SET NULL**. Aí apagar uma empresa deixaria as reservas dela **de pé, com o
dono em branco**, em silêncio. Ninguém pediu isso, ninguém leria a migração linha a linha,
e o erro só apareceria num relatório meses depois, com reservas sem empresa.

A mesma migração gerada **apagaria 6 índices** que existem no banco e o schema não
declara, inclusive os de `reservas` — a tabela que mais cresce.

#### O CONSERTO: declarar a verdade, não mudar o banco
- **12 × `onDelete: Restrict`**, 1 × `onUpdate: NoAction`, 7 × `@default(now())`,
  1 × `@unique` e **6 índices** passaram a estar escritos no schema. Zero mudança no banco:
  o schema só passou a dizer o que já era.
- **O único objeto que faltava de verdade** era o índice `(categoria, ordem)` em
  `produtos` (30 linhas). Virou a migração `20261208100000_schema_e_banco_alinhados`, com
  uma linha de SQL e um comentário longo explicando as 34 diferenças — para a próxima
  pessoa não desfazer.
- `prisma migrate diff` agora diz **"No difference detected."**

#### DOIS DETALHES QUE QUASE PASSARAM
- **O nome do índice tem de ser escrito à mão** (`map: "reservas_avaliacao_fim_idx"`): o
  nome que o Prisma geraria sozinho seria
  `reservas_avaliacao_enviada_em_avaliacao_nao_aplicavel_fim_idx`. Sem o `map`, o diff
  continuaria pedindo para apagar um e criar o outro — ou seja, a correção não corrigiria.
- **`clientes_empresa_id_fkey` foi deixada em paz de propósito.** Ela é `SET NULL` no banco
  e `SET NULL` no Prisma — não estava na lista. Pôr `Restrict` ali "por simetria" criaria
  uma diferença nova e mudaria uma regra que ninguém pediu para mudar.

#### 4 TESTES, e eles existem porque a falha é silenciosa
Nada aqui dá erro: uma chave rebaixada continua aceitando reserva, e um índice apagado só
deixa a consulta lenta. Então os testes **leem o banco** (`information_schema`) e cobram:
as 12 chaves existentes **e** RESTRICT; `telefones_empresa` ainda CASCADE (é a única que
deve apagar em cascata); os 6 índices presentes; a trava única de `fotos_sala`.

O teste das chaves **confere a lista de nomes inteira antes de olhar a regra de cada uma**.
Sem isso, uma chave que desaparecesse passaria no teste — ele só olharia as que achou.

#### NO AR: prévia e produção, 09/12/2026 (commit `f9aed10`)
Levado **primeiro à prévia** e só depois à `main`, embora a migração fosse inofensiva —
ela tem **uma instrução só**, um `CREATE INDEX` numa tabela de 30 produtos, e não encosta
em linha nenhuma. Nos dois: **54 migrações aplicadas, 0 falhadas**, o índice no lugar, as
**21 chaves RESTRICT** de pé, site 200, rota protegida 401, **0 linhas de erro no log** e
`prisma migrate diff` dizendo **"No difference detected."** dentro do container. Em
produção, 275 reservas, com hash do conteúdo de reservas, clientes e lançamentos gravado.
O backup diário das 03:00 do próprio dia serviu de rede — não houve backup manual, porque
um `CREATE INDEX` não tem como perder dado.

**Conferido vermelho antes de verde:** o banco de teste foi degradado de propósito (uma
chave rebaixada para SET NULL, um índice apagado, a trava única removida) e 3 dos 4 testes
falharam, cada um apontando o seu. Depois o banco de teste foi restaurado.

### O ensaio das 7 correções na PRÉVIA (08/12/2026)

> Os 9 commits de 01 e 07/12 foram para a branch `previa` **antes** da `main`, por
> decisão do dono. Dois deles trazem migração, e nenhuma havia sido ensaiada com
> dados reais. A `main` ficou intocada em `c69a9e7` (a 2.0 no ar) durante todo o ensaio.

#### Por que a prévia é o lugar certo deste ensaio, e não uma cópia qualquer
**Produção não tem as linhas que a migração religa.** Medido em 08/12: 1 lançamento
(do empório), **nenhum com contrato**, nenhum contrato cadastrado. O
`UPDATE ... WHERE contrato_id IS NOT NULL` de `cobranca_lembra_o_mes` não encostaria
em nada ali.

**O banco da prévia tem 2 cobranças de mensalidade com contrato** (novembro e dezembro
de 2026, do mesmo contrato). Ou seja: é lá que o religamento tem o que religar, e o
ensaio deixa de ser cerimônia.

**Isto tem prazo.** Quando a equipe cadastrar os contratos das salas mensais e gerar as
cobranças, produção passa a ter essas linhas. A janela em que esta migração é inofensiva
no oficial é AGORA; depois, o ensaio volta a ser obrigatório pela regra de sempre.

#### O resultado
| Conferência | Resultado |
|---|---|
| as 2 migrações | aplicadas, 53 no total, **0 falhadas** |
| hash do conteúdo de 6 tabelas | **idêntico** antes e depois |
| as 2 cobranças | ganharam `contrato_origem_id` = o contrato certo |
| linha sem contrato que ganhou memória | **0** |
| índice, trava e valor de enum novos | os quatro no lugar |
| site, login, `/admin/*` protegido | ok, 0 linhas de erro no log |

As seis tabelas com hash: clientes, reservas, demonstrativos, contratos_mensais,
consumos_emporio e **as 19 colunas antigas de lancamentos** — hashear a tabela inteira
mudaria o número só por existir coluna nova, e não provaria nada.

#### O DEFEITO DO ITEM 6 FOI REPRODUZIDO COM OS DADOS REAIS, e é o que valeu o ensaio
Encenado o caso de verdade: dezembro desvinculado (renegociado) e, depois, alguém
clicando em "gerar dezembro" outra vez.

| | Resultado |
|---|---|
| **com** a trava nova | recusado pelo banco |
| **sem** ela (removida só dentro do ensaio) | passou: **2 cobranças de dezembro, R$ 4.800** |

É exatamente o que a correção descreve — duas linhas, cada uma parecendo certa, e o
cliente com o dobro da mensalidade. **Teste que passa prova que o código está certo; isto
prova que o defeito existia.** Vale repetir o método: ensaio de migração deve tentar
fazer a coisa errada, não só conferir que a certa ainda funciona.

#### COMO ENSAIAR SEM GRAVAR NADA
As duas tentativas rodaram dentro de `BEGIN; … ROLLBACK;`, **inclusive o `DROP INDEX`** —
no PostgreSQL a criação e remoção de índice também é transacional, então a trava volta ao
lugar sozinha. Depois dos ensaios o hash foi conferido de novo: **idêntico**. Dá para
testar a recusa de uma trava num banco com dados reais sem deixar marca.

#### Detalhes que custaram atenção
- **A primeira tentativa recusou pela trava ERRADA.** Mexer na competência de uma linha
  que ainda tem contrato cai na trava antiga (`lancamentos_contrato_competencia_key`), e
  isso não prova nada sobre a nova. O defeito só existe na linha **desvinculada** — foi
  preciso simular o desvincular primeiro.
- A `previa` estava 11 commits atrás e o push foi **avanço direto**, sem mesclagem: a
  branch nunca tinha recebido a junção da 2.0 (`adaa5aa`) nem o `c69a9e7`.
- A senha do banco da prévia foi lida para um arquivo temporário e **apagada no fim**;
  ela nunca passou pela tela.


### O deploy dos 7 reparos no oficial (08/12/2026)
- **No ar às 17:01, commit `b8b5281`**, pelo push na `main` (deploy automático). 53
  migrações aplicadas, 0 falhadas, 0 linhas de erro no log.
- **Nenhum dado se mexeu:** hash do conteúdo de **11 tabelas** idêntico antes e depois
  (reservas, clientes, empresas, demonstrativos, lançamentos, usuários, ações, espaços,
  salas, profissões, consumos). 269 reservas antes e depois.
- As duas migrações **não tinham o que religar em produção** (1 lançamento, nenhum
  contrato). O religamento foi ensaiado na `previa`, que tinha 2 cobranças com contrato.
- Backup manual antes, com quatro provas:
  `producao-antes-dos-reparos-01-12-2026-12-08-1658.sql.gz`.

#### A DATA DA IMAGEM NÃO PROVA QUE O DEPLOY ACONTECEU
A regra de conferência era "a imagem é nova?". Aqui ela **não mudou para a data de
agora**: a `main` tinha o mesmo código que a `previa` já havia construído às 13:20, o
build saiu bit a bit igual, e o **Docker reaproveitou a imagem** — as duas tags apontam
para o mesmo id (`52ad40af2c8d`). A data ficou sendo a da construção da prévia.

**O que prova, e na ordem certa:**
1. `docker ps` — o container subiu agora (aqui: 17:01:12);
2. `docker logs` — as migrações aplicadas e o "Ready";
3. o site abrindo;
4. ~~uma rota NOVA pedida sem login: 401 significa que ela existe~~ — **isto está
   ERRADO, e foi corrigido em 11/12/2026. Ver a seção seguinte.**

Isto não é um defeito do deploy — é um defeito da **conferência**. Ela passaria também
num caso em que o deploy NÃO tivesse acontecido, se a data já estivesse diferente por
outro motivo.

#### A ROTA NOVA SEM LOGIN NÃO PROVA NADA (corrigido em 11/12/2026)

> Isto corrige o passo 4 logo acima, que eu escrevi em 08/12 e usei como "a prova mais
> direta". Ele não prova nada neste sistema.

**O middleware exige login em TUDO que começa com `/api/admin`.** Ele responde 401
**antes** de o Next decidir se a rota existe. Então 401 numa rota de `/api/admin` quer
dizer apenas "preciso de login" — não diz se o código novo está no ar.

**Conferido pedindo uma rota inventada:**

| Pedido, sem login | Resposta |
|---|---|
| `/api/admin/reservas/abc/dispensar-cobranca` (a rota NOVA) | 401 |
| `/api/admin/reservas/abc/cancelar` (rota antiga) | 401 |
| `/api/admin/reservas/abc/nao-existe` (**inventada**) | **401** |

A rota inventada responde igual à nova. **A conferência passaria num deploy que não
aconteceu** — que é exatamente o defeito que a seção anterior existe para apontar, eu
cometendo-o de novo na linha de baixo.

**O que prova de verdade: procurar no BANCO algo que só existe no código novo.** A
migração nova no log, a coluna nova, o modelo de mensagem novo, o parâmetro novo —
nenhum deles pode estar ali se o deploy não rodou.

**Para rota PÚBLICA (`/api/publico/…`) o teste antigo continua valendo**, porque ali não
há porteiro na frente: 404 ali é código velho de verdade.

**A lição maior:** conferência que não pode FALHAR não é conferência. Antes de confiar
num sinal de deploy, vale perguntar "o que eu pediria para ver isto dar errado?" — aqui
bastou pedir uma rota que não existe.

### A janela de produção JÁ ERA 24h desde 22/09/2026 (descoberto em 11/12/2026)

> Achado ao conferir produção antes do deploy do cancelamento cobrado. **Corrige o que
> estava escrito neste arquivo**, que falava numa "janela de 12h" como se fosse o que
> rodava no oficial.

- **`janelaCancelamentoHoras` está em `24` em produção, com `atualizado_em` de
  22/09/2026** — a equipe mudou pelo painel, e ninguém registrou aqui. O `12` que este
  arquivo citava era o padrão do **seed**, nunca o valor que estava no ar.
- **O que isso significa na prática:** desde setembro, o cliente no oficial **só**
  conseguia cancelar ou remarcar com **mais de 24h** de antecedência. Dentro de 24h ele
  não conseguia nada — tinha de ligar para a recepção.
- **Consequência boa para este deploy:** o `UPDATE` da migração põe `24`, que é o valor
  que já está lá. **Em produção ele não muda número nenhum**, só a descrição do campo.
  A regra nova não aperta o prazo de ninguém: ela **abre** o que estava fechado — o
  cliente passa a poder cancelar dentro das 24h, pagando.
- **A lição:** parâmetro editável no painel **não tem o valor do seed**. Antes de
  escrever "a janela é de X horas" neste arquivo, ler `configuracoes` no banco de
  produção. O número do código é o de uma instância recém-criada, e mais nada.

### O cancelamento cobrado foi para o OFICIAL (11/12/2026)

> Decisão do dono, no mesmo dia da construção: *"isso tudo que você fez foi na prévia
> só, cara. O ideal já seria mandar tudo pro principal mesmo."* A `previa` recebeu o
> código às 13:56 e o oficial às 14:30 — o ensaio com dados reais aconteceu na prévia
> meia hora antes, como a regra da casa pede.

- **No ar às 14:30:16 (São Paulo), commit `64bc6bf`**, pelo push na `main`. A `main`
  ficou **idêntica à `previa`** (avanço direto, sem mesclagem).
- **58 migrações aplicadas, 0 falhadas**, 0 linhas de erro no log, site e as rotas
  públicas em 200, `prisma migrate diff` dizendo **"No difference detected."** dentro do
  container.
- Backup manual antes, com quatro provas: abre, dump **completo**, 36 tabelas, **280
  reservas** dentro —
  `/opt/backups/multcoworking/producao-antes-do-cancelamento-cobrado-12-11-1427.sql.gz`.

#### NENHUM DADO SE MEXEU, e provar isso exigiu o hash das colunas ANTIGAS
O hash da tabela inteira **mudou** em `reservas` e `demonstrativos`, e isso assustou por
um instante. Não era dado: `to_jsonb(linha)` passa a trazer as colunas novas (todas
vazias), então o texto da linha muda **por existir coluna nova**. É a mesma armadilha já
registrada no deploy de 24/11 ("hashear a tabela inteira mudaria o número só por existir
coluna nova").

A comparação certa foi **restaurar o backup num banco temporário** e hashear lá as
mesmas colunas, subtraindo as novas do lado de produção (`to_jsonb(t) - 'coluna'`):

| Tabela | Hash das colunas antigas |
|---|---|
| reservas (280) | `046121b0…` antes **e** depois |
| demonstrativos (8) | `0169fa3d…` antes **e** depois |

Clientes, lançamentos, empresas, usuários e ações registradas: hash da tabela inteira
**idêntico**, porque nenhuma coluna nasceu nelas. O banco temporário foi apagado depois.

#### O que a migração mudou em produção, e o que não mudou
| | |
|---|---|
| `templates_mensagem` | 11 → **12** (o `cancelamento_cobrado`) |
| `configuracoes` | 12 → **15** (os dois prazos novos e a `chavePix`) |
| `reservas` | 4 colunas novas, **todas vazias**; 3 travas novas |
| `demonstrativos` | 1 coluna nova, vazia |
| `janelaCancelamentoHoras` | **24 antes e 24 depois** — o `UPDATE` não mudou número |
| 45 canceladas | **0 com taxa, 0 dispensadas** — a regra não retroagiu |

**A regra nova NÃO apertou prazo de ninguém em produção — ela abriu o que estava
fechado.** Desde 22/09 o oficial rodava com janela de 24h, então o cliente não conseguia
cancelar nem remarcar dentro de 24h de jeito nenhum. Agora ele cancela, pagando.

#### A chave Pix nasceu VAZIA, e isso é o estado normal
O sistema não inventa chave. Enquanto estiver em branco, o cliente cobrado **recebe a
mensagem de todo jeito**, só sem o Pix dentro, e pede na recepção — há teste de que
`{{pix}}` não aparece escrito no meio da frase. **Falta a equipe colar o CNPJ** em
Configurações → Mensagens.

#### O "dispensar esta cobrança" foi junto, sem a confirmação escrita do dono
A última palavra dele sobre isso foi *"ainda deixa pendente"*, e o push de hoje levou o
botão. **Foi decisão de levar tudo**, dita por ele — não descuido. Fica registrado para
quem procurar: se ele não quiser, tirar é só esconder a ação; o valor dispensado nunca
foi apagado do banco, então nada se perde.

### Os três pedidos do dono de 16/12/2026 (construídos na prévia)

> Vieram em três áudios e duas fotos da ficha de papel. Nada foi para o oficial ainda:
> está tudo na branch `previa`, **sem push**, esperando o Luã olhar.

#### 1. O extrato geral do empório, e o que mais vendeu

- **O problema:** em Movimentos, o extrato só aparecia **depois** de escolher um produto,
  e mostrava só aquele. Palavra do dono: *"o dono pediu para que, nessa parte de
  Movimentos, aparecesse também o extrato geral de todos os produtos... Seria interessante
  ter uma métrica de quais produtos mais vendem... Faz em ordem decrescente mesmo."*
- Agora há **duas listas**: "Tudo que mexeu no estoque" (fixa, sempre visível, os 100
  movimentos mais recentes de todos os produtos) e o extrato do produto escolhido, que
  continua como era.
- **O CAIXA NÃO CONHECE PRODUTO, e é por isso que o ranking não sai dele.** O empório
  entra no financeiro como **uma linha por dia e por forma de pagamento** — foi decisão da
  Parte B da Fase 16, para 150 barrinhas não afogarem as 20 contas de verdade. O detalhe
  item a item só existe nos **consumos**, e é de lá que o painel soma.
- **"O que mais vendeu" e "quanto entrou no caixa" são números diferentes, de propósito.**
  O consumo `NA_MENSALIDADE` é venda, mas não está no caixa (vai no demonstrativo). Montar
  o ranking em cima do caixa erraria o mais vendido. Por isso a fatia de cada produto traz
  os dois valores separados, e o da forma "na hora" **bate exatamente** com a fatia
  "Empório" das entradas por categoria — há teste.
- **A ORDEM É POR QUANTIDADE, não por dinheiro** (foi o que ele pediu). O desempate é pelo
  valor e depois pelo nome, para a lista não trocar de ordem sozinha entre dois produtos
  empatados.
- **O LADO DO "SAIU" POR PRODUTO NÃO EXISTE, e isso é consequência de uma decisão antiga,
  não esquecimento.** A reposição registra **só a quantidade**, nunca o custo (decisão do
  dono de 12/11/2026, com a consequência já escrita aqui: *"o sistema controla o estoque
  mas não sabe a margem do empório"*). Então o sistema **não sabe quanto a Mult pagou**.
  Escolha do Luã em 16/12: *"só o lado da entrada, por enquanto"* — o painel mostra o que
  cada produto **trouxe**, e a tela diz por escrito por que o custo não aparece. Ninguém
  digita nada a mais.
- **Cortesia aparece como "cortesia", não como "R$ 0,00"**: os doze botões da máquina de
  café são de graça e existem porque a máquina conta o consumo.
- A barra do gráfico mede **quantidade** (senão ela deixaria de ser decrescente), e o valor
  vai escrito ao lado — mesma regra de todo gráfico do projeto.
- Migração: só um índice novo (`movimentos_estoque_criado_em_idx`). O índice que já havia
  é `(produto, data)` e **não serve** para uma lista sem filtro ordenada por data.
- 13 testes. Commit `20efe7d`.

#### 2. A ficha cadastral da EMPRESA, o cartão e o filtro de telefones

- **O que ele viu:** *"na parte ali de empresas: hoje não existe um filtro naquela parte de
  qual empresa é cada telefone... Tem que ter o botão de editar, que, ao editar, eu consigo
  mudar o nome, de renomear de fato, e conseguir colocar outras informações da empresa."*
- **A ficha veio das FOTOS do formulário de papel** que a equipe preenche hoje: razão
  social, CNPJ, inscrição estadual, endereço, quem assina (com CPF, RG, nacionalidade,
  estado civil e o endereço dele) e os contatos.
- **TABELA SEPARADA (`fichas_empresa`), e esta é a decisão central.** Um `findMany()` do
  Prisma **sem `select` devolve todas as colunas escalares, mas NENHUMA relação**. Morando
  em `empresas`, bastaria um descuido futuro em qualquer consulta para o CPF e o RG de quem
  assina saírem na **lista pública de mensalistas do site**. Há teste conferindo que a rota
  pública devolve exatamente `["id","nome"]`.
- **Os documentos são guardados SÓ COM OS DÍGITOS.** Quem escreve a pontuação é a tela
  (`cnpjVisivel`, `cpfVisivel`, `cepVisivel`). Guardando o enfeite, o mesmo CNPJ digitado
  com e sem ponto viraria dois.
- **CNPJ e CPF têm os dígitos de controle conferidos** (`src/lib/documentos.ts`, módulo
  puro). Documento errado **não dá erro em lugar nenhum**: vai para o contrato e para a
  nota fiscal, e quem descobre é a contabilidade meses depois. O **RG fica de fora de
  propósito** — cada estado emite o dele num formato, e uma regra aqui recusaria documento
  que existe.
- **O nome e a ficha são gravados na MESMA transação.** Em dois pedidos, um nome repetido
  recusado depois da ficha gravada deixaria metade salva. Há teste.
- **Vazio APAGA, ausente FICA** — o contrário da regra do "preço especial por hora", e de
  propósito: lá o campo vinha em branco por descuido e apagá-lo tiraria um preço negociado;
  aqui o formulário manda sempre o que está na tela, e apagar um CNPJ digitado errado
  precisa ser possível.
- **O CARTÃO DA EMPRESA mostra o contrato de mensalista, mas o VALOR só para quem tem o
  Financeiro.** Esta tela é Configurações, aberta a quem não vê o Financeiro — e valor de
  contrato é dinheiro. Quem não tem acesso vê **que** a empresa é mensalista, de qual espaço
  e com quantas horas inclusas, e lê **"valor não exibido"** no lugar do número: um buraco
  faria a pessoa achar que o contrato está incompleto. **Quem decide é o servidor** — ele
  nem manda o número. Há teste comparando um cookie de chefe com um de recepção.
- **O valor é LIDO do contrato, nunca gravado de novo na empresa.** O próprio dono notou a
  sobreposição: *"tudo bem que ele já tem esse botão de cadastrar os mensalistas, mas
  empresas cadastradas é meio que os mensalistas"*. Dois lugares com o mesmo valor é como
  começam dois números que discordam.
- **O filtro de telefones abre em "Sem empresa"**, que é a lista de trabalho — era
  exatamente a reclamação (*"hoje está tudo bagunçado: mostra ali quem está atribuído, quem
  não está"*). "Todos (N)" fica ao lado.
- 22 testes (11 dos documentos, 11 da ficha). Commit `9ee0812`.

#### 3. A ficha cadastral da PESSOA, o PDF anexado e o cartão que vira

- **O pedido:** *"os clientes precisam ter um cartão de cliente, que seria um cartão que
  mostra todas as informações do cliente. É como se fosse uma ficha cadastral... também ter
  a possibilidade de enviar o anexo do PDF desse cadastro... tem que ser possível baixar o
  PDF também depois de anexar, se quiser. Vai que perde o PDF no computador."*
- **A ficha de papel tem DUAS versões** — uma de empresa e uma de pessoa física —, e o Luã
  escolheu fazer **as duas, cada uma com a sua**. A de empresa é a do item 2; esta é
  `fichas_cliente`: CPF, RG, nacionalidade, estado civil, profissão, contatos e endereço.
  Mesma razão de ser tabela separada: ela guarda documento.
- **"PROFISSÃO" AQUI NÃO É A ÁREA DE ATUAÇÃO.** São duas coisas com o mesmo nome: esta é o
  ofício escrito no papel (advogado, contador) e vive no cadastro da pessoa; a outra é
  `reservas.profissao_id`, perguntada em **cada reserva**, e é a que alimenta o relatório.
  Misturar faria o relatório mudar sozinho quando alguém corrigisse um cadastro. Há teste
  provando que mexer numa não mexe na outra.

##### O PDF FICA NO BANCO (decisão do Luã, 16/12/2026)
Entre as três opções, ele escolheu o banco, e as razões ficam registradas:
- as credenciais do **Cloudinary estão VAZIAS na prévia de propósito** (para a prévia não
  apagar foto de verdade do site). O anexo simplesmente **não funcionaria justamente onde o
  dono confere**;
- o módulo de Cloudinary daqui só sabe mandar **imagem** (`image/upload`);
- no banco, o arquivo **entra no backup diário** junto com o resto, sem rotina nova — e uma
  ficha com CPF e RG não fica num link que qualquer um abra.
- **O custo, assumido:** o backup cresce. Hoje ele tem 95 KB; com 20 fichas de 2 MB iria a
  uns 40 MB. Por isso o **teto de 5 MB por arquivo e 5 arquivos por cliente**, com trava no
  banco.
- **O CONTEÚDO MORA EM TABELA PRÓPRIA** (`anexos_cliente`), separada da ficha: um
  `include` da ficha numa lista de clientes **nunca** puxa megabytes de PDF junto.

##### Os cuidados que custaram atenção
- **O tipo do arquivo é conferido PELO CONTEÚDO** (os quatro bytes `%PDF`), e não pelo
  `Content-Type`, que é escrito por quem envia. Uma foto renomeada para `.pdf` passaria pela
  conferência de nome e **o arquivo guardado não abriria depois**, sem erro nenhum na hora
  de enviar.
- **Baixar e apagar exigem o CLIENTE junto do id do anexo.** O id é sequencial no tempo
  (uuid v7): adivinhar um vizinho não é difícil, e sem essa conferência bastaria o id para
  pegar o PDF de outra pessoa. Há teste.
- **O banco confere que o tamanho declarado bate com os bytes gravados**
  (`octet_length(conteudo) = tamanho`). Sem isso, a tela prometeria "2 MB" num arquivo de
  10 KB e ninguém descobriria olhando.
- **O download manda `Cache-Control: no-store`**: tem CPF e RG dentro.
- O nome de quem anexou vai **gravado na linha**, lido do banco — nunca de um campo do
  formulário, que permitiria apontar a evidência para outra pessoa.

##### O CARTÃO QUE VIRA
- Pedido dele: *"pode até fazer uma animaçãozinha 3D desse cartão, que, na hora que você
  clica no cliente, ele vai virar o cartãozinho e aí mostra o pop-up das informações."*
- **CSS puro, sem biblioteca** — a stack não tem nenhuma de animação e um giro de 180 graus
  são três propriedades. Mesma decisão dos gráficos em SVG.
- **As duas faces ficam na MESMA CÉLULA DE GRADE**, e não posicionadas uma por cima da
  outra: assim a altura do cartão acompanha a face maior e nada é cortado. Com
  posicionamento absoluto seria preciso fixar uma altura, e a ficha de catorze campos não
  cabe numa altura fixa.
- **Quem pediu menos movimento não vê o giro** (`prefers-reduced-motion`): a troca
  acontece na hora. Giro de 180 graus é exatamente o tipo de animação que causa enjoo, e a
  recepção usa esta tela o dia todo.
- **A face escondida sai do caminho do teclado** (`visibility: hidden`). Sem isso o Tab
  entraria nos botões do outro lado do cartão, que ninguém está vendo.
- **Virar é LER, abrir o formulário é ESCREVER.** São estados diferentes: um cartão que já
  abrisse em modo de edição faria a equipe salvar sem querer. E fechar o formulário **joga
  fora** o que foi digitado, de propósito — guardado, o texto abandonado reapareceria
  depois, parecendo salvo.
- 25 testes. Commit `44a5e21`.

#### 4. A tela de clientes virou AGRUPADA POR EMPRESA

- **O pedido, e o diagnóstico junto:** *"seria muito mais interessante, nessa parte de
  clientes, mostrar as empresas cadastradas já no sistema. Ao clicar na empresa dentro
  disso, abra uma aba com todos os números, cada um inserido nessa empresa, com botão de
  adicionar novo número... Pode ter o botão de juntar e tal, mas não sei se vai ficar muito
  legal. A gente tem que pensar junto comigo numa alternativa melhor que fique menos
  confuso, porque as atendentes estão ficando muito confusas com isso."*

##### POR QUE ELAS SE CONFUNDIAM — e é a causa, não o sintoma
A lista misturava **duas operações que parecem a mesma e não são**:

| | o que é | frequência | se errar |
|---|---|---|---|
| **pôr na mesma empresa** | pessoas DIFERENTES, mesma conta | todo dia | reversível, inofensivo |
| **juntar cadastros** | a MESMA pessoa, dois telefones | raro | **apaga quem reservou o quê** |

Juntar duas pessoas da mesma empresa **apaga quem reservou o quê** — e ninguém reclamaria,
porque o total da empresa continuaria certo. Ficando lado a lado, com nomes parecidos, era
previsível que a equipe usasse um no lugar do outro.

**A alternativa construída:** a tela abre pelo **agrupamento por empresa** (o caso de todo
dia), e o juntar foi para o **fim**, numa seção chamada *"A mesma pessoa cadastrada duas
vezes?"*, com o aviso de quando **não** usar e o botão escrito *"É a mesma pessoa — juntar
Fulano"*. A separação é física e a linguagem diz o que cada coisa faz.

##### Os três blocos
- **Por empresa** — cada empresa abre e mostra quem está dentro, com *"Adicionar pessoa"*;
- **Sem empresa** — o *"mapeamento de pendentes"* que ele citou. O texto diz que **isso não
  é erro**: a maior parte dos clientes é de passagem mesmo. Sem a frase, a equipe tentaria
  esvaziar a lista pondo gente em empresa que não é dela;
- **A mesma pessoa cadastrada duas vezes?** — as sugestões e o juntar.

Os grupos nascem **fechados** (era a reclamação: rolar a página procurando quem é de quem) e
**abrem sozinhos quando há busca** — escondido atrás de um clique, o resultado pareceria que
não achou nada.

##### A busca que acrescenta alguém
- **É a MESMA rota da busca do balcão.** A pergunta é a mesma — "quem é esta pessoa?" —, e
  duas buscas diferentes para a mesma pergunta acabariam achando coisas diferentes. O número
  entra em qualquer formato (`99604`, `(14) 99604-0233`, `+5514996040233`); quem normaliza é
  o servidor.
- **A PESSOA QUE JÁ ESTÁ EM OUTRA EMPRESA APARECE, com o aviso de onde está e de que vai
  mudar.** Era o erro fácil de cometer aqui: escondendo-a, a equipe acharia que o sistema
  perdeu o cliente; mostrando-a sem o aviso, mudaria alguém de empresa sem perceber — e as
  horas passadas dele iriam para a fatura errada, **caladas**.
- **Erro de rede não vira "nada encontrado"** (defeito já anotado em outras buscas do
  sistema): a equipe acharia que o cliente não existe e cadastraria outro.

##### A EMPRESA DESLIGADA APARECE NO AGRUPAMENTO
Sem ela, quem trabalha numa empresa que saiu do coworking cairia em **"sem empresa"**, e a
equipe poria a pessoa noutra empresa achando que ela não tinha nenhuma. No seletor ela não
é **escolhível**, mas aparece quando já é a atual — senão o campo mostraria "sem empresa"
para quem tem uma.

##### A lista de empresas desta tela é ENXUTA de propósito
`empresasParaAgrupar()` devolve **id, nome e ativa, e mais nada**. Usar `listarEmpresas`
levaria junto a **ficha cadastral, com o CPF e o RG de quem assina o contrato**, para uma
tela que só precisa do nome. Documento não deve viajar para onde ninguém vai usá-lo. Há
teste procurando os documentos dentro da resposta.

##### Detalhes de estrutura que valem lembrar
- As regras puras de agrupar foram para **`clientes-agrupados.ts`, sem JSX**: o Vitest **não
  consegue abrir `.tsx`** neste projeto (o Next exige `jsx: "preserve"`), e errar qualquer
  uma delas **não dá erro** — só deixa gente no grupo errado na tela. Mesma razão de
  `metadados.ts` e `manifesto.ts`.
- `blocos-de-clientes.tsx` existe para **quebrar um ciclo de importação**: `LinhaDoCliente`
  usa o seletor de empresa, e os blocos usam `LinhaDoCliente`. Juntos, os dois arquivos se
  importariam em círculo — que é justamente o jeito de um deles chegar vazio na hora de
  rodar (mesma armadilha já registrada em `DESCRICAO_DO_SITE`).
- O formulário de ficha é **compartilhado** entre a empresa e a pessoa
  (`campos-em-blocos.tsx`), genérico na chave do campo: escrever um nome de campo que não
  existe vira **erro de compilação**. Escrito duas vezes, uma correção de acessibilidade ou
  de limite de texto seria feita só num dos lados.
- 14 testes. Commit `b895440`.

#### Uma armadilha de limpeza de teste que NÃO aconteceu, e por quê
As duas tabelas novas apontam para `clientes` com **`ON DELETE CASCADE`**, e por isso elas
**não** quebraram a limpeza de "clientes órfãos" dos nove arquivos de teste — diferente de
`consumos_emporio`, `demonstrativos`, `lancamentos` e `contratos_mensais`, que são
`RESTRICT` e precisaram entrar no `none`. **A regra fica mais precisa:** tabela nova que
aponte para `clientes` em RESTRICT precisa entrar na lista; em CASCADE, não.

#### No ar no OFICIAL desde 21/12/2026 às 16:42
Decisão do dono depois de quatro dias olhando a prévia: *"a gente olhou aqui na prévia,
fez alguns testes durante esses dias, e agora pode liberar pro original"*. A `main` ficou
**idêntica à `previa`** (avanço direto, sem mesclagem), commit `d35995f`.

| Conferência | Resultado |
|---|---|
| build | **Success** às 16:42:28 |
| container | subiu às **16:42:29** |
| migrações | **61 aplicadas, 0 falhadas** — as 3 novas no log |
| tabelas novas | `fichas_empresa`, `fichas_cliente`, `anexos_cliente` |
| índice novo | `movimentos_estoque_criado_em_idx` |
| travas novas | as 8 |
| hash de **11 tabelas** | **idêntico** antes e depois — nenhuma linha mudou |
| `prisma migrate diff` | **"No difference detected."** dentro do container |
| site, `/api/saude`, rota pública | 200 |
| linhas de erro no log | **0** |
| WhatsApp depois do deploy | instância `open`, apontando para `multcoworking` |

Antes: 1312 testes verdes, `tsc` e lint limpos, `next build` passando, e backup com quatro
provas (abre, dump completo, 36 tabelas, **303 reservas** dentro) em
`/opt/backups/multcoworking/producao-antes-das-fichas-cadastrais-12-21-1623.sql.gz`.

**Aqui o hash da tabela inteira serviu**, ao contrário do deploy de 11/12: as três
migrações **criam tabelas novas e um índice**, sem acrescentar coluna a tabela existente.
Coluna nova é o que muda o `to_jsonb(linha)` sem nenhum dado se mexer — não foi o caso.

- ~~Falta o Luã colar o CNPJ da Mult~~ — **já estava feito.** Ver "A chave Pix já estava
  preenchida".

### O WhatsApp do coworking ficou MUDO por três dias (18 a 21/12/2026)

> Descoberto por reclamação de cliente, não pelo sistema. É esse o ponto da seção.

#### O QUE ACONTECEU
A instância **`multcoworking`** do Evolution — a do número **(14) 99604-0233** — foi
desconectada do WhatsApp em **18/12 às 13:35**, com `disconnectionReasonCode` = **401**, e
ficou assim até o dono religar em **21/12 por volta das 14:45**. Última mensagem que saiu:
18/12 às 08:17. Primeira que voltou a sair: 21/12 às 14:50.

| Quem ficou sem | Mensagens perdidas |
|---|---|
| Karen | 6 — 4 códigos, confirmação e lembrete de 3h |
| Giovana Lenharo | 2 — lembretes de 13h e 3h |
| Ricardo | 2 — confirmação e convite de avaliação |
| Ginga | 2 — reserva estendida e convite de avaliação |
| Nicole, Nathalie, mais um | 1 cada |

**15 mensagens, 7 pessoas.** E o número que mais dói: **desde 18/12 entraram 2 reservas,
as duas pelo balcão. ZERO pelo site** — ninguém conseguia receber o código.

#### 401 NÃO É QUEDA DE REDE, e essa distinção é o diagnóstico inteiro
Queda de rede dá outros códigos (408/428/515) e o Evolution **reconecta sozinho**. O 401 é
o WhatsApp dizendo *"este aparelho conectado não vale mais"* — e o Evolution então
**apaga a credencial**, porque ela virou lixo (conferido: `Session` ficou com 0 linhas).
Por isso exige **QR code novo**, e por isso ela nunca voltaria sozinha.

**Descartado, um a um:** servidor não reiniciou (0 reinícios, 13 dias no ar), sem falta de
memória (7,6 GB livres), disco com 107 GB, **nenhum número repetido em duas instâncias**, e
o n8n só aparece como erro de webhook de **outra** instância (`meunumero`) — webhook não
tem nada a ver com enviar.

**E não é exclusivo do coworking:** a `veritascs` levou o **mesmo 401 em 20/12 às 08:17** e
voltou sozinha; `meunumero`, `uead`, `chez` e a pessoal do Luã também têm 401 no histórico.
O 401 acontece neste servidor. A diferença foi ninguém reler o QR aqui.

#### A CORREÇÃO NA INTUIÇÃO DO DONO — "o número é usado constantemente"
Pergunta dele: *"por qual motivo ela desconectou sozinha, sendo que constantemente é
utilizado esse número? Não faz o menor sentido."*

**Usar o número não protege essa conexão, e é aí que engana.** O que o Evolution segura é
um **aparelho conectado**, a mesma coisa que o WhatsApp Web. Conversar pelo celular mantém
o **número** ativo; não renova o **aparelho conectado**. São duas coisas separadas. O que
mata um aparelho conectado: alguém removê-lo em "Aparelhos conectados", o celular ficar
~14 dias fora do ar, reinstalar/restaurar o WhatsApp no aparelho, ou **o WhatsApp
invalidar a sessão por suspeitar de automação** — a mais provável num número que dispara
mensagem automática. **Pode acontecer de novo, e não há configuração que impeça.**

#### O GATILHO EXATO NÃO TEM COMO SER PROVADO, e isso também é um achado
**O log do Evolution de 18/12 não existe mais.** O Docker guarda 3 arquivos × 10 MB, e o
Evolution escreve em nível DEBUG/VERBOSE — tão falante que 30 MB cobrem pouco mais de dois
dias. O log hoje começa em 19/12 às 06:32. **A prova foi sobrescrita antes de alguém ir
olhar.** Baixar o nível de log do Evolution faria a evidência da próxima vez sobreviver.

#### A FALHA QUE É NOSSA, e é a única que dá para consertar
A desconexão é do WhatsApp. **Os três dias de silêncio são do sistema.**

`src/lib/whatsapp.ts` tenta 3 vezes, grava `FALHOU` em `logs_mensagem` **e não avisa
ninguém** — nem a recepção, nem o dono. A tabela existe e ninguém abre. Foi por isso que a
descoberta veio de uma cliente reclamando, três dias e 15 mensagens depois.

**CONSTRUÍDO em 21/12/2026** — ver "A faixa que avisa quando o WhatsApp para", logo abaixo.

#### COMO DIAGNOSTICAR DA PRÓXIMA VEZ
1. `logs_mensagem` em produção: `status='FALHOU'` e o texto do `erro`. "Connection Closed"
   com 500 do Evolution = instância desconectada, não defeito nosso;
2. estado real da instância, de dentro do container do Evolution:
   `fetch("http://localhost:8080/instance/connectionState/<instancia>")` com
   `apikey: $AUTHENTICATION_API_KEY` — `curl` não existe lá, mas `node -e` sim;
3. o banco do Evolution **não é** `automacoes_evolution-api-db`: ele aponta para
   `automacoes_postgress`. A tabela `Instance` tem `connectionStatus`,
   `disconnectionReasonCode` e `disconnectionAt`; a `Session` diz se a credencial existe;
4. qual instância o sistema chama: `EVOLUTION_INSTANCE` no container do app.

### A faixa que avisa quando o WhatsApp para (21/12/2026)

> Construída no mesmo dia em que o silêncio de três dias foi descoberto, com o "ok" do
> Luã: *"sim, pode fazer esse aviso no painel"*. **A queda em si não tem conserto por
> software** — quem encerra a sessão é o WhatsApp, e só um QR code novo a devolve. O que
> isto conserta é o SILÊNCIO: que a equipe descubra na hora, e não pelo cliente.

#### DOIS SINAIS, e cada um pega o que o outro não pega
- **A CONEXÃO**, perguntada ao próprio Evolution (`/instance/connectionState`). É o único
  que avisa **antes** de alguém ficar sem resposta: numa manhã parada pode não haver
  nenhuma falha ainda, e o próximo cliente já estaria perdido.
- **AS FALHAS RECENTES**, lidas do nosso próprio `logs_mensagem`. Pega o caso em que o
  Evolution diz `open` e as mensagens **não saem assim mesmo** — chave de API trocada,
  nome de instância errado, número bloqueado. Sem este, o painel diria que está tudo bem
  com o cliente sem receber nada.

#### AS QUATRO DECISÕES QUE EXPLICAM O RESTO
1. **MODO SIMULADO É SILÊNCIO OBRIGATÓRIO.** Na prévia as variáveis do Evolution ficam
   **vazias de propósito**, para a demonstração nunca mandar mensagem a cliente de
   verdade. Sem essa exceção, a prévia mostraria "WhatsApp desconectado" em **toda tela,
   para sempre** — e faixa que está sempre ali deixa de ser lida. **O aviso que importa
   morreria afogado no que não importa.** É o primeiro teste do arquivo.
2. **"NÃO DEU PARA PERGUNTAR" NÃO É "CAIU".** São três situações, não duas. Dizer que o
   WhatsApp caiu porque a nossa pergunta deu timeout seria **inventar um fato**, e a
   equipe sairia atrás de um QR code que ninguém precisa ler. A faixa desse caso é
   discreta e diz, por escrito, que *"isso não quer dizer que ela caiu"*.
3. **O AVISO SOME SOZINHO QUANDO O WHATSAPP VOLTA.** O corte das falhas é **o último
   envio que deu certo**, e não um número fixo de horas: em 21/12 a primeira mensagem boa
   saiu às 14:50, e dali em diante as quinze falhas dos três dias viraram histórico.
   Contando "as últimas 48h", o painel continuaria vermelho com o sistema já funcionando —
   e a equipe aprenderia a ignorar a faixa. Há **janela de 48h também**, para um problema
   antigo não deixar a faixa acesa num sistema que simplesmente não manda mensagem há
   muito tempo.
4. **DESCONECTADO MANDA EM CIMA DE FALHANDO**, porque só ele diz **o que fazer**: ler o
   QR code. Avisar "três mensagens falharam" para quem está com a conexão caída manda
   procurar defeito no lugar errado. As falhas continuam sendo contadas — elas entram na
   explicação, não no título.

#### As outras decisões
- **QUALQUER PESSOA DO PAINEL VÊ, inclusive quem não tem acesso ao Financeiro.** Quem fica
  sem resposta quando o WhatsApp cai é o cliente no balcão: pôr o aviso atrás do acesso
  financeiro faria **a única pessoa que atende o telefone ser a última a descobrir**. Há
  teste com o cookie da recepção.
- **A FRASE VEM PRONTA DO SERVIDOR.** Ela diz há quanto tempo a primeira mensagem falhou,
  e essa conta depende do relógio: no tablet da recepção com a hora errada, o aviso diria
  "faz três dias" de uma falha de agora. Mesma regra do bloco de cancelamento da agenda.
- **A faixa mora na MOLDURA do painel**, como a da prévia, e não numa tela de diagnóstico:
  a equipe não visita tela de diagnóstico — ela abre a agenda.
- **O pedido é feito pelo NAVEGADOR**, e não na montagem da página. A conferência fala com
  o Evolution pela rede; feita no servidor, uma rede lenta seguraria a página inteira — a
  recepção esperaria para ver a agenda por causa de um aviso. A tela abre na hora e a
  faixa aparece um instante depois, e repete de 2 em 2 minutos porque o painel fica aberto
  o dia todo.
- **Falha ao perguntar NÃO VIRA FAIXA**, e é diferente de "nada a avisar": a própria
  pergunta pode ter caído por falta de internet no tablet, e desenhar um alerta a partir
  disso encheria a tela de aviso falso. Por isso a resposta ruim **não apaga** o que já
  estava na tela.
- **A resposta é guardada por 60 s** no servidor: a moldura aparece em toda tela, e sem
  isso cada clique da equipe viraria uma pergunta ao Evolution.
- **Só leitura, e há teste disso:** a rota não tem método de escrita, e um teste compara
  as linhas de `logs_mensagem` antes e depois de montar o aviso. Faixa de leitura que
  grava seria o começo de um número mudando sozinho.
- **Toda frase diz O QUE FAZER.** Aviso sem saída só assusta, e o de desconectado precisa
  dizer **na primeira linha** que *não volta sozinho* — foi acreditar que voltaria que
  custou os três dias.
- As frases moram em **`src/lib/aviso-do-whatsapp.ts`, sem JSX**: o Vitest não consegue
  abrir `.tsx` neste projeto, e **frase errada aqui não dá erro nenhum** — só manda a
  equipe para o lugar errado no pior momento. Mesma razão de `metadados.ts`,
  `manifesto.ts` e `clientes-agrupados.ts`.

#### Sem migração, e por quê
`logs_mensagem` tem **916 linhas em 3,5 meses** de produção. A consulta das falhas não tem
índice próprio **de propósito**: nessa escala a varredura é instantânea, e índice novo numa
tabela que só cresce devagar seria custo sem ganho. Quem for "otimizar" isso depois precisa
medir primeiro.

#### 17 testes, e os quatro que foram provados vermelhos
Cada defeito aqui é **silencioso**: a faixa aparece errada, ou não aparece, e ninguém
descobre até o próximo cliente ficar sem código. Os quatro mais importantes foram
degradados de propósito:

| Degradação | O que falhou |
|---|---|
| tirar o silêncio da prévia | a prévia passou a gritar "desconectado" |
| "não deu para perguntar" virando "desconectado" | o timeout virou queda |
| janela fixa de 48h no lugar do último sucesso | o aviso não sumia depois de o WhatsApp voltar |
| falhando passando na frente de desconectado | o aviso parou de mandar ler o QR code |

**E um defeito real que o teste pegou na hora:** a frase escrevia *"15 mensagens já
falhou"* — o plural do substantivo concordava e o do verbo não. Numa faixa vermelha,
português torto parece defeito do sistema, e a equipe desconfia justamente do aviso em que
mais precisa confiar.

#### O que isto NÃO faz
- **Não religa nada.** Não existe rota que tente reconectar: no motivo 401 o Evolution
  apaga a credencial, e um botão "reconectar" que não reconecta seria pior que botão
  nenhum.
- **Não manda aviso para fora** (e-mail, WhatsApp de outro número). Ficaria em aberto se o
  Luã quiser: o aviso de hoje só aparece para quem abre o painel, então uma queda numa
  sexta à noite só seria vista na segunda.
- **Não baixa o nível de log do Evolution**, que é o que faria a evidência da próxima
  queda sobreviver mais de dois dias. Continua em aberto, com o "ok" do Luã pendente.

#### No ar no OFICIAL desde 21/12/2026 às 20:30
Push na `main` (avanço direto, `1f8dd39`), no mesmo dia da construção, com o "ok" do Luã.
A `previa` recebeu às 20:22 e o oficial às 20:30. **Sem migração nenhuma: só código.**

| Conferência | Resultado |
|---|---|
| build | **Success** às 20:30:41 |
| container | subiu às **20:30:42** |
| migrações | 61, **"No pending migrations to apply."** |
| hash de `reservas` (303 linhas) | **idêntico** antes e depois |
| `prisma migrate diff` | **"No difference detected."** dentro do container |
| site, `/api/saude`, rota pública, login | 200 |
| linhas de erro no log | **0** |
| o que a faixa vê agora | instância **`open`**, **0 falhas** desde o último envio → **calada** |

Antes: 1329 testes verdes, `tsc` e lint limpos, `next build` passando. **Backup manual não
foi feito, de propósito:** nenhuma migração, nenhuma escrita nova — o deploy não tem como
perder dado. O backup diário das 03:00 serve de rede.

##### DEPLOY SEM MIGRAÇÃO: o que prova que ele aconteceu?
A regra registrada aqui diz "procure no BANCO algo que só existe no código novo". **Neste
deploy não existe esse algo** — nenhuma tabela, coluna, migração ou parâmetro nasceu. E a
rota nova (`/api/admin/whatsapp`) é inútil como prova: o middleware devolve 401 para
qualquer coisa sob `/api/admin`, até para rota inventada.

**O que serviu: procurar a FRASE dentro do artefato construído, no container que está
rodando.**

```
docker exec <container> grep -rl "QR code novo no Evolution" .next
→ .next/server/app/api/admin/whatsapp/route.js
```

Esse texto só existe no código escrito hoje. É a versão, para código puro, da mesma
pergunta de sempre: *"o que eu pediria para ver isto dar errado?"* — num deploy que não
tivesse acontecido, o `grep` não acharia nada e a pasta `whatsapp/` nem existiria.

##### Um tropeço de conferência, registrado para não se repetir
Testei primeiro **`multcoworking.com.br`**, que respondeu 200 na raiz e **404 em todo o
resto** — não é o sistema. O endereço do oficial é **`multcoworking.veritassdigital.com.br`**
(a prévia é `automacoes-multcoworking-previa.iw93px.easypanel.host`). Os domínios de cada
serviço saem de `/etc/easypanel/traefik/config/main.yaml`. **Um 200 na raiz de um domínio
errado é exatamente o tipo de sinal que parece conferência e não é.**


### O aviso de WhatsApp parado vai pelo WhatsApp (21/12/2026)

> Isto COMPLETA a faixa do painel, construída horas antes, e não a substitui. A faixa
> só aparece para quem **abre** o painel: uma queda numa sexta à noite ficaria até
> segunda sem ninguém ver, que é exatamente a forma do silêncio de 18 a 21/12. Pedido
> do Luã: *"o aviso vc pode mandar desse numero aqui veritascs (instancia ja existente
> no n8n) pro meu numero"*.

#### NA HORA, QUALQUER HORA — e por que não respeita a janela de silêncio
Decisão do Luã, entre três opções. A janela de 21h às 8h existe para **não acordar
CLIENTE**; este aviso é para quem conserta. E um WhatsApp caído às 3h significa o
coworking abrindo às 8h já mudo — justamente a hora em que mais gente tenta reservar.
Esperar amanhecer entregaria o aviso quando o estrago já estaria feito.

#### A ARMADILHA QUE QUASE PASSOU: o aviso apagaria o próprio aviso
A faixa conta as falhas **desde o último envio que deu certo**. Se o aviso fosse
registrado em `logs_mensagem` como ENVIADA — que é o que `enviarMensagem` faz com toda
mensagem —, esse corte iria para agora, as falhas de verdade parariam de contar, e **a
faixa ficaria CALADA com o WhatsApp ainda caído**. O socorro desligaria o alarme.

Por isso existe `enviarAvisoOperacional`, com três diferenças deliberadas em relação a
`enviarMensagem`, cada uma por um motivo diferente:

| | Por quê |
|---|---|
| **não registra em `logs_mensagem`** | o parágrafo acima. **Provado vermelho:** registrando, a contagem da faixa foi de 5 falhas para **zero** |
| **vai por OUTRA instância** | mandar pela instância que caiu seria pedir ao mudo que avisasse que está mudo |
| **não usa modelo do painel** | o texto que ensina a consertar o sistema não pode ser editável por quem precisa dele: apagar sem querer a linha do QR code deixaria o aviso da próxima queda inútil, sem erro nenhum. Os doze modelos editáveis são mensagens de **cliente** |

#### MARCA DEPOIS DE MANDAR — o contrário das outras rotinas
Lembretes e confirmações **marcam primeiro**, porque lá o risco é mandar duas vezes para
um cliente. Aqui o risco é inverso e muito pior: marcar antes faria um aviso que **não
saiu** passar por avisado, e a queda voltaria a ser silenciosa. Repetir um aviso para o
dono não machuca ninguém; perdê-lo custou três dias. Envio que falhou não vira avisado,
e a passada seguinte (5 min) tenta de novo. Há teste.

#### UMA MENSAGEM POR QUEDA, e o aviso da VOLTA
- O que manda é a comparação com **o que já foi avisado**, nunca "faz quanto tempo": é o
  que garante uma mensagem por queda em vez de uma a cada 5 minutos. Aviso repetido vira
  ruído, e ruído se aprende a ignorar — o jeito mais rápido de ele deixar de servir.
- A própria mensagem **diz que sai uma vez só**. Sem essa linha, quem não recebesse mais
  nada acharia que consertou sozinho.
- **Quando volta, chega outra avisando** — é ela que confirma que a leitura do QR code
  funcionou. Só vai para quem recebeu o aviso da queda; senão chegaria um "voltou" do nada.
- O estado fica **gravado no banco**, e não na memória do processo: um deploy no meio de
  uma queda apagaria o "já avisei", e o "voltou" nunca sairia — calado.
- **"Não deu para perguntar" NÃO limpa o estado.** Só `calado` (conexão conferida aberta
  **e** zero falhas) anuncia a volta. Dizer que voltou sem confirmação seria mentira.

#### TRÊS FALHAS PARA ACORDAR ALGUÉM, contra UMA para acender a faixa
Não é divergência: é o mesmo sinal com barra diferente. A faixa é um aviso discreto para
quem já está olhando a tela; uma falha isolada é quase sempre **um número de cliente
bloqueado ou escrito errado**, e não o sistema parado. Mandar mensagem à 1h da manhã por
causa disso ensinaria a ignorar o aviso.

#### O TELEFONE NÃO ENTRA NO CÓDIGO — o repositório é PÚBLICO
Conferido antes de escrever a migração: `veritas-ia/multcoworking-sistema` responde 200
na API do GitHub, ou seja, **é público**, e histórico de git não se apaga. O telefone de
uma pessoa não entra em código público. Então a migração cria a chave **vazia**, e o
número é colado em **Configurações → Mensagens**, mesma mecânica da chave Pix.
- Com o telefone vazio a rotina **não marca nada como avisado**: no dia em que o número
  for preenchido, a queda que ainda estiver de pé é avisada na passada seguinte.
- **Achado de passagem, e fica registrado:** este `CLAUDE.md` já tem números de telefone
  e nomes de clientes escritos dentro, e está neste mesmo repositório público. Não foi
  mexido agora (apagar não tira do histórico), mas o Luã precisa saber.

#### A CREDENCIAL DO AVISO É OUTRA (corrigido em 21/12/2026)
**Aqui estava escrito que não precisava de chave nova, por ser "o mesmo servidor, a mesma
chave". Está errado:** a `EVOLUTION_API_KEY` do sistema é a senha **só da linha
`multcoworking`**, e pela `veritascs` ela recebe 401. A conferência que "provou" o contrário
usou a chave global, de dentro do Evolution — não testava o que dizia testar.
- O aviso procura a credencial nesta ordem: variável `EVOLUTION_AVISO_API_KEY`, chave
  `avisoWhatsappChave` em `configuracoes`, e a do sistema.
- **A falha do aviso aparece no log** (`[rotinas] aviso de WhatsApp: aviso falhou…`). Antes só
  o sucesso era escrito, e o 401 passou calado.
- Salvar a linha do aviso no painel **pergunta ao Evolution e recusa** se a credencial não valer.
- **PENDENTE em 28/12/2026:** a credencial ainda não foi gravada em produção. Até lá o aviso
  **não sai sozinho**; só a faixa do painel funciona.
- A tela recusa salvar a **mesma** instância que o sistema usa para o cliente, pelo motivo do
  quadro acima.

#### O QUE ELE NÃO FAZ, dito por inteiro
- **Não funciona se o servidor Evolution inteiro cair.** Aviso que depende da coisa
  avisada tem esse teto, e não há volta por software: o alarme e a casa são os mesmos.
- **A `veritascs` também pode cair.** Ela levou o mesmo motivo 401 em 20/12 e voltou
  sozinha. Se as duas estiverem fora, o aviso não chega — e a faixa do painel continua
  sendo a segunda rede.
- **Não religa nada.** No 401 o Evolution apaga a credencial; botão de reconectar que não
  reconecta seria pior que botão nenhum.
- **Não roda na prévia**, e isso sai de graça de duas travas que já existiam:
  `CRON_ATIVO="false"` e `EVOLUTION_*` vazias (modo simulado). Há teste.

#### Sem migração de estrutura: três linhas de configuração
`avisoWhatsappTelefone` (vazia), `avisoWhatsappInstancia` (`veritascs`) e
`avisoWhatsappSituacao` (controle interno). Entram **pela migração, não pelo seed** — o
deploy roda `migrate deploy` e não roda o seed. Nenhuma linha existente é tocada.
As três **não aparecem em Configurações → Parâmetros**: aquela tela lê uma lista fechada
de chaves, então chave nova não vaza para lá.

#### 22 testes, seis degradações provadas vermelhas
| Degradação | O que falhou |
|---|---|
| o aviso registrando em `logs_mensagem` | a contagem da faixa caiu de 5 para **zero** |
| o aviso saindo pela instância do sistema | a URL deixou de conter `/veritascs` |
| marcar como avisado antes de mandar | envio falhado virou avisado |
| "não deu para perguntar" virando queda | o timeout virou QR code |
| corte de falhas em 1 | uma falha isolada acordou alguém |
| corte de falhas em 2 | idem, com duas |

**E uma degradação achou um teste FRACO meu.** O "não acorda ninguém por UMA mensagem
falhada" estava escrito como `registrarFalhas(FALHAS_PARA_AVISAR - 1)`: baixando o corte
para 1, ele registrava **zero** falha e passava sem provar nada. O número passou a ser
escrito à mão. **Teste escrito em função da constante que ele deveria vigiar não vigia
nada** — e só a degradação de propósito mostra isso.

#### O PATCH dos textos virou TABELA
Com o terceiro e o quarto campo opcional, os quatro blocos `if` iguais passaram do limite
de complexidade do projeto — e o quinto repetiria o mesmo. Agora cada campo é uma linha
numa tabela de `(valor, quem grava)`. O comportamento é o mesmo: a tela manda **um campo
por vez**, e exigir todos faria quem salvasse a chave Pix regravar por cima um link velho
que estava na tela.

### Corrigir lançamento, avulso e telefone no cartão (28/12/2026)

> Três pedidos do dono do coworking. Fecha a pendência 2 da revisão de 01/12 ("consumo
> lançado errado não se corrige nem se apaga"). Direto na `main`, por decisão do Luã.

#### Editar e apagar no empório
- **Um consumo são TRÊS coisas amarradas:** ele, a baixa no estoque e a linha do caixa do dia.
  `src/lib/emporio-correcao.ts` mexe sempre nas três. Corrigir só uma não dá erro: as telas
  discordam caladas.
- **`movimentos_estoque.consumo_id`** (único, em cascata) liga a baixa ao consumo. A migração
  religou só o que era 1 para 1; em produção, os 17 de 17.
- **O preço congelado é mantido** ao corrigir hora ou quantidade. **Trocando o produto**, vale o
  preço de hoje do novo. A tela diz qual dos dois está valendo.
- **Apagar exige motivo** (é a única prova de que existiu); editar não, porque o antes e o depois
  ficam no Histórico de ações. As duas ações são visíveis para a recepção.
- **Reposição e perda** também se editam. **AJUSTE não**: nasceu da contagem, conserta-se contando.
- **O que já estava na linha continua valendo mesmo desligado depois**; trocar PARA algo
  desligado é recusado.
- **Avisos antes de salvar:** consumo já cobrado em documento enviado (da pessoa OU da empresa
  dela) e prateleira já contada depois do lançamento.
- O botão está em Movimentos **e** em "O que já foi lançado": café não tem estoque, então não
  aparece em Movimentos.
- **`sincronizarEmporioDoDia` passou a APAGAR a linha que sobra.** Só criava e atualizava: mudar
  o dia ou a forma de pagamento deixaria o mesmo dinheiro duas vezes no caixa.
- **NULO no SQL escapa de `NOT IN`**: a linha "sem forma anotada" sobrava no caixa. O teste pegou.

#### Lançamento avulso
- `consumos_emporio.cliente_id` aceita nulo. **Avulso é sempre "pago na hora"**, com trava no
  banco: na mensalidade não haveria de quem cobrar.
- É caixa de marcar, e a rota **recusa o campo ausente**: esquecer o cliente não pode virar avulso.
- **`onDelete: Restrict` precisou ser escrito no schema**: coluna que vira opcional muda o padrão
  do Prisma para SET NULL (mesma armadilha de 08/12). O `migrate diff` pegou.

#### Nome e telefone no cartão do cliente
- **São dois telefones:** o "Celular" da ficha é recado do papel; o do cadastro é a identidade e
  recebe as mensagens. É este que passou a ser editável (`src/lib/telefones-do-cliente.ts`).
- **Corrigir o número muda as reservas FUTURAS e nunca as passadas.** Os lembretes vão para o
  telefone gravado na reserva: sem isso o cliente continuaria sem receber nada.
- Número de outro cadastro é recusado dizendo de quem é; o de balcão também; o único não se tira.
- **"Tirar" não é "Separar":** tirar solta o número e as reservas ficam; separar leva junto as
  reservas daquele número para outro cadastro.

#### Teste com data fixa venceu DE NOVO
Cinco testes do aviso de WhatsApp tinham `AGORA` fixo em 21/12 e o motor só olha 48 horas:
ficaram vermelhos sozinhos. **Se o motor usa `Date.now()`, o teste também usa.**

### O build da prévia FALHOU em silêncio, e ninguém viu por um dia (16-17/12/2026)

> O risco que este arquivo já descrevia — *"se o build falhar, a versão anterior continua
> rodando, sem aviso na tela"* — **aconteceu de verdade pela primeira vez**. Fica
> registrado com os números, porque ele deixou de ser hipótese.

- **O push foi às 16:59:36 de 16/12 e o build começou 12 segundos depois.** Às **17:01:17**
  ele morreu em `npm install`, baixando prisma/tsx/dotenv/bcryptjs do registro:
  `npm error code ECONNRESET` / `network aborted`. **Falha de rede, não do código** — o
  `tsc`, o lint, os 1312 testes e o `next build` local tinham passado antes do push.
- **A prévia continuou servindo a versão de 11/12 por 25 horas**, sem erro em lugar nenhum:
  o site abria, o login funcionava, e as quatro telas novas simplesmente não existiam. Quem
  fosse conferir o pedido do dono acharia que eu não tinha feito nada.
- **Eu disse que ia conferir e não conferi** — a sessão acabou antes. **A conferência não é
  cerimônia: é a única coisa que pega este caso.** Terminar um deploy é conferir, não é
  mandar o push.

#### COMO SE DESCOBRE, e por que a ordem importa
| Sinal | O que ele disse aqui |
|---|---|
| `git log origin/previa` | o push **chegou** no GitHub (`2042f2f`) — não era isso |
| `docker ps` | container **Up 6 days**, de 11/12 — primeiro sinal de que algo não subiu |
| data da imagem | `2026-12-11T16:55` — a imagem nem foi construída |
| banco: `_prisma_migrations` | **58**, não 61. As três tabelas novas não existiam |
| `/etc/easypanel/actions/*.log` | **o erro inteiro**, com a linha do Dockerfile que falhou |

**Os logs de build do EasyPanel ficam em `/etc/easypanel/actions/`**, um arquivo por
deploy, mais recente primeiro (`ls -lt`). Cada um começa com a mensagem do commit, então
dá para achar o do serviço certo com `grep -il multcoworking`. É aqui que mora o motivo
quando um deploy não acontece — o log do próprio container do EasyPanel não serve
(reinicia e perde tudo).

#### O GATILHO PARA RECONSTRUIR, quando não há acesso ao painel
O EasyPanel só reconstrói por push ou pelo botão. Sem token da API, o gatilho que sobra é
**`git commit --allow-empty`** seguido de push: o código é idêntico, o webhook dispara de
novo e o build roda. Foi o que se fez em `b786da7`, com o motivo escrito na mensagem.

**Isto NÃO é pedir ao Luã para clicar em "Implantar"** — a regra da casa continua valendo.
É o mesmo deploy automático, disparado outra vez.

#### No ar: prévia, 17/12/2026 às 18:48
| Conferência | Resultado |
|---|---|
| build | **Success** às 18:48:09 |
| container | subiu às **18:48:10**, imagem de **18:47:47** |
| migrações | **61 aplicadas, 0 falhadas** — as 3 novas no log |
| tabelas novas | `fichas_empresa`, `fichas_cliente`, `anexos_cliente` |
| índice novo | `movimentos_estoque_criado_em_idx` |
| travas novas | as 8 (5 MB, tamanho × conteúdo, CNPJ, CPF, CEP) |
| dados | 199 reservas, 37 clientes, 2 empresas, 4 movimentos — **intactos** |
| fichas e anexos | 0 — as três tabelas nasceram **vazias**, como devem |
| `prisma migrate diff` | **"No difference detected."** dentro do container |
| site, `/api/saude`, rota pública | 200 |
| `AMBIENTE` / `CRON_ATIVO` | `previa` / `false` |
| linhas de erro no log | **0** |

### A chave Pix já estava preenchida (descoberto em 17/12/2026)

- **Eu disse três vezes que ela estava em branco. Estava errado.** O Luã colou o CNPJ em
  **11/12/2026 às 15:45 de São Paulo**, 1h15 depois do deploy — e eu li o banco **antes**
  disso, às 14:30, e repeti a leitura velha nas mensagens seguintes sem reler.
- Em produção: `chavePix` = **42.154.362/0001-87** (o CNPJ da Mult, o mesmo da plaquinha do
  empório), `atualizado_em` de 11/12. O modelo `cancelamento_cobrado` tem
  `Pix (CNPJ): {{pix}}`, e `lerChavePix()` lê essa linha — a mensagem **sai com o Pix
  dentro**.
- **A lição é a mesma do "a janela de produção JÁ ERA 24h", e por isso ela vira regra:**
  **configuração que a equipe edita no painel é leitura perecível.** Antes de repetir "o
  campo X está em branco" ou "o parâmetro vale Y", reler `configuracoes` no banco. A minha
  leitura envelhece no minuto seguinte, e dizer a alguém que falta fazer o que ele já fez
  gasta a confiança dele à toa.
