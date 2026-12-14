# Homologação 2.0

## Preview Vercel

1. No projeto millebox-escolar abra Deployments e filtre pela branch feature/millebox-v2. Verifique o SHA do PR e o ambiente Preview. Se já houver um deployment Ready, abra Visit e copie a URL HTTPS para os dois aparelhos.
2. Se não aparecer, use Create Deployment no projeto conectado ao repositório millestorekids/millebox-escolar. Informe feature/millebox-v2 como referência Git e confira Preview antes de criar. Se aparecer Production, pare. Não altere main, domínios, aliases ou configurações globais do projeto. Nunca use Promote to Production.
3. Como alternativa, num checkout da branch, use a CLI da Vercel autenticada com acesso à equipe. Execute `npx vercel link` selecionando a equipe e o projeto existentes, depois `npx vercel deploy --target preview`. Copie a URL retornada. O vercel.json executa node preview.mjs e publica apenas dist. Para conferir localmente use `node preview.mjs && python3 -m http.server 3001 --directory dist --bind 127.0.0.1`.
4. Em caso de proteção, entre na mesma equipe pelo celular e computador ou solicite acesso pelo painel. Não desative a proteção do projeto. Use a mesma URL em cada sessão. Origens diferentes têm armazenamentos separados. Em Preview sem configuração externa, use apenas dados simulados locais.

## Teste autorizado no Supabase existente

O build do Preview usa a configuração pública de navegador da v1, sem depender de variáveis MB_TEST, da referência Git ou de acesso ao histórico durante o build para autenticação e IA. O aplicativo bloqueia REST e não lê nem grava rascunhos remotos nesse modo. A separação é no cliente, não substitui RLS. A sessão fica em memória. O Preview mantém o rascunho local anterior no mesmo navegador e origem. Se já existir um rascunho autenticado, ele continua com prioridade. Não edite dados reais no Preview.

1. Feche as abas antigas do Preview. Abra o novo deployment em janela privada para o ensaio. Abra /entrar.html ou Mais → Configurações e confira “Preview • Login e IA reais”. Se o título não aparecer, não informe a senha.
2. Entre com sua conta existente. Não compartilhe senha nem token. Crie uma lista vazia em Listas escolares → Nova lista. Não carregue a lista Bosque antes da importação.
3. Abra Itens e IA → Importar com Gemini. Selecione o PDF sem dados pessoais. Clique em Interpretar lista uma vez. Compare todas as 27 linhas com o original antes de confirmar. Verifique quantidades, nomes, marcas e repetições. Repita com foto em outra lista vazia. O processamento usa a cota real do Gemini.
4. Confira o bloqueio de uma segunda tentativa com o mesmo arquivo. Registre apenas resultado, total e mensagens de erro sem dados pessoais. Saia da conta. Os valores locais da homologação não migram para produção.

Login e IA podem ser testados antes da migração. A sincronização continua bloqueada neste Preview. Uma etapa futura requer comprovação do backup e da recuperação, execução controlada da migração e validação com contas de teste distintas no mesmo projeto. Não vincule dados fictícios à conta de operação. Não altere quick-endpoint. Servir a raiz sem build mantém o modo local. Para validar o artefato, execute node preview.mjs, sirva a raiz na porta 3000 e rode python tests/preview.py. O teste simula login, IA e saída e rejeita chamadas ao banco.
