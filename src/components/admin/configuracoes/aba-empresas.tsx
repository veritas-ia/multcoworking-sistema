"use client";

import { useCallback, useEffect, useState } from "react";

import { ErroDaApi } from "@/components/reserva/api";
import { AvisoDeErro, Carregando } from "@/components/ui/avisos";
import { Botao } from "@/components/ui/botao";
import { Campo } from "@/components/ui/campo";
import { telefoneVisivel } from "@/lib/telefone";
import { cn } from "@/lib/utils";

import {
  buscarEmpresas,
  criarEmpresa,
  editarEmpresa,
  vincularTelefone,
  type ClienteConhecido,
  type ContratoDaEmpresa,
  type EmpresaDoPainel,
  type FichaDaEmpresa,
  type SugestaoDeEmpresa,
} from "./api";
import {
  CartaoDaEmpresa,
  FormularioDaFicha,
  fichaEmTexto,
  type FichaEmTexto,
} from "./ficha-da-empresa";
import { CaixaInformativa, Secao } from "./pecas";

function mensagemDe(erro: unknown, padrao: string): string {
  return erro instanceof ErroDaApi ? erro.message : padrao;
}

/**
 * EMPRESAS: o cadastro delas, a ficha cadastral e de quem é cada telefone.
 *
 * A lista de TELEFONES é de telefones, e não de pessoas, porque o telefone é o
 * único identificador confiável. Cada linha mostra TODOS os nomes que aquele
 * número já usou — é justamente a variação ("Prestare", "Prestare Karen") que
 * faz a equipe reconhecer de quem é o número.
 */
export function AbaDeEmpresas() {
  const [empresas, setEmpresas] = useState<EmpresaDoPainel[] | null>(null);
  const [clientes, setClientes] = useState<ClienteConhecido[]>([]);
  const [sugestoes, setSugestoes] = useState<SugestaoDeEmpresa[]>([]);
  const [contratos, setContratos] = useState<ContratoDaEmpresa[]>([]);
  const [mostraValores, setMostraValores] = useState(false);
  const [erroAoCarregar, setErroAoCarregar] = useState<string | null>(null);
  const [erroDaAcao, setErroDaAcao] = useState<string | null>(null);
  const [nomeNovo, setNomeNovo] = useState("");
  /** A empresa aberta em "Editar" agora. */
  const [editando, setEditando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async (sinal?: AbortSignal) => {
    setErroAoCarregar(null);

    try {
      const resposta = await buscarEmpresas(sinal);
      setEmpresas(resposta.empresas);
      setClientes(resposta.clientes);
      setSugestoes(resposta.sugestoes);
      setContratos(resposta.contratos);
      setMostraValores(resposta.mostraValores);
    } catch (erro) {
      if (sinal?.aborted) {
        return;
      }
      setErroAoCarregar(mensagemDe(erro, "Não foi possível carregar as empresas."));
    }
  }, []);

  useEffect(() => {
    const controle = new AbortController();
    void carregar(controle.signal);
    return () => controle.abort();
  }, [carregar]);

  const comAviso = useCallback(
    async (acao: () => Promise<unknown>, padrao: string): Promise<void> => {
      setSalvando(true);
      setErroDaAcao(null);

      try {
        await acao();
        await carregar();
      } catch (erro) {
        setErroDaAcao(mensagemDe(erro, padrao));
      } finally {
        setSalvando(false);
      }
    },
    [carregar],
  );

  if (erroAoCarregar) {
    return <AvisoDeErro mensagem={erroAoCarregar} aoTentarDeNovo={() => void carregar()} />;
  }

  if (empresas === null) {
    return <Carregando texto="Carregando as empresas…" />;
  }

  return (
    <div className="flex flex-col gap-6">
      <ParaQueServe />

      {/* ----------------------------- cadastro ----------------------------- */}
      <Secao titulo="Empresas cadastradas">
        <div className="flex flex-col gap-4">
          {empresas.length === 0 ? (
            <p className="text-sm text-text-secondary">
              Nenhuma empresa ainda. Cadastre a primeira abaixo.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {empresas.map((empresa) => (
                <LinhaDaEmpresa
                  key={empresa.id}
                  empresa={empresa}
                  contratos={contratos.filter((c) => c.empresaId === empresa.id)}
                  mostraValores={mostraValores}
                  salvando={salvando}
                  aberta={editando === empresa.id}
                  aoAbrir={() => {
                    setErroDaAcao(null);
                    setEditando((atual) => (atual === empresa.id ? null : empresa.id));
                  }}
                  aoSalvar={(dados) =>
                    void comAviso(async () => {
                      await editarEmpresa(empresa.id, dados);
                      setEditando(null);
                    }, "Não foi possível salvar a empresa.")
                  }
                  aoLigarOuDesligar={() =>
                    void comAviso(
                      () => editarEmpresa(empresa.id, { ativa: !empresa.ativa }),
                      "Não foi possível mudar a empresa.",
                    )
                  }
                />
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <Campo
                etiqueta="Nome da empresa nova"
                value={nomeNovo}
                maxLength={80}
                placeholder="Prestare"
                onChange={(evento) => setNomeNovo(evento.target.value)}
              />
            </div>
            <Botao
              largura="conteudo"
              disabled={salvando || nomeNovo.trim().length < 2}
              onClick={() =>
                void comAviso(async () => {
                  await criarEmpresa(nomeNovo);
                  setNomeNovo("");
                }, "Não foi possível cadastrar a empresa.")
              }
            >
              Cadastrar
            </Botao>
          </div>

          {erroDaAcao ? <AvisoDeErro mensagem={erroDaAcao} /> : null}
        </div>
      </Secao>

      {/* ---------------------------- sugestoes ---------------------------- */}
      {sugestoes.length > 0 && empresas.length > 0 ? (
        <Secao titulo="O sistema notou">
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-secondary">
              Estes números usaram nomes parecidos e podem ser da mesma empresa.
              É só um palpite para você não ter que ler a lista inteira — o
              sistema nunca junta nada sozinho.
            </p>

            <ul className="flex flex-col gap-2">
              {sugestoes.slice(0, 6).map((sugestao) => (
                <li
                  key={sugestao.palavra}
                  className="rounded-lg border border-border bg-bg-secondary p-3 text-sm text-text-primary"
                >
                  <strong>{sugestao.telefones.length} números</strong> com “
                  {sugestao.palavra}” no nome: {sugestao.exemplos.join(", ")}
                </li>
              ))}
            </ul>
          </div>
        </Secao>
      ) : null}

      {/* ------------------------- vinculo por telefone ------------------------ */}
      <ListaDeTelefones
        clientes={clientes}
        empresas={empresas}
        salvando={salvando}
        aoVincular={(telefone, empresaId) =>
          void comAviso(
            () => vincularTelefone(telefone, empresaId),
            "Não foi possível marcar o telefone.",
          )
        }
      />
    </div>
  );
}

/** A explicação de sempre, tirada do corpo da aba para ela caber na cabeça. */
function ParaQueServe() {
  return (
    <CaixaInformativa titulo="Para que serve">
      <p>
        Tem empresa aqui com vários funcionários reservando, cada um do seu
        telefone. Sem juntar, o relatório mostra cada pessoa separada — e às
        vezes quem paga a conta do mês é a empresa.
      </p>
      <p>
        As empresas <strong>ligadas</strong> aparecem no site, para o cliente
        escolher a dele na hora de reservar. É esse o caminho normal: a resposta
        fica guardada na reserva e não depende de ninguém marcar nada depois.
      </p>
      <p>
        <strong>Desligar</strong> tira a empresa da lista do site — ela deixa de
        ser oferecida a quem vai reservar. O histórico{" "}
        <strong>fica inteiro</strong>: as reservas antigas continuam de pé, a
        empresa continua no relatório com as horas e o faturamento dela, e nada é
        apagado. Empresa que saiu do coworking é desligada, nunca excluída — por
        isso não existe botão de excluir aqui.
      </p>
      <p>
        <strong>Editar</strong> abre a ficha cadastral: razão social, CNPJ,
        endereço, quem assina o contrato e os contatos. É o mesmo formulário de
        papel que a equipe preenche hoje à mão.
      </p>
      <p>
        Marcar um telefone, lá embaixo, junta{" "}
        <strong>as reservas antigas dele</strong> na hora. Serve para arrumar o
        passado e para o caso raro de quem veio uma vez só com a equipe.
      </p>
    </CaixaInformativa>
  );
}

/** O que o botão "Salvar" manda: o nome e a ficha, de uma vez. */
type DadosParaSalvar = {
  nome: string;
  ficha: Partial<Record<keyof FichaDaEmpresa, string>>;
};

type PropsDaLinha = {
  empresa: EmpresaDoPainel;
  contratos: ContratoDaEmpresa[];
  mostraValores: boolean;
  salvando: boolean;
  aberta: boolean;
  aoAbrir: () => void;
  aoSalvar: (dados: DadosParaSalvar) => void;
  aoLigarOuDesligar: () => void;
};

/** Uma empresa na lista: o cartão dela e os dois botões. */
function LinhaDaEmpresa({
  empresa,
  contratos,
  mostraValores,
  salvando,
  aberta,
  aoAbrir,
  aoSalvar,
  aoLigarOuDesligar,
}: PropsDaLinha) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border bg-bg-primary px-4 py-2.5">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="flex flex-col">
          <span className="font-semibold text-text-primary">
            {empresa.nome}
            {empresa.ativa ? "" : " (desligada)"}
          </span>
          <span className="text-sm text-text-secondary">
            {empresa.telefones === 1
              ? "1 telefone marcado"
              : `${empresa.telefones} telefones marcados`}
            {empresa.ativa ? "" : " · fora da lista do site, histórico mantido"}
          </span>

          <CartaoDaEmpresa
            ficha={empresa.ficha}
            contratos={contratos}
            mostraValores={mostraValores}
          />
        </span>

        <div className="flex flex-wrap gap-2">
          <Botao
            aparencia="secundario"
            largura="conteudo"
            disabled={salvando}
            onClick={aoAbrir}
          >
            {aberta ? "Cancelar" : "Editar"}
          </Botao>

          <Botao
            aparencia="secundario"
            largura="conteudo"
            disabled={salvando}
            onClick={aoLigarOuDesligar}
          >
            {empresa.ativa ? "Desligar" : "Religar"}
          </Botao>
        </div>
      </div>

      {aberta ? (
        <PainelDeEdicao empresa={empresa} salvando={salvando} aoSalvar={aoSalvar} />
      ) : null}
    </li>
  );
}

/**
 * O PAINEL DE EDIÇÃO: o nome e a ficha cadastral, num botão "Salvar" só.
 *
 * RENOMEAR TROCA O NOME TAMBÉM NAS RESERVAS ANTIGAS, e isso é o desejado: elas
 * apontam para a empresa e não guardam o texto, então empresa que mudou de razão
 * social não vira duas no relatório.
 *
 * O ESTADO NASCE DA EMPRESA e vive enquanto o painel está aberto. Fechar e abrir
 * de novo recarrega do servidor — assim o que ficou meio digitado não volta na
 * próxima vez fingindo estar salvo.
 */
function PainelDeEdicao({
  empresa,
  salvando,
  aoSalvar,
}: {
  empresa: EmpresaDoPainel;
  salvando: boolean;
  aoSalvar: (dados: DadosParaSalvar) => void;
}) {
  const [nome, setNome] = useState(empresa.nome);
  const [ficha, setFicha] = useState<FichaEmTexto>(() => fichaEmTexto(empresa.ficha));

  return (
    <div className="flex flex-col gap-5 border-t border-border pt-4">
      <Campo
        etiqueta="Nome da empresa"
        value={nome}
        maxLength={80}
        disabled={salvando}
        onChange={(evento) => setNome(evento.target.value)}
        dica="É o nome que o cliente vê no site e o que aparece no relatório. Troca também nas reservas antigas."
      />

      <FormularioDaFicha
        valores={ficha}
        desabilitado={salvando}
        aoMudar={(campo, valor) => setFicha((atual) => ({ ...atual, [campo]: valor }))}
      />

      <div className="flex justify-end">
        <Botao
          largura="conteudo"
          disabled={salvando || nome.trim().length < 2}
          onClick={() => aoSalvar({ nome: nome.trim(), ficha })}
        >
          {salvando ? "Salvando…" : "Salvar"}
        </Botao>
      </div>
    </div>
  );
}

type PropsDaLista = {
  clientes: ClienteConhecido[];
  empresas: EmpresaDoPainel[];
  salvando: boolean;
  aoVincular: (telefone: string, empresaId: string | null) => void;
};

/**
 * DE QUAL EMPRESA É CADA TELEFONE, com o FILTRO que o dono pediu.
 *
 * Ele abre em "sem empresa", que é a LISTA DE TRABALHO: a lista misturada não
 * responde "o que falta fazer?", e era essa a queixa — *"hoje está tudo
 * bagunçado: mostra ali quem está atribuído, quem não está"*.
 *
 * O botão "Todos" fica do lado, com a contagem, para nada ficar escondido: quem
 * procura um número já marcado precisa achá-lo.
 */
function ListaDeTelefones({
  clientes,
  empresas,
  salvando,
  aoVincular,
}: PropsDaLista) {
  const [somenteSemEmpresa, setSomenteSemEmpresa] = useState(true);

  const semEmpresa = clientes.filter((cliente) => cliente.empresaId === null);
  const mostrados = somenteSemEmpresa ? semEmpresa : clientes;

  return (
    <Secao titulo="De qual empresa é cada telefone">
      <div className="flex flex-col gap-3">
        <BarraDoFiltro
          somenteSemEmpresa={somenteSemEmpresa}
          quantosSemEmpresa={semEmpresa.length}
          quantosAoTodo={clientes.length}
          aoTrocar={setSomenteSemEmpresa}
        />

        {empresas.length === 0 ? (
          <p className="rounded-lg border border-border bg-bg-secondary p-3 text-sm text-text-secondary">
            Cadastre uma empresa acima para poder marcar os telefones.
          </p>
        ) : mostrados.length === 0 ? (
          <p className="rounded-lg border border-border bg-bg-secondary p-3 text-sm text-text-secondary">
            Todos os telefones já estão marcados.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {mostrados.map((cliente) => (
              <LinhaDoTelefone
                key={cliente.telefone}
                cliente={cliente}
                empresas={empresas}
                salvando={salvando}
                aoVincular={aoVincular}
              />
            ))}
          </ul>
        )}
      </div>
    </Secao>
  );
}

/** Os dois botões do filtro, com a contagem de cada lado. */
function BarraDoFiltro({
  somenteSemEmpresa,
  quantosSemEmpresa,
  quantosAoTodo,
  aoTrocar,
}: {
  somenteSemEmpresa: boolean;
  quantosSemEmpresa: number;
  quantosAoTodo: number;
  aoTrocar: (somenteSemEmpresa: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-bg-primary p-1.5">
      <BotaoDeFiltro aceso={somenteSemEmpresa} aoClicar={() => aoTrocar(true)}>
        Sem empresa ({quantosSemEmpresa})
      </BotaoDeFiltro>
      <BotaoDeFiltro aceso={!somenteSemEmpresa} aoClicar={() => aoTrocar(false)}>
        Todos ({quantosAoTodo})
      </BotaoDeFiltro>
    </div>
  );
}

/** Um botão do filtro: aceso é amarelo, igual às abas de Configurações. */
function BotaoDeFiltro({
  aceso,
  aoClicar,
  children,
}: {
  aceso: boolean;
  aoClicar: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={aceso}
      onClick={aoClicar}
      className={cn(
        "min-h-11 rounded-md px-3.5 text-sm font-semibold",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black",
        aceso
          ? "bg-brand text-brand-foreground"
          : "text-text-secondary hover:bg-bg-secondary hover:text-text-primary",
      )}
    >
      {children}
    </button>
  );
}

/** Um telefone da base, com todos os nomes que ele já usou. */
function LinhaDoTelefone({
  cliente,
  empresas,
  salvando,
  aoVincular,
}: {
  cliente: ClienteConhecido;
  empresas: EmpresaDoPainel[];
  salvando: boolean;
  aoVincular: (telefone: string, empresaId: string | null) => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-bg-primary px-4 py-3">
      <span className="flex min-w-48 flex-1 flex-col">
        <span className="font-semibold text-text-primary">
          {telefoneVisivel(cliente.telefone)}
        </span>
        {/* TODOS os nomes, e nao so o mais recente: e a variacao que faz a
            equipe reconhecer de quem e o numero. */}
        <span className="text-sm text-text-secondary">{cliente.nomes.join(" · ")}</span>
        <span className="text-sm text-text-secondary">
          {cliente.reservas === 1 ? "1 reserva" : `${cliente.reservas} reservas`}
        </span>
      </span>

      <label className="flex flex-col gap-1">
        <span className="sr-only">Empresa de {telefoneVisivel(cliente.telefone)}</span>
        <select
          value={cliente.empresaId ?? ""}
          disabled={salvando}
          onChange={(evento) =>
            aoVincular(cliente.telefone, evento.target.value === "" ? null : evento.target.value)
          }
          className="min-h-12 rounded-lg border border-border bg-bg-primary px-3 text-base text-text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-black"
        >
          <option value="">Sem empresa</option>
          {empresas.map((empresa) => (
            <option key={empresa.id} value={empresa.id}>
              {empresa.nome}
            </option>
          ))}
        </select>
      </label>
    </li>
  );
}
