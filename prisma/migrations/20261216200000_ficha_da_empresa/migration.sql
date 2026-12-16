-- A FICHA CADASTRAL DA EMPRESA: os "DADOS DO CONTRATANTE" do formulario de
-- papel que a equipe preenche a mao hoje.
--
-- POR QUE TABELA SEPARADA, e nao colunas em "empresas": ela guarda CPF e RG do
-- representante. Um findMany() do Prisma SEM select devolve todas as colunas
-- escalares da tabela, mas NENHUMA relacao. Morando aqui, nenhum caminho que
-- le empresa — inclusive a rota PUBLICA que monta a lista de mensalistas do
-- site — pode vazar documento por descuido: seria preciso pedir de proposito.
--
-- A tabela nasce VAZIA e nao religa nada. Nenhuma linha existente e tocada.
CREATE TABLE "fichas_empresa" (
  "empresa_id" TEXT NOT NULL,

  "razao_social"       TEXT,
  "cnpj"               TEXT,
  "inscricao_estadual" TEXT,

  "endereco" TEXT,
  "numero"   TEXT,
  "bairro"   TEXT,
  "cidade"   TEXT,
  "cep"      TEXT,

  "representante_nome"          TEXT,
  "representante_cpf"           TEXT,
  "representante_rg"            TEXT,
  "representante_nacionalidade" TEXT,
  "representante_estado_civil"  TEXT,
  "representante_endereco"      TEXT,
  "representante_numero"        TEXT,
  "representante_bairro"        TEXT,
  "representante_cidade"        TEXT,
  "representante_cep"           TEXT,

  "celular"       TEXT,
  "telefone_fixo" TEXT,
  "email"         TEXT,

  "observacoes" TEXT,

  "criado_em"     TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "fichas_empresa_pkey" PRIMARY KEY ("empresa_id")
);

-- UMA FICHA POR EMPRESA, garantido pela propria chave primaria: ela e o
-- "empresa_id". Duas fichas da mesma empresa deixariam a tela sem saber qual
-- mostrar, e cada uma continuaria parecendo certa.
ALTER TABLE "fichas_empresa"
  ADD CONSTRAINT "fichas_empresa_empresa_id_fkey"
  FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- O TAMANHO DOS DOCUMENTOS E CONFERIDO NO BANCO.
--
-- Os digitos verificadores ficam na aplicacao (`cnpjValido`, `cpfValido`), que
-- sabe fazer a conta. Aqui vai o que o SQL expressa bem: o tamanho, e so os
-- digitos. Guardado com pontuacao, o mesmo CNPJ viraria dois sem ninguem
-- perceber — e a trava impede isso mesmo se alguem gravar por fora da tela.
ALTER TABLE "fichas_empresa"
  ADD CONSTRAINT "ficha_empresa_cnpj_14_digitos"
  CHECK ("cnpj" IS NULL OR "cnpj" ~ '^[0-9]{14}$');

ALTER TABLE "fichas_empresa"
  ADD CONSTRAINT "ficha_empresa_cpf_11_digitos"
  CHECK ("representante_cpf" IS NULL OR "representante_cpf" ~ '^[0-9]{11}$');

ALTER TABLE "fichas_empresa"
  ADD CONSTRAINT "ficha_empresa_cep_8_digitos"
  CHECK ("cep" IS NULL OR "cep" ~ '^[0-9]{8}$');

ALTER TABLE "fichas_empresa"
  ADD CONSTRAINT "ficha_empresa_representante_cep_8_digitos"
  CHECK ("representante_cep" IS NULL OR "representante_cep" ~ '^[0-9]{8}$');
