"use client";

import { useState } from "react";

import { Botao } from "@/components/ui/botao";
import { Campo } from "@/components/ui/campo";

import {
  ligarOuDesligarCliente,
  renomearCliente,
  separarTelefone,
  type ClienteDoPainel,
  type EmpresaParaAgrupar,
} from "./api";
import { CartaoDoCliente } from "./cartao-do-cliente";
import { vincular } from "./clientes-agrupados";
import { EscolherEmpresa } from "./clientes-por-empresa";

export type ComAviso = (
  acao: () => Promise<string | void>,
  padrao: string,
) => Promise<void>;

/** O que a linha de cada pessoa precisa receber, em qualquer dos blocos. */
export type Comuns = {
  salvando: boolean;
  comAviso: ComAviso;
  empresas: EmpresaParaAgrupar[];
  /** Recarrega a lista depois que a ficha ou um anexo muda. */
  recarregar: () => Promise<void>;
};

/** "2026-11-09" -> "09/11". */
function emDiaEMes(data: string): string {
  const [, mes, dia] = data.split("-");
  return `${dia}/${mes}`;
}

/** O nome editável, mais ligar e desligar. */
function CabecalhoDoCliente({
  cliente,
  salvando,
  comAviso,
}: {
  cliente: ClienteDoPainel;
  salvando: boolean;
  comAviso: ComAviso;
}) {
  const [nome, setNome] = useState(cliente.nome);
  const mudou = nome.trim() !== cliente.nome;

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
        disabled={salvando || !mudou || nome.trim().length < 2}
        onClick={() =>
          void comAviso(
            () => renomearCliente(cliente.id, nome).then(() => "Nome atualizado."),
            "Não foi possível renomear.",
          )
        }
      >
        Renomear
      </Botao>

      <LigarOuDesligar cliente={cliente} salvando={salvando} comAviso={comAviso} />
    </div>
  );
}

function LigarOuDesligar({
  cliente,
  salvando,
  comAviso,
}: {
  cliente: ClienteDoPainel;
  salvando: boolean;
  comAviso: ComAviso;
}) {
  return (
    <Botao
      largura="conteudo"
      aparencia="secundario"
      disabled={salvando}
      onClick={() =>
        void comAviso(
          () => ligarOuDesligarCliente(cliente.id, !cliente.ativo).then((r) => r.mensagem),
          "Não foi possível mudar o cliente.",
        )
      }
    >
      {cliente.ativo ? "Desligar" : "Religar"}
    </Botao>
  );
}

/** Telefones, nomes usados nas reservas e os números de uso. */
function ResumoDoCliente({ cliente }: { cliente: ClienteDoPainel }) {
  return (
    <>
      <p className="text-sm text-text-secondary">
        {cliente.telefones.length > 0
          ? cliente.telefones.join(" · ")
          : "sem telefone ligado"}
        {cliente.ativo ? "" : " · (desligado)"}
      </p>

      {/* Os nomes usados nas reservas: é a variação que faz a equipe
          reconhecer de quem é o cadastro. */}
      {cliente.nomesNasReservas.length > 1 ? (
        <p className="text-sm text-text-secondary">
          nas reservas: {cliente.nomesNasReservas.join(" · ")}
        </p>
      ) : null}

      <p className="text-sm text-text-secondary">
        {cliente.horas} h · {cliente.reservas}{" "}
        {cliente.reservas === 1 ? "reserva" : "reservas"}
        {cliente.ultimaReserva ? ` · última em ${emDiaEMes(cliente.ultimaReserva)}` : ""}
      </p>
    </>
  );
}

/** Uma pessoa na lista, com tudo que a equipe faz com ela. */
export function LinhaDoCliente({
  cliente,
  salvando,
  comAviso,
  empresas,
  recarregar,
}: { cliente: ClienteDoPainel } & Comuns) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-bg-primary p-3">
      <CabecalhoDoCliente cliente={cliente} salvando={salvando} comAviso={comAviso} />

      <EscolherEmpresa
        cliente={cliente}
        empresas={empresas}
        ocupado={salvando}
        aoVincular={(empresaId) =>
          comAviso(
            () => vincular(cliente.id, empresaId),
            "Não foi possível mudar a empresa.",
          )
        }
      />

      <ResumoDoCliente cliente={cliente} />

      {/* O CARTÃO DO CLIENTE: a ficha cadastral e os PDFs, pedido do dono em
          16/12/2026. Fica fechado até alguém virar — a lista precisa continuar
          sendo uma lista. */}
      <CartaoDoCliente cliente={cliente} aoMudar={recarregar} />

      <SepararTelefone cliente={cliente} salvando={salvando} comAviso={comAviso} />
    </div>
  );
}

/**
 * SEPARAR só aparece com dois ou mais números: tirar o único telefone de um
 * cadastro criaria uma cópia dele, sem resolver nada.
 */
function SepararTelefone({
  cliente,
  salvando,
  comAviso,
}: {
  cliente: ClienteDoPainel;
  salvando: boolean;
  comAviso: ComAviso;
}) {
  const [separando, setSeparando] = useState<string | null>(null);

  if (cliente.telefones.length <= 1) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2">
      {separando === null ? (
        <div className="flex flex-wrap gap-2">
          {cliente.telefones.map((telefone) => (
            <Botao
              key={telefone}
              largura="conteudo"
              aparencia="texto"
              disabled={salvando}
              onClick={() => setSeparando(telefone)}
            >
              Separar {telefone}
            </Botao>
          ))}
        </div>
      ) : (
        <FormularioDeSeparar
          telefone={separando}
          nomeAtual={cliente.nome}
          salvando={salvando}
          comAviso={comAviso}
          aoFechar={() => setSeparando(null)}
        />
      )}
    </div>
  );
}

function FormularioDeSeparar({
  telefone,
  nomeAtual,
  salvando,
  comAviso,
  aoFechar,
}: {
  telefone: string;
  nomeAtual: string;
  salvando: boolean;
  comAviso: ComAviso;
  aoFechar: () => void;
}) {
  const [nomeNovo, setNomeNovo] = useState(nomeAtual);

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1">
        <Campo
          etiqueta={`Nome do cadastro novo para ${telefone}`}
          value={nomeNovo}
          maxLength={120}
          onChange={(evento) => setNomeNovo(evento.target.value)}
          dica="As reservas desse número vão junto."
        />
      </div>
      <Botao
        largura="conteudo"
        disabled={salvando || nomeNovo.trim().length < 2}
        onClick={() =>
          void comAviso(async () => {
            const feito = await separarTelefone(telefone, nomeNovo);
            aoFechar();
            return `Separado. ${feito.separacao.reservas} ${
              feito.separacao.reservas === 1 ? "reserva foi" : "reservas foram"
            } para o cadastro novo.`;
          }, "Não foi possível separar o telefone.")
        }
      >
        Separar
      </Botao>
      <Botao largura="conteudo" aparencia="texto" onClick={aoFechar}>
        Cancelar
      </Botao>
    </div>
  );
}
