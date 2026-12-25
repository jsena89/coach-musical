# Regras Permanentes — Coach Musical

Estas diretrizes devem ser seguidas obrigatoriamente em todas as alterações futuras no projeto **Coach Musical**.

## 1. Segurança e Privacidade (Zero Segredos no Repositório)

- **Nunca** salvar chaves de API privadas (como `GEMINI_API_KEY`), segredos de sessão ou dumps pessoais de dados no repositório Git.
- A chave `GEMINI_API_KEY` reside exclusivamente no Firestore na coleção `segredos/{uid}`, com acesso bloqueado para clientes nas regras (`firestore.rules`) e lida apenas pelo back-end Cloud Run (`server.js`) via Firebase Admin SDK.
- As pastas `backup_atual/` (referência intacta da Fase 12) e `backend/` (legado Apps Script) não devem ser modificadas nem expostas pelo servidor HTTP.

## 2. Arquitetura Automatizada (Cloud Run + Firestore Enterprise + Firebase Auth)

- **Projeto Google Cloud:** `poised-buckeye-03zd3` (Starter Tier, região `us-east1`).
- **Banco de Dados:** Firestore Enterprise (`coach-musical-db`), com esquema documentado em `firebase-blueprint.json` e regras auditadas em `firestore.rules`.
- **Autenticação:** Firebase Auth (Login Google via `signInWithPopup`), restrito exclusivamente ao e-mail verificado `jsena89@gmail.com` tanto nas regras do Firestore quanto no back-end (`server.js`).
- **Back-end & Hospedagem:** `server.js` (Node.js 22 + Express) implantado automaticamente no **Google Cloud Run** (`coach-musical`), servindo o PWA estático e os endpoints `/api/gemini/*`.
- **Acervo Base:** `data/acervo.json` fornece as 136 aulas base, 30 questões de quiz e 10 improvisos instantaneamente, mesclados com o progresso e aulas customizadas salvas no Firestore.

## 3. Funcionalidades da Fase 12 e Evoluções a Preservar

Todas as funcionalidades existentes devem ser preservadas integralmente:

- Menu lateral recolhível (desktop, iPad e mobile) e tema claro/escuro com estética de estúdio moderno
- Plano Semanal, Timer de 3 blocos, Metrônomo *lookahead* com Gap Click, Tap Tempo, Subdivisões, Rampa de BPM, Rudimentos de Bateria e atalhos de teclado
- Diário de Prática com fila offline e sincronização automática
- Repertório Musical com transposição/capotraste, links Cifra Club / Spotify / YT Music e **Modo Ensaio / Setlist** em tela cheia
- Biblioteca de Estudos com diagramas SVG interativos
- Coach IA contextualizado (Gemini via Cloud Run) e Análise Vocal IA
- Vocalizes, Afinador Vocal otimizado, Quiz de teoria, Gerador de Improviso, Caderno de Timbres, Gravador integrado (`MediaRecorder`), Dashboard de Evolução e controle de Módulos Visíveis na aba Gestão
- Desbloqueio biométrico local (WebAuthn) opcional na aba Gestão
