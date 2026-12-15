# Continuidade do MilleBox Escolar

## V3.1 • Portal das Escolas

Base 51d2bbb. A consulta pública a config.js retornou HTTP 403 no ambiente de desenvolvimento. A ativação em produção continua sem confirmação. A resposta da função pública do Supabase registrada anteriormente não confirma as permissões administrativas. Não reaplicar a migração 007 em produção.

Passaram os dois cenários abaixo com Chromium, Playwright e PGlite 0.6.3 disponível ao Node. Executar na raiz, sem MB_TEST_URL.

```sh
VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=feature/v31-escolas node preview.mjs
python3 tests/schools.py
node preview.mjs
python3 tests/schools.py
```

O primeiro cenário intercepta HTTP em dois contextos do Chromium e executa as funções da 007 em PostgreSQL descartável com papéis anon e authenticated. O segundo usa armazenamento local. Ambos cobrem criação, revisão, envio único, cancelamento da importação, importação, duplicidade e revogação de outro convite sem modificar a lista. Login e transporte são simulados. Nenhum convite real é enviado.

Ainda falta validar o deployment e a integração real em aparelhos distintos. Não foram encontradas especificações de fases posteriores nos documentos e branches consultados.
