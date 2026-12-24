# Regras Permanentes — Coach Musical

Estas diretrizes devem ser seguidas obrigatoriamente em todas as alterações futuras no projeto **Coach Musical**.

## 1. Segurança e Privacidade (Zero Segredos no Repositório)

- **Nunca** salvar chaves de API, segredos, tokens ou dados pessoais/conteúdo da planilha no repositório Git.
- Segredos do back-end (como `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID` e `SESSION_SECRET`) devem residir exclusivamente em `PropertiesService.getScriptProperties()` no Google Apps Script.
- Nunca commitar arquivos `.env` com credenciais reais, dumps de planilhas, áudios ou cifras privadas.
- A pasta `backup_atual/` serve apenas como referência histórica intacta da Fase 12 e não deve ser modificada.

## 2. Integridade da Planilha (Versão 12.0)

Manter **intactas** as **10 abas** e **todas as colunas** da versão `12.0` (`SCHEMA_VERSION_ATUAL = '12.0'`), sem renomear nem remover colunas existentes:

1. **`Plano Semanal`**: `Dia da Semana`, `Instrumento Principal`, `Instrumento Secundário`, `Tipo de Sessão`, `Setup Padrão`, `Foco Bloco 5 min`, `Foco Bloco 15 min`, `Foco Bloco 10 min`
2. **`Instrumentos`**: `Nome`, `Ativo`, `Equipamento Padrão`, `Cor no Painel`
3. **`Biblioteca de Estudos`**: `ID Aula`, `Instrumento`, `Nível`, `Ordem do Bloco`, `Categoria`, `Título`, `Resumo do Objetivo`, `Conteúdo Texto`, `Tipo Visual SVG`, `Dados SVG JSON`, `Obrigatório para Progresso`, `Concluído`, `Data de Conclusão`, `Origem`, `Link Anexo Drive`, `BPM Sugerido`
4. **`Diário de Prática`**: `ID Sessão`, `Data`, `Instrumento`, `Minutos Praticados`, `Tipo de Registro`, `Sensação`, `ID Aula Ref`, `Música ou App Externo`, `BPM Alcançado`, `Anotações`
5. **`Gerador de Improviso`**: `ID Improviso`, `Nível`, `Estilo`, `Progressão em Graus`, `Escala Sugerida`, `Compasso`, `BPM Mínimo`, `BPM Máximo`, `Dica Prática`
6. **`Caderno de Timbres`**: `ID Timbre`, `Nome do Preset`, `Instrumento`, `Equipamento Principal`, `Número do Patch ou Kit`, `Cadeia de Sinal`, `Ajustes Chave`, `Posição do Microfone`, `Estilo de Uso`, `Observações`, `Favorito`
7. **`Repertório Banda`**: `ID Música`, `Título`, `Artista`, `Tonalidade`, `BPM`, `Status Guitarra`, `Status Violão`, `Status Piano`, `Status Bateria`, `Status Voz`, `Link Cifra Drive`, `Link Referência`, `Notas de Arranjo`, `Status Baixo`, `Estilo`, `Lista Repertório`, `BPM Atual`, `Tom Prática`, `Capo`, `Link Cifra Club`, `Link Spotify`, `Link YT Music`
8. **`Linha do Tempo Áudios`**: `ID Áudio`, `Data da Gravação`, `Título do Take`, `Instrumentos Usados`, `Tipo de Vínculo`, `ID Referência`, `Drive File ID`, `Link Drive`, `Duração em Segundos`, `Reflexão de Evolução`, `Análise Vocal IA`
9. **`Desafio Mensal`**: `Mês Ano`, `Título do Desafio`, `Descrição da Meta`, `Instrumentos Previstos`, `Status`, `ID Áudio Final`, `Aprendizados`
10. **`Configurações`**: `Chave`, `Valor`, `Descrição`

## 3. Funcionalidades da Fase 12 a Preservar

Todas as funcionalidades existentes na Fase 12 devem ser preservadas integralmente na migração e nas próximas versões:

- Menu lateral recolhível (desktop e mobile)
- Tema claro e escuro com persistência local
- Listas expansíveis de práticas e repertório
- Links de **Cifra Club**, **Spotify** e **YT Music** (geração automática e edição)
- **Vocalizes**
- **Afinador vocal**
- **Transposição com capotraste**
- **Quiz** de teoria musical
- **Coach IA** (integração Gemini e salvamento na Biblioteca de Estudos)
- **Análise vocal IA** (análise de áudios salvos no Google Drive via Gemini)
- **Dashboard de evolução** (métricas, diário, desafio mensal e linha do tempo de áudios)

## 4. Protocolo de Comunicação Front-end ↔ Google Apps Script

- Toda comunicação entre o front-end e o Google Apps Script (`backend/Codigo.gs`) deve ser feita usando `fetch` com:
  - **Método**: `POST`
  - **Cabeçalho**: `Content-Type: text/plain` (evita preflight `OPTIONS` e bloqueios de CORS no Apps Script)
  - **Corpo**: string JSON (`JSON.stringify({ action, token, payload })`)
- O back-end sempre responde em JSON no formato padronizado:
  - Sucesso: `{ "ok": true, "data": ... }`
  - Erro: `{ "ok": false, "error": "mensagem de erro" }`
- Autenticação:
  - A ação `login` recebe `{ action: "login", payload: { idToken } }` (ou `idToken` na raiz), valida o Google ID Token via `https://oauth2.googleapis.com/tokeninfo`, confirma `aud === GOOGLE_CLIENT_ID` e e-mail verificado do proprietário autorizado, e retorna um token de sessão assinado com **HMAC-SHA256** válido por **30 dias**.
  - Todas as demais ações exigem esse `token` de sessão válido antes de executar qualquer operação.
