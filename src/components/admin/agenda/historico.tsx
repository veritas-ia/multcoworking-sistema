"use client";

import { dataCurta, duracaoPorExtenso, minutosEntreHoras } from "@/components/reserva/datas";

import type { EntradaDeHistorico } from "./tipos";

/*
 * O VERBO DE CADA ACAO.
 *
 * `Record` da UNIAO INTEIRA, e nao `Record<string, string>`: acao nova sem
 * verbo deixa de compilar. Antes nao era assim, e tres acoes (esticar, mudar
 * status e complementar o caixa) apareciam na tela com o nome interno em
 * maiusculas — nao dava erro nenhum, so ficava feio e ilegivel para a equipe.
 */
const VERBO: Record<EntradaDeHistorico["acao"], string> = {
  CRIADA: "Criada",
  REAGENDADA: "Remarcada",
  CANCELADA: "Cancelada",
  EDITADA: "Cadastro corrigido",
  ESTENDIDA: "Ficou mais tempo",
  STATUS: "Situação alterada",
  COMPLEMENTO: "Diferença recebida",
  COBRANCA_DISPENSADA: "Cobrança dispensada",
};

/** "2026-10-07T13:00:00.000Z" -> "07/10 às 10:00" no relogio de Sao Paulo. */
function quando(iso: string): string {
  const instante = new Date(iso);
  const formatador = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const partes = formatador.formatToParts(instante);
  const pegar = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${pegar("day")}/${pegar("month")} às ${pegar("hour")}:${pegar("minute")}`;
}

function horaLocal(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function dataLocal(iso: string): string {
  const formatador = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const partes = formatador.formatToParts(new Date(iso));
  const pegar = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${pegar("year")}-${pegar("month")}-${pegar("day")}`;
}

/** O historico em português, uma linha por alteração. */
export function Historico({ linhas }: { linhas: EntradaDeHistorico[] }) {
  if (linhas.length === 0) {
    return (
      <p className="text-sm text-text-secondary">
        Nenhuma alteração desde que a reserva foi feita.
      </p>
    );
  }

  return (
    <ol className="flex flex-col gap-3">
      {[...linhas].reverse().map((linha, indice) => (
        <LinhaDoHistorico key={`${linha.em}-${indice}`} linha={linha} />
      ))}
    </ol>
  );
}

/** Uma alteração: quem fez, quando, e o detalhe daquela ação. */
function LinhaDoHistorico({ linha }: { linha: EntradaDeHistorico }) {
  return (
    <li className="border-l-2 border-border pl-3 text-sm">
      <p className="font-semibold text-text-primary">
        {VERBO[linha.acao]}{" "}
        <span className="font-normal text-text-secondary">
          por {linha.por === "ADMIN" ? (linha.quemNome ?? "equipe") : "cliente"},{" "}
          {quando(linha.em)}
        </span>
      </p>
      <DetalheDaLinha linha={linha} />
    </li>
  );
}

/**
 * O DETALHE de cada ação, quando ela tem um.
 *
 * A conta do cancelamento aparece aqui para quem abre a reserva meses depois:
 * sem ela ninguém explicaria de onde saiu a cobrança — e é justamente a hora
 * do PEDIDO que decide a faixa, que pode ser diferente da hora em que a
 * equipe mexeu no sistema.
 */
function DetalheDaLinha({ linha }: { linha: EntradaDeHistorico }) {
  if (linha.acao === "REAGENDADA" && linha.de && linha.para) {
    return (
      <p className="mt-0.5 text-text-secondary">
        {dataCurta(dataLocal(linha.de.inicio))}, {horaLocal(linha.de.inicio)}–
        {horaLocal(linha.de.fim)} → {dataCurta(dataLocal(linha.para.inicio))},{" "}
        {horaLocal(linha.para.inicio)}–{horaLocal(linha.para.fim)}{" "}
        <span className="whitespace-nowrap">
          (
          {duracaoPorExtenso(
            minutosEntreHoras(horaLocal(linha.para.inicio), horaLocal(linha.para.fim)),
          )}
          )
        </span>
      </p>
    );
  }

  if (linha.acao === "CANCELADA" && linha.cobranca) {
    return (
      <p className="mt-0.5 text-text-secondary">
        Pedido {quando(linha.cobranca.pedidoEm)}, faltando{" "}
        {linha.cobranca.horasQueFaltavam} h · cobrar R$ {linha.cobranca.valor} (
        {linha.cobranca.percentual}%).
      </p>
    );
  }

  if (linha.acao === "COBRANCA_DISPENSADA" && linha.dispensa) {
    return (
      <p className="mt-0.5 text-text-secondary">
        R$ {linha.dispensa.valor} não serão cobrados: {linha.dispensa.motivo}.
      </p>
    );
  }

  if (linha.acao === "EDITADA" && linha.camposEditados) {
    return (
      <p className="mt-0.5 text-text-secondary">
        Alterou: {linha.camposEditados.join(" e ")}.
      </p>
    );
  }

  return null;
}
