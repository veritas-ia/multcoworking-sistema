"use client";

import { useRef, useState } from "react";

import { ErroDaApi } from "@/components/reserva/api";
import { AvisoDeErro } from "@/components/ui/avisos";
import { Botao } from "@/components/ui/botao";
import { cepVisivel, cpfVisivel } from "@/lib/documentos";

import {
  anexarPdfDoCliente,
  enderecoDoAnexo,
  removerAnexoDoCliente,
  salvarFichaDoCliente,
  type AnexoDoCliente,
  type ClienteDoPainel,
  type FichaDoCliente,
} from "./api";
import { camposDosBlocos, CamposEmBlocos, type BlocoDeCampos } from "./campos-em-blocos";
import { NomeETelefones } from "./nome-e-telefones";

/** A ficha com tudo em texto, que é como o formulário a edita. */
export type FichaEmTexto = Record<keyof FichaDoCliente, string>;

/** Os campos da ficha da PESSOA, na ordem do papel. */
export const BLOCOS_DA_FICHA: readonly BlocoDeCampos<keyof FichaDoCliente>[] = [
  {
    titulo: "A pessoa",
    campos: [
      {
        campo: "cpf",
        etiqueta: "CPF",
        dica: "Os dois últimos números são de controle: um dígito errado é recusado.",
      },
      {
        campo: "rg",
        etiqueta: "RG",
        dica: "Aceita qualquer formato — cada estado emite o dele de um jeito.",
      },
      { campo: "nacionalidade", etiqueta: "Nacionalidade" },
      { campo: "estadoCivil", etiqueta: "Estado civil" },
      {
        campo: "profissao",
        etiqueta: "Profissão",
        dica: "O ofício da pessoa. Não é a área de atuação perguntada na reserva.",
      },
    ],
  },
  {
    titulo: "Contato",
    campos: [
      { campo: "celular", etiqueta: "Celular" },
      {
        campo: "telefoneFixo",
        etiqueta: "Telefone fixo",
        dica: "Aceita 8 dígitos: é um recado, não o telefone que recebe as mensagens.",
      },
      { campo: "email", etiqueta: "E-mail" },
    ],
  },
  {
    titulo: "Endereço",
    campos: [
      { campo: "endereco", etiqueta: "Endereço" },
      { campo: "numero", etiqueta: "Número" },
      { campo: "bairro", etiqueta: "Bairro" },
      { campo: "cidade", etiqueta: "Cidade" },
      { campo: "cep", etiqueta: "CEP" },
      { campo: "observacoes", etiqueta: "Observações", limite: 1000 },
    ],
  },
];

/** Todos os campos, numa lista só. */
export const CAMPOS_DA_FICHA = camposDosBlocos(BLOCOS_DA_FICHA);

/** Como cada campo aparece na tela: com pontuação, quando tem. */
const COMO_ESCREVER: Partial<Record<keyof FichaDoCliente, (guardado: string) => string>> = {
  cpf: cpfVisivel,
  cep: cepVisivel,
};

/** O rótulo de cada campo, para o resumo do verso do cartão. */
const ETIQUETA = Object.fromEntries(
  BLOCOS_DA_FICHA.flatMap((bloco) => bloco.campos.map((c) => [c.campo, c.etiqueta])),
) as Record<keyof FichaDoCliente, string>;

/**
 * A ficha do servidor vira texto editável.
 *
 * Os documentos ganham a pontuação na ida: o banco guarda "52998224725" e a
 * pessoa precisa ler "529.982.247-25". Na volta, quem tira a pontuação é o
 * servidor — a tela pode mandar como quiser.
 *
 * NULO VIRA VAZIO. É o que faz o campo em branco aparecer em branco, e é o
 * mesmo vazio que, ao salvar, apaga o que estava lá.
 */
export function fichaEmTexto(ficha: FichaDoCliente | null): FichaEmTexto {
  return Object.fromEntries(
    CAMPOS_DA_FICHA.map((campo) => {
      const guardado = ficha?.[campo] ?? "";
      const escrever = COMO_ESCREVER[campo];

      return [campo, guardado && escrever ? escrever(guardado) : guardado];
    }),
  ) as FichaEmTexto;
}

/** "1234567" -> "1,2 MB". */
function tamanhoVisivel(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} kB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** "2026-12-16T13:00:00.000Z" -> "16/12/2026". */
function dataVisivel(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/**
 * O VERSO DO CARTÃO: só o que está preenchido.
 *
 * Campo vazio não vira linha "CPF: —": o cartão existe para ser lido de
 * relance, e catorze linhas vazias esconderiam as duas que têm informação.
 */
function ResumoDaFicha({ ficha }: { ficha: FichaDoCliente | null }) {
  const linhas = CAMPOS_DA_FICHA.flatMap((campo) => {
    const guardado = ficha?.[campo];

    if (!guardado) {
      return [];
    }

    const escrever = COMO_ESCREVER[campo];

    return [{ campo, texto: escrever ? escrever(guardado) : guardado }];
  });

  if (linhas.length === 0) {
    return (
      <p className="text-sm text-text-secondary">
        A ficha deste cliente ainda não foi preenchida.
      </p>
    );
  }

  return (
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
      {linhas.map((linha) => (
        <div key={linha.campo} className="flex gap-1">
          <dt className="text-text-secondary">{ETIQUETA[linha.campo]}:</dt>
          <dd className="font-medium text-text-primary">{linha.texto}</dd>
        </div>
      ))}
    </dl>
  );
}

/** O formulário da ficha, nos blocos do papel. */
export function FormularioDaFicha({
  valores,
  aoMudar,
  desabilitado,
}: {
  valores: FichaEmTexto;
  aoMudar: (campo: keyof FichaDoCliente, valor: string) => void;
  desabilitado: boolean;
}) {
  return (
    <CamposEmBlocos
      blocos={BLOCOS_DA_FICHA}
      valores={valores}
      aoMudar={aoMudar}
      desabilitado={desabilitado}
    />
  );
}

/** Cinco por cliente, mesmo teto das fotos da sala. O servidor também trava. */
const MAXIMO_DE_ANEXOS = 5;

function EscolherPdf({
  campo,
  desabilitado,
  aoEscolher,
}: {
  campo: React.RefObject<HTMLInputElement | null>;
  desabilitado: boolean;
  aoEscolher: (arquivo: File) => Promise<void>;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-text-secondary">
      <span>Anexar PDF (até 5 MB, no máximo {MAXIMO_DE_ANEXOS} arquivos)</span>
      <input
        ref={campo}
        type="file"
        accept="application/pdf"
        disabled={desabilitado}
        className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-bg-secondary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-text-primary"
        onChange={(evento) => {
          const arquivo = evento.target.files?.[0];

          if (arquivo) {
            void aoEscolher(arquivo);
          }
        }}
      />
    </label>
  );
}

/**
 * O estado de mexer nos anexos: ocupado, erro e o campo de arquivo.
 *
 * Separado do desenho porque as duas ações — anexar e remover — passam pelo
 * mesmo caminho, e porque é aqui que mora a limpeza do campo de arquivo.
 */
function useAnexos(aoMudar: () => Promise<void>) {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const campoDoArquivo = useRef<HTMLInputElement>(null);

  async function comAviso(acao: () => Promise<void>): Promise<void> {
    setErro(null);
    setOcupado(true);

    try {
      await acao();
      await aoMudar();
    } catch (falha) {
      setErro(falha instanceof ErroDaApi ? falha.message : "Algo deu errado por aqui.");
    } finally {
      setOcupado(false);

      if (campoDoArquivo.current) {
        campoDoArquivo.current.value = "";
      }
    }
  }

  return { erro, ocupado, campoDoArquivo, comAviso };
}

/**
 * OS PDFs DA FICHA ASSINADA.
 *
 * O download é um link comum (`<a download>`), e não um pedido pela tela: o
 * navegador salva o arquivo sozinho, com a sessão que já está no cookie.
 * Baixando por código, o arquivo chegaria à memória da página só para ser
 * reescrito num link temporário — mais peças para o mesmo resultado.
 *
 * O CAMPO DE ARQUIVO É LIMPO DEPOIS DE CADA TENTATIVA, inclusive quando ela
 * falha: sem isso, escolher o MESMO arquivo de novo não dispara evento nenhum
 * no navegador, e a tela pareceria travada.
 */
function AnexosDoCliente({
  cliente,
  aoMudar,
}: {
  cliente: ClienteDoPainel;
  aoMudar: () => Promise<void>;
}) {
  const { erro, ocupado, campoDoArquivo, comAviso } = useAnexos(aoMudar);

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <p className="text-sm font-semibold text-text-primary">Ficha assinada (PDF)</p>

      <ListaDeAnexos
        clienteId={cliente.id}
        anexos={cliente.anexos}
        ocupado={ocupado}
        aoRemover={(anexoId) =>
          comAviso(async () => {
            await removerAnexoDoCliente(cliente.id, anexoId);
          })
        }
      />

      <EscolherPdf
        campo={campoDoArquivo}
        desabilitado={ocupado || cliente.anexos.length >= MAXIMO_DE_ANEXOS}
        aoEscolher={(arquivo) =>
          comAviso(async () => {
            await anexarPdfDoCliente(cliente.id, arquivo);
          })
        }
      />

      {erro ? <AvisoDeErro mensagem={erro} /> : null}
    </div>
  );
}

function ListaDeAnexos({
  clienteId,
  anexos,
  ocupado,
  aoRemover,
}: {
  clienteId: string;
  anexos: AnexoDoCliente[];
  ocupado: boolean;
  aoRemover: (anexoId: string) => Promise<void>;
}) {
  if (anexos.length === 0) {
    return <p className="text-sm text-text-secondary">Nenhum arquivo anexado.</p>;
  }

  return (
    <ul className="flex flex-col gap-1">
      {anexos.map((anexo) => (
        <LinhaDoAnexo
          key={anexo.id}
          clienteId={clienteId}
          anexo={anexo}
          ocupado={ocupado}
          aoRemover={() => aoRemover(anexo.id)}
        />
      ))}
    </ul>
  );
}

function LinhaDoAnexo({
  clienteId,
  anexo,
  ocupado,
  aoRemover,
}: {
  clienteId: string;
  anexo: AnexoDoCliente;
  ocupado: boolean;
  aoRemover: () => Promise<void>;
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <a
        href={enderecoDoAnexo(clienteId, anexo.id)}
        download={anexo.nomeArquivo}
        className="font-medium text-text-primary underline underline-offset-2"
      >
        {anexo.nomeArquivo}
      </a>
      <span className="text-text-secondary">
        {tamanhoVisivel(anexo.tamanho)} · {dataVisivel(anexo.enviadoEm)}
        {anexo.enviadoPorNome ? ` · ${anexo.enviadoPorNome}` : ""}
      </span>
      <Botao largura="conteudo" aparencia="texto" disabled={ocupado} onClick={() => void aoRemover()}>
        Remover
      </Botao>
    </li>
  );
}

/**
 * O formulário aberto: virar para ler e abrir para escrever são coisas
 * diferentes.
 *
 * FECHAR JOGA FORA o que foi digitado, de propósito: o estado nasce da ficha
 * gravada a cada vez que o formulário abre. Guardado, o texto abandonado
 * reapareceria depois, parecendo salvo.
 */
function FichaEmEdicao({
  cliente,
  aoMudar,
  aoFechar,
}: {
  cliente: ClienteDoPainel;
  aoMudar: () => Promise<void>;
  aoFechar: () => void;
}) {
  const [valores, setValores] = useState<FichaEmTexto>(() => fichaEmTexto(cliente.ficha));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(): Promise<void> {
    setErro(null);
    setSalvando(true);

    try {
      await salvarFichaDoCliente(cliente.id, valores);
      await aoMudar();
      aoFechar();
    } catch (falha) {
      setErro(falha instanceof ErroDaApi ? falha.message : "Não foi possível salvar a ficha.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-bg-secondary p-3">
      <NomeETelefones cliente={cliente} aoMudar={aoMudar} />

      <FormularioDaFicha
        valores={valores}
        desabilitado={salvando}
        aoMudar={(campo, valor) => setValores((atual) => ({ ...atual, [campo]: valor }))}
      />
      {erro ? <AvisoDeErro mensagem={erro} /> : null}
      <div className="flex flex-wrap gap-2">
        <Botao largura="conteudo" disabled={salvando} onClick={() => void salvar()}>
          {salvando ? "Salvando…" : "Salvar ficha"}
        </Botao>
        <Botao largura="conteudo" aparencia="texto" disabled={salvando} onClick={aoFechar}>
          Fechar
        </Botao>
      </div>
    </div>
  );
}

/**
 * O CARTÃO DO CLIENTE, que vira.
 *
 * Pedido do dono: *"quando você clica num cliente, aí mostra o cartãozinho dele
 * e tal. Pode até fazer uma animaçãozinha 3D desse cartão, que, na hora que
 * você clica no cliente, ele vai virar o cartãozinho e aí mostra o pop-up das
 * informações."*
 *
 * A FRENTE É O RESUMO e o VERSO É A FICHA. Editar é um terceiro estado, com
 * formulário: um cartão que já abre em modo de edição faria a equipe salvar sem
 * querer.
 *
 * A FACE ESCONDIDA SAI DO CAMINHO DO TECLADO (`visibility: hidden`, pela classe
 * `cartao-3d-oculta`). Sem isso, o Tab entraria nos botões do outro lado do
 * cartão, que ninguém está vendo.
 */
export function CartaoDoCliente({
  cliente,
  aoMudar,
}: {
  cliente: ClienteDoPainel;
  aoMudar: () => Promise<void>;
}) {
  const [virado, setVirado] = useState(false);
  const [editando, setEditando] = useState(false);

  if (editando) {
    return (
      <FichaEmEdicao
        cliente={cliente}
        aoMudar={aoMudar}
        aoFechar={() => setEditando(false)}
      />
    );
  }

  return (
    <div className={`cartao-3d ${virado ? "cartao-3d-virado" : ""}`}>
      <div className="cartao-3d-giro">
        <Face escondida={virado} className="border-border bg-bg-secondary">
          <p className="text-sm text-text-secondary">{resumoDeUmaLinha(cliente)}</p>

          <Botao largura="conteudo" aparencia="secundario" onClick={() => setVirado(true)}>
            Ver o cartão
          </Botao>
        </Face>

        <Face escondida={!virado} verso className="border-text-primary bg-bg-primary">
          <QuemE cliente={cliente} />
          <ResumoDaFicha ficha={cliente.ficha} />
          <AnexosDoCliente cliente={cliente} aoMudar={aoMudar} />

          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <Botao largura="conteudo" onClick={() => setEditando(true)}>
              Editar nome, telefone e ficha
            </Botao>
            <Botao largura="conteudo" aparencia="texto" onClick={() => setVirado(false)}>
              Virar de volta
            </Botao>
          </div>
        </Face>
      </div>
    </div>
  );
}

/** O nome e os telefones, no alto do verso. */
function QuemE({ cliente }: { cliente: ClienteDoPainel }) {
  return (
    <p className="text-base font-semibold text-text-primary">
      {cliente.nome}
      <span className="block text-sm font-normal text-text-secondary">
        {cliente.telefones.join(" · ") || "sem telefone ligado"}
      </span>
    </p>
  );
}

/** O que a frente do cartão diz, sem virar: tem ficha? tem PDF? */
function resumoDeUmaLinha(cliente: ClienteDoPainel): string {
  const ficha = cliente.ficha ? "Ficha preenchida" : "Sem ficha cadastral";
  const quantos = cliente.anexos.length;

  return quantos === 0 ? ficha : `${ficha} · ${quantos} ${quantos === 1 ? "PDF" : "PDFs"}`;
}

/** Um lado do cartão. As duas faces ficam na mesma célula de grade (ver o CSS). */
function Face({
  escondida,
  verso,
  className,
  children,
}: {
  escondida: boolean;
  verso?: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const classes = [
    "cartao-3d-face flex flex-col gap-3 rounded-lg border p-3",
    verso ? "cartao-3d-verso" : "",
    escondida ? "cartao-3d-oculta" : "",
    className,
  ].join(" ");

  return (
    <div className={classes} aria-hidden={escondida}>
      {children}
    </div>
  );
}
