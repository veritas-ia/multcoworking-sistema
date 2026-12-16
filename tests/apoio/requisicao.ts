import { NextRequest } from "next/server";

const BASE = "http://localhost:3000";

/** Monta um pedido POST com corpo JSON, opcionalmente com cookie de sessao. */
export function pedidoPost(
  caminho: string,
  corpo: unknown,
  opcoes: { cookie?: string; ip?: string } = {},
): NextRequest {
  const cabecalhos = new Headers({ "Content-Type": "application/json" });
  if (opcoes.cookie) {
    cabecalhos.set("cookie", opcoes.cookie);
  }
  cabecalhos.set("x-forwarded-for", opcoes.ip ?? "203.0.113.10");

  return new NextRequest(`${BASE}${caminho}`, {
    method: "POST",
    headers: cabecalhos,
    body: JSON.stringify(corpo),
  });
}

/** Monta um pedido PATCH com corpo JSON. */
export function pedidoPatch(
  caminho: string,
  corpo: unknown,
  opcoes: { cookie?: string } = {},
): NextRequest {
  const lista = cabecalhos(opcoes);
  lista.set("Content-Type", "application/json");

  return new NextRequest(`${BASE}${caminho}`, {
    method: "PATCH",
    headers: lista,
    body: JSON.stringify(corpo),
  });
}

/** Monta um pedido GET com parametros de busca. */
export function pedidoGet(
  caminho: string,
  parametros: Record<string, string> = {},
  opcoes: { cookie?: string } = {},
): NextRequest {
  const url = new URL(`${BASE}${caminho}`);
  for (const [chave, valor] of Object.entries(parametros)) {
    url.searchParams.set(chave, valor);
  }
  return new NextRequest(url, { method: "GET", headers: cabecalhos(opcoes) });
}

/**
 * Monta um pedido POST com UM ARQUIVO (multipart), como o navegador manda.
 *
 * O `Content-Type` com o separador e escrito pelo proprio `Request` a partir do
 * `FormData` — escrito a mao, o separador nao bateria com o corpo e
 * `requisicao.formData()` falharia, sem dizer por que.
 */
export function pedidoArquivo(
  caminho: string,
  arquivo: { nome: string; tipo: string; bytes: Uint8Array },
  opcoes: { cookie?: string; campo?: string } = {},
): NextRequest {
  const formulario = new FormData();
  formulario.set(
    opcoes.campo ?? "arquivo",
    new File([new Uint8Array(arquivo.bytes)], arquivo.nome, { type: arquivo.tipo }),
  );

  return new NextRequest(`${BASE}${caminho}`, {
    method: "POST",
    headers: cabecalhos(opcoes),
    body: formulario,
  });
}

/** Monta um pedido DELETE, opcionalmente com cookie de sessao. */
export function pedidoDelete(
  caminho: string,
  opcoes: { cookie?: string } = {},
): NextRequest {
  return new NextRequest(`${BASE}${caminho}`, {
    method: "DELETE",
    headers: cabecalhos(opcoes),
  });
}

function cabecalhos(opcoes: { cookie?: string }): Headers {
  const lista = new Headers();
  if (opcoes.cookie) {
    lista.set("cookie", opcoes.cookie);
  }
  return lista;
}
