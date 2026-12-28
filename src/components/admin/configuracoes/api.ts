/** Conversa das telas de configuracao com o servidor (Fase 11). */
import { ErroDaApi } from "@/components/reserva/api";

type CorpoDeErro = { erro?: string; codigo?: string };

function lerErro(corpo: unknown): CorpoDeErro {
  return typeof corpo === "object" && corpo !== null ? (corpo as CorpoDeErro) : {};
}

export async function pedir<T>(caminho: string, init?: RequestInit): Promise<T> {
  let resposta: Response;

  try {
    resposta = await fetch(caminho, {
      ...init,
      cache: "no-store",
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ErroDaApi(0, "Não conseguimos falar com o servidor. Verifique sua conexão.");
  }

  const corpo: unknown = await resposta.json().catch(() => null);

  if (!resposta.ok) {
    const { erro, codigo } = lerErro(corpo);
    throw new ErroDaApi(
      resposta.status,
      erro ?? "Algo deu errado por aqui. Tente de novo.",
      codigo ?? null,
    );
  }

  return corpo as T;
}

// -----------------------------------------------------------------------------
// Parametros
// -----------------------------------------------------------------------------

export type ParametroNaTela = {
  chave: string;
  rotulo: string;
  ajuda: string;
  unidade: string;
  minimo: number;
  maximo: number;
  multiploDe?: number;
  valor: number;
};

export type LimitesDoCodigo = {
  minutosDeValidade: number;
  maximoDeTentativas: number;
  minutosDeBloqueio: number;
  porMinutoPorNumero: number;
  porHoraPorNumero: number;
  porHoraPorIp: number;
};

export type RespostaDeParametros = {
  parametros: ParametroNaTela[];
  intervaloMinutos: number;
  codigoWhatsapp: LimitesDoCodigo;
};

export function buscarParametros(sinal?: AbortSignal): Promise<RespostaDeParametros> {
  return pedir("/api/admin/parametros", { signal: sinal });
}

export function salvarParametros(
  valores: Record<string, number>,
): Promise<RespostaDeParametros> {
  return pedir("/api/admin/parametros", {
    method: "PATCH",
    body: JSON.stringify(valores),
  });
}

// -----------------------------------------------------------------------------
// Salas
// -----------------------------------------------------------------------------

export type SalaDoPainel = {
  id: string;
  nome: string;
  slug: string;
  ativa: boolean;
  capacidade: number | null;
  precoPorHora: string;
  precoPorHoraGrupo: string | null;
  precoPorHoraNoturno: string;
  precoPorHoraNoturnoGrupo: string | null;
  pessoasParaGrupo: number | null;
  aceitaDiaria: boolean;
  precoDiaria: string | null;
  precoDiariaGrupo: string | null;
  pessoasParaGrupoDiaria: number | null;
  cor: string;
  duracaoMaximaMinutos: number | null;
  ordem: number;
  reservasFuturas: number;
  fotos: FotoDaSala[];
};

export type DadosDeSala = {
  nome: string;
  capacidade: number | null;
  precoPorHora: number;
  precoPorHoraGrupo: number | null;
  precoPorHoraNoturno: number;
  precoPorHoraNoturnoGrupo: number | null;
  pessoasParaGrupo: number | null;
  aceitaDiaria: boolean;
  precoDiaria: number | null;
  precoDiariaGrupo: number | null;
  pessoasParaGrupoDiaria: number | null;
  cor: string;
  duracaoMaximaMinutos: number | null;
  ordem: number;
};

export function buscarSalas(
  sinal?: AbortSignal,
): Promise<{ salas: SalaDoPainel[]; envioDeFotosDisponivel: boolean }> {
  return pedir("/api/admin/salas", { signal: sinal });
}

export function criarSala(dados: DadosDeSala): Promise<{ sala: SalaDoPainel }> {
  return pedir("/api/admin/salas", { method: "POST", body: JSON.stringify(dados) });
}

export function salvarSala(
  id: string,
  dados: DadosDeSala,
): Promise<{ sala: SalaDoPainel }> {
  return pedir(`/api/admin/salas/${id}`, { method: "PATCH", body: JSON.stringify(dados) });
}

export function ligarOuDesligarSala(
  id: string,
  ativa: boolean,
): Promise<{ sala: SalaDoPainel }> {
  return pedir(`/api/admin/salas/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ ativa }),
  });
}

// -----------------------------------------------------------------------------
// Horario de funcionamento
// -----------------------------------------------------------------------------

export type DiaDeFuncionamento = {
  diaDaSemana: number;
  aberto: boolean;
  horaAbertura: string | null;
  horaFechamento: string | null;
};

export type ReservaForaDoHorario = {
  id: string;
  sala: string;
  nomeCliente: string;
  telefone: string;
  data: string;
  inicio: string;
  fim: string;
  status: string;
  motivo: string;
};

export function buscarHorarios(
  sinal?: AbortSignal,
): Promise<{ horarios: DiaDeFuncionamento[] }> {
  return pedir("/api/admin/horarios", { signal: sinal });
}

export function conferirHorarios(
  horarios: DiaDeFuncionamento[],
): Promise<{ reservas: ReservaForaDoHorario[] }> {
  return pedir("/api/admin/horarios/conferir", {
    method: "POST",
    body: JSON.stringify({ horarios }),
  });
}

export function salvarHorarios(
  horarios: DiaDeFuncionamento[],
): Promise<{ horarios: DiaDeFuncionamento[]; reservasForaDoHorario: ReservaForaDoHorario[] }> {
  return pedir("/api/admin/horarios", {
    method: "PUT",
    body: JSON.stringify({ horarios }),
  });
}

// -----------------------------------------------------------------------------
// Politicas (textos que o cliente le no site)
// -----------------------------------------------------------------------------

export type DefinicaoPolitica = {
  chave: string;
  rotulo: string;
  ajuda: string;
  variaveis: string[];
  padrao: string;
  maximo: number;
};

export type RespostaDePoliticas = {
  definicoes: DefinicaoPolitica[];
  textos: Record<string, string>;
};

export function buscarPoliticas(sinal?: AbortSignal): Promise<RespostaDePoliticas> {
  return pedir("/api/admin/politicas", { signal: sinal });
}

export function salvarPoliticas(
  textos: Record<string, string>,
): Promise<RespostaDePoliticas> {
  return pedir("/api/admin/politicas", { method: "PATCH", body: JSON.stringify(textos) });
}

// -----------------------------------------------------------------------------
// Modelos de mensagem
// -----------------------------------------------------------------------------

export type TemplateNaTela = {
  chave: string;
  rotulo: string;
  descricao: string;
  texto: string;
  variaveis: string[];
  previa: string;
};

export function buscarTemplates(
  sinal?: AbortSignal,
): Promise<{
  templates: TemplateNaTela[];
  maximoDeCaracteres: number;
  linkAvaliacao: string;
  chavePix: string;
  avisoDoWhatsapp: DestinoDoAviso;
}> {
  return pedir("/api/admin/templates", { signal: sinal });
}

/** Para onde vai o aviso de WhatsApp parado, e por qual linha. */
export type DestinoDoAviso = { telefone: string; instancia: string };

export type TextosDasMensagens = {
  linkAvaliacao: string;
  chavePix: string;
  avisoDoWhatsapp: DestinoDoAviso;
};

export function salvarLinkDeAvaliacao(link: string): Promise<TextosDasMensagens> {
  return pedir("/api/admin/templates", {
    method: "PATCH",
    body: JSON.stringify({ link }),
  });
}

/** A chave Pix do cancelamento cobrado. Vazia = a mensagem sai sem ela. */
export function salvarChavePix(chavePix: string): Promise<TextosDasMensagens> {
  return pedir("/api/admin/templates", {
    method: "PATCH",
    body: JSON.stringify({ chavePix }),
  });
}

/**
 * O telefone que recebe o aviso de WhatsApp parado. Vazio desliga o aviso.
 *
 * Manda o que a pessoa digitou, em qualquer formato: quem normaliza para
 * +55DDD... e o SERVIDOR. Formatar aqui poria a regra em dois lugares.
 */
export function salvarTelefoneDeAviso(
  avisoTelefone: string,
): Promise<TextosDasMensagens> {
  return pedir("/api/admin/templates", {
    method: "PATCH",
    body: JSON.stringify({ avisoTelefone }),
  });
}

/** A linha (instancia do Evolution) por onde o aviso sai. */
export function salvarInstanciaDeAviso(
  avisoInstancia: string,
): Promise<TextosDasMensagens> {
  return pedir("/api/admin/templates", {
    method: "PATCH",
    body: JSON.stringify({ avisoInstancia }),
  });
}

export function salvarTemplate(
  chave: string,
  texto: string,
): Promise<{ template: TemplateNaTela }> {
  return pedir(`/api/admin/templates/${chave}`, {
    method: "PATCH",
    body: JSON.stringify({ texto }),
  });
}

// -----------------------------------------------------------------------------
// Usuarios do painel
// -----------------------------------------------------------------------------

export type UsuarioDoPainel = {
  id: string;
  nome: string;
  usuario: string;
  ativo: boolean;
  /** Vê a parte financeira? Falso = tudo menos o Financeiro. */
  acessoFinanceiro: boolean;
  criadoEm: string;
  souEu: boolean;
};

export function buscarUsuarios(
  sinal?: AbortSignal,
): Promise<{ usuarios: UsuarioDoPainel[] }> {
  return pedir("/api/admin/usuarios", { signal: sinal });
}

export function criarUsuario(dados: {
  nome: string;
  usuario: string;
  senha: string;
  acessoFinanceiro: boolean;
}): Promise<{ usuario: UsuarioDoPainel }> {
  return pedir("/api/admin/usuarios", { method: "POST", body: JSON.stringify(dados) });
}

export function ligarOuDesligarUsuario(
  id: string,
  ativo: boolean,
): Promise<{ usuario: UsuarioDoPainel }> {
  return pedir(`/api/admin/usuarios/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ ativo }),
  });
}

export function definirAcessoFinanceiro(
  id: string,
  acessoFinanceiro: boolean,
): Promise<{ usuario: UsuarioDoPainel }> {
  return pedir(`/api/admin/usuarios/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ acessoFinanceiro }),
  });
}

export function redefinirSenha(id: string, novaSenha: string): Promise<{ trocada: true }> {
  return pedir(`/api/admin/usuarios/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ novaSenha }),
  });
}

export function trocarMinhaSenha(dados: {
  senhaAtual: string;
  novaSenha: string;
}): Promise<{ trocada: true }> {
  return pedir("/api/admin/eu/senha", { method: "PATCH", body: JSON.stringify(dados) });
}

// -----------------------------------------------------------------------------
// Fotos da sala
// -----------------------------------------------------------------------------

export type FotoDaSala = { id: string; url: string; ordem: number };

export function buscarFotos(
  salaId: string,
  sinal?: AbortSignal,
): Promise<{ fotos: FotoDaSala[]; envioDisponivel: boolean }> {
  return pedir(`/api/admin/salas/${salaId}/fotos`, { signal: sinal });
}

/**
 * Envia o arquivo para a NOSSA rota, que repassa ao Cloudinary.
 *
 * Vai como formulario, e nao como JSON: o "pedir" comum manda JSON e poria o
 * cabecalho errado, entao aqui o fetch e feito na mao.
 */
export async function enviarFoto(
  salaId: string,
  arquivo: File,
): Promise<{ fotos: FotoDaSala[] }> {
  const corpo = new FormData();
  corpo.append("arquivo", arquivo);

  const resposta = await fetch(`/api/admin/salas/${salaId}/fotos`, {
    method: "POST",
    body: corpo,
    cache: "no-store",
  });

  const dados: unknown = await resposta.json().catch(() => null);

  if (!resposta.ok) {
    const { erro } = (dados ?? {}) as { erro?: string };
    throw new ErroDaApi(resposta.status, erro ?? "Não foi possível enviar a foto.");
  }

  return dados as { fotos: FotoDaSala[] };
}

export function removerFoto(
  salaId: string,
  fotoId: string,
): Promise<{ fotos: FotoDaSala[]; aviso: string | null }> {
  return pedir(`/api/admin/salas/${salaId}/fotos/${fotoId}`, { method: "DELETE" });
}

export function reordenarFotos(
  salaId: string,
  ids: string[],
): Promise<{ fotos: FotoDaSala[] }> {
  return pedir(`/api/admin/salas/${salaId}/fotos`, {
    method: "PUT",
    body: JSON.stringify({ ids }),
  });
}

// -----------------------------------------------------------------------------
// Empresas (27/10/2026)
// -----------------------------------------------------------------------------

/**
 * A FICHA CADASTRAL da empresa, como a tela a recebe.
 *
 * CNPJ, CPF e CEP vêm SÓ COM OS DÍGITOS. Quem escreve a pontuação é a tela,
 * com `cnpjVisivel` e companhia: guardar o enfeite faria o mesmo documento
 * virar dois.
 */
export type FichaDaEmpresa = {
  razaoSocial: string | null;
  cnpj: string | null;
  inscricaoEstadual: string | null;
  endereco: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  cep: string | null;
  representanteNome: string | null;
  representanteCpf: string | null;
  representanteRg: string | null;
  representanteNacionalidade: string | null;
  representanteEstadoCivil: string | null;
  representanteEndereco: string | null;
  representanteNumero: string | null;
  representanteBairro: string | null;
  representanteCidade: string | null;
  representanteCep: string | null;
  celular: string | null;
  telefoneFixo: string | null;
  email: string | null;
  observacoes: string | null;
};

export type EmpresaDoPainel = {
  id: string;
  nome: string;
  ativa: boolean;
  telefones: number;
  /** NULA = a ficha nunca foi preenchida. */
  ficha: FichaDaEmpresa | null;
};

/**
 * O contrato mensal VIGENTE de uma empresa, para o cartão dela.
 *
 * `valorMensal` NULO quer dizer "quem está olhando não tem acesso ao
 * Financeiro", e nunca "não tem valor": no banco ele é obrigatório. A tela
 * escreve "valor não exibido" em vez de deixar um buraco.
 */
export type ContratoDaEmpresa = {
  empresaId: string;
  espaco: string | null;
  diaVencimento: number;
  cotaHoras: number | null;
  inicio: string;
  fim: string | null;
  valorMensal: string | null;
};

export type ClienteConhecido = {
  telefone: string;
  /** Todos os nomes que este número já usou, do mais recente ao mais antigo. */
  nomes: string[];
  reservas: number;
  empresaId: string | null;
};

export type SugestaoDeEmpresa = {
  palavra: string;
  telefones: string[];
  exemplos: string[];
};

export function buscarEmpresas(sinal?: AbortSignal): Promise<{
  empresas: EmpresaDoPainel[];
  clientes: ClienteConhecido[];
  sugestoes: SugestaoDeEmpresa[];
  contratos: ContratoDaEmpresa[];
  /** Falso quando o acesso de quem está olhando não inclui o Financeiro. */
  mostraValores: boolean;
}> {
  return pedir("/api/admin/empresas", { signal: sinal });
}

export function criarEmpresa(nome: string): Promise<{ empresa: EmpresaDoPainel }> {
  return pedir("/api/admin/empresas", {
    method: "POST",
    body: JSON.stringify({ nome }),
  });
}

/**
 * Renomeia, liga/desliga e grava a ficha — TUDO NO MESMO PEDIDO.
 *
 * A tela tem um botão "Salvar" só, e o servidor grava os dois na mesma
 * transação. Em dois pedidos, um nome repetido recusado depois da ficha
 * gravada deixaria metade salva e metade não.
 *
 * Campo da ficha AUSENTE fica como está; campo VAZIO apaga.
 */
export function editarEmpresa(
  id: string,
  dados: {
    nome?: string;
    ativa?: boolean;
    ficha?: Partial<Record<keyof FichaDaEmpresa, string>>;
  },
): Promise<{ empresa: EmpresaDoPainel }> {
  return pedir(`/api/admin/empresas/${id}`, {
    method: "PATCH",
    body: JSON.stringify(dados),
  });
}

/** empresaId nulo DESVINCULA o telefone. */
export function vincularTelefone(
  telefone: string,
  empresaId: string | null,
): Promise<{ telefone: string; empresaId: string | null }> {
  return pedir("/api/admin/empresas", {
    method: "PUT",
    body: JSON.stringify({ telefone, empresaId }),
  });
}

// -----------------------------------------------------------------------------
// Profissoes (areas de atuacao)
// -----------------------------------------------------------------------------

export type ProfissaoDoPainel = {
  id: string;
  slug: string;
  nome: string;
  ativa: boolean;
  bloqueada: boolean;
  /** Ja resolvido pelo servidor: o texto proprio dela, ou o generico. */
  avisoBloqueio: string;
  ordem: number;
  /** Quantas reservas ja usaram esta area. Ela nunca se apaga. */
  reservas: number;
};

export function buscarProfissoesDoPainel(
  sinal?: AbortSignal,
): Promise<{ profissoes: ProfissaoDoPainel[] }> {
  return pedir("/api/admin/profissoes", { signal: sinal });
}

export function criarProfissao(nome: string): Promise<{ profissao: ProfissaoDoPainel }> {
  return pedir("/api/admin/profissoes", {
    method: "POST",
    body: JSON.stringify({ nome }),
  });
}

export function editarProfissao(
  id: string,
  dados: {
    nome?: string;
    ativa?: boolean;
    bloqueada?: boolean;
    avisoBloqueio?: string | null;
  },
): Promise<{ profissao: ProfissaoDoPainel }> {
  return pedir(`/api/admin/profissoes/${id}`, {
    method: "PATCH",
    body: JSON.stringify(dados),
  });
}

export function moverProfissao(
  id: string,
  mover: "SUBIR" | "DESCER",
): Promise<{ profissoes: ProfissaoDoPainel[] }> {
  return pedir(`/api/admin/profissoes/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ mover }),
  });
}

// -----------------------------------------------------------------------------
// Telefones do balcao
// -----------------------------------------------------------------------------

export type PessoaNoBalcao = {
  clienteId: string;
  empresa: { id: string; nome: string } | null;
  nome: string;
  reservas: number;
  horas: number;
  ultima: string;
};

export type TelefoneDeBalcao = {
  telefone: string;
  motivo: string;
  marcadoPor: string | null;
  reservas: number;
  pessoas: PessoaNoBalcao[];
};

export function buscarTelefonesDeBalcao(
  sinal?: AbortSignal,
): Promise<{ telefones: TelefoneDeBalcao[] }> {
  return pedir("/api/admin/telefones-balcao", { signal: sinal });
}

export function marcarTelefoneDeBalcao(
  telefone: string,
  motivo: string,
): Promise<{ telefone: TelefoneDeBalcao }> {
  return pedir("/api/admin/telefones-balcao", {
    method: "POST",
    body: JSON.stringify({ telefone, motivo }),
  });
}

export function desmarcarTelefoneDeBalcao(
  telefone: string,
): Promise<{ mensagem: string }> {
  return pedir(`/api/admin/telefones-balcao?telefone=${encodeURIComponent(telefone)}`, {
    method: "DELETE",
  });
}

// -----------------------------------------------------------------------------
// Cadastro de clientes (Fase 14, parte B)
// -----------------------------------------------------------------------------

/**
 * A FICHA CADASTRAL DA PESSOA — a versão de pessoa física do formulário de
 * papel. É o "cartão de cliente" que o dono pediu em 16/12/2026.
 *
 * CPF, RG, CEP e telefone vêm SÓ COM OS DÍGITOS. Quem escreve a pontuação é a
 * tela: guardar o enfeite faria o mesmo documento virar dois.
 *
 * `profissao` é o OFÍCIO escrito no papel (advogado, contador), e NÃO a "área
 * de atuação" perguntada em cada reserva — aquela é outra coisa, com o mesmo
 * nome, e vive na tabela `profissoes`.
 */
export type FichaDoCliente = {
  cpf: string | null;
  rg: string | null;
  nacionalidade: string | null;
  estadoCivil: string | null;
  profissao: string | null;
  celular: string | null;
  telefoneFixo: string | null;
  email: string | null;
  endereco: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  cep: string | null;
  observacoes: string | null;
};

/** Um PDF guardado, SEM os bytes: a tela só precisa do nome e do tamanho. */
export type AnexoDoCliente = {
  id: string;
  nomeArquivo: string;
  tamanho: number;
  enviadoPorNome: string | null;
  enviadoEm: string;
};

export type ClienteDoPainel = {
  id: string;
  nome: string;
  ativo: boolean;
  telefones: string[];
  nomesNasReservas: string[];
  reservas: number;
  horas: number;
  ultimaReserva: string | null;
  /** A empresa desta pessoa. Vem mesmo DESLIGADA, para o vínculo não sumir. */
  empresa: { id: string; nome: string; ativa: boolean } | null;
  /** NULA = a ficha nunca foi preenchida. */
  ficha: FichaDoCliente | null;
  anexos: AnexoDoCliente[];
};

export type SugestaoDeJuncao = {
  palavra: string;
  clientes: { id: string; nome: string; reservas: number }[];
};

/** Uma empresa, só o que a tela de clientes precisa para agrupar. */
export type EmpresaParaAgrupar = { id: string; nome: string; ativa: boolean };

export function buscarCadastroDeClientes(sinal?: AbortSignal): Promise<{
  clientes: ClienteDoPainel[];
  sugestoes: SugestaoDeJuncao[];
  empresas: EmpresaParaAgrupar[];
}> {
  return pedir("/api/admin/cadastro-clientes", { signal: sinal });
}

/**
 * Procura um cliente CADASTRADO, pelo nome ou por um pedaço do telefone.
 *
 * Usa a mesma rota da busca do balcão, e isto é de propósito: a pergunta é a
 * mesma — "quem é esta pessoa?" —, e duas buscas diferentes para a mesma
 * pergunta acabariam achando coisas diferentes.
 *
 * O número entra em QUALQUER formato: "99604", "(14) 99604-0233",
 * "+5514996040233". Quem normaliza é o servidor.
 */
export function procurarClienteCadastrado(
  termo: string,
  sinal?: AbortSignal,
): Promise<{ clientes: ClienteParaVincular[] }> {
  return pedir(`/api/admin/clientes?q=${encodeURIComponent(termo)}`, { signal: sinal });
}

/** O que a busca devolve, para a tela mostrar antes de vincular. */
export type ClienteParaVincular = {
  id: string;
  nome: string;
  telefones: string[];
  outrosNomes: string[];
  reservas: number;
  ultimaReserva: string | null;
  empresa: { id: string; nome: string } | null;
};

export function renomearCliente(id: string, nome: string): Promise<{ mensagem: string }> {
  return pedir("/api/admin/cadastro-clientes", {
    method: "POST",
    body: JSON.stringify({ acao: "renomear", id, nome }),
  });
}

export function ligarOuDesligarCliente(
  id: string,
  ativo: boolean,
): Promise<{ mensagem: string }> {
  return pedir("/api/admin/cadastro-clientes", {
    method: "POST",
    body: JSON.stringify({ acao: "ligar", id, ativo }),
  });
}

export function juntarClientes(
  principalId: string,
  absorvidoId: string,
): Promise<{
  juncao: {
    reservas: number;
    telefones: string[];
    nomePrincipal: string;
    nomeAbsorvido: string;
  };
}> {
  return pedir("/api/admin/cadastro-clientes", {
    method: "POST",
    body: JSON.stringify({ acao: "juntar", principalId, absorvidoId }),
  });
}

/**
 * Grava a ficha cadastral da pessoa.
 *
 * Campo com string VAZIA apaga o que estava gravado; campo AUSENTE fica como
 * está. A tela manda sempre tudo que está no formulário, então apagar um CPF
 * digitado errado funciona — sem isso o erro ficaria gravado para sempre.
 */
export function salvarFichaDoCliente(
  id: string,
  ficha: Partial<Record<keyof FichaDoCliente, string>>,
): Promise<{ ficha: FichaDoCliente; mensagem: string }> {
  return pedir("/api/admin/cadastro-clientes", {
    method: "POST",
    body: JSON.stringify({ acao: "ficha", id, ficha }),
  });
}

/**
 * Envia o PDF da ficha assinada.
 *
 * `fetch` direto, e não o `pedir`: ele põe `Content-Type: application/json` em
 * todo pedido com corpo, e num multipart isso faz o servidor não achar o
 * separador do arquivo — o envio falharia sem dizer por quê.
 */
export async function anexarPdfDoCliente(
  id: string,
  arquivo: File,
): Promise<{ anexo: AnexoDoCliente; mensagem: string }> {
  const formulario = new FormData();
  formulario.set("arquivo", arquivo);

  let resposta: Response;

  try {
    resposta = await fetch(`/api/admin/cadastro-clientes/${id}/anexos`, {
      method: "POST",
      cache: "no-store",
      body: formulario,
    });
  } catch {
    throw new ErroDaApi(0, "Não conseguimos falar com o servidor. Verifique sua conexão.");
  }

  const corpo: unknown = await resposta.json().catch(() => null);

  if (!resposta.ok) {
    const { erro, codigo } = lerErro(corpo);
    throw new ErroDaApi(
      resposta.status,
      erro ?? "Não foi possível enviar o PDF.",
      codigo ?? null,
    );
  }

  return corpo as { anexo: AnexoDoCliente; mensagem: string };
}

export function removerAnexoDoCliente(
  id: string,
  anexoId: string,
): Promise<{ mensagem: string }> {
  return pedir(`/api/admin/cadastro-clientes/${id}/anexos/${anexoId}`, {
    method: "DELETE",
  });
}

/** O endereço de onde o navegador baixa o PDF. É um link comum, com sessão. */
export function enderecoDoAnexo(id: string, anexoId: string): string {
  return `/api/admin/cadastro-clientes/${id}/anexos/${anexoId}`;
}

export type AcaoDeTelefone =
  | { acao: "acrescentar"; telefone: string }
  | { acao: "corrigir"; telefone: string; novo: string }
  | { acao: "tirar"; telefone: string };

/** Acrescenta, corrige ou tira um telefone do cadastro. */
export function mexerNoTelefone(
  id: string,
  acao: AcaoDeTelefone,
): Promise<{ mensagem: string }> {
  return pedir(`/api/admin/cadastro-clientes/${id}/telefones`, {
    method: "POST",
    body: JSON.stringify(acao),
  });
}

export function separarTelefone(
  telefone: string,
  nome: string,
): Promise<{ separacao: { clienteId: string; reservas: number } }> {
  return pedir("/api/admin/cadastro-clientes", {
    method: "POST",
    body: JSON.stringify({ acao: "separar", telefone, nome }),
  });
}

/**
 * Diz a que empresa esta pessoa pertence.
 *
 * O cadastro de cliente é de PESSOA: o Matheus e o Vinícius são dois, e
 * juntá-los apagaria quem reservou o quê. Quem junta gente da mesma empresa
 * é isto — e é o que faz a fatura da Toca cobrir os quatro.
 */
export function vincularClienteAEmpresa(
  id: string,
  empresaId: string | null,
): Promise<{ mensagem: string }> {
  return pedir("/api/admin/cadastro-clientes", {
    method: "POST",
    body: JSON.stringify({ acao: "empresa", id, empresaId }),
  });
}

/** Uma ação do histórico, como a tela mostra. */
export type AcaoNaTela = {
  id: string;
  /**
   * Os tipos que o servidor manda. A TELA NAO LE ESTE CAMPO — ela mostra o
   * "resumo", que ja vem pronto e congelado. Ele esta aqui porque chega no
   * JSON, e uma lista que mente sobre o que chega convida o proximo leitor a
   * confiar nela: ate 28/12/2026 ela listava dois de seis.
   */
  tipo:
    | "RESERVA_EXCLUIDA"
    | "RESERVA_STATUS_ALTERADO"
    | "RECEBIMENTO_DESFEITO"
    | "COBRANCA_CANCELAMENTO_DISPENSADA"
    | "LANCAMENTO_EXCLUIDO"
    | "CONSUMO_EDITADO"
    | "CONSUMO_EXCLUIDO"
    | "MOVIMENTO_EDITADO";
  /** A frase pronta, congelada no momento da ação. */
  resumo: string;
  motivo: string | null;
  usuarioNome: string;
  dados: Record<string, unknown>;
  criadoEm: string;
};

/**
 * O histórico de ações. SÓ LEITURA: não existe rota que crie, edite ou apague
 * um registro — ele é a evidência de uma reserva que não existe mais.
 */
export function buscarAcoes(sinal?: AbortSignal): Promise<{ acoes: AcaoNaTela[] }> {
  return pedir("/api/admin/acoes", { signal: sinal });
}
