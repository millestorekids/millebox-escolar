# Continuidade do MilleBox Escolar

## V3.1 • Portal das Escolas

**Publicado e validado pelo usuário em produção.** A main recebeu as seis correções até 8e2c9e9. O usuário confirmou que o botão aparece e que o Portal das Escolas funciona. A revisão de retenção e limites de tráfego segue sem registro de conclusão.

### Histórico anterior à publicação

Base 51d2bbb. A consulta pública a config.js retornou HTTP 403 no ambiente de desenvolvimento. Naquele momento, a ativação ainda não havia sido confirmada. A resposta da função pública do Supabase registrada anteriormente não confirma as permissões administrativas. Não reaplicar a migração 007 em produção.

Passaram os dois cenários abaixo com Chromium, Playwright e PGlite 0.6.3 disponível ao Node. Executar na raiz, sem MB_TEST_URL.

```sh
VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v31-escolas node preview.mjs
python3 tests/schools.py
node preview.mjs
python3 tests/schools.py
```

O primeiro cenário intercepta HTTP em dois contextos do Chromium e executa as funções da 007 em PostgreSQL descartável com papéis anon e authenticated. O segundo usa armazenamento local. Ambos cobrem criação, revisão, envio único, cancelamento da importação, importação, duplicidade e revogação de outro convite sem modificar a lista. Login e transporte são simulados. Nenhum convite real é enviado.

Ainda falta validar o deployment e a integração real em aparelhos distintos. Não foram encontradas especificações de fases posteriores nos documentos e branches consultados.

### Revisão e troca de convite na mesma aba

Em 8018430, trocar apenas o fragmento da URL mantinha o formulário anterior aberto. O teste com um fragmento inválido falhou por tempo esgotado. Agora a troca recarrega o convite e a submissão exige que o fragmento ainda corresponda ao formulário. A correção também preserva o número original das linhas inválidas, mesmo com linhas vazias.

Os dois cenários acima passaram com troca de convite, retorno ao válido, indicação da linha 4 e edição de uma lista já revisada antes de confirmar. A importação recebeu a quantidade editada. A consulta de produção continuou bloqueada por HTTP 403.

### Interrupção durante a confirmação

Em 56f0cde, com a requisição suspensa, os campos ainda aceitavam alterações que não iriam no envio. O teste integrado reproduziu a falha. Agora o formulário bloqueia alterações durante a confirmação. Ao interromper a primeira tentativa antes de alcançar o banco isolado, o teste confirmou que a lista permaneceu editável com o conteúdo original, passou por nova revisão e chegou à importação. Os dois cenários acima passaram. Se a resposta se perder após o servidor gravar, a orientação permanece conferir com a equipe antes de tentar novamente. Não há reenvio automático.

### Limites da lista escolar

Em f4ecbaa, uma lista de 250001 bytes chegava à confirmação apesar do limite de 250000 bytes da função SQL. O formulário agora verifica o tamanho em UTF-8 com os separadores de jsonb::text antes da confirmação. Se a estrutura do documento mudar, atualizar a contagem de separadores em escola.js.

Os testes local e integrado passaram. Verificaram a recusa de 501 linhas, quantidade 10000, descrição de 241 caracteres e documento de 250001 bytes. O caso válido de 250000 bytes percorreu envio, revisão e importação. Todas as 500 descrições e quantidades foram comparadas com a origem, incluindo acentos e quantidades de 9999. A consulta pública de configuração continuou retornando HTTP 403.

### Troca de escola durante a criação de convite

Em 00767b9, atrasar a resposta de criação, fechar o painel e abrir outra escola exibia o link da primeira na segunda. O teste integrado reproduziu a falha. Agora a resposta só atualiza o painel original enquanto estiver aberto. Fechar o diálogo não cancela uma criação já enviada. Se necessário, reabrir a escola original e revogar o convite pendente.

Passaram os testes de troca de escola com resposta atrasada no piloto isolado e de expiração entre revisão e confirmação nos dois modos. A lista digitada foi preservada e nenhuma nova lista ficou disponível para importar após o vencimento. O acesso ao config.js público continuou retornando HTTP 403.

### Consultas de escolas fora de ordem

Em eeba928, a resposta da primeira consulta substituiu o painel da segunda escola no teste com duas respostas em ordem inversa. O painel agora verifica se a consulta ainda é a mais recente e se o gestor continua na mesma tela e no mesmo diálogo. O teste passou no piloto com PostgreSQL isolado. O fluxo completo também passou no modo local.

### Situação ao fim das seis execuções

As correções e os testes estão em roadmap/continuidade. A main permaneceu em 51d2bbb. A consulta de schoolsEnabled retornou HTTP 403 no ambiente de trabalho. Para concluir a V3.1 ainda é necessário confirmar a configuração do deployment, validar a integração real em aparelhos distintos e revisar retenção e limites de tráfego conforme o README. Não há escopo de V3.2 nas fontes consultadas.
