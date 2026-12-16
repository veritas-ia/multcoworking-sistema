"use client";

import { useCallback, useEffect, useState } from "react";

import { ErroDaApi } from "@/components/reserva/api";
import { AvisoDeErro, Carregando } from "@/components/ui/avisos";
import { Campo } from "@/components/ui/campo";

import {
  buscarCadastroDeClientes,
  type ClienteDoPainel,
  type EmpresaParaAgrupar,
  type SugestaoDeJuncao,
} from "./api";
import { BlocoPorEmpresa, BlocoSemEmpresa } from "./blocos-de-clientes";
import { semEmpresa } from "./clientes-agrupados";
import { BlocoDeJuncao } from "./juncao-de-clientes";
import type { ComAviso } from "./linha-do-cliente";
import { CaixaInformativa } from "./pecas";

function mensagemDe(erro: unknown, padrao: string): string {
  return erro instanceof ErroDaApi ? erro.message : padrao;
}

function semAcento(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Procurar acha pelo nome oficial, pelos nomes das reservas e pelo telefone. */
function bate(cliente: ClienteDoPainel, alvo: string): boolean {
  return [cliente.nome, ...cliente.nomesNasReservas, ...cliente.telefones].some((texto) =>
    semAcento(texto).includes(alvo),
  );
}

/**
 * CADASTRO DE CLIENTES.
 *
 * A TELA MUDOU DE FORMA EM 16/12/2026, a pedido do dono do coworking:
 * *"seria muito mais interessante, nessa parte de clientes, mostrar as empresas
 * cadastradas já no sistema. Ao clicar na empresa dentro disso, abra uma aba com
 * todos os números... as atendentes estão ficando muito confusas com isso."*
 *
 * POR QUE ELAS SE CONFUNDIAM, e é o que esta tela separa: a lista misturava
 * DUAS operações que parecem a mesma e não são.
 *
 *  - **pôr na mesma empresa** é o caso de todo dia: o Matheus e o Vinícius são
 *    DUAS pessoas da Toca, e é o vínculo da empresa que faz a fatura cobrir as
 *    horas dos dois. Reversível, inofensivo;
 *  - **juntar cadastros** é o caso raro: a MESMA pessoa cadastrada duas vezes,
 *    com dois telefones. Junta as reservas num cadastro só e apaga o outro.
 *
 * Juntar duas pessoas da mesma empresa apaga quem reservou o quê — e ninguém
 * reclamaria, porque o total da empresa continuaria certo. Por isso a tela abre
 * pelo agrupamento por empresa, e o juntar foi para o fim, com nome que diz o
 * que ele é e o aviso de quando NÃO usar.
 */
export function AbaDeClientes() {
  const [clientes, setClientes] = useState<ClienteDoPainel[] | null>(null);
  const [empresas, setEmpresas] = useState<EmpresaParaAgrupar[]>([]);
  const [sugestoes, setSugestoes] = useState<SugestaoDeJuncao[]>([]);
  const [erroAoCarregar, setErroAoCarregar] = useState<string | null>(null);
  const [erroDaAcao, setErroDaAcao] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [procurado, setProcurado] = useState("");

  const carregar = useCallback(async (sinal?: AbortSignal) => {
    setErroAoCarregar(null);

    try {
      const resposta = await buscarCadastroDeClientes(sinal);
      setClientes(resposta.clientes);
      setSugestoes(resposta.sugestoes);
      setEmpresas(resposta.empresas);
    } catch (erro) {
      if (sinal?.aborted) {
        return;
      }
      setErroAoCarregar(mensagemDe(erro, "Não foi possível carregar os clientes."));
    }
  }, []);

  useEffect(() => {
    const controle = new AbortController();
    void carregar(controle.signal);
    return () => controle.abort();
  }, [carregar]);

  const comAviso: ComAviso = async (acao, padrao) => {
    setSalvando(true);
    setErroDaAcao(null);
    setRecado(null);

    try {
      const dito = await acao();
      await carregar();

      if (dito) {
        setRecado(dito);
      }
    } catch (erro) {
      setErroDaAcao(mensagemDe(erro, padrao));
    } finally {
      setSalvando(false);
    }
  };

  if (erroAoCarregar) {
    return <AvisoDeErro mensagem={erroAoCarregar} aoTentarDeNovo={() => void carregar()} />;
  }

  if (!clientes) {
    return <Carregando texto="Carregando os clientes…" />;
  }

  const alvo = semAcento(procurado.trim());
  const visiveis = alvo ? clientes.filter((cliente) => bate(cliente, alvo)) : clientes;
  const comuns = { salvando, comAviso, empresas, recarregar: () => carregar() };

  return (
    <div className="flex flex-col gap-4">
      {erroDaAcao ? <AvisoDeErro mensagem={erroDaAcao} /> : null}

      {recado ? (
        <p
          role="status"
          className="rounded-lg border border-border bg-bg-primary p-3 text-sm leading-relaxed text-text-primary"
        >
          {recado}
        </p>
      ) : null}

      <Campo
        etiqueta="Procurar"
        type="search"
        value={procurado}
        placeholder="Nome ou telefone"
        autoComplete="off"
        dica="Filtra os dois blocos abaixo. Procura também pelos nomes escritos nas reservas."
        onChange={(evento) => setProcurado(evento.target.value)}
      />

      <BlocoPorEmpresa
        empresas={empresas}
        visiveis={visiveis}
        procurando={alvo !== ""}
        salvando={salvando}
        comAviso={comAviso}
        comuns={comuns}
      />

      <BlocoSemEmpresa
        soltos={semEmpresa(visiveis)}
        procurando={alvo !== ""}
        comuns={comuns}
      />

      <BlocoDeJuncao sugestoes={sugestoes} salvando={salvando} comAviso={comAviso} />

      <ComoFunciona />
    </div>
  );
}

/** A explicação das cinco ações, uma por parágrafo. */
function ComoFunciona() {
  return (
    <CaixaInformativa titulo="O que cada ação faz">
      <p>
        <strong>Empresa</strong> diz onde a pessoa trabalha. É o que junta gente
        diferente numa fatura só, e <strong>não toca em reserva nenhuma</strong>:
        o vínculo é lido na hora de montar o documento, então vincular traz as
        reservas passadas junto e desvincular as tira.
      </p>
      <p>
        <strong>Renomear</strong> troca o nome no relatório. As reservas antigas{" "}
        <strong>não são tocadas</strong>: elas apontam para o cadastro e não
        guardam o texto, então cliente que mudou de nome não vira dois.
      </p>
      <p>
        <strong>Juntar</strong> é para a mesma pessoa com dois telefones. As
        reservas e os números passam para o cadastro que você escolher manter, e
        o outro deixa de existir — ele não guarda mais nada.
      </p>
      <p>
        <strong>Separar</strong> desfaz: tira um telefone do cadastro e devolve a
        ele um cadastro próprio, com as reservas daquele número. É o conserto de
        quem foi juntado por engano.
      </p>
      <p>
        <strong>Desligar</strong> é decisão sobre o futuro. O histórico fica
        inteiro e o cliente continua no relatório. Excluir não existe — apagar
        tiraria as horas dele do relatório em silêncio.
      </p>
    </CaixaInformativa>
  );
}
