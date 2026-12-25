const EMAIL_AUTORIZADO = 'jsena89@gmail.com';
const SCHEMA_VERSION_ATUAL = '12.0';
const GEMINI_MODEL_PADRAO = 'gemini-2.5-flash';
const SESSION_TTL_DIAS = 30;
const SESSION_TTL_SEGUNDOS = SESSION_TTL_DIAS * 24 * 60 * 60;

const ABAS_CONFIG = {
  'Plano Semanal': [
    'Dia da Semana',
    'Instrumento Principal',
    'Instrumento Secundário',
    'Tipo de Sessão',
    'Setup Padrão',
    'Foco Bloco 5 min',
    'Foco Bloco 15 min',
    'Foco Bloco 10 min'
  ],
  'Instrumentos': [
    'Nome',
    'Ativo',
    'Equipamento Padrão',
    'Cor no Painel'
  ],
  'Biblioteca de Estudos': [
    'ID Aula',
    'Instrumento',
    'Nível',
    'Ordem do Bloco',
    'Categoria',
    'Título',
    'Resumo do Objetivo',
    'Conteúdo Texto',
    'Tipo Visual SVG',
    'Dados SVG JSON',
    'Obrigatório para Progresso',
    'Concluído',
    'Data de Conclusão',
    'Origem',
    'Link Anexo Drive',
    'BPM Sugerido'
  ],
  'Diário de Prática': [
    'ID Sessão',
    'Data',
    'Instrumento',
    'Minutos Praticados',
    'Tipo de Registro',
    'Sensação',
    'ID Aula Ref',
    'Música ou App Externo',
    'BPM Alcançado',
    'Anotações'
  ],
  'Gerador de Improviso': [
    'ID Improviso',
    'Nível',
    'Estilo',
    'Progressão em Graus',
    'Escala Sugerida',
    'Compasso',
    'BPM Mínimo',
    'BPM Máximo',
    'Dica Prática'
  ],
  'Caderno de Timbres': [
    'ID Timbre',
    'Nome do Preset',
    'Instrumento',
    'Equipamento Principal',
    'Número do Patch ou Kit',
    'Cadeia de Sinal',
    'Ajustes Chave',
    'Posição do Microfone',
    'Estilo de Uso',
    'Observações',
    'Favorito'
  ],
  'Repertório Banda': [
    'ID Música',
    'Título',
    'Artista',
    'Tonalidade',
    'BPM',
    'Status Guitarra',
    'Status Violão',
    'Status Piano',
    'Status Bateria',
    'Status Voz',
    'Link Cifra Drive',
    'Link Referência',
    'Notas de Arranjo',
    'Status Baixo',
    'Estilo',
    'Lista Repertório',
    'BPM Atual',
    'Tom Prática',
    'Capo',
    'Link Cifra Club',
    'Link Spotify',
    'Link YT Music'
  ],
  'Linha do Tempo Áudios': [
    'ID Áudio',
    'Data da Gravação',
    'Título do Take',
    'Instrumentos Usados',
    'Tipo de Vínculo',
    'ID Referência',
    'Drive File ID',
    'Link Drive',
    'Duração em Segundos',
    'Reflexão de Evolução',
    'Análise Vocal IA'
  ],
  'Desafio Mensal': [
    'Mês Ano',
    'Título do Desafio',
    'Descrição da Meta',
    'Instrumentos Previstos',
    'Status',
    'ID Áudio Final',
    'Aprendizados'
  ],
  'Configurações': [
    'Chave',
    'Valor',
    'Descrição'
  ]
};

// ==================== UTILITARIOS BASE E PLANILHA ====================
function obterPlanilha_() {
  const ssAtiva = SpreadsheetApp.getActiveSpreadsheet();
  if (ssAtiva) return ssAtiva;
  const idPlanilha = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (idPlanilha) {
    return SpreadsheetApp.openById(String(idPlanilha).trim());
  }
  throw new Error('Planilha não encontrada. Vincule o script à planilha ou configure SPREADSHEET_ID nas propriedades do script.');
}

function comLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function respostaJson_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ==================== AUTENTICACAO E SESSAO (HMAC-SHA256) ====================
function base64UrlEncodeBytes_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, '');
}

function base64UrlEncodeTexto_(texto) {
  return base64UrlEncodeBytes_(Utilities.newBlob(texto, 'text/plain', 'payload').getBytes());
}

function base64UrlDecodeTexto_(b64url) {
  let normalizado = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  while (normalizado.length % 4 !== 0) {
    normalizado += '=';
  }
  const bytes = Utilities.base64Decode(normalizado);
  return Utilities.newBlob(bytes).getDataAsString('UTF-8');
}

function comparacaoConstante_(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  if (strA.length !== strB.length) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

function obterOuCriarSegredoSessao_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('SESSION_SECRET');
  if (secret && String(secret).trim() !== '') {
    return String(secret).trim();
  }

  return comLock_(function() {
    secret = props.getProperty('SESSION_SECRET');
    if (secret && String(secret).trim() !== '') {
      return String(secret).trim();
    }
    const entropia = [
      Utilities.getUuid(),
      Utilities.getUuid(),
      String(Date.now()),
      String(Math.random())
    ].join('|');
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, entropia, Utilities.Charset.UTF_8);
    const novoSegredo = base64UrlEncodeBytes_(digest);
    props.setProperty('SESSION_SECRET', novoSegredo);
    return novoSegredo;
  });
}

function rotacionarSegredoSessao_() {
  return comLock_(function() {
    const props = PropertiesService.getScriptProperties();
    const entropia = [
      Utilities.getUuid(),
      Utilities.getUuid(),
      String(Date.now()),
      String(Math.random())
    ].join('|');
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, entropia, Utilities.Charset.UTF_8);
    const novoSegredo = base64UrlEncodeBytes_(digest);
    props.setProperty('SESSION_SECRET', novoSegredo);
    return { revogadas: true };
  });
}

function gerarTokenSessao_(email) {
  const secret = obterOuCriarSegredoSessao_();
  const agoraSeg = Math.floor(Date.now() / 1000);
  const expiraSeg = agoraSeg + SESSION_TTL_SEGUNDOS;

  const payload = {
    sub: email,
    email: email,
    iat: agoraSeg,
    exp: expiraSeg
  };

  const payloadB64 = base64UrlEncodeTexto_(JSON.stringify(payload));
  const assinaturaBytes = Utilities.computeHmacSha256Signature(payloadB64, secret, Utilities.Charset.UTF_8);
  const assinaturaB64 = base64UrlEncodeBytes_(assinaturaBytes);

  return {
    token: payloadB64 + '.' + assinaturaB64,
    exp: expiraSeg
  };
}

function validarTokenSessao_(token) {
  const bruto = String(token || '').trim();
  if (!bruto) {
    throw new Error('Sessão ausente. Faça login novamente.');
  }

  const partes = bruto.split('.');
  if (partes.length !== 2 || !partes[0] || !partes[1]) {
    throw new Error('Token de sessão inválido.');
  }

  const payloadB64 = partes[0];
  const assinaturaRecebida = partes[1];
  const secret = obterOuCriarSegredoSessao_();
  const assinaturaEsperada = base64UrlEncodeBytes_(
    Utilities.computeHmacSha256Signature(payloadB64, secret, Utilities.Charset.UTF_8)
  );

  if (!comparacaoConstante_(assinaturaRecebida, assinaturaEsperada)) {
    throw new Error('Assinatura de sessão inválida.');
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecodeTexto_(payloadB64));
  } catch (e) {
    throw new Error('Payload de sessão corrompido.');
  }

  const agoraSeg = Math.floor(Date.now() / 1000);
  if (!payload.exp || Number(payload.exp) <= agoraSeg) {
    throw new Error('Sessão expirada. Faça login novamente.');
  }

  const email = String(payload.email || '').toLowerCase().trim();
  if (email !== EMAIL_AUTORIZADO.toLowerCase()) {
    throw new Error('Acesso restrito ao proprietário.');
  }

  return payload;
}

function autenticarComGoogle_(idToken) {
  const tokenLimpo = String(idToken || '').trim();
  if (!tokenLimpo) {
    throw new Error('idToken do Google não informado.');
  }

  const clientId = String(PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID') || '').trim();
  if (!clientId) {
    throw new Error('Propriedade de script GOOGLE_CLIENT_ID não configurada.');
  }

  const url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(tokenLimpo);
  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    muteHttpExceptions: true
  });

  if (resp.getResponseCode() !== 200) {
    throw new Error('Token do Google inválido ou expirado.');
  }

  let info;
  try {
    info = JSON.parse(resp.getContentText());
  } catch (e) {
    throw new Error('Resposta inválida ao validar token do Google.');
  }

  if (String(info.aud || '').trim() !== clientId) {
    throw new Error('Cliente OAuth (aud) não autorizado.');
  }

  const emailVerificado = info.email_verified === true || String(info.email_verified).toLowerCase() === 'true';
  const email = String(info.email || '').toLowerCase().trim();
  if (!emailVerificado || email !== EMAIL_AUTORIZADO.toLowerCase()) {
    throw new Error('Conta não autorizada para acessar este aplicativo.');
  }

  if (info.exp && Number(info.exp) * 1000 <= Date.now()) {
    throw new Error('Token do Google expirado.');
  }

  const sessao = gerarTokenSessao_(email);
  return {
    token: sessao.token,
    email: email,
    name: String(info.name || ''),
    picture: String(info.picture || ''),
    expiresAt: new Date(sessao.exp * 1000).toISOString(),
    expiresInDays: SESSION_TTL_DIAS
  };
}

// ==================== ENDPOINTS API EXTERNA ====================
function doGet() {
  return respostaJson_({
    ok: true,
    data: {
      service: 'Coach Musical API',
      schemaVersion: SCHEMA_VERSION_ATUAL
    }
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('Corpo da requisição vazio.');
    }

    let body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      throw new Error('JSON inválido no corpo da requisição.');
    }

    const action = String(body.action || '').trim();
    if (!action) {
      throw new Error('Ação não informada.');
    }

    const payload = body.payload !== undefined ? body.payload : {};

    if (action === 'login') {
      const idToken = (payload && typeof payload === 'object' && payload.idToken) ? payload.idToken : body.idToken;
      return respostaJson_({
        ok: true,
        data: autenticarComGoogle_(idToken)
      });
    }

    const sessao = validarTokenSessao_(body.token);
    const data = executarAcao_(action, payload, sessao);

    return respostaJson_({
      ok: true,
      data: data
    });
  } catch (err) {
    return respostaJson_({
      ok: false,
      error: (err && err.message) ? err.message : String(err)
    });
  }
}

function executarAcao_(action, payload, sessao) {
  switch (action) {
    case 'verificarSessao':
      return {
        email: sessao.email,
        expiresAt: new Date(sessao.exp * 1000).toISOString()
      };

    case 'revogarTodasSessoes':
      return rotacionarSegredoSessao_();

    case 'setupPlanilha':
      setupPlanilha();
      return { schemaVersion: SCHEMA_VERSION_ATUAL };

    case 'getInitialData':
      return getInitialData();

    case 'sincronizarLinksRepertorio':
      return sincronizarLinksRepertorio();

    case 'salvarChaveGemini':
      return salvarChaveGemini(typeof payload === 'string' ? payload : payload.apiKey);

    case 'salvarModeloGemini':
      return salvarModeloGemini(typeof payload === 'string' ? payload : payload.modelo);

    case 'consultarCoachGemini':
      return consultarCoachGemini(payload);

    case 'salvarAulaGemini':
      return salvarAulaGemini(payload);

    case 'salvarAulaBiblioteca':
      return salvarAulaBiblioteca(payload);

    case 'excluirAulaBiblioteca':
      return excluirAulaBiblioteca(typeof payload === 'string' ? payload : payload.idAula);

    case 'alternarConclusaoAula':
      return alternarConclusaoAula(payload.idAula, payload.concluido);

    case 'uploadAudioDrive':
      return uploadAudioDrive(payload);

    case 'atualizarAudio':
      return atualizarAudio(payload);

    case 'excluirAudio':
      return excluirAudio(typeof payload === 'string' ? payload : payload.idAudio);

    case 'atualizarTomCapoMusica':
      return atualizarTomCapoMusica(payload.idMusica, payload.tomPratica, payload.capo);

    case 'analisarAudioGemini':
      return analisarAudioGemini(typeof payload === 'string' ? payload : payload.idAudio);

    case 'uploadCifraDrive':
      return uploadCifraDrive(payload);

    case 'removerCifraMusica':
      return removerCifraMusica(typeof payload === 'string' ? payload : payload.idMusica);

    case 'salvarPratica':
      return salvarPratica(payload);

    case 'excluirPratica':
      return excluirPratica(typeof payload === 'string' ? payload : payload.idSessao);

    case 'salvarTimbre':
      return salvarTimbre(payload);

    case 'alternarFavoritoTimbre':
      return alternarFavoritoTimbre(payload.idTimbre, payload.favorito);

    case 'excluirTimbre':
      return excluirTimbre(typeof payload === 'string' ? payload : payload.idTimbre);

    case 'salvarMusicaRepertorio':
      return salvarMusicaRepertorio(payload);

    case 'excluirMusicaRepertorio':
      return excluirMusicaRepertorio(typeof payload === 'string' ? payload : payload.idMusica);

    case 'atualizarStatusMusica':
      return atualizarStatusMusica(payload.idMusica, payload.colunaNome, payload.novoStatus);

    case 'salvarConfigBlocos':
      return salvarConfigBlocos(payload);

    case 'salvarDesafioMensal':
      return salvarDesafioMensal(payload);

    case 'excluirDesafioMensal':
      return excluirDesafioMensal(
        (typeof payload === 'number' || typeof payload === 'string') ? payload : payload.rowIndex
      );

    case 'salvarPlanoDia':
      return salvarPlanoDia(payload);

    case 'salvarInstrumentos':
      return salvarInstrumentos(Array.isArray(payload) ? payload : payload.lista);

    default:
      throw new Error('Ação não reconhecida: ' + action);
  }
}

// ==================== MIGRACAO E ESTRUTURA DA PLANILHA ====================
function setupPlanilha() {
  return comLock_(function() {
    const ss = obterPlanilha_();
    migrarEstruturaCompleta_(ss);
    PropertiesService.getScriptProperties().setProperty('SCHEMA_VERSION', SCHEMA_VERSION_ATUAL);
  });
}

function migrarEstruturaSeNecessario_(ss) {
  const props = PropertiesService.getScriptProperties();
  const versaoSalva = props.getProperty('SCHEMA_VERSION');
  if (versaoSalva === SCHEMA_VERSION_ATUAL) {
    return;
  }
  comLock_(function() {
    migrarEstruturaCompleta_(ss);
    props.setProperty('SCHEMA_VERSION', SCHEMA_VERSION_ATUAL);
  });
}

function migrarEstruturaCompleta_(ss) {
  Object.keys(ABAS_CONFIG).forEach(function(nomeAba) {
    let sheet = ss.getSheetByName(nomeAba);
    if (!sheet) {
      sheet = ss.insertSheet(nomeAba);
    }

    const cabecalhos = ABAS_CONFIG[nomeAba];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, cabecalhos.length).setValues([cabecalhos]);
      sheet.getRange(1, 1, 1, cabecalhos.length)
        .setFontWeight('bold')
        .setBackground('#18181b')
        .setFontColor('#facc15');
      sheet.setFrozenRows(1);
    } else {
      const atuais = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      cabecalhos.forEach(function(col) {
        if (atuais.indexOf(col) === -1) {
          const novaCol = sheet.getLastColumn() + 1;
          sheet.getRange(1, novaCol)
            .setValue(col)
            .setFontWeight('bold')
            .setBackground('#18181b')
            .setFontColor('#facc15');
          atuais.push(col);
        }
      });
    }
  });

  popularDadosIniciais_(ss);
  sincronizarAcervoBiblioteca_(ss);
  popularImprovisoInicial_(ss);
  preencherLinksRepertorio_(ss);

  const paginaPadrao = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (paginaPadrao && ss.getSheets().length > 1) {
    ss.deleteSheet(paginaPadrao);
  }
}

function popularDadosIniciais_(ss) {
  const abaPlano = ss.getSheetByName('Plano Semanal');
  if (abaPlano.getLastRow() === 1) {
    const plano = [
      ['Segunda', 'Guitarra', '', 'Prática Guiada', 'Epiphone SG Special, TONEX, Zoom G1X Four', 'Aquecimento de dedos e pulso', 'Escala, riff ou aula do nível atual', 'Improviso livre com metrônomo'],
      ['Terça', 'Bateria', '', 'Prática Guiada', 'Roland TD-07DMK, Fone Audio-Technica', 'Rudimentos simples no pad ou caixa', 'Groove, coordenação e viradas', 'Execução livre sobre andamento'],
      ['Quarta', 'Piano', '', 'Prática Guiada', 'Wonder WR-120', 'Independência das mãos', 'Acordes, inversões e leitura de cifra', 'Improviso sobre progressão harmônica'],
      ['Quinta', 'Violão', 'Voz', 'Prática Combinada', 'Ashland Folk, Blue YetiCaster', 'Aquecimento vocal e batida rítmica', 'Música do repertório com voz e violão', 'Interpretação e controle de dinâmica'],
      ['Sexta', 'GarageBand', '', 'Mini Gravação', 'iMac 2017, PreSonus AudioBox USB, iRig HD 2', 'Definir andamento e timbre', 'Gravar base e camada de 30 segundos', 'Revisar áudio e salvar no Drive'],
      ['Sábado', 'Ukulele', 'Kalimba', 'Exploração Livre', 'Ukulele Acústico, Kalimba', 'Dedilhado ou levada rítmica', 'Estudo de melodia ou nova levada', 'Improvisação livre'],
      ['Domingo', 'Escuta Ativa', '', 'Descanso Ativo', 'Fone Logitech G Pro', 'Selecionar 2 músicas do repertório', 'Escuta analítica por instrumento', 'Registrar notas no repertório']
    ];
    abaPlano.getRange(2, 1, plano.length, plano[0].length).setValues(plano);
  }

  const abaInst = ss.getSheetByName('Instrumentos');
  if (abaInst.getLastRow() === 1) {
    const instrumentos = [
      ['Guitarra', 'Sim', 'Epiphone SG Special + TONEX / Zoom G1X Four', '#ef4444'],
      ['Bateria', 'Sim', 'Roland TD-07DMK + Audio-Technica', '#f59e0b'],
      ['Piano', 'Sim', 'Wonder WR-120', '#3b82f6'],
      ['Violão', 'Sim', 'Ashland Folk', '#10b981'],
      ['Voz', 'Sim', 'Blue YetiCaster + AudioBox USB', '#ec4899'],
      ['Ukulele', 'Sim', 'Ukulele Acústico', '#8b5cf6'],
      ['Kalimba', 'Sim', 'Kalimba', '#06b6d4']
    ];
    abaInst.getRange(2, 1, instrumentos.length, instrumentos[0].length).setValues(instrumentos);
  }

  const abaConfig = ss.getSheetByName('Configurações');
  if (abaConfig.getLastRow() === 1) {
    const configs = [
      ['BLOCO_1_MIN', '5', 'Duração em minutos do bloco 1'],
      ['BLOCO_2_MIN', '15', 'Duração em minutos do bloco 2'],
      ['BLOCO_3_MIN', '10', 'Duração em minutos do bloco 3'],
      ['PASTA_AUDIOS_DRIVE_ID', '', 'ID da pasta do Google Drive para áudios'],
      ['PASTA_CIFRAS_DRIVE_ID', '', 'ID da pasta do Google Drive para cifras e partituras'],
      ['GEMINI_MODEL', GEMINI_MODEL_PADRAO, 'Modelo da API do Gemini']
    ];
    abaConfig.getRange(2, 1, configs.length, configs[0].length).setValues(configs);
  } else {
    const cfgVals = abaConfig.getDataRange().getValues();
    for (let i = 1; i < cfgVals.length; i++) {
      if (String(cfgVals[i][0]) === 'GEMINI_MODEL' && String(cfgVals[i][1]).trim() === 'gemini-3.8-flash') {
        abaConfig.getRange(i + 1, 2).setValue(GEMINI_MODEL_PADRAO);
      }
    }
  }

  const abaDesafio = ss.getSheetByName('Desafio Mensal');
  if (abaDesafio.getLastRow() === 1) {
    const agora = new Date();
    const dataIso = Utilities.formatDate(agora, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    const desafioInicial = [
      [dataIso, 'Gravação de 30s no GarageBand', 'Gravar uma base curta unindo dois instrumentos da rotina semanal', 'Guitarra, Bateria', 'Em andamento', '', '']
    ];
    abaDesafio.getRange(2, 1, 1, desafioInicial[0].length).setValues(desafioInicial);
  }
}

function sincronizarAcervoBiblioteca_(ss) {
  const sheet = ss.getSheetByName('Biblioteca de Estudos');
  if (!sheet || sheet.getLastRow() < 1) return;

  const dados = sheet.getDataRange().getValues();
  const cabecalhos = dados[0];
  const colBpm = cabecalhos.indexOf('BPM Sugerido');
  const idsExistentes = {};
  const linhasExistentesPorId = {};

  for (let i = 1; i < dados.length; i++) {
    const id = String(dados[i][0] || '').trim();
    if (id) {
      idsExistentes[id] = true;
      linhasExistentesPorId[id] = i + 1;
    }
  }

  const acervo = OBTER_ACERVO_COMPLETO_();
  const novasLinhas = [];

  acervo.forEach(function(item) {
    const id = String(item[0]);
    if (!idsExistentes[id]) {
      novasLinhas.push(item);
    } else if (colBpm !== -1) {
      const rowNum = linhasExistentesPorId[id];
      const bpmAtual = String(dados[rowNum - 1][colBpm] || '').trim();
      if (!bpmAtual && item[15]) {
        sheet.getRange(rowNum, colBpm + 1).setValue(item[15]);
      }
    }
  });

  if (novasLinhas.length > 0) {
    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, novasLinhas.length, novasLinhas[0].length).setValues(novasLinhas);
  }
}

function popularImprovisoInicial_(ss) {
  const sheet = ss.getSheetByName('Gerador de Improviso');
  if (!sheet || sheet.getLastRow() > 1) return;
  const dados = OBTER_IMPROVISO_INICIAL_();
  if (dados.length > 0) {
    sheet.getRange(2, 1, dados.length, dados[0].length).setValues(dados);
  }
}

function gerarSlugCifraClub_(texto) {
  const semPar = String(texto || '').replace(/\s*\([^)]*\)/g, '');
  const principal = semPar.split('&')[0].split('/')[0].trim();
  return principal
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function gerarLinksMusica_(titulo, artista) {
  const tit = String(titulo || '').trim();
  const art = String(artista || '').trim();
  if (!tit && !art) {
    return { cifraClub: '', spotify: '', ytMusic: '' };
  }
  const slugArt = gerarSlugCifraClub_(art);
  const slugTit = gerarSlugCifraClub_(tit);
  const query = (art ? art + ' ' : '') + tit;
  const cifraClub = (slugArt && slugTit)
    ? 'https://www.cifraclub.com.br/' + slugArt + '/' + slugTit + '/'
    : 'https://www.google.com/search?q=' + encodeURIComponent('site:cifraclub.com.br ' + query);
  const spotify = 'https://open.spotify.com/search/' + encodeURIComponent(query);
  const ytMusic = 'https://music.youtube.com/search?q=' + encodeURIComponent(query);
  return { cifraClub: cifraClub, spotify: spotify, ytMusic: ytMusic };
}

function preencherLinksRepertorio_(ss) {
  const sheet = ss.getSheetByName('Repertório Banda');
  if (!sheet || sheet.getLastRow() < 2) return;

  const dados = sheet.getDataRange().getValues();
  const cabecalhos = dados[0];
  const colTit = cabecalhos.indexOf('Título');
  const colArt = cabecalhos.indexOf('Artista');
  const colCc = cabecalhos.indexOf('Link Cifra Club');
  const colSp = cabecalhos.indexOf('Link Spotify');
  const colYt = cabecalhos.indexOf('Link YT Music');

  if (colTit === -1 || colArt === -1 || colCc === -1 || colSp === -1 || colYt === -1) return;

  let alterou = false;
  for (let i = 1; i < dados.length; i++) {
    const tit = String(dados[i][colTit] || '').trim();
    const art = String(dados[i][colArt] || '').trim();
    if (!tit && !art) continue;

    const precisaCc = !String(dados[i][colCc] || '').trim();
    const precisaSp = !String(dados[i][colSp] || '').trim();
    const precisaYt = !String(dados[i][colYt] || '').trim();

    if (precisaCc || precisaSp || precisaYt) {
      const links = gerarLinksMusica_(tit, art);
      if (precisaCc) dados[i][colCc] = links.cifraClub;
      if (precisaSp) dados[i][colSp] = links.spotify;
      if (precisaYt) dados[i][colYt] = links.ytMusic;
      alterou = true;
    }
  }

  if (alterou) {
    sheet.getRange(2, 1, dados.length - 1, cabecalhos.length).setValues(dados.slice(1));
  }
}

function sincronizarLinksRepertorio() {
  return comLock_(function() {
    const ss = obterPlanilha_();
    migrarEstruturaCompleta_(ss);
    preencherLinksRepertorio_(ss);
    return lerAbaComoObjetos_(ss.getSheetByName('Repertório Banda'));
  });
}

// ==================== LEITURA INICIAL ====================
function getInitialData() {
  const ss = obterPlanilha_();
  migrarEstruturaSeNecessario_(ss);

  const planoSemanal = lerAbaComoObjetos_(ss.getSheetByName('Plano Semanal'));
  const instrumentos = lerAbaComoObjetos_(ss.getSheetByName('Instrumentos'));
  const configuracoesLista = lerAbaComoObjetos_(ss.getSheetByName('Configurações'));
  const desafios = lerDesafiosComIndice_(ss.getSheetByName('Desafio Mensal'));
  const diarioCompleto = lerAbaComoObjetos_(ss.getSheetByName('Diário de Prática'));
  const biblioteca = lerAbaComoObjetos_(ss.getSheetByName('Biblioteca de Estudos'));
  const improviso = lerAbaComoObjetos_(ss.getSheetByName('Gerador de Improviso'));
  const timbres = lerAbaComoObjetos_(ss.getSheetByName('Caderno de Timbres'));
  const repertorio = lerAbaComoObjetos_(ss.getSheetByName('Repertório Banda'));
  const audios = lerAbaComoObjetos_(ss.getSheetByName('Linha do Tempo Áudios'));

  const configuracoes = {};
  configuracoesLista.forEach(function(item) {
    if (item['Chave']) configuracoes[item['Chave']] = item['Valor'];
  });

  const diasSemana = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const hoje = new Date();
  const tz = Session.getScriptTimeZone();
  const diaAtual = diasSemana[hoje.getDay()];
  const mesAnoAtual = ('0' + (hoje.getMonth() + 1)).slice(-2) + '/' + hoje.getFullYear();
  const mesIsoAtual = Utilities.formatDate(hoje, tz, 'yyyy-MM');
  const dataIso = Utilities.formatDate(hoje, tz, 'yyyy-MM-dd');

  const desafioAtual = desafios.length ? desafios[desafios.length - 1] : null;
  const geminiConfigurada = Boolean(PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY'));

  return {
    schemaVersion: SCHEMA_VERSION_ATUAL,
    email: EMAIL_AUTORIZADO,
    diaAtual: diaAtual,
    dataFormatada: Utilities.formatDate(hoje, tz, 'dd/MM/yyyy'),
    dataIso: dataIso,
    mesAnoAtual: mesAnoAtual,
    mesIsoAtual: mesIsoAtual,
    planoSemanal: planoSemanal,
    instrumentos: instrumentos,
    configuracoes: configuracoes,
    desafios: desafios,
    desafioAtual: desafioAtual,
    diarioCompleto: diarioCompleto,
    biblioteca: biblioteca,
    improviso: improviso,
    timbres: timbres,
    repertorio: repertorio,
    audios: audios,
    quizBanco: OBTER_BANCO_QUIZ_TEORIA_(),
    geminiConfigurada: geminiConfigurada
  };
}

function lerDesafiosComIndice_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const dados = sheet.getDataRange().getValues();
  const cabecalhos = dados[0];
  const lista = [];
  const tz = Session.getScriptTimeZone();

  for (let i = 1; i < dados.length; i++) {
    const linha = dados[i];
    const obj = { _row: i + 1 };
    let temConteudo = false;
    for (let j = 0; j < cabecalhos.length; j++) {
      const valor = linha[j];
      obj[cabecalhos[j]] = valor instanceof Date ? Utilities.formatDate(valor, tz, 'yyyy-MM-dd') : String(valor);
      if (String(valor).trim() !== '') temConteudo = true;
    }
    if (temConteudo) lista.push(obj);
  }
  return lista;
}

// ==================== GEMINI API ====================
function salvarChaveGemini(apiKey) {
  const limpa = String(apiKey || '').trim();
  if (!limpa) {
    PropertiesService.getScriptProperties().deleteProperty('GEMINI_API_KEY');
    return { configurada: false };
  }
  PropertiesService.getScriptProperties().setProperty('GEMINI_API_KEY', limpa);
  return { configurada: true };
}

function salvarModeloGemini(modelo) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Configurações');
    const dados = sheet.getDataRange().getValues();
    const limpo = String(modelo || '').trim() || GEMINI_MODEL_PADRAO;

    let encontrado = false;
    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === 'GEMINI_MODEL') {
        sheet.getRange(i + 1, 2).setValue(limpo);
        encontrado = true;
        break;
      }
    }
    if (!encontrado) {
      sheet.appendRow(['GEMINI_MODEL', limpo, 'Modelo da API do Gemini']);
    }
    return { modelo: limpo };
  });
}

function montarContextoAluno_(ss, instrumentoAlvo) {
  const partes = [];
  try {
    const diario = lerAbaComoObjetos_(ss.getSheetByName('Diário de Prática'));
    const recentes = diario.slice(-5).reverse().map(function(d) {
      return [d['Data'], d['Instrumento'], (d['Minutos Praticados'] || '0') + 'min', d['Sensação'], d['Música ou App Externo'], d['BPM Alcançado'] ? d['BPM Alcançado'] + ' BPM' : ''].filter(Boolean).join(' ');
    });
    if (recentes.length) {
      partes.push('Últimas práticas: ' + recentes.join(' | '));
    }

    const rep = lerAbaComoObjetos_(ss.getSheetByName('Repertório Banda'));
    const emEstudo = rep.filter(function(m) {
      return ['Status Guitarra', 'Status Violão', 'Status Piano', 'Status Bateria', 'Status Voz', 'Status Baixo'].some(function(col) {
        const st = String(m[col] || '');
        return st === 'Em estudo' || st === 'Quase pronta';
      });
    }).slice(0, 5).map(function(m) {
      const bpmTxt = (m['BPM Atual'] && m['BPM']) ? (' (' + m['BPM Atual'] + '/' + m['BPM'] + ' BPM)') : '';
      return m['Título'] + (m['Artista'] ? ' - ' + m['Artista'] : '') + bpmTxt;
    });
    if (emEstudo.length) {
      partes.push('Músicas em estudo: ' + emEstudo.join('; '));
    }

    const bib = lerAbaComoObjetos_(ss.getSheetByName('Biblioteca de Estudos'));
    const aulasInst = bib.filter(function(a) { return a['Instrumento'] === instrumentoAlvo; });
    const concluidas = aulasInst.filter(function(a) { return a['Concluído'] === 'Sim'; });
    if (aulasInst.length) {
      const ultimasConcl = concluidas.slice(-3).map(function(a) { return a['Título']; }).join(', ');
      partes.push('Biblioteca (' + instrumentoAlvo + '): ' + concluidas.length + '/' + aulasInst.length + ' aulas concluídas' + (ultimasConcl ? ' (recentes: ' + ultimasConcl + ')' : ''));
    }

    const desafios = lerDesafiosComIndice_(ss.getSheetByName('Desafio Mensal'));
    if (desafios.length) {
      const atual = desafios[desafios.length - 1];
      partes.push('Desafio atual: ' + atual['Título do Desafio'] + ' [' + atual['Status'] + ']');
    }
  } catch (e) {}

  return partes.length ? ('Contexto atual do aluno na planilha:\n- ' + partes.join('\n- ') + '\n') : '';
}

function consultarCoachGemini(payload) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('Configure a chave da API do Gemini antes de enviar uma consulta.');
  }

  const ss = obterPlanilha_();
  const configs = lerAbaComoObjetos_(ss.getSheetByName('Configurações'));
  const itemModelo = configs.find(function(c) { return c['Chave'] === 'GEMINI_MODEL'; });
  const modelo = (itemModelo && itemModelo['Valor']) ? String(itemModelo['Valor']).trim() : GEMINI_MODEL_PADRAO;

  const instrumento = payload.instrumento || 'Guitarra';
  const nivel = payload.nivel || 'Básico';
  const pergunta = String(payload.pergunta || '').trim();
  if (!pergunta) throw new Error('Informe a dúvida ou solicitação.');

  const contextoAluno = montarContextoAluno_(ss, instrumento);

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
  const body = {
    contents: [
      {
        role: 'user',
        parts: [{ text: promptSistema + '\n\nSolicitação: ' + pergunta }]
      }
    ],
    generationConfig: {
      temperature: 0.7,
      responseMimeType: 'application/json'
    }
  };

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': apiKey
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  const textoResp = response.getContentText();
  if (status !== 200) {
    throw new Error('Erro na API do Gemini (' + status + '). Verifique a chave e o modelo configurado.');
  }

  const jsonResp = JSON.parse(textoResp);
  const textoBruto = jsonResp.candidates && jsonResp.candidates[0] && jsonResp.candidates[0].content && jsonResp.candidates[0].content.parts[0]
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

  return {
    instrumento: instrumento,
    nivel: nivel,
    titulo: resultado.titulo || 'Exercício',
    categoria: resultado.categoria || 'Prática',
    resumo: resultado.resumo || '',
    conteudo: resultado.conteudo || textoBruto,
    bpm: String(resultado.bpm || '').replace(/[^\d]/g, '')
  };
}

// ==================== BIBLIOTECA DE ESTUDOS (FULL CRUD) ====================
function salvarAulaGemini(dados) {
  const copia = Object.assign({}, dados || {}, { origem: 'Gemini' });
  return salvarAulaBiblioteca(copia);
}

function salvarAulaBiblioteca(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Biblioteca de Estudos');
    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0];
    const agora = new Date();
    const tz = Session.getScriptTimeZone();
    const prefixo = dados.origem === 'Gemini' ? 'GEM-' : 'MAN-';
    const idAula = dados.idAula || (prefixo + Utilities.formatDate(agora, tz, 'yyyyMMdd-HHmmss'));

    let linhaAlvo = -1;
    let existente = {};
    if (dados.idAula) {
      for (let i = 1; i < linhas.length; i++) {
        if (String(linhas[i][0]) === String(dados.idAula)) {
          linhaAlvo = i + 1;
          for (let j = 0; j < cabecalhos.length; j++) {
            const val = linhas[i][j];
            existente[cabecalhos[j]] = val instanceof Date ? Utilities.formatDate(val, tz, 'yyyy-MM-dd') : String(val);
          }
          break;
        }
      }
    }

    const mapaCampos = {
      'ID Aula': idAula,
      'Instrumento': dados.instrumento || existente['Instrumento'] || 'Guitarra',
      'Nível': dados.nivel || existente['Nível'] || 'Básico',
      'Ordem do Bloco': dados.ordem || existente['Ordem do Bloco'] || '99',
      'Categoria': dados.categoria || existente['Categoria'] || 'Prática',
      'Título': dados.titulo || existente['Título'] || 'Nova aula',
      'Resumo do Objetivo': dados.resumo !== undefined ? dados.resumo : (existente['Resumo do Objetivo'] || ''),
      'Conteúdo Texto': dados.conteudo !== undefined ? dados.conteudo : (existente['Conteúdo Texto'] || ''),
      'Tipo Visual SVG': dados.tipoSvg !== undefined ? dados.tipoSvg : (existente['Tipo Visual SVG'] || 'Nenhum'),
      'Dados SVG JSON': dados.dadosSvg !== undefined ? dados.dadosSvg : (existente['Dados SVG JSON'] || ''),
      'Obrigatório para Progresso': dados.obrigatorio !== undefined ? dados.obrigatorio : (existente['Obrigatório para Progresso'] || 'Não'),
      'Concluído': existente['Concluído'] || 'Não',
      'Data de Conclusão': existente['Data de Conclusão'] || '',
      'Origem': dados.origem || existente['Origem'] || 'Manual',
      'Link Anexo Drive': existente['Link Anexo Drive'] || '',
      'BPM Sugerido': dados.bpm !== undefined ? String(dados.bpm) : (existente['BPM Sugerido'] || '')
    };

    const linhaFinal = cabecalhos.map(function(col) {
      return mapaCampos.hasOwnProperty(col) ? mapaCampos[col] : (existente[col] || '');
    });

    if (linhaAlvo > 0) {
      sheet.getRange(linhaAlvo, 1, 1, linhaFinal.length).setValues([linhaFinal]);
    } else {
      sheet.appendRow(linhaFinal);
    }

    return lerAbaComoObjetos_(sheet);
  });
}

function excluirAulaBiblioteca(idAula) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Biblioteca de Estudos');
    const dados = sheet.getDataRange().getValues();
    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(idAula)) {
        sheet.deleteRow(i + 1);
        break;
      }
    }
    return lerAbaComoObjetos_(sheet);
  });
}

function alternarConclusaoAula(idAula, concluido) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Biblioteca de Estudos');
    const dados = sheet.getDataRange().getValues();
    const cabecalhos = dados[0] || [];
    const colConcluido = cabecalhos.indexOf('Concluído');
    const colDataConclusao = cabecalhos.indexOf('Data de Conclusão');
    if (colConcluido === -1 || colDataConclusao === -1) {
      throw new Error('Colunas de conclusão não encontradas na Biblioteca de Estudos.');
    }
    const hojeIso = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');

    const statusTexto = concluido ? 'Sim' : 'Não';
    const dataConclusao = concluido ? hojeIso : '';

    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(idAula)) {
        sheet.getRange(i + 1, colConcluido + 1).setValue(statusTexto);
        sheet.getRange(i + 1, colDataConclusao + 1).setValue(dataConclusao);
        return { idAula: idAula, concluido: statusTexto, dataConclusao: dataConclusao };
      }
    }
    throw new Error('Aula não encontrada na planilha.');
  });
}

// ==================== DRIVE & AUDIOS (FULL CRUD) ====================
function obterOuCriarPastaDrive_(chaveConfig, nomePasta) {
  const ss = obterPlanilha_();
  const sheet = ss.getSheetByName('Configurações');
  const dados = sheet.getDataRange().getValues();
  let folderId = '';
  let linhaChave = -1;

  for (let i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === chaveConfig) {
      folderId = String(dados[i][1] || '').trim();
      linhaChave = i + 1;
      break;
    }
  }

  if (folderId) {
    try { return DriveApp.getFolderById(folderId); } catch (e) {}
  }

  const pastas = DriveApp.getFoldersByName(nomePasta);
  const pasta = pastas.hasNext() ? pastas.next() : DriveApp.createFolder(nomePasta);
  const novoId = pasta.getId();

  if (linhaChave > 0) {
    sheet.getRange(linhaChave, 2).setValue(novoId);
  } else {
    sheet.appendRow([chaveConfig, novoId, 'Pasta automática do Coach Musical']);
  }

  return pasta;
}

function uploadAudioDrive(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Linha do Tempo Áudios');
    const pasta = obterOuCriarPastaDrive_('PASTA_AUDIOS_DRIVE_ID', 'Coach Musical - Áudios');

    const bytes = Utilities.base64Decode(dados.base64);
    const blob = Utilities.newBlob(bytes, dados.mimeType || 'audio/mpeg', dados.fileName || 'take.mp3');
    const arquivo = pasta.createFile(blob);

    const agora = new Date();
    const tz = Session.getScriptTimeZone();
    const idAudio = 'AUD-' + Utilities.formatDate(agora, tz, 'yyyyMMdd-HHmmss');
    const dataGravacao = dados.data || Utilities.formatDate(agora, tz, 'yyyy-MM-dd');

    const novaLinha = [
      idAudio,
      dataGravacao,
      dados.titulo || dados.fileName || 'Gravação sem título',
      dados.instrumentos || '',
      dados.tipoVinculo || 'Gravação Livre',
      dados.idReferencia || '',
      arquivo.getId(),
      arquivo.getUrl(),
      dados.duracao || '',
      dados.reflexao || '',
      ''
    ];

    sheet.appendRow(novaLinha);
    return lerAbaComoObjetos_(sheet);
  });
}

function atualizarAudio(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Linha do Tempo Áudios');
    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0];
    const tz = Session.getScriptTimeZone();

    for (let i = 1; i < linhas.length; i++) {
      if (String(linhas[i][0]) === String(dados.idAudio)) {
        const atual = {};
        for (let j = 0; j < cabecalhos.length; j++) {
          const v = linhas[i][j];
          atual[cabecalhos[j]] = v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v);
        }

        const mapa = {
          'ID Áudio': atual['ID Áudio'],
          'Data da Gravação': dados.data || atual['Data da Gravação'],
          'Título do Take': dados.titulo || atual['Título do Take'],
          'Instrumentos Usados': dados.instrumentos !== undefined ? dados.instrumentos : atual['Instrumentos Usados'],
          'Tipo de Vínculo': dados.tipoVinculo || atual['Tipo de Vínculo'],
          'ID Referência': dados.idReferencia !== undefined ? dados.idReferencia : atual['ID Referência'],
          'Drive File ID': atual['Drive File ID'],
          'Link Drive': atual['Link Drive'],
          'Duração em Segundos': atual['Duração em Segundos'],
          'Reflexão de Evolução': dados.reflexao !== undefined ? dados.reflexao : atual['Reflexão de Evolução'],
          'Análise Vocal IA': dados.analiseIa !== undefined ? dados.analiseIa : (atual['Análise Vocal IA'] || '')
        };

        const linhaFinal = cabecalhos.map(function(col) {
          return mapa.hasOwnProperty(col) ? mapa[col] : (atual[col] || '');
        });

        sheet.getRange(i + 1, 1, 1, linhaFinal.length).setValues([linhaFinal]);
        return lerAbaComoObjetos_(sheet);
      }
    }
    throw new Error('Registro de áudio não encontrado.');
  });
}

function excluirAudio(idAudio) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Linha do Tempo Áudios');
    const dados = sheet.getDataRange().getValues();
    const cabecalhos = dados[0];
    const colDriveId = cabecalhos.indexOf('Drive File ID');

    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(idAudio)) {
        if (colDriveId !== -1) {
          const fileId = String(dados[i][colDriveId] || '').trim();
          if (fileId) {
            try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) {}
          }
        }
        sheet.deleteRow(i + 1);
        break;
      }
    }
    return lerAbaComoObjetos_(sheet);
  });
}

function atualizarTomCapoMusica(idMusica, tomPratica, capo) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Repertório Banda');
    const dados = sheet.getDataRange().getValues();
    const cabecalhos = dados[0];
    const colTom = cabecalhos.indexOf('Tom Prática');
    const colCapo = cabecalhos.indexOf('Capo');

    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(idMusica)) {
        if (colTom !== -1) sheet.getRange(i + 1, colTom + 1).setValue(String(tomPratica || ''));
        if (colCapo !== -1) sheet.getRange(i + 1, colCapo + 1).setValue(String(capo || ''));
        return lerAbaComoObjetos_(sheet);
      }
    }
    throw new Error('Música não encontrada.');
  });
}

function detectarMimeAudio_(nomeArquivo, mimeOriginal) {
  const nome = String(nomeArquivo || '').toLowerCase();
  if (nome.endsWith('.webm')) return 'audio/webm';
  if (nome.endsWith('.m4a') || nome.endsWith('.mp4')) return 'audio/mp4';
  if (nome.endsWith('.mp3')) return 'audio/mpeg';
  if (nome.endsWith('.wav')) return 'audio/wav';
  if (nome.endsWith('.ogg')) return 'audio/ogg';
  if (nome.endsWith('.aac')) return 'audio/aac';
  if (nome.endsWith('.flac')) return 'audio/flac';
  if (mimeOriginal && String(mimeOriginal).indexOf('audio/') === 0) return String(mimeOriginal).split(';')[0];
  return 'audio/mp4';
}

function analisarAudioGemini(idAudio) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('Configure a chave da API do Gemini na aba Ferramentas > Coach IA antes de analisar áudios.');
  }

  const ss = obterPlanilha_();
  const configs = lerAbaComoObjetos_(ss.getSheetByName('Configurações'));
  const itemModelo = configs.find(function(c) { return c['Chave'] === 'GEMINI_MODEL'; });
  const modelo = (itemModelo && itemModelo['Valor']) ? String(itemModelo['Valor']).trim() : GEMINI_MODEL_PADRAO;

  const sheet = ss.getSheetByName('Linha do Tempo Áudios');
  const dados = sheet.getDataRange().getValues();
  const cabecalhos = dados[0];
  const colDriveId = cabecalhos.indexOf('Drive File ID');
  const colAnalise = cabecalhos.indexOf('Análise Vocal IA');
  const colTitulo = cabecalhos.indexOf('Título do Take');
  const colInst = cabecalhos.indexOf('Instrumentos Usados');
  const colRef = cabecalhos.indexOf('ID Referência');

  let linhaAlvo = -1;
  let driveFileId = '';
  let tituloTake = '';
  let instrumentosTake = '';
  let refTake = '';

  for (let i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(idAudio)) {
      linhaAlvo = i + 1;
      driveFileId = colDriveId !== -1 ? String(dados[i][colDriveId] || '').trim() : '';
      tituloTake = colTitulo !== -1 ? String(dados[i][colTitulo] || '') : '';
      instrumentosTake = colInst !== -1 ? String(dados[i][colInst] || '') : '';
      refTake = colRef !== -1 ? String(dados[i][colRef] || '') : '';
      break;
    }
  }

  if (linhaAlvo === -1) throw new Error('Registro de áudio não encontrado na planilha.');
  if (!driveFileId) throw new Error('Este registro não possui arquivo vinculado no Google Drive.');

  const arquivo = DriveApp.getFileById(driveFileId);
  const tamanho = arquivo.getSize();
  if (tamanho > 15 * 1024 * 1024) {
    throw new Error('O arquivo excede 15 MB. Exporte em MP3 192 kbps para análise via API.');
  }

  const blob = arquivo.getBlob();
  const mimeType = detectarMimeAudio_(arquivo.getName(), blob.getContentType());
  const base64Audio = Utilities.base64Encode(blob.getBytes());

  const promptAnalise =
    'Você é um preparador vocal técnico. Ouça este áudio gravado pelo aluno e faça uma análise objetiva e direta em português do Brasil.\n' +
    'Metadados do take: Título="' + tituloTake + '", Referência="' + refTake + '", Instrumentos="' + instrumentosTake + '".\n' +
    'Estruture a resposta em texto limpo (sem markdown e sem asteriscos) cobrindo:\n' +
    '1. Afinação e estabilidade (onde sustenta bem e onde há desvio ou oscilação).\n' +
    '2. Timbre, projeção e apoio de ar (equilíbrio entre voz de peito, mista e dinâmica).\n' +
    '3. Equilíbrio entre voz e acompanhamento (se houver instrumento).\n' +
    '4. Dois ajustes práticos imediatos para a próxima gravação (incluindo sugestão de tonalidade/capo se necessário).';

  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent';
  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: promptAnalise },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Audio
            }
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.4
    }
  };

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': apiKey
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  const textoResp = response.getContentText();
  if (status !== 200) {
    throw new Error('Erro na API do Gemini (' + status + '). Verifique a chave, o modelo ou o formato do áudio.');
  }

  const jsonResp = JSON.parse(textoResp);
  const parecer = jsonResp.candidates && jsonResp.candidates[0] && jsonResp.candidates[0].content && jsonResp.candidates[0].content.parts[0]
    ? String(jsonResp.candidates[0].content.parts[0].text || '').trim()
    : '';

  if (!parecer) throw new Error('A API não retornou texto de análise para este áudio.');

  return comLock_(function() {
    if (colAnalise !== -1) {
      sheet.getRange(linhaAlvo, colAnalise + 1).setValue(parecer);
    }
    return lerAbaComoObjetos_(sheet);
  });
}

function uploadCifraDrive(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Repertório Banda');
    const pasta = obterOuCriarPastaDrive_('PASTA_CIFRAS_DRIVE_ID', 'Coach Musical - Cifras');

    const bytes = Utilities.base64Decode(dados.base64);
    const blob = Utilities.newBlob(bytes, dados.mimeType || 'application/pdf', dados.fileName || 'cifra.pdf');
    const arquivo = pasta.createFile(blob);
    const url = arquivo.getUrl();

    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0];
    const colCifra = cabecalhos.indexOf('Link Cifra Drive');

    for (let i = 1; i < linhas.length; i++) {
      if (String(linhas[i][0]) === String(dados.idMusica)) {
        if (colCifra !== -1) sheet.getRange(i + 1, colCifra + 1).setValue(url);
        break;
      }
    }

    return lerAbaComoObjetos_(sheet);
  });
}

function removerCifraMusica(idMusica) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Repertório Banda');
    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0];
    const colCifra = cabecalhos.indexOf('Link Cifra Drive');

    for (let i = 1; i < linhas.length; i++) {
      if (String(linhas[i][0]) === String(idMusica)) {
        if (colCifra !== -1) sheet.getRange(i + 1, colCifra + 1).setValue('');
        break;
      }
    }
    return lerAbaComoObjetos_(sheet);
  });
}

// ==================== DIARIO DE PRATICA (FULL CRUD) ====================
function salvarPratica(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Diário de Prática');
    if (!sheet) throw new Error('Aba Diário de Prática não encontrada.');

    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0];
    const agora = new Date();
    const tz = Session.getScriptTimeZone();
    const idSessao = dados.idSessao || ('SES-' + Utilities.formatDate(agora, tz, 'yyyyMMdd-HHmmss'));
    const dataRegistro = dados.data || Utilities.formatDate(agora, tz, 'yyyy-MM-dd');

    let linhaAlvo = -1;
    let existente = {};
    if (dados.idSessao) {
      for (let i = 1; i < linhas.length; i++) {
        if (String(linhas[i][0]) === String(dados.idSessao)) {
          linhaAlvo = i + 1;
          for (let j = 0; j < cabecalhos.length; j++) {
            const v = linhas[i][j];
            existente[cabecalhos[j]] = v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v);
          }
          break;
        }
      }
    }

    const mapa = {
      'ID Sessão': idSessao,
      'Data': dataRegistro,
      'Instrumento': dados.instrumento || '',
      'Minutos Praticados': Number(dados.minutos) || 0,
      'Tipo de Registro': dados.tipoRegistro || 'Rotina do Dia',
      'Sensação': dados.sensacao || '',
      'ID Aula Ref': dados.idAulaRef !== undefined ? dados.idAulaRef : (existente['ID Aula Ref'] || ''),
      'Música ou App Externo': dados.musicaOuApp !== undefined ? dados.musicaOuApp : '',
      'BPM Alcançado': dados.bpm !== undefined ? dados.bpm : '',
      'Anotações': dados.anotacoes !== undefined ? dados.anotacoes : ''
    };

    const linhaFinal = cabecalhos.map(function(col) {
      return mapa.hasOwnProperty(col) ? mapa[col] : (existente[col] || '');
    });

    if (linhaAlvo > 0) {
      sheet.getRange(linhaAlvo, 1, 1, linhaFinal.length).setValues([linhaFinal]);
    } else {
      sheet.appendRow(linhaFinal);
    }

    return lerAbaComoObjetos_(sheet);
  });
}

function excluirPratica(idSessao) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Diário de Prática');
    const dados = sheet.getDataRange().getValues();
    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(idSessao)) {
        sheet.deleteRow(i + 1);
        break;
      }
    }
    return lerAbaComoObjetos_(sheet);
  });
}

// ==================== TIMBRES (FULL CRUD) ====================
function salvarTimbre(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Caderno de Timbres');
    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0];
    const colFav = cabecalhos.indexOf('Favorito');
    const agora = new Date();
    const idTimbre = dados.idTimbre || ('TIM-' + Utilities.formatDate(agora, Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss'));

    let favAtual = dados.favorito === 'Sim' ? 'Sim' : 'Não';
    let linhaAlvo = -1;
    let existente = {};
    if (dados.idTimbre) {
      for (let i = 1; i < linhas.length; i++) {
        if (String(linhas[i][0]) === String(dados.idTimbre)) {
          linhaAlvo = i + 1;
          for (let j = 0; j < cabecalhos.length; j++) {
            existente[cabecalhos[j]] = String(linhas[i][j] || '');
          }
          if (dados.favorito === undefined && colFav !== -1) {
            favAtual = String(linhas[i][colFav] || 'Não');
          }
          break;
        }
      }
    }

    const mapaCampos = {
      'ID Timbre': idTimbre,
      'Nome do Preset': dados.nome || '',
      'Instrumento': dados.instrumento || '',
      'Equipamento Principal': dados.equipamento || '',
      'Número do Patch ou Kit': dados.patch || '',
      'Cadeia de Sinal': dados.cadeia || '',
      'Ajustes Chave': dados.ajustes || '',
      'Posição do Microfone': dados.microfone || '',
      'Estilo de Uso': dados.estilo || '',
      'Observações': dados.observacoes || '',
      'Favorito': favAtual
    };

    const linhaFinal = cabecalhos.map(function(col) {
      return mapaCampos.hasOwnProperty(col) ? mapaCampos[col] : (existente[col] || '');
    });

    if (linhaAlvo > 0) {
      sheet.getRange(linhaAlvo, 1, 1, linhaFinal.length).setValues([linhaFinal]);
    } else {
      sheet.appendRow(linhaFinal);
    }
    return lerAbaComoObjetos_(sheet);
  });
}

function alternarFavoritoTimbre(idTimbre, favorito) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Caderno de Timbres');
    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0];
    const colFav = cabecalhos.indexOf('Favorito');
    if (colFav === -1) throw new Error('Coluna Favorito não encontrada.');

    const val = favorito ? 'Sim' : 'Não';
    for (let i = 1; i < linhas.length; i++) {
      if (String(linhas[i][0]) === String(idTimbre)) {
        sheet.getRange(i + 1, colFav + 1).setValue(val);
        return { ok: true, favorito: val };
      }
    }
    throw new Error('Timbre não encontrado.');
  });
}

function excluirTimbre(idTimbre) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Caderno de Timbres');
    const dados = sheet.getDataRange().getValues();

    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(idTimbre)) {
        sheet.deleteRow(i + 1);
        break;
      }
    }
    return lerAbaComoObjetos_(sheet);
  });
}

// ==================== REPERTORIO (FULL CRUD) ====================
function salvarMusicaRepertorio(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Repertório Banda');
    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0];
    const agora = new Date();
    const idMusica = dados.idMusica || ('MUS-' + Utilities.formatDate(agora, Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss'));

    let linhaAlvo = -1;
    let existente = {};
    if (dados.idMusica) {
      for (let i = 1; i < linhas.length; i++) {
        if (String(linhas[i][0]) === String(dados.idMusica)) {
          linhaAlvo = i + 1;
          for (let j = 0; j < cabecalhos.length; j++) {
            existente[cabecalhos[j]] = String(linhas[i][j] || '');
          }
          break;
        }
      }
    }

    const autoLinks = gerarLinksMusica_(dados.titulo, dados.artista);
    const linkCc = (dados.linkCifraClub !== undefined && String(dados.linkCifraClub).trim() !== '')
      ? String(dados.linkCifraClub).trim()
      : autoLinks.cifraClub;
    const linkSp = (dados.linkSpotify !== undefined && String(dados.linkSpotify).trim() !== '')
      ? String(dados.linkSpotify).trim()
      : autoLinks.spotify;
    const linkYt = (dados.linkYtMusic !== undefined && String(dados.linkYtMusic).trim() !== '')
      ? String(dados.linkYtMusic).trim()
      : autoLinks.ytMusic;

    const mapaCampos = {
      'ID Música': idMusica,
      'Título': dados.titulo || '',
      'Artista': dados.artista || '',
      'Tonalidade': dados.tonalidade || '',
      'BPM': dados.bpm || '',
      'Status Guitarra': dados.statusGuitarra || existente['Status Guitarra'] || 'Não iniciado',
      'Status Violão': dados.statusViolao || existente['Status Violão'] || 'Não iniciado',
      'Status Piano': dados.statusPiano || existente['Status Piano'] || 'Não iniciado',
      'Status Bateria': dados.statusBateria || existente['Status Bateria'] || 'Não iniciado',
      'Status Voz': dados.statusVoz || existente['Status Voz'] || 'Não iniciado',
      'Link Cifra Drive': dados.linkCifra !== undefined ? dados.linkCifra : (existente['Link Cifra Drive'] || ''),
      'Link Referência': dados.linkRef !== undefined ? dados.linkRef : (existente['Link Referência'] || ''),
      'Notas de Arranjo': dados.notas !== undefined ? dados.notas : (existente['Notas de Arranjo'] || ''),
      'Status Baixo': dados.statusBaixo || existente['Status Baixo'] || 'Não iniciado',
      'Estilo': dados.estilo || '',
      'Lista Repertório': dados.listaRepertorio || 'Banda de Rock',
      'BPM Atual': dados.bpmAtual || dados.bpm || '',
      'Tom Prática': dados.tomPratica !== undefined ? dados.tomPratica : (existente['Tom Prática'] || dados.tonalidade || ''),
      'Capo': dados.capo !== undefined ? dados.capo : (existente['Capo'] || ''),
      'Link Cifra Club': linkCc,
      'Link Spotify': linkSp,
      'Link YT Music': linkYt
    };

    const linhaFinal = cabecalhos.map(function(col) {
      return mapaCampos.hasOwnProperty(col) ? mapaCampos[col] : (existente[col] || '');
    });

    if (linhaAlvo > 0) {
      sheet.getRange(linhaAlvo, 1, 1, linhaFinal.length).setValues([linhaFinal]);
    } else {
      sheet.appendRow(linhaFinal);
    }
    return lerAbaComoObjetos_(sheet);
  });
}

function excluirMusicaRepertorio(idMusica) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Repertório Banda');
    const dados = sheet.getDataRange().getValues();
    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(idMusica)) {
        sheet.deleteRow(i + 1);
        break;
      }
    }
    return lerAbaComoObjetos_(sheet);
  });
}

function atualizarStatusMusica(idMusica, colunaNome, novoStatus) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Repertório Banda');
    const dados = sheet.getDataRange().getValues();
    const cabecalhos = dados[0];
    const colIndex = cabecalhos.indexOf(colunaNome);
    if (colIndex === -1) throw new Error('Coluna não encontrada: ' + colunaNome);

    for (let i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(idMusica)) {
        sheet.getRange(i + 1, colIndex + 1).setValue(novoStatus);
        return { ok: true };
      }
    }
    throw new Error('Música não encontrada.');
  });
}

// ==================== GESTAO (BLOCOS, DESAFIOS, PLANO, INSTRUMENTOS) ====================
function salvarConfigBlocos(blocos) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Configurações');
    const dados = sheet.getDataRange().getValues();

    const mapa = {
      'BLOCO_1_MIN': String(Math.max(1, Number(blocos.b1) || 5)),
      'BLOCO_2_MIN': String(Math.max(1, Number(blocos.b2) || 15)),
      'BLOCO_3_MIN': String(Math.max(1, Number(blocos.b3) || 10))
    };

    Object.keys(mapa).forEach(function(chave) {
      let encontrado = false;
      for (let i = 1; i < dados.length; i++) {
        if (String(dados[i][0]) === chave) {
          sheet.getRange(i + 1, 2).setValue(mapa[chave]);
          encontrado = true;
          break;
        }
      }
      if (!encontrado) sheet.appendRow([chave, mapa[chave], 'Duração em minutos do bloco']);
    });

    return mapa;
  });
}

function salvarDesafioMensal(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Desafio Mensal');
    const linhas = sheet.getDataRange().getValues();
    const cabecalhos = linhas[0] || ABAS_CONFIG['Desafio Mensal'];
    const lastRow = sheet.getLastRow();

    const dataRef = dados.mesAno || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    const rowAlvo = Number(dados.rowIndex) || 0;
    let linhaDestino = -1;
    if (!dados.novo && rowAlvo >= 2 && rowAlvo <= lastRow) {
      linhaDestino = rowAlvo;
    } else if (!dados.novo && lastRow > 1) {
      linhaDestino = lastRow;
    }

    const existente = {};
    if (linhaDestino > 1 && linhas[linhaDestino - 1]) {
      for (let j = 0; j < cabecalhos.length; j++) {
        existente[cabecalhos[j]] = String(linhas[linhaDestino - 1][j] || '');
      }
    }

    const mapaCampos = {
      'Mês Ano': dataRef,
      'Título do Desafio': dados.titulo || '',
      'Descrição da Meta': dados.descricao || '',
      'Instrumentos Previstos': dados.instrumentos || '',
      'Status': dados.status || 'Em andamento',
      'ID Áudio Final': dados.idAudioFinal || '',
      'Aprendizados': dados.aprendizados || ''
    };

    const linhaFinal = cabecalhos.map(function(col) {
      return mapaCampos.hasOwnProperty(col) ? mapaCampos[col] : (existente[col] || '');
    });

    if (linhaDestino > 1) {
      sheet.getRange(linhaDestino, 1, 1, linhaFinal.length).setValues([linhaFinal]);
    } else {
      sheet.appendRow(linhaFinal);
    }

    return lerDesafiosComIndice_(sheet);
  });
}

function excluirDesafioMensal(rowIndex) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Desafio Mensal');
    const rowNum = Number(rowIndex) || 0;
    if (rowNum >= 2 && rowNum <= sheet.getLastRow()) {
      sheet.deleteRow(rowNum);
    }
    return lerDesafiosComIndice_(sheet);
  });
}

function salvarPlanoDia(dados) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Plano Semanal');
    const linhas = sheet.getDataRange().getValues();

    const valores = [
      dados.dia,
      dados.principal || '',
      dados.secundario || '',
      dados.tipo || '',
      dados.setup || '',
      dados.foco1 || '',
      dados.foco2 || '',
      dados.foco3 || ''
    ];

    let linhaAlvo = -1;
    for (let i = 1; i < linhas.length; i++) {
      if (String(linhas[i][0]) === dados.dia) {
        linhaAlvo = i + 1;
        break;
      }
    }

    if (linhaAlvo > 0) {
      sheet.getRange(linhaAlvo, 1, 1, valores.length).setValues([valores]);
    } else {
      sheet.appendRow(valores);
    }

    return lerAbaComoObjetos_(sheet);
  });
}

function salvarInstrumentos(lista) {
  return comLock_(function() {
    const ss = obterPlanilha_();
    const sheet = ss.getSheetByName('Instrumentos');

    if (sheet.getLastRow() > 1) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).clearContent();
    }

    const linhas = lista
      .filter(function(item) { return item.nome && String(item.nome).trim() !== ''; })
      .map(function(item) {
        return [
          String(item.nome).trim(),
          item.ativo === 'Não' ? 'Não' : 'Sim',
          String(item.equipamento || '').trim(),
          String(item.cor || '#facc15').trim()
        ];
      });

    if (linhas.length > 0) {
      sheet.getRange(2, 1, linhas.length, 4).setValues(linhas);
    }

    return lerAbaComoObjetos_(sheet);
  });
}

function lerAbaComoObjetos_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const dados = sheet.getDataRange().getValues();
  const cabecalhos = dados[0];
  const lista = [];
  const tz = Session.getScriptTimeZone();

  for (let i = 1; i < dados.length; i++) {
    const linha = dados[i];
    const obj = {};
    let temConteudo = false;
    for (let j = 0; j < cabecalhos.length; j++) {
      const valor = linha[j];
      obj[cabecalhos[j]] = valor instanceof Date ? Utilities.formatDate(valor, tz, 'yyyy-MM-dd') : String(valor);
      if (String(valor).trim() !== '') temConteudo = true;
    }
    if (temConteudo) lista.push(obj);
  }
  return lista;
}
