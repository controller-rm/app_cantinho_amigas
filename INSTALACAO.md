# Cantinho das Amigas V3.3 — atualização no iPhone e demais aparelhos

## O que mudou

Botão Atualizar aplicativo, número da versão instalada, verificação periódica da publicação e atualização manual sem limpar as autorizações/avatares. O aplicativo verifica se todos os arquivos da nova versão correspondem ao manifesto de integridade antes de ativar o novo service worker. Se estiver sem internet ou a publicação estiver incompleta, tente mais tarde.

A API Cloudflare permanece V3.2.0. **Para quem já usa a V3.2, esta versão só requer push no GitHub: não é necessário atualizar o Worker, aplicar migração ou recriar chaves.**

## 1. Extrair

Faça backup da pasta que contém o Git já vinculado. Na instalação em uso: C:\Cantinho_das_Amigas_V3_Atualizacao. Extraia o ZIP diretamente dentro dela, substituindo os arquivos, preservando a pasta .git. O pacote inclui docs/version.json, os arquivos da V3.3 e .gitattributes, para garantir as mesmas quebras de linha e hashes na publicação.

## 2. Publicar no GitHub

No PowerShell, execute:

```powershell
cd C:\Cantinho_das_Amigas_V3_Atualizacao
git add docs backend README.md INSTALACAO.md LEIA_PRIMEIRO.html .gitattributes
git status
git commit -m "Cantinho das Amigas V3.3 - Atualizacao do aplicativo"
git push origin main
```

Confira se não aparecem arquivos de segredos. Aguarde o GitHub Pages publicar a nova versão. Se você estiver usando uma versão anterior à 3.2, atualize também o backend conforme as instruções anteriores, pois a V3.3 utiliza a API V3.2.

## 3. Primeira atualização no iPhone (da V3.2 para V3.3)

O botão só aparece depois de a V3.3 carregar pela primeira vez.

1. Com internet, abra o Cantinho pelo ícone instalado na Tela de Início.
2. Toque na própria marca **Cantinho das Amigas** no cabeçalho. Ela navega novamente para a página inicial e tenta obter os arquivos publicados.
3. Caso não mude, feche completamente o app (abra o seletor de aplicativos do iPhone e deslize a janela para cima) e abra novamente.
4. Pode ser necessário aguardar um pouco após a publicação do GitHub Pages. Repita o processo.
5. Assim que aparecer **Versão 3.3.0** e o botão Atualizar aplicativo, a primeira atualização foi recebida.

**Não remova o ícone do app nem apague os dados de sites no Safari.** Isso pode exigir nova autorização. Abrir o link em uma aba comum do Safari não é equivalente a atualizar a instalação da Tela de Início e pode ter dados/autorizações diferentes.

## 4. Próximas versões

Na tela inicial, veja a versão instalada. Ao publicar uma versão mais recente, aparecerá Nova versão disponível. Toque Atualizar agora e aguarde; a tela recarrega na nova versão depois de verificar a instalação. Também pode tocar Atualizar aplicativo a qualquer momento para verificar.

- Sem internet: aparece uma mensagem para tentar novamente.
- Publicação ainda não consistente: aguarde alguns instantes e tente de novo.
- Durante uma chamada: o app não força a recarga; encerre a chamada primeiro.
- O número mostrado corresponde à interface executada, não à versão do Worker da API. Credenciais, avatares, autorizações, preferências de sons e notificações permanecem no mesmo aparelho.

## 5. Preparação de uma versão futura (para o desenvolvedor)

Depois de editar os arquivos da interface, escolha um número superior ao atual, por exemplo 3.4.0. Execute a partir da raiz:

```powershell
node backend/scripts/preparar-versao.mjs 3.4.0
cd backend
npm test
cd ..
```

O script atualiza a versão no HTML, service worker e updater, as referências aos assets e gera docs/version.json com os hashes SHA-256. O manifesto não deve ser editado manualmente, pois qualquer alteração nos arquivos após sua geração pode impedir a instalação. Se alterar docs/config.js ou outro arquivo, gere o manifesto novamente ANTES do commit; em uma publicação já concluída, incremente o número de versão para evitar misturar releases.

Publique todos os arquivos juntos, mantendo .nojekyll e .gitattributes. Não altere o ID do manifest PWA, o escopo ou URLs das páginas. A V3.3 não modifica o backend.

## Testes

Foram realizados 25 testes automatizados de API, lógica de interface, som e atualização, inclusive verificação de arquivos atrasados, versão ativa, falta de internet e bloqueio de atualização em chamada. São testes simulados de service worker/DOM; confirme também no iPhone real.

Aplicativo: https://controller-rm.github.io/app_cantinho_amigas/
Área dos responsáveis: https://controller-rm.github.io/app_cantinho_amigas/admin.html
