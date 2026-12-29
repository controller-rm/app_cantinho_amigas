# Atualizar da V3.1 para V3.2 — Cantinho das Amigas

## O que muda?

- Som suave de envio e som distinto de recebimento de mensagem.
- Toque repetido ao receber convite de vídeo ou chamada, e toque de espera para quem está chamando.
- Atender/Agora não em uma janela de chamada; botão Som/Mudo no cabeçalho.
- Preferência do som guardada no próprio aparelho. A primeira interação na página, ou o botão Ativar som, libera a reprodução.

**A atualização não altera autorizações, apelidos, avatares, conversas válidas, chaves de criptografia ou notificações. Não exclua o aplicativo nem limpe seus dados.**

## 1. Extrair

Faça backup da pasta que você usa para publicar o app. Na instalação atual, C:\Cantinho_das_Amigas_V3_Atualizacao. Extraia o conteúdo do ZIP diretamente nela, substituindo arquivos. Preserve a pasta oculta .git.

## 2. Publicar o Worker do Cloudflare

```powershell
cd C:\Cantinho_das_Amigas_V3_Atualizacao\backend
npx --yes wrangler@4 deploy
```

Se estiver usando V3.1, não há nova migração de banco. Se ainda estiver na V3.0, aplique as migrações existentes primeiro (npx --yes wrangler@4 d1 migrations apply DB --remote).

Não recrie o ADMIN_KEY, o banco nem as chaves de Web Push.

## 3. Publicar no GitHub

```powershell
cd ..
git add docs backend README.md INSTALACAO.md LEIA_PRIMEIRO.html
git status
git commit -m "Cantinho das Amigas V3.2 - Sons e chamadas"
git push origin main
```

Confira que git status não mostra arquivos de senhas/segredos. Aguarde a publicação do GitHub Pages.

## 4. Testar o som

Abra novamente o app nos dois aparelhos com internet. Se a versão antiga permanecer, feche e reabra; no computador, Ctrl+F5. Não desinstale a PWA.

Em cada aparelho:
1. Toque em Ativar som no cabeçalho (se aparecer). Ajuste o volume de mídia do celular/ tablet.
2. Envie uma mensagem: escute o som de confirmação de envio.
3. Na amiguinha, mantenha o app aberto e aguarde o som de recebimento.
4. Faça uma chamada de vídeo: quem chama ouve o toque de espera; quem recebe ouve o toque de chamada e vê Atender.
5. Ao atender/recusar/cancelar, verifique que o toque para. Num primeiro convite de vídeo, após atender o convite ainda aparecerá a confirmação da chamada e do uso da câmera e microfone.
6. Toque em Som para silenciar os efeitos do aplicativo; toque novamente para liberar.

## Quando o aplicativo está fechado

Com as notificações Web Push já configuradas e autorizadas, o celular pode emitir o seu som padrão de notificação. Confira nas configurações do aparelho se os avisos do Cantinho das Amigas estão permitidos, se o som das notificações está ligado, o volume adequado e se Não Perturbe/modo silencioso não estão bloqueando o aviso.

O toque repetido personalizado ocorre apenas com o aplicativo aberto e o áudio liberado. Um app PWA não pode forçar o toque de telefone em segundo plano nem alterar o toque nativo. É possível ouvir ambos os avisos (o do app e o do sistema) quando o app está aberto e o push é entregue. O controle Som/Mudo silencia somente os efeitos internos; os avisos do sistema são controlados pelo próprio celular.

Android e iPhone/iPad têm regras de execução em segundo plano diferentes. Em iPhone/iPad, para receber Web Push use o PWA instalado na Tela de Início em versão compatível, com autorização de notificações. Não há garantia de entrega imediata em segundo plano.

## Endereços (sem alteração)

- App: https://controller-rm.github.io/app_cantinho_amigas/
- Área dos responsáveis: https://controller-rm.github.io/app_cantinho_amigas/admin.html

Testes locais: na pasta backend execute npm test. São testes automatizados de API, criptografia, estados de chamada, deduplicação e lógica de áudio/DOM simulada. Teste o volume, as permissões e o som físico nos celulares reais.
