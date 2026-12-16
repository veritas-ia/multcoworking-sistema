-- A FICHA CADASTRAL DA PESSOA e o PDF DELA, guardado no banco.
--
-- Duas tabelas novas, as duas nascem VAZIAS e nao religam nada. Nenhuma linha
-- existente e tocada.
--
-- POR QUE A FICHA E TABELA SEPARADA, e nao colunas em "clientes": ela guarda
-- CPF e RG. Um findMany() do Prisma SEM select devolve todas as colunas
-- escalares da tabela, mas NENHUMA relacao. Morando aqui, nenhum caminho que
-- le cliente vaza documento por descuido. Mesma razao de "fichas_empresa".
CREATE TABLE "fichas_cliente" (
  "cliente_id" TEXT NOT NULL,

  "cpf"           TEXT,
  "rg"            TEXT,
  "nacionalidade" TEXT,
  "estado_civil"  TEXT,

  -- "PROFISSAO" do papel: o oficio da pessoa, escrito a mao. NAO CONFUNDIR com
  -- reservas.profissao_id, que aponta para a tabela "profissoes" e e a AREA DE
  -- ATUACAO perguntada em cada reserva, para o relatorio.
  "profissao" TEXT,

  "celular"       TEXT,
  "telefone_fixo" TEXT,
  "email"         TEXT,

  "endereco" TEXT,
  "numero"   TEXT,
  "bairro"   TEXT,
  "cidade"   TEXT,
  "cep"      TEXT,

  "observacoes" TEXT,

  "criado_em"     TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "fichas_cliente_pkey" PRIMARY KEY ("cliente_id")
);

ALTER TABLE "fichas_cliente"
  ADD CONSTRAINT "fichas_cliente_cliente_id_fkey"
  FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- O tamanho dos documentos e conferido no banco; os digitos verificadores
-- ficam na aplicacao, que sabe fazer a conta. Guardado com pontuacao, o mesmo
-- CPF viraria dois sem ninguem perceber.
ALTER TABLE "fichas_cliente"
  ADD CONSTRAINT "ficha_cliente_cpf_11_digitos"
  CHECK ("cpf" IS NULL OR "cpf" ~ '^[0-9]{11}$');

ALTER TABLE "fichas_cliente"
  ADD CONSTRAINT "ficha_cliente_cep_8_digitos"
  CHECK ("cep" IS NULL OR "cep" ~ '^[0-9]{8}$');

-- -----------------------------------------------------------------------------
-- O PDF DA FICHA ASSINADA
-- -----------------------------------------------------------------------------
--
-- Decisao do Lua em 16/12/2026: guardar NO BANCO, e nao no Cloudinary onde
-- moram as fotos das salas. Tres razoes:
--  1. as credenciais do Cloudinary estao VAZIAS na previa de proposito (para a
--     previa nao apagar foto de verdade do site), entao o anexo nao
--     funcionaria justamente onde o dono confere;
--  2. o modulo de Cloudinary daqui so sabe mandar IMAGEM;
--  3. no banco o arquivo entra no backup diario junto com o resto, sem rotina
--     nova — e uma ficha com CPF e RG nao fica num link que qualquer um abra.
--
-- O CONTEUDO MORA EM TABELA PROPRIA, separada da ficha: um include da ficha
-- numa lista de clientes nunca puxa megabytes de PDF junto.
CREATE TABLE "anexos_cliente" (
  "id"         TEXT NOT NULL,
  "cliente_id" TEXT NOT NULL,

  "nome_arquivo" TEXT NOT NULL,
  "tamanho"      INTEGER NOT NULL,
  "conteudo"     BYTEA NOT NULL,

  "enviado_por_nome" TEXT,
  "enviado_em"       TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "anexos_cliente_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "anexos_cliente"
  ADD CONSTRAINT "anexos_cliente_cliente_id_fkey"
  FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "anexos_cliente_cliente_id_enviado_em_idx"
  ON "anexos_cliente" ("cliente_id", "enviado_em");

-- O TETO DE 5 MB E DO BANCO TAMBEM. A aplicacao recusa antes, com mensagem;
-- esta trava impede que algo gravando por fora encha o backup diario.
ALTER TABLE "anexos_cliente"
  ADD CONSTRAINT "anexo_cliente_ate_5_mb"
  CHECK ("tamanho" > 0 AND "tamanho" <= 5242880);

-- O TAMANHO DECLARADO TEM DE BATER COM OS BYTES DE VERDADE.
--
-- Sem isto, um numero errado faria a tela prometer "2 MB" num arquivo de 10 KB
-- (ou o contrario) e ninguem descobriria olhando — o arquivo baixaria do mesmo
-- jeito, so com o tamanho errado escrito do lado.
ALTER TABLE "anexos_cliente"
  ADD CONSTRAINT "anexo_cliente_tamanho_bate_com_o_conteudo"
  CHECK (octet_length("conteudo") = "tamanho");
