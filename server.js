const express = require('express');
const path = require('path');
const fs = require('fs');
const { initializeApp, getApps, getApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const EMAIL_AUTORIZADO = 'jsena89@gmail.com';
const GEMINI_MODEL_PADRAO = 'gemini-3.8-flash';
const GEMINI_TIMEOUT_MS = 45000;
const MODELO_REGEX = /^gemini-[a-z0-9.-]{1,64}$/i;
const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,100}$/;
const NIVEIS_PERMITIDOS = new Set(['Básico', 'Intermediário', 'Avançado']);
const MIME_AUDIO_PERMITIDOS = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
  'audio/x-m4a',
  'audio/flac'
]);

function logEvento(severity, event, details) {
  const entry = Object.assign({
    severity: severity,
    event: event,
    ts: new Date().toISOString()
  }, details || {});
  const line = JSON.stringify(entry);
  if (severity === 'ERROR') console.error(line);
  else if (severity === 'WARNING') console.warn(line);
  else console.log(line);
}

function validarModeloGemini(modelo) {
  const limpo = String(modelo || '').trim();
  return MODELO_REGEX.test(limpo) ? limpo : GEMINI_MODEL_PADRAO;
}

function limitarTexto(valor, maxLen) {
  return String(valor === undefined || valor === null ? '' : valor).trim().slice(0, maxLen);
}

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);
const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
const app = express();

app.disable('x-powered-by');

// Cabeçalhos básicos de segurança HTTP
app.use(function(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
  next();
});

const jsonPadrao = express.json({ limit: '100kb' });
const jsonAudio = express.json({ limit: '20mb' });

async function verificarAuth(req, res, next) {
  try {
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      logEvento('WARNING', 'auth_missing_token', { path: req.path, method: req.method });
      return res.status(401).json({ ok: false, error: 'Token de autenticação ausente.' });
    }
    const decoded = await adminAuth.verifyIdToken(match[1].trim());
    const email = String(decoded.email || '').toLowerCase().trim();
    if (!decoded.email_verified || email !== EMAIL_AUTORIZADO) {
      logEvento('WARNING', 'auth_forbidden_account', { path: req.path, uid: decoded.uid || null });
      return res.status(403).json({ ok: false, error: 'Conta não autorizada para acessar este aplicativo.' });
    }
    req.user = decoded;
    next();
  } catch (err) {
    logEvento('WARNING', 'auth_invalid_token', { path: req.path, code: err && err.code ? err.code : 'invalid_token' });
    return res.status(401).json({ ok: false, error: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
}

app.get('/api/health', function(_req, res) {
  res.json({ ok: true, data: { status: 'ok' } });
});

async function obterChaveGemini(uid) {
  const envKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (envKey) return envKey;
  const snap = await db.collection('segredos').doc(uid).get();
  return (snap.exists && snap.data() && snap.data().geminiApiKey) ? String(snap.data().geminiApiKey).trim() : '';
}

app.post('/api/gemini/status', jsonPadrao, verificarAuth, async function(req, res) {
  try {
    const chave = await obterChaveGemini(req.user.uid);
    res.json({ ok: true, data: { configurada: Boolean(chave), viaEnv: Boolean(process.env.GEMINI_API_KEY) } });
  } catch (err) {
    logEvento('ERROR', 'gemini_status_failed', { uid: req.user.uid, error: err && err.message ? err.message : String(err) });
    res.status(500).json({ ok: false, error: 'Não foi possível verificar o status da chave Gemini no momento.' });
  }
});

app.post('/api/gemini/chave', jsonPadrao, verificarAuth, async function(req, res) {
  try {
    const limpa = String((req.body && req.body.apiKey) || '').trim();
    const ref = db.collection('segredos').doc(req.user.uid);
    if (!limpa) {
      await ref.delete().catch(function() {});
      logEvento('INFO', 'gemini_key_removed', { uid: req.user.uid });
      return res.json({ ok: true, data: { configurada: false } });
    }
    if (limpa.length < 10 || limpa.length > 256 || /\s/.test(limpa)) {
      return res.status(400).json({ ok: false, error: 'Formato de chave da API inválido.' });
    }
    await ref.set({
      ownerId: req.user.uid,
      geminiApiKey: limpa,
      updatedAt: Date.now()
    });
    logEvento('INFO', 'gemini_key_saved', { uid: req.user.uid });
    res.json({ ok: true, data: { configurada: true } });
  } catch (err) {
    logEvento('ERROR', 'gemini_key_save_failed', { uid: req.user.uid, error: err && err.message ? err.message : String(err) });
    res.status(500).json({ ok: false, error: 'Não foi possível salvar a chave Gemini. Tente novamente.' });
  }
});

async function montarContextoFirestore(uid, instrumentoAlvo) {
  const partes = [];
  try {
    const [diarioSnap, repSnap, bibSnap, desSnap] = await Promise.all([
      db.collection('diario').where('ownerId', '==', uid).get(),
      db.collection('repertorio').where('ownerId', '==', uid).get(),
      db.collection('biblioteca').where('ownerId', '==', uid).get(),
      db.collection('desafios').where('ownerId', '==', uid).get()
    ]);

    const diario = diarioSnap.docs.map(function(d) { return d.data(); })
      .sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    const recentes = diario.slice(-5).reverse().map(function(d) {
      return [d.data, d.instrumento, (d.minutos || 0) + 'min', d.sensacao, d.musicaOuApp, d.bpm ? d.bpm + ' BPM' : ''].filter(Boolean).join(' ');
    });
    if (recentes.length) partes.push('Últimas práticas: ' + recentes.join(' | '));

    const emEstudo = repSnap.docs.map(function(d) { return d.data(); }).filter(function(m) {
      return [m.statusGuitarra, m.statusViolao, m.statusPiano, m.statusBateria, m.statusVoz, m.statusBaixo].some(function(st) {
        return st === 'Estudando' || st === 'Toca com guia' || st === 'Em estudo' || st === 'Quase pronta';
      });
    }).slice(0, 5).map(function(m) {
      const bpmTxt = (m.bpmAtual && m.bpm) ? (' (' + m.bpmAtual + '/' + m.bpm + ' BPM)') : '';
      return m.titulo + (m.artista ? ' - ' + m.artista : '') + bpmTxt;
    });
    if (emEstudo.length) partes.push('Músicas em estudo: ' + emEstudo.join('; '));

    const concluidas = bibSnap.docs.map(function(d) { return d.data(); })
      .filter(function(a) { return a.instrumento === instrumentoAlvo && a.concluido === 'Sim'; });
    if (concluidas.length) {
      partes.push('Aulas concluídas em ' + instrumentoAlvo + ': ' + concluidas.length);
    }

    const desafios = desSnap.docs.map(function(d) { return d.data(); })
      .sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    if (desafios.length) {
      const atual = desafios[desafios.length - 1];
      partes.push('Desafio atual: ' + atual.titulo + ' [' + (atual.status || 'Em andamento') + ']');
    }
  } catch (err) {
    logEvento('WARNING', 'firestore_context_partial', { uid: uid, error: err && err.message ? err.message : String(err) });
  }

  return partes.length ? ('Contexto atual do aluno:\n- ' + partes.join('\n- ') + '\n') : '';
}

app.post('/api/gemini/coach', jsonPadrao, verificarAuth, async function(req, res) {
  const inicio = Date.now();
  try {
    const apiKey = await obterChaveGemini(req.user.uid);
    if (!apiKey) {
      return res.status(400).json({ ok: false, error: 'Configure a chave da API do Gemini no Lab.IA antes de enviar uma consulta.' });
    }

    const cfgSnap = await db.collection('configuracoes').doc(req.user.uid).get();
    const payload = (req.body && typeof req.body === 'object') ? req.body : {};
    const modelo = validarModeloGemini(payload.modelo || (cfgSnap.exists && cfgSnap.data() ? cfgSnap.data().GEMINI_MODEL : ''));
    const instrumento = limitarTexto(payload.instrumento || 'Guitarra', 60) || 'Guitarra';
    const nivelRaw = limitarTexto(payload.nivel || 'Básico', 40);
    const nivel = NIVEIS_PERMITIDOS.has(nivelRaw) ? nivelRaw : 'Básico';
    const pergunta = limitarTexto(payload.pergunta, 4000);
    if (!pergunta) {
      return res.status(400).json({ ok: false, error: 'Informe a dúvida ou solicitação.' });
    }

    const contextoAluno = await montarContextoFirestore(req.user.uid, instrumento);
    const catalogoSoftwareTimbres =
      'CATÁLOGO REAL DE SOFTWARE DO ALUNO (OBRIGATÓRIO — NUNCA sugira amps, pedais ou plugins fora desta lista quando o aluno pedir timbres): ' +
      '[1] GarageBand para macOS versão 10.4.14: ' +
      'Amp Designer (Guitarra — use EXATAMENTE estes nomes): ' +
      'Tweed: Small Tweed Combo, Large Tweed Combo, Mini Tweed Combo. ' +
      'Classic American (atenção: na v10.4.14 chamam-se Panel, não Face): Large Black Panel Combo, Silver Panel Combo, Mini Black Panel Combo, Small Brown Panel Combo, Blues Blaster Combo. ' +
      'British Stacks: Vintage British Stack, Modern British Stack, Brown Stack. ' +
      'British Combos: British Blues Combo, British Combo, Small British Combo, Boutique British Combo. ' +
      'British Alternatives: Sunshine Stack, Sunshine Combo, Stadium Stack, Stadium Combo. ' +
      'Metal Stacks: Modern American Stack, High Octane Stack, Turbo Stack. ' +
      'Outros: Boutique Retro Combo, Small Boutique Combo, Transparent Preamp. ' +
      'Controles do Amp Designer: Gain, Bass, Mids, Treble, Presence, Master, Output, Reverb, Tremolo/Vibrato, EQ (British Bright, Vintage, U.S. Classic, Modern, Boutique) e Microfones (Condenser 87, Condenser 414, Dynamic 20, Dynamic 57, Dynamic 421, Dynamic 609, Ribbon 121). ' +
      'Bass Amp Designer (Baixo): Classic Amp, Flip Top Amp, Modern Amp (+ Direct Box, Compressor, EQ). ' +
      'Pedalboard (use EXATAMENTE estes nomes): ' +
      'Drives/Fuzz: Tube Burner, Vintage Drive, Hi-Drive, Double Dragon, Grit, Grinder, Rawk! Distortion, Blue Drive, Candy Fuzz, Fuzz Machine, Happy Face Fuzz, Monster Fuzz, Octafuzz, Blue Fuzz. ' +
      'Dinâmica/Filtro/EQ: Squash Compressor, Modern Wah, Vintage Wah, Auto Funk, Graphic EQ, Blue EQ. ' +
      'Modulação/Pitch: Heavenly Chorus, Retro Chorus, Robo Flanger, Phaser, Phase Tripper, Vibe, Spin Box, Retro Tremolo, Dr. Octave, Wham. ' +
      'Delay/Reverb: Blue Echo, Tru-Tape Delay, Tie Dye Delay, Spring Box. ' +
      'Plugins de canal do GarageBand: Channel EQ, Compressor, Noise Gate, Overdrive, Chorus, Flanger, Phaser, Echo, Tape Delay, SilverVerb. ' +
      'PROIBIDO no GarageBand 10.4.14: NÃO indique plugins exclusivos do Logic Pro (Space Designer, ChromaVerb, Delay Designer, Phat FX, Step FX, Sculpture, Alchemy completo) nem nomes inexistentes. ' +
      '[2] IK Multimedia TONEX (versão SE / conta do iRig HD 2 — além de AmpliTube SE do iRig HD 2): ' +
      'Possui 200 Tone Models oficiais (20 amps + 10 pedais) e downloads gratuitos ilimitados de User Tone Models no ToneNET. ' +
      'Arquitetura do TONEX: 1 slot de Tone Model (Amp, Amp+Cab, Combo ou Stomp) com controles Gain, Bass, Mid, Treble, Presence, Depth, Volume + VIR Cabinet + efeitos internos: Noise Gate, Compressor (Pre/Post), EQ, Modulation (Chorus, Tremolo, Phaser, Flanger, Rotary), Delay (Digital/Tape) e Reverb (Spring, Room, Plate). ' +
      'Ao recomendar timbres no TONEX, indique categorias/arquétipos de Tone Models disponíveis no TONEX SE ou termos exatos para buscar gratuitamente no ToneNET + ajustes reais desses parâmetros, sem depender de pacotes pagos exclusivos do TONEX MAX. ';

    const promptSistema =
      'Você é um instrutor musical técnico e engenheiro de timbres do PalcoLab. ' +
      'Setup do aluno: Guitarra Epiphone SG Special, Violão Ashland Folk, Piano Wonder WR-120, Bateria Roland TD-07DMK, Ukulele, Kalimba, Voz, PreSonus AudioBox USB, iRig HD 2, Zoom G1X Four, Blue YetiCaster, GarageBand 10.4.14 (macOS) e TONEX SE (via iRig HD 2). ' +
      catalogoSoftwareTimbres +
      'Frente selecionada: ' + instrumento + '. Nível: ' + nivel + '. ' +
      contextoAluno +
      'Considere o contexto do aluno quando relevante para personalizar a recomendação. ' +
      'Se a pergunta envolver timbre ou configuração de som, forneça nomes EXATOS dos amps/pedais existentes no GarageBand 10.4.14 e/ou TONEX SE (iRig HD 2) e valores práticos dos knobs. ' +
      'Responda em português do Brasil de forma objetiva, técnica e prática. ' +
      'Retorne EXCLUSIVAMENTE um JSON válido (sem blocos markdown) com as chaves: ' +
      '{"titulo":"título curto da aula","categoria":"Técnica, Escalas, Acordes, Ritmo, Harmonia, Teoria ou Timbre","resumo":"objetivo em 1 frase","conteudo":"explicação prática completa com passo a passo e BPM sugerido (ou ajustes exatos de knobs se for timbre)","bpm":"apenas número de BPM sugerido ou vazio"}';

    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent';
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: promptSistema + '\n\nSolicitação: ' + pergunta }] }],
        generationConfig: { temperature: 0.7, responseMimeType: 'application/json' }
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS)
    });

    if (!resp.ok) {
      logEvento('WARNING', 'gemini_coach_upstream_error', {
        uid: req.user.uid,
        model: modelo,
        status: resp.status,
        durationMs: Date.now() - inicio
      });
      return res.status(502).json({ ok: false, error: 'Não foi possível obter resposta do Gemini no momento. Verifique sua chave e o modelo configurado.' });
    }

    const jsonResp = await resp.json();
    const textoBruto = (jsonResp.candidates && jsonResp.candidates[0] && jsonResp.candidates[0].content && jsonResp.candidates[0].content.parts[0])
      ? jsonResp.candidates[0].content.parts[0].text
      : '';

    let resultado = null;
    try {
      resultado = JSON.parse(textoBruto);
    } catch (_e) {
      resultado = {
        titulo: 'Estudo (' + instrumento + ')',
        categoria: 'Prática',
        resumo: pergunta.slice(0, 120),
        conteudo: textoBruto,
        bpm: ''
      };
    }

    logEvento('INFO', 'gemini_coach_ok', {
      uid: req.user.uid,
      model: modelo,
      instrumento: instrumento,
      durationMs: Date.now() - inicio
    });

    res.json({
      ok: true,
      data: {
        instrumento: instrumento,
        nivel: nivel,
        titulo: limitarTexto(resultado.titulo || 'Exercício', 200),
        categoria: limitarTexto(resultado.categoria || 'Prática', 60),
        resumo: limitarTexto(resultado.resumo || '', 500),
        conteudo: limitarTexto(resultado.conteudo || textoBruto, 8000),
        bpm: String(resultado.bpm || '').replace(/[^\d]/g, '').slice(0, 4)
      }
    });
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    logEvento('ERROR', 'gemini_coach_failed', {
      uid: req.user.uid,
      timeout: Boolean(isTimeout),
      durationMs: Date.now() - inicio,
      error: err && err.message ? err.message : String(err)
    });
    res.status(isTimeout ? 504 : 500).json({
      ok: false,
      error: isTimeout
        ? 'O Coach IA demorou mais que o esperado. Tente novamente em instantes.'
        : 'Erro interno ao consultar o Coach IA. Tente novamente.'
    });
  }
});

app.post('/api/gemini/analise-audio', jsonAudio, verificarAuth, async function(req, res) {
  const inicio = Date.now();
  try {
    const apiKey = await obterChaveGemini(req.user.uid);
    if (!apiKey) {
      return res.status(400).json({ ok: false, error: 'Configure a chave da API do Gemini na aba Estúdio > Lab.IA antes de analisar áudios.' });
    }

    const cfgSnap = await db.collection('configuracoes').doc(req.user.uid).get();
    const modelo = validarModeloGemini(cfgSnap.exists && cfgSnap.data() ? cfgSnap.data().GEMINI_MODEL : '');

    const body = (req.body && typeof req.body === 'object') ? req.body : {};
    const idAudio = limitarTexto(body.idAudio, 100);
    const base64 = typeof body.base64 === 'string' ? body.base64.trim() : '';
    const mimeLimpo = String(body.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
    const titulo = limitarTexto(body.titulo, 200);
    const refTexto = limitarTexto(body.ref, 120);
    const instrumentos = limitarTexto(body.instrumentos, 200);

    if (!base64) {
      return res.status(400).json({ ok: false, error: 'Envie o áudio novamente para análise vocal IA.' });
    }
    if (!MIME_AUDIO_PERMITIDOS.has(mimeLimpo)) {
      return res.status(400).json({ ok: false, error: 'Formato de áudio não suportado para análise.' });
    }
    if (base64.length > 18 * 1024 * 1024) {
      return res.status(413).json({ ok: false, error: 'O arquivo de áudio excede o tamanho máximo permitido para análise.' });
    }
    if (idAudio && !DOC_ID_REGEX.test(idAudio)) {
      return res.status(400).json({ ok: false, error: 'Identificador do áudio inválido.' });
    }

    const promptAnalise =
      'Você é um preparador vocal técnico. Ouça este áudio gravado pelo aluno e faça uma análise objetiva e direta em português do Brasil.\n' +
      'Metadados do take: Título="' + titulo + '", Referência="' + refTexto + '", Instrumentos="' + instrumentos + '".\n' +
      'Estruture a resposta em texto limpo (sem markdown e sem asteriscos) cobrindo:\n' +
      '1. Afinação e estabilidade (onde sustenta bem e onde há desvio ou oscilação).\n' +
      '2. Timbre, projeção e apoio de ar (equilíbrio entre voz de peito, mista e dinâmica).\n' +
      '3. Equilíbrio entre voz e acompanhamento (se houver instrumento).\n' +
      '4. Dois ajustes práticos imediatos para a próxima gravação (incluindo sugestão de tonalidade/capo se necessário).';

    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent';
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: promptAnalise },
            { inline_data: { mime_type: mimeLimpo, data: base64 } }
          ]
        }],
        generationConfig: { temperature: 0.4 }
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS)
    });

    if (!resp.ok) {
      logEvento('WARNING', 'gemini_audio_upstream_error', {
        uid: req.user.uid,
        model: modelo,
        status: resp.status,
        mimeType: mimeLimpo,
        durationMs: Date.now() - inicio
      });
      return res.status(502).json({ ok: false, error: 'Não foi possível analisar o áudio no momento. Verifique sua chave, o modelo ou o formato do áudio.' });
    }

    const jsonResp = await resp.json();
    const parecer = (jsonResp.candidates && jsonResp.candidates[0] && jsonResp.candidates[0].content && jsonResp.candidates[0].content.parts[0])
      ? limitarTexto(jsonResp.candidates[0].content.parts[0].text, 8000)
      : '';
    if (!parecer) {
      return res.status(502).json({ ok: false, error: 'A API não retornou texto de análise para este áudio.' });
    }

    if (idAudio) {
      const refDoc = db.collection('audios').doc(idAudio);
      const snap = await refDoc.get();
      if (snap.exists && snap.data().ownerId === req.user.uid) {
        await refDoc.update({ analiseIa: parecer, updatedAt: Date.now() });
      }
    }

    logEvento('INFO', 'gemini_audio_ok', {
      uid: req.user.uid,
      model: modelo,
      mimeType: mimeLimpo,
      durationMs: Date.now() - inicio
    });

    res.json({ ok: true, data: { parecer: parecer } });
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    logEvento('ERROR', 'gemini_audio_failed', {
      uid: req.user.uid,
      timeout: Boolean(isTimeout),
      durationMs: Date.now() - inicio,
      error: err && err.message ? err.message : String(err)
    });
    res.status(isTimeout ? 504 : 500).json({
      ok: false,
      error: isTimeout
        ? 'A análise de áudio demorou mais que o esperado. Tente um trecho mais curto.'
        : 'Erro interno ao analisar o áudio. Tente novamente.'
    });
  }
});

// Lista explícita de arquivos públicos (allowlist) — evita exposição acidental de arquivos da raiz
const ARQUIVOS_PUBLICOS = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/styles.css': 'styles.css',
  '/app.js': 'app.js',
  '/firebase-client.js': 'firebase-client.js',
  '/firebase-applet-config.json': 'firebase-applet-config.json',
  '/manifest.json': 'manifest.json',
  '/sw.js': 'sw.js',
  '/data/acervo.json': path.join('data', 'acervo.json')
};

app.get(Object.keys(ARQUIVOS_PUBLICOS), function(req, res) {
  const rel = ARQUIVOS_PUBLICOS[req.path];
  if (!rel) return res.status(404).end();
  res.sendFile(path.join(__dirname, rel));
});

app.use('/icons', express.static(path.join(__dirname, 'icons'), {
  dotfiles: 'ignore',
  fallthrough: false
}));

// Tratamento amigável de erros de payload/JSON no Express
app.use(function(err, req, res, _next) {
  if (err && err.type === 'entity.too.large') {
    logEvento('WARNING', 'payload_too_large', { path: req.path });
    return res.status(413).json({ ok: false, error: 'O conteúdo enviado é grande demais.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    logEvento('WARNING', 'invalid_json_body', { path: req.path });
    return res.status(400).json({ ok: false, error: 'Requisição inválida.' });
  }
  logEvento('ERROR', 'unhandled_express_error', { path: req.path, error: err && err.message ? err.message : String(err) });
  return res.status(500).json({ ok: false, error: 'Erro interno no servidor.' });
});

app.use(function(_req, res) {
  res.status(404).end();
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, function() {
  logEvento('INFO', 'server_started', { port: PORT, service: 'PalcoLab' });
});
