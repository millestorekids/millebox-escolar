# Homologação • fotos, variações e escolhas

Base V2.3.1, commit a88f21d. Branch feature/variacoes-fotos. Nenhuma dependência da V2.4.

## Preview sem migração

Use somente uma janela privada nova do Preview. O login, o perfil e o Gemini usam o Supabase existente. Não altere a conta. Os dados comerciais deste Preview ficam no navegador. Não use nomes ou fotos de crianças. O código não grava dados comerciais de teste no projeto da loja.

1. Faça login. Em Configurações → Restaurar JSON da versão 1 ou 2, abra Bosque-Preview.json apenas em um navegador de teste vazio. A restauração substitui a visão local, portanto nunca use esse arquivo na produção. Há 27 materiais, 35 unidades, duas famílias e uma loja fictícia.
2. Em Cotações, abra Fotos e variações no estojo. Teste câmera no celular ou galeria no computador, ampliação, principal, troca e exclusão. Cadastre uma quarta opção, duplique e desative. Recarregue no mesmo navegador. Uma foto pendente ainda depende do aparelho de origem.
3. Confira o Mapa comparativo e Financeiro. Com os dados originais, o estojo básico custa R$ 24,90. O total inicial de venda é R$ 72,61.
4. Em Orçamentos → Personalizar para família, confira responsável, escola e turma. Clique em Simular escolhas. Escolha o estojo estampado de custo R$ 34,90 e distribua os três lápis entre um tradicional e dois triangulares. O total passa para R$ 85,57. O botão de envio fica bloqueado no simulador. Teste também quantidades incompletas.
5. Não feche a janela privada se ainda precisar do teste. Fotos ficam no IndexedDB e não são incluídas no backup JSON.

## Integração antes da liberação

Use um projeto de testes do Supabase com Auth e Storage, sem cópia dos dados pessoais da loja. Para um projeto vazio, aplique 001 a 004 na ordem, crie um usuário de teste em Auth, cadastre o UUID em millebox_portal.managers(user_id) e vincule o operador em millebox_portal.inbox(owner_id). Configure a integração de teste da IA separadamente se necessária. Não altere quick-endpoint da loja.

Confira que o schema millebox_portal está fora dos schemas expostos pela API. Verifique as políticas existentes de storage.objects, inclusive permissões amplas que possam conceder acesso a outros buckets. Exporte o banco e os objetos antes da alteração e teste a recuperação. Não prossiga com objetos homônimos ou políticas conflitantes.

Execute a consulta de conferência em docs/conferir-005.sql. Se as novas tabelas, bucket ou funções já existirem, pare e confira a instalação. Aplique migrations/005_choices.sql uma única vez, inteira. A transação cria tabelas privadas com RLS, funções e o bucket privado mb-products. Confira novamente. Esperado três tabelas com RLS, três funções públicas, bucket privado, duas políticas e administração anônima falsa.

Na Vercel, configure exclusivamente para a branch de Preview MB_TEST_URL com a URL do projeto separado e MB_TEST_PUBLIC_KEY com a chave publicável sb_publishable_ do projeto de teste. Não use chaves privadas. Faça novo deploy de Preview. O projeto de produção é rejeitado como destino dessas variáveis. Em Preview protegido, cada navegador externo precisa ter acesso ao deployment também.

1. No projeto vazio de testes, restaure a amostra, aguarde Salvo na nuvem e envie fotos. Em outro perfil de navegador, entre com a mesma conta e abra a versão correta da nuvem. Verifique as imagens e a foto principal.
2. Em Cotações → Solicitar por link, abra o convite em outro navegador. Envie variações com preço, disponibilidade e fotos. Preencha as condições gerais. As variações adicionais do fornecedor precisam ser enviadas na mesma sessão, pois o rascunho salva apenas os campos antigos. Em Cotações → Revisar variações recebidas, confira o material, aprove ou recuse. Confira os preços após a aprovação.
3. Em Orçamentos, gere dois links individuais com validade de 1 a 30 dias. Guarde cada link ao gerar e envie apenas ao responsável correto. O link é uma credencial de acesso. Não registra pagamento. Altere o preço de origem após a emissão. Confira que os dois links conservam os preços anteriores.
4. Confirme seleções distintas em celular e desktop. Reabra os links, confira o recebimento único. Revogue um terceiro convite e confirme bloqueio. Em Orçamentos → Escolhas das famílias, confira valores, fotos e observações. Inicie revisão, confira disponibilidade, avance e só então confirme o pedido autorizado. Confira Pedidos e Financeiro. Se a conversão tiver sido registrada no servidor durante uma falha local, reabra os retornos e importe o pedido confirmado após sincronizar.

## Dados e preços

O documento V2 mantém IDs de foto, fotos pendentes, variantes com ID próprio, custo em centavos, fornecedor opcional, compatibilidade, validade e origem. A primeira foto é a principal. Os arquivos comprimidos são imutáveis no Storage. A exclusão desvincula a imagem do cadastro. Os links e pedidos antigos preservam sua referência. Miniaturas JPEG privadas são disponibilizadas por RPC validada pelo token. As fotos enviadas pelos fornecedores entram na área privada de propostas e seguem para Storage após aprovação. Não existe expurgo automático. Defina prazo de retenção e monitore a cota de banco e Storage, inclusive propostas recusadas, antes de ampliar o uso. Limite de 4 MB por envio de propostas e 2 MB de dados do orçamento sem fotos.

Para materiais com variações, a referência é o menor custo ativo, disponível e compatível. A loja revisa requisitos da escola, inclusive quando faltam atributos. Divergências explícitas de cor, marca ou modelo bloqueiam a opção. Sem opção válida, é necessário recotar. O preço antigo fica preservado. Materiais sem variações usam o cálculo existente. A referência unitária pública inclui o acréscimo percentual. O total usa centavos, desconto por fornecedor conforme mínimo, taxa percentual uma vez sobre produtos líquidos, frete e viagem por fornecedor usado, adicionais e serviço fixo menos desconto ao cliente. A linha de ajustes reconcilia com o total. A aprovação congela quantidades, data e valores e exige revisão humana. Preços e condições são definidos pela administração. Os pais enviam índices e quantidades, nunca definem valores.

## Publicação e reversão

Após aprovação explícita e recuperação confirmada, confira produção com a consulta, aplique somente 005 se ausente, verifique privilégios e ative MB_CHOICES_RELEASE=choices-005 em Production. Preserve as demais flags. Faça merge da branch revisada e deploy normal da main, sem promover o build de teste. Confira login, links anteriores, sincronização, fotos e confirmação antes da divulgação.

Para reverter, pause novas emissões, preserve os retornos, volte ao deployment a88f21d na Vercel e retire a flag do próximo build. Para bloquear também os acessos pela API, use docs/pausa-005.sql. Não exclua tabelas, objetos, versões ou políticas. Os links anteriores de /orcamento, /fornecedor e /pais permanecem nas funções antigas. Evite editar listas com variações no código antigo, que ignora esses preços. Para retomar, restaure as concessões indicadas nos comentários do arquivo de pausa e publique a versão corrigida.

## Testes reproduzíveis

Com Chromium, Playwright Python e @electric-sql/pglite instalado fora do build em NODE_PATH, sirva a raiz em localhost na porta 3000. Execute node tests/portal.mjs e python tests/choices.py. MB_ORIGIN permite mudar a porta neste último teste. Rode também tests/smoke.py, tests/portal.py e tests/parents.py. Gere o build com node preview.mjs para tests/preview.py. Para tests/account.py e tests/first_login.py use build local com as flags de produção e requisições interceptadas. Os testes não enviam dados reais.
