import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const EMAIL_AUTORIZADO = 'jsena89@gmail.com';
const SCHEMA_VERSION_ATUAL = '12.0';
const GEMINI_MODEL_PADRAO = 'gemini-3.8-flash';

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

const firebaseConfig = await fetch('./firebase-applet-config.json').then(function(r) {
  if (!r.ok) throw new Error('Não foi possível carregar a configuração do aplicativo.');
  return r.json();
});

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  }, firebaseConfig.firestoreDatabaseId);
} catch (_err) {
  db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

let ACERVO_CACHE = null;

function traduzirErroFirestore(error) {
  const code = String((error && error.code) || '').toLowerCase();
  if (code.includes('permission-denied')) return 'Sem permissão para concluir esta operação.';
  if (code.includes('unauthenticated')) return 'Sessão expirada. Faça login novamente.';
  if (code.includes('unavailable') || code.includes('network')) return 'Sem conexão com o servidor. Os dados serão sincronizados quando a internet voltar.';
  if (code.includes('deadline-exceeded')) return 'A conexão demorou mais que o esperado. Tente novamente.';
  if (code.includes('resource-exhausted')) return 'Limite temporário de uso atingido. Tente novamente em instantes.';
  if (code.includes('invalid-argument')) return 'Algum campo informado está fora do formato esperado.';
  return 'Não foi possível concluir a operação no banco de dados. Tente novamente.';
}

function handleFirestoreError(error, operationType, path) {
  console.error('Firestore Error:', {
    operationType: operationType,
    path: path,
    code: error && error.code ? error.code : 'unknown'
  });
  throw new Error(traduzirErroFirestore(error));
}

function exigirUsuario() {
  const u = auth.currentUser;
  if (!u) throw new Error('Sessão ausente. Faça login novamente.');
  const email = String(u.email || '').toLowerCase().trim();
  if (!u.emailVerified || email !== EMAIL_AUTORIZADO) {
    throw new Error('Acesso restrito ao proprietário.');
  }
  return u;
}

async function obterAcervoEstatico() {
  if (ACERVO_CACHE) return ACERVO_CACHE;
  const resp = await fetch('./data/acervo.json');
  if (!resp.ok) throw new Error('Falha ao carregar data/acervo.json');
  ACERVO_CACHE = await resp.json();
  return ACERVO_CACHE;
}

function gerarSlugCifraClub(texto) {
  const semPar = String(texto || '').replace(/\s*\([^)]*\)/g, '');
  const principal = semPar.split('&')[0].split('/')[0].trim();
  return principal
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function gerarLinksMusica(titulo, artista) {
  const tit = String(titulo || '').trim();
  const art = String(artista || '').trim();
  if (!tit && !art) return { cifraClub: '', spotify: '', ytMusic: '' };
  const slugArt = gerarSlugCifraClub(art);
  const slugTit = gerarSlugCifraClub(tit);
  const queryTxt = (art ? art + ' ' : '') + tit;
  return {
    cifraClub: (slugArt && slugTit)
      ? 'https://www.cifraclub.com.br/' + slugArt + '/' + slugTit + '/'
      : 'https://www.google.com/search?q=' + encodeURIComponent('site:cifraclub.com.br ' + queryTxt),
    spotify: 'https://open.spotify.com/search/' + encodeURIComponent(queryTxt),
    ytMusic: 'https://music.youtube.com/search?q=' + encodeURIComponent(queryTxt)
  };
}

function hojeIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

function formatarDataBrHoje() {
  const d = new Date();
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}

function gerarId(prefixo) {
  const d = new Date();
  const pad = function(n) { return String(n).padStart(2, '0'); };
  return prefixo + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '-' + Math.floor(Math.random() * 900 + 100);
}

async function listarColecaoUsuario(nomeCol, uid) {
  try {
    const q = query(collection(db, nomeCol), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map(function(d) { return Object.assign({ _id: d.id }, d.data()); });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, nomeCol);
  }
}

async function chamarBackendGemini(path, payload) {
  const u = exigirUsuario();
  const idToken = await u.getIdToken();
  const resp = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + idToken
    },
    body: JSON.stringify(payload || {})
  });
  const json = await resp.json().catch(function() { return null; });
  if (!resp.ok || !json || json.ok !== true) {
    throw new Error((json && json.error) ? json.error : ('Erro HTTP ' + resp.status));
  }
  return json.data;
}

// ==================== MAPPERS (FIRESTORE <-> FORMATO APP v12.0) ====================
function mapPlanoParaApp(d) {
  return {
    'Dia da Semana': d.dia || '',
    'Instrumento Principal': d.principal || '',
    'Instrumento Secundário': d.secundario || '',
    'Tipo de Sessão': d.tipo || '',
    'Setup Padrão': d.setup || '',
    'Foco Bloco 5 min': d.foco1 || '',
    'Foco Bloco 15 min': d.foco2 || '',
    'Foco Bloco 10 min': d.foco3 || ''
  };
}

function mapInstrumentoParaApp(d) {
  return {
    'Nome': d.nome || '',
    'Ativo': d.ativo || 'Sim',
    'Equipamento Padrão': d.equipamento || '',
    'Cor no Painel': d.cor || '#facc15'
  };
}

function mapDiarioParaApp(d) {
  return {
    'ID Sessão': d.idSessao || d._id,
    'Data': d.data || '',
    'Instrumento': d.instrumento || '',
    'Minutos Praticados': String(d.minutos || 0),
    'Tipo de Registro': d.tipoRegistro || 'Rotina do Dia',
    'Sensação': d.sensacao || '',
    'ID Aula Ref': d.idAulaRef || '',
    'Música ou App Externo': d.musicaOuApp || '',
    'BPM Alcançado': d.bpm || '',
    'Anotações': d.anotacoes || ''
  };
}

function mapTimbreParaApp(d) {
  return {
    'ID Timbre': d.idTimbre || d._id,
    'Nome do Preset': d.nome || '',
    'Instrumento': d.instrumento || '',
    'Equipamento Principal': d.equipamento || '',
    'Número do Patch ou Kit': d.patch || '',
    'Cadeia de Sinal': d.cadeia || '',
    'Ajustes Chave': d.ajustes || '',
    'Posição do Microfone': d.microfone || '',
    'Estilo de Uso': d.estilo || '',
    'Observações': d.observacoes || '',
    'Favorito': d.favorito || 'Não'
  };
}

function mapMusicaParaApp(d) {
  return {
    'ID Música': d.idMusica || d._id,
    'Título': d.titulo || '',
    'Artista': d.artista || '',
    'Tonalidade': d.tonalidade || '',
    'BPM': d.bpm || '',
    'Status Guitarra': d.statusGuitarra || 'Não iniciado',
    'Status Violão': d.statusViolao || 'Não iniciado',
    'Status Piano': d.statusPiano || 'Não iniciado',
    'Status Bateria': d.statusBateria || 'Não iniciado',
    'Status Voz': d.statusVoz || 'Não iniciado',
    'Link Cifra Drive': d.linkCifraDrive || '',
    'Link Referência': d.linkRef || '',
    'Notas de Arranjo': d.notas || '',
    'Status Baixo': d.statusBaixo || 'Não iniciado',
    'Estilo': d.estilo || '',
    'Lista Repertório': d.listaRepertorio || 'Banda de Rock',
    'BPM Atual': d.bpmAtual || d.bpm || '',
    'Tom Prática': d.tomPratica || d.tonalidade || '',
    'Capo': d.capo || '',
    'Link Cifra Club': d.linkCifraClub || '',
    'Link Spotify': d.linkSpotify || '',
    'Link YT Music': d.linkYtMusic || '',
    'Cifra Texto': d.cifraTexto || '',
    'Mem Nivel': typeof d.memNivel === 'number' ? d.memNivel : 0,
    'Mem Ultima Vez': d.memUltimaVez || '',
    'Mem Intervalo Dias': typeof d.memIntervaloDias === 'number' ? d.memIntervaloDias : 0,
    'Mem Passadas': typeof d.memPassadas === 'number' ? d.memPassadas : 0,
    'Mem Costuras': typeof d.memCosturas === 'number' ? d.memCosturas : 0,
    'Mem Steps': d.memSteps || '000'
  };
}

function mapSetlistParaApp(d) {
  return {
    idSetlist: d.idSetlist || d._id,
    nome: d.nome || 'Setlist',
    descricao: d.descricao || '',
    musicasIds: Array.isArray(d.musicasIds) ? d.musicasIds : [],
    createdAt: d.createdAt || 0,
    updatedAt: d.updatedAt || 0
  };
}

function mapAudioParaApp(d) {
  return {
    'ID Áudio': d.idAudio || d._id,
    'Data da Gravação': d.data || '',
    'Título do Take': d.titulo || '',
    'Instrumentos Usados': d.instrumentos || '',
    'Tipo de Vínculo': d.tipoVinculo || 'Gravação Livre',
    'ID Referência': d.idReferencia || '',
    'Drive File ID': d.driveFileId || '',
    'Link Drive': d.linkDrive || '',
    'Duração em Segundos': d.duracao || '',
    'Reflexão de Evolução': d.reflexao || '',
    'Análise Vocal IA': d.analiseIa || ''
  };
}

function mapDesafioParaApp(d) {
  return {
    _row: d.idDesafio || d._id,
    'Mês Ano': d.mesAno || '',
    'Título do Desafio': d.titulo || '',
    'Descrição da Meta': d.descricao || '',
    'Instrumentos Previstos': d.instrumentos || '',
    'Status': d.status || 'Em andamento',
    'ID Áudio Final': d.idAudioFinal || '',
    'Aprendizados': d.aprendizados || ''
  };
}

function mapAulaBaseParaApp(row) {
  return {
    'ID Aula': String(row[0] || ''),
    'Instrumento': String(row[1] || ''),
    'Nível': String(row[2] || ''),
    'Ordem do Bloco': String(row[3] || ''),
    'Categoria': String(row[4] || ''),
    'Título': String(row[5] || ''),
    'Resumo do Objetivo': String(row[6] || ''),
    'Conteúdo Texto': String(row[7] || ''),
    'Tipo Visual SVG': String(row[8] || 'Nenhum'),
    'Dados SVG JSON': String(row[9] || ''),
    'Obrigatório para Progresso': String(row[10] || 'Não'),
    'Concluído': String(row[11] || 'Não'),
    'Data de Conclusão': String(row[12] || ''),
    'Origem': String(row[13] || 'Manual'),
    'Link Anexo Drive': String(row[14] || ''),
    'BPM Sugerido': String(row[15] || '')
  };
}

function mapAulaDocParaApp(d) {
  return {
    'ID Aula': d.idAula || d._id,
    'Instrumento': d.instrumento || 'Guitarra',
    'Nível': d.nivel || 'Básico',
    'Ordem do Bloco': d.ordem || '99',
    'Categoria': d.categoria || 'Prática',
    'Título': d.titulo || 'Nova aula',
    'Resumo do Objetivo': d.resumo || '',
    'Conteúdo Texto': d.conteudo || '',
    'Tipo Visual SVG': d.tipoSvg || 'Nenhum',
    'Dados SVG JSON': d.dadosSvg || '',
    'Obrigatório para Progresso': d.obrigatorio || 'Não',
    'Concluído': d.concluido || 'Não',
    'Data de Conclusão': d.dataConclusao || '',
    'Origem': d.origem || 'Manual',
    'Link Anexo Drive': d.linkDrive || '',
    'BPM Sugerido': d.bpm || ''
  };
}

function mapImprovisoBaseParaApp(row) {
  return {
    'ID Improviso': String(row[0] || ''),
    'Nível': String(row[1] || ''),
    'Estilo': String(row[2] || ''),
    'Progressão em Graus': String(row[3] || ''),
    'Escala Sugerida': String(row[4] || ''),
    'Compasso': String(row[5] || '4/4'),
    'BPM Mínimo': String(row[6] || '80'),
    'BPM Máximo': String(row[7] || '120'),
    'Dica Prática': String(row[8] || '')
  };
}

async function montarBibliotecaMesclada(uid) {
  const [acervoData, customDocs] = await Promise.all([
    obterAcervoEstatico(),
    listarColecaoUsuario('biblioteca', uid)
  ]);

  const overrides = {};
  customDocs.forEach(function(d) {
    overrides[d.idAula || d._id] = d;
  });

  const resultado = [];
  const idsBase = {};

  (acervoData.acervo || []).forEach(function(row) {
    const base = mapAulaBaseParaApp(row);
    const id = base['ID Aula'];
    idsBase[id] = true;
    const ov = overrides[id];
    if (ov) {
      if (ov.excluida) return;
      resultado.push(Object.assign({}, base, {
        'Instrumento': ov.instrumento || base['Instrumento'],
        'Nível': ov.nivel || base['Nível'],
        'Ordem do Bloco': ov.ordem || base['Ordem do Bloco'],
        'Categoria': ov.categoria || base['Categoria'],
        'Título': ov.titulo || base['Título'],
        'Resumo do Objetivo': ov.resumo !== undefined ? ov.resumo : base['Resumo do Objetivo'],
        'Conteúdo Texto': ov.conteudo !== undefined ? ov.conteudo : base['Conteúdo Texto'],
        'Tipo Visual SVG': ov.tipoSvg !== undefined ? ov.tipoSvg : base['Tipo Visual SVG'],
        'Dados SVG JSON': ov.dadosSvg !== undefined ? ov.dadosSvg : base['Dados SVG JSON'],
        'Obrigatório para Progresso': ov.obrigatorio !== undefined ? ov.obrigatorio : base['Obrigatório para Progresso'],
        'Concluído': ov.concluido !== undefined ? ov.concluido : base['Concluído'],
        'Data de Conclusão': ov.dataConclusao !== undefined ? ov.dataConclusao : base['Data de Conclusão'],
        'Origem': ov.origem || base['Origem'],
        'BPM Sugerido': ov.bpm !== undefined ? ov.bpm : base['BPM Sugerido']
      }));
    } else {
      resultado.push(base);
    }
  });

  customDocs.forEach(function(d) {
    const id = d.idAula || d._id;
    if (!idsBase[id] && !d.excluida) {
      resultado.push(mapAulaDocParaApp(d));
    }
  });

  return resultado;
}

// ==================== SEED INICIAL NO FIRESTORE ====================
async function seedFaltantes(uid, planoExist, instExist, cfgSnap, desExist) {
  const promessas = [];
  const agora = Date.now();
  let planoOut = planoExist;
  let instOut = instExist;
  let cfgOut = cfgSnap.exists() ? cfgSnap.data() : null;
  let desOut = desExist;

  if (!planoExist.length) {
    const planoPadrao = [
      { dia: 'Segunda', principal: 'Guitarra', secundario: '', tipo: 'Prática Guiada', setup: 'Epiphone SG Special, TONEX, Zoom G1X Four', foco1: 'Aquecimento de dedos e pulso', foco2: 'Escala, riff ou aula do nível atual', foco3: 'Improviso livre com metrônomo', ordem: 1 },
      { dia: 'Terça', principal: 'Bateria', secundario: '', tipo: 'Prática Guiada', setup: 'Roland TD-07DMK, Fone Audio-Technica', foco1: 'Rudimentos simples no pad ou caixa', foco2: 'Groove, coordenação e viradas', foco3: 'Execução livre sobre andamento', ordem: 2 },
      { dia: 'Quarta', principal: 'Piano', secundario: '', tipo: 'Prática Guiada', setup: 'Wonder WR-120', foco1: 'Independência das mãos', foco2: 'Acordes, inversões e leitura de cifra', foco3: 'Improviso sobre progressão harmônica', ordem: 3 },
      { dia: 'Quinta', principal: 'Violão', secundario: 'Voz', tipo: 'Prática Combinada', setup: 'Ashland Folk, Blue YetiCaster', foco1: 'Aquecimento vocal e batida rítmica', foco2: 'Música do repertório com voz e violão', foco3: 'Interpretação e controle de dinâmica', ordem: 4 },
      { dia: 'Sexta', principal: 'GarageBand', secundario: '', tipo: 'Mini Gravação', setup: 'iMac 2017, PreSonus AudioBox USB, iRig HD 2', foco1: 'Definir andamento e timbre', foco2: 'Gravar base e camada de 30 segundos', foco3: 'Revisar áudio e salvar no Drive', ordem: 5 },
      { dia: 'Sábado', principal: 'Ukulele', secundario: 'Kalimba', tipo: 'Exploração Livre', setup: 'Ukulele Acústico, Kalimba', foco1: 'Dedilhado ou levada rítmica', foco2: 'Estudo de melodia ou nova levada', foco3: 'Improvisação livre', ordem: 6 },
      { dia: 'Domingo', principal: 'Escuta Ativa', secundario: '', tipo: 'Descanso Ativo', setup: 'Fone Logitech G Pro', foco1: 'Selecionar 2 músicas do repertório', foco2: 'Escuta analítica por instrumento', foco3: 'Registrar notas no repertório', ordem: 7 }
    ];
    planoOut = planoPadrao.map(function(item) {
      const docObj = Object.assign({ ownerId: uid, updatedAt: agora }, item);
      promessas.push(setDoc(doc(db, 'plano_semanal', uid + '_' + item.ordem), docObj));
      return docObj;
    });
  }

  if (!instExist.length) {
    const instPadrao = [
      { nome: 'Guitarra', ativo: 'Sim', equipamento: 'Epiphone SG Special + TONEX / Zoom G1X Four', cor: '#ef4444', ordem: 1 },
      { nome: 'Bateria', ativo: 'Sim', equipamento: 'Roland TD-07DMK + Audio-Technica', cor: '#f59e0b', ordem: 2 },
      { nome: 'Piano', ativo: 'Sim', equipamento: 'Wonder WR-120', cor: '#3b82f6', ordem: 3 },
      { nome: 'Violão', ativo: 'Sim', equipamento: 'Ashland Folk', cor: '#10b981', ordem: 4 },
      { nome: 'Voz', ativo: 'Sim', equipamento: 'Blue YetiCaster + AudioBox USB', cor: '#ec4899', ordem: 5 },
      { nome: 'Ukulele', ativo: 'Sim', equipamento: 'Ukulele Acústico', cor: '#8b5cf6', ordem: 6 },
      { nome: 'Kalimba', ativo: 'Sim', equipamento: 'Kalimba', cor: '#06b6d4', ordem: 7 }
    ];
    instOut = instPadrao.map(function(item) {
      const docObj = Object.assign({ ownerId: uid, updatedAt: agora }, item);
      promessas.push(setDoc(doc(db, 'instrumentos', uid + '_' + item.ordem), docObj));
      return docObj;
    });
  }

  if (!cfgOut) {
    cfgOut = {
      ownerId: uid,
      BLOCO_1_MIN: '5',
      BLOCO_2_MIN: '15',
      BLOCO_3_MIN: '10',
      GEMINI_MODEL: GEMINI_MODEL_PADRAO,
      updatedAt: agora
    };
    promessas.push(setDoc(doc(db, 'configuracoes', uid), cfgOut));
  }

  if (!desExist.length) {
    const idDes = gerarId('DES-');
    const desObj = {
      ownerId: uid,
      idDesafio: idDes,
      mesAno: hojeIso(),
      titulo: 'Gravação de 30s no GarageBand',
      descricao: 'Gravar uma base curta unindo dois instrumentos da rotina semanal',
      instrumentos: 'Guitarra, Bateria',
      status: 'Em andamento',
      idAudioFinal: '',
      aprendizados: '',
      createdAt: agora,
      updatedAt: agora
    };
    promessas.push(setDoc(doc(db, 'desafios', idDes), desObj));
    desOut = [desObj];
  }

  if (promessas.length) await Promise.all(promessas);
  return { planoDocs: planoOut, instDocs: instOut, cfg: cfgOut, desDocs: desOut };
}

// ==================== DISPATCHER DE ACOES ====================
const AUDIO_BASE64_TEMP = {};

async function executarAcao(action, payload) {
  const u = exigirUsuario();
  const uid = u.uid;
  const p = payload !== undefined && payload !== null ? payload : {};

  switch (action) {
    case 'getInitialData': {
      const [
        planoRaw,
        instRaw,
        cfgSnap,
        desRaw,
        diarioDocs,
        biblioteca,
        timbresDocs,
        repDocs,
        setlistDocs,
        audDocs,
        acervoData,
        gemStatus
      ] = await Promise.all([
        listarColecaoUsuario('plano_semanal', uid),
        listarColecaoUsuario('instrumentos', uid),
        getDoc(doc(db, 'configuracoes', uid)),
        listarColecaoUsuario('desafios', uid),
        listarColecaoUsuario('diario', uid),
        montarBibliotecaMesclada(uid),
        listarColecaoUsuario('timbres', uid),
        listarColecaoUsuario('repertorio', uid),
        listarColecaoUsuario('setlists', uid).catch(function() { return []; }),
        listarColecaoUsuario('audios', uid),
        obterAcervoEstatico(),
        chamarBackendGemini('/api/gemini/status', {}).catch(function() { return { configurada: false }; })
      ]);

      const seeded = await seedFaltantes(uid, planoRaw, instRaw, cfgSnap, desRaw);
      const cfg = seeded.cfg || {};
      const configuracoes = {
        BLOCO_1_MIN: cfg.BLOCO_1_MIN || '5',
        BLOCO_2_MIN: cfg.BLOCO_2_MIN || '15',
        BLOCO_3_MIN: cfg.BLOCO_3_MIN || '10',
        GEMINI_MODEL: cfg.GEMINI_MODEL || GEMINI_MODEL_PADRAO
      };

      const diasSemana = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
      const hoje = new Date();
      const desafios = seeded.desDocs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapDesafioParaApp);

      return {
        schemaVersion: SCHEMA_VERSION_ATUAL,
        email: u.email,
        diaAtual: diasSemana[hoje.getDay()],
        dataFormatada: formatarDataBrHoje(),
        dataIso: hojeIso(),
        mesAnoAtual: String(hoje.getMonth() + 1).padStart(2, '0') + '/' + hoje.getFullYear(),
        mesIsoAtual: hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0'),
        planoSemanal: seeded.planoDocs.sort(function(a, b) { return (a.ordem || 0) - (b.ordem || 0); }).map(mapPlanoParaApp),
        instrumentos: seeded.instDocs.sort(function(a, b) { return (a.ordem || 0) - (b.ordem || 0); }).map(mapInstrumentoParaApp),
        configuracoes: configuracoes,
        desafios: desafios,
        desafioAtual: desafios.length ? desafios[desafios.length - 1] : null,
        diarioCompleto: diarioDocs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapDiarioParaApp),
        biblioteca: biblioteca,
        improviso: (acervoData.improvisoInicial || []).map(mapImprovisoBaseParaApp),
        timbres: timbresDocs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapTimbreParaApp),
        repertorio: repDocs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapMusicaParaApp),
        setlists: (setlistDocs || []).sort(function(a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); }).map(mapSetlistParaApp),
        audios: audDocs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapAudioParaApp),
        quizBanco: acervoData.quizBanco || [],
        geminiConfigurada: Boolean(gemStatus && gemStatus.configurada),
        geminiViaEnv: Boolean(gemStatus && gemStatus.viaEnv)
      };
    }

    case 'salvarPratica': {
      const idSessao = p.idSessao || gerarId('SES-');
      const ref = doc(db, 'diario', idSessao);
      const snap = p.idSessao ? await getDoc(ref) : null;
      const agora = Date.now();
      await setDoc(ref, {
        ownerId: uid,
        idSessao: idSessao,
        data: String(p.data || hojeIso()),
        instrumento: String(p.instrumento || ''),
        minutos: Number(p.minutos) || 0,
        tipoRegistro: String(p.tipoRegistro || 'Rotina do Dia'),
        sensacao: String(p.sensacao || ''),
        idAulaRef: String(p.idAulaRef || ''),
        musicaOuApp: String(p.musicaOuApp || ''),
        bpm: String(p.bpm || ''),
        anotacoes: String(p.anotacoes || ''),
        createdAt: (snap && snap.exists() && snap.data().createdAt) ? snap.data().createdAt : agora,
        updatedAt: agora
      });
      const docs = await listarColecaoUsuario('diario', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapDiarioParaApp);
    }

    case 'excluirPratica': {
      const id = typeof p === 'string' ? p : p.idSessao;
      if (id) await deleteDoc(doc(db, 'diario', String(id)));
      const docs = await listarColecaoUsuario('diario', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapDiarioParaApp);
    }

    case 'salvarTimbre': {
      const idTimbre = p.idTimbre || gerarId('TIM-');
      const ref = doc(db, 'timbres', idTimbre);
      const snap = p.idTimbre ? await getDoc(ref) : null;
      const existente = (snap && snap.exists()) ? snap.data() : {};
      const agora = Date.now();
      await setDoc(ref, {
        ownerId: uid,
        idTimbre: idTimbre,
        nome: String(p.nome || ''),
        instrumento: String(p.instrumento || ''),
        equipamento: String(p.equipamento || ''),
        patch: String(p.patch || ''),
        cadeia: String(p.cadeia || ''),
        ajustes: String(p.ajustes || ''),
        microfone: String(p.microfone || ''),
        estilo: String(p.estilo || ''),
        observacoes: String(p.observacoes || ''),
        favorito: p.favorito !== undefined ? (p.favorito === 'Sim' ? 'Sim' : 'Não') : (existente.favorito || 'Não'),
        createdAt: existente.createdAt || agora,
        updatedAt: agora
      });
      const docs = await listarColecaoUsuario('timbres', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapTimbreParaApp);
    }

    case 'alternarFavoritoTimbre': {
      const val = p.favorito ? 'Sim' : 'Não';
      await updateDoc(doc(db, 'timbres', String(p.idTimbre)), { favorito: val, updatedAt: Date.now() });
      return { ok: true, favorito: val };
    }

    case 'excluirTimbre': {
      const id = typeof p === 'string' ? p : p.idTimbre;
      if (id) await deleteDoc(doc(db, 'timbres', String(id)));
      const docs = await listarColecaoUsuario('timbres', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapTimbreParaApp);
    }

    case 'salvarMusicaRepertorio': {
      const idMusica = p.idMusica || gerarId('MUS-');
      const ref = doc(db, 'repertorio', idMusica);
      const snap = p.idMusica ? await getDoc(ref) : null;
      const ex = (snap && snap.exists()) ? snap.data() : {};
      const autoLinks = gerarLinksMusica(p.titulo, p.artista);
      const agora = Date.now();
      await setDoc(ref, {
        ownerId: uid,
        idMusica: idMusica,
        titulo: String(p.titulo || ''),
        artista: String(p.artista || ''),
        tonalidade: String(p.tonalidade || ''),
        bpm: String(p.bpm || ''),
        statusGuitarra: String(p.statusGuitarra || ex.statusGuitarra || 'Não iniciado'),
        statusViolao: String(p.statusViolao || ex.statusViolao || 'Não iniciado'),
        statusPiano: String(p.statusPiano || ex.statusPiano || 'Não iniciado'),
        statusBateria: String(p.statusBateria || ex.statusBateria || 'Não iniciado'),
        statusVoz: String(p.statusVoz || ex.statusVoz || 'Não iniciado'),
        statusBaixo: String(p.statusBaixo || ex.statusBaixo || 'Não iniciado'),
        linkCifraDrive: String(p.linkCifra !== undefined ? p.linkCifra : (ex.linkCifraDrive || '')),
        linkRef: String(p.linkRef !== undefined ? p.linkRef : (ex.linkRef || '')),
        notas: String(p.notas !== undefined ? p.notas : (ex.notas || '')),
        estilo: String(p.estilo || ''),
        listaRepertorio: String(p.listaRepertorio || 'Banda de Rock'),
        bpmAtual: String(p.bpmAtual || p.bpm || ''),
        tomPratica: String(p.tomPratica !== undefined ? p.tomPratica : (ex.tomPratica || p.tonalidade || '')),
        capo: String(p.capo !== undefined ? p.capo : (ex.capo || '')),
        linkCifraClub: String((p.linkCifraClub && String(p.linkCifraClub).trim()) ? p.linkCifraClub : autoLinks.cifraClub),
        linkSpotify: String((p.linkSpotify && String(p.linkSpotify).trim()) ? p.linkSpotify : autoLinks.spotify),
        linkYtMusic: String((p.linkYtMusic && String(p.linkYtMusic).trim()) ? p.linkYtMusic : autoLinks.ytMusic),
        cifraTexto: String(p.cifraTexto !== undefined ? p.cifraTexto : (ex.cifraTexto || '')).slice(0, 16000),
        memNivel: typeof ex.memNivel === 'number' ? ex.memNivel : 0,
        memUltimaVez: String(ex.memUltimaVez || '').slice(0, 20),
        memIntervaloDias: typeof ex.memIntervaloDias === 'number' ? ex.memIntervaloDias : 0,
        memPassadas: typeof ex.memPassadas === 'number' ? ex.memPassadas : 0,
        memCosturas: typeof ex.memCosturas === 'number' ? ex.memCosturas : 0,
        memSteps: String(ex.memSteps || '000').slice(0, 10),
        createdAt: ex.createdAt || agora,
        updatedAt: agora
      });
      const docs = await listarColecaoUsuario('repertorio', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapMusicaParaApp);
    }

    case 'excluirMusicaRepertorio': {
      const id = typeof p === 'string' ? p : p.idMusica;
      if (id) await deleteDoc(doc(db, 'repertorio', String(id)));
      const docs = await listarColecaoUsuario('repertorio', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapMusicaParaApp);
    }

    case 'atualizarStatusMusica': {
      const mapaCol = {
        'Status Guitarra': 'statusGuitarra',
        'Status Violão': 'statusViolao',
        'Status Piano': 'statusPiano',
        'Status Bateria': 'statusBateria',
        'Status Voz': 'statusVoz',
        'Status Baixo': 'statusBaixo',
        'BPM Atual': 'bpmAtual',
        'Tonalidade': 'tonalidade'
      };
      const campo = mapaCol[p.colunaNome];
      if (!campo) throw new Error('Coluna não suportada: ' + p.colunaNome);
      const upd = { updatedAt: Date.now() };
      upd[campo] = String(p.novoStatus || '');
      await updateDoc(doc(db, 'repertorio', String(p.idMusica)), upd);
      return { ok: true };
    }

    case 'atualizarTomCapoMusica': {
      await updateDoc(doc(db, 'repertorio', String(p.idMusica)), {
        tomPratica: String(p.tomPratica || ''),
        capo: String(p.capo || ''),
        updatedAt: Date.now()
      });
      const docs = await listarColecaoUsuario('repertorio', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapMusicaParaApp);
    }

    case 'sincronizarLinksRepertorio': {
      const docs = await listarColecaoUsuario('repertorio', uid);
      await Promise.all(docs.map(function(m) {
        const auto = gerarLinksMusica(m.titulo, m.artista);
        if (!m.linkCifraClub || !m.linkSpotify || !m.linkYtMusic) {
          return updateDoc(doc(db, 'repertorio', m._id), {
            linkCifraClub: m.linkCifraClub || auto.cifraClub,
            linkSpotify: m.linkSpotify || auto.spotify,
            linkYtMusic: m.linkYtMusic || auto.ytMusic,
            updatedAt: Date.now()
          });
        }
        return Promise.resolve();
      }));
      const atualizados = await listarColecaoUsuario('repertorio', uid);
      return atualizados.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapMusicaParaApp);
    }

    case 'uploadCifraDrive': {
      throw new Error('No modo Cloud Run/Firestore, cole o link da cifra PDF no campo Link de Referência da música.');
    }

    case 'removerCifraMusica': {
      const id = typeof p === 'string' ? p : p.idMusica;
      await updateDoc(doc(db, 'repertorio', String(id)), { linkCifraDrive: '', updatedAt: Date.now() });
      const docs = await listarColecaoUsuario('repertorio', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapMusicaParaApp);
    }

    case 'salvarAulaGemini':
    case 'salvarAulaBiblioteca': {
      const origem = action === 'salvarAulaGemini' ? 'Gemini' : (p.origem || 'Manual');
      const idAula = p.idAula || gerarId(origem === 'Gemini' ? 'GEM-' : 'MAN-');
      const ref = doc(db, 'biblioteca', idAula);
      const snap = await getDoc(ref);
      const ex = snap.exists() ? snap.data() : {};
      await setDoc(ref, {
        ownerId: uid,
        idAula: idAula,
        instrumento: String(p.instrumento || ex.instrumento || 'Guitarra'),
        nivel: String(p.nivel || ex.nivel || 'Básico'),
        ordem: String(p.ordem || ex.ordem || '99'),
        categoria: String(p.categoria || ex.categoria || 'Prática'),
        titulo: String(p.titulo || ex.titulo || 'Nova aula'),
        resumo: String(p.resumo !== undefined ? p.resumo : (ex.resumo || '')),
        conteudo: String(p.conteudo !== undefined ? p.conteudo : (ex.conteudo || '')),
        tipoSvg: String(p.tipoSvg !== undefined ? p.tipoSvg : (ex.tipoSvg || 'Nenhum')),
        dadosSvg: String(p.dadosSvg !== undefined ? p.dadosSvg : (ex.dadosSvg || '')),
        obrigatorio: String(p.obrigatorio !== undefined ? p.obrigatorio : (ex.obrigatorio || 'Não')),
        concluido: String(ex.concluido || 'Não'),
        dataConclusao: String(ex.dataConclusao || ''),
        origem: String(origem),
        linkDrive: String(ex.linkDrive || ''),
        bpm: String(p.bpm !== undefined ? p.bpm : (ex.bpm || '')),
        excluida: false,
        updatedAt: Date.now()
      });
      return montarBibliotecaMesclada(uid);
    }

    case 'excluirAulaBiblioteca': {
      const idAula = typeof p === 'string' ? p : p.idAula;
      const acervoData = await obterAcervoEstatico();
      const ehBase = (acervoData.acervo || []).some(function(r) { return String(r[0]) === String(idAula); });
      if (ehBase) {
        await setDoc(doc(db, 'biblioteca', String(idAula)), {
          ownerId: uid,
          idAula: String(idAula),
          excluida: true,
          updatedAt: Date.now()
        }, { merge: true });
      } else {
        await deleteDoc(doc(db, 'biblioteca', String(idAula)));
      }
      return montarBibliotecaMesclada(uid);
    }

    case 'alternarConclusaoAula': {
      const statusTexto = p.concluido ? 'Sim' : 'Não';
      const dataConclusao = p.concluido ? hojeIso() : '';
      const idAula = String(p.idAula);
      const ref = doc(db, 'biblioteca', idAula);
      const snap = await getDoc(ref);
      const ex = snap.exists() ? snap.data() : {};
      await setDoc(ref, Object.assign({
        ownerId: uid,
        idAula: idAula
      }, ex, {
        concluido: statusTexto,
        dataConclusao: dataConclusao,
        updatedAt: Date.now()
      }));
      return { idAula: idAula, concluido: statusTexto, dataConclusao: dataConclusao };
    }

    case 'uploadAudioDrive': {
      const idAudio = gerarId('AUD-');
      const agora = Date.now();
      if (p.base64) {
        AUDIO_BASE64_TEMP[idAudio] = { base64: p.base64, mimeType: p.mimeType || 'audio/webm' };
      }
      await setDoc(doc(db, 'audios', idAudio), {
        ownerId: uid,
        idAudio: idAudio,
        data: String(p.data || hojeIso()),
        titulo: String(p.titulo || p.fileName || 'Gravação sem título'),
        instrumentos: String(p.instrumentos || ''),
        tipoVinculo: String(p.tipoVinculo || 'Gravação Livre'),
        idReferencia: String(p.idReferencia || ''),
        driveFileId: p.base64 ? ('LOCAL-' + idAudio) : '',
        linkDrive: '',
        duracao: String(p.duracao || ''),
        reflexao: String(p.reflexao || ''),
        analiseIa: '',
        createdAt: agora,
        updatedAt: agora
      });
      const docs = await listarColecaoUsuario('audios', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapAudioParaApp);
    }

    case 'atualizarAudio': {
      const ref = doc(db, 'audios', String(p.idAudio));
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Registro de áudio não encontrado.');
      const ex = snap.data();
      await setDoc(ref, Object.assign({}, ex, {
        data: String(p.data || ex.data),
        titulo: String(p.titulo || ex.titulo),
        instrumentos: String(p.instrumentos !== undefined ? p.instrumentos : ex.instrumentos),
        tipoVinculo: String(p.tipoVinculo || ex.tipoVinculo),
        idReferencia: String(p.idReferencia !== undefined ? p.idReferencia : ex.idReferencia),
        reflexao: String(p.reflexao !== undefined ? p.reflexao : ex.reflexao),
        analiseIa: String(p.analiseIa !== undefined ? p.analiseIa : ex.analiseIa),
        updatedAt: Date.now()
      }));
      const docs = await listarColecaoUsuario('audios', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapAudioParaApp);
    }

    case 'excluirAudio': {
      const id = typeof p === 'string' ? p : p.idAudio;
      delete AUDIO_BASE64_TEMP[id];
      if (id) await deleteDoc(doc(db, 'audios', String(id)));
      const docs = await listarColecaoUsuario('audios', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapAudioParaApp);
    }

    case 'analisarAudioGemini': {
      const idAudio = typeof p === 'string' ? p : p.idAudio;
      const localAudio = AUDIO_BASE64_TEMP[idAudio];
      if (!localAudio || !localAudio.base64) {
        throw new Error('Grave ou envie um novo take nesta sessão para rodar a Análise Vocal IA.');
      }
      const snap = await getDoc(doc(db, 'audios', String(idAudio)));
      const meta = snap.exists() ? snap.data() : {};
      await chamarBackendGemini('/api/gemini/analise-audio', {
        idAudio: idAudio,
        base64: localAudio.base64,
        mimeType: localAudio.mimeType,
        titulo: meta.titulo || '',
        ref: meta.idReferencia || '',
        instrumentos: meta.instrumentos || ''
      });
      const docs = await listarColecaoUsuario('audios', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapAudioParaApp);
    }

    case 'salvarConfigBlocos': {
      const ref = doc(db, 'configuracoes', uid);
      const snap = await getDoc(ref);
      const ex = snap.exists() ? snap.data() : {};
      const mapa = {
        BLOCO_1_MIN: String(Math.max(1, Number(p.b1) || 5)),
        BLOCO_2_MIN: String(Math.max(1, Number(p.b2) || 15)),
        BLOCO_3_MIN: String(Math.max(1, Number(p.b3) || 10))
      };
      await setDoc(ref, Object.assign({ ownerId: uid, GEMINI_MODEL: GEMINI_MODEL_PADRAO }, ex, mapa, { updatedAt: Date.now() }));
      return mapa;
    }

    case 'salvarDesafioMensal': {
      const idDesafio = (!p.novo && p.rowIndex) ? String(p.rowIndex) : gerarId('DES-');
      const ref = doc(db, 'desafios', idDesafio);
      const snap = (!p.novo && p.rowIndex) ? await getDoc(ref) : null;
      const agora = Date.now();
      await setDoc(ref, {
        ownerId: uid,
        idDesafio: idDesafio,
        mesAno: String(p.mesAno || hojeIso()),
        titulo: String(p.titulo || ''),
        descricao: String(p.descricao || ''),
        instrumentos: String(p.instrumentos || ''),
        status: String(p.status || 'Em andamento'),
        idAudioFinal: String(p.idAudioFinal || ''),
        aprendizados: String(p.aprendizados || ''),
        createdAt: (snap && snap.exists() && snap.data().createdAt) ? snap.data().createdAt : agora,
        updatedAt: agora
      });
      const docs = await listarColecaoUsuario('desafios', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapDesafioParaApp);
    }

    case 'excluirDesafioMensal': {
      const id = (typeof p === 'string' || typeof p === 'number') ? String(p) : String(p.rowIndex || '');
      if (id) await deleteDoc(doc(db, 'desafios', id));
      const docs = await listarColecaoUsuario('desafios', uid);
      return docs.sort(function(a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(mapDesafioParaApp);
    }

    case 'salvarPlanoDia': {
      const diasOrdem = { 'Segunda': 1, 'Terça': 2, 'Quarta': 3, 'Quinta': 4, 'Sexta': 5, 'Sábado': 6, 'Domingo': 7 };
      const ordem = diasOrdem[p.dia] || 9;
      await setDoc(doc(db, 'plano_semanal', uid + '_' + ordem), {
        ownerId: uid,
        dia: String(p.dia || ''),
        principal: String(p.principal || ''),
        secundario: String(p.secundario || ''),
        tipo: String(p.tipo || ''),
        setup: String(p.setup || ''),
        foco1: String(p.foco1 || ''),
        foco2: String(p.foco2 || ''),
        foco3: String(p.foco3 || ''),
        ordem: ordem,
        updatedAt: Date.now()
      });
      const docs = await listarColecaoUsuario('plano_semanal', uid);
      return docs.sort(function(a, b) { return (a.ordem || 0) - (b.ordem || 0); }).map(mapPlanoParaApp);
    }

    case 'salvarInstrumentos': {
      const lista = Array.isArray(p) ? p : (p.lista || []);
      const atuais = await listarColecaoUsuario('instrumentos', uid);
      await Promise.all(atuais.map(function(d) { return deleteDoc(doc(db, 'instrumentos', d._id)); }));
      const validos = lista.filter(function(item) { return item.nome && String(item.nome).trim() !== ''; });
      const agora = Date.now();
      await Promise.all(validos.map(function(item, idx) {
        return setDoc(doc(db, 'instrumentos', uid + '_' + (idx + 1)), {
          ownerId: uid,
          nome: String(item.nome).trim(),
          ativo: item.ativo === 'Não' ? 'Não' : 'Sim',
          equipamento: String(item.equipamento || '').trim(),
          cor: String(item.cor || '#facc15').trim(),
          ordem: idx + 1,
          updatedAt: agora
        });
      }));
      const docs = await listarColecaoUsuario('instrumentos', uid);
      return docs.sort(function(a, b) { return (a.ordem || 0) - (b.ordem || 0); }).map(mapInstrumentoParaApp);
    }

    case 'salvarModeloGemini': {
      const limpo = String(typeof p === 'string' ? p : (p.modelo || '')).trim() || GEMINI_MODEL_PADRAO;
      const ref = doc(db, 'configuracoes', uid);
      const snap = await getDoc(ref);
      const ex = snap.exists() ? snap.data() : {};
      await setDoc(ref, Object.assign({ ownerId: uid, BLOCO_1_MIN: '5', BLOCO_2_MIN: '15', BLOCO_3_MIN: '10' }, ex, {
        GEMINI_MODEL: limpo,
        updatedAt: Date.now()
      }));
      return { modelo: limpo };
    }

    case 'salvarChaveGemini': {
      const apiKey = typeof p === 'string' ? p : (p.apiKey || '');
      return chamarBackendGemini('/api/gemini/chave', { apiKey: apiKey });
    }

    case 'consultarCoachGemini': {
      return chamarBackendGemini('/api/gemini/coach', p);
    }

    case 'salvarCifraMusica': {
      const id = String(p.idMusica || '');
      if (!id) throw new Error('Música não informada.');
      const texto = String(p.cifraTexto || '').slice(0, 16000);
      await updateDoc(doc(db, 'repertorio', id), {
        cifraTexto: texto,
        updatedAt: Date.now()
      });
      return { ok: true, idMusica: id, cifraTexto: texto };
    }

    case 'salvarMemorizacaoMusica': {
      const id = String(p.idMusica || '');
      if (!id) throw new Error('Música não informada.');
      const upd = {
        memNivel: Math.max(0, Math.min(4, Math.round(Number(p.memNivel) || 0))),
        memUltimaVez: String(p.memUltimaVez || '').slice(0, 20),
        memIntervaloDias: Math.max(0, Math.min(365, Math.round(Number(p.memIntervaloDias) || 0))),
        memPassadas: Math.max(0, Math.min(999, Math.round(Number(p.memPassadas) || 0))),
        memCosturas: Math.max(0, Math.min(5, Math.round(Number(p.memCosturas) || 0))),
        memSteps: String(p.memSteps || '000').slice(0, 10),
        updatedAt: Date.now()
      };
      await updateDoc(doc(db, 'repertorio', id), upd);
      return Object.assign({ ok: true, idMusica: id }, upd);
    }

    case 'salvarSetlist': {
      const idSetlist = p.idSetlist || gerarId('SET-');
      const ref = doc(db, 'setlists', idSetlist);
      const snap = p.idSetlist ? await getDoc(ref) : null;
      const ex = (snap && snap.exists()) ? snap.data() : {};
      const agora = Date.now();
      const nomeLimpo = String(p.nome || '').trim().slice(0, 150);
      if (!nomeLimpo) throw new Error('Informe o nome do setlist.');
      const musicasIds = Array.isArray(p.musicasIds)
        ? p.musicasIds.map(function(x) { return String(x); }).filter(Boolean).slice(0, 100)
        : [];
      await setDoc(ref, {
        ownerId: uid,
        idSetlist: idSetlist,
        nome: nomeLimpo,
        descricao: String(p.descricao || '').trim().slice(0, 500),
        musicasIds: musicasIds,
        createdAt: ex.createdAt || agora,
        updatedAt: agora
      });
      const docs = await listarColecaoUsuario('setlists', uid);
      return docs.sort(function(a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); }).map(mapSetlistParaApp);
    }

    case 'excluirSetlist': {
      const id = typeof p === 'string' ? p : p.idSetlist;
      if (id) await deleteDoc(doc(db, 'setlists', String(id)));
      const docs = await listarColecaoUsuario('setlists', uid);
      return docs.sort(function(a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); }).map(mapSetlistParaApp);
    }

    case 'importarBackupXlsx': {
      const agora = Date.now();
      const ops = [];
      const resumo = { diario: 0, repertorio: 0, biblioteca: 0, timbres: 0, desafios: 0, plano: 0, instrumentos: 0 };

      // Carrega registros existentes para preservar createdAt (imutável nas regras) e cifras já salvas
      const [exDiarioList, exRepList, exDesList, exTimList] = await Promise.all([
        listarColecaoUsuario('diario', uid),
        listarColecaoUsuario('repertorio', uid),
        listarColecaoUsuario('desafios', uid),
        listarColecaoUsuario('timbres', uid)
      ]);
      const exDiario = {}; exDiarioList.forEach(function(d) { exDiario[d._id] = d; });
      const exRep = {}; exRepList.forEach(function(d) { exRep[d._id] = d; });
      const exDes = {}; exDesList.forEach(function(d) { exDes[d._id] = d; });
      const exTim = {}; exTimList.forEach(function(d) { exTim[d._id] = d; });

      async function executarEmLotes(tarefas) {
        const TAM = 25;
        for (let i = 0; i < tarefas.length; i += TAM) {
          await Promise.all(tarefas.slice(i, i + TAM).map(function(fn) { return fn(); }));
        }
      }

      if (Array.isArray(p.plano) && p.plano.length) {
        const diasOrdem = { 'Segunda': 1, 'Terça': 2, 'Quarta': 3, 'Quinta': 4, 'Sexta': 5, 'Sábado': 6, 'Domingo': 7 };
        p.plano.forEach(function(item, idx) {
          const dia = String(item.dia || '').trim();
          if (!dia) return;
          const ordem = diasOrdem[dia] || (idx + 1);
          resumo.plano++;
          ops.push(function() {
            return setDoc(doc(db, 'plano_semanal', uid + '_' + ordem), {
              ownerId: uid,
              dia: dia.slice(0, 30),
              principal: String(item.principal || '').slice(0, 60),
              secundario: String(item.secundario || '').slice(0, 60),
              tipo: String(item.tipo || '').slice(0, 60),
              setup: String(item.setup || '').slice(0, 500),
              foco1: String(item.foco1 || '').slice(0, 300),
              foco2: String(item.foco2 || '').slice(0, 300),
              foco3: String(item.foco3 || '').slice(0, 300),
              ordem: ordem,
              updatedAt: agora
            });
          });
        });
      }

      if (Array.isArray(p.instrumentos) && p.instrumentos.length) {
        p.instrumentos.forEach(function(item, idx) {
          const nome = String(item.nome || '').trim();
          if (!nome) return;
          resumo.instrumentos++;
          ops.push(function() {
            return setDoc(doc(db, 'instrumentos', uid + '_' + (idx + 1)), {
              ownerId: uid,
              nome: nome.slice(0, 60),
              ativo: item.ativo === 'Não' ? 'Não' : 'Sim',
              equipamento: String(item.equipamento || '').slice(0, 300),
              cor: String(item.cor || '#facc15').slice(0, 20),
              ordem: idx + 1,
              updatedAt: agora
            });
          });
        });
      }

      if (Array.isArray(p.diario) && p.diario.length) {
        p.diario.forEach(function(item, idx) {
          const idSessao = String(item.idSessao || gerarId('SES-')).replace(/[\/]/g, '-').slice(0, 80);
          const prev = exDiario[idSessao];
          resumo.diario++;
          ops.push(function() {
            return setDoc(doc(db, 'diario', idSessao), {
              ownerId: uid,
              idSessao: idSessao,
              data: String(item.data || hojeIso()).slice(0, 20),
              instrumento: String(item.instrumento || 'Guitarra').slice(0, 60),
              minutos: Math.max(0, Math.min(1440, Number(item.minutos) || 0)),
              tipoRegistro: String(item.tipoRegistro || 'Rotina do Dia').slice(0, 60),
              sensacao: String(item.sensacao || '').slice(0, 40),
              idAulaRef: String(item.idAulaRef || '').slice(0, 80),
              musicaOuApp: String(item.musicaOuApp || '').slice(0, 300),
              bpm: String(item.bpm || '').slice(0, 20),
              anotacoes: String(item.anotacoes || '').slice(0, 4000),
              createdAt: (prev && typeof prev.createdAt === 'number') ? prev.createdAt : (agora + idx),
              updatedAt: agora
            });
          });
        });
      }

      if (Array.isArray(p.repertorio) && p.repertorio.length) {
        p.repertorio.forEach(function(m, idx) {
          const titulo = String(m.titulo || '').trim();
          if (!titulo) return;
          const idMusica = String(m.idMusica || ('MUS-IMP-' + (idx + 1))).replace(/[\/]/g, '-').slice(0, 80);
          const prev = exRep[idMusica];
          const autoLinks = gerarLinksMusica(titulo, m.artista);
          resumo.repertorio++;
          ops.push(function() {
            return setDoc(doc(db, 'repertorio', idMusica), {
              ownerId: uid,
              idMusica: idMusica,
              titulo: titulo.slice(0, 200),
              artista: String(m.artista || '').slice(0, 150),
              tonalidade: String(m.tonalidade || '').slice(0, 20),
              bpm: String(m.bpm || '').slice(0, 20),
              statusGuitarra: String(m.statusGuitarra || 'Não iniciado').slice(0, 40),
              statusViolao: String(m.statusViolao || 'Não iniciado').slice(0, 40),
              statusPiano: String(m.statusPiano || 'Não iniciado').slice(0, 40),
              statusBateria: String(m.statusBateria || 'Não iniciado').slice(0, 40),
              statusVoz: String(m.statusVoz || 'Não iniciado').slice(0, 40),
              statusBaixo: String(m.statusBaixo || 'Não iniciado').slice(0, 40),
              linkCifraDrive: String(m.linkCifraDrive || '').slice(0, 1000),
              linkRef: String(m.linkRef || '').slice(0, 1000),
              notas: String(m.notas || '').slice(0, 4000),
              estilo: String(m.estilo || '').slice(0, 80),
              listaRepertorio: String(m.listaRepertorio || 'Banda de Rock').slice(0, 100),
              bpmAtual: String(m.bpmAtual || m.bpm || '').slice(0, 20),
              tomPratica: String(m.tomPratica || m.tonalidade || '').slice(0, 20),
              capo: String(m.capo || '').slice(0, 80),
              linkCifraClub: String(m.linkCifraClub || autoLinks.cifraClub).slice(0, 1000),
              linkSpotify: String(m.linkSpotify || autoLinks.spotify).slice(0, 1000),
              linkYtMusic: String(m.linkYtMusic || autoLinks.ytMusic).slice(0, 1000),
              cifraTexto: (prev && prev.cifraTexto) ? String(prev.cifraTexto).slice(0, 16000) : '',
              memNivel: (prev && typeof prev.memNivel === 'number') ? prev.memNivel : 0,
              memUltimaVez: (prev && prev.memUltimaVez) ? String(prev.memUltimaVez).slice(0, 20) : '',
              memIntervaloDias: (prev && typeof prev.memIntervaloDias === 'number') ? prev.memIntervaloDias : 0,
              memPassadas: (prev && typeof prev.memPassadas === 'number') ? prev.memPassadas : 0,
              memCosturas: (prev && typeof prev.memCosturas === 'number') ? prev.memCosturas : 0,
              memSteps: (prev && prev.memSteps) ? String(prev.memSteps).slice(0, 10) : '000',
              createdAt: (prev && typeof prev.createdAt === 'number') ? prev.createdAt : (agora + idx),
              updatedAt: agora
            });
          });
        });
      }

      if (Array.isArray(p.desafios) && p.desafios.length) {
        p.desafios.forEach(function(d, idx) {
          const titulo = String(d.titulo || '').trim();
          if (!titulo) return;
          const idDesafio = String(d.idDesafio || ('DES-IMP-' + (idx + 1))).replace(/[\/]/g, '-').slice(0, 80);
          const prev = exDes[idDesafio];
          resumo.desafios++;
          ops.push(function() {
            return setDoc(doc(db, 'desafios', idDesafio), {
              ownerId: uid,
              idDesafio: idDesafio,
              mesAno: String(d.mesAno || hojeIso()).slice(0, 20),
              titulo: titulo.slice(0, 200),
              descricao: String(d.descricao || '').slice(0, 2000),
              instrumentos: String(d.instrumentos || '').slice(0, 200),
              status: String(d.status || 'Em andamento').slice(0, 40),
              idAudioFinal: String(d.idAudioFinal || '').slice(0, 80),
              aprendizados: String(d.aprendizados || '').slice(0, 4000),
              createdAt: (prev && typeof prev.createdAt === 'number') ? prev.createdAt : (agora + idx),
              updatedAt: agora
            });
          });
        });
      }

      if (Array.isArray(p.timbres) && p.timbres.length) {
        p.timbres.forEach(function(t, idx) {
          const nome = String(t.nome || '').trim();
          if (!nome) return;
          const idTimbre = String(t.idTimbre || ('TIM-IMP-' + (idx + 1))).replace(/[\/]/g, '-').slice(0, 80);
          const prev = exTim[idTimbre];
          resumo.timbres++;
          ops.push(function() {
            return setDoc(doc(db, 'timbres', idTimbre), {
              ownerId: uid,
              idTimbre: idTimbre,
              nome: nome.slice(0, 150),
              instrumento: String(t.instrumento || '').slice(0, 60),
              equipamento: String(t.equipamento || '').slice(0, 150),
              patch: String(t.patch || '').slice(0, 100),
              cadeia: String(t.cadeia || '').slice(0, 500),
              ajustes: String(t.ajustes || '').slice(0, 4000),
              microfone: String(t.microfone || '').slice(0, 150),
              estilo: String(t.estilo || '').slice(0, 80),
              observacoes: String(t.observacoes || '').slice(0, 2000),
              favorito: t.favorito === 'Sim' ? 'Sim' : 'Não',
              createdAt: (prev && typeof prev.createdAt === 'number') ? prev.createdAt : (agora + idx),
              updatedAt: agora
            });
          });
        });
      }

      if (Array.isArray(p.biblioteca) && p.biblioteca.length) {
        p.biblioteca.forEach(function(a) {
          const idAula = String(a.idAula || '').replace(/[\/]/g, '-').slice(0, 80);
          if (!idAula) return;
          resumo.biblioteca++;
          ops.push(function() {
            return setDoc(doc(db, 'biblioteca', idAula), {
              ownerId: uid,
              idAula: idAula,
              instrumento: String(a.instrumento || 'Guitarra').slice(0, 60),
              nivel: String(a.nivel || 'Básico').slice(0, 40),
              ordem: String(a.ordem || '99').slice(0, 20),
              categoria: String(a.categoria || 'Prática').slice(0, 60),
              titulo: String(a.titulo || 'Aula').slice(0, 200),
              resumo: String(a.resumo || '').slice(0, 500),
              conteudo: String(a.conteudo || '').slice(0, 8000),
              tipoSvg: String(a.tipoSvg || 'Nenhum').slice(0, 60),
              dadosSvg: String(a.dadosSvg || '').slice(0, 4000),
              obrigatorio: String(a.obrigatorio || 'Não').slice(0, 10),
              concluido: String(a.concluido || 'Não').slice(0, 10),
              dataConclusao: String(a.dataConclusao || '').slice(0, 20),
              origem: String(a.origem || 'Manual').slice(0, 40),
              linkDrive: String(a.linkDrive || '').slice(0, 1000),
              bpm: String(a.bpm || '').slice(0, 20),
              excluida: false,
              updatedAt: agora
            });
          });
        });
      }

      await executarEmLotes(ops);
      return { resumo: resumo };
    }

    case 'revogarTodasSessoes': {
      await signOut(auth);
      return { revogadas: true };
    }

    default:
      throw new Error('Ação não reconhecida: ' + action);
  }
}

async function entrarComGoogle() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  const u = cred.user;
  const email = String(u.email || '').toLowerCase().trim();
  if (!u.emailVerified || email !== EMAIL_AUTORIZADO) {
    await signOut(auth);
    throw new Error('Conta não autorizada para acessar este aplicativo.');
  }
  return u;
}

async function sair() {
  await signOut(auth);
}

function iniciarAuthListener(onAutorizado, onNaoAutenticado) {
  return onAuthStateChanged(auth, async function(user) {
    if (!user) {
      onNaoAutenticado('');
      return;
    }
    const email = String(user.email || '').toLowerCase().trim();
    if (!user.emailVerified || email !== EMAIL_AUTORIZADO) {
      await signOut(auth).catch(function() {});
      onNaoAutenticado('Conta não autorizada para acessar este aplicativo.');
      return;
    }
    onAutorizado(user);
  });
}

window.CoachFirebase = {
  entrarComGoogle: entrarComGoogle,
  sair: sair,
  iniciarAuthListener: iniciarAuthListener,
  executarAcao: executarAcao,
  obterUsuarioAtual: function() { return auth.currentUser; }
};

window.dispatchEvent(new Event('coach-firebase-ready'));
