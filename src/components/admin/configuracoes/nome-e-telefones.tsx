"use client";

import { useState } from "react";

import { ErroDaApi } from "@/components/reserva/api";
import { AvisoDeErro } from "@/components/ui/avisos";
import { Botao } from "@/components/ui/botao";
import { Campo } from "@/components/ui/campo";
import { formatarEnquantoDigita } from "@/lib/telefone";

import {
  mexerNoTelefone,
  renomearCliente,
  type AcaoDeTelefone,
  type ClienteDoPainel,
} from "./api";

type Mexer = (acao: () => Promise<{ mensagem: string }>) => Promise<boolean>;

/** Uma mudança por vez, com o recado ou o erro logo embaixo. */
function useMexer(aoMudar: () => Promise<void>) {
  const [erro, setErro] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const mexer: Mexer = async (acao) => {
    setErro(null);
    setRecado(null);
    setOcupado(true);

    try {
      const { mensagem } = await acao();
      await aoMudar();
      setRecado(mensagem);
      return true;
    } catch (falha) {
      setErro(falha instanceof ErroDaApi ? falha.message : "Não foi possível salvar.");
      return false;
    } finally {
      setOcupado(false);
    }
  };

  return { erro, recado, ocupado, mexer };
}

/**
 * O NOME E OS TELEFONES DO CADASTRO, dentro do cartão (28/12/2026).
 *
 * Este telefone NÃO é o "Celular" da ficha, logo abaixo: aquele é um recado
 * copiado do papel; este identifica a pessoa, junta as reservas dela e recebe
 * as mensagens. A tela diz isso, senão a equipe corrigiria o campo errado e o
 * cliente continuaria sem receber nada.
 *
 * Cada mudança salva NA HORA, separada do "Salvar ficha": o servidor pode
 * recusar um número que é de outra pessoa, e isso não pode segurar o resto.
 */
export function NomeETelefones({
  cliente,
  aoMudar,
}: {
  cliente: ClienteDoPainel;
  aoMudar: () => Promise<void>;
}) {
  const { erro, recado, ocupado, mexer } = useMexer(aoMudar);

  return (
    <div className="flex flex-col gap-3 border-b border-border pb-4">
      <p className="text-sm font-semibold text-text-primary">Nome e telefone</p>
      <Nome cliente={cliente} ocupado={ocupado} mexer={mexer} />
      <p className="text-sm text-text-secondary">
        É para este telefone que vão o código e os lembretes, e é ele que junta as
        reservas da pessoa.
      </p>
      {cliente.telefones.map((telefone) => (
        <Telefone
          key={telefone}
          cliente={cliente}
          telefone={telefone}
          ocupado={ocupado}
          mexer={mexer}
        />
      ))}
      <NovoTelefone clienteId={cliente.id} ocupado={ocupado} mexer={mexer} />
      {erro ? <AvisoDeErro mensagem={erro} /> : null}
      {recado ? (
        <p role="status" className="text-sm font-medium text-text-primary">
          {recado}
        </p>
      ) : null}
    </div>
  );
}

function Nome({
  cliente,
  ocupado,
  mexer,
}: {
  cliente: ClienteDoPainel;
  ocupado: boolean;
  mexer: Mexer;
}) {
  const [nome, setNome] = useState(cliente.nome);
  const pronto = nome.trim().length >= 2 && nome.trim() !== cliente.nome;

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1">
        <Campo
          etiqueta="Nome"
          value={nome}
          maxLength={120}
          onChange={(evento) => setNome(evento.target.value)}
        />
      </div>
      <Botao
        largura="conteudo"
        disabled={ocupado || !pronto}
        onClick={() =>
          void mexer(async () => {
            await renomearCliente(cliente.id, nome);
            return { mensagem: "Nome atualizado." };
          })
        }
      >
        Salvar nome
      </Botao>
    </div>
  );
}

function Telefone({
  cliente,
  telefone,
  ocupado,
  mexer,
}: {
  cliente: ClienteDoPainel;
  telefone: string;
  ocupado: boolean;
  mexer: Mexer;
}) {
  const [numero, setNumero] = useState(telefone);
  const pedir = (acao: AcaoDeTelefone) =>
    void mexer(() => mexerNoTelefone(cliente.id, acao));

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1">
        <Campo
          etiqueta="Telefone"
          type="tel"
          inputMode="tel"
          value={numero}
          onChange={(evento) => setNumero(formatarEnquantoDigita(evento.target.value))}
        />
      </div>
      <Botao
        largura="conteudo"
        disabled={ocupado || numero === telefone || numero.length < 15}
        onClick={() => pedir({ acao: "corrigir", telefone, novo: numero })}
      >
        Salvar telefone
      </Botao>
      {cliente.telefones.length > 1 ? (
        <Botao
          largura="conteudo"
          aparencia="texto"
          disabled={ocupado}
          onClick={() => pedir({ acao: "tirar", telefone })}
        >
          Tirar
        </Botao>
      ) : null}
    </div>
  );
}

function NovoTelefone({
  clienteId,
  ocupado,
  mexer,
}: {
  clienteId: string;
  ocupado: boolean;
  mexer: Mexer;
}) {
  const [numero, setNumero] = useState("");

  async function acrescentar(): Promise<void> {
    const deu = await mexer(() =>
      mexerNoTelefone(clienteId, { acao: "acrescentar", telefone: numero }),
    );

    if (deu) {
      setNumero("");
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1">
        <Campo
          etiqueta="Acrescentar outro telefone"
          type="tel"
          inputMode="tel"
          placeholder="(11) 91234-5678"
          value={numero}
          onChange={(evento) => setNumero(formatarEnquantoDigita(evento.target.value))}
        />
      </div>
      <Botao
        largura="conteudo"
        aparencia="secundario"
        disabled={ocupado || numero.length < 15}
        onClick={() => void acrescentar()}
      >
        Acrescentar
      </Botao>
    </div>
  );
}
