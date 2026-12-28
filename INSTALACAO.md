# Manual de instalação — Cantinho das Amigas V2.0

**Objetivo:** instalar o aplicativo no celular/tablet das duas meninas, sem contas no ChatGPT, Google ou Facebook para elas. O responsável precisa de uma conta GitHub e outra Cloudflare para hospedar o serviço.

> O pacote é o código de uma aplicação conectada à internet, não um APK. Para funcionar entre aparelhos, precisa de HTTPS, API e banco D1. Não envie a pasta ZIP às crianças: depois de publicar, envie somente o link do PWA e os convites de ativação.

## 1. Preparação no computador

1. Extraia o ZIP para uma pasta no computador, mantendo as pastas `docs` e `backend`.
2. Instale [Node.js LTS](https://nodejs.org/) (recomendamos Node 24 ou superior compatível).
3. Abra o PowerShell ou Terminal na pasta extraída. Para abrir o PowerShell diretamente na pasta no Windows: clique na barra de endereço do Explorador, digite `powershell` e pressione Enter.
4. Verifique:

```powershell
node -v
npm -v
```

5. Tenha acesso às suas contas: [GitHub](https://github.com/) e [Cloudflare](https://dash.cloudflare.com/).

## 2. Defina o endereço do GitHub

Crie no GitHub um novo repositório chamado `cantinho-das-amigas` (o frontend é estático; ao usar o GitHub Free, o repositório público é o caminho usual para Pages). Ainda não é necessário enviar os arquivos.

Se seu usuário for `meuusuario`, o site será:

```text
https://meuusuario.github.io/cantinho-das-amigas/
```

A **origem**, usada no Worker, é somente:

```text
https://meuusuario.github.io
```

Use seu usuário real. Se usar domínio próprio, use sua origem HTTPS (por exemplo, `https://amigas.seudominio.com.br`). Não inclua a barra final, o nome do repositório ou o caminho da página no campo `APP_ORIGIN`.

**Importante:** os arquivos do site podem ser vistos publicamente. Os controles de acesso estão na API, não no HTML. Não inclua segredos no repositório. Como o armazenamento do navegador é isolado por origem, prefira um domínio/subdomínio exclusivo se houver outros sites não confiáveis publicados sob a mesma origem GitHub Pages.

## 3. Configurar Cloudflare Worker e banco D1

No PowerShell da pasta extraída:

```powershell
cd backend
npx wrangler@4 login
```

O login abrirá o navegador para você autorizar o Wrangler na sua própria conta Cloudflare. Se solicitado para instalar o Wrangler oficial, confirme. Em seguida:

```powershell
npx wrangler@4 d1 create cantinho-das-amigas
```

A saída fornecerá o `database_id` do novo banco. Se aparecer mensagem de que o banco já existe, use `npx wrangler@4 d1 list` para localizar o ID correto; confirme que é o banco destinado a este projeto.

Abra `backend/wrangler.toml` em um editor. Altere apenas os valores correspondentes:

```toml
[vars]
APP_ORIGIN = "https://meuusuario.github.io"

[[d1_databases]]
binding = "DB"
database_name = "cantinho-das-amigas"
database_id = "COLE-AQUI-O-ID-REAL-CRIADO"
migrations_dir = "migrations"
```

Mantenha a seção `[triggers]` para a limpeza periódica. Aplique a migração ao banco remoto:

```powershell
npx wrangler@4 d1 migrations apply DB --remote
```

Leia e confirme o resumo mostrado pelo Wrangler. Aplique somente neste banco dedicado ao app.

Publique a API:

```powershell
npx wrangler@4 deploy
```

Copie o endereço HTTPS real que o Wrangler imprimir, parecido com:

```text
https://cantinho-das-amigas-api.SEUSUBDOMINIO.workers.dev
```

**Erro 403 quando você simplesmente abrir o endereço do Worker no navegador é esperado:** a API só permite requisições do frontend autorizado; não é uma página web.

## 4. Configurar a chave administrativa

Gere uma chave aleatória forte localmente (não use uma senha curta ou data de aniversário):

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copie a chave para seu gerenciador de senhas. Com a pasta `backend` aberta, configure-a como segredo do Worker:

```powershell
npx wrangler@4 secret put ADMIN_KEY
```

Cole o valor quando solicitado e confirme. **Nunca coloque essa chave no arquivo config.js, no wrangler.toml, no GitHub, nas conversas ou nos convites.** Ela é usada somente pelo responsável no painel administrativo. Pode ser rotacionada repetindo o comando com uma chave nova.

Não é necessário ativar uma conta ChatGPT para ninguém.

## 5. Configurar e publicar o frontend no GitHub Pages

1. Volte à pasta principal (`cd ..` no PowerShell).
2. Abra `docs/config.js` e substitua a configuração de exemplo pelo endereço HTTPS real do Worker, sem `/api` ao final:

```javascript
window.AMIGAS_CONFIG = {
  apiBase: "https://cantinho-das-amigas-api.SEUSUBDOMINIO.workers.dev"
};
```

3. Salve o arquivo.
4. No repositório GitHub, envie os arquivos da pasta principal extraída **mantendo o diretório docs** com seu conteúdo. Pode usar GitHub Desktop, Git ou a opção **Add file → Upload files**. Se usar o upload manual, verifique que os arquivos estão dentro de `docs/`, e não soltos na raiz ou dentro de outra pasta extra. O backend pode ficar no repositório, porém não é necessário para a publicação estática; não inclua arquivos privados, segredos, `node_modules`, `.dev.vars` ou dados reais.
5. No GitHub, abra **Settings → Pages → Build and deployment**.
6. Em Source, selecione **Deploy from a branch**.
7. Selecione a branch **main** (ou a que você está usando) e a pasta **/docs**.
8. Clique em **Save** e espere o GitHub publicar.
9. Abra a URL do site que o GitHub informar. Verifique se começa com `https://`.

Se quiser usar Git pela linha de comando em vez do upload manual, execute na raiz do pacote (depois de criar um repositório vazio e revisar o conteúdo):

```powershell
git init
git add docs backend README.md INSTALACAO.md .gitignore
git commit -m "Cantinho das Amigas V2"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/cantinho-das-amigas.git
git push -u origin main
```

Substitua SEU-USUARIO antes de executar. O Git usa a autenticação da sua própria conta. **Sempre revise o que será publicado, especialmente se você adicionou outros arquivos.**

## 6. Ativar os dois aparelhos

1. No PC, abra o app publicado e clique em **Responsável** (ou acesse o endereço do app acrescido de `admin.html`).
2. Informe a chave administrativa do passo 4.
3. Em **Aparelho 1**, clique **Gerar novo acesso** e confirme. Será gerado um link e um código de ativação de uso único, válido por 24 horas.
4. Envie o convite de ativação só ao responsável pelo aparelho 1. Em seguida, crie o convite do **Aparelho 2** e envie só ao outro responsável. São códigos diferentes.
5. **Recomendação:** cada responsável primeiro abre a URL principal no Chrome (Android) ou Safari (iPhone/iPad), instala o aplicativo pela opção **Adicionar à tela inicial**, abre o aplicativo instalado e cola o link/código de ativação no botão **Ativar**. Isso evita problemas de armazenamento separado do Safari e do PWA no iOS.
6. Cada menina informa um apelido, não o nome completo, e toca em **Ativar meu aparelho**.
7. No painel, clique em **Atualizar status**. Os dois aparelhos deverão aparecer como autorizados.

O QR Code ou link de ativação não é a chave administrativa nem o convite de conversa. O primeiro só registra um aparelho; o convite de sala é criado depois. Nunca divulgue esses links em um grupo público.

Se a criança abrir o convite diretamente pelo WhatsApp, escolha abrir no navegador externo. Caso tenha usado o código em um navegador e o PWA instalado não mantenha a autorização, o responsável deve gerar outro convite para aquele slot e ativar **dentro do aplicativo instalado**. A emissão de novo convite revoga o acesso anterior e fecha a conversa vigente.

## 7. Conversar e fazer chamadas

1. A primeira amiga abre o PWA, toca em **Criar uma sala** e confirma o apelido.
2. Toca em **Compartilhar** para enviar o convite da sala pelo WhatsApp (ou copia o link).
3. A segunda amiga abre seu PWA e cola o link em **Entrar com convite**. Se estiver usando o navegador já autorizado, também pode tocar diretamente no link.
4. A primeira aprova a entrada da segunda.
5. Ambas podem enviar mensagens e iniciar uma **Videochamada** quando a outra estiver online.
6. A participante convidada vê a chamada e toca para aceitá-la ou recusá-la.
7. Permitindo câmera e microfone, ambas poderão conversar. Os botões permitem desligar o microfone, desligar a câmera ou encerrar a chamada.

A sala expira em 24 horas. As duas podem encerrá-la antes, excluindo as mensagens no banco ativo. Se quiserem conversar novamente, criem outra sala. O responsável também pode encerrar a sala ou revogar acessos.

**Limitação:** ambas precisam estar com o PWA aberto para receber chamadas; esta versão não tem notificações push com aplicativo fechado.

## 8. TURN opcional (recomendado se a videochamada falhar)

Primeiro teste com as duas meninas na mesma rede Wi-Fi e depois em redes distintas, como Wi-Fi e conexão móvel. Por padrão, o PWA usa WebRTC e STUN. Algumas operadoras, firewalls e redes NAT restritivas não permitem o caminho direto.

O Worker já suporta **Cloudflare Realtime TURN**, emitindo credenciais temporárias somente a dispositivos autenticados em sala aprovada:

1. Acesse o painel Cloudflare e o produto Realtime/TURN.
2. Crie uma chave TURN e guarde seu **Key ID** e seu **API token/secret**.
3. Na pasta backend, execute os comandos e informe cada valor apenas quando solicitado:

```powershell
npx wrangler@4 secret put TURN_KEY_ID
npx wrangler@4 secret put TURN_KEY_API_TOKEN
```

A API enviará aos navegadores credenciais temporárias (uma hora). O segredo original não sai do servidor. Faça novo teste. A área dos responsáveis indicará se as variáveis foram configuradas; isso não confirma, por si só, que a chave é válida.

Verifique as condições, limites e preços atuais antes de ativar produtos Cloudflare. Não há garantia de custo zero, especialmente para uso de relay de mídia.

Documentação oficial: https://developers.cloudflare.com/realtime/turn/generate-credentials/

## 9. Checklist de teste após publicar

- [ ] Site abre em HTTPS, sem pedir conta no GPT.
- [ ] Painel administrativo aceita a chave e rejeita uma chave inválida.
- [ ] Dois aparelhos diferentes são ativados.
- [ ] Um terceiro aparelho não consegue entrar com um código de ativação já usado.
- [ ] A entrada na sala depende da aprovação.
- [ ] Mensagem enviada de A aparece em B e vice-versa.
- [ ] Teste a videochamada na mesma rede.
- [ ] Teste a videochamada em redes distintas.
- [ ] Teste microfone, câmera e encerramento.
- [ ] Ao encerrar a sala, o histórico desaparece das duas telas.
- [ ] Revogue um aparelho pelo painel e verifique que seu acesso deixa de funcionar.
- [ ] Feche o PWA e reabra-o para conferir a persistência da ativação (sem manter a câmera ligada).

## 10. Solução de problemas

| Problema | O que verificar |
|---|---|
| “Servidor não configurado” | Ajuste docs/config.js, faça novo upload/commit e espere Pages publicar. |
| “Sem conexão com o servidor” | Confira a URL real do Worker, APP_ORIGIN no wrangler.toml e HTTPS. Após editar o Worker, execute deploy novamente. |
| Erro no painel | Confirme a chave ADMIN_KEY; cheque se o D1 foi criado e se a migração foi aplicada. |
| GitHub 404 | Verifique branch, pasta /docs, o arquivo index.html e o status da publicação. |
| Convite de ativação inválido | O código expira em 24 horas, só pode ser usado uma vez ou pode ter sido revogado. Gere outro. |
| Sala vencida/encerrada | Crie uma nova sala e convide novamente. |
| Câmera não abre | Abra no Safari/Chrome, HTTPS, permita câmera e microfone; confira se outro app está usando a câmera. |
| Chamada conecta na mesma rede, mas não fora | Configure TURN (etapa 8) e teste. |
| Página desatualizada | Feche e reabra o PWA; atualize a página; se necessário limpe cache do navegador. Limpar todos os dados do site também apaga a ativação. |
| App instalado não recebeu o convite | Copie o link e cole no app. A instância instalada pode ter armazenamento separado do navegador. |
| Perdeu acesso ao aparelho | Revogue a autorização antiga e gere outra. |
| Perdeu chave administrativa | Gere outra e atualize ADMIN_KEY no Cloudflare com Wrangler. |

## 11. Testes locais (para desenvolvedor)

No backend, com Node.js 22.13+:

```powershell
cd backend
npm test
```

Para testar com Wrangler local antes da publicação, use uma configuração local de origem (por exemplo, `http://localhost:8080`), apenas para desenvolvimento. Configure ADMIN_KEY em um arquivo local `.dev.vars` (já ignorado pelo Git), aplique a migração com `--local`, rode `npx wrangler@4 dev`, sirva `docs` com `python -m http.server 8080` e ajuste config.js temporariamente para `http://localhost:8787`. **Retorne APP_ORIGIN e config.js aos endereços HTTPS de produção antes de publicar; não envie .dev.vars ao GitHub.**

### Referências oficiais

- GitHub Pages: https://docs.github.com/pt/pages/getting-started-with-github-pages/what-is-github-pages
- Origem de publicação: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- Cloudflare D1 e Wrangler: https://developers.cloudflare.com/workers/wrangler/commands/d1/
- Realtime TURN: https://developers.cloudflare.com/realtime/turn/generate-credentials/
