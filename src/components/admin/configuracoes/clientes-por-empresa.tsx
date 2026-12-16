"use client";

import { useCallback, useEffect, useState } from "react";

import { ErroDaApi } from "@/components/reserva/api";
import { AvisoDeErro } from "@/components/ui/avisos";
import { Botao } from "@/components/ui/botao";
import { Campo } from "@/components/ui/campo";
import { telefoneVisivel } from "@/lib/telefone";

import {
  procurarClienteCadastrado,
  type ClienteDoPainel,
  type ClienteParaVincular,
  type EmpresaParaAgrupar,
} from "./api";

/** A classe do seletor, a mesma do resto do painel. */
const CLASSE_DO_SELETOR =
  "min-h-9 rounded-md border border-border bg-bg-primary px-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-black";

/**
 * O SELETOR DE EMPRESA de uma pessoa.
 *
 * Fica na própria linha dela, e não numa tela à parte: foi pedido do dono em
 * 11/11/2026 — *"como que eu incluo o Miguel na empresa tal?"* —, e é olhando a
 * lista que a equipe percebe que falta vincular. Mandá-la trocar de tela para
 * arrumar seria pedir que desistisse.
 *
 * EMPRESA DESLIGADA NÃO APARECE NA ESCOLHA, mas aparece quando já é a atual:
 * sem isso o seletor mostraria "sem empresa" para quem tem uma, e a equipe
 * tiraria um vínculo que existe achando que nunca houve.
 */
export function EscolherEmpresa({
  cliente,
  empresas,
  ocupado,
  aoVincular,
}: {
  cliente: ClienteDoPainel;
  empresas: EmpresaParaAgrupar[];
  ocupado: boolean;
  aoVincular: (empresaId: string | null) => Promise<void>;
}) {
  const escolhiveis = empresas.filter(
    (empresa) => empresa.ativa || empresa.id === cliente.empresa?.id,
  );

  return (
    <label className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
      <span>Empresa</span>
      <select
        value={cliente.empresa?.id ?? ""}
        disabled={ocupado}
        className={CLASSE_DO_SELETOR}
        onChange={(evento) => void aoVincular(evento.target.value || null)}
      >
        <option value="">sem empresa</option>
        {escolhiveis.map((empresa) => (
          <option key={empresa.id} value={empresa.id}>
            {empresa.nome}
            {empresa.ativa ? "" : " (desligada)"}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * UM GRUPO da lista: uma empresa, ou o bolo de quem não tem nenhuma.
 *
 * FECHADO POR PADRÃO, e isso é o ponto da tela nova: com dezenas de cadastros
 * abertos de uma vez, a equipe rolava a página procurando quem era de quem. O
 * dono: *"as atendentes estão ficando muito confusas com isso."*
 *
 * Abre sozinho quando há uma busca em andamento — procurando "toca", esconder o
 * resultado atrás de um clique faria a busca parecer que não achou nada.
 */
export function Grupo({
  titulo,
  contagem,
  descricao,
  abertoPorFora,
  children,
}: {
  titulo: string;
  contagem: number;
  descricao?: string;
  abertoPorFora: boolean;
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const mostrando = aberto || abertoPorFora;

  return (
    <li className="rounded-lg border border-border bg-bg-primary">
      <button
        type="button"
        aria-expanded={mostrando}
        onClick={() => setAberto((atual) => !atual)}
        className="flex w-full items-center justify-between gap-3 p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-black"
      >
        <span className="flex flex-col">
          <span className="font-semibold text-text-primary">{titulo}</span>
          <span className="text-sm text-text-secondary">
            {contagem} {contagem === 1 ? "pessoa" : "pessoas"}
            {descricao ? ` · ${descricao}` : ""}
          </span>
        </span>
        <span aria-hidden className="text-text-secondary">
          {mostrando ? "−" : "+"}
        </span>
      </button>

      {mostrando ? <div className="flex flex-col gap-2 border-t border-border p-3">{children}</div> : null}
    </li>
  );
}

/**
 * A busca em si: espera a pessoa parar de digitar e devolve o que achou.
 *
 * O ATRASO DE 300 ms existe porque um pedido por tecla encheria o servidor e as
 * respostas chegariam fora de ordem — a lista mostraria o resultado de um termo
 * que já não está no campo. O `AbortController` fecha o pedido antigo.
 *
 * ERRO DE REDE NÃO VIRA "NADA ENCONTRADO": a equipe acharia que o cliente não
 * existe e cadastraria outro. É um defeito já anotado em outras buscas do
 * sistema, e aqui ele nasce consertado.
 */
function useBuscaDeCliente(procurado: string) {
  const [achados, setAchados] = useState<ClienteParaVincular[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [procurando, setProcurando] = useState(false);

  const procurar = useCallback(async (termo: string, sinal: AbortSignal) => {
    setErro(null);

    try {
      const resposta = await procurarClienteCadastrado(termo, sinal);
      setAchados(resposta.clientes);
    } catch (falha) {
      if (sinal.aborted) {
        return;
      }
      setErro(falha instanceof ErroDaApi ? falha.message : "A busca não respondeu.");
      setAchados([]);
    } finally {
      setProcurando(false);
    }
  }, []);

  useEffect(() => {
    const termo = procurado.trim();

    if (termo.length < 2) {
      setAchados([]);
      setProcurando(false);
      return;
    }

    setProcurando(true);
    const controle = new AbortController();
    const relogio = setTimeout(() => void procurar(termo, controle.signal), 300);

    return () => {
      clearTimeout(relogio);
      controle.abort();
    };
  }, [procurado, procurar]);

  return { achados, erro, procurando };
}

/**
 * A BUSCA QUE PÕE ALGUÉM NUMA EMPRESA.
 *
 * Pedido do dono: *"com botão de adicionar novo número. Aí você pode pesquisar
 * ... tem a opção de você escrever o nome ou o número mesmo da pessoa. O número
 * pode ser em qualquer formato de DDD."*
 *
 * Quem procura é a MESMA rota da busca do balcão: a pergunta é a mesma — "quem
 * é esta pessoa?" —, e duas buscas diferentes para a mesma pergunta acabariam
 * achando coisas diferentes. O número entra em qualquer formato; quem
 * normaliza é o servidor.
 *
 * A PESSOA QUE JÁ ESTÁ EM OUTRA EMPRESA APARECE, com o aviso de onde está. Era
 * o erro fácil de cometer aqui: escondendo-a, a equipe acharia que o sistema
 * perdeu o cliente; mostrando-a sem o aviso, mudaria alguém de empresa sem
 * perceber — e as horas dele passariam para a fatura errada, calada.
 */
export function AdicionarPessoa({
  empresa,
  ocupado,
  aoVincular,
}: {
  empresa: EmpresaParaAgrupar;
  ocupado: boolean;
  aoVincular: (clienteId: string) => Promise<void>;
}) {
  const [procurado, setProcurado] = useState("");
  const { achados, erro, procurando } = useBuscaDeCliente(procurado);

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3">
      <Campo
        etiqueta={`Adicionar pessoa a ${empresa.nome}`}
        type="search"
        value={procurado}
        placeholder="Nome ou telefone, em qualquer formato"
        autoComplete="off"
        dica="Procura entre quem já tem cadastro. Cliente novo nasce na primeira reserva."
        onChange={(evento) => setProcurado(evento.target.value)}
      />

      {erro ? <AvisoDeErro mensagem={erro} /> : null}

      {procurando ? <p className="text-sm text-text-secondary">Procurando…</p> : null}

      {!procurando && !erro && procurado.trim().length >= 2 && achados.length === 0 ? (
        <p className="text-sm text-text-secondary">
          Ninguém encontrado com esse nome ou número.
        </p>
      ) : null}

      <ul className="flex flex-col gap-1">
        {achados.map((quem) => (
          <AchadoParaVincular
            key={quem.id}
            quem={quem}
            empresa={empresa}
            ocupado={ocupado}
            aoVincular={() => aoVincular(quem.id)}
          />
        ))}
      </ul>
    </div>
  );
}

function AchadoParaVincular({
  quem,
  empresa,
  ocupado,
  aoVincular,
}: {
  quem: ClienteParaVincular;
  empresa: EmpresaParaAgrupar;
  ocupado: boolean;
  aoVincular: () => Promise<void>;
}) {
  const jaEstaAqui = quem.empresa?.id === empresa.id;

  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium text-text-primary">{quem.nome}</span>
      <span className="text-text-secondary">
        {quem.telefones.length > 0
          ? quem.telefones.map(telefoneVisivel).join(" · ")
          : "sem telefone"}
        {quem.outrosNomes.length > 0 ? ` · também: ${quem.outrosNomes.join(" · ")}` : ""}
      </span>

      {jaEstaAqui ? (
        <span className="text-text-secondary">já está nesta empresa</span>
      ) : (
        <>
          {quem.empresa ? (
            <strong className="text-text-primary">
              hoje está em {quem.empresa.nome} — vai mudar
            </strong>
          ) : null}
          <Botao
            largura="conteudo"
            aparencia="secundario"
            disabled={ocupado}
            onClick={() => void aoVincular()}
          >
            Pôr em {empresa.nome}
          </Botao>
        </>
      )}
    </li>
  );
}
