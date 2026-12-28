# Atualizar da V2 para a V3 — Flávio

## Antes de começar

A pasta atual é C:\Cantinho_das_Amigas_V2. O projeto já tem GitHub Pages, banco D1 e um Worker Cloudflare. A configuração usa:

- GitHub: https://github.com/controller-rm/app_cantinho_amigas
- Aplicativo: https://controller-rm.github.io/app_cantinho_amigas/
- Painel: https://controller-rm.github.io/app_cantinho_amigas/admin.html
- Worker: https://cantinho-das-amigas-api.controller-rm.workers.dev
- Banco: cantinho-das-amigas (binding DB)

Não é necessário criar outro banco, alterar a chave ADMIN_KEY ou repetir o cadastro Cloudflare. Faça backup da sua pasta atual antes de extrair.

## Etapa 1: substituir os arquivos

Extraia o conteúdo do ZIP **diretamente dentro de C:\Cantinho_das_Amigas_V2**, aceitando substituir os arquivos. Não crie uma subpasta V3 dentro da V2. Verifique se existem docs\index.html e backend\migrations\0002_v3_profiles.sql. Não apague a pasta .git. O ZIP não contém a pasta .git, chaves administrativas ou tokens.

## Etapa 2: atualizar o Cloudflare (PowerShell)

Abra o PowerShell e execute, uma linha de cada vez:

```powershell
cd C:\Cantinho_das_Amigas_V2\backend
npx --yes wrangler@4 d1 migrations apply DB --remote
npx --yes wrangler@4 deploy
node .\scripts\configurar-push.mjs
```

Confirme a nova migração 0002 quando perguntado. Se houver erro, pare e leia a mensagem antes de continuar. A primeira migração 0001 permanece inalterada; a V3 cria novas tabelas. Os antigos aparelhos V2 não serão reconhecidos como perfis V3; cadastre e autorize novamente.

O último comando gera uma chave criptográfica de notificações e envia automaticamente ao Cloudflare como secret PUSH_PRIVATE_JWK; não imprime nem grava o segredo. Se o secret já existir, não o altera. Sem essa etapa, convites funcionam com o app aberto, mas não há avisos em segundo plano. Não execute os comandos quando não estiver autenticado na conta Cloudflare correta; se necessário, use npx --yes wrangler@4 login.

## Etapa 3: atualizar o GitHub Pages

```powershell
cd ..
git add docs backend README.md INSTALACAO.md LEIA_PRIMEIRO.html .gitignore
git status
git commit -m "Cantinho das Amigas V3"
git push origin main
```

Confira que nenhum secret, .env, .dev.vars ou log aparece no git status. Não use git init novamente. Aguarde a publicação em GitHub → Actions/Pages. No computador, abra a página administrativa e pressione Ctrl+F5. Em celulares com uma versão antiga, feche e abra o app; se necessário, abra o link no navegador com internet para atualizar. Só limpe dados se precisar (isso exige reautorizar o aparelho).

## Etapa 4: primeiro acesso

1. No computador, acesse a Área dos responsáveis: https://controller-rm.github.io/app_cantinho_amigas/admin.html
2. Entre com a **chave ADMIN_KEY que já configurou** (não informe no chat ou para crianças).
3. Cadastre dois apelidos, por exemplo Lili e Bia. Use apelidos escolhidos pelos responsáveis; não é preciso nome completo.
4. No aparelho da Lili, abra https://controller-rm.github.io/app_cantinho_amigas/ e digite Lili. A tela mostra um código de conferência.
5. No painel do computador, aparece o pedido de Lili. Digite o código que você vê no aparelho dela e clique Autorizar. A tela do celular libera sozinha.
6. Repita para Bia com a concordância do outro responsável. Ele pode instalar o PWA no aparelho dela, digitar o apelido e mostrar o código por um canal familiar para você conferir. Não precisa de Cloudflare, GitHub, GPT nem da chave administrativa.
7. No dia a dia, as crianças abrem o app e entram automaticamente. Os aparelhos aparecem em Minhas amiguinhas. A criança toca Mensagem ou Vídeo, a outra aceita o convite. Para vídeo, aguarde a chamada e aceite a utilização da câmera e do microfone.

## Instalar e ativar avisos

Android: no Chrome, abra o aplicativo e use Instalar aplicativo ou menu > Adicionar à tela inicial/Instalar. Depois abra o aplicativo instalado, toque Ativar no cartão de notificações e permita o aviso.

iPhone/iPad: com Safari, Compartilhar > Adicionar à Tela de Início. Abra pelo ícone; em versão compatível (iOS/iPadOS 16.4 ou superior), toque Ativar no cartão de notificações e permita. Se a opção não aparecer, confira a versão e as permissões; ainda pode conversar com o app aberto.

**Faça três testes:** convite com o app aberto; convite com a tela bloqueada; videochamada entre redes diferentes. A entrega em segundo plano depende do navegador, sistema, internet e permissões. O convite de vídeo inicial expira em 2 minutos. Se o vídeo não conectar, pode ser necessário configurar TURN. Não envie ADMIN_KEY às crianças.

## Segurança

Use apenas apelidos familiares, confirme cada pedido no aparelho certo, não aprove pedidos desconhecidos. Um apelido sozinho não autentica. O painel é acessível pelo link administrativo separado, mas exige sua chave. Cada aparelho guarda as próprias credenciais localmente; um responsável pode revogar ou bloquear um perfil remotamente. Para uma configuração conjunta, um responsável administra todos os apelidos e combina as autorizações com as demais famílias.
