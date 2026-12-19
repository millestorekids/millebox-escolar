# MilleBox Escolar 2.0

Para abrir o painel com autenticação real, execute `node preview.mjs` e sirva a pasta `dist` por HTTPS ou localhost. Para os testes com autenticação simulada, na raiz, use `python3 -m http.server 3000 --bind 127.0.0.1`. Use HTTPS ou localhost para UUID, câmera e cache offline. Para o teste, use Python com Playwright e Chromium em /usr/bin/chromium e execute `python tests/smoke.py` em outro terminal. O teste usa um perfil temporário e substitui fetch por uma implementação local.

## Auditoria da base e8927fe

O único arquivo da versão anterior era index.html, sem testes, CI ou configuração do banco no repositório. A revisão cobriu os seguintes fluxos.

- Interface e dados compartilhavam uma lista e um fornecedor selecionado. Não havia cadastro de clientes, pedidos ou histórico. O comparativo escolhia apenas o menor preço unitário e ignorava logística.
- A cotação salvava no localStorage por entrada válida. Texto parcial inválido podia deixar o preço anterior valendo. Não havia cursor persistido, modo individual, cache offline ou detecção de outra aba.
- O login usava senha e renovação de sessão em memória. O upsert por usuário substituía o documento inteiro. O sinal de pendência existia só em memória. Perda de resposta, duas abas e dispositivos diferentes podiam provocar divergência. Não foi possível auditar políticas remotas a partir do repositório.
- A IA recebia MIME e base64 e devolvia itens e notas. A conversão para linhas de texto descartava atributos extras. A restauração verificava parte da estrutura, mas substituía o estado sem reservar uma cópia. O CSV já escapava aspas e prefixos de fórmula.

## Operação e arquivos

- index.html, style.css e kit.svg fornecem a estrutura, navegação responsiva e ilustração. app.js reúne painel de navegação, cadastros, anexos e revisão. start.js controla eventos e ações. Comece por Escolas, Listas escolares e Fornecedores. A lista Bosque cria uma nova lista. Duplicar copia os materiais sem preços. Em Itens e IA, inclua linhas no formato `2; Lápis` ou escolha arquivo ou câmera. Revise antes de confirmar. O arquivo original pode ser anexado no cadastro da lista.
- api.js conserva autenticação e renovação e recebe a configuração pública isolada pelo build. Nunca adicione chaves privadas ao front-end. account.js valida a sessão no Supabase antes de abrir o painel. Por padrão a sessão fica na aba. Manter conectado permite reabrir no mesmo navegador. A senha fica a cargo do gerenciador do navegador. Use um aparelho privado, pois os dados locais permanecem após sair. A foto fica neste navegador. Nome e senha são alterações reais na conta, inclusive em Preview. Abra o painel com internet antes de trabalhar offline e mantenha a aba aberta. O contrato quick-endpoint continua recebendo mime e data. O cliente aceita items com name e qty, notes no resultado e campos opcionais unit, brand, model, color, size, specs, category, notes, uncertain e illegible. A extração depende do que o Gemini devolver. Nenhuma alteração na função ou modelo.
- quote.js guarda posição e modo por lista e fornecedor, inclusive digitação incompleta. Preços são unitários. Vazio significa pendente, null significa indisponível. O histórico registra mudanças confirmadas na saída do campo ou avanço. Pular mantém os valores. Abra Cotações para retomar. Os filtros são reaplicados ao mudar de modo ou avançar.
- sales.js agrupa compras por fornecedor. O cálculo testa o menor preço por item em cada subconjunto de até oito fornecedores ativos. Com mais lojas, compara a divisão geral e cada loja isolada. A heurística pode perder combinações que exigem redistribuição para atingir mínimos. O mínimo e o limite de desconto consideram o subtotal antes do desconto. Frete e deslocamento são somados uma vez por loja utilizada. Informe zero para despesas que não se aplicam. Ajuste vencedores no mapa.
- Financeiro calcula em centavos. Venda = produtos líquidos + logística + custos extras + percentual sobre produtos líquidos + serviço fixo − desconto ao cliente. Lucro bruto desconta produtos, estimado desconta o custo total. Orçamentos congelam os valores e os materiais por aluno. O painel soma pedidos confirmados até entregues e considera realizados apenas os entregues, usando custo real informado. Envio, pagamento, compra e entrega são acompanhados por status manual, sem disparos de mensagens, cobrança ou rastreamento externo. Datas em America/Sao_Paulo.

## Persistência e homologação

data.js lê a chave antiga millebox-v2 apenas na primeira abertura e usa millebox:2.0 para documento, revisão e fila compactada na última alteração. Mantém preços e itens repetidos. Configurações permite exportar JSON, CSV da lista atual e recuperar JSON v1 ou v2. Restaurar cria uma cópia local anterior. Anexos originais usam IndexedDB e ficam fora do JSON e da nuvem. Logotipos são referências por URL. Use perfil privado dedicado por conta, sem navegação anônima. Sair mantém o rascunho acessível no dispositivo. Não há criptografia local. Limpar o navegador, atingir a cota ou perder o aparelho pode causar perda de dados. Mantenha backups externos. Use uma aba por vez. O alerta de divergência entre abas exige exportar antes de recarregar.

sw.js armazena apenas arquivos estáticos após a primeira carga online. Incremente cacheName ao alterar esses arquivos e feche as abas anteriores para ativar a atualização. A IA, autenticação e sincronização requerem rede.

Em projeto isolado de homologação, revisar e aplicar migrations/001_millebox_versions.sql por operador autorizado e configurar o build de Preview conforme HOMOLOGACAO.md. Verificar isolamento com dois usuários, recusa de acesso anônimo e de UPDATE/DELETE, colisão de revisão e retomada após queda. Nenhum SQL foi executado nesta entrega. Para voltar à v1, servir o código anterior mantendo a tabela nova intacta. Alterações v2 não são convertidas de volta à v1.

O login vincula os dados locais ao identificador da conta após confirmação. A versão antiga na nuvem só é lida por ação explícita. A tabela nova mantém snapshots imutáveis por usuário e revisão. A chave única bloqueia gravações concorrentes da mesma revisão. O token identifica tentativas repetidas. A sincronização exige confirmação do servidor e tenta novamente após erro ou reconexão durante a sessão. Em conflito, baixe as versões e escolha uma em Configurações. Não há mesclagem automática. O versionamento é do documento inteiro. Antes de escalar, dimensione armazenamento e retenção de snapshots e valide privacidade e políticas de acesso em homologação.

## Fotos, variações e escolhas individuais • homologação após V2.3.1

Consulte [configuração, testes, regras comerciais e rollback](docs/ESCOLHAS.md). A migração incremental 005 não é executada pelo build. O Preview padrão oferece cadastro e simulação no próprio aparelho. As confirmações, os novos envios do fornecedor e o Storage exigem configuração integrada. A V2.4 permanece em branch separada.

## V2.4 em homologação

[Banco de preços, cálculo de indicadores, roteiro e rollback](docs/BANCO-24.md). O módulo usa o histórico da conta e os custos das variações aprovadas. Não requer nova migração.

## V2.5 em homologação — Orçamentos inteligentes

Em **Orçamentos → Simular margem**, selecione uma lista com cotação completa e cliente cadastrado. O custo segue o cenário ativo do mapa e inclui as despesas configuradas. A venda de partida já incorpora o Financeiro. A meta inicial de 25% é editável e incide sobre a receita final. O percentual do Financeiro continua incidindo sobre os produtos.

O mínimo é o custo dividido por (1 − meta), arredondado para cima em centavos. O desconto adicional sai do preço proposto. O botão de aplicar ajusta a proposta para preservar o mínimo depois do desconto. Abaixo dele o sistema bloqueia o novo rascunho. A proteção vale apenas para este fluxo. O resultado considera apenas custos informados.

**Teste em Preview** com uma sessão limpa e o arquivo sintético [smart.json](tests/smart.json) em Configurações → Restaurar JSON. A restauração substitui os dados locais. Nunca use a amostra na operação. Confira custo de R$ 58,01 e venda de R$ 72,61. Com meta de 25% e desconto de R$ 2,00, aplique o mínimo. A proposta deve passar a R$ 79,35 e o total a R$ 77,35. Aumente o desconto em um centavo para testar o bloqueio. Volte a R$ 2,00, informe aluno e salve. Confira o resumo e o acompanhamento manual. Revise descrições antes de copiar. Nenhum envio é automático. O Portal dos Pais mantém seus preços próprios.

O Preview padrão usa dados comerciais locais. Login e Gemini usam os serviços existentes. Execute `node preview.mjs` e `python tests/smart.py` com Chromium e Playwright para validar localmente sem chamadas externas.

**Compatibilidade e reversão**. Sem SQL, novas permissões ou variáveis. O rascunho mantém os campos da V2.4 e acrescenta metadados opcionais em deals[].smart, em centavos e pontos-base. Para reverter, restaure o deployment da V2.4 (e9eeddd8) na Vercel e recarregue. Os valores de venda e custo continuam disponíveis. A interface antiga não exibe a simulação.

## V2.6 em homologação — Compras consolidadas

Em Pedidos → Compras consolidadas, marque os pedidos confirmados. A seleção é temporária. O painel soma os materiais registrados no orçamento, separa fornecedores por identificador e mantém preços unitários e variações identificadas em linhas distintas. Convites diferentes podem aparecer separados mesmo quando o fornecedor é o mesmo. Revise materiais homônimos, unidades e descrições livres antes de compartilhar. Os totais brutos não incluem descontos globais, deslocamentos ou fretes. Confira as condições comerciais atuais antes da compra.

O CSV de cada fornecedor traz apenas loja, descrição, quantidade e preços. A exportação não reserva estoque, envia mensagens nem altera status. Depois de efetuar a compra, atualize manualmente os pedidos para Em compra. Combine quem será responsável para evitar compras duplicadas. Se algum item estiver sem fornecedor ou custo unitário válido, revise o pedido antes de exportar.

Para testar, use uma sessão limpa no Preview e restaure [a amostra de compras](tests/compras.json) em Configurações. Não restaure a amostra na operação. Há dois pedidos confirmados, um em compra e um cancelado. Ao selecionar os dois confirmados confira R$ 30,00 no total, R$ 20,00 na Loja de teste e R$ 10,00 na Outra loja. Execute localmente com `node preview.mjs` e `python tests/purchases.py` usando Chromium e Playwright.

Sem migração SQL ou variáveis novas. Para reverter, restaure o deployment da V2.5 (4aba2e2b) na Vercel e recarregue a aplicação.

## V2.7 em homologação — Financeiro e pagamentos

Em **Pedidos → Pagamentos**, registre o que efetivamente recebeu, com valor, data, meio e vencimento opcional do saldo. Use Conferir saldo para iniciar o controle sem recebimento ou alterar o vencimento. Lance também os pagamentos anteriores. Um estorno é um lançamento negativo de correção ou devolução, preservando o histórico. Não informe números de cartão ou credenciais. O aplicativo não cobra, não transfere, não devolve dinheiro e não confirma o pedido automaticamente.

Em **Financeiro → Recebimentos**, o líquido inclui lançamentos menos estornos, inclusive créditos em pedidos cancelados. A receber considera apenas pedidos conferidos entre Aguardando pagamento e Entregue. Vencido é parte desse saldo com vencimento anterior ao dia corrente em São Paulo. Pedidos antigos começam a conferir. Um cancelamento retira a dívida do saldo, mas mantém o valor recebido como crédito a revisar. Os indicadores de venda e custos continuam com suas regras anteriores.

Teste com [compras.json](tests/compras.json) somente em sessão limpa de Preview. A restauração substitui os dados locais. Para o Aluno 1 (R$ 20,00), registre R$ 8,01 via Pix com vencimento ontem. Confira R$ 11,99 vencidos. Registre R$ 11,99 em dinheiro, verifique a quitação e estorne R$ 2,00. O líquido fica em R$ 18,00 e o saldo em R$ 2,00. Confira que o pedido continua confirmado. Teste automatizado com `node preview.mjs` e `python tests/payments.py` (Chromium e Playwright).

Sem migração ou variáveis novas. O campo opcional deals[].ledger acompanha o backup e a sincronização existentes. Usa centavos inteiros e datas de calendário. O Preview padrão mantém os lançamentos locais. O histórico não substitui extratos bancários ou registros fiscais. Para reverter, exporte antes o JSON e restaure o deployment V2.6 (724864e4) na Vercel. A versão anterior não apresenta os lançamentos. Não restaure um backup antigo sobre dados atuais.

## V2.8 em homologação — Logística e entrega

Em **Pedidos → Agenda de entregas e retiradas**, confira pedidos confirmados, em compra e aguardando entrega. A agenda ordena por data e horário, com os pedidos sem agendamento no fim. Atraso considera o dia em São Paulo, sem alertas por hora. Abra Logística no pedido para combinar entrega, retirada ou entrega na escola. Registre apenas o local necessário. O endereço é interno e fica no backup JSON. Proteja o arquivo.

Marque cada linha depois de conferir a quantidade completa. Salve com Manter status para continuar depois. Para pedidos com agendamento, confira todo o kit antes de avançar para Aguardando entrega ou Entregue. Para concluir, confirme o custo real total. A conclusão atualiza o status e o resultado da venda sem registrar recebimento. O fluxo manual anterior continua disponível para pedidos sem agendamento. Não há envio automático, rastreamento de transportadora ou comprovação por assinatura.

**Teste no Preview** em sessão limpa. Restaure [compras.json](tests/compras.json) somente no Preview, pois a restauração substitui os dados locais. No Aluno 1 registre R$ 5,00 em Pagamentos. Em Logística selecione Retirada para ontem às 14h30 em Loja teste, marque só a primeira linha e salve mantendo o status. Confira o atraso e o bloqueio de conclusão. Reagende para hoje, marque a segunda linha e salve como Aguardando entrega. Conclua como Entregue com custo de R$ 16,50. Confira a saída da agenda, a conclusão e o saldo de R$ 15,00. Para testar localmente use `node preview.mjs` e `python tests/logistics.py` com Chromium e Playwright.

Sem SQL ou variáveis novas. O campo opcional deals[].dispatch segue o backup e a sincronização do pedido. O Preview usa armazenamento comercial local. Para reverter, exporte o backup e restaure o deployment da V2.7 (8f3dd149) na Vercel. A interface anterior não mostra a agenda. Não substitua os dados atuais por cópias antigas.

## V3.0 em homologação — WhatsApp inteligente

No Dashboard, abra **WhatsApp inteligente → Sugestões por orçamento e pedido**. Também há atalhos em Orçamentos, Pedidos, Clientes e Fornecedores. As sugestões usam regras locais. Selecione o assunto antes de editar o texto. A troca de assunto substitui a edição. Revise o contato e a autorização para falar com o destinatário. Use Copiar texto ou confirme a revisão e escolha Abrir WhatsApp. A abertura compartilha número e texto com o WhatsApp via wa.me e pode deixá-los no histórico do navegador. Use dispositivo privado. O envio é manual no aplicativo. Nenhum status muda automaticamente.

O assistente prioriza agendamento ou reagendamento, seguido de saldo conferido, recebimento ou andamento. Pedidos cancelados não entram na fila. Não há cobrança sugerida para saldo quitado ou ainda a conferir. O telefone brasileiro com DDD é editável para aquela conversa. A validação verifica formato, não titularidade ou existência da conta. O texto inicial omite aluno, endereço, custo, margem e links privados. Continue usando os fluxos específicos dos portais para compartilhar links. Sem disparos, leitura de conversas, confirmação de entrega ou uso de Gemini nas mensagens.

No Preview em sessão limpa, restaure [compras.json](tests/compras.json) somente para testes. A restauração substitui dados locais. No Aluno 1, registre R$ 5,00 com vencimento ontem. Confira a sugestão de R$ 15,00. Agende uma retirada em Logística e confira os assuntos. Use o próprio número e revise o texto antes de abrir. Não é preciso enviar. Teste também a quitação e o cancelamento. Para testes locais com abertura interceptada, execute `node preview.mjs` e `python tests/messages.py` com Playwright e Chromium.

Sem SQL, dependências novas, credenciais, alterações no backup ou variáveis de ambiente. O Preview usa dados comerciais locais. Para reverter, restaure o deployment da V2.8 (31180d35) na Vercel e recarregue a aplicação.

## Hotfix de sincronização • em homologação

Consulte o [diagnóstico, recuperação dos 41%, testes e rollback](docs/HOTFIX-SYNC.md). Antes de qualquer restauração, baixe os JSONs de cada dispositivo. Use o [comparador offline](docs/conferir-cotacao.html) e a [auditoria SQL somente leitura](docs/auditoria-sync.sql). A migração 006 é opcional para contas distintas. Não é necessária para o mesmo login.

## Orçamento parcial

Em Orçamentos ou Financeiro, abra **Orçamento parcial**. Itens sem oferta válida ficam fora do total. Em **Revisar itens com preço**, retire outros itens ou indique que o responsável fornecerá o material. Confira mínimos, custos fixos e descontos antes de confirmar. A lista permanece intacta. Somente as linhas incluídas entram em compras e separação. O resumo da família e a mensagem sugerida indicam as exclusões. Para solicitações do Portal dos Pais, use o botão parcial na própria solicitação para vincular o link tradicional. O editor de escolhas personalizadas continua independente.

Execute `node preview.mjs` e `python tests/partial.py` com Chromium e Playwright. Para testar uma cópia privada no Preview sem sincronização, use Configurações em uma sessão limpa. Não restaure em produção. Nenhuma migração. Para reverter, retorne ao deployment anterior e preserve os registros. O cliente antigo ignora o campo opcional omitted, portanto suspenda o reenvio de parciais durante o rollback.

## V3.1 • Portal das Escolas em homologação

Em Escolas, cadastre uma escola ativa, abra Portal das Escolas e gere um convite por lista. O link fica visível uma vez. A escola informa ano, série, turma e até 500 materiais, um por linha (exemplo `3 lápis pretos`). Revise antes de confirmar. Reabra o painel da escola, confira as quantidades e importe como nova lista. Cote pelo fluxo habitual. A origem é vinculada à escola. O conteúdo é declarado pelo portador do convite, sem verificação de identidade.

**Preview local** usa armazenamento do navegador, sem banco para os convites. Abra a segunda aba pelo botão Abrir convite no mesmo perfil. Use somente dados fictícios, sem nomes de alunos. Convites locais não funcionam em outros dispositivos. Limpe apenas os dados do domínio de Preview após o teste. Não use o domínio oficial para esse procedimento.

**Etapa integrada pendente**. Validar a existência de millebox_portal.managers e a ausência de school_invitations e das funções mb_school_admin e mb_school_submit. Após aprovação, aplicar 007_schools.sql uma única vez no projeto autorizado. Habilitar MB_SCHOOL_RELEASE=schools-007 somente no deployment integrado. Acesso administrativo por auth.uid() de gestor, RLS sem acesso direto, convite aleatório de uso único por 7 dias com SHA-256 no banco. O formulário público envia somente campos estruturados. Revisar retenção, limites de tráfego e teste entre aparelhos antes da liberação. Para rollback, revogar convites ainda abertos no painel antes de desativar a variável e retornar ao deployment anterior. A variável sozinha não desativa RPCs do Supabase. Preservar tabelas e listas.

Testes locais com Chromium e Playwright após `node preview.mjs` e `python tests/schools.py`. Para o banco isolado, executar `node tests/schools.mjs` com @electric-sql/pglite disponível.

### Homologação integrada 007
No Preview Vercel de feature/v31-escolas sem MB_TEST_URL, apenas os convites usam o projeto real além do login e da IA. O identificador da escola recebe prefixo pilot31_. O cadastro e a lista importada ficam locais. A regra de duas abas acima vale somente para build local. Não compartilhe links com escolas reais nesta etapa. Execute migrations/check_schools.sql antes e depois da 007. Execute a 007 apenas se AUSENTE e com gestor autorizado. Use o mesmo perfil no painel durante o teste. Para testar a interface em dois contextos com transporte HTTP simulado e funções SQL em PGlite (@electric-sql/pglite 0.6.3 disponível para Node), execute VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v31-escolas node preview.mjs e python tests/schools.py.

### Variação principal por material e fornecedor
Em Cotações → Fotos e variações, use **Definir como principal**. O destaque mostra o custo unitário e o custo da quantidade pedida. A principal vale apenas dentro da loja. Escolhas antigas são vinculadas ao fornecedor da oferta. Troque a opção a qualquer momento ou volte ao menor preço. Revise uma principal indisponível antes de fazer um orçamento completo. O parcial permite excluir o material. As famílias ainda podem escolher outras opções disponíveis. Orçamentos gravados e links existentes preservam os valores originais.

Homologação sem dados reais em perfil limpo do Preview. Restaure somente ali tests/cadernos.json, depois escolha Caderno capa dura e confira R$ 46,50 de custo e R$ 60,45 de venda. Execute node preview.mjs e python tests/primary.py. Sem migração SQL. Para voltar à interface anterior, retorne ao deployment anterior, preservando os dados.

## V3.2 • Loja virtual em Preview
Use dados fictícios em perfil separado. Em Configurações, restaure tests/smart.json em uma sessão vazia do Preview da loja. Em Orçamentos, selecione a lista, abra Loja virtual e Preparar kit. Confira escola, série, turma, ano, WhatsApp comercial, materiais e preços. Fotos exigem seleção explícita. A principal disponível é a opção inicial, seguida das alternativas. Sem principal válida, revise itens ausentes antes de publicar. Republicar substitui a oferta, sem mudar pedidos anteriores.

Reabra Loja virtual e use Abrir loja em outra aba do mesmo navegador. Monte um kit por solicitação, escolha retirada ou entrega, revise e envie. A ação de WhatsApp é opcional e abre uma conversa para revisão. Não dispare mensagens de teste a terceiros. Reabra o painel, confira estoque e custos, depois crie o pedido aguardando pagamento. Custos internos são os materiais brutos. Fretes, mínimos e descontos da loja precisam de conferência manual. A equipe combina o endereço depois.

A homologação é local e usa armazenamento do navegador. Não compartilhe o link de testes nem use dados reais. Execute node preview.mjs e python tests/shop.py com Playwright e Chromium. Teste migrations/008_shop.sql apenas em banco descartável via node tests/shop.mjs com PGlite. Sem ativação em produção. Antes da etapa integrada, revisar limites de tráfego, retenção LGPD, idempotência entre operadores e fotos. Para rollback pause as ofertas antes de desligar MB_SHOP_RELEASE e restaure o deployment anterior, preservando pedidos. Desativar a interface não remove as RPCs.
**Produto original.** Em Fotos e variações, cada cotação original válida e positiva também pode ser definida como principal. A escolha referencia a oferta do fornecedor sem duplicá-la. O preço atualizado vale para novos orçamentos. Se a oferta selecionada ficar inválida, revise a escolha. A descrição e a marca podem aparecer para a família, as observações ficam no painel interno. Com variações cadastradas, Voltar ao menor preço recupera a comparação automática das variações. Não há migração SQL.

### V3.2 • Consultar uma lista real sem restauração
No Preview da branch feature/v32-loja, sem MB_TEST_URL, autentique-se com a conta que gravou a cotação em produção. Em Orçamentos → Loja virtual → Usar lista da nuvem, confira a revisão e a hora de São Paulo. Selecione a lista e prepare o kit. A leitura autenticada usa RLS, filtra pelo próprio usuário e projeta listas, escolas e fornecedores da revisão mais recente. O app não substitui a base local. Somente fotos marcadas para o kit são consultadas no bucket privado. A oferta original principal entra antes das variações e recebe o acréscimo da lista.

Use uma janela privada e dados fictícios de contato. Não compartilhe a URL local. Ao exibir o kit, o navegador armazena materiais, fotos selecionadas, preços, custos e identificação dos fornecedores para o teste administrativo. A vitrine omite os custos e fornecedores. Reabrir a consulta atualiza a leitura. Recrie o kit se a cotação mudar. A loja e os pedidos ficam nesse perfil. Feche todas as janelas privadas ao concluir. Sem aplicação da 008 ou ativação da sincronização. Para retirar a leitura, volte ao Preview anterior. Teste com VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v32-loja node preview.mjs e python tests/shop_read.py (Supabase interceptado em Chromium).
### Mapa e Financeiro por fornecedor
Cada coluna compara todos os materiais da loja e soma preço × quantidade. Sem principal manual, vale a variação válida mais barata da loja ou, na ausência de variações válidas, sua oferta original válida. Confira os itens sem oferta antes de comparar totais parciais.

O Mix começa pelo menor preço válido por linha antes de descontos e logística. A escolha manual de fornecedor na coluna Mix só altera essa composição. Em Compras por fornecedor, confira cada lista e o Mix com origem por item. Descontos, frete e pedido mínimo são calculados por loja dentro de cada cenário. O menor preço por linha pode não gerar o menor custo final.

Em **Usar no orçamento e no Financeiro**, selecione uma loja ou o Mix. Trocar de cenário preserva o Mix. Orçamentos já gravados mantêm os valores. Em um orçamento de loja única, as opções da família ficam restritas à loja.

No Preview de fix/mapa-fornecedores, abra Mapa comparativo → Conferir mapa da nuvem. A consulta autenticada GET lê listas e fornecedores da última revisão da conta. As simulações são descartadas ao fechar. Para testar, execute `VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=fix/mapa-fornecedores node preview.mjs`, depois `python tests/map.py` e `python tests/mix.py` com dados simulados. Sem migração SQL. Para reverter, restaure o deployment anterior. Essa versão anterior não interpreta as novas escolhas por loja. Confira a composição antes de gerar novos orçamentos após rollback.

### V3.2 com o mapa por fornecedor
Na homologação, abra Orçamentos → Loja virtual → Usar lista da nuvem. No Mix, cada material inicia na oferta do fornecedor escolhido ou na menor oferta válida da linha em modo automático. Para loja única, as opções são restritas à loja selecionada. Confira produtos sem oferta e preços de venda antes de exibir o kit. O teste da vitrine e a conversão em pedido usam o mesmo perfil privado. Não execute a migração 008 nesta etapa.

Para validar os dois cenários com a nuvem simulada, execute também `SHOP_SCENARIO=single python tests/shop_read.py` e `SHOP_SCENARIO=mix python tests/shop_read.py` no build de Preview da loja.
### Orçamento por aluno e mínimo do distribuidor

O mínimo é informativo nos novos orçamentos e links. Em Pedidos → Compras consolidadas, selecione pedidos confirmados para conferir o subtotal bruto por fornecedor e quanto falta para o mínimo cadastrado. Essa consulta não soma automaticamente todos os pedidos da base. Links anteriores mantêm as condições originais.

Em Orçamentos, informe o aluno e selecione o responsável se desejar. Confira o registro salvo e baixe o resumo em TXT se necessário. O nome do aluno aparece no painel e no nome do arquivo. Guarde o arquivo em dispositivo privado. Para enviar, use **Link de aprovação** no registro e revise as descrições. A proposta fixa contém os itens incluídos, as exclusões e o total salvo. Não inclui fotos nem troca de opções. Para variações e fotos, use Personalizar para família. Copie o link na emissão. Quem tiver o link pode responder uma vez. Para substituir um link ativo, revogue-o em Escolhas das famílias.

Após o retorno, revise a disponibilidade em Escolhas das famílias e confirme o pedido. O orçamento vinculado passa a Aguardando pagamento. Lance o recebimento manualmente em Pedidos. Não há cobrança automática.

No Preview da branch fix/orcamento-aluno, use Orçamentos → Testar 25 de 27 itens. A simulação é local e não envia links. Execute `VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=fix/orcamento-aluno node preview.mjs` e `python tests/budget_demo.py`. O teste integrado tests/choices.py usa Chromium, servidor HTTP local e PGlite com a migração 005 existente. Sem nova migração. Para rollback, suspenda a emissão, confira retornos pendentes, revogue os links ativos dessa versão e retorne ao deployment anterior. Confira pedidos já convertidos antes de importar qualquer retorno na versão antiga.

### V3.1.1 • Orçamento interativo

Na branch feature/v311-interativo, abra Orçamentos → Simular orçamento da nuvem. A consulta autenticada lê os registros de orçamentos e pedidos da última revisão pelo identificador da conta, sob RLS. Selecione o aluno e confira a data e o valor. A simulação fica em memória. Simular aprovação mostra a conferência da equipe sem gravar pedido, emitir link ou responder a um link real. Não compartilhe o Preview com famílias.

Na emissão de um novo link, a opção de alterar quantidades é configurável. Propostas salvas usam os produtos e preços da emissão. Para oferecer alternativas com fotos, use Personalizar para família. Na proposta interativa é possível distribuir unidades entre opções, aumentar, retirar ou restaurar um item e restaurar a lista original. Limite por material de 999 unidades ou a quantidade original se maior. Quantidades inteiras, pelo menos um item e total positivo. Fretes dos fornecedores usados, descontos por faixa e margem são recalculados. Custos fixos e ajustes comerciais em reais permanecem. Confira o lucro na revisão, sobretudo para descontos fixos e orçamentos inteligentes.

Em Escolhas das famílias, confira o comparativo, as observações, o custo e a disponibilidade. Ao confirmar, somente as linhas aprovadas entram no pedido aguardando pagamento manual. A proposta enviada fica no histórico. Para compras consolidadas confirme o pedido após a conferência do pagamento.

**Ativação posterior à homologação**. A 008 pertence à Loja Virtual. Aplique migrations/009_interactive.sql sobre a 005, sem precisar da 008. Antes da publicação, configure MB_FLEX_RELEASE=flex-009. Sem a variável, novos links mantêm o modo anterior. Links antigos continuam com quantidades originais. Nenhuma mudança em RLS ou novas tabelas. Para interromper novas emissões flexíveis, remova a variável e faça redeploy. Mantenha o código de leitura e a 009 até revisar os retornos e revogar ou expirar links interativos. Só então volte ao deployment anterior. Preserve pedidos e snapshots.

**Testes**. Execute `VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v311-interativo node preview.mjs` e `python tests/flex.py`. Para integração use tests/choices.py com Chromium, PGlite e servidor HTTP local da raiz do projeto, com MB_ORIGIN apontando para esse servidor. Os testes usam dados fictícios.

### V3.1.1 • Homologação integrada no celular

Use **somente** `migrations/009_homologacao.sql` no SQL Editor do projeto com as migrações até a 005. Confira INSTALADA e pelo menos um gestor. Esta instalação é independente da 009 definitiva. As funções usam o controle de gestores e os limites com prefixo pilot009. A tabela privada pilot009_orders usa RLS. O Preview não habilita a sincronização geral nem altera as funções de produção.

Em Orçamentos, use Gerar link de teste e escolha um orçamento de teste. O link expira em 24 horas. O teste guarda linhas, condições, custos e respostas na tabela do piloto. O aplicativo remove nome, cliente, identificadores da lista e do orçamento. Confira se os materiais não contêm dados pessoais. No celular use somente observações fictícias. Confira a aprovação em Retornos de teste. A opção Excluir teste apaga a cópia e invalida o link. A expiração por si só não apaga o registro. Nenhum pedido ou pagamento real é gerado.

Para validar, execute o build do Preview e tests/flex.py com Playwright, Chromium e PGlite disponível para Node. Para desativar, exclua as cópias no Preview, volte ao deployment anterior e retire as permissões de execução das funções públicas mb_pilot009(text,text,jsonb) para anon e mb_pilot009_admin(text,jsonb) para authenticated. Não altere as funções mb_choices.

### Loja Virtual após a V3.1.1

No Preview da loja, use Orçamentos → Loja virtual → Usar lista da nuvem. A leitura utiliza a conta autenticada. Abra a vitrine em outra aba do mesmo perfil privado e preencha contatos fictícios. A solicitação e o pedido da loja ficam nesse perfil durante a simulação. A aprovação do orçamento interativo permanece no fluxo de Escolhas das famílias. A migração 008 não é necessária para este Preview.

### V3.3 — Inteligência comercial

Acesse Inteligência comercial no painel ou em Mais no celular. O Preview exclusivo da branch feature/v33-bi consulta a última revisão do usuário autenticado com filtro de proprietário, RLS e GET sem cache. A revisão e o horário aparecem no topo. A consulta lê listas, escolas, fornecedores, histórico e negócios em memória. Não grava no Supabase nem restaura a base no navegador. Atualizar faz nova consulta e limpa os filtros. Use um aparelho privado e proteja o CSV baixado. A exportação contém indicadores, filtros e tabelas, sem contatos de famílias.

Para conferir, selecione todas as datas e compare Faturamento e Lucro estimado com o Financeiro da mesma revisão. Vendas usam estágios Confirmado até Entregue. Os filtros usam a data de criação em São Paulo e o status atual. O lucro realizado considera apenas entregas com custo real. A contribuição é uma estimativa que trata o custo previsto como variável e deduz taxas percentuais adicionais. Evite contar taxas em duplicidade. A conversão exclui cancelamentos e a Loja Virtual. Mede a proporção de registros que chegaram pelo menos a Aguardando pagamento, sem reconstruir um histórico de etapas. Pedidos importados sem proposta anterior podem elevar a taxa.

A classificação por composição usa fornecedores efetivamente presentes nas linhas. Pedidos de uma loja entram nessa loja, mesmo quando originados no Mix. Pedidos com várias lojas entram no Mix. O ranking de fornecedores soma apenas os custos brutos de suas linhas. A seção Fornecedor ou Mix usa as cotações válidas de hoje e considera escola e série. As demais vendas seguem os filtros do período. O histórico de preços compara registros datados do Banco de preços por produto e fornecedor. Capital a cobrir é o custo previsto de compras confirmadas menos os recebimentos registrados nesses pedidos, com piso zero. A demanda potencial pondera o custo das propostas abertas pela conversão observada. Não considera saldo bancário, prazos ou sazonalidade.

A análise opcional do Gemini usa a função Vercel api/bi.js. Configure GEMINI_API_KEY como segredo exclusivo do servidor e MB_BI_USER_IDS com os UUIDs de usuários autorizados separados por vírgula no ambiente Preview da branch. MB_BI_MODEL é opcional. Faça redeploy após configurar. O servidor verifica a sessão no Supabase e a lista de acesso. Só aceita os doze totais inteiros definidos em api/bi.js. A consulta ao modelo só ocorre ao clicar, pode ter custo e possui intervalo de 15 segundos por usuário por instância. As recomendações locais independem das credenciais. Não reutilize a chave pública do Supabase como chave Gemini.

Validação com Node e Chromium
```sh
VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v33-bi node preview.mjs
node tests/bi.mjs
python tests/bi.py
```
Sem migração para BI. Rollback pelo deployment anterior. A branch usa como base a V3.2 do PR 22. Verifique a integração desse PR e o deployment efetivo da loja antes de promover a V3.3.

### V3.4 — Agente de compras

Entre em **Agente de compras** pelo painel ou pelo menu Mais no celular. No Preview da branch feature/v34-agente, a consulta autenticada usa GET, filtro pelo usuário e RLS para carregar listas, fornecedores e negócios da revisão mais recente da conta. Confira o horário e a revisão no topo. Atualizar relê a nuvem e reinicia os filtros. A revisão consultada fica em memória. Nenhuma simulação salva o Mix, cria pedidos ou envia mensagens. Em produção, a tela utiliza o estado do aplicativo, inclusive alterações locais pendentes.

**Simular lista** mantém as quantidades e principais de cada fornecedor. Só considera ofertas elegíveis de preço positivo, de lojas ativas e com entrega ou retirada. O agente prioriza a cobertura. Escolha menor custo ou menos fornecedores como segundo critério. Ele compara lojas individuais, o Mix, o menor preço por material e combinações geradas por busca em feixe. Cada estado acumula o subtotal por loja para recalcular descontos por faixa, frete e deslocamento. A busca mantém de 8 a 96 estados por etapa. Com poda, pode haver combinação melhor. Não divide uma linha entre lojas. Condições distintas do portal são consideradas separadamente. O limite financeiro serve de alerta. Pedidos mínimos são informativos. Compare custos de compra com a mesma cobertura. A simulação não inclui taxas internas, margem ou custos de entrega ao cliente.

Para homologar, escolha uma lista cotada em mais de uma loja, alterne prioridades, preserve o Mix manual e simule a falta de uma loja. Confira as trocas, os itens descobertos e o CSV. Em **Consolidar pedidos confirmados**, a base são exatamente as linhas aprovadas de pedidos no status Confirmado. Aqui os custos são brutos. Reconfirme fretes e descontos por volume. Revise descrições antes de copiar mensagens ou compartilhar arquivos.

**Análise opcional do Gemini** usa a mesma função protegida do BI e requer GEMINI_API_KEY e MB_BI_USER_IDS no servidor para este Preview. Sem esses parâmetros o planejamento local funciona. Ao clicar, somente quantidades e valores agregados em centavos, contagens e códigos de prioridade e modo entram na análise. Não envie credenciais pelo chat. O texto da IA é consultivo e não altera o plano calculado.

**Validação e reversão**. Execute `VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v34-agente node preview.mjs`, `python tests/buyer.py` e `node tests/bi.mjs`. Chromium e Gemini usam respostas simuladas nos testes do agente. Sem migração SQL. Desative o Preview ou restaure o deployment anterior para reverter.

## V4.0 · piloto de empresas e equipe

Em produção, abra Configurações → Empresas e equipe → Abrir piloto em outra aba ou acesse `/empresas.html`. A entrada principal mantém a sincronização anterior. A página do piloto exige login próprio e sempre usa simulação local, inclusive quando houver variáveis de teste. O Preview da branch `feature/v40-saas` abre o piloto diretamente. Para retirar o piloto de produção, retorne ao deploy da V3.4 na Vercel. Entre com uma conta Supabase válida. O perfil e a senha continuam vinculados à conta real. Use dados fictícios e dispositivo privado. A simulação local não concede permissões reais, não lê o cadastro anterior e não compartilha registros entre navegadores. O rascunho pessoal é separado. O seletor fica no topo do painel e em Mais no celular.

1. Crie duas empresas. Abra a primeira e cadastre um fornecedor fictício.
2. Troque para a segunda, confira a lista vazia e volte à primeira. Confira também após recarregar.
3. Em Equipe e histórico, inclua um nome fictício, troque a permissão usando o mesmo nome e remova. Confira os eventos.
4. Limites do piloto de cinco empresas por proprietário, dez membros por empresa e trinta ações exibidas. Não inclui cobrança, onboarding público, portais externos multiempresa nem migração das bases existentes.

### Integração multiempresa · sincronização automática

Na operação principal, Configurações → Abrir empresas compartilhadas abre `/equipes.html` com login próprio. A rota `/empresas.html` permanece local. Nenhuma empresa herda registros existentes. Não há escrita automática nas tabelas legadas. O perfil de autenticação continua real e compartilhado com o restante do sistema.

1. No SQL Editor do projeto correto com 002 e gestor já configurados, execute uma única vez [010](migrations/010_saas.sql). O script é transacional e cria esquema privado, três tabelas com RLS e uma RPC. O resultado esperado é INSTALADA com a contagem atual de gestores. Se já existir mb_saas, interrompa e confira a versão antes de qualquer alteração. Nenhuma nova variável da Vercel é necessária.
2. Entre como gestor, crie duas empresas de teste, abra uma e cadastre um fornecedor fictício. Aguarde a confirmação da revisão no cabeçalho. O limite por publicação é de 4 MB. Fotos e arquivos permanecem locais. Use dispositivo privado.
3. A segunda conta Supabase deve abrir a mesma rota e informar seu UUID ao proprietário por canal privado. Confira a identidade. Em Equipe e histórico autorize primeiro Somente indicadores e confira que apenas o nome, contagens e revisão aparecem. Autorize Editor somente para pessoas de confiança que possam ler e alterar todos os registros da empresa.
4. Na segunda conta recarregue e abra a empresa. Salve uma alteração no fornecedor e confira a atualização automática no primeiro dispositivo. Uma revisão concorrente bloqueia a sobrescrita. Preserve as cópias e concilie os dados em caso de conflito.
5. Remova a permissão e confira com nova consulta na segunda conta. A revogação bloqueia novas leituras e publicações no servidor. Cópias e arquivos já obtidos continuam no dispositivo.

Valide com registros fictícios antes de iniciar o uso real. Os portais externos, automações, arquivos compartilhados, convites por e-mail e migração da base anterior ficam fora desta entrega. O histórico registra ações e não recupera versões de dados. Faça backup antes de alterações relevantes.

Rollback pela Vercel para o deploy anterior e, para suspender a API, execute `revoke execute on function public.mb_workspace(text,jsonb) from authenticated;`. Preserve o esquema e os registros. Para reativar, use `grant execute on function public.mb_workspace(text,jsonb) to authenticated;`.

Testes com Chromium, Playwright Python e @electric-sql/pglite para Node. O build abaixo usa apenas parâmetros locais e a autenticação dos testes é simulada.

```sh
VERCEL_ENV=production MB_V2_RELEASE=versions-001-approved node preview.mjs
python tests/first_login.py
python tests/saas.py
node tests/saas.mjs
python tests/empresas.py
```

### Orçamento parcial personalizado para a família

Em Orçamentos → Personalizar para família, o cenário atual (fornecedor ou Mix) define os itens com preço válido. Confira o total e expanda a relação de itens excluídos antes de emitir o link. O orçamento parcial indica a cobertura à família sem enviar os nomes dos materiais excluídos. Os custos fixos, a logística e os descontos continuam no cálculo. A lista permanece intacta. Uma cotação posterior exige um novo link para incluir os novos materiais. O pedido usa somente as escolhas aprovadas.

Sem migração adicional. Para testar em ambiente isolado, gere o build de Preview e rode `python tests/family_partial.py` com Playwright, Chromium e PGlite disponíveis. Para reverter, restaure o deploy anterior na Vercel. Links emitidos permanecem no formato das migrações 005 e 009.

### V4.0.1 · Orçamento coletivo por turma

Requer 005 e 009 definitiva, as mesmas variáveis do orçamento interativo e a [migração 011](migrations/011_class_quotes.sql). Execute uma vez no SQL Editor. Espere INSTALADA e a quantidade de gestores atual. O script cria uma tabela privada com RLS e duas funções. A emissão é exclusiva do gestor. A integração multiempresa não é pré-requisito.

Em Orçamentos, escolha a lista e o fornecedor ou Mix. Abra Link coletivo por turma, confira as exclusões, escola, turma e validade (1 a 30 dias). Copie o link na emissão, compartilhe no grupo correto e evite qualquer informação pessoal nas fotos e descrições. Quem tiver o link pode ver a oferta e enviar um pedido. A identidade é declarada, sem verificação por SMS. Confira o contato e a disponibilidade antes de confirmar. Não compartilhe links reais em logs, chamados ou capturas.

Cada abertura começa com o orçamento original. A família pode ajustar quantidades, trocar opções, retirar e reincluir materiais da oferta. Responsável, aluno e celular brasileiro com DDD são obrigatórios. E-mail e observações são opcionais. O servidor recalcula o valor e bloqueia nova aprovação para o mesmo WhatsApp e nome de aluno normalizado naquele link. Para correções após aprovação, contate a equipe. Outro número ou outro nome pode gerar outra solicitação. A validade ou revogação interrompe novos envios e preserva os já recebidos.

Em Escolhas das famílias, confira duas respostas independentes, revise os itens, avance até Confirmar pedido e confira o aluno e o contato em Clientes. O pagamento continua manual. A importação aproveita um cliente com os mesmos dados ou cria um novo. O link individual mantém a aprovação única. Cada resposta guarda uma cópia da proposta, por isso acompanhe o uso do banco e aplique a política de retenção da operação.

Para testar localmente, gere o build com `VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v401-turma node preview.mjs` e rode `python tests/family_partial.py` e `node tests/portal.mjs` com as dependências de teste. A simulação do Preview não transmite contatos. O teste integrado usa Chromium e PostgreSQL local com duas sessões isoladas.

Rollback pela Vercel para o deploy anterior. Antes de reverter, revogue os convites coletivos ativos no painel. Para suspender somente as novas funções no banco, preserve os dados e execute como administrador do banco.

```sql
revoke execute on function public.mb_class_issue(jsonb) from authenticated;
revoke execute on function public.mb_class_choices(text,text,jsonb) from anon, authenticated;
```

### Sincronização automática multiempresa

Em produção, /equipes.html usa a RPC 010 e dados compartilhados reais. Use empresas de teste. Alterações salvas em empresa ativa entram na fila local. O envio começa após 750 ms de pausa e a consulta de revisões ocorre a cada 10 segundos com a página visível, ao voltar ao app e ao reconectar. Para editar offline mantenha a sessão aberta. Fotos e rascunho pessoal continuam locais. Conflitos interrompem o envio. Compare as cópias antes de escolher a versão para toda a equipe. Não use duas abas para editar uma mesma empresa. O limite do conjunto continua 4 MB. Sem alteração de banco. Revisões manuais ainda não publicadas exigem escolha antes do envio. Para reverter, confira as pendências e restaure o deploy da V4.0.2 na Vercel. Teste com VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v40-autosync node preview.mjs e python tests/empresas.py.

### V4.0.2 · Fotos e revisão dos orçamentos

A branch feature/v402-orcamentos tem simulação local. No Preview, abra Orçamentos → Testar 25 de 27 itens. Use apenas registros fictícios e fotos de teste. A emissão, recuperação e atualização de links reais dependem da integração. Não importe dados pessoais no Preview.

- Cotações → Fotos e variações → Fotos. Use Trocar imagem ou Ocultar preço na foto. Arraste retângulos, confira e salve. É gerada uma nova imagem. O original não é apagado do armazenamento. Fotos antigas já vistas ou baixadas não podem ser recolhidas.
- Ao criar ou enviar, escolha se deseja fotos, e marque preço por item com margem, somente total ou preço original e taxa de serviço. A última modalidade compartilha o custo original com a família. A taxa corresponde à margem calculada sobre os produtos líquidos mais o ajuste fixo, com logística e descontos à parte. O modo total omite os unitários na API pública. Com quantidades editáveis, ainda é possível estimar preços variando a seleção.
- Novos orçamentos vinculados preservam o cenário, itens, quantidades e condições financeiras da emissão. O aparelho que editou a cotação precisa concluir sincronização e envio das fotos. Confira o link antes de compartilhar. Se todas as ofertas ficarem indisponíveis o link é pausado. Um preço manual abaixo do limite de margem exige revisão. Aprovações concluídas e pedidos existentes são preservados.
- Para propostas antigas selecione a lista e o cenário corretos, use Atualizar pela cotação e confira o novo total antes de vincular. Fotos antigas com ID correspondente podem ser substituídas sem refazer o vínculo. Não há associação automática por nome ambíguo. Uma página aberta antes da alteração deve ser reaberta para aprovação.
- Copiar link em Escolhas das famílias e no orçamento salvo. Para links antigos ainda ativos use Registrar link antigo com o endereço original. Só o proprietário autenticado com perfil gestor pode recuperar o link. A nova tabela privada com RLS guarda o token recuperável. Restrinja acesso a administradores do banco e backups. Não publique nem registre tokens em logs.
- Excluir orçamento remove o rascunho e encerra os links correspondentes. Excluir orçamento enviado encerra só o envio. A exclusão remota é lógica, mantendo histórico e aprovações da turma. Faça backup antes de apagar. Orçamentos com aprovação, pagamento ou entrega não podem ser excluídos por esse fluxo.

**Ativação integrada após aprovação**. Após backup, aplique uma vez a migração 012 sobre 005, 009 definitiva e 011. Ela move as funções públicas antigas para o esquema privado e mantém os nomes públicos com filtros de apresentação e controle de versão. Publique o frontend compatível com MB_QUOTE_RELEASE=quotes-012. Verifique links individuais e coletivos novos e anteriores. Não altere as variáveis dos demais portais.

**Rollback**. Retire MB_QUOTE_RELEASE e refaça o deploy mantendo o frontend compatível com as versões dos links e a migração 012. Suspenda a gestão com `revoke execute on function public.mb_quote_manage(text,jsonb) from authenticated;` se necessário. Não restaure as funções antigas diretamente sobre propostas novas, pois isso retiraria os filtros de preços e o controle de versão. Preserve a tabela privada e os registros de aprovação.

Testes com Chromium e PostgreSQL local, autenticação simulada e Playwright. Execute o build com `VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v402-orcamentos node preview.mjs`, depois `python tests/quote_controls.py`, `python tests/family_partial.py`, `python tests/partial.py`, `python tests/primary.py` e `python tests/mix.py`.

### V4.0 · Convites de equipe por e-mail

No Preview da branch `feature/v40-convites`, entre pela página inicial, crie uma empresa fictícia e abra **Equipe e histórico → Convidar por e-mail**. Escolha a permissão, crie e reabra a equipe. Use **Simular destinatário** para aceitar ou recusar. Os convites e as equipes do ensaio ficam no navegador por conta. Use dados fictícios. O login continua exigindo uma conta existente.

Após homologação e autorização, aplique uma única vez [013](migrations/013_team_invites.sql) após a 010. Defina `MB_INVITE_RELEASE=invites-013` em Production e refaça o deploy. Em `/equipes.html`, o proprietário cria o convite e usa **Abrir e-mail para envio** para revisar e enviar no aplicativo de correio. Pode reabrir a mensagem enquanto o convite estiver pendente. O destinatário entra na mesma página com a conta de e-mail confirmado e aceita ou recusa. Não há cadastro automático. O convite aparece mesmo sem envio do e-mail. O link é genérico e não concede acesso.

Até dez convites pendentes e dez membros por empresa. Validade de sete dias. O e-mail sai da tabela ao responder, revogar ou conceder acesso manualmente. Expirados ficam invisíveis e são removidos ao criar outro convite na empresa. Para limpeza periódica pelo administrador use `delete from mb_saas.invites where expires <= now();`. A auditoria registra a ação e os identificadores. O perfil de indicadores vê apenas os indicadores da empresa. O editor altera dados compartilhados.

Rollback: desative a variável, refaça o deploy e execute `revoke execute on function public.mb_invites(text,jsonb) from authenticated;`. Para reativar, conceda EXECUTE à mesma role. Acessos já aceitos continuam válidos e podem ser removidos em Equipe. O fluxo por UUID permanece disponível. Não execute novamente a 013.
