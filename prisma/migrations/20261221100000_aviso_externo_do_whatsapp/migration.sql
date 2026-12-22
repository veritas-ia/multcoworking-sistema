-- O AVISO DE WHATSAPP PARADO, mandado para quem cuida do sistema.
--
-- A faixa do painel (21/12/2026) so aparece para quem ABRE o painel: uma queda
-- numa sexta a noite so seria vista na segunda. Estas tres linhas sustentam o
-- aviso que vai ATRAS da pessoa, pelo WhatsApp.
--
-- ENTRA PELA MIGRACAO, nao pelo seed: o deploy roda "migrate deploy" e nao roda
-- o seed, entao configuracao que so existisse no seed nunca chegaria em
-- producao — e a rotina ficaria calada sem erro nenhum aparecer.
--
-- Nenhuma linha existente e tocada. Tres INSERT, so.

INSERT INTO "configuracoes" ("chave", "valor", "descricao", "atualizado_em")
VALUES
  (
    -- VAZIO DE PROPOSITO, e isto e uma decisao, nao esquecimento: este
    -- repositorio e PUBLICO no GitHub, e o historico do git nao se apaga.
    -- O telefone de uma pessoa nao entra em codigo publico. A equipe cola o
    -- numero em Configuracoes -> Mensagens, mesma mecanica da chave Pix.
    -- Enquanto estiver vazio, a rotina nao marca nada como avisado: no dia em
    -- que o numero for preenchido, a queda que ainda estiver de pe e avisada
    -- na passada seguinte.
    'avisoWhatsappTelefone', '',
    'O telefone que recebe o aviso quando o WhatsApp do coworking para. Vazio: ninguem e avisado.',
    NOW()
  ),
  (
    -- A instancia por onde o AVISO sai, que tem de ser OUTRA: mandar o aviso
    -- pela instancia que caiu seria pedir ao mudo que avisasse que esta mudo.
    -- A "veritascs" ja existe no mesmo servidor Evolution, com a mesma chave de
    -- API — por isso nao foi preciso variavel de ambiente nova, que alguem
    -- poderia esquecer de preencher no EasyPanel sem nenhum erro aparecer.
    'avisoWhatsappInstancia', 'veritascs',
    'A linha (instancia do Evolution) por onde o aviso de WhatsApp parado e enviado. Precisa ser diferente da que o sistema usa para o cliente.',
    NOW()
  ),
  (
    -- Controle interno: qual problema ja foi avisado, para o aviso sair UMA VEZ
    -- por queda e nao de 5 em 5 minutos. Fica guardado no banco, e nao na
    -- memoria do processo, por causa do aviso da VOLTA: um deploy no meio de
    -- uma queda apagaria o "ja avisei", e o "voltou" nunca sairia — calado.
    'avisoWhatsappSituacao', '',
    'Controle interno: qual problema do WhatsApp ja foi avisado. Nao editar.',
    NOW()
  )
ON CONFLICT ("chave") DO NOTHING;
