-- O EXTRATO GERAL do emporio: os ultimos movimentos de TODOS os produtos.
--
-- O indice que ja existia e (produto_id, criado_em): ele serve ao extrato de
-- UM produto, porque comeca pela coluna do produto. A tela nova pede a lista
-- sem filtro, ordenada so por data, e para essa o indice antigo nao vale —
-- o banco ordenaria a tabela inteira a cada abertura.
--
-- Hoje a tabela e pequena e a diferenca nao apareceria. Ela cresce a cada
-- consumo lancado, a cada reposicao e a cada contagem do dia, e uma consulta
-- lenta nao da erro: so faz a tela demorar, sem ninguem saber por que.
CREATE INDEX IF NOT EXISTS "movimentos_estoque_criado_em_idx"
  ON "movimentos_estoque" ("criado_em");
