# Portal de fornecedores • 2.2

## Operação após a liberação

1. Entre com uma conta administrativa autorizada. Em Cotações escolha uma lista com materiais e o fornecedor. Toque em **Solicitar por link** e confira a prévia. Descrições e observações podem conter dados pessoais. Remova-os antes do envio.
2. Escolha uma validade entre 1 e 30 dias. Gere o link e copie ou compartilhe diretamente com a pessoa responsável. A administração precisa confirmar o envio no aplicativo de sua escolha. O link aparece uma vez. Se perder ou enviar ao destinatário errado, revogue e gere outro. Criar um novo convite não revoga os anteriores.
3. O fornecedor abre o link completo, incluindo o fragmento depois de #, sem criar conta. Em cada linha informa o preço de uma unidade em reais ou marca indisponível. Marca e observações são opcionais. O navegador salva o rascunho localmente e permite retomar pelo mesmo link antes do vencimento. A abertura e a confirmação exigem internet.
4. Ao enviar, o servidor aceita uma resposta definitiva. Repetir o mesmo envio é seguro. Para correção, solicite uma nova cotação. O fornecedor não tem acesso aos preços de outras lojas nem às cotações anteriores.
5. Na mesma lista e fornecedor, abra **Solicitar por link → Atualizar respostas → Conferir resposta**. A aplicação mediante confirmação só preenche linhas nunca trabalhadas. Preços, indisponibilidades e rascunhos locais continuam intactos. Se os materiais mudaram desde a emissão, a importação é bloqueada. Abra Comparar para conferir os totais.

## Limites e segurança

- Implementação inicial baseada no objetivo recebido. Links são credenciais de posse, sem verificação de identidade do destinatário. Não publique links em grupos. O navegador pode conservar o link no histórico. Use HTTPS. Não envie o fragmento a ferramentas de monitoramento.
- Cada segredo tem 256 bits aleatórios. A aplicação envia ao banco apenas seu SHA-256 durante a criação. No portal usa POST com o segredo no corpo. Não registrar corpos nessas rotas. Sem acesso direto às tabelas internas por anon ou authenticated. Funções com search_path vazio, autorização por conta e filtro por proprietário. As respostas usam centavos inteiros. A indisponibilidade usa null. A ordem original e linhas repetidas são preservadas.
- As respostas são mantidas separadas do documento de cotações. O JSON administrativo contém o que foi aplicado, sem incluir o registro integral de convites. Planejar retenção dos registros e controle de volume no gateway antes de abrir a usuários externos. O fluxo não dispara mensagens automáticas.
- O Preview da Vercel permanece sem escrita no banco. Não enviar o endereço protegido do Preview aos fornecedores. Não usar dados reais nos testes locais.

## Sequência de liberação

1. Concluir primeiro o PR da versão 2.0 e o procedimento de LIBERACAO.md. Confirmar cópia recuperável, migração 001, login, renovação, conflito, isolamento e sincronização reais. Não mesclar este PR na branch da 2.0 antes disso. Após o merge da 2.0, revisar a base deste PR contra main.
2. Antes de alterar o Supabase, confirmar novo backup recuperável e a janela aprovada. Revisar migrations/002_supplier_portal.sql. Executar uma vez no SQL Editor como administrador. Não expor o esquema millebox_portal na API. Não há criação de contas, alteração de rascunhos anteriores ou autorização automática de usuários.
3. Conferir o UUID da conta em Authentication → Users e conceder acesso no SQL Editor administrativo com o comando abaixo substituindo o marcador. Não informar senha nem chave privada.

~~~sql
insert into millebox_portal.managers(user_id)
values ('UUID-DA-CONTA-ADMINISTRATIVA'::uuid)
on conflict do nothing;
~~~

4. Testar o controle de acesso com as contas autorizadas. Conferir o endereço público e ausência de proteção da Vercel na página do fornecedor. Validar convite, resposta e importação com uma solicitação real autorizada. Antes do lançamento geral, confirmar se o serviço PostgREST aceita os RPCs e mantém as demais tabelas privadas. O teste local não verifica o gateway.
5. Habilitar MB_SUPPLIER_RELEASE com valor portal-002-approved no escopo Production somente durante a liberação autorizada, mantendo o controle de produção da v2.0. Confirmar o build e a página /fornecedor.html. A variável controla a interface. Para suspender acesso no servidor, revogar EXECUTE nas funções e revogar solicitações abertas antes do rollback. Não apagar as tabelas.

## Verificação local

Utilize Python com Playwright, Chromium e Node. Na raiz, rode node preview.mjs e sirva a raiz com python3 -m http.server 3000 --bind 127.0.0.1. Em outro terminal:

~~~sh
npm install --prefix /tmp/mb-portal-test --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
NODE_PATH=/tmp/mb-portal-test/node_modules python tests/portal.py
python tests/smoke.py
python tests/pilot.py
python tests/preview.py
~~~

O teste do portal executa as duas migrações em PostgreSQL descartável via PGlite. Usa perfis de navegador separados e um adaptador local no lugar do transporte PostgREST e da autenticação Supabase. Não há dependência nova no aplicativo.
