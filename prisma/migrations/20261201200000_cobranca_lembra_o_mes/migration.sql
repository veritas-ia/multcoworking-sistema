-- A COBRANCA DESVINCULADA CONTINUA LEMBRANDO QUAL MES ELA COBRIU (01/12/2026).
--
-- O CENARIO REAL: dezembro saiu por R$ 2.400, o cliente negociou R$ 1.800. A
-- equipe desvincula a cobranca daquele mes e corrige o valor — e para isso que
-- o "Desvincular" existe, e o contrato segue intacto para janeiro.
--
-- O DEFEITO: ao desvincular, a linha perdia o contrato E a competencia, e a
-- conferencia de "ja existe" procurava exatamente esses dois campos. Clicar em
-- "gerar dezembro" outra vez — coisa normal, porque a tela existe tambem para
-- pegar mes esquecido — criava uma SEGUNDA cobranca de dezembro, de R$ 2.400,
-- ao lado da renegociada. O cliente ficava com R$ 4.200 de dezembro, e CADA
-- LINHA CONTINUAVA PARECENDO CERTA: uma e a renegociada, a outra e a do
-- contrato. Ninguem descobriria olhando o caixa.
--
-- A SOLUCAO: uma coluna que guarda DE QUAL CONTRATO aquele mes era, e que o
-- desvincular NAO limpa. Sao duas perguntas diferentes, e por isso duas
-- colunas:
--
--   "contrato_id"        — esta linha AINDA e a cobranca do contrato? E o que
--                          decide a origem na tela e o extrato do mensalista.
--                          Desvincular zera.
--   "contrato_origem_id" — de qual contrato era o mes que esta linha cobriu?
--                          E a memoria, e ela nao se apaga: e o que impede
--                          cobrar o mesmo mes duas vezes.
--
-- Juntar as duas numa so e o que causou o defeito: a mesma coluna respondia
-- "e cobranca do contrato?" e "que mes foi cobrado?", e soltar a linha
-- apagava as duas respostas de uma vez.
ALTER TABLE "lancamentos" ADD COLUMN "contrato_origem_id" TEXT;

-- AS COBRANCAS QUE JA EXISTEM sao religadas pelo contrato atual delas. As
-- desvinculadas antes desta migracao nao tem como ser religadas — o vinculo
-- antigo nao foi guardado em lugar nenhum — e ficam nulas, do jeito que
-- estao. Em producao nao existe nenhuma: a tabela de lancamentos nasce vazia
-- no deploy da versao 2.0.
UPDATE "lancamentos" SET "contrato_origem_id" = "contrato_id"
  WHERE "contrato_id" IS NOT NULL;

ALTER TABLE "lancamentos"
  ADD CONSTRAINT "lancamentos_contrato_origem_id_fkey"
  FOREIGN KEY ("contrato_origem_id") REFERENCES "contratos_mensais" ("id")
  -- SET NULL pela mesma razao das outras duas chaves: o contrato pode ser
  -- apagado um dia, e o dinheiro que entrou nao pode desaparecer do caixa
  -- junto. Perdida a memoria, nao ha mais o que cobrar em dobro — o contrato
  -- que geraria a segunda cobranca nao existe mais.
  ON DELETE SET NULL ON UPDATE CASCADE;

-- UMA COBRANCA POR CONTRATO POR MES, AGORA PELA MEMORIA.
--
-- Esta trava alcanca tambem a linha desvinculada, que e justamente onde a
-- antiga deixava passar. Ela nao SUBSTITUI a de "contrato_id": as duas ficam,
-- porque guardam coisas diferentes e cobrir as duas custa nada.
--
-- E o indice que tranca a CORRIDA: duas pessoas clicando em "gerar dezembro"
-- no mesmo instante passariam pela conferencia da aplicacao antes de qualquer
-- uma gravar.
CREATE UNIQUE INDEX "lancamentos_contrato_origem_competencia_key"
  ON "lancamentos" ("contrato_origem_id", "competencia")
  WHERE "contrato_origem_id" IS NOT NULL;

-- A MEMORIA EXIGE A COMPETENCIA, mesma direcao da trava do contrato: sem
-- saber QUE MES aquela linha cobriu, a memoria nao serve para nada e o indice
-- de cima ficaria sem efeito. O contrario continua legitimo — competencia
-- sozinha guarda o mes depois de o contrato sumir.
ALTER TABLE "lancamentos"
  ADD CONSTRAINT "lancamento_competencia_com_origem" CHECK (
    "contrato_origem_id" IS NULL OR "competencia" IS NOT NULL
  );

-- A MEMORIA NAO ENTRA EM "lancamento_uma_origem_so", de proposito: ela nao e
-- uma origem. A linha desvinculada E MANUAL — editavel, sem etiqueta de
-- origem na tela — e so carrega a lembranca do mes que cobriu. Contando-a ali,
-- a trava recusaria a propria linha que esta migracao vem consertar.
