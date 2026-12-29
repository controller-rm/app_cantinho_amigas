# Cantinho das Amigas V3.3

PWA em português para uma família e sua rede de amiguinhas autorizadas. Sem conta de e-mail, sem GPT, sem telefone e sem link de sala para compartilhar.

## Novidades da V3.3 — atualização do aplicativo

- Controle **Atualizar aplicativo** na tela inicial e no painel, com versão instalada e indicação da nova publicação.
- O PWA consulta a versão publicada sem cache, atualiza o service worker e aguarda a versão nova estar ativa antes de recarregar.
- Manifesto SHA-256 garante que os 13 arquivos da interface correspondam à mesma publicação. Instalação incompleta ou arquivo antigo impede ativar a nova versão. As versões completas ficam disponíveis no cache de assets.
- Não remove a instalação, não limpa credenciais ou outros dados locais, não altera o escopo da PWA nem a inscrição de notificações. Não força recarga durante chamadas.
- Para quem já usa V3.2, basta publicar no GitHub Pages; API V3.2 e banco permanecem.
- Nas próximas versões, depois de editar os arquivos, execute `node backend/scripts/preparar-versao.mjs 3.4.0` (ou outro número superior) para gerar o manifesto e as referências. Não altere os arquivos da interface depois de gerar o manifesto sem repetir a preparação.

## Novidades da V3.2 — sons e chamadas

- Confirmação sonora ao enviar mensagens, aviso distinto ao receber mensagens ou convite de conversa, toque repetido ao receber convite/chamada de vídeo e som de espera de quem está chamando.
- Aviso de vídeo em primeiro plano com nome, avatar, Atender e Agora não.
- Botão Som/Mudo no cabeçalho; a preferência de som do app fica guardada neste aparelho. Ao abrir o PWA, pode ser necessário tocar em Ativar som para liberar o áudio.
- O toque para ao atender, recusar, cancelar, expirar ou ocultar o aplicativo. Durante uma videochamada, os efeitos de mensagem ficam suspensos.
- O Web Push já existente continua funcionando com o som padrão das notificações do sistema, quando permitido. Um PWA não pode impor um toque nativo personalizado ou garantir que o telefone toque continuamente quando o app está fechado. Volume, modo silencioso, Não Perturbe e permissões continuam sob controle do celular; o botão Mudo controla apenas os efeitos do aplicativo.
- Sem migração nova para quem já usa V3.1. O Worker inclui apenas metadados do último evento recebido para evitar alertas duplicados. Credenciais, avatares, conversas e chaves permanecem.

## Novidades da V3.1

- 20 avatares de bichinhos/personagens coloridos, selecionáveis na tela inicial e sincronizados com os outros aparelhos. Cada participante escolhe o seu e pode trocar quando quiser; não há envio de fotos.
- Painel com 60 emojis organizados em cinco grupos, acessível pelo botão 😊 no campo de mensagem.
- Texto das mensagens com fonte de 20 px, maior contraste, separação por cor e alinhamento, apelido, avatar e horário em cada balão. Mensagens formadas apenas por emojis são ampliadas.
- A migração 0003 acrescenta somente o campo de avatar. As autorizações, chaves, salas e mensagens ainda válidas e as configurações de notificações são mantidas. Não apague dados do aplicativo.

## Funcionalidades mantidas da V3

- Responsável cadastra apelidos únicos e aprova uma vez cada aparelho (confere o código exibido na tela da criança).
- Crianças entram pelo apelido na primeira vez. O aparelho fica autorizado; o acesso volta automaticamente nos próximos usos.
- Cada criança vê os demais perfis habilitados, envia convite de conversa ou vídeo, aceita/recusa convites, troca mensagens de texto e faz videochamadas.
- Notificações Web Push opcionais, incluindo com o aplicativo fechado em dispositivos compatíveis, mediante permissão e configuração do servidor.
- Uma sala privada por dupla; mensagens temporárias são criptografadas no navegador com ECDH/HKDF/AES-GCM. WebRTC transmite áudio/vídeo com criptografia de transporte.
- Responsável pode desautorizar, bloquear, renomear ou excluir perfil e encerrar todas as conversas. O painel não exibe mensagens ou vídeo.

## Atualização

**O arquivo INSTALACAO.md e o LEIA_PRIMEIRO.html acompanham este pacote.** A V3.3 está pré-configurada para os endereços e banco já usados neste projeto. Não crie outro repositório, Worker, D1 ou ADMIN_KEY. Para quem já usa V3.2, basta substituir arquivos e fazer push para o GitHub; não há nova migração nem atualização do Worker. A V3.0 precisa da migração 0003 antes da publicação. Não é necessário cadastrar ou autorizar novamente.

## Limitações e segurança

Uma identidade por apelido/aparelho ativo. Todos os perfis habilitados da família formam o conjunto de contatos; não há pesquisa pública por apelidos, cadastro aberto ou envio para desconhecidos. Trocar/reinstalar o aplicativo, apagar os dados do navegador ou mudar de navegador exige nova aprovação. Este pacote não é uma plataforma de mensagens auditada: a criptografia depende da integridade do servidor de chaves públicas e da página publicada; não há conferência de impressão digital independente. Metadados (apelidos e horários) ficam no D1, o conteúdo fica cifrado. Salas abrem por até 24 h; convites de mensagem vencem em 30 min e de vídeo em 2 min. Encerrar apaga os registros ativos; a limpeza roda a cada 15 minutos, ressalvadas eventuais cópias de segurança do provedor.

Notificações são avisos genéricos, não chamadas telefônicas: não acordam câmera/microfone nem abrem chamada sozinhas, podem atrasar ou não chegar. iPhone/iPad: instalação na Tela de Início, iOS/iPadOS 16.4+ e permissão explícita (ver [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). Android: navegador compatível, permissão e configurações de bateria. O aplicativo aberto recebe convites em poucos segundos com internet. Videochamada requer duas participantes online, câmera/microfone liberados e navegador compatível; STUN pode não funcionar em algumas redes. O suporte opcional TURN usa os secrets TURN_KEY_ID e TURN_KEY_API_TOKEN com Cloudflare Realtime TURN, caso já configurados.

Aprovação de aparelho pelo adulto é obrigatória: apenas um apelido não identifica uma criança de modo seguro. Nunca compartilhe ADMIN_KEY; obtenha concordância dos demais responsáveis antes de cadastrar suas crianças. Teste primeiro em dois aparelhos com acompanhamento adulto.

## Testes locais

Node 22.13+ (sem dependência de runtime):

```powershell
cd backend
npm test
```

Os testes cobrem SQL/migrações, autenticação, fluxo com 3 perfis, isolamento, revogação, expiração, criptografia e assinatura VAPID por simulação; além de migração sem perda de autorizações, validação de avatar, identificação visual das mensagens e lógica de inserção de emojis em DOM simulado. Incluem também testes de lógica dos efeitos sonoros, liberação, expiração e deduplicação de eventos com áudio/temporizadores simulados. Não substituem testes de som audível, renderização, entrega push ou WebRTC nos dispositivos reais.
