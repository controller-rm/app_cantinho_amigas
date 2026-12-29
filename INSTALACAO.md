# Atualizar da V3 para V3.1 — Cantinho das Amigas

## O que muda?

20 avatares de personagens, 60 emojis e chat infantil com mensagem em fonte 20 px, apelido e avatar de quem enviou, cores e lados diferentes. Os avatares são selecionados no próprio aplicativo e aparecem nos aparelhos autorizados.

**A atualização não altera as credenciais, o cadastro, as chaves de criptografia e as configurações de notificações existentes.** As salas e mensagens ainda dentro da validade são conservadas. Não exclua o aplicativo nem apague seus dados.

## 1. Extrair

O Flávio publicou a V3 na pasta C:\Cantinho_das_Amigas_V3_Atualizacao. Faça um backup dessa pasta e extraia **o conteúdo deste ZIP diretamente dentro da pasta existente**, aceitando substituir os arquivos. Preserve a pasta oculta .git. Não crie um repositório novo.

Confira se existe backend\migrations\0003_v31_avatars.sql. O arquivo contém somente a adição do campo de avatar. As migrações 0001 e 0002 são idênticas à versão anterior.

## 2. Atualizar o Cloudflare

Abra o PowerShell e execute uma linha de cada vez:

```powershell
cd C:\Cantinho_das_Amigas_V3_Atualizacao\backend
npx --yes wrangler@4 d1 migrations apply DB --remote
npx --yes wrangler@4 deploy
```

Confirme a migração 0003 se solicitado. Se aparecer erro, pare e resolva antes de continuar.

O endereço do Worker, o ID do D1 e a origem do GitHub já estão configurados. Não repita a criação do ADMIN_KEY nem a geração da chave de notificações se elas já existem.

## 3. Fazer o push da V3.1

```powershell
cd ..
git add docs backend README.md INSTALACAO.md LEIA_PRIMEIRO.html
git status
git commit -m "Cantinho das Amigas V3.1 - Avatares e emojis"
git push origin main
```

Confirme que o git status lista os arquivos da versão, sem arquivos de senhas ou secrets. As alterações em docs serão publicadas no GitHub Pages. Não use git init nem git push --force.

## 4. Atualizar nos aparelhos

- Aguarde o GitHub Pages publicar a nova versão.
- No computador, pressione Ctrl+F5 na página.
- Nos aparelhos, com internet, feche e abra novamente o aplicativo. Se ainda aparecer a tela antiga, aguarde e repita. Não desinstale o PWA nem limpe os dados do navegador — isso pode exigir autorização novamente.
- A criança toca em **Meu avatar** ou **Escolher** na tela inicial, escolhe um personagem e toca **Usar este avatar**.
- Na conversa, toque 😊 à esquerda da caixa de texto para inserir emojis. O botão de envio continua à direita.
- Teste com duas crianças: selecione avatares diferentes, mande uma mensagem de texto e outra somente com emojis. O nome e o personagem devem aparecer em cada balão. Teste também uma chamada.

## Endereços (sem alteração)

- Aplicativo: https://controller-rm.github.io/app_cantinho_amigas/
- Área dos responsáveis: https://controller-rm.github.io/app_cantinho_amigas/admin.html
- Worker: https://cantinho-das-amigas-api.controller-rm.workers.dev

As autorizações existentes da V3 permanecem. A configuração não modifica o ADMIN_KEY, o token de cada aparelho nem os dados do Web Push. Os avatares são escolhas fixas, sem fotos ou upload de mídia.

## Testes

Na pasta backend, execute npm test (Node 22.13+). São 11 testes automatizados de servidor, migração, criptografia e lógica de interface usando DOM simulado. A interface e as notificações/videochamadas devem ser conferidas nos celulares.
