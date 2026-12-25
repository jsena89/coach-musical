const express = require('express');
const path = require('path');
const fs = require('fs');
const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');

const EMAIL_AUTORIZADO = 'jsena89@gmail.com';
const GEMINI_MODEL_PADRAO = 'gemini-2.5-flash';

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);

const adminApp = admin.apps.length
  ? admin.app()
  : admin.initializeApp({ projectId: firebaseConfig.projectId });

const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));

// Bloqueia acesso HTTP direto a arquivos internos do servidor/repositório
const ARQUIVOS_BLOQUEADOS = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/firestore.rules',
  '/firebase-blueprint.json',
  '/.firebaserc',
  '/.gcloudignore',
  '/AGENTS.md',
  '/README.md'
]);

app.use(function(req, res, next) {
  const p = req.path;
  if (
    ARQUIVOS_BLOQUEADOS.has(p) ||
    p.startsWith('/.git') ||
    p.startsWith('/backup_atual') ||
    p.startsWith('/backend') ||
    p.startsWith('/node_modules')
  ) {
    return res.status(404).end();
  }
  next();
});

async function verificarAuth(req, res, next) {
  try {
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ ok: false, error: 'Token de autenticação ausente.' });
    }
    const decoded = await admin.auth().verifyIdToken(match[1].trim());
    const email = String(decoded.email || '').toLowerCase().trim();
    if (!decoded.email_verified || email !== EMAIL_AUTORIZADO) {
      return res.status(403).json({ ok: false, error: 'Conta não autorizada para acessar este aplicativo.' });
    }
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ ok: false, error: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
}

app.get('/api/health', function(_req, res) {
  res.json({ ok: true, data: { service: 'Coach Musical Cloud Run', database: firebaseConfig.firestoreDatabaseId } });
});

app.post('/api/gemini/status', verificarAuth, async function(req, res) {
  try {
    const snap = await db.collection('segredos').doc(req.user.uid).get();
    const configurada = Boolean(snap.exists && snap.data() && snap.data().geminiApiKey);
    res.json({ ok: true, data: { configurada: configurada } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Erro ao verificar chave Gemini.' });
  }
});

app.post('/api/gemini/chave', verificarAuth, async function(req, res) {
  try {
    const limpa = String((req.body && req.body.apiKey) || '').trim();
    const ref = db.collection('segredos').doc(req.user.uid);
    if (!limpa) {
      await ref.delete().catch(function() {});
      return res.json({ ok: true, data: { configurada: false } });
    }
    await ref.set({
      ownerId: req.user.uid,
      geminiApiKey: limpa,
      updatedAt: Date.now()
    });
    res.json({ ok: true, data: { configurada: true } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Erro ao salvar chave Gemini.' });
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
  } catch (e) {}

  return partes.length ? ('Contexto atual do aluno:\n- ' + partes.join('\n- ') + '\n') : '';
}

app.post('/api/gemini/coach', verificarAuth, async function(req, res) {
  try {
    const segSnap = await db.collection('segredos').doc(req.user.uid).get();
    const apiKey = (segSnap.exists && segSnap.data() && segSnap.data().geminiApiKey) || '';
    if (!apiKey) {
      return res.status(400).json({ ok: false, error: 'Configure a chave da API do Gemini antes de enviar uma consulta.' });
    }

    const cfgSnap = await db.collection('configuracoes').doc(req.user.uid).get();
    const modelo = (cfgSnap.exists && cfgSnap.data() && cfgSnap.data().GEMINI_MODEL) || GEMINI_MODEL_PADRAO;

    const payload = req.body || {};
    const instrumento = payload.instrumento || 'Guitarra';
    const nivel = payload.nivel || 'Básico';
    const pergunta = String(payload.pergunta || '').trim();
    if (!pergunta) {
      return res.status(400).json({ ok: false, error: 'Informe a dúvida ou solicitação.' });
    }

    const contextoAluno = await montarContextoFirestore(req.user.uid, instrumento);
    const promptSistema =
      'Você é um instrutor musical técnico. O aluno estuda em blocos de até 30 minutos (5 min aquecimento, 15 min foco, 10 min improviso). ' +
      'Setup: Guitarra Epiphone SG Special, Violão Ashland Folk, Piano Wonder WR-120, Bateria Roland TD-07DMK, Ukulele, Kalimba, Voz, PreSonus AudioBox USB, iRig HD 2, Zoom G1X Four, Blue YetiCaster, GarageBand, TONEX e Yousician. ' +
      'Frente selecionada: ' + instrumento + '. Nível: ' + nivel + '. ' +
      contextoAluno +
      'Considere o contexto do aluno quando relevante para personalizar a recomendação. ' +
      'Responda em português do Brasil de forma objetiva, técnica e prática. ' +
      'Retorne EXCLUSIVAMENTE um JSON válido (sem blocos markdown) com as chaves: ' +
      '{"titulo":"título curto da aula","categoria":"Técnica, Escalas, Acordes, Ritmo, Harmonia, Teoria ou Timbre","resumo":"objetivo em 1 frase","conteudo":"explicação prática completa com passo a passo e BPM sugerido","bpm":"apenas número de BPM sugerido ou vazio"}';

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
      })
    });

    if (!resp.ok) {
      return res.status(502).json({ ok: false, error: 'Erro na API do Gemini (' + resp.status + '). Verifique a chave e o modelo configurado.' });
    }

    const jsonResp = await resp.json();
    const textoBruto = (jsonResp.candidates && jsonResp.candidates[0] && jsonResp.candidates[0].content && jsonResp.candidates[0].content.parts[0])
      ? jsonResp.candidates[0].content.parts[0].text
      : '';

    let resultado = null;
    try {
      resultado = JSON.parse(textoBruto);
    } catch (e) {
      resultado = {
        titulo: 'Estudo (' + instrumento + ')',
        categoria: 'Prática',
        resumo: pergunta.slice(0, 120),
        conteudo: textoBruto,
        bpm: ''
      };
    }

    res.json({
      ok: true,
      data: {
        instrumento: instrumento,
        nivel: nivel,
        titulo: resultado.titulo || 'Exercício',
        categoria: resultado.categoria || 'Prática',
        resumo: resultado.resumo || '',
        conteudo: resultado.conteudo || textoBruto,
        bpm: String(resultado.bpm || '').replace(/[^\d]/g, '')
      }
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Erro ao consultar Coach IA.' });
  }
});

app.post('/api/gemini/analise-audio', verificarAuth, async function(req, res) {
  try {
    const segSnap = await db.collection('segredos').doc(req.user.uid).get();
    const apiKey = (segSnap.exists && segSnap.data() && segSnap.data().geminiApiKey) || '';
    if (!apiKey) {
      return res.status(400).json({ ok: false, error: 'Configure a chave da API do Gemini na aba Ferramentas > Coach IA antes de analisar áudios.' });
    }

    const cfgSnap = await db.collection('configuracoes').doc(req.user.uid).get();
    const modelo = (cfgSnap.exists && cfgSnap.data() && cfgSnap.data().GEMINI_MODEL) || GEMINI_MODEL_PADRAO;

    const { idAudio, base64, mimeType, titulo, ref, instrumentos } = req.body || {};
    if (!base64) {
      return res.status(400).json({ ok: false, error: 'Envie o áudio novamente para análise vocal IA.' });
    }

    const promptAnalise =
      'Você é um preparador vocal técnico. Ouça este áudio gravado pelo aluno e faça uma análise objetiva e direta em português do Brasil.\n' +
      'Metadados do take: Título="' + String(titulo || '') + '", Referência="' + String(ref || '') + '", Instrumentos="' + String(instrumentos || '') + '".\n' +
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
            { inline_data: { mime_type: String(mimeType || 'audio/webm').split(';')[0], data: base64 } }
          ]
        }],
        generationConfig: { temperature: 0.4 }
      })
    });

    if (!resp.ok) {
      return res.status(502).json({ ok: false, error: 'Erro na API do Gemini (' + resp.status + '). Verifique a chave, o modelo ou o formato do áudio.' });
    }

    const jsonResp = await resp.json();
    const parecer = (jsonResp.candidates && jsonResp.candidates[0] && jsonResp.candidates[0].content && jsonResp.candidates[0].content.parts[0])
      ? String(jsonResp.candidates[0].content.parts[0].text || '').trim()
      : '';
    if (!parecer) {
      return res.status(502).json({ ok: false, error: 'A API não retornou texto de análise para este áudio.' });
    }

    if (idAudio) {
      const refDoc = db.collection('audios').doc(String(idAudio));
      const snap = await refDoc.get();
      if (snap.exists && snap.data().ownerId === req.user.uid) {
        await refDoc.update({ analiseIa: parecer, updatedAt: Date.now() });
      }
    }

    res.json({ ok: true, data: { parecer: parecer } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Erro ao analisar áudio.' });
  }
});

app.use(express.static(__dirname, { index: 'index.html' }));

const PORT = process.env.PORT || 8080;
app.listen(PORT, function() {
  console.log('Coach Musical Cloud Run server listening on port ' + PORT);
});
