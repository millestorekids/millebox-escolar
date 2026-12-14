# V2.4 • Banco de preços e inteligência comercial

Esta versão está em homologação. O domínio oficial continua na versão com fotos e escolhas. O Preview padrão usa autenticação e perfil reais e desativa a sincronização comercial, os links integrados e o envio de fotos à nuvem. Não altere senha ou perfil durante o teste. Use uma janela privada e apenas dados fictícios.

## Roteiro

1. Entre no Preview em um perfil vazio. Em Configurações, restaure Banco24-Preview.json somente no Preview. A restauração troca o conjunto de dados local. Não use esse arquivo no endereço da loja. A amostra contém o cenário Bosque e referências válidas até 13/01/2027.
2. Abra Banco de preços no Dashboard ou pelo menu Mais no celular. Busque lápis preto e selecione a origem Avulso. Confira duas unidades distintas. Para un, o menor preço é R$ 2,00 da Loja A, a média é R$ 2,25 e o maior é R$ 2,50. A caixa de R$ 14,00 fica em outro cartão.
3. Abra Ver registros. A Loja A passou de R$ 3,00 a R$ 2,00, uma queda de 33,3%. O valor anterior aparece no histórico e não entra na média.
4. Clique em Registrar preço. Informe Loja B, Lápis preto, Atlas, un, R$ 1,80 e validade futura. O menor preço muda para a Loja B e a média para R$ 1,90. Os lançamentos avulsos ficam no histórico sem substituir preços das listas. Para corrigir, lance um novo valor para a mesma especificação.
5. Filtre por fornecedor, origem, período ou situação. Exporte o CSV e confira apenas os registros filtrados. Não inclua dados pessoais em campos comerciais.
6. Filtre a origem Variação. Abra Cotações, edite o custo de uma opção da amostra sem trocar os demais campos e confira o valor anterior no banco. Os orçamentos individuais já emitidos continuam com os preços originais.
7. Recarregue para conferir a persistência local. Não use o Preview de dados reais da 005 para testar a V2.4.

## Regras

A tela calcula uma visão do documento V2 da conta. Considera histórico presencial, portal, variações e lançamentos avulsos. Valores legados sem histórico entram como referências. Maiúsculas, acentos e espaços são normalizados. Marca, unidade, descrição da variação, tema e demais especificações distinguem os grupos. Confira especialmente campos ausentes. Não há conversão automática entre pacote e unidade.

Usa a informação mais recente de cada fornecedor por grupo, antes dos filtros. O ranking considera preços brutos unitários positivos, com data e validade explícita vigente em São Paulo, sem frete nem desconto. Conta lideranças apenas em grupos com pelo menos duas lojas, inclusive empates. Não converte o ranking em ordem de compra. Ofertas anteriores não voltam ao ranking por filtragem. A alteração do custo de uma variação passa a guardar o preço anterior dentro do cadastro. Não reconstrói edições anteriores à versão.

Nenhuma tabela, política, variável ou migração adicional. O log de custos é opcional no JSON e a sincronização futura usará as revisões existentes. O histórico aumenta o volume do documento e o tempo de cálculo em bases grandes. A exclusão de fornecedor continua removendo seus preços. Não há envio a novos serviços ou IA.

## Teste e retorno

Execute node preview.mjs e python tests/bank.py com Playwright e Chromium. Para os portais e regressões, consulte ESCOLHAS.md. Para interromper a homologação, feche o Preview. Se uma publicação for aprovada no futuro e precisar ser revertida, preserve o JSON e restaure o deployment e9c96c9 na Vercel. Não execute SQL nem restaure automaticamente uma revisão antiga sobre dados novos.
