# Cantinho das Amigas — V2.0

Aplicativo PWA independente do ChatGPT, desenvolvido para **duas participantes previamente autorizadas por um responsável**.

## Comece aqui

Abra [LEIA_PRIMEIRO.html](LEIA_PRIMEIRO.html) no computador para seguir o guia rápido, ou leia [INSTALACAO.md](INSTALACAO.md) para as instruções completas. O pacote contém o código completo, mas ainda não está conectado a uma conta GitHub ou Cloudflare. Os dois serviços serão configurados pelo responsável.

### O que vem neste pacote

| Pasta/arquivo | Finalidade |
| --- | --- |
| `docs/` | Aplicativo completo para GitHub Pages (HTML, CSS, JavaScript, ícones, manifesto e service worker). |
| `docs/admin.html` | Área dos responsáveis. Gera convites de ativação, revoga aparelhos e encerra salas. |
| `docs/config.js` | Endereço público da API; não contém senhas. |
| `backend/src/index.js` | API Cloudflare Worker. |
| `backend/migrations/0001_initial.sql` | Estrutura do banco de dados D1. |
| `backend/wrangler.toml` | Configuração do Worker e binding D1. |
| `backend/tests/` | Testes automatizados de autorização, convites, mensagens, exclusão, expiração e cifragem. |
| `INSTALACAO.md` | Manual de implantação, uso, segurança e diagnóstico. |
| `LEIA_PRIMEIRO.html` | Guia rápido visual com comandos copiáveis. |

## Arquitetura

```
Celular A (PWA)  ── HTTPS ──┐
                            ├── Cloudflare Worker + D1
Celular B (PWA)  ── HTTPS ──┘     (autorização, salas, mensagens e sinalização)

Celular A  ⇄ WebRTC ⇄  Celular B
          (vídeo e áudio; TURN opcional para redes restritivas)

GitHub Pages: publica somente os arquivos estáticos de docs/.
```

O GitHub não armazena mensagens, senhas ou dados das salas. Apenas o frontend estático fica publicado. Os aparelhos se comunicam com o Worker, não com ChatGPT.

## Privacidade e limites

- Dois espaços de ativação. O responsável cria um convite aleatório, de uso único, válido por 24 horas para cada aparelho.
- A sala tem até duas participantes, exige convite específico e aprovação da anfitriã. Não existe pesquisa de pessoas, cadastro público nem sala pública.
- Mensagens e dados de sinalização usam AES-GCM no navegador; a chave não é enviada à API. O link de sala contém a chave e deve ser tratado como segredo.
- O aplicativo não grava áudio/vídeo; WebRTC protege o transporte de mídia. Apelidos, identificação técnica dos dispositivos e horários dos eventos/presença são metadados processados pelo servidor.
- Sala expira após 24 horas e fica inacessível imediatamente. A limpeza do banco principal ocorre de forma automática a cada 15 minutos ou em operações de criação. A exclusão do banco ativo não implica exclusão imediata de backups e registros da infraestrutura.
- Há somente uma sala ativa por vez. O painel pode revogar um aparelho e encerrar a sala.
- A chamada só toca enquanto ambas estiverem no aplicativo aberto. Ao sair do aplicativo, a câmera/microfone são liberados; não há notificações push em segundo plano.
- Não há garantia de conexão entre todas as redes sem TURN configurado. A conexão direta pode revelar endereços IP entre os pares; o relay TURN ajuda na conectividade e também opera com metadados de conexão.
- O código não passou por auditoria independente de segurança ou conformidade jurídica. Para crianças, use sob supervisão e com autorização dos dois responsáveis. Não use como serviço público para outros usuários sem revisão técnica, de privacidade e de consentimento.

## Testes

Requer Node.js 22.13+ (recomendamos uma versão LTS atual, por exemplo Node 24):

```sh
cd backend
npm test
```

Os testes SQL usam SQLite em memória simulando as operações D1. Os testes de cliente usam o próprio código de cifragem. A publicação real e uma videochamada entre dois aparelhos físicos ainda devem ser verificadas.

## Licença e uso

Projeto entregue para implantação e adaptação pelo responsável. Nenhum dado real das crianças ou segredo de infraestrutura está incluído neste pacote.
